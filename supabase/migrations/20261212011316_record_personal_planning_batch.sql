CREATE OR REPLACE FUNCTION public.record_personal_planning_batch(p_tenant_id uuid, p_company_id uuid, p_account_id uuid, p_settled_on date, p_batch_id uuid, p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 v_item record; v_current record; v_result record; v_count integer:=0;
 v_rule uuid; v_series uuid; v_due date; v_entry uuid; v_installment uuid; v_statement uuid; v_card uuid;
 v_amount numeric; v_matches integer;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id)
 or not exists(select 1 from public.companies c where c.tenant_id=p_tenant_id and c.id=p_company_id and lower(btrim(c.legal_name))='gestão pessoal - novo') then raise exception 'Sem permissão para esta empresa.'; end if;
 if p_batch_id is null or p_settled_on is null or p_settled_on>current_date then raise exception 'Data de pagamento ou lote inválido.'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'Seleção inválida.'; end if;
 if jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>500 then raise exception 'Selecione de 1 a 500 despesas.'; end if;
 if (select count(distinct x.item_key) from jsonb_to_recordset(p_items) x(item_key text,amount numeric))<>jsonb_array_length(p_items) then raise exception 'Há despesas duplicadas ou sem identificação.'; end if;
 if not exists(select 1 from public.financial_accounts a where a.id=p_account_id and a.tenant_id=p_tenant_id and a.company_id=p_company_id and a.status='active') then raise exception 'Selecione uma conta bancária ativa da empresa.'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('personal-planning-batch:'||p_company_id::text,0));
 -- Check every item before making any change. Any error rolls back the entire transaction.
 for v_item in select * from jsonb_to_recordset(p_items) x(item_key text,amount numeric) loop
   if v_item.amount is null or v_item.amount<=0 or round(v_item.amount,2)<>v_item.amount then raise exception 'Valor inválido.'; end if;
   select count(*),max(f.amount) into v_matches,v_amount from public.finance_planning_items f where f.tenant_id=p_tenant_id and f.company_id=p_company_id and f.item_key=v_item.item_key and f.entry_type='expense';
   if v_matches<>1 or v_amount is distinct from v_item.amount then raise exception 'Uma despesa selecionada foi alterada ou já foi paga. Atualize a lista.'; end if;
 end loop;
 -- Chronological order lets the existing single-occurrence maintenance split later forecasts safely.
 for v_item in select x.item_key,x.amount,f.source_kind,f.due_date from jsonb_to_recordset(p_items) x(item_key text,amount numeric)
 join public.finance_planning_items f on f.tenant_id=p_tenant_id and f.company_id=p_company_id and f.item_key=x.item_key and f.entry_type='expense'
 order by f.due_date,x.item_key loop
   v_installment:=null; v_statement:=null;
   if v_item.source_kind='financial_installment' then
     v_installment:=split_part(v_item.item_key,':',2)::uuid;
   elsif v_item.source_kind='financial_recurrence_forecast' then
     v_rule:=split_part(v_item.item_key,':',2)::uuid; v_due:=split_part(v_item.item_key,':',3)::date;
     select coalesce(r.maintenance_series_id,r.id) into strict v_series from public.financial_recurrence_rules r where r.id=v_rule and r.tenant_id=p_tenant_id and r.company_id=p_company_id;
     -- An earlier selected occurrence may have split this rule; resolve its surviving series by date.
     select f.*,r.id as rule_id into strict v_current from public.finance_planning_items f join public.financial_recurrence_rules r on r.id=split_part(f.item_key,':',2)::uuid and r.tenant_id=f.tenant_id and r.company_id=f.company_id
       where f.tenant_id=p_tenant_id and f.company_id=p_company_id and f.source_kind='financial_recurrence_forecast' and f.entry_type='expense' and f.due_date=v_due and coalesce(r.maintenance_series_id,r.id)=v_series;
     if v_current.amount is distinct from v_item.amount then raise exception 'O valor da recorrência foi alterado. Atualize a lista.'; end if;
     perform public.maintain_personal_recurrence(p_tenant_id,p_company_id,v_current.rule_id,v_due,'edit','single',v_current.description,v_due,v_item.amount,null,null);
     select o.entry_id into strict v_entry from public.financial_recurrence_occurrences o where o.tenant_id=p_tenant_id and o.company_id=p_company_id and o.recurrence_rule_id=v_current.rule_id and o.occurrence_date=v_due;
     select fi.id into strict v_installment from public.financial_installments fi where fi.tenant_id=p_tenant_id and fi.company_id=p_company_id and fi.entry_id=v_entry;
   elsif v_item.source_kind='card_statement' then
     v_card:=split_part(v_item.item_key,':',2)::uuid; v_due:=split_part(v_item.item_key,':',3)::date;
     select cs.id into v_statement from public.card_statements cs where cs.tenant_id=p_tenant_id and cs.company_id=p_company_id and cs.card_id=v_card and cs.statement_month=v_due;
     if v_statement is null then select s.statement_id into strict v_statement from public.close_card_statement(p_tenant_id,p_company_id,v_card,v_due) s; end if;
     select b.remaining_amount into strict v_amount from public.credit_card_statement_balances b where b.statement_id=v_statement;
     if v_amount is distinct from v_item.amount then raise exception 'O saldo da fatura foi alterado. Atualize a lista.'; end if;
     select * into strict v_result from public.record_card_statement_payment(p_tenant_id,p_company_id,v_statement,p_account_id,p_settled_on,v_item.amount,'personal-batch:'||p_batch_id::text||':'||v_item.item_key,'Pagamento em lote');
     if v_result.remaining_amount is distinct from 0::numeric or v_result.payment_status is distinct from 'paid' then raise exception 'A fatura não foi liquidada integralmente.'; end if;
   else raise exception 'Tipo de despesa não permitido.'; end if;
   if v_installment is not null then
     if not exists(select 1 from public.financial_installments fi join public.financial_entries e on e.id=fi.entry_id and e.tenant_id=fi.tenant_id and e.company_id=fi.company_id where fi.id=v_installment and fi.tenant_id=p_tenant_id and fi.company_id=p_company_id and e.entry_type='expense') then raise exception 'Despesa não encontrada.'; end if;
     select * into strict v_result from public.record_financial_settlement(p_tenant_id,p_company_id,v_installment,p_account_id,p_settled_on,v_item.amount,'personal-batch:'||p_batch_id::text||':'||v_item.item_key,'Pagamento em lote',false);
     if v_result.financial_status is distinct from 'paid' or v_result.remaining_amount is distinct from 0::numeric or v_result.settled_total is distinct from v_result.installment_amount then raise exception 'O saldo da despesa foi alterado. Atualize a lista.'; end if;
   end if;
   v_count:=v_count+1;
 end loop;
 if v_count<>jsonb_array_length(p_items) then raise exception 'A seleção foi alterada. Nenhuma baixa confirmada.'; end if;
 return v_count;
end $function$
;
revoke all on function public.record_personal_planning_batch(uuid,uuid,uuid,date,uuid,jsonb) from public,anon;
grant execute on function public.record_personal_planning_batch(uuid,uuid,uuid,date,uuid,jsonb) to authenticated;
