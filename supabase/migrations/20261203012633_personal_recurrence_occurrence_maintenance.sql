begin;
create function app_private.maintain_personal_recurrence_impl(p_tenant_id uuid,p_company_id uuid,p_rule_id uuid,p_occurrence date,p_operation text,p_scope text,p_description text,p_due_date date,p_amount numeric,p_frequency text,p_interval integer)
returns void language plpgsql security definer set search_path='' as $$
declare
 r public.financial_recurrence_rules%rowtype;
 v_next date; v_new_start date; v_new_frequency text; v_new_interval integer; v_anchor integer;
 v_entry uuid; v_installment uuid; v_previous date;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) or not exists(select 1 from public.companies c where c.tenant_id=p_tenant_id and c.id=p_company_id and lower(btrim(c.legal_name))='gestão pessoal - novo') then raise exception 'Sem permissão para esta empresa.';end if;
 if p_operation is null or p_operation not in ('edit','delete') or p_scope is null or p_scope not in ('single','following') then raise exception 'Operação inválida.';end if;
 select * into r from public.financial_recurrence_rules where id=p_rule_id and tenant_id=p_tenant_id and company_id=p_company_id and status='active' for update;
 if not found or p_occurrence is null or p_occurrence<r.next_occurrence_date then raise exception 'A previsão foi atualizada. Recarregue o planejamento.';end if;
 if not exists(select 1 from public.finance_planning_items f where f.tenant_id=p_tenant_id and f.company_id=p_company_id and f.source_kind='financial_recurrence_forecast' and f.item_key='recurring:'||r.id::text||':'||p_occurrence::text) then raise exception 'Ocorrência não encontrada. Atualize o planejamento.';end if;
 if exists(select 1 from public.financial_recurrence_occurrences o where o.tenant_id=p_tenant_id and o.company_id=p_company_id and o.recurrence_rule_id=r.id and o.occurrence_date>=p_occurrence) then raise exception 'Existem lançamentos já realizados nesta sequência. Edite-os individualmente.';end if;
 if p_operation='edit' then
  if p_due_date is null or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount or length(btrim(coalesce(p_description,'')))=0 then raise exception 'Informe descrição, vencimento e valor válidos.';end if;
  if p_scope='following' and (p_frequency is null or p_frequency not in ('weekly','monthly') or p_interval is null or p_interval<1 or p_interval>120) then raise exception 'Frequência inválida.';end if;
  if p_scope='following' and r.end_date is not null and p_due_date>r.end_date then raise exception 'O novo vencimento está após a data final da recorrência.';end if;
  if p_scope='following' and p_occurrence>r.next_occurrence_date then
   v_previous:=case when r.frequency='weekly' then p_occurrence-7*r.interval_count else app_private.month_date_clamped(p_occurrence,-r.interval_count,r.day_of_month) end;
   if p_due_date<=v_previous then raise exception 'O novo vencimento deve ser posterior à ocorrência anterior.';end if;
  end if;
 end if;
 v_next:=case when r.frequency='weekly' then p_occurrence+7*r.interval_count else app_private.month_date_clamped(p_occurrence,r.interval_count,r.day_of_month) end;
 if p_scope='single' and p_operation='edit' then
  select x.entry_id,x.installment_id into v_entry,v_installment from public.create_single_financial_entry(r.tenant_id,r.company_id,r.entry_type,p_description,r.counterparty_name,r.category_id,r.cost_center_id,date_trunc('month',p_due_date)::date,p_due_date,p_amount,r.notes) x;
  update public.financial_entries set payment_method=r.payment_method,work_id=r.work_id where id=v_entry and tenant_id=r.tenant_id and company_id=r.company_id;
  insert into public.financial_recurrence_occurrences(tenant_id,company_id,recurrence_rule_id,occurrence_date,entry_id) values(r.tenant_id,r.company_id,r.id,p_occurrence,v_entry);
 end if;
 -- Next occurrence: consume just the selected date and retain the original rule and anchor.
 if p_scope='single' and p_occurrence=r.next_occurrence_date then
  update public.financial_recurrence_rules set next_occurrence_date=v_next,status=case when r.end_date is not null and v_next>r.end_date then 'inactive' else 'active' end,updated_at=now() where id=r.id;
  return;
 end if;
 -- For a later occurrence, preserve the earlier schedule and split off the remaining sequence.
 if p_occurrence=r.next_occurrence_date then
  update public.financial_recurrence_rules set status='inactive',updated_at=now() where id=r.id;
 else
  update public.financial_recurrence_rules set end_date=p_occurrence-1,updated_at=now() where id=r.id;
 end if;
 if p_scope='following' and p_operation='delete' then return;end if;
 if p_scope='single' then
  v_new_start:=v_next;v_new_frequency:=r.frequency;v_new_interval:=r.interval_count;v_anchor:=r.day_of_month;
 else
  v_new_start:=p_due_date;v_new_frequency:=p_frequency;v_new_interval:=p_interval;v_anchor:=extract(day from p_due_date)::integer;
 end if;
 if r.end_date is not null and v_new_start>r.end_date then return;end if;
 insert into public.financial_recurrence_rules(tenant_id,company_id,entry_type,description,counterparty_name,category_id,cost_center_id,amount,frequency,interval_count,start_date,end_date,next_occurrence_date,day_of_month,status,notes,payment_method,work_id,created_by)
 values(r.tenant_id,r.company_id,r.entry_type,case when p_scope='single' then r.description else btrim(p_description) end,r.counterparty_name,r.category_id,r.cost_center_id,case when p_scope='single' then r.amount else p_amount end,v_new_frequency,v_new_interval,v_new_start,r.end_date,v_new_start,v_anchor,'active',r.notes,r.payment_method,r.work_id,auth.uid());
end $$;
revoke all on function app_private.maintain_personal_recurrence_impl(uuid,uuid,uuid,date,text,text,text,date,numeric,text,integer) from public,anon;
grant execute on function app_private.maintain_personal_recurrence_impl(uuid,uuid,uuid,date,text,text,text,date,numeric,text,integer) to authenticated;
create function public.maintain_personal_recurrence(p_tenant_id uuid,p_company_id uuid,p_rule_id uuid,p_occurrence date,p_operation text,p_scope text,p_description text default null,p_due_date date default null,p_amount numeric default null,p_frequency text default null,p_interval integer default null)
returns void language sql security invoker set search_path='' as $$ select app_private.maintain_personal_recurrence_impl(p_tenant_id,p_company_id,p_rule_id,p_occurrence,p_operation,p_scope,p_description,p_due_date,p_amount,p_frequency,p_interval); $$;
revoke all on function public.maintain_personal_recurrence(uuid,uuid,uuid,date,text,text,text,date,numeric,text,integer) from public,anon;
grant execute on function public.maintain_personal_recurrence(uuid,uuid,uuid,date,text,text,text,date,numeric,text,integer) to authenticated;
notify pgrst,'reload schema';
commit;
