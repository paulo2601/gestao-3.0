CREATE OR REPLACE FUNCTION public.materialize_next_financial_recurrence(p_rule_id uuid)
 RETURNS TABLE(entry_id uuid, occurrence_date date, next_occurrence_date date)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_rule public.financial_recurrence_rules%rowtype;
  v_entry_id uuid;
  v_installment_id uuid;
  v_occurrence_date date;
  v_competence date;
  v_next date;
begin
  select * into v_rule
  from public.financial_recurrence_rules
  where id = p_rule_id
  for update;

  if not found then raise exception 'recurrence rule not found'; end if;
  if not app_private.can_manage_company(v_rule.tenant_id, v_rule.company_id) then raise exception 'not authorized for company'; end if;
  if v_rule.status <> 'active' then raise exception 'recurrence rule is inactive'; end if;

  v_occurrence_date := v_rule.next_occurrence_date;
  if v_rule.end_date is not null and v_occurrence_date > v_rule.end_date then
    raise exception 'recurrence rule has ended';
  end if;

  if exists (
    select 1
    from public.financial_recurrence_occurrences fro
    where fro.recurrence_rule_id = v_rule.id
      and fro.occurrence_date = v_occurrence_date
  ) then
    raise exception 'recurrence occurrence already materialized';
  end if;

  v_competence := date_trunc('month', v_occurrence_date)::date;

  select r.entry_id, r.installment_id
  into v_entry_id, v_installment_id
  from public.create_single_financial_entry(
    v_rule.tenant_id,
    v_rule.company_id,
    v_rule.entry_type,
    v_rule.description,
    v_rule.counterparty_name,
    v_rule.category_id,
    v_rule.cost_center_id,
    v_competence,
    v_occurrence_date,
    v_rule.amount,
    v_rule.notes
  ) r;

  insert into public.financial_recurrence_occurrences (
    tenant_id, company_id, recurrence_rule_id, occurrence_date, entry_id
  ) values (
    v_rule.tenant_id, v_rule.company_id, v_rule.id, v_occurrence_date, v_entry_id
  );

  v_next := case when v_rule.frequency = 'weekly' then v_occurrence_date + (7 * v_rule.interval_count) else app_private.month_date_clamped(v_occurrence_date, v_rule.interval_count, v_rule.day_of_month) end;

  while exists(select 1 from public.financial_recurrence_occurrences o where o.tenant_id=v_rule.tenant_id and o.company_id=v_rule.company_id and o.recurrence_rule_id=v_rule.id and o.occurrence_date=v_next) loop
    v_next:=case when v_rule.frequency='weekly' then v_next+7*v_rule.interval_count else app_private.month_date_clamped(v_next,v_rule.interval_count,v_rule.day_of_month) end;
  end loop;
  update public.financial_recurrence_rules
  set
    next_occurrence_date = v_next,
    status = case when end_date is not null and v_next > end_date then 'inactive' else status end
  where id = v_rule.id;

  return query select v_entry_id, v_occurrence_date, v_next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.settle_financial_recurrence_forecast(p_tenant_id uuid, p_company_id uuid, p_rule_id uuid, p_occurrence date, p_account_id uuid, p_settled_on date, p_amount numeric, p_idempotency_key text, p_notes text DEFAULT NULL::text, p_settles_in_full boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare r public.financial_recurrence_rules%rowtype; v_entry uuid; v_installment uuid; v_next date;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para esta empresa.'; end if;
 if p_occurrence is null or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount or nullif(trim(p_idempotency_key),'') is null then raise exception 'Dados do pagamento inválidos.'; end if;
 select * into r from public.financial_recurrence_rules where id=p_rule_id and tenant_id=p_tenant_id and company_id=p_company_id for update;
 if not found then raise exception 'Recorrência não encontrada.'; end if;
 select o.entry_id into v_entry from public.financial_recurrence_occurrences o where o.tenant_id=p_tenant_id and o.company_id=p_company_id and o.recurrence_rule_id=r.id and o.occurrence_date=p_occurrence;
 if v_entry is not null then
   select i.id into v_installment from public.financial_installments i where i.tenant_id=p_tenant_id and i.company_id=p_company_id and i.entry_id=v_entry and i.installment_count=1;
   if v_installment is null then raise exception 'Lançamento recorrente alterado. Atualize e consulte a parcela real.'; end if;
   if exists(select 1 from public.financial_settlements s where s.tenant_id=p_tenant_id and s.company_id=p_company_id and s.installment_id=v_installment and s.idempotency_key=p_idempotency_key) then return; end if;
   raise exception 'A ocorrência já foi gerada. Atualize e utilize o lançamento existente para evitar duplicidade.';
 end if;
 if r.status<>'active' or not exists(select 1 from public.finance_planning_items f where f.tenant_id=p_tenant_id and f.company_id=p_company_id and f.source_kind='financial_recurrence_forecast' and f.item_key='recurring:'||r.id::text||':'||p_occurrence::text) then raise exception 'Previsão alterada. Atualize o planejamento.'; end if;
 select x.entry_id,x.installment_id into v_entry,v_installment from public.create_single_financial_entry(p_tenant_id,p_company_id,r.entry_type,r.description,r.counterparty_name,r.category_id,r.cost_center_id,date_trunc('month',p_occurrence)::date,p_occurrence,r.amount,r.notes) x;
 update public.financial_entries set payment_method=r.payment_method,work_id=r.work_id where id=v_entry and tenant_id=p_tenant_id and company_id=p_company_id;
 insert into public.financial_recurrence_occurrences(tenant_id,company_id,recurrence_rule_id,occurrence_date,entry_id) values(p_tenant_id,p_company_id,r.id,p_occurrence,v_entry);
 if p_occurrence=r.next_occurrence_date then
  v_next:=r.next_occurrence_date;
  while exists(select 1 from public.financial_recurrence_occurrences o where o.tenant_id=p_tenant_id and o.company_id=p_company_id and o.recurrence_rule_id=r.id and o.occurrence_date=v_next) loop
   v_next:=case when r.frequency='weekly' then v_next+7*r.interval_count else app_private.month_date_clamped(v_next,r.interval_count,r.day_of_month) end;
  end loop;
  update public.financial_recurrence_rules set next_occurrence_date=v_next,status=case when end_date is not null and v_next>end_date then 'inactive' else status end where id=r.id and tenant_id=p_tenant_id and company_id=p_company_id;
 end if;
 perform public.record_financial_settlement(p_tenant_id,p_company_id,v_installment,p_account_id,p_settled_on,p_amount,p_idempotency_key,p_notes,p_settles_in_full);
end
$function$;
revoke all on function public.settle_financial_recurrence_forecast(uuid,uuid,uuid,date,uuid,date,numeric,text,text,boolean) from public,anon;
grant execute on function public.settle_financial_recurrence_forecast(uuid,uuid,uuid,date,uuid,date,numeric,text,text,boolean) to authenticated;
notify pgrst,'reload schema';
