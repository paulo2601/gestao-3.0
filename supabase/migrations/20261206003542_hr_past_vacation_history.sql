create table public.hr_vacation_past_gozo (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null, company_id uuid not null, employment_contract_id uuid not null, cycle_start date not null,
 starts_on date not null, ends_on date not null, notes text not null check(length(btrim(notes))>0),
 already_counted boolean not null default false, created_at timestamptz not null default now(),
 foreign key(tenant_id,company_id,employment_contract_id,cycle_start) references public.hr_vacation_cycle_reviews(tenant_id,company_id,employment_contract_id,cycle_start) on delete restrict,
 check(ends_on>=starts_on and ends_on-starts_on<30),
 unique(tenant_id,company_id,employment_contract_id,starts_on,ends_on)
);
alter table public.hr_vacation_past_gozo enable row level security;
revoke all on public.hr_vacation_past_gozo from public,anon,authenticated;
grant select,insert on public.hr_vacation_past_gozo to authenticated;
create policy past_gozo_read on public.hr_vacation_past_gozo for select to authenticated using(app_private.can_access_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));
create policy past_gozo_insert on public.hr_vacation_past_gozo for insert to authenticated with check(app_private.can_manage_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));
create function app_private.hr_guard_past_gozo() returns trigger language plpgsql security invoker set search_path='' as $$
declare v public.hr_vacation_cycle_reviews%rowtype; n integer; documented integer; reserved integer;
begin
 if new.starts_on is null or new.ends_on is null or new.ends_on<new.starts_on or new.ends_on >= (now() at time zone 'America/Sao_Paulo')::date then raise exception 'Informe um gozo já encerrado';end if;
 n:=new.ends_on-new.starts_on+1;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.tenant_id::text||':'||new.company_id::text||':'||new.employment_contract_id::text,0));
 select * into v from public.hr_vacation_cycle_reviews where tenant_id=new.tenant_id and company_id=new.company_id and employment_contract_id=new.employment_contract_id and cycle_start=new.cycle_start for update;
 if not found then raise exception 'Confira o período e saldo primeiro';end if;
 if new.starts_on<=v.acquisition_end then raise exception 'Gozo anterior ao fim da aquisição: confira o período correspondente';end if;
 if exists(select 1 from public.hr_vacation_past_gozo h where h.tenant_id=new.tenant_id and h.company_id=new.company_id and h.employment_contract_id=new.employment_contract_id and h.starts_on<=new.ends_on and h.ends_on>=new.starts_on) or exists(select 1 from public.employee_occurrences h where h.tenant_id=new.tenant_id and h.company_id=new.company_id and h.employment_contract_id=new.employment_contract_id and h.occurrence_type='vacation' and h.status='active' and h.starts_on<=new.ends_on and h.ends_on>=new.starts_on) then raise exception 'Já existe gozo neste intervalo';end if;
 select coalesce(sum(ends_on-starts_on+1),0)::int into documented from public.hr_vacation_past_gozo where tenant_id=new.tenant_id and company_id=new.company_id and employment_contract_id=new.employment_contract_id and cycle_start=new.cycle_start;
 if new.already_counted then
  if documented+n>v.external_taken_days then raise exception 'O número de dias ainda sem datas é insuficiente';end if;
 else
  select coalesce(sum(ends_on-starts_on+1),0)::int into reserved from public.employee_occurrences where tenant_id=new.tenant_id and company_id=new.company_id and employment_contract_id=new.employment_contract_id and vacation_cycle_start=new.cycle_start and occurrence_type='vacation' and status='active';
  if v.external_taken_days+n+v.sold_days+reserved>v.entitlement_days then raise exception 'Gozo excede o saldo conferido';end if;
  update public.hr_vacation_cycle_reviews set external_taken_days=external_taken_days+n,reviewed_at=now() where tenant_id=new.tenant_id and company_id=new.company_id and employment_contract_id=new.employment_contract_id and cycle_start=new.cycle_start;
  if not found then raise exception 'Não foi possível atualizar o saldo';end if;
 end if;
 return new;
end $$;
create trigger hr_guard_past_gozo before insert on public.hr_vacation_past_gozo for each row execute function app_private.hr_guard_past_gozo();
create function app_private.hr_preserve_past_gozo_review() returns trigger language plpgsql security invoker set search_path='' as $$
declare documented integer;
begin
 select coalesce(sum(ends_on-starts_on+1),0)::int into documented from public.hr_vacation_past_gozo where tenant_id=new.tenant_id and company_id=new.company_id and employment_contract_id=new.employment_contract_id and cycle_start=new.cycle_start;
 if new.external_taken_days<documented then raise exception 'Dias gozados não podem ser inferiores ao histórico com datas';end if;
 if exists(select 1 from public.hr_vacation_past_gozo h where h.tenant_id=new.tenant_id and h.company_id=new.company_id and h.employment_contract_id=new.employment_contract_id and h.cycle_start=new.cycle_start and h.starts_on<=new.acquisition_end) then raise exception 'Período aquisitivo conflita com gozo histórico';end if;
 return new;
end $$;
create trigger hr_preserve_past_gozo_review before update on public.hr_vacation_cycle_reviews for each row execute function app_private.hr_preserve_past_gozo_review();
revoke all on function app_private.hr_guard_past_gozo(),app_private.hr_preserve_past_gozo_review() from public,anon;
grant execute on function app_private.hr_guard_past_gozo(),app_private.hr_preserve_past_gozo_review() to authenticated;
