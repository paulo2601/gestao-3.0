-- Keep original financial categories for vehicle reports; normalize only budget grouping.
do $migration$
declare f text; old text; replacement text;
begin
 select pg_get_functiondef('public.generate_company_budget(uuid,uuid,date,date,uuid,boolean)'::regprocedure) into f;
 old:='from (select * from registered union all select * from future) a group by a.month,a.flow,a.category_id,a.cost_center_id';
 replacement:=$patch$from (
  select raw.month,raw.flow,
    case when raw.flow='expense' and upper(translate(btrim(src.name),'íÍ','iI')) ~ '^COMBUSTIVEL( |$)'
      then coalesce(root.id,raw.category_id) else raw.category_id end as category_id,
    raw.cost_center_id,raw.amount,raw.realized,raw.pending
  from (select * from registered union all select * from future) raw
  left join public.financial_categories src on src.id=raw.category_id and src.tenant_id=p_tenant_id and src.company_id=p_company_id
  left join lateral (
    select c.id from public.financial_categories c
    where c.tenant_id=p_tenant_id and c.company_id=p_company_id and c.status='active'
      and c.kind in ('expense','both') and upper(translate(btrim(c.name),'íÍ','iI'))='COMBUSTIVEL'
    order by c.created_at,c.id limit 1
  ) root on true
 ) a group by a.month,a.flow,a.category_id,a.cost_center_id$patch$;
 if strpos(f,old)=0 then raise exception 'Expected budget grouping not found'; end if;
 execute replace(f,old,replacement);

 select pg_get_functiondef('public.save_company_month_budget(uuid,uuid,date,text,uuid,uuid,numeric)'::regprocedure) into f;
 old:=' if p_cost_center_id is not null and not exists';
 replacement:=$patch$ if p_flow='expense' and exists (
   select 1 from public.financial_categories c where c.id=p_category_id and c.tenant_id=p_tenant_id and c.company_id=p_company_id
     and upper(translate(btrim(c.name),'íÍ','iI')) ~ '^COMBUSTIVEL( |$)'
 ) then
   p_category_id:=coalesce((select c.id from public.financial_categories c where c.tenant_id=p_tenant_id and c.company_id=p_company_id
     and c.status='active' and c.kind in ('expense','both') and upper(translate(btrim(c.name),'íÍ','iI'))='COMBUSTIVEL'
     order by c.created_at,c.id limit 1),p_category_id);
 end if;
 if p_cost_center_id is not null and not exists$patch$;
 if strpos(f,old)=0 then raise exception 'Expected budget save validation not found'; end if;
 execute replace(f,old,replacement);
end $migration$;
