begin;
alter table public.card_transactions add column if not exists is_third_party_purchase boolean not null default false;
alter table public.personal_settlement_items add column if not exists card_transaction_id uuid references public.card_transactions(id) on delete restrict;
create unique index if not exists personal_settlement_items_card_transaction_unique on public.personal_settlement_items(card_transaction_id) where card_transaction_id is not null;
alter table public.personal_settlement_items add constraint personal_settlement_item_card_or_bank check (card_transaction_id is null or (financial_account_id is null and financial_entry_id is null and financial_settlement_id is null));

-- Only trusted RPCs write card and settlement records; both operations commit together.
create function app_private.link_personal_settlement_card(p_item_id uuid,p_card_id uuid,p_installments integer,p_request_key text)
returns uuid language plpgsql security definer set search_path='' as $$
declare i public.personal_settlement_items%rowtype; s public.personal_settlements%rowtype; v_category uuid; v_tx uuid; v_first date; v_key text;
begin
 if auth.uid() is null then raise exception 'Autenticação necessária.'; end if;
 select * into i from public.personal_settlement_items where id=p_item_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
 if not found then raise exception 'Item não encontrado ou sem permissão.'; end if;
 select * into s from public.personal_settlements where id=i.settlement_id and tenant_id=i.tenant_id and company_id=i.company_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
 if not found or s.company_id<>'a01d9c46-fc5b-46ef-b742-5e54dca94d01'::uuid or s.direction<>'owes_me' then raise exception 'Cartão disponível para compras de terceiros no Gestão Pessoal.'; end if;
 if i.card_transaction_id is not null or i.financial_account_id is not null or i.financial_entry_id is not null or i.financial_settlement_id is not null then raise exception 'Item já possui vínculo financeiro.'; end if;
 if i.item_date is null or i.item_date>current_date then raise exception 'Informe a data efetiva da compra.'; end if;
 if not exists(select 1 from public.credit_cards cc where cc.id=p_card_id and cc.tenant_id=s.tenant_id and cc.company_id=s.company_id and cc.status='active') then raise exception 'Selecione um cartão ativo do Gestão Pessoal.'; end if;
 v_category:=app_private.personal_settlement_category(s.tenant_id,s.company_id);
 v_key:='third-party-card:'||p_request_key;
 select r.transaction_id,r.first_statement_month into v_tx,v_first from app_private.create_card_purchase_impl(s.tenant_id,s.company_id,p_card_id,i.item_date,'Acerto pessoal · '||s.person_name||' · '||i.description,s.person_name,v_category,null,i.amount,p_installments,v_key,i.notes) r;
 if v_tx is null then raise exception 'Compra não registrada.';end if;
 if exists(select 1 from public.card_statements cs where cs.tenant_id=s.tenant_id and cs.company_id=s.company_id and cs.card_id=p_card_id and cs.statement_month between v_first and (v_first+make_interval(months=>p_installments-1))::date) then raise exception 'Uma das faturas correspondentes já está fechada. Confira a data da compra.';end if;
 update public.card_transactions set is_third_party_purchase=true where id=v_tx and tenant_id=s.tenant_id and company_id=s.company_id;
 update public.personal_settlement_items set card_transaction_id=v_tx where id=i.id;
 return v_tx;
end $$;
revoke all on function app_private.link_personal_settlement_card(uuid,uuid,integer,text) from public,anon,authenticated;

create function app_private.create_or_add_personal_card_item_impl(p_tenant_id uuid,p_company_id uuid,p_settlement_id uuid,p_person_name text,p_item_date date,p_description text,p_amount numeric,p_notes text,p_card_id uuid,p_installments integer,p_request_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare s public.personal_settlements%rowtype; i_id uuid; s_id uuid; v_existing uuid;
begin
 if auth.uid() is null or p_request_id is null or p_card_id is null then raise exception 'Dados obrigatórios não informados.';end if;
 if p_company_id<>'a01d9c46-fc5b-46ef-b742-5e54dca94d01'::uuid or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para esta empresa.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_company_id::text||':'||p_request_id::text,0));
 select i.id,i.settlement_id into i_id,s_id from public.personal_settlement_items i join public.card_transactions ct on ct.id=i.card_transaction_id where i.tenant_id=p_tenant_id and i.company_id=p_company_id and ct.idempotency_key='third-party-card:'||p_request_id::text and ct.is_third_party_purchase;
 if found then
  if not exists(select 1 from public.personal_settlement_items i join public.card_transactions ct on ct.id=i.card_transaction_id where i.id=i_id and (p_settlement_id is null or i.settlement_id=p_settlement_id) and i.amount=p_amount and i.item_date=p_item_date and ct.card_id=p_card_id and ct.installment_count=p_installments) then raise exception 'Esta referência já foi utilizada com outros dados.';end if;
  return case when p_settlement_id is null then s_id else i_id end;
 end if;
 if p_settlement_id is null then
  s_id:=public.create_personal_settlement(p_tenant_id,p_company_id,p_person_name,'owes_me',p_item_date,p_description,p_amount,p_notes,null);
  select id into strict i_id from public.personal_settlement_items where settlement_id=s_id;
 else
  select * into s from public.personal_settlements where id=p_settlement_id and tenant_id=p_tenant_id and company_id=p_company_id and direction='owes_me' and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
  if not found then raise exception 'Acerto não encontrado ou sem permissão.';end if;
  s_id:=s.id;
  i_id:=public.add_personal_settlement_item(s_id,p_item_date,p_description,p_amount,p_notes,null);
 end if;
 perform app_private.link_personal_settlement_card(i_id,p_card_id,p_installments,p_request_id::text);
 return case when p_settlement_id is null then s_id else i_id end;
end $$;
revoke all on function app_private.create_or_add_personal_card_item_impl(uuid,uuid,uuid,text,date,text,numeric,text,uuid,integer,uuid) from public,anon;
grant execute on function app_private.create_or_add_personal_card_item_impl(uuid,uuid,uuid,text,date,text,numeric,text,uuid,integer,uuid) to authenticated;
create function public.create_or_add_personal_card_item(p_tenant_id uuid,p_company_id uuid,p_settlement_id uuid,p_person_name text,p_item_date date,p_description text,p_amount numeric,p_notes text,p_card_id uuid,p_installments integer,p_request_id uuid)
returns uuid language sql security invoker set search_path='' as $$ select app_private.create_or_add_personal_card_item_impl(p_tenant_id,p_company_id,p_settlement_id,p_person_name,p_item_date,p_description,p_amount,p_notes,p_card_id,p_installments,p_request_id); $$;
revoke all on function public.create_or_add_personal_card_item(uuid,uuid,uuid,text,date,text,numeric,text,uuid,integer,uuid) from public,anon;
grant execute on function public.create_or_add_personal_card_item(uuid,uuid,uuid,text,date,text,numeric,text,uuid,integer,uuid) to authenticated;

-- Prevent changes from the cards module or legacy acerto RPC from breaking the link.
create function app_private.guard_third_party_card_link() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_table_name='card_transactions' then
  if exists(select 1 from public.personal_settlement_items i where i.card_transaction_id=old.id) then raise exception 'Compra vinculada a um acerto pessoal. Edite ou exclua pelo módulo Acertos pessoais.';end if;
 else
  if tg_op='DELETE' or new.card_transaction_id is not null then raise exception 'Item vinculado ao cartão. Utilize a edição ou exclusão integrada de Acertos pessoais.';end if;
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end $$;
revoke all on function app_private.guard_third_party_card_link() from public,anon,authenticated;
create trigger guard_third_party_card_transaction before update or delete on public.card_transactions for each row when (old.is_third_party_purchase) execute function app_private.guard_third_party_card_link();
create trigger guard_third_party_card_item before update or delete on public.personal_settlement_items for each row when (old.card_transaction_id is not null) execute function app_private.guard_third_party_card_link();

create function app_private.change_personal_card_item_impl(p_item_id uuid,p_item_date date,p_description text,p_amount numeric,p_notes text,p_card_id uuid,p_installments integer,p_account_id uuid,p_delete boolean)
returns void language plpgsql security definer set search_path='' as $$
declare i public.personal_settlement_items%rowtype; s public.personal_settlements%rowtype; v_old_tx uuid; v_old_card uuid;
begin
 if auth.uid() is null then raise exception 'Autenticação necessária.';end if;
 select * into i from public.personal_settlement_items where id=p_item_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
 if not found then raise exception 'Item não encontrado ou sem permissão.';end if;
 select * into s from public.personal_settlements where id=i.settlement_id and tenant_id=i.tenant_id and company_id=i.company_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
 if not found or s.company_id<>'a01d9c46-fc5b-46ef-b742-5e54dca94d01'::uuid then raise exception 'Sem permissão.';end if;
 if p_card_id is not null and p_account_id is not null then raise exception 'Selecione apenas cartão ou banco.';end if;
 v_old_tx:=i.card_transaction_id;
 if v_old_tx is not null then
  select card_id into v_old_card from public.card_transactions where id=v_old_tx and tenant_id=s.tenant_id and company_id=s.company_id and is_third_party_purchase for update;
  if not found then raise exception 'Compra vinculada não encontrada.';end if;
  if exists(select 1 from public.card_installments ci join public.card_statements cs on cs.card_id=ci.card_id and cs.company_id=ci.company_id and cs.tenant_id=ci.tenant_id and cs.statement_month=ci.statement_month where ci.transaction_id=v_old_tx) then raise exception 'A compra está em uma fatura fechada. Não é possível alterar ou excluir o vínculo.';end if;
  update public.personal_settlement_items set card_transaction_id=null where id=i.id;
  perform public.delete_card_purchase(s.tenant_id,s.company_id,v_old_tx);
 end if;
 if p_delete then perform public.delete_personal_settlement_item(i.id);return;end if;
 perform public.update_personal_settlement_item(i.id,p_item_date,p_description,p_amount,p_notes,p_account_id);
 if p_card_id is not null then perform app_private.link_personal_settlement_card(i.id,p_card_id,p_installments,pg_catalog.gen_random_uuid()::text);end if;
end $$;
revoke all on function app_private.change_personal_card_item_impl(uuid,date,text,numeric,text,uuid,integer,uuid,boolean) from public,anon;
grant execute on function app_private.change_personal_card_item_impl(uuid,date,text,numeric,text,uuid,integer,uuid,boolean) to authenticated;
create function public.change_personal_card_item(p_item_id uuid,p_item_date date,p_description text,p_amount numeric,p_notes text,p_card_id uuid,p_installments integer,p_account_id uuid,p_delete boolean)
returns void language sql security invoker set search_path='' as $$ select app_private.change_personal_card_item_impl(p_item_id,p_item_date,p_description,p_amount,p_notes,p_card_id,p_installments,p_account_id,p_delete); $$;
revoke all on function public.change_personal_card_item(uuid,date,text,numeric,text,uuid,integer,uuid,boolean) from public,anon;
grant execute on function public.change_personal_card_item(uuid,date,text,numeric,text,uuid,integer,uuid,boolean) to authenticated;

-- Keep third-party charges in card statements/limits and cash-flow obligations, but out of personal spending summaries.
do $$ declare v text; w text; begin
 v:=pg_get_viewdef('public.finance_monthly_items'::regclass,false);
 w:=replace(v,'WHERE (ct.source_financial_installment_id IS NULL);','WHERE (ct.source_financial_installment_id IS NULL AND NOT ct.is_third_party_purchase);');
 if v=w then raise exception 'finance_monthly_items definition changed';end if;
 execute 'create or replace view public.finance_monthly_items as '||w;
 v:=pg_get_viewdef('public.budget_limit_transaction_details_base'::regclass,false);
 w:=replace(v,'(ct.source_financial_installment_id IS NULL)','(ct.source_financial_installment_id IS NULL AND NOT ct.is_third_party_purchase)');
 if v=w then raise exception 'budget_limit_transaction_details_base definition changed';end if;
 execute 'create or replace view public.budget_limit_transaction_details_base as '||w;
end $$;
notify pgrst,'reload schema';
commit;
