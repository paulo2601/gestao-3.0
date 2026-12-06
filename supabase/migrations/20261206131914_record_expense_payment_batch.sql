CREATE OR REPLACE FUNCTION public.record_expense_payment_batch(p_tenant_id uuid, p_company_id uuid, p_account_id uuid, p_settled_on date, p_batch_id uuid, p_items jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_item record; v_result record; v_count integer:=0;
begin
 if auth.uid() is null then raise exception 'authentication required'; end if;
 if p_batch_id is null or p_settled_on is null or p_settled_on>current_date then raise exception 'invalid batch or payment date'; end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' then raise exception 'invalid payment items'; end if;
 if jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>500 then raise exception 'select between 1 and 500 expenses'; end if;
 if (select count(distinct i.installment_id) from jsonb_to_recordset(p_items) as i(installment_id uuid,amount numeric))<>jsonb_array_length(p_items) then raise exception 'duplicate or missing installment'; end if;
 if not exists(select 1 from public.financial_accounts a where a.id=p_account_id and a.tenant_id=p_tenant_id and a.company_id=p_company_id and a.status='active') then raise exception 'active account from expense company required'; end if;
 for v_item in select * from jsonb_to_recordset(p_items) as i(installment_id uuid,amount numeric) order by installment_id loop
  if v_item.amount is null or v_item.amount<=0 or round(v_item.amount,2)<>v_item.amount then raise exception 'invalid amount'; end if;
  if not exists(select 1 from public.financial_installments fi join public.financial_entries e on e.id=fi.entry_id and e.tenant_id=fi.tenant_id and e.company_id=fi.company_id where fi.id=v_item.installment_id and fi.tenant_id=p_tenant_id and fi.company_id=p_company_id and e.entry_type='expense') then raise exception 'expense not found in company'; end if;
  select * into strict v_result from public.record_financial_settlement(p_tenant_id,p_company_id,v_item.installment_id,p_account_id,p_settled_on,v_item.amount,'expense-batch:'||p_batch_id::text||':'||v_item.installment_id::text,'Pagamento em lote '||p_batch_id::text,false);
  if v_result.financial_status<>'paid' or v_result.settled_total<>v_result.installment_amount or v_result.remaining_amount<>0 then raise exception 'expense balance changed; refresh and review the batch'; end if;
  v_count:=v_count+1;
 end loop;
 return v_count;
end; $function$;
revoke all on function public.record_expense_payment_batch(uuid,uuid,uuid,date,uuid,jsonb) from public,anon;
grant execute on function public.record_expense_payment_batch(uuid,uuid,uuid,date,uuid,jsonb) to authenticated;
