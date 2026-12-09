-- Measurement drafts are authoritative; preserve a private audit copy of adjusted executions.
create table if not exists app_private.measurement_execution_revision_audit (
  id bigint generated always as identity primary key,
  revised_at timestamptz not null default now(),
  revised_by uuid,
  measurement_id uuid not null,
  reason text not null,
  previous_line jsonb not null,
  previous_execution jsonb not null
);
alter table app_private.measurement_execution_revision_audit enable row level security;
revoke all on app_private.measurement_execution_revision_audit from public, anon, authenticated;

do $migration$
declare f text; start_pos int; end_pos int; replacement text;
begin
 select pg_get_functiondef('public.replace_measurement_stage(uuid,uuid,uuid,numeric,text[],text,numeric)'::regprocedure) into f;
 start_pos := strpos(f, '  -- Never delete an executed unit; preserve its measurement_line_id.');
 end_pos := strpos(f, '  delete from public.measurement_lines ml');
 if start_pos=0 or end_pos<=start_pos then raise exception 'Expected execution guard not found'; end if;
 replacement := $patch$
  -- Lock the affected draft lines before reconciling execution records.
  perform 1 from public.measurement_lines ml
  where ml.measurement_id=v_measurement.id
    and ml.tenant_id=v_measurement.tenant_id and ml.company_id=v_measurement.company_id
    and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
      or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id))
  order by ml.id for update;

  -- Archive and remove executions only for deselected lines in this draft.
  with removed as (
    delete from public.engineering_measurement_line_executions x
    using public.measurement_lines ml
    where x.measurement_line_id=ml.id and ml.measurement_id=v_measurement.id
      and ml.tenant_id=v_measurement.tenant_id and ml.company_id=v_measurement.company_id
      and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
        or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id))
      and (v_count>0 and not exists (
        select 1 from unnest(p_references) r(value)
        where lower(trim(r.value))=lower(trim(substring(coalesce(ml.notes,'') from 'reference=([^|]+)')))
      ) or v_count=0 and coalesce(p_quantity,0)<=0
        or v_count=0 and coalesce(p_quantity,0)>0 and ml.notes like '%reference=%')
    returning to_jsonb(ml) as line_snapshot, to_jsonb(x) as execution_snapshot
  )
  insert into app_private.measurement_execution_revision_audit(revised_by,measurement_id,reason,previous_line,previous_execution)
  select auth.uid(),v_measurement.id,'removed_by_measurement_revision',line_snapshot,execution_snapshot from removed;

  -- For quantity/value mode, retain execution up to the revised quantity.
  if v_count=0 and coalesce(p_quantity,0)>0 then
    with ranked as (
      select x.id, to_jsonb(ml) as line_snapshot, to_jsonb(x) as execution_snapshot,
        greatest(0,least(x.executed_quantity,p_quantity-coalesce(sum(x.executed_quantity) over(partition by ml.id order by x.execution_date,x.created_at,x.id rows between unbounded preceding and 1 preceding),0))) as kept
      from public.engineering_measurement_line_executions x join public.measurement_lines ml on ml.id=x.measurement_line_id
      where ml.measurement_id=v_measurement.id and ml.tenant_id=v_measurement.tenant_id and ml.company_id=v_measurement.company_id
        and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
          or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id))
        and coalesce(ml.notes,'') not like '%reference=%'
    ), changed as (
      select * from ranked where kept < (execution_snapshot->>'executed_quantity')::numeric
    ), logged as (
      insert into app_private.measurement_execution_revision_audit(revised_by,measurement_id,reason,previous_line,previous_execution)
      select auth.uid(),v_measurement.id,'quantity_reduced_by_measurement_revision',line_snapshot,execution_snapshot from changed
      returning id
    ), removed as (
      delete from public.engineering_measurement_line_executions x using changed c where x.id=c.id and c.kept=0 returning x.id
    )
    update public.engineering_measurement_line_executions x set executed_quantity=c.kept
    from changed c where x.id=c.id and c.kept>0;
  end if;
$patch$;
 f:=substring(f from 1 for start_pos-1)||replacement||substring(f from end_pos);
 execute f;
end $migration$;
