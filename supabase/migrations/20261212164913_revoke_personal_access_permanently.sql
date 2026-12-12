alter table app_private.personal_access_environments add column if not exists revoked_at timestamptz, add column if not exists revoked_by uuid;
alter table app_private.personal_access_environments add constraint personal_access_revoked_blocked check (revoked_at is null or status='blocked');
CREATE OR REPLACE FUNCTION app_private.set_personal_access_status(p_tenant uuid, p_blocked boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_env app_private.personal_access_environments%rowtype;
begin
 if auth.uid() is null or not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501';end if;
 if p_blocked is null then raise exception 'Status inválido.';end if;
 select * into strict v_env from app_private.personal_access_environments where tenant_id=p_tenant for update;
 if v_env.revoked_at is not null then raise exception 'Acesso excluído. Não é possível reativá-lo.';end if;
 update app_private.personal_access_environments set status=case when p_blocked then 'blocked' when v_env.owner_user_id is null then 'pending' else 'active' end where tenant_id=p_tenant;
 update public.tenants set status=case when p_blocked then 'inactive' else 'active' end where id=p_tenant;
 update public.tenant_memberships set status=case when p_blocked then 'inactive' else 'active' end where tenant_id=p_tenant and user_id=v_env.owner_user_id;
 update public.company_memberships set status=case when p_blocked then 'inactive' else 'active' end where tenant_id=p_tenant and user_id=v_env.owner_user_id;
end $function$
;
CREATE OR REPLACE FUNCTION app_private.list_personal_access()
 RETURNS TABLE(tenant_id uuid, display_name text, owner_email text, status text, created_at timestamp with time zone, invited_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501';end if;
 return query select e.tenant_id,e.display_name,e.owner_email,e.status,e.created_at,e.invited_at from app_private.personal_access_environments e where e.revoked_at is null order by e.created_at desc;
end $function$
;
CREATE OR REPLACE FUNCTION app_private.reserve_personal_access(p_name text, p_email text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_name text:=btrim(coalesce(p_name,'')); v_email text:=lower(btrim(coalesce(p_email,''))); v_tenant uuid;v_company uuid;v_user uuid;v_existing app_private.personal_access_environments%rowtype;
begin
 if auth.uid() is null or not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501';end if;
 if length(v_name)<2 or length(v_name)>160 or length(v_email)>320 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise exception 'Nome ou e-mail inválido.';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('personal-access:'||v_email,0));
 select * into v_existing from app_private.personal_access_environments where owner_email=v_email for update;
 if found then
   if v_existing.revoked_at is not null then raise exception 'Este e-mail teve o acesso excluído e não pode ser convidado novamente por esta tela.';end if;
   if v_existing.status<>'pending' or v_existing.owner_user_id is not null then raise exception 'Este e-mail já possui um ambiente pessoal.';end if;
   return v_existing.tenant_id;
 end if;
 select id into v_user from auth.users where lower(email)=v_email;
 if v_user is not null and (exists(select 1 from public.tenant_memberships where user_id=v_user) or exists(select 1 from public.company_memberships where user_id=v_user) or exists(select 1 from public.platform_operators where user_id=v_user)) then raise exception 'E-mail já vinculado a outro ambiente; utilize outro e-mail.';end if;
 insert into public.tenants(name,slug,status) values(v_name,'pessoal-'||replace(gen_random_uuid()::text,'-',''),'active') returning id into v_tenant;
 insert into public.companies(tenant_id,legal_name,trade_name,status,app_variant) values(v_tenant,'Gestão Pessoal - Novo',v_name,'active','secondary') returning id into v_company;
 insert into app_private.personal_access_environments(tenant_id,company_id,display_name,owner_email) values(v_tenant,v_company,v_name,v_email);
 return v_tenant;
end $function$
;
CREATE OR REPLACE FUNCTION app_private.claim_personal_access()
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid:=auth.uid();v_email text;v_env app_private.personal_access_environments%rowtype;
begin
 if v_user is null then return false;end if;
 select lower(email) into v_email from auth.users where id=v_user and email_confirmed_at is not null;
 if v_email is null then return false;end if;
 select * into v_env from app_private.personal_access_environments where owner_email=v_email for update;
 if not found or v_env.status='blocked' or v_env.revoked_at is not null then return false;end if;
 if v_env.owner_user_id is not null then return v_env.owner_user_id=v_user and v_env.status='active';end if;
 if exists(select 1 from public.platform_operators where user_id=v_user) or exists(select 1 from public.tenant_memberships where user_id=v_user) or exists(select 1 from public.company_memberships where user_id=v_user) then raise exception 'Conta já vinculada a outro ambiente.';end if;
 update app_private.personal_access_environments set owner_user_id=v_user,status='active' where tenant_id=v_env.tenant_id;
 insert into public.tenant_memberships(tenant_id,user_id,role,status) values(v_env.tenant_id,v_user,'tenant_owner','active');
 insert into public.company_memberships(tenant_id,company_id,user_id,role,status) values(v_env.tenant_id,v_env.company_id,v_user,'company_admin','active');
 return true;
end $function$
;
create or replace function app_private.revoke_personal_access(p_tenant uuid) returns void language plpgsql security definer set search_path='' as $$
declare v_env app_private.personal_access_environments%rowtype;
begin
 if auth.uid() is null or not public.is_platform_operator() then raise exception 'Acesso administrativo negado' using errcode='42501';end if;
 select * into strict v_env from app_private.personal_access_environments where tenant_id=p_tenant for update;
 if v_env.revoked_at is not null then return;end if;
 perform app_private.set_personal_access_status(p_tenant,true);
 update app_private.personal_access_environments set revoked_at=now(),revoked_by=auth.uid() where tenant_id=p_tenant;
end $$;
create or replace function public.revoke_personal_access(p_tenant uuid) returns void language sql security invoker set search_path='' as $$ select app_private.revoke_personal_access(p_tenant); $$;
revoke all on function app_private.revoke_personal_access(uuid),public.revoke_personal_access(uuid) from public,anon;
grant execute on function app_private.revoke_personal_access(uuid),public.revoke_personal_access(uuid) to authenticated;
