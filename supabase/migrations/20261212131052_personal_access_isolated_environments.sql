-- Separate application identity from the legacy fixed company.
alter table public.companies add column if not exists app_variant text not null default 'primary' check (app_variant in ('primary','secondary'));
update public.companies set app_variant='secondary' where id='a01d9c46-fc5b-46ef-b742-5e54dca94d01'::uuid and app_variant='primary';
create table if not exists app_private.personal_access_environments (
 tenant_id uuid primary key references public.tenants(id),
 company_id uuid not null unique references public.companies(id),
 display_name text not null,
 owner_email text not null unique check(owner_email=lower(btrim(owner_email))),
 owner_user_id uuid unique references auth.users(id),
 status text not null default 'pending' check(status in ('pending','active','blocked')),
 created_at timestamptz not null default now(),
 invited_at timestamptz
);
alter table app_private.personal_access_environments enable row level security;
revoke all on app_private.personal_access_environments from public,anon,authenticated;
create or replace function app_private.is_personal_company(p_tenant_id uuid,p_company_id uuid) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.companies c where c.id=p_company_id and c.tenant_id=p_tenant_id and c.app_variant='secondary');
$$;
revoke all on function app_private.is_personal_company(uuid,uuid) from public,anon;
grant execute on function app_private.is_personal_company(uuid,uuid) to authenticated;
-- New dedicated tenants can only have their one designated company and intended owner.
create or replace function app_private.guard_personal_company() returns trigger language plpgsql security definer set search_path='' as $$
declare v_company uuid;
begin
 if tg_op='UPDATE' and (old.app_variant<>new.app_variant or old.tenant_id<>new.tenant_id) then raise exception 'A identidade do ambiente não pode ser alterada.';end if;
 select e.company_id into v_company from app_private.personal_access_environments e where e.tenant_id=new.tenant_id;
 if found and (new.id<>v_company or new.app_variant<>'secondary') then raise exception 'Ambiente pessoal exclusivo.';end if;
 return new;
end $$;
drop trigger if exists guard_personal_company on public.companies;
create trigger guard_personal_company before insert or update on public.companies for each row execute function app_private.guard_personal_company();
create or replace function app_private.guard_personal_membership() returns trigger language plpgsql security definer set search_path='' as $$
declare v_env app_private.personal_access_environments%rowtype;
begin
 select * into v_env from app_private.personal_access_environments where tenant_id=new.tenant_id;
 if found then
   if v_env.owner_user_id is null or new.user_id<>v_env.owner_user_id then raise exception 'Vínculo não autorizado no ambiente pessoal.';end if;
   if tg_table_name='company_memberships' and (to_jsonb(new)->>'company_id')::uuid<>v_env.company_id then raise exception 'Empresa não autorizada.';end if;
   if new.status='active' and v_env.status<>'active' then raise exception 'Ambiente pessoal bloqueado.';end if;
 elsif new.status='active' and exists(select 1 from app_private.personal_access_environments e where e.owner_user_id=new.user_id) then
   raise exception 'Este usuário tem acesso exclusivo ao Gestão Pessoal.';
 end if;
 return new;
end $$;
drop trigger if exists guard_personal_tenant_membership on public.tenant_memberships;
create trigger guard_personal_tenant_membership before insert or update on public.tenant_memberships for each row execute function app_private.guard_personal_membership();
drop trigger if exists guard_personal_company_membership on public.company_memberships;
create trigger guard_personal_company_membership before insert or update on public.company_memberships for each row execute function app_private.guard_personal_membership();
-- Metadata only. No operator is made a member of a customer's tenant.
create or replace function app_private.reserve_personal_access(p_name text,p_email text) returns uuid language plpgsql security definer set search_path='' as $$
declare v_name text:=btrim(coalesce(p_name,'')); v_email text:=lower(btrim(coalesce(p_email,''))); v_tenant uuid;v_company uuid;v_user uuid;v_existing app_private.personal_access_environments%rowtype;
begin
 if auth.uid() is null or not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501';end if;
 if length(v_name)<2 or length(v_name)>160 or length(v_email)>320 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'Nome ou e-mail inválido.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('personal-access:'||v_email,0));
 select * into v_existing from app_private.personal_access_environments where owner_email=v_email;
 if found then
   if v_existing.status<>'pending' or v_existing.owner_user_id is not null then raise exception 'Este e-mail já possui um ambiente pessoal.';end if;
   return v_existing.tenant_id;
 end if;
 select id into v_user from auth.users where lower(email)=v_email;
 if v_user is not null and (exists(select 1 from public.tenant_memberships where user_id=v_user) or exists(select 1 from public.company_memberships where user_id=v_user) or exists(select 1 from public.platform_operators where user_id=v_user)) then raise exception 'E-mail já vinculado a outro ambiente; utilize outro e-mail.';end if;
 insert into public.tenants(name,slug,status) values(v_name,'pessoal-'||replace(gen_random_uuid()::text,'-',''),'active') returning id into v_tenant;
 insert into public.companies(tenant_id,legal_name,trade_name,status,app_variant) values(v_tenant,'Gestão Pessoal - Novo',v_name,'active','secondary') returning id into v_company;
 insert into app_private.personal_access_environments(tenant_id,company_id,display_name,owner_email) values(v_tenant,v_company,v_name,v_email);
 return v_tenant;
end $$;
create or replace function public.reserve_personal_access(p_name text,p_email text) returns uuid language sql security invoker set search_path='' as $$ select app_private.reserve_personal_access(p_name,p_email); $$;
-- Claim uses the verified email from auth.users, not a client-supplied email or editable JWT metadata.
create or replace function app_private.claim_personal_access() returns boolean language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();v_email text;v_env app_private.personal_access_environments%rowtype;
begin
 if v_user is null then return false;end if;
 select lower(email) into v_email from auth.users where id=v_user and email_confirmed_at is not null;
 if v_email is null then return false;end if;
 select * into v_env from app_private.personal_access_environments where owner_email=v_email for update;
 if not found or v_env.status='blocked' then return false;end if;
 if v_env.owner_user_id is not null then return v_env.owner_user_id=v_user and v_env.status='active';end if;
 if exists(select 1 from public.platform_operators where user_id=v_user) or exists(select 1 from public.tenant_memberships where user_id=v_user) or exists(select 1 from public.company_memberships where user_id=v_user) then raise exception 'Conta já vinculada a outro ambiente.';end if;
 update app_private.personal_access_environments set owner_user_id=v_user,status='active' where tenant_id=v_env.tenant_id;
 insert into public.tenant_memberships(tenant_id,user_id,role,status) values(v_env.tenant_id,v_user,'tenant_owner','active');
 insert into public.company_memberships(tenant_id,company_id,user_id,role,status) values(v_env.tenant_id,v_env.company_id,v_user,'company_admin','active');
 return true;
end $$;
create or replace function public.claim_personal_access() returns boolean language sql security invoker set search_path='' as $$ select app_private.claim_personal_access(); $$;
create or replace function app_private.list_personal_access() returns table(tenant_id uuid,display_name text,owner_email text,status text,created_at timestamptz,invited_at timestamptz)
 language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501';end if;
 return query select e.tenant_id,e.display_name,e.owner_email,e.status,e.created_at,e.invited_at from app_private.personal_access_environments e order by e.created_at desc;
end $$;
create or replace function public.list_personal_access() returns table(tenant_id uuid,display_name text,owner_email text,status text,created_at timestamptz,invited_at timestamptz) language sql stable security invoker set search_path='' as $$ select * from app_private.list_personal_access(); $$;
create or replace function app_private.mark_personal_invited(p_tenant uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501';end if;
 update app_private.personal_access_environments set invited_at=now() where tenant_id=p_tenant and status='pending';
end $$;
create or replace function public.mark_personal_invited(p_tenant uuid) returns void language sql security invoker set search_path='' as $$ select app_private.mark_personal_invited(p_tenant); $$;
create or replace function app_private.set_personal_access_status(p_tenant uuid,p_blocked boolean) returns void language plpgsql security definer set search_path='' as $$
declare v_env app_private.personal_access_environments%rowtype;
begin
 if auth.uid() is null or not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501';end if;
 if p_blocked is null then raise exception 'Status inválido.';end if;
 select * into strict v_env from app_private.personal_access_environments where tenant_id=p_tenant for update;
 update app_private.personal_access_environments set status=case when p_blocked then 'blocked' when v_env.owner_user_id is null then 'pending' else 'active' end where tenant_id=p_tenant;
 update public.tenants set status=case when p_blocked then 'inactive' else 'active' end where id=p_tenant;
 update public.tenant_memberships set status=case when p_blocked then 'inactive' else 'active' end where tenant_id=p_tenant and user_id=v_env.owner_user_id;
 update public.company_memberships set status=case when p_blocked then 'inactive' else 'active' end where tenant_id=p_tenant and user_id=v_env.owner_user_id;
end $$;
create or replace function public.set_personal_access_status(p_tenant uuid,p_blocked boolean) returns void language sql security invoker set search_path='' as $$ select app_private.set_personal_access_status(p_tenant,p_blocked); $$;
revoke all on function public.reserve_personal_access(text,text) from public,anon;
grant execute on function public.reserve_personal_access(text,text) to authenticated;
revoke all on function public.claim_personal_access() from public,anon;
grant execute on function public.claim_personal_access() to authenticated;
revoke all on function public.list_personal_access() from public,anon;
grant execute on function public.list_personal_access() to authenticated;
revoke all on function public.mark_personal_invited(uuid) from public,anon;
grant execute on function public.mark_personal_invited(uuid) to authenticated;
revoke all on function public.set_personal_access_status(uuid,boolean) from public,anon;
grant execute on function public.set_personal_access_status(uuid,boolean) to authenticated;
revoke all on function app_private.reserve_personal_access(text,text) from public,anon;
grant execute on function app_private.reserve_personal_access(text,text) to authenticated;
revoke all on function app_private.claim_personal_access() from public,anon;
grant execute on function app_private.claim_personal_access() to authenticated;
revoke all on function app_private.list_personal_access() from public,anon;
grant execute on function app_private.list_personal_access() to authenticated;
revoke all on function app_private.mark_personal_invited(uuid) from public,anon;
grant execute on function app_private.mark_personal_invited(uuid) to authenticated;
revoke all on function app_private.set_personal_access_status(uuid,boolean) from public,anon;
grant execute on function app_private.set_personal_access_status(uuid,boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.platform_module_allowed(p_tenant uuid, p_module text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_plan uuid;v_status text;v_enabled boolean;
begin
 if auth.uid() is null then return false; end if;
 if not exists(select 1 from public.tenant_memberships m join public.tenants t on t.id=m.tenant_id
 where m.tenant_id=p_tenant and m.user_id=auth.uid() and m.status='active' and t.status='active') then return false; end if;
 if exists(select 1 from app_private.personal_access_environments e where e.tenant_id=p_tenant) then
  return exists(select 1 from app_private.personal_access_environments e where e.tenant_id=p_tenant and e.owner_user_id=auth.uid() and e.status='active') and p_module in ('dashboard','financeiro','bancos','cartoes','limites','particular');
 end if;
 select s.plan_id,s.status into v_plan,v_status from public.platform_tenant_subscriptions s
 where s.tenant_id=p_tenant order by s.created_at desc,s.id desc limit 1;
 if v_plan is null then
  return exists(select 1 from public.platform_legacy_tenant_exemptions e where e.tenant_id=p_tenant);
 end if;
 if v_status not in ('active','trial') then return false; end if;
 select coalesce(o.habilitado,pm.habilitado,false) into v_enabled
 from public.platform_module_catalog c
 left join public.platform_plan_modules pm on pm.modulo=c.modulo and pm.plan_id=v_plan
 left join public.platform_tenant_module_overrides o on o.modulo=c.modulo and o.tenant_id=p_tenant
 where c.modulo=p_module and c.ativo;
 return coalesce(v_enabled,false);
end;$function$
;
CREATE OR REPLACE FUNCTION public.platform_master_link_customer_owner(p_tenant uuid, p_email text, p_company_name text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid;v_company uuid;v_email text:=lower(btrim(coalesce(p_email,'')));v_name text:=btrim(coalesce(p_company_name,''));
begin
 if not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501'; end if;
 if v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or length(v_email)>320 or length(v_name)<2 or length(v_name)>160 then raise exception 'E-mail ou empresa inválidos'; end if;
 if exists(select 1 from app_private.personal_access_environments e where e.tenant_id=p_tenant) then raise exception 'Use Gestão de acessos pessoais.';end if;
 perform 1 from public.tenants where id=p_tenant and status='active' for update;
 if not found then raise exception 'Cliente inexistente ou inativo'; end if;
 select id into v_user from auth.users where lower(email)=v_email and email_confirmed_at is not null;
 if v_user is null then raise exception 'Usuário não encontrado ou e-mail não confirmado'; end if;
 if exists(select 1 from public.tenant_memberships where user_id=v_user and tenant_id<>p_tenant and status='active') then raise exception 'Usuário já vinculado a outro cliente'; end if;
 if exists(select 1 from public.tenant_memberships where tenant_id=p_tenant and role='tenant_owner' and user_id<>v_user and status='active') then raise exception 'Cliente já possui responsável'; end if;
 select id into v_company from public.companies where tenant_id=p_tenant and legal_name=v_name and status='active' order by created_at limit 1;
 if v_company is null and exists(select 1 from public.companies where tenant_id=p_tenant and legal_name=v_name and status='inactive') then raise exception 'Empresa inativa; reative antes de vincular'; end if;
 if v_company is null then insert into public.companies(tenant_id,legal_name,trade_name,status) values(p_tenant,v_name,v_name,'active') returning id into v_company; end if;
 insert into public.tenant_memberships(tenant_id,user_id,role,status) values(p_tenant,v_user,'tenant_owner','active')
 on conflict(tenant_id,user_id) do update set role='tenant_owner',status='active',updated_at=now();
 insert into public.company_memberships(tenant_id,company_id,user_id,role,status) values(p_tenant,v_company,v_user,'company_admin','active')
 on conflict(company_id,user_id) do update set role='company_admin',status='active',updated_at=now();
 return v_company;
end;$function$
;
CREATE OR REPLACE FUNCTION public.platform_master_tenants()
 RETURNS TABLE(id uuid, name text, slug text, status text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501'; end if;
 return query select t.id,t.name,t.slug,t.status,t.created_at from public.tenants t where not exists(select 1 from app_private.personal_access_environments e where e.tenant_id=t.id) order by t.created_at desc;
end;$function$
;
CREATE OR REPLACE FUNCTION public.platform_master_save_tenant(p_id uuid, p_name text, p_slug text, p_status text DEFAULT 'active'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid;
begin
 if not public.is_platform_operator() then raise exception 'Acesso negado' using errcode='42501'; end if;
 if length(trim(coalesce(p_name,''))) < 2 or length(trim(coalesce(p_name,''))) > 160 then raise exception 'Nome inválido'; end if;
 if coalesce(p_slug,'') !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(p_slug)>80 then raise exception 'Identificador inválido'; end if;
 if p_status not in ('active','inactive') then raise exception 'Status inválido'; end if;
 if p_id is not null and exists(select 1 from app_private.personal_access_environments e where e.tenant_id=p_id) then raise exception 'Use Gestão de acessos pessoais.';end if;
 if p_id is null then
  insert into public.tenants(name,slug,status) values(trim(p_name),p_slug,p_status) returning id into v_id;
 else
  update public.tenants set name=trim(p_name),slug=p_slug,status=p_status,updated_at=now() where id=p_id returning id into v_id;
  if v_id is null then raise exception 'Cliente não encontrado'; end if;
 end if;
 return v_id;
end;$function$
;
CREATE OR REPLACE FUNCTION app_private.can_manage_personal_settlement_row(p_tenant_id uuid, p_company_id uuid, p_owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
select auth.uid() is not null
 and app_private.can_manage_company(p_tenant_id,p_company_id)
 and (p_owner_id=auth.uid() or app_private.is_personal_company(p_tenant_id,p_company_id));
$function$
;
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
  if app_private.is_personal_company(p_tenant_id,p_company_id) and v_account_company<>p_company_id then raise exception 'Selecione uma conta do Gestão Pessoal.';end if;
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
  if app_private.is_personal_company(p_tenant_id,p_company_id) and p_entry_type='income' and exists(
    select 1 from public.personal_settlement_movements m join public.personal_settlement_items i on i.settlement_id=m.settlement_id and i.tenant_id=m.tenant_id and i.company_id=m.company_id
    where m.id::text=split_part(p_reference,'|',2) and m.tenant_id=p_tenant_id and m.company_id=p_company_id and i.card_transaction_id is not null
  ) then
    update public.financial_entries set include_in_budget=false,is_personal_settlement_reimbursement=true where id=v_entry and tenant_id=p_tenant_id and company_id=v_account_company;
  end if;
  return query select v_entry,v_fin_settlement,p_account_id;
end;$function$
;
CREATE OR REPLACE FUNCTION app_private.link_personal_settlement_card(p_item_id uuid, p_card_id uuid, p_installments integer, p_request_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i public.personal_settlement_items%rowtype; s public.personal_settlements%rowtype; v_category uuid; v_tx uuid; v_first date; v_key text;
begin
 if auth.uid() is null then raise exception 'Autenticação necessária.'; end if;
 select * into i from public.personal_settlement_items where id=p_item_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
 if not found then raise exception 'Item não encontrado ou sem permissão.'; end if;
 select * into s from public.personal_settlements where id=i.settlement_id and tenant_id=i.tenant_id and company_id=i.company_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
 if not found or not app_private.is_personal_company(s.tenant_id,s.company_id) or s.direction<>'owes_me' then raise exception 'Cartão disponível para compras de terceiros no Gestão Pessoal.'; end if;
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
end $function$
;
CREATE OR REPLACE FUNCTION app_private.create_or_add_personal_card_item_impl(p_tenant_id uuid, p_company_id uuid, p_settlement_id uuid, p_person_name text, p_item_date date, p_description text, p_amount numeric, p_notes text, p_card_id uuid, p_installments integer, p_request_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.personal_settlements%rowtype; i_id uuid; s_id uuid; v_existing uuid;
begin
 if auth.uid() is null or p_request_id is null or p_card_id is null then raise exception 'Dados obrigatórios não informados.';end if;
 if not app_private.is_personal_company(p_tenant_id,p_company_id) or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para esta empresa.';end if;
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
end $function$
;
CREATE OR REPLACE FUNCTION app_private.change_personal_card_item_impl(p_item_id uuid, p_item_date date, p_description text, p_amount numeric, p_notes text, p_card_id uuid, p_installments integer, p_account_id uuid, p_delete boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare i public.personal_settlement_items%rowtype; s public.personal_settlements%rowtype; v_old_tx uuid; v_old_card uuid;
begin
 if auth.uid() is null then raise exception 'Autenticação necessária.';end if;
 select * into i from public.personal_settlement_items where id=p_item_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
 if not found then raise exception 'Item não encontrado ou sem permissão.';end if;
 select * into s from public.personal_settlements where id=i.settlement_id and tenant_id=i.tenant_id and company_id=i.company_id and app_private.can_manage_personal_settlement_row(tenant_id,company_id,user_id) for update;
 if not found or not app_private.is_personal_company(s.tenant_id,s.company_id) then raise exception 'Sem permissão.';end if;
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
end $function$
;
CREATE OR REPLACE FUNCTION app_private.maintain_personal_recurrence_impl(p_tenant_id uuid, p_company_id uuid, p_rule_id uuid, p_occurrence date, p_operation text, p_scope text, p_description text, p_due_date date, p_amount numeric, p_frequency text, p_interval integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 r public.financial_recurrence_rules%rowtype;
 v_next date; v_new_start date; v_new_frequency text; v_new_interval integer; v_anchor integer;
 v_entry uuid; v_installment uuid; v_previous date; v_series uuid; v_series_end date;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) or not app_private.is_personal_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para esta empresa.';end if;
 if p_operation is null or p_operation not in ('edit','delete') or p_scope is null or p_scope not in ('single','following') then raise exception 'Operação inválida.';end if;
 select coalesce(maintenance_series_id,id) into v_series from public.financial_recurrence_rules where id=p_rule_id and tenant_id=p_tenant_id and company_id=p_company_id;
 if v_series is null then raise exception 'Recorrência não encontrada.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_series::text,0));
 select * into r from public.financial_recurrence_rules where id=p_rule_id and tenant_id=p_tenant_id and company_id=p_company_id and status='active' for update;
 if not found or p_occurrence is null or p_occurrence<r.next_occurrence_date then raise exception 'A previsão foi atualizada. Recarregue o planejamento.';end if;
 if not exists(select 1 from public.finance_planning_items f where f.tenant_id=p_tenant_id and f.company_id=p_company_id and f.source_kind='financial_recurrence_forecast' and f.item_key='recurring:'||r.id::text||':'||p_occurrence::text) then raise exception 'Ocorrência não encontrada. Atualize o planejamento.';end if;
 if exists(select 1 from public.financial_recurrence_occurrences o join public.financial_recurrence_rules sibling on sibling.id=o.recurrence_rule_id and sibling.tenant_id=o.tenant_id and sibling.company_id=o.company_id where o.tenant_id=p_tenant_id and o.company_id=p_company_id and (o.recurrence_rule_id=r.id or (p_scope='following' and coalesce(sibling.maintenance_series_id,sibling.id)=v_series)) and o.occurrence_date>=p_occurrence) then raise exception 'Existem lançamentos já realizados nesta sequência. Edite-os individualmente.';end if;
 v_series_end:=r.end_date;
 if p_scope='following' then
  select case when bool_or(s.end_date is null) then null else max(s.end_date) end into v_series_end from public.financial_recurrence_rules s where s.tenant_id=p_tenant_id and s.company_id=p_company_id and coalesce(s.maintenance_series_id,s.id)=v_series and s.status='active' and (s.id=r.id or s.start_date>p_occurrence);
 end if;
 if p_operation='edit' then
  if p_due_date is null or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount or length(btrim(coalesce(p_description,'')))=0 then raise exception 'Informe descrição, vencimento e valor válidos.';end if;
  if p_scope='following' and (p_frequency is null or p_frequency not in ('weekly','monthly') or p_interval is null or p_interval<1 or p_interval>120) then raise exception 'Frequência inválida.';end if;
  if p_scope='following' and v_series_end is not null and p_due_date>v_series_end then raise exception 'O novo vencimento está após a data final da recorrência.';end if;
  if p_scope='following' and p_occurrence>r.next_occurrence_date then
   v_previous:=case when r.frequency='weekly' then p_occurrence-7*r.interval_count else app_private.month_date_clamped(p_occurrence,-r.interval_count,r.day_of_month) end;
   if p_due_date<=v_previous then raise exception 'O novo vencimento deve ser posterior à ocorrência anterior.';end if;
  end if;
 end if;
 v_next:=case when r.frequency='weekly' then p_occurrence+7*r.interval_count else app_private.month_date_clamped(p_occurrence,r.interval_count,r.day_of_month) end;
 if p_scope='single' and p_operation='edit' then
  select x.entry_id,x.installment_id into v_entry,v_installment from public.create_single_financial_entry(r.tenant_id,r.company_id,r.entry_type,p_description,r.counterparty_name,r.category_id,r.cost_center_id,date_trunc('month',p_due_date)::date,p_due_date,p_amount,r.notes) x;
  update public.financial_entries set payment_method=r.payment_method,work_id=r.work_id where id=v_entry and tenant_id=r.tenant_id and company_id=r.company_id;
  insert into public.financial_recurrence_occurrences(tenant_id,company_id,recurrence_rule_id,occurrence_date,entry_id) values(r.tenant_id,r.company_id,r.id,p_occurrence,v_entry);
 end if;
 -- Next occurrence: consume just the selected date and retain the original rule and anchor.
 if p_scope='single' and p_occurrence=r.next_occurrence_date then
  update public.financial_recurrence_rules set next_occurrence_date=v_next,status=case when r.end_date is not null and v_next>r.end_date then 'inactive' else 'active' end,updated_at=now() where id=r.id;
  return;
 end if;
 -- For a later occurrence, preserve the earlier schedule and split off the remaining sequence.
 if p_occurrence=r.next_occurrence_date then
  update public.financial_recurrence_rules set status='inactive',updated_at=now() where id=r.id;
 else
  update public.financial_recurrence_rules set end_date=p_occurrence-1,updated_at=now() where id=r.id;
 end if;
 if p_scope='following' then
  update public.financial_recurrence_rules set status='inactive',updated_at=now() where tenant_id=p_tenant_id and company_id=p_company_id and coalesce(maintenance_series_id,id)=v_series and id<>r.id and start_date>p_occurrence and status='active';
  if p_operation='delete' then return;end if;
 end if;
 if p_scope='single' then
  v_new_start:=v_next;v_new_frequency:=r.frequency;v_new_interval:=r.interval_count;v_anchor:=r.day_of_month;
 else
  v_new_start:=p_due_date;v_new_frequency:=p_frequency;v_new_interval:=p_interval;v_anchor:=extract(day from p_due_date)::integer;
 end if;
 if v_series_end is not null and v_new_start>v_series_end then return;end if;
 insert into public.financial_recurrence_rules(tenant_id,company_id,entry_type,description,counterparty_name,category_id,cost_center_id,amount,frequency,interval_count,start_date,end_date,next_occurrence_date,day_of_month,status,notes,payment_method,work_id,created_by,maintenance_series_id)
 values(r.tenant_id,r.company_id,r.entry_type,case when p_scope='single' then r.description else btrim(p_description) end,r.counterparty_name,r.category_id,r.cost_center_id,case when p_scope='single' then r.amount else p_amount end,v_new_frequency,v_new_interval,v_new_start,v_series_end,v_new_start,v_anchor,'active',r.notes,r.payment_method,r.work_id,auth.uid(),v_series);
end $function$
;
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
 or not app_private.is_personal_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para esta empresa.'; end if;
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
CREATE OR REPLACE FUNCTION app_private.close_due_personal_card_statements()
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
insert into public.card_statements(tenant_id,company_id,card_id,statement_month,due_date,statement_amount,closed_at,created_by)
select c.tenant_id,c.company_id,c.id,i.statement_month,
least(i.statement_month+(c.due_day-1),(i.statement_month+interval '1 month - 1 day')::date),
sum(i.amount),now(),null
from public.credit_cards c join public.companies co on co.id=c.company_id and co.tenant_id=c.tenant_id
join public.card_installments i on i.card_id=c.id and i.company_id=c.company_id and i.tenant_id=c.tenant_id
where co.app_variant='secondary' and c.status='active'
and (case when c.closing_day>=c.due_day then (i.statement_month-interval '1 month')::date else i.statement_month end) + (c.closing_day-1) < (now() at time zone 'America/Sao_Paulo')::date
and not exists(select 1 from public.card_statements s where s.card_id=c.id and s.tenant_id=c.tenant_id and s.company_id=c.company_id and s.statement_month=i.statement_month)
group by c.tenant_id,c.company_id,c.id,i.statement_month,c.due_day
having sum(i.amount)>0
on conflict do nothing;
$function$
;
alter policy personal_settlements_select_shared_pessoal on public.personal_settlements using (app_private.is_personal_company(tenant_id,company_id) and app_private.can_access_company(tenant_id,company_id));
alter policy personal_settlement_items_select_shared_pessoal on public.personal_settlement_items using (app_private.is_personal_company(tenant_id,company_id) and app_private.can_access_company(tenant_id,company_id) and exists(select 1 from public.personal_settlements s where s.id=personal_settlement_items.settlement_id and s.tenant_id=personal_settlement_items.tenant_id and s.company_id=personal_settlement_items.company_id));
alter policy personal_settlement_movements_select_shared_pessoal on public.personal_settlement_movements using (app_private.is_personal_company(tenant_id,company_id) and app_private.can_access_company(tenant_id,company_id) and exists(select 1 from public.personal_settlements s where s.id=personal_settlement_movements.settlement_id and s.tenant_id=personal_settlement_movements.tenant_id and s.company_id=personal_settlement_movements.company_id));
