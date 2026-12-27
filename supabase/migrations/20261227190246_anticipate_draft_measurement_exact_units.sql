CREATE OR REPLACE FUNCTION public.replace_measurement_stage(p_measurement_id uuid, p_contract_service_id uuid DEFAULT NULL::uuid, p_contract_addendum_line_id uuid DEFAULT NULL::uuid, p_quantity numeric DEFAULT NULL::numeric, p_references text[] DEFAULT NULL::text[], p_notes text DEFAULT NULL::text, p_exact_value numeric DEFAULT NULL::numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_measurement public.measurements%rowtype; v_contract public.engineering_contracts%rowtype;
  v_reference text; v_count integer:=coalesce(array_length(p_references,1),0); v_distinct_count integer:=0;
  v_source_qty numeric(18,6); v_previous_qty numeric(18,6); v_structure_id uuid; v_structure_count integer; v_origin_name text; v_current_qty numeric; v_to_transfer numeric; v_transfer record; v_revised_qty numeric; v_active_number numeric;
begin
  select * into v_measurement from public.measurements where id=p_measurement_id for update;
  if not found or not app_private.can_edit_company(v_measurement.tenant_id,v_measurement.company_id) then raise exception 'measurement not found or inaccessible'; end if;
  if v_measurement.status<>'draft' then raise exception 'only draft measurements can be edited'; end if;
  if (p_contract_service_id is null)=(p_contract_addendum_line_id is null) then raise exception 'exactly one measurement source is required'; end if;
  if p_exact_value is not null and p_exact_value<0 then raise exception 'exact measurement value cannot be negative'; end if;

  select * into v_contract from public.engineering_contracts c
  where c.tenant_id=v_measurement.tenant_id and c.company_id=v_measurement.company_id and c.id=v_measurement.contract_id;
  if not found then raise exception 'measurement contract not found'; end if;

  if p_contract_service_id is not null then
    select cs.contracted_quantity into v_source_qty from public.contract_services cs
    where cs.tenant_id=v_measurement.tenant_id and cs.company_id=v_measurement.company_id and cs.contract_id=v_measurement.contract_id and cs.id=p_contract_service_id and cs.status='active' for update;
    if not found then raise exception 'contract service does not belong to measurement contract'; end if;
    select coalesce(sum(ml.measured_quantity),0) into v_previous_qty from public.measurement_lines ml join public.measurements m on m.id=ml.measurement_id
    where ml.tenant_id=v_measurement.tenant_id and ml.company_id=v_measurement.company_id and ml.contract_service_id=p_contract_service_id and ml.measurement_id<>v_measurement.id and m.status in('draft','closed','approved') and (m.status<>'draft' or coalesce(v_measurement.measurement_number,'') !~ '^[0-9]+$' or coalesce(m.measurement_number,'') !~ '^[0-9]+$' or case when m.measurement_number ~ '^[0-9]+$' and v_measurement.measurement_number ~ '^[0-9]+$' then m.measurement_number::numeric <= v_measurement.measurement_number::numeric end);
  else
    select abs(cal.quantity_delta) into v_source_qty from public.contract_addendum_lines cal join public.contract_addenda ca on ca.id=cal.addendum_id
    where cal.tenant_id=v_measurement.tenant_id and cal.company_id=v_measurement.company_id and cal.id=p_contract_addendum_line_id and ca.contract_id=v_measurement.contract_id and ca.status='effective' for update of cal;
    if not found then raise exception 'addendum line does not belong to an effective addendum of measurement contract'; end if;
    select coalesce(sum(ml.measured_quantity),0) into v_previous_qty from public.measurement_lines ml join public.measurements m on m.id=ml.measurement_id
    where ml.tenant_id=v_measurement.tenant_id and ml.company_id=v_measurement.company_id and ml.contract_addendum_line_id=p_contract_addendum_line_id and ml.measurement_id<>v_measurement.id and m.status in('draft','closed','approved') and (m.status<>'draft' or coalesce(v_measurement.measurement_number,'') !~ '^[0-9]+$' or coalesce(m.measurement_number,'') !~ '^[0-9]+$' or case when m.measurement_number ~ '^[0-9]+$' and v_measurement.measurement_number ~ '^[0-9]+$' then m.measurement_number::numeric <= v_measurement.measurement_number::numeric end);
  end if;

  if v_count>0 then
    select count(distinct lower(trim(r.value))) into v_distinct_count from unnest(p_references) r(value) where nullif(trim(r.value),'') is not null;
    if v_distinct_count<>v_count then raise exception 'measurement references contain blanks or duplicates'; end if;
    if v_previous_qty+v_count>coalesce(v_source_qty,0)+0.000001 then raise exception 'selected units exceed remaining measurement balance'; end if;
  elsif coalesce(p_quantity,0)>0 then
    if v_previous_qty+p_quantity>coalesce(v_source_qty,0)+0.000001 then raise exception 'measured quantity exceeds remaining balance'; end if;
  end if;



  -- Deduct only the increase over the current saved quantity from future drafts.
  if v_count=0 and coalesce(p_quantity,0)>0 and coalesce(v_measurement.measurement_number,'') ~ '^[0-9]+$' then
    v_active_number:=v_measurement.measurement_number::numeric;
    select coalesce(sum(ml.measured_quantity),0) into v_current_qty from public.measurement_lines ml
    where ml.measurement_id=v_measurement.id and ml.tenant_id=v_measurement.tenant_id and ml.company_id=v_measurement.company_id
    and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id) or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id));
    v_to_transfer:=greatest(0,p_quantity-v_current_qty);
    for v_transfer in select ml.id,ml.measured_quantity,ml.exact_gross_value
      from public.measurement_lines ml join public.measurements m on m.id=ml.measurement_id and m.tenant_id=ml.tenant_id and m.company_id=ml.company_id
      where ml.tenant_id=v_measurement.tenant_id and ml.company_id=v_measurement.company_id and m.contract_id=v_measurement.contract_id
      and m.status='draft' and (case when m.measurement_number ~ '^[0-9]+$' then m.measurement_number::numeric end)>v_active_number
      and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id) or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id))
      and nullif(trim(substring(coalesce(ml.notes,'') from 'reference=([^|]+)')),'') is null
      order by m.measurement_number::numeric,ml.created_at,ml.id for update of ml,m
    loop
      exit when v_to_transfer<=0.0000005;
      v_revised_qty:=greatest(0,v_transfer.measured_quantity-v_to_transfer);
      if exists(select 1 from public.engineering_measurement_line_executions e where e.measurement_line_id=v_transfer.id) then
        raise exception 'Projeção futura com execução vinculada. Revise a execução antes de antecipar.';
      end if;
      if v_revised_qty<=0.0000005 then
        delete from public.measurement_lines where id=v_transfer.id;
      else
        update public.measurement_lines set measured_quantity=v_revised_qty,
        exact_gross_value=case when v_transfer.exact_gross_value is null then null else round(v_transfer.exact_gross_value*v_revised_qty/v_transfer.measured_quantity,2) end where id=v_transfer.id;
      end if;
      v_to_transfer:=greatest(0,v_to_transfer-v_transfer.measured_quantity);
    end loop;
  end if;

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
  delete from public.measurement_lines ml
  where ml.measurement_id=v_measurement.id
    and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
      or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id))
    and not exists (select 1 from public.engineering_measurement_line_executions x where x.measurement_line_id=ml.id)
    and (v_count=0 or not exists (
      select 1 from unnest(p_references) r(value)
      where lower(trim(r.value))=lower(trim(substring(coalesce(ml.notes,'') from 'reference=([^|]+)')))
    ));


  v_origin_name:=nullif(trim(substring(coalesce(p_notes,'') from 'origin=([^|]+)')),'');
  if v_count>0 then
    foreach v_reference in array p_references loop
      v_reference:=trim(v_reference); v_structure_id:=null;
      if v_origin_name is not null then
        with recursive origin_nodes as (
          select ws.id,ws.parent_id,0 depth from public.work_structures ws where ws.tenant_id=v_measurement.tenant_id and ws.company_id=v_measurement.company_id and ws.work_id=v_contract.work_id and ws.status='active' and (lower(trim(ws.name))=lower(v_origin_name) or lower(trim(coalesce(ws.code,'')))=lower(v_origin_name))
          union all
          select child.id,child.parent_id,parent.depth+1 from public.work_structures child join origin_nodes parent on child.parent_id=parent.id where child.tenant_id=v_measurement.tenant_id and child.company_id=v_measurement.company_id and child.work_id=v_contract.work_id and child.status='active'
        )
        select ws.id into v_structure_id from origin_nodes d join public.work_structures ws on ws.id=d.id where lower(trim(coalesce(ws.code,'')))=lower(v_reference) or lower(trim(ws.name))=lower(v_reference) order by d.depth desc limit 1;
      end if;
      if v_structure_id is null then
        select count(*) into v_structure_count from public.work_structures ws where ws.tenant_id=v_measurement.tenant_id and ws.company_id=v_measurement.company_id and ws.work_id=v_contract.work_id and ws.status='active' and (lower(trim(coalesce(ws.code,'')))=lower(v_reference) or lower(trim(ws.name))=lower(v_reference));
        if v_structure_count=1 then select ws.id into v_structure_id from public.work_structures ws where ws.tenant_id=v_measurement.tenant_id and ws.company_id=v_measurement.company_id and ws.work_id=v_contract.work_id and ws.status='active' and (lower(trim(coalesce(ws.code,'')))=lower(v_reference) or lower(trim(ws.name))=lower(v_reference)) limit 1; end if;
      end if;

      if exists (
        select 1 from public.measurement_lines ml
        where ml.measurement_id=v_measurement.id
          and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
            or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id))
          and lower(trim(substring(coalesce(ml.notes,'') from 'reference=([^|]+)')))=lower(v_reference)
      ) then
        update public.measurement_lines ml set structure_id=v_structure_id,
          notes=concat('[G2PARITY] reference=',v_reference,case when nullif(trim(coalesce(p_notes,'')),'') is null then '' else concat(' | ',trim(p_notes)) end)
        where ml.measurement_id=v_measurement.id
          and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
            or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id))
          and lower(trim(substring(coalesce(ml.notes,'') from 'reference=([^|]+)')))=lower(v_reference);
        continue;
      end if;
      insert into public.measurement_lines(tenant_id,company_id,measurement_id,contract_service_id,contract_addendum_line_id,structure_id,measured_quantity,unit_price_snapshot,exact_gross_value,notes)
      values(v_measurement.tenant_id,v_measurement.company_id,v_measurement.id,p_contract_service_id,p_contract_addendum_line_id,v_structure_id,1,0,null,concat('[G2PARITY] reference=',v_reference,case when nullif(trim(coalesce(p_notes,'')),'') is null then '' else concat(' | ',trim(p_notes)) end));
    end loop;

  elsif coalesce(p_quantity,0)>0 then
    if exists (select 1 from public.measurement_lines ml
      where ml.measurement_id=v_measurement.id
        and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
          or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id))
        and exists (select 1 from public.engineering_measurement_line_executions x where x.measurement_line_id=ml.id)) then
      if (select count(*) from public.measurement_lines ml
        where ml.measurement_id=v_measurement.id
          and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
            or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id)))<>1 then
        raise exception 'Várias linhas com execuções: não é possível consolidar automaticamente.';
      end if;
      update public.measurement_lines ml
        set measured_quantity=p_quantity,exact_gross_value=p_exact_value,
          notes=concat('[G2PARITY]',case when nullif(trim(coalesce(p_notes,'')),'') is null then '' else concat(' ',trim(p_notes)) end)
      where ml.measurement_id=v_measurement.id
        and ((p_contract_service_id is not null and ml.contract_service_id=p_contract_service_id)
          or (p_contract_addendum_line_id is not null and ml.contract_addendum_line_id=p_contract_addendum_line_id));
      return;
    end if;
    insert into public.measurement_lines(tenant_id,company_id,measurement_id,contract_service_id,contract_addendum_line_id,structure_id,measured_quantity,unit_price_snapshot,exact_gross_value,notes)
    values(v_measurement.tenant_id,v_measurement.company_id,v_measurement.id,p_contract_service_id,p_contract_addendum_line_id,null,p_quantity,0,p_exact_value,concat('[G2PARITY]',case when nullif(trim(coalesce(p_notes,'')),'') is null then '' else concat(' ',trim(p_notes)) end));
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.validate_measurement_line()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_contract uuid; v_work uuid; v_price numeric(18,6); v_qty numeric(18,6); v_prev numeric(18,6); v_status text; v_structure_work uuid; v_number numeric; v_remaining numeric; r record; v_keep numeric; v_ref text; v_all_qty numeric; v_check boolean;
begin
  select m.contract_id,m.status,case when m.measurement_number ~ '^[0-9]+$' then m.measurement_number::numeric end into v_contract,v_status,v_number from public.measurements m
  where m.tenant_id=new.tenant_id and m.company_id=new.company_id and m.id=new.measurement_id;
  if not found then raise exception 'measurement not found'; end if;
  if v_status<>'draft' then raise exception 'only draft measurements can be edited'; end if;

  -- Item avulso: não pertence ao contrato/aditivo e não consome saldo contratual.
  if new.manual_description is not null then
    if new.contract_service_id is not null or new.contract_addendum_line_id is not null then raise exception 'manual measurement item cannot have a contractual source'; end if;
    if nullif(btrim(new.manual_description),'') is null then raise exception 'manual item description is required'; end if;
    if nullif(btrim(new.manual_unit),'') is null then raise exception 'manual item unit is required'; end if;
    if new.measured_quantity<=0 then raise exception 'manual item quantity must be greater than zero'; end if;
    if new.unit_price_snapshot<0 then raise exception 'manual item unit price cannot be negative'; end if;
    return new;
  end if;

  if (new.contract_service_id is null)=(new.contract_addendum_line_id is null) then raise exception 'exactly one measurement source is required'; end if;
  if new.contract_service_id is not null then
    select cs.unit_price,cs.contracted_quantity,c.work_id into v_price,v_qty,v_work
    from public.contract_services cs join public.engineering_contracts c on c.tenant_id=cs.tenant_id and c.company_id=cs.company_id and c.id=cs.contract_id
    where cs.tenant_id=new.tenant_id and cs.company_id=new.company_id and cs.id=new.contract_service_id and cs.contract_id=v_contract and cs.status='active' for update of cs;
    if not found then raise exception 'contract service does not belong to measurement contract'; end if;
    select coalesce(sum(ml.measured_quantity),0) into v_prev from public.measurement_lines ml join public.measurements m on m.tenant_id=ml.tenant_id and m.company_id=ml.company_id and m.id=ml.measurement_id
    where ml.tenant_id=new.tenant_id and ml.company_id=new.company_id and ml.contract_service_id=new.contract_service_id and ml.id<>new.id and m.status in('draft','closed','approved') and (m.status<>'draft' or v_number is null or m.measurement_number !~ '^[0-9]+$' or case when m.measurement_number ~ '^[0-9]+$' then m.measurement_number::numeric end <= v_number);
  else
    select cal.unit_price,abs(cal.quantity_delta),c.work_id into v_price,v_qty,v_work
    from public.contract_addendum_lines cal join public.contract_addenda ca on ca.tenant_id=cal.tenant_id and ca.company_id=cal.company_id and ca.id=cal.addendum_id
    join public.engineering_contracts c on c.tenant_id=ca.tenant_id and c.company_id=ca.company_id and c.id=ca.contract_id
    where cal.tenant_id=new.tenant_id and cal.company_id=new.company_id and cal.id=new.contract_addendum_line_id and ca.contract_id=v_contract and ca.status='effective' for update of cal;
    if not found then raise exception 'addendum line does not belong to an effective addendum of measurement contract'; end if;
    select coalesce(sum(ml.measured_quantity),0) into v_prev from public.measurement_lines ml join public.measurements m on m.tenant_id=ml.tenant_id and m.company_id=ml.company_id and m.id=ml.measurement_id
    where ml.tenant_id=new.tenant_id and ml.company_id=new.company_id and ml.contract_addendum_line_id=new.contract_addendum_line_id and ml.id<>new.id and m.status in('draft','closed','approved') and (m.status<>'draft' or v_number is null or m.measurement_number !~ '^[0-9]+$' or case when m.measurement_number ~ '^[0-9]+$' then m.measurement_number::numeric end <= v_number);
  end if;
  if new.structure_id is not null then
    select ws.work_id into v_structure_work from public.work_structures ws where ws.tenant_id=new.tenant_id and ws.company_id=new.company_id and ws.id=new.structure_id;
    if not found or v_structure_work<>v_work then raise exception 'structure does not belong to contract work'; end if;
  end if;
  new.unit_price_snapshot:=coalesce(v_price,0);
  if v_prev+new.measured_quantity>coalesce(v_qty,0)+0.000001 then raise exception 'measured quantity exceeds contracted quantity'; end if;
  if pg_trigger_depth()=1 then
    v_ref:=nullif(lower(trim(substring(coalesce(new.notes,'') from 'reference=([^|]+)'))),'');
    v_check:=true;
    if tg_op='UPDATE' then
      v_check:=old.measurement_id is distinct from new.measurement_id or old.contract_service_id is distinct from new.contract_service_id or old.contract_addendum_line_id is distinct from new.contract_addendum_line_id or new.measured_quantity>old.measured_quantity or lower(trim(substring(coalesce(old.notes,'') from 'reference=([^|]+)'))) is distinct from v_ref;
    end if;
    if v_ref is not null and v_check then
      if exists(select 1 from public.measurement_lines ml join public.measurements m on m.id=ml.measurement_id and m.tenant_id=ml.tenant_id and m.company_id=ml.company_id
        where ml.tenant_id=new.tenant_id and ml.company_id=new.company_id and m.contract_id=v_contract and ml.id<>new.id and m.status in ('draft','closed','approved')
        and ((new.contract_service_id is not null and ml.contract_service_id=new.contract_service_id) or (new.contract_addendum_line_id is not null and ml.contract_addendum_line_id=new.contract_addendum_line_id))
        and lower(trim(substring(coalesce(ml.notes,'') from 'reference=([^|]+)')))=v_ref
        and (m.status<>'draft' or v_number is null or coalesce(m.measurement_number,'') !~ '^[0-9]+$' or (case when m.measurement_number ~ '^[0-9]+$' then m.measurement_number::numeric end)<=v_number))
      then raise exception 'Esta unidade já consta em uma medição anterior ou finalizada.'; end if;
      if v_number is not null then
        for r in select ml.id from public.measurement_lines ml join public.measurements m on m.id=ml.measurement_id and m.tenant_id=ml.tenant_id and m.company_id=ml.company_id
          where ml.tenant_id=new.tenant_id and ml.company_id=new.company_id and m.contract_id=v_contract and ml.id<>new.id and m.status='draft'
          and (case when m.measurement_number ~ '^[0-9]+$' then m.measurement_number::numeric end)>v_number
          and ((new.contract_service_id is not null and ml.contract_service_id=new.contract_service_id) or (new.contract_addendum_line_id is not null and ml.contract_addendum_line_id=new.contract_addendum_line_id))
          and lower(trim(substring(coalesce(ml.notes,'') from 'reference=([^|]+)')))=v_ref
          order by m.measurement_number::numeric,ml.id for update of ml,m
        loop
          if exists(select 1 from public.engineering_measurement_line_executions e where e.measurement_line_id=r.id) then
            raise exception 'Unidade com execução na medição futura. Revise a execução antes de antecipar.';
          end if;
          delete from public.measurement_lines where id=r.id;
        end loop;
      end if;
    end if;
    if v_check then
      select coalesce(sum(ml.measured_quantity),0) into v_all_qty from public.measurement_lines ml join public.measurements m on m.id=ml.measurement_id and m.tenant_id=ml.tenant_id and m.company_id=ml.company_id
      where ml.tenant_id=new.tenant_id and ml.company_id=new.company_id and m.contract_id=v_contract and ml.id<>new.id and m.status in ('draft','closed','approved')
      and ((new.contract_service_id is not null and ml.contract_service_id=new.contract_service_id) or (new.contract_addendum_line_id is not null and ml.contract_addendum_line_id=new.contract_addendum_line_id));
      if v_all_qty+new.measured_quantity>coalesce(v_qty,0)+0.000001 then raise exception 'Saldo insuficiente após conciliar as projeções. Revise os quantitativos futuros.'; end if;
    end if;
  end if;
  return new;
end $function$;
