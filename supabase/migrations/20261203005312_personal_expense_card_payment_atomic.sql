begin;
alter table public.financial_settlements add column card_transaction_id uuid references public.card_transactions(id) on delete restrict;
alter table public.financial_settlements alter column account_id drop not null;
alter table public.financial_settlements add constraint financial_settlements_one_payment_source check ((account_id is not null) <> (card_transaction_id is not null));
create unique index financial_settlements_card_transaction_unique on public.financial_settlements(card_transaction_id) where card_transaction_id is not null;
alter table public.card_transactions add column source_financial_installment_id uuid references public.financial_installments(id) on delete restrict;
create unique index card_transactions_source_financial_installment_unique on public.card_transactions(source_financial_installment_id) where source_financial_installment_id is not null;
create or replace trigger financial_settlements_record_account_movement after insert on public.financial_settlements for each row when (new.account_id is not null) execute function app_private.record_settlement_account_movement();
create function app_private.record_expense_card_payment_impl(p_tenant_id uuid,p_company_id uuid,p_installment_id uuid,p_card_id uuid,p_paid_on date,p_amount numeric,p_notes text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 v_entry public.financial_entries%rowtype;
 v_installment public.financial_installments%rowtype;
 v_existing public.financial_settlements%rowtype;
 v_transaction uuid;
 v_statement_month date;
 v_remaining numeric;
 v_key text := 'expense-card-payment:'||p_installment_id::text;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem autorização para esta empresa'; end if;
 if not exists(select 1 from public.companies c where c.id=p_company_id and c.tenant_id=p_tenant_id and lower(btrim(c.legal_name))='gestão pessoal - novo') then raise exception 'Pagamento por cartão disponível somente no Gestão Pessoal'; end if;
 if p_paid_on is null or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount then raise exception 'Data ou valor inválido'; end if;
 select * into v_installment from public.financial_installments i where i.tenant_id=p_tenant_id and i.company_id=p_company_id and i.id=p_installment_id for update;
 if not found then raise exception 'Parcela não encontrada'; end if;
 select * into v_entry from public.financial_entries e where e.id=v_installment.entry_id and e.tenant_id=p_tenant_id and e.company_id=p_company_id;
 if not found or v_entry.entry_type<>'expense' then raise exception 'Somente despesas podem ser pagas por cartão'; end if;
 select * into v_existing from public.financial_settlements s where s.tenant_id=p_tenant_id and s.company_id=p_company_id and s.idempotency_key=v_key;
 if found then
   if v_existing.amount=p_amount and v_existing.settled_on=p_paid_on and exists(select 1 from public.card_transactions ct where ct.id=v_existing.card_transaction_id and ct.card_id=p_card_id and ct.source_financial_installment_id=p_installment_id) then return v_existing.card_transaction_id; end if;
   raise exception 'Esta despesa já possui pagamento por cartão';
 end if;
 select b.remaining_amount into v_remaining from public.financial_installment_balances b where b.installment_id=p_installment_id and b.tenant_id=p_tenant_id and b.company_id=p_company_id;
 if v_remaining is null or v_remaining<=0 or p_amount<>v_remaining then raise exception 'Informe exatamente o saldo restante da despesa'; end if;
 if not exists(select 1 from public.credit_cards cc where cc.id=p_card_id and cc.tenant_id=p_tenant_id and cc.company_id=p_company_id and cc.status='active') then raise exception 'Cartão ativo não encontrado nesta empresa'; end if;
 if exists(select 1 from public.card_transactions ct where ct.tenant_id=p_tenant_id and ct.company_id=p_company_id and ct.idempotency_key=v_key) then raise exception 'Já existe uma compra com esta referência'; end if;
 select r.transaction_id,r.first_statement_month into v_transaction,v_statement_month from app_private.create_card_purchase_impl(p_tenant_id,p_company_id,p_card_id,p_paid_on,v_entry.description,v_entry.counterparty_name,v_entry.category_id,v_entry.cost_center_id,p_amount,1,v_key,p_notes) r;
 if v_transaction is null then raise exception 'Compra no cartão não registrada'; end if;
 if exists(select 1 from public.card_statements cs where cs.tenant_id=p_tenant_id and cs.company_id=p_company_id and cs.card_id=p_card_id and cs.statement_month=v_statement_month) then raise exception 'A fatura correspondente já está fechada; confira a data do pagamento'; end if;
 update public.card_transactions set source_financial_installment_id=p_installment_id where id=v_transaction and tenant_id=p_tenant_id and company_id=p_company_id;
 insert into public.financial_settlements(tenant_id,company_id,installment_id,account_id,card_transaction_id,settled_on,amount,idempotency_key,notes,settles_in_full,created_by) values(p_tenant_id,p_company_id,p_installment_id,null,v_transaction,p_paid_on,p_amount,v_key,nullif(btrim(p_notes),''),true,auth.uid());
 insert into public.audit_log(tenant_id,company_id,actor_user_id,action,entity_type,entity_id,metadata) values(p_tenant_id,p_company_id,auth.uid(),'financial_settlement.card_payment','financial_installment',p_installment_id,pg_catalog.jsonb_build_object('card_transaction_id',v_transaction,'card_id',p_card_id,'amount',p_amount,'statement_month',v_statement_month));
 return v_transaction;
end; $$;
revoke all on function app_private.record_expense_card_payment_impl(uuid,uuid,uuid,uuid,date,numeric,text) from public,anon;
grant execute on function app_private.record_expense_card_payment_impl(uuid,uuid,uuid,uuid,date,numeric,text) to authenticated;
create function public.record_expense_card_payment(p_tenant_id uuid,p_company_id uuid,p_installment_id uuid,p_card_id uuid,p_paid_on date,p_amount numeric,p_notes text default null)
returns uuid language sql security invoker set search_path='' as $$ select app_private.record_expense_card_payment_impl(p_tenant_id,p_company_id,p_installment_id,p_card_id,p_paid_on,p_amount,p_notes); $$;
revoke all on function public.record_expense_card_payment(uuid,uuid,uuid,uuid,date,numeric,text) from public,anon;
grant execute on function public.record_expense_card_payment(uuid,uuid,uuid,uuid,date,numeric,text) to authenticated;
create function app_private.guard_linked_card_payment() returns trigger language plpgsql set search_path='' as $$
begin
 raise exception 'Pagamento vinculado a uma despesa: é necessário estornar o vínculo antes de editar ou excluir';
end; $$;
revoke all on function app_private.guard_linked_card_payment() from public,anon,authenticated;
create trigger guard_linked_card_transaction before update or delete on public.card_transactions for each row when (old.source_financial_installment_id is not null) execute function app_private.guard_linked_card_payment();
create trigger guard_linked_card_settlement before update or delete on public.financial_settlements for each row when (old.card_transaction_id is not null) execute function app_private.guard_linked_card_payment();
do $$ declare v text; v_new text; begin
 v:=pg_get_viewdef('public.finance_monthly_items'::regclass,false);
 v_new:=replace(v,'csp ON (true));','csp ON (true)) WHERE ct.source_financial_installment_id IS NULL;');
 if v_new=v then raise exception 'finance_monthly_items definition changed; review required'; end if;
 execute 'create or replace view public.finance_monthly_items as '||v_new;
 v:=pg_get_viewdef('public.budget_limit_transaction_details_base'::regclass,false);
 v_new:=replace(v,'WHERE ((ct.purchase_date >=','WHERE (ct.source_financial_installment_id IS NULL AND (ct.purchase_date >=');
 if v_new=v then raise exception 'budget details definition changed; review required'; end if;
 execute 'create or replace view public.budget_limit_transaction_details_base as '||v_new;
 v:=pg_get_viewdef('public.projected_cash_flow'::regclass,false);
 v_new:=replace(v,'GROUP BY fe.tenant_id, fe.company_id, ((date_trunc(''month''::text, (s_1.settled_on)','WHERE s_1.account_id IS NOT NULL GROUP BY fe.tenant_id, fe.company_id, ((date_trunc(''month''::text, (s_1.settled_on)');
 if v_new=v then raise exception 'cash flow definition changed; review required'; end if;
 execute 'create or replace view public.projected_cash_flow as '||v_new;
end $$;
notify pgrst,'reload schema';
commit;
