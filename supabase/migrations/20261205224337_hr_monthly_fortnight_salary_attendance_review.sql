
create or replace function app_private.hr_monthly_preview_one(t uuid,c uuid,k uuid,m date)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare salary numeric; adv numeric; credits numeric; debits numeric; base numeric; taxbase numeric; inss numeric; irrf numeric; daily numeric; last_day date; proposed jsonb; extra numeric; fix numeric; fi numeric; fr numeric; review boolean; closed boolean; old_events boolean; snapshot record; net numeric;
begin
 if m is null or extract(day from m)<>1 or m<date '2026-11-01' or m>=date '2027-01-01' then raise exception 'Prévia disponível para novembro e dezembro de 2026. Atualize as regras tributárias de 2027.';end if;
 last_day:=(m+interval '1 month - 1 day')::date;
 select ct.base_salary into salary from public.compensation_terms ct join public.employment_contracts ec on ec.id=ct.employment_contract_id and ec.tenant_id=ct.tenant_id and ec.company_id=ct.company_id where ct.tenant_id=t and ct.company_id=c and ct.employment_contract_id=k and ct.valid_from<=last_day and (ct.valid_to is null or ct.valid_to>=m) and ec.hired_on<=last_day and (ec.terminated_on is null or ec.terminated_on>=m) order by ct.valid_from desc limit 1;
 if salary is null then raise exception 'Salário da competência não encontrado';end if;
 daily:=round(salary/30,2);
 select exists(select 1 from public.payroll_closings where tenant_id=t and company_id=c and employment_contract_id=k and competence_month=m and status='closed') into closed;
 select exists(select 1 from public.payroll_events where tenant_id=t and company_id=c and employment_contract_id=k and competence_month=m and status='active' and event_kind in ('absence','dsr')) into old_events;
 with absent as (
 select distinct a.attendance_date d from public.employee_attendance_daily a where a.tenant_id=t and a.company_id=c and a.employment_contract_id=k and a.status='absence' and a.attendance_date between m-6 and last_day and not exists(select 1 from public.employee_occurrences o where o.tenant_id=t and o.company_id=c and o.employment_contract_id=k and o.status='active' and a.attendance_date between o.starts_on and o.ends_on and (o.excused or o.occurrence_type in ('medical_certificate','vacation','leave','work_accident')))
 ), weeks as (select distinct date_trunc('week',d::timestamp)::date monday from absent),
 days as (select d,'absence'::text kind,'Falta registrada no ponto'::text label from absent where d>=m
 union select monday+6,'dsr','DSR semanal' from weeks where monday+6 between m and last_day and not exists(select 1 from absent where d=monday+6)
 union select h.d,'dsr','Feriado nacional - conferir' from weeks w cross join lateral (select w.monday+g.n d from generate_series(0,6) g(n)) h where h.d between m and last_day and extract(isodow from h.d)<>7 and to_char(h.d,'MM-DD') in ('01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25') and not exists(select 1 from absent where d=h.d))
 select coalesce(jsonb_agg(jsonb_build_object('date',d,'kind',kind,'label',label,'amount',daily) order by d,kind),'[]'::jsonb) into proposed from days where daily>0 and not closed and not old_events;
 select coalesce(sum((x->>'amount')::numeric),0) into extra from jsonb_array_elements(proposed) x;
 select coalesce(sum(amount) filter(where event_kind='advance'),0),coalesce(sum(amount) filter(where event_kind in ('benefit','overtime','adjustment_earning')),0),coalesce(sum(amount) filter(where event_kind in ('absence','dsr','adjustment_deduction')),0),salary+coalesce(sum(case when event_kind='overtime' then amount when event_kind in ('absence','dsr') then -amount else 0 end),0),coalesce(bool_or(event_kind in ('benefit','adjustment_earning','adjustment_deduction')),false) into adv,credits,debits,base,review from public.payroll_events where tenant_id=t and company_id=c and employment_contract_id=k and competence_month=m and status='active';
 select coalesce(sum(v),0),coalesce(sum(v) filter(where affects_inss),0),coalesce(sum(v) filter(where affects_irrf),0) into fix,fi,fr from (select (case when kind='earning' then 1 else -1 end)*case when value_type='percent' then round(salary*value/100,2) else value end v,affects_inss,affects_irrf from public.hr_fixed_compensation_items where tenant_id=t and company_id=c and employment_contract_id=k and active and recurring and destination='payment') f;
 taxbase:=greatest(0,base-extra+fr);base:=greatest(0,base-extra+fi);
 inss:=app_private.calculate_employee_inss_2026(base);
 irrf:=app_private.calculate_irrf_table_2026(greatest(0,taxbase-greatest(inss,607.20)));
 irrf:=round(greatest(0,irrf-app_private.calculate_irrf_reduction_2026(taxbase,irrf)),2);
 net:=greatest(0,round(salary+credits-debits-adv-extra+fix-inss-irrf,2));
 if closed then
 select pc.net_before_statutory_snapshot,s.inss_amount,s.irrf_amount,l.generated_amount into snapshot from public.payroll_closings pc left join public.payroll_statutory_calculations s on s.payroll_closing_id=pc.id left join public.payroll_finance_links l on l.payroll_closing_id=pc.id and l.source_kind='net_salary' where pc.tenant_id=t and pc.company_id=c and pc.employment_contract_id=k and pc.competence_month=m and pc.status='closed';
 net:=coalesce(snapshot.generated_amount,greatest(0,snapshot.net_before_statutory_snapshot-coalesce(snapshot.inss_amount,0)-coalesce(snapshot.irrf_amount,0)));inss:=snapshot.inss_amount;irrf:=snapshot.irrf_amount;end if;
 return jsonb_build_object('contract_id',k,'salary',salary,'advance',adv,'credits',credits,'debits',debits,'fixed',fix,'inss',inss,'inss_base',base,'irrf',irrf,'net',net,'attendance',proposed,'attendance_total',extra,'manual_review',review or fix<>0 or fi<>0 or fr<>0 or old_events,'existing_closed',closed);
end;$$;
revoke all on function app_private.hr_monthly_preview_one(uuid,uuid,uuid,date) from public,anon;
grant execute on function app_private.hr_monthly_preview_one(uuid,uuid,uuid,date) to authenticated;
create or replace function public.hr_monthly_payment_preview(p_tenant_id uuid,p_company_id uuid,p_month date,p_contract_ids uuid[])
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem autorização';end if;
 if coalesce(cardinality(p_contract_ids),0)>500 then raise exception 'Selecione até 500 colaboradores';end if;
 select coalesce(jsonb_agg(app_private.hr_monthly_preview_one(p_tenant_id,p_company_id,id,p_month)),'[]'::jsonb) into result from (select distinct unnest(p_contract_ids) id) ids;return result;
end;$$;
revoke all on function public.hr_monthly_payment_preview(uuid,uuid,date,uuid[]) from public,anon;
grant execute on function public.hr_monthly_payment_preview(uuid,uuid,date,uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION public.approve_hr_fortnight(p_tenant_id uuid, p_company_id uuid, p_month date, p_half integer, p_due date, p_rows jsonb, p_filters jsonb DEFAULT '{}'::jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare item record; n integer:=0; total numeric; preview jsonb; candidate jsonb; closing_id uuid; begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem autorização';end if;
 if p_half not in (1,2) or p_month is null or p_month<date '2026-11-01' or extract(day from p_month)<>1 or p_due is null or jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)=0 then raise exception 'Confira os dados do fechamento';end if;
 if exists(select 1 from jsonb_to_recordset(p_rows) as r(contract_id uuid,amount numeric) group by r.contract_id having count(*)>1) then raise exception 'Colaborador repetido';end if;
 for item in select * from jsonb_to_recordset(p_rows) as r(contract_id uuid,amount numeric,attendance_confirmed boolean,attendance_snapshot jsonb) loop
  if item.contract_id is null or item.amount is null or item.amount<0 or round(item.amount,2)<>item.amount then raise exception 'Valor líquido inválido';end if;
  if p_half=1 then
 if item.amount>0 then perform public.approve_hr_payment(p_tenant_id,p_company_id,item.contract_id,p_month,'advance','1',p_due,item.amount);n:=n+1;end if;
 else
 if exists(select 1 from public.payroll_finance_links where tenant_id=p_tenant_id and company_id=p_company_id and source_kind='advance' and source_key='advance:'||item.contract_id::text||':'||p_month::text||':2') then raise exception 'Existe segunda quinzena antiga como vale; confira antes de fechar';end if;
 preview:=app_private.hr_monthly_preview_one(p_tenant_id,p_company_id,item.contract_id,p_month);
 if jsonb_array_length(preview->'attendance')>0 and (item.attendance_confirmed is distinct from true or item.attendance_snapshot is distinct from preview->'attendance') then raise exception 'Confira novamente os descontos do ponto e feriados';end if;
 select id into closing_id from public.payroll_closings where tenant_id=p_tenant_id and company_id=p_company_id and employment_contract_id=item.contract_id and competence_month=p_month and status='closed';
 if closing_id is null then
 for candidate in select value from jsonb_array_elements(preview->'attendance') loop
 perform public.record_payroll_event(p_tenant_id,p_company_id,item.contract_id,null,p_month,(candidate->>'date')::date,candidate->>'kind',1,(candidate->>'amount')::numeric,(candidate->>'amount')::numeric,candidate->>'label','clock-payroll:'||item.contract_id::text||':'||(candidate->>'date')||':'||(candidate->>'kind'));
 end loop;
 closing_id:=public.close_payroll(p_tenant_id,p_company_id,item.contract_id,p_month,'monthly-fortnight:'||item.contract_id::text||':'||p_month::text);
 if not (preview->>'manual_review')::boolean then perform public.calculate_payroll_statutory(p_tenant_id,p_company_id,closing_id,0,0);end if;
 end if;
 if item.amount>0 then perform public.approve_hr_payment(p_tenant_id,p_company_id,item.contract_id,p_month,'net_salary','',p_due,item.amount);n:=n+1;
 elsif exists(select 1 from public.payroll_finance_links where tenant_id=p_tenant_id and company_id=p_company_id and payroll_closing_id=closing_id and source_kind='net_salary') then raise exception 'Já existe pagamento salarial para esta folha';end if;
 end if;
 end loop;
 select coalesce(sum(generated_amount),0) into total from public.payroll_finance_links where tenant_id=p_tenant_id and company_id=p_company_id and competence_month=p_month and ((p_half=1 and source_kind='advance' and source_key like '%:1') or (p_half=2 and source_kind='net_salary'));
 insert into public.hr_fortnight_closings(tenant_id,company_id,competence_month,payroll_half,status,filters,total_amount,closed_at) values(p_tenant_id,p_company_id,p_month,p_half,'closed',coalesce(p_filters,'{}'::jsonb),total,now()) on conflict(tenant_id,company_id,competence_month,payroll_half) do update set total_amount=excluded.total_amount,status='closed',filters=excluded.filters,updated_at=now();
 return n;
end;$function$
;;
