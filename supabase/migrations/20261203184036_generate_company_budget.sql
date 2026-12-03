begin;
create or replace function public.generate_company_budget(p_tenant_id uuid,p_company_id uuid,p_from date,p_to date,p_cost_center_id uuid default null,p_apply boolean default false)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r record; result jsonb:='[]'::jsonb; existing boolean; created boolean;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem autorização para esta empresa'; end if;
 if p_from is null or p_to is null or p_from>p_to or date_trunc('month',p_from)::date<>p_from or date_trunc('month',p_to)::date<>p_to or extract(year from p_from)<>extract(year from p_to) then raise exception 'Selecione competências do mesmo ano'; end if;
 if p_apply then perform pg_advisory_xact_lock(hashtextextended(p_tenant_id::text||p_company_id::text||extract(year from p_from)::text,0)); end if;
 for r in
 with registered as (
  select b.competence_month as month,b.entry_type as flow,b.category_id,b.cost_center_id,
   greatest(coalesce(b.planned_amount,0),coalesce(b.realized_amount,0)+coalesce(b.pending_amount,0)) as amount,
   coalesce(b.realized_amount,0) as realized,coalesce(b.pending_amount,0) as pending
  from public.budget_monthly_items_v2 b
  where b.tenant_id=p_tenant_id and b.company_id=p_company_id and b.competence_month between p_from and p_to
    and (p_cost_center_id is null or b.cost_center_id=p_cost_center_id)
    and (b.source_kind='card_installment' or (b.source_kind='financial_installment' and exists(select 1 from public.financial_entries e where e.id=b.parent_id and e.tenant_id=b.tenant_id and e.company_id=b.company_id and e.include_in_budget)))
 ), recurrence_dates as (
  select rr.*, case when g.n=0 then s.first_date when rr.frequency='weekly' then s.first_date+g.n*rr.interval_count*7
    else (m.month_start+least(rr.day_of_month,extract(day from (m.month_start+interval '1 month - 1 day'))::int)-1)::date end as due
  from public.financial_recurrence_rules rr
  cross join lateral (select greatest(rr.next_occurrence_date,rr.start_date) as first_date) s
  cross join lateral generate_series(0,least(1500,greatest(0,case when rr.frequency='weekly' then ((p_to+interval '1 month - 1 day')::date-s.first_date)/greatest(1,rr.interval_count*7) else ((extract(year from p_to)::int-extract(year from s.first_date)::int)*12+extract(month from p_to)::int-extract(month from s.first_date)::int)/greatest(1,rr.interval_count) end))) g(n)
  cross join lateral (select (date_trunc('month',s.first_date)+make_interval(months=>g.n*rr.interval_count))::date as month_start) m
  where rr.tenant_id=p_tenant_id and rr.company_id=p_company_id and rr.status='active' and rr.interval_count>0 and rr.frequency in ('monthly','weekly')
  and s.first_date<(p_to+interval '1 month')::date and (p_cost_center_id is null or rr.cost_center_id=p_cost_center_id)
 ), future as (
  select date_trunc('month',d.due)::date as month,d.entry_type as flow,d.category_id,d.cost_center_id,d.amount,0::numeric as realized,d.amount as pending
  from recurrence_dates d
  where d.due>=p_from and d.due<(p_to+interval '1 month')::date and (d.end_date is null or d.due<=d.end_date)
    and not exists(select 1 from public.financial_recurrence_occurrences o where o.tenant_id=d.tenant_id and o.company_id=d.company_id and o.recurrence_rule_id=d.id and o.occurrence_date=d.due)
    and not exists(select 1 from public.budget_monthly_items_v2 b where b.tenant_id=d.tenant_id and b.company_id=d.company_id and b.source_kind='financial_installment' and b.due_date=d.due and b.entry_type=d.entry_type and b.category_id=d.category_id and b.cost_center_id is not distinct from d.cost_center_id and lower(btrim(b.description))=lower(btrim(d.description)))
 ), grouped as (
  select a.month,a.flow,a.category_id,a.cost_center_id,round(sum(a.amount),2) as amount,round(sum(a.realized),2) as realized,round(sum(a.pending),2) as pending
  from (select * from registered union all select * from future) a group by a.month,a.flow,a.category_id,a.cost_center_id
 )
 select g.*,coalesce(c.name,'Sem categoria') as category_name,coalesce(cc.name,'Geral') as center_name,
 (c.id is not null and c.status='active' and c.kind in (g.flow,'both') and upper(btrim(c.name))<>'OUTROS' and not exists(select 1 from public.budget_item_treatments t where t.tenant_id=p_tenant_id and t.company_id=p_company_id and t.budget_year=extract(year from g.month) and t.category_id=g.category_id and (t.cost_center_id is null or t.cost_center_id is not distinct from g.cost_center_id) and t.treatment='retention')) as eligible
 from grouped g
 left join public.financial_categories c on c.tenant_id=p_tenant_id and c.company_id=p_company_id and c.id=g.category_id
 left join public.cost_centers cc on cc.tenant_id=p_tenant_id and cc.company_id=p_company_id and cc.id=g.cost_center_id
 where g.amount>0 and g.flow in ('income','expense') order by g.month,g.flow,g.category_id,g.cost_center_id
 loop
  select exists(select 1 from public.budget_plans b where b.tenant_id=p_tenant_id and b.company_id=p_company_id and b.competence_month=r.month and b.flow_type=r.flow and (b.category_id is null or b.category_id=r.category_id) and (b.cost_center_id is null or r.cost_center_id is null or b.cost_center_id=r.cost_center_id))
  or exists(select 1 from public.budget_annual_plans b where b.tenant_id=p_tenant_id and b.company_id=p_company_id and b.budget_year=extract(year from r.month) and b.flow_type=r.flow and (b.category_id is null or b.category_id=r.category_id) and (b.cost_center_id is null or r.cost_center_id is null or b.cost_center_id=r.cost_center_id))
  or (r.flow='expense' and exists(select 1 from public.budget_limits b where b.tenant_id=p_tenant_id and b.company_id=p_company_id and b.competence_month=r.month and b.status='active' and (b.category_id is null or b.category_id=r.category_id) and (b.cost_center_id is null or r.cost_center_id is null or b.cost_center_id=r.cost_center_id))) into existing;
  created:=false;
  if p_apply and r.eligible and not existing then
   insert into public.budget_plans(tenant_id,company_id,cost_center_id,category_id,competence_month,planned_amount,source_kind,flow_type,notes,created_by)
    values(p_tenant_id,p_company_id,r.cost_center_id,r.category_id,r.month,r.amount,'manual',r.flow,'Gerado automaticamente — competência',auth.uid());
   if r.flow='expense' then
    insert into public.budget_limits(tenant_id,company_id,cost_center_id,category_id,competence_month,limit_amount,notes,created_by)
     values(p_tenant_id,p_company_id,r.cost_center_id,r.category_id,r.month,r.amount,'Gerado automaticamente — competência',auth.uid());
   end if;
   created:=true;
  end if;
  result:=result||jsonb_build_array(jsonb_build_object('month',r.month,'flow',r.flow,'categoryId',r.category_id,'category',r.category_name,'center',r.center_name,'amount',r.amount,'realized',r.realized,'pending',r.pending,'status',case when created then 'created' when existing then 'existing' when r.eligible then 'new' else 'review' end));
 end loop;
 return result;
end; $$;
revoke all on function public.generate_company_budget(uuid,uuid,date,date,uuid,boolean) from public,anon;
grant execute on function public.generate_company_budget(uuid,uuid,date,date,uuid,boolean) to authenticated;
notify pgrst,'reload schema';
commit;
