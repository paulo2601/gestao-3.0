begin;
alter table public.financial_entries add column if not exists is_personal_settlement_reimbursement boolean not null default false;
CREATE OR REPLACE FUNCTION app_private.create_personal_finance_link(p_tenant_id uuid, p_company_id uuid, p_account_id uuid, p_event_date date, p_entry_type text, p_person_name text, p_description text, p_notes text, p_reference text)
 RETURNS TABLE(financial_entry_id uuid, financial_settlement_id uuid, financial_account_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_category uuid; v_entry uuid; v_installment uuid; v_fin_settlement uuid; v_amount numeric(14,2); v_account_company uuid;
begin
  if p_entry_type not in ('income','expense') then raise exception 'invalid personal settlement financial type'; end if;
  if p_event_date is null or p_event_date>current_date then raise exception 'A movimentação bancária não pode ter data futura.'; end if;
  select a.company_id into v_account_company from public.financial_accounts a where a.tenant_id=p_tenant_id and a.id=p_account_id and a.status='active'; if v_account_company is null or not app_private.can_manage_company(p_tenant_id,v_account_company) then raise exception 'Conta financeira não encontrada ou sem permissão.'; end if;
  if p_company_id='a01d9c46-fc5b-46ef-b742-5e54dca94d01'::uuid and v_account_company<>p_company_id then raise exception 'Selecione uma conta do Gestão Pessoal.';end if;
  v_amount := nullif(split_part(p_reference,'|',1),'')::numeric;
  if v_amount is null or v_amount<=0 then raise exception 'invalid personal settlement amount'; end if;
  v_category:=app_private.personal_settlement_category(p_tenant_id,v_account_company);
  select r.entry_id,r.installment_id into v_entry,v_installment from public.create_single_financial_entry(
    p_tenant_id,v_account_company,p_entry_type,
    'Acerto pessoal · '||btrim(p_person_name)||' · '||btrim(p_description),
    btrim(p_person_name),v_category,null,date_trunc('month',p_event_date)::date,p_event_date,v_amount,
    nullif(btrim(coalesce(p_notes,'')),'')
  ) r;
  select r.settlement_id into v_fin_settlement from public.record_financial_settlement(
    p_tenant_id,v_account_company,v_installment,p_account_id,p_event_date,v_amount,
    'personal-settlement:'||split_part(p_reference,'|',2),nullif(btrim(coalesce(p_notes,'')),'')
  ) r;
  if p_company_id='a01d9c46-fc5b-46ef-b742-5e54dca94d01'::uuid and p_entry_type='income' and exists(
    select 1 from public.personal_settlement_movements m join public.personal_settlement_items i on i.settlement_id=m.settlement_id and i.tenant_id=m.tenant_id and i.company_id=m.company_id
    where m.id::text=split_part(p_reference,'|',2) and m.tenant_id=p_tenant_id and m.company_id=p_company_id and i.card_transaction_id is not null
  ) then
    update public.financial_entries set include_in_budget=false,is_personal_settlement_reimbursement=true where id=v_entry and tenant_id=p_tenant_id and company_id=v_account_company;
  end if;
  return query select v_entry,v_fin_settlement,p_account_id;
end;$function$;
do $$ declare v text; w text; begin
 v:=pg_get_viewdef('public.finance_monthly_items'::regclass,false);
 w:=replace(v, E'AND (fe.id = fib.entry_id))))\nUNION ALL', E'AND (fe.id = fib.entry_id))))\n  WHERE NOT fe.is_personal_settlement_reimbursement\nUNION ALL');
 if v=w then raise exception 'finance_monthly_items financial branch changed';end if;
 execute 'create or replace view public.finance_monthly_items as '||w;
end $$;
notify pgrst,'reload schema';
commit;
