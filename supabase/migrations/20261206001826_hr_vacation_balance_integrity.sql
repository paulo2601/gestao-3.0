CREATE OR REPLACE FUNCTION public.hr_schedule_reviewed_vacation(p_tenant uuid, p_company uuid, p_contract uuid, p_cycle date, p_start date, p_end date, p_notes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v public.hr_vacation_cycle_reviews%rowtype; n integer; total integer; periods integer; max_period integer; result uuid;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant,p_company) or not public.platform_module_allowed(p_tenant,'rh') then raise exception 'Sem autorização para programar férias';end if;
 if p_start is null or p_end is null or p_end<p_start then raise exception 'Confira o período de gozo';end if;
 n:=p_end-p_start+1;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant::text||':'||p_company::text||':'||p_contract::text,0));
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
 if v.external_taken_days=0 and periods>0 and total+n+v.sold_days=v.entitlement_days and greatest(max_period,n)<14 then raise exception 'Ao menos um período deve ter 14 dias corridos';end if;
 if exists(select 1 from public.payroll_closings where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and status='closed' and competence_month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date) then raise exception 'Há folha fechada nesse período. Não altere o histórico automaticamente';end if;
 if exists(select 1 from public.employee_attendance_daily where tenant_id=p_tenant and company_id=p_company and employment_contract_id=p_contract and attendance_date between p_start and p_end and (status<>'vacation' or check_in is not null or check_out is not null)) then raise exception 'Há registros de ponto no período. Confira a frequência antes de programar';end if;
 insert into public.employee_occurrences(tenant_id,company_id,employment_contract_id,occurrence_type,starts_on,ends_on,days_count,excused,payroll_effect,description,status,vacation_cycle_start)
 values(p_tenant,p_company,p_contract,'vacation',p_start,p_end,n,true,'none',nullif(p_notes,''),'active',p_cycle) returning id into result;
 insert into public.employee_attendance_daily(tenant_id,company_id,employment_contract_id,attendance_date,status,notes,source_system)
 select p_tenant,p_company,p_contract,p_start+g,'vacation',nullif(p_notes,''),'gestao-3.0' from generate_series(0,n-1) g
 on conflict(tenant_id,company_id,employment_contract_id,attendance_date) do nothing;
 return result;
end $function$
;
create or replace function app_private.hr_validate_vacation_review() returns trigger language plpgsql security invoker set search_path='' as $$
declare booked integer;
begin
 if new.acquisition_end >= (now() at time zone 'America/Sao_Paulo')::date then raise exception 'O período aquisitivo ainda não terminou';end if;
 select coalesce(sum(ends_on-starts_on+1),0)::int into booked from public.employee_occurrences where tenant_id=new.tenant_id and company_id=new.company_id and employment_contract_id=new.employment_contract_id and vacation_cycle_start=new.cycle_start and occurrence_type='vacation' and status='active';
 if booked+new.external_taken_days+new.sold_days>new.entitlement_days then raise exception 'Saldo incompatível com os gozos registrados';end if;
 if exists(select 1 from public.employee_occurrences where tenant_id=new.tenant_id and company_id=new.company_id and employment_contract_id=new.employment_contract_id and vacation_cycle_start=new.cycle_start and occurrence_type='vacation' and status='active' and (starts_on<=new.acquisition_end or ends_on>new.concession_end)) then raise exception 'Datas incompatíveis com gozo registrado';end if;
 if length(btrim(new.notes))=0 then raise exception 'Informe a referência da conferência';end if;
 return new;
end $$;
revoke all on function app_private.hr_validate_vacation_review() from public,anon;
grant execute on function app_private.hr_validate_vacation_review() to authenticated;
create trigger hr_validate_vacation_review before insert or update on public.hr_vacation_cycle_reviews for each row execute function app_private.hr_validate_vacation_review();
