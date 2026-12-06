create table public.hr_vacation_cycle_reviews (
 tenant_id uuid not null, company_id uuid not null, employment_contract_id uuid not null,
 cycle_start date not null, acquisition_start date not null, acquisition_end date not null, concession_end date not null,
 entitlement_days integer not null check(entitlement_days between 0 and 30),
 external_taken_days integer not null default 0 check(external_taken_days between 0 and 30),
 sold_days integer not null default 0 check(sold_days between 0 and 10),
 notes text not null default '',
 reviewed_at timestamptz not null default now(),
 primary key(tenant_id,company_id,employment_contract_id,cycle_start),
 foreign key(tenant_id,company_id,employment_contract_id) references public.employment_contracts(tenant_id,company_id,id) on delete restrict,
 check(acquisition_end>=acquisition_start and concession_end>acquisition_end),
 check(external_taken_days+sold_days<=entitlement_days and sold_days<=entitlement_days/3)
);
alter table public.hr_vacation_cycle_reviews enable row level security;
revoke all on public.hr_vacation_cycle_reviews from public,anon;
grant select,insert,update on public.hr_vacation_cycle_reviews to authenticated;
create policy vacation_review_read on public.hr_vacation_cycle_reviews for select to authenticated using(app_private.can_access_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));
create policy vacation_review_insert on public.hr_vacation_cycle_reviews for insert to authenticated with check(app_private.can_manage_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));
create policy vacation_review_update on public.hr_vacation_cycle_reviews for update to authenticated using(app_private.can_manage_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh')) with check(app_private.can_manage_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));
alter table public.employee_occurrences add column vacation_cycle_start date;
alter table public.employee_occurrences add constraint employee_occurrences_vacation_cycle_fk foreign key(tenant_id,company_id,employment_contract_id,vacation_cycle_start) references public.hr_vacation_cycle_reviews(tenant_id,company_id,employment_contract_id,cycle_start);
alter table public.employee_occurrences add constraint employee_occurrences_vacation_cycle_kind check(vacation_cycle_start is null or occurrence_type='vacation');
create function public.hr_schedule_reviewed_vacation(p_tenant uuid,p_company uuid,p_contract uuid,p_cycle date,p_start date,p_end date,p_notes text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v public.hr_vacation_cycle_reviews%rowtype; n integer; total integer; periods integer; max_period integer; result uuid;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant,p_company) or not public.platform_module_allowed(p_tenant,'rh') then raise exception 'Sem autorização para programar férias';end if;
 if p_start is null or p_end is null or p_end<p_start then raise exception 'Confira o período de gozo';end if;
 n:=p_end-p_start+1;
 select * into v from public.hr_vacation_cycle_reviews where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and cycle_start=p_cycle for update;
 if not found then raise exception 'Confirme o período aquisitivo antes de programar';end if;
 if p_start<=v.acquisition_end then raise exception 'Gozo anterior à aquisição: exige análise específica';end if;
 if p_end>v.concession_end then raise exception 'Gozo fora do prazo concessivo: encaminhe para tratamento específico no RH';end if;
 if not exists(select 1 from public.employment_contracts where tenant_id=p_tenant and company_id=p_company and id=p_contract and status='active' and employment_type='clt') then raise exception 'Vínculo CLT ativo não encontrado';end if;
 if exists(select 1 from public.employee_occurrences where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and occurrence_type='vacation' and status='active' and starts_on<=p_end and ends_on>=p_start) then raise exception 'Já existe gozo de férias neste intervalo';end if;
 if exists(select 1 from public.employee_occurrences where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and occurrence_type='vacation' and status='active' and vacation_cycle_start is null) then raise exception 'Existem férias antigas sem vínculo com o período aquisitivo. Confira o histórico com o RH antes de usar este fluxo.';end if;
 select coalesce(sum(ends_on-starts_on+1),0)::int,count(*)::int,coalesce(max(ends_on-starts_on+1),0) into total,periods,max_period from public.employee_occurrences where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and occurrence_type='vacation' and status='active' and vacation_cycle_start=p_cycle;
 if n<5 or total+n+v.external_taken_days+v.sold_days>v.entitlement_days then raise exception 'Dias de gozo incompatíveis com o saldo conferido';end if;
 if periods>=3 then raise exception 'Limite de três períodos de gozo cadastrados';end if;
 if v.external_taken_days=0 and total+n+v.sold_days=v.entitlement_days and greatest(max_period,n)<14 then raise exception 'Ao menos um período deve ter 14 dias corridos';end if;
 if exists(select 1 from public.payroll_closings where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and status='closed' and competence_month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date) then raise exception 'Há folha fechada nesse período. Não altere o histórico automaticamente';end if;
 if exists(select 1 from public.employee_attendance_daily where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and attendance_date between p_start and p_end and (status<>'vacation' or check_in is not null or check_out is not null)) then raise exception 'Há registros de ponto no período. Confira a frequência antes de programar';end if;
 insert into public.employee_occurrences(tenant_id,company_id,employment_contract_id,occurrence_type,starts_on,ends_on,days_count,excused,payroll_effect,description,status,vacation_cycle_start)
 values(p_tenant,p_company,p_contract,'vacation',p_start,p_end,n,true,'none',nullif(p_notes,''),'active',p_cycle) returning id into result;
 insert into public.employee_attendance_daily(tenant_id,company_id,employment_contract_id,attendance_date,status,notes,source_system)
 select p_tenant,p_company,p_contract,p_start+g,'vacation',nullif(p_notes,''),'gestao-3.0' from generate_series(0,n-1) g
 on conflict(tenant_id,company_id,employment_contract_id,attendance_date) do nothing;
 return result;
end $$;
revoke all on function public.hr_schedule_reviewed_vacation(uuid,uuid,uuid,date,date,date,text) from public,anon;
grant execute on function public.hr_schedule_reviewed_vacation(uuid,uuid,uuid,date,date,date,text) to authenticated;
