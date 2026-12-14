CREATE OR REPLACE FUNCTION public.create_personal_recurring_income(p_tenant_id uuid, p_company_id uuid, p_description text, p_counterparty_name text, p_category_id uuid, p_cost_center_id uuid, p_amount numeric, p_frequency text, p_interval_count integer, p_start_date date, p_end_date date, p_notes text, p_payment_method text, p_account_id uuid, p_received boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_rule uuid;v_entry uuid;v_installment uuid;v_result record;v_today date:=(now() at time zone 'America/Sao_Paulo')::date;v_counterparty text:=nullif(btrim(p_counterparty_name),'');v_desc text:=btrim(coalesce(p_description,''));v_notes text;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) or not app_private.is_personal_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para esta empresa.';end if;
 if p_received is null or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount or v_desc='' or p_start_date is null or p_end_date is null or p_end_date<p_start_date or p_frequency is null or p_frequency not in ('monthly','weekly') or p_interval_count is null or p_interval_count not between 1 and 120 or p_payment_method is null or p_payment_method not in ('pix','debit','cash','transfer','boleto','other') then raise exception 'Informe dados válidos da receita.';end if;
 if p_received and (p_account_id is null or p_start_date>v_today) then raise exception 'Para registrar recebimento, informe uma conta e uma data de hoje ou anterior.';end if;
 if p_account_id is not null and not exists(select 1 from public.financial_accounts a where a.id=p_account_id and a.tenant_id=p_tenant_id and a.company_id=p_company_id and a.status='active') then raise exception 'Conta bancária inválida.';end if;
 if not exists(select 1 from public.financial_categories k where k.id=p_category_id and k.tenant_id=p_tenant_id and k.company_id=p_company_id and k.kind in ('income','both') and k.status='active') then raise exception 'Categoria de receita inválida.';end if;
 if p_cost_center_id is not null and not exists(select 1 from public.cost_centers k where k.id=p_cost_center_id and k.tenant_id=p_tenant_id and k.company_id=p_company_id and k.status='active') then raise exception 'Responsável inválido.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('personal-recurring-income:'||p_company_id::text,0));
 if exists(select 1 from public.financial_recurrence_rules r where r.tenant_id=p_tenant_id and r.company_id=p_company_id and r.entry_type='income' and r.amount=p_amount and r.category_id=p_category_id and r.cost_center_id is not distinct from p_cost_center_id and r.frequency=p_frequency and r.interval_count=p_interval_count and date_trunc('month',r.start_date)=date_trunc('month',p_start_date) and lower(btrim(coalesce(r.counterparty_name,'')))=lower(coalesce(v_counterparty,'')) and (v_counterparty is not null or lower(btrim(r.description))=lower(v_desc)) and (r.status='active' or exists(select 1 from public.financial_recurrence_occurrences o where o.recurrence_rule_id=r.id))) then raise exception 'Já existe uma receita recorrente semelhante nesta competência. Confira o planejamento e registre o recebimento na receita existente; não crie outra recorrência.';end if;
 v_notes:=nullif(btrim(concat_ws(E'\n',nullif(btrim(p_notes),''),case when p_account_id is not null then '[personal-planned-account:'||p_company_id::text||'::'||p_account_id::text||']' end)),'');
 insert into public.financial_recurrence_rules(tenant_id,company_id,entry_type,description,counterparty_name,category_id,cost_center_id,amount,frequency,interval_count,start_date,end_date,next_occurrence_date,day_of_month,status,notes,payment_method,created_by)
 values(p_tenant_id,p_company_id,'income',v_desc,v_counterparty,p_category_id,p_cost_center_id,p_amount,p_frequency,p_interval_count,p_start_date,p_end_date,p_start_date,extract(day from p_start_date)::int,'active',v_notes,p_payment_method,auth.uid()) returning id into v_rule;
 if p_start_date<=v_today then
  select m.entry_id into strict v_entry from public.materialize_next_financial_recurrence(v_rule) m;
  update public.financial_entries set payment_method=p_payment_method,planned_account_id=p_account_id,planned_account_company_id=case when p_account_id is not null then p_company_id end where id=v_entry and tenant_id=p_tenant_id and company_id=p_company_id;
  if p_received then
   select i.id into strict v_installment from public.financial_installments i where i.entry_id=v_entry and i.tenant_id=p_tenant_id and i.company_id=p_company_id;
   select * into strict v_result from public.record_financial_settlement(p_tenant_id,p_company_id,v_installment,p_account_id,p_start_date,p_amount,'personal-recurring-income:'||v_rule::text,'Primeira receita recebida na criação da recorrência',false);
   if v_result.financial_status<>'paid' or not exists(select 1 from public.financial_account_movements m where m.source_id=v_result.settlement_id and m.account_id=p_account_id and m.direction='inflow' and m.amount=p_amount) then raise exception 'Recebimento não confirmado. Nenhuma recorrência foi criada.';end if;
  end if;
 end if;
 return v_rule;
end $function$;
CREATE OR REPLACE FUNCTION public.delete_financial_installment_scope(p_tenant_id uuid, p_company_id uuid, p_installment_id uuid, p_scope text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ declare v_entry_id uuid; v_number integer; v_rule uuid; v_occurrence date; v_series uuid; begin if auth.uid() is null then raise exception 'authentication required'; end if; if not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'not authorized for company'; end if; if p_scope not in ('single','following') then raise exception 'invalid maintenance scope'; end if; select i.entry_id,i.installment_number into v_entry_id,v_number from public.financial_installments i where i.tenant_id=p_tenant_id and i.company_id=p_company_id and i.id=p_installment_id for update; if not found then raise exception 'financial installment not found'; end if; if exists(select 1 from public.financial_installments i join public.financial_settlements s on s.tenant_id=i.tenant_id and s.company_id=i.company_id and s.installment_id=i.id where i.tenant_id=p_tenant_id and i.company_id=p_company_id and i.entry_id=v_entry_id and (i.installment_number=v_number or (p_scope='following' and i.installment_number>=v_number))) then raise exception 'settled financial installments cannot be deleted'; end if; if exists(select 1 from public.payroll_finance_links l where l.tenant_id=p_tenant_id and l.company_id=p_company_id and l.financial_entry_id=v_entry_id) or exists(select 1 from public.measurement_finance_links l where l.tenant_id=p_tenant_id and l.company_id=p_company_id and l.financial_entry_id=v_entry_id) then raise exception 'linked financial entry cannot be deleted manually'; end if; if app_private.is_personal_company(p_tenant_id,p_company_id) then
 select o.recurrence_rule_id,o.occurrence_date,coalesce(r.maintenance_series_id,r.id) into v_rule,v_occurrence,v_series from public.financial_recurrence_occurrences o join public.financial_recurrence_rules r on r.id=o.recurrence_rule_id and r.tenant_id=o.tenant_id and r.company_id=o.company_id where o.tenant_id=p_tenant_id and o.company_id=p_company_id and o.entry_id=v_entry_id;
 if v_rule is not null then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_series::text,0));
  if p_scope='following' then
   if exists(select 1 from public.financial_recurrence_occurrences o join public.financial_recurrence_rules r on r.id=o.recurrence_rule_id and r.tenant_id=o.tenant_id and r.company_id=o.company_id where o.tenant_id=p_tenant_id and o.company_id=p_company_id and coalesce(r.maintenance_series_id,r.id)=v_series and o.occurrence_date>v_occurrence) then raise exception 'Existem parcelas posteriores já registradas. Exclua os lançamentos posteriores individualmente antes de encerrar a sequência.';end if;
   update public.financial_recurrence_rules r set status='inactive',updated_at=now() where r.tenant_id=p_tenant_id and r.company_id=p_company_id and coalesce(r.maintenance_series_id,r.id)=v_series and r.start_date>=v_occurrence;
   update public.financial_recurrence_rules r set end_date=least(coalesce(r.end_date,'9999-12-31'::date),v_occurrence-1),status=case when r.next_occurrence_date>=v_occurrence then 'inactive' else r.status end,updated_at=now() where r.tenant_id=p_tenant_id and r.company_id=p_company_id and coalesce(r.maintenance_series_id,r.id)=v_series and r.start_date<v_occurrence and (r.end_date is null or r.end_date>=v_occurrence);
  elsif exists(select 1 from public.financial_recurrence_rules r where r.id=v_rule and r.status='active' and r.next_occurrence_date<=v_occurrence) then
   raise exception 'A recorrência foi alterada. Atualize o planejamento antes de excluir.';
  end if;
 end if;
 end if;
 if p_scope='following' and not app_private.is_personal_company(p_tenant_id,p_company_id) then update public.financial_recurrence_rules r set end_date=least(coalesce(r.end_date,'9999-12-31'::date),(select min(o.occurrence_date)-1 from public.financial_recurrence_occurrences o where o.entry_id=v_entry_id)),updated_at=now() where r.id in (select o.recurrence_rule_id from public.financial_recurrence_occurrences o where o.entry_id=v_entry_id) and r.tenant_id=p_tenant_id and r.company_id=p_company_id; end if; delete from public.financial_recurrence_occurrences o where o.tenant_id=p_tenant_id and o.company_id=p_company_id and o.entry_id=v_entry_id; delete from public.financial_installments i where i.tenant_id=p_tenant_id and i.company_id=p_company_id and i.entry_id=v_entry_id and (i.installment_number=v_number or (p_scope='following' and i.installment_number>=v_number)); if not exists(select 1 from public.financial_installments i where i.tenant_id=p_tenant_id and i.company_id=p_company_id and i.entry_id=v_entry_id) then delete from public.financial_entries e where e.tenant_id=p_tenant_id and e.company_id=p_company_id and e.id=v_entry_id; end if; end; $function$;
create or replace function public.create_personal_single_income(p_tenant_id uuid,p_company_id uuid,p_description text,p_counterparty_name text,p_category_id uuid,p_cost_center_id uuid,p_due_date date,p_amount numeric,p_payment_method text,p_account_id uuid,p_notes text,p_received boolean,p_idempotency_key text,p_include_in_budget boolean default true)
returns uuid language plpgsql security invoker set search_path='' as $$
declare v_entry uuid;v_installment uuid;v_result record;v_today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if auth.uid() is null or not app_private.is_personal_company(p_tenant_id,p_company_id) or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para este ambiente.' using errcode='42501';end if;
 if p_received is null or p_due_date is null or p_payment_method is null or p_payment_method not in ('pix','debit','cash','transfer','boleto','other') then raise exception 'Informe os dados da receita.';end if;
 if p_received and (p_due_date>v_today or p_account_id is null) then raise exception 'Para receber, informe uma conta e uma data de hoje ou anterior.';end if;
 if p_account_id is not null and not exists(select 1 from public.financial_accounts a where a.id=p_account_id and a.tenant_id=p_tenant_id and a.company_id=p_company_id and a.status='active') then raise exception 'Conta bancária inválida.';end if;
 if p_received then
  if p_idempotency_key is null or length(btrim(p_idempotency_key)) not between 1 and 200 then raise exception 'Identificador de recebimento inválido.';end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant_id::text||':'||p_company_id::text||':'||btrim(p_idempotency_key),0));
  select i.entry_id into v_entry from public.financial_settlements s join public.financial_installments i on i.id=s.installment_id and i.tenant_id=s.tenant_id and i.company_id=s.company_id join public.financial_entries e on e.id=i.entry_id and e.tenant_id=i.tenant_id and e.company_id=i.company_id where s.tenant_id=p_tenant_id and s.company_id=p_company_id and s.idempotency_key=btrim(p_idempotency_key) and s.account_id=p_account_id and s.amount=p_amount and s.settled_on=p_due_date and e.entry_type='income' and e.description=btrim(p_description) and e.category_id=p_category_id and e.cost_center_id is not distinct from p_cost_center_id and e.payment_method=p_payment_method;
  if found then return v_entry;end if;
 end if;
 select e.entry_id,e.installment_id into strict v_entry,v_installment from public.create_single_financial_entry(p_tenant_id,p_company_id,'income',p_description,p_counterparty_name,p_category_id,p_cost_center_id,date_trunc('month',p_due_date)::date,p_due_date,p_amount,p_notes) e;
 update public.financial_entries set payment_method=p_payment_method,include_in_budget=coalesce(p_include_in_budget,true) where tenant_id=p_tenant_id and company_id=p_company_id and id=v_entry;
 if not found then raise exception 'Não foi possível atualizar a receita.';end if;
 if p_account_id is not null then perform public.set_financial_entry_planned_account(p_tenant_id,p_company_id,v_entry,p_account_id);end if;
 if p_received then
  select * into strict v_result from public.record_financial_settlement(p_tenant_id,p_company_id,v_installment,p_account_id,p_due_date,p_amount,p_idempotency_key,'Recebimento confirmado no lançamento',false);
  if v_result.financial_status is distinct from 'paid' or not exists(select 1 from public.financial_account_movements m where m.tenant_id=p_tenant_id and m.company_id=p_company_id and m.account_id=p_account_id and m.source_id=v_result.settlement_id and m.direction='inflow' and m.amount=p_amount and m.movement_on=p_due_date) then raise exception 'Recebimento não confirmado; nenhum lançamento foi criado.';end if;
 end if;
 return v_entry;
end; $$;
revoke all on function public.create_personal_single_income(uuid,uuid,text,text,uuid,uuid,date,numeric,text,uuid,text,boolean,text,boolean) from public,anon,authenticated;
grant execute on function public.create_personal_single_income(uuid,uuid,text,text,uuid,uuid,date,numeric,text,uuid,text,boolean,text,boolean) to authenticated;
