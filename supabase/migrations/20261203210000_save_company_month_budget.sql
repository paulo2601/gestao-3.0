begin;
create or replace function public.save_company_month_budget(p_tenant_id uuid,p_company_id uuid,p_month date,p_flow text,p_category_id uuid,p_cost_center_id uuid,p_amount numeric)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem autorização para esta empresa'; end if;
 if p_month is null or date_trunc('month',p_month)::date<>p_month or p_flow is null or p_flow not in ('income','expense') or p_amount is null or p_amount<0 or round(p_amount,2)<>p_amount then raise exception 'Competência ou valor inválido'; end if;
 if not exists(select 1 from public.financial_categories c where c.id=p_category_id and c.tenant_id=p_tenant_id and c.company_id=p_company_id and c.status='active' and c.kind in(p_flow,'both')) then raise exception 'Selecione uma categoria ativa e compatível'; end if;
 if p_cost_center_id is not null and not exists(select 1 from public.cost_centers c where c.id=p_cost_center_id and c.tenant_id=p_tenant_id and c.company_id=p_company_id and c.status='active') then raise exception 'Centro de custo inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant_id::text||p_company_id::text||extract(year from p_month)::text,0));
 insert into public.budget_plans(tenant_id,company_id,cost_center_id,category_id,competence_month,planned_amount,source_kind,flow_type,notes,created_by) values(p_tenant_id,p_company_id,p_cost_center_id,p_category_id,p_month,p_amount,'manual',p_flow,'Ajuste mensal do orçamento',auth.uid())
 on conflict (tenant_id,company_id,(coalesce(cost_center_id,'00000000-0000-0000-0000-000000000000'::uuid)),(coalesce(category_id,'00000000-0000-0000-0000-000000000000'::uuid)),competence_month,source_kind,flow_type) do update set planned_amount=excluded.planned_amount,notes=excluded.notes,updated_at=now();
 if p_flow='expense' then
 insert into public.budget_limits(tenant_id,company_id,cost_center_id,category_id,competence_month,limit_amount,notes,created_by) values(p_tenant_id,p_company_id,p_cost_center_id,p_category_id,p_month,p_amount,'Ajuste mensal do orçamento',auth.uid())
 on conflict (tenant_id,company_id,(coalesce(cost_center_id,'00000000-0000-0000-0000-000000000000'::uuid)),(coalesce(category_id,'00000000-0000-0000-0000-000000000000'::uuid)),competence_month) where status='active' do update set limit_amount=excluded.limit_amount,notes=excluded.notes,updated_at=now();
 end if;
end; $$;
revoke all on function public.save_company_month_budget(uuid,uuid,date,text,uuid,uuid,numeric) from public,anon;
grant execute on function public.save_company_month_budget(uuid,uuid,date,text,uuid,uuid,numeric) to authenticated;
notify pgrst,'reload schema';
commit;
