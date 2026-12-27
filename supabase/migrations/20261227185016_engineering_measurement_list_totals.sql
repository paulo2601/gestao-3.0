create or replace function public.engineering_measurement_list_totals(p_tenant_id uuid,p_company_id uuid,p_contract_id uuid)
returns table(measurement_id uuid,gross_amount numeric,contract_gross numeric)
language sql stable security invoker set search_path = ''
as $$
 select m.id, coalesce(sum(v.amount),0)::numeric(18,2),
 coalesce(sum(v.amount) filter(where l.contract_service_id is not null or l.contract_addendum_line_id is not null),0)::numeric(18,2)
 from public.measurements m
 left join public.measurement_lines l on l.measurement_id=m.id and l.tenant_id=m.tenant_id and l.company_id=m.company_id
 left join public.contract_services cs on cs.id=l.contract_service_id and cs.tenant_id=l.tenant_id and cs.company_id=l.company_id and cs.contract_id=m.contract_id and cs.status='active'
 left join public.contract_addendum_lines al on al.id=l.contract_addendum_line_id and al.tenant_id=l.tenant_id and al.company_id=l.company_id
 left join public.contract_addenda a on a.id=al.addendum_id and a.tenant_id=al.tenant_id and a.company_id=al.company_id and a.contract_id=m.contract_id and a.status<>'cancelled'
 cross join lateral (select case when l.id is null then 0 when l.contract_service_id is null and l.contract_addendum_line_id is null then coalesce(l.exact_gross_value,l.gross_value,0) else coalesce(l.exact_gross_value,l.measured_quantity*case when m.status in ('closed','approved') then coalesce(l.unit_price_snapshot,0) else coalesce(cs.unit_price,case when a.id is not null then al.unit_price end,l.unit_price_snapshot,0) end,0) end as amount) v
 where m.tenant_id=p_tenant_id and m.company_id=p_company_id and m.contract_id=p_contract_id
 group by m.id
$$;
revoke all on function public.engineering_measurement_list_totals(uuid,uuid,uuid) from public,anon;
grant execute on function public.engineering_measurement_list_totals(uuid,uuid,uuid) to authenticated;
notify pgrst,'reload schema';
