create or replace function public.save_personal_annual_budget(p_tenant_id uuid,p_company_id uuid,p_year integer,p_flow text,p_category_id uuid,p_cost_center_id uuid,p_annual_amount numeric,p_notes text default null) returns void
language plpgsql security invoker set search_path='' as $$
declare total_cents bigint; monthly_cents bigint; remainder_cents bigint; m integer; due date; value numeric(14,2); note_text text:=nullif(btrim(p_notes),'');
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) or not app_private.is_personal_company(p_tenant_id,p_company_id) then raise exception 'Sem autorização para este orçamento pessoal';end if;
 if p_year is null or p_year not between 2020 and 2100 or p_flow is null or p_flow not in ('income','expense') or p_annual_amount is null or p_annual_amount<0 or p_annual_amount>999999999999.99 or round(p_annual_amount,2)<>p_annual_amount then raise exception 'Ano ou valor anual inválido';end if;
 if not exists(select 1 from public.financial_categories c where c.id=p_category_id and c.tenant_id=p_tenant_id and c.company_id=p_company_id and c.status='active' and c.kind in(p_flow,'both')) then raise exception 'Selecione uma categoria ativa e compatível';end if;
 if p_cost_center_id is not null and not exists(select 1 from public.cost_centers c where c.id=p_cost_center_id and c.tenant_id=p_tenant_id and c.company_id=p_company_id and c.status='active') then raise exception 'Responsável inválido';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_tenant_id::text||p_company_id::text||p_year::text,0));
 total_cents:=round(p_annual_amount*100)::bigint;monthly_cents:=total_cents/12;remainder_cents:=total_cents%12;
 for m in 1..12 loop
  due:=make_date(p_year,m,1);value:=(monthly_cents+case when m<=remainder_cents then 1 else 0 end)::numeric/100;
  insert into public.budget_plans(tenant_id,company_id,cost_center_id,category_id,competence_month,planned_amount,source_kind,flow_type,notes,created_by)
  values(p_tenant_id,p_company_id,p_cost_center_id,p_category_id,due,value,'manual',p_flow,note_text,auth.uid())
  on conflict (tenant_id,company_id,(coalesce(cost_center_id,'00000000-0000-0000-0000-000000000000'::uuid)),(coalesce(category_id,'00000000-0000-0000-0000-000000000000'::uuid)),competence_month,source_kind,flow_type) do update set planned_amount=excluded.planned_amount,notes=coalesce(excluded.notes,budget_plans.notes),updated_at=now();
  if p_flow='expense' then
   insert into public.budget_limits(tenant_id,company_id,cost_center_id,category_id,competence_month,limit_amount,notes,created_by)
   values(p_tenant_id,p_company_id,p_cost_center_id,p_category_id,due,value,note_text,auth.uid())
   on conflict (tenant_id,company_id,(coalesce(cost_center_id,'00000000-0000-0000-0000-000000000000'::uuid)),(coalesce(category_id,'00000000-0000-0000-0000-000000000000'::uuid)),competence_month) where status='active' do update set limit_amount=excluded.limit_amount,notes=coalesce(excluded.notes,budget_limits.notes),updated_at=now();
  end if;
 end loop;
end $$;
revoke all on function public.save_personal_annual_budget(uuid,uuid,integer,text,uuid,uuid,numeric,text) from public,anon;
grant execute on function public.save_personal_annual_budget(uuid,uuid,integer,text,uuid,uuid,numeric,text) to authenticated;
