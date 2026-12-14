create or replace function app_private.delete_unused_personal_category(p_tenant_id uuid,p_company_id uuid,p_category_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare v public.financial_categories%rowtype;
begin
 if auth.uid() is null or not app_private.is_personal_company(p_tenant_id,p_company_id) or not app_private.can_access_company(p_tenant_id,p_company_id) or not app_private.can_manage_company(p_tenant_id,p_company_id) or not public.platform_module_allowed(p_tenant_id,'financeiro') then
   raise exception 'Sem permissão para excluir esta categoria.' using errcode='42501';
 end if;
 select * into v from public.financial_categories where tenant_id=p_tenant_id and company_id=p_company_id and id=p_category_id for update;
 if not found then raise exception 'Categoria não encontrada.'; end if;
 if exists(select 1 from public.financial_entries where category_id=v.id)
 or exists(select 1 from public.financial_recurrence_rules where category_id=v.id)
 or exists(select 1 from public.card_transactions where category_id=v.id)
 or exists(select 1 from public.budget_plans where category_id=v.id)
 or exists(select 1 from public.budget_limits where category_id=v.id)
 or exists(select 1 from public.budget_annual_plans where category_id=v.id)
 or exists(select 1 from public.budget_item_treatments where category_id=v.id)
 or exists(select 1 from public.personal_benefit_movements where category_id=v.id)
 or exists(select 1 from public.payroll_finance_settings where v.id in (salary_category_id,fgts_category_id,inss_category_id,irrf_category_id))
 then raise exception 'Esta categoria possui registros vinculados. Desative-a para preservar o histórico ou reclassifique os registros antes de excluir.' using errcode='23503'; end if;
 delete from public.financial_categories where tenant_id=p_tenant_id and company_id=p_company_id and id=v.id;
 insert into public.audit_log(tenant_id,company_id,actor_user_id,action,entity_type,entity_id,metadata)
 values(p_tenant_id,p_company_id,auth.uid(),'financial_category.deleted','financial_category',v.id,jsonb_build_object('previous_category',to_jsonb(v)));
 exception when foreign_key_violation then
 raise exception 'Esta categoria possui registros vinculados. Desative-a para preservar o histórico ou reclassifique os registros antes de excluir.' using errcode='23503';
end;
$$;
revoke all on function app_private.delete_unused_personal_category(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function app_private.delete_unused_personal_category(uuid,uuid,uuid) to authenticated;
create or replace function public.delete_unused_personal_category(p_tenant_id uuid,p_company_id uuid,p_category_id uuid)
returns void language sql security invoker set search_path='' as $$ select app_private.delete_unused_personal_category(p_tenant_id,p_company_id,p_category_id); $$;
revoke all on function public.delete_unused_personal_category(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.delete_unused_personal_category(uuid,uuid,uuid) to authenticated;
