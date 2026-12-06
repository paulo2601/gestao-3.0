create table public.hr_compliance_not_applicable (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null, company_id uuid not null, employment_contract_id uuid not null,
 document_key text not null check(document_key in ('nr06','nr10','nr12','nr18','nr33','nr35','os')),
 reason text not null check(length(btrim(reason))>0),
 updated_at timestamptz not null default now(),
 unique(tenant_id,company_id,employment_contract_id,document_key),
 foreign key(tenant_id,company_id,employment_contract_id) references public.employment_contracts(tenant_id,company_id,id) on delete restrict
);
alter table public.hr_compliance_not_applicable enable row level security;
revoke all on public.hr_compliance_not_applicable from public,anon;
grant select,insert,update,delete on public.hr_compliance_not_applicable to authenticated;
create policy hr_na_read on public.hr_compliance_not_applicable for select to authenticated using(app_private.can_access_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));
create policy hr_na_insert on public.hr_compliance_not_applicable for insert to authenticated with check(app_private.can_manage_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));
create policy hr_na_update on public.hr_compliance_not_applicable for update to authenticated using(app_private.can_manage_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh')) with check(app_private.can_manage_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));
create policy hr_na_delete on public.hr_compliance_not_applicable for delete to authenticated using(app_private.can_manage_company(tenant_id,company_id) and public.platform_module_allowed(tenant_id,'rh'));

create function app_private.hr_compliance_group(t text, n text) returns text language sql immutable security invoker set search_path='' as $$
 select case when t='aso' then 'aso' when t<>'other' then null
 when lower(coalesce(n,'')) ~ '^([[:space:]]*ordem de servi|[[:space:]]*os[[:space:]]*$|[[:space:]]*nr[[:space:]-]*0?1([^0-9]|$))' then 'os'
 when lower(coalesce(n,'')) ~ '^[[:space:]]*nr[[:space:]-]*0?(6|10|12|18|33|35)([^0-9]|$)' then 'nr'||lpad(substring(lower(n) from '^[[:space:]]*nr[[:space:]-]*0?(6|10|12|18|33|35)(?:[^0-9]|$)'),2,'0')
 else null end
$$;
create function app_private.hr_compliance_identity(t text,n text) returns text language sql immutable security invoker set search_path='' as $$
 select case app_private.hr_compliance_group(t,n)
 when 'nr18' then case when lower(n) like '%elevador%' then 'nr18lift' when lower(n) like '%pemt%' then 'nr18platform' else 'nr18' end
 when 'nr33' then case when lower(n) like '%salvamento%' then 'nr33rescue' else 'nr33' end
 else app_private.hr_compliance_group(t,n) end
$$;
create function app_private.hr_guard_compliance_document() returns trigger language plpgsql security invoker set search_path='' as $$
declare k text; g text;
begin
 g:=app_private.hr_compliance_group(new.document_type,new.document_number);k:=app_private.hr_compliance_identity(new.document_type,new.document_number);
 if k is null or new.status not in ('valid','expired') then return new;end if;
 if tg_op='UPDATE' and (new.tenant_id,new.company_id,new.employment_contract_id,new.document_type,new.document_number,new.issued_on,new.expires_on,new.status) is not distinct from (old.tenant_id,old.company_id,old.employment_contract_id,old.document_type,old.document_number,old.issued_on,old.expires_on,old.status) then return new;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.tenant_id::text||':'||new.company_id::text||':'||new.employment_contract_id::text||':'||g,0));
 if exists(select 1 from public.hr_compliance_not_applicable a where a.tenant_id=new.tenant_id and a.company_id=new.company_id and a.employment_contract_id=new.employment_contract_id and a.document_key=g) then raise exception 'Documento marcado como Não se aplica. Reative a exigência antes de cadastrar.';end if;
 if exists(select 1 from public.employee_documents d where d.tenant_id=new.tenant_id and d.company_id=new.company_id and d.employment_contract_id=new.employment_contract_id and d.id<>new.id and app_private.hr_compliance_identity(d.document_type,d.document_number)=k and d.status in ('valid','expired','replaced') and d.issued_on is not distinct from new.issued_on) then raise exception 'Documento já cadastrado para esta emissão. Edite o original.' using errcode='23505';end if;
 if tg_op='INSERT' and exists(select 1 from public.employee_documents d where d.tenant_id=new.tenant_id and d.company_id=new.company_id and d.employment_contract_id=new.employment_contract_id and app_private.hr_compliance_identity(d.document_type,d.document_number)=k and d.status in ('valid','expired') and (d.issued_on is null or new.issued_on is null or d.issued_on>=new.issued_on or d.expires_on is null or d.expires_on>=new.issued_on or (d.status='valid' and d.expires_on >= (now() at time zone 'America/Sao_Paulo')::date))) then raise exception 'Já existe documento deste treinamento/ASO. Edite o original ou cadastre renovação após o vencimento.' using errcode='23505';end if;
 return new;
end $$;
create trigger hr_guard_compliance_document before insert or update on public.employee_documents for each row execute function app_private.hr_guard_compliance_document();
create function app_private.hr_guard_compliance_na() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.tenant_id::text||':'||new.company_id::text||':'||new.employment_contract_id::text||':'||new.document_key,0));
 if exists(select 1 from public.employee_documents d where d.tenant_id=new.tenant_id and d.company_id=new.company_id and d.employment_contract_id=new.employment_contract_id and app_private.hr_compliance_group(d.document_type,d.document_number)=new.document_key and d.status in ('valid','expired')) then raise exception 'Já existe documento deste tipo. Preserve o registro e revise a aplicabilidade com o RH.';end if;
 return new;
end $$;
create trigger hr_guard_compliance_na before insert or update on public.hr_compliance_not_applicable for each row execute function app_private.hr_guard_compliance_na();
revoke all on function app_private.hr_compliance_group(text,text),app_private.hr_compliance_identity(text,text),app_private.hr_guard_compliance_document(),app_private.hr_guard_compliance_na() from public,anon;
grant execute on function app_private.hr_compliance_group(text,text),app_private.hr_compliance_identity(text,text),app_private.hr_guard_compliance_document(),app_private.hr_guard_compliance_na() to authenticated;
