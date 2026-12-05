begin;
create or replace view public.contract_service_measurement_balance with (security_invoker=true) as  SELECT cs.tenant_id,
    cs.company_id,
    cs.contract_id,
    cs.id AS contract_service_id,
    cs.contracted_quantity,
    COALESCE(sum(ml.measured_quantity) FILTER (WHERE m.status = ANY (ARRAY['draft'::text, 'closed'::text, 'approved'::text])), 0::numeric) AS measured_quantity,
        CASE
            WHEN POSITION(('[SALDO_ENCERRADO]'::text) IN (COALESCE(cs.notes, ''::text))) > 0 THEN 0::numeric
            ELSE cs.contracted_quantity - COALESCE(sum(ml.measured_quantity) FILTER (WHERE m.status = ANY (ARRAY['draft'::text, 'closed'::text, 'approved'::text])), 0::numeric)
        END AS remaining_quantity,
    cs.unit_price
   FROM contract_services cs
     LEFT JOIN measurement_lines ml ON ml.tenant_id = cs.tenant_id AND ml.company_id = cs.company_id AND ml.contract_service_id = cs.id
     LEFT JOIN measurements m ON m.tenant_id = ml.tenant_id AND m.company_id = ml.company_id AND m.id = ml.measurement_id
  GROUP BY cs.tenant_id, cs.company_id, cs.contract_id, cs.id, cs.contracted_quantity, cs.unit_price, cs.notes;
create or replace view public.contract_addendum_line_measurement_balance with (security_invoker=true) as  SELECT cal.tenant_id,
    cal.company_id,
    ca.contract_id,
    cal.id AS contract_addendum_line_id,
    abs(cal.quantity_delta) AS contracted_quantity,
    COALESCE(sum(ml.measured_quantity) FILTER (WHERE m.status = ANY (ARRAY['draft'::text, 'closed'::text, 'approved'::text])), 0::numeric) AS measured_quantity,
        CASE
            WHEN POSITION(('[SALDO_ENCERRADO]'::text) IN (COALESCE(ca.notes, ''::text))) > 0 THEN 0::numeric
            ELSE abs(cal.quantity_delta) - COALESCE(sum(ml.measured_quantity) FILTER (WHERE m.status = ANY (ARRAY['draft'::text, 'closed'::text, 'approved'::text])), 0::numeric)
        END AS remaining_quantity,
    cal.unit_price
   FROM contract_addendum_lines cal
     JOIN contract_addenda ca ON ca.tenant_id = cal.tenant_id AND ca.company_id = cal.company_id AND ca.id = cal.addendum_id
     LEFT JOIN measurement_lines ml ON ml.tenant_id = cal.tenant_id AND ml.company_id = cal.company_id AND ml.contract_addendum_line_id = cal.id
     LEFT JOIN measurements m ON m.tenant_id = ml.tenant_id AND m.company_id = ml.company_id AND m.id = ml.measurement_id
  WHERE ca.status = 'effective'::text
  GROUP BY cal.tenant_id, cal.company_id, ca.contract_id, cal.id, cal.quantity_delta, cal.unit_price, ca.notes;
CREATE OR REPLACE FUNCTION app_private.guard_closed_contract_scope()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.contract_service_id is not null and exists(select 1 from public.contract_services s where s.id=new.contract_service_id and s.tenant_id=new.tenant_id and s.company_id=new.company_id and position('[SALDO_ENCERRADO]' in coalesce(s.notes,''))>0) then raise exception 'Saldo deste serviço encerrado por ajuste contratual';end if;
 if new.contract_addendum_line_id is not null and exists(select 1 from public.contract_addendum_lines l join public.contract_addenda a on a.id=l.addendum_id and a.tenant_id=l.tenant_id and a.company_id=l.company_id where l.id=new.contract_addendum_line_id and l.tenant_id=new.tenant_id and l.company_id=new.company_id and position('[SALDO_ENCERRADO]' in coalesce(a.notes,''))>0) then raise exception 'Saldo deste aditivo encerrado por ajuste contratual';end if;
 return new;
end;$function$;
drop trigger if exists guard_closed_contract_scope on public.measurement_lines;
create trigger guard_closed_contract_scope before insert or update on public.measurement_lines for each row execute function app_private.guard_closed_contract_scope();
revoke all on function app_private.guard_closed_contract_scope() from public,anon,authenticated;
notify pgrst,'reload schema';commit;
