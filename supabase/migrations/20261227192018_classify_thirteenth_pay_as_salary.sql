CREATE OR REPLACE FUNCTION app_private.approve_hr_payment_impl(p_tenant_id uuid, p_company_id uuid, p_contract_id uuid, p_month date, p_kind text, p_reference text, p_due date, p_amount numeric)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare actor uuid:=auth.uid(); ec public.employment_contracts%rowtype; emp text; category_name text; cat uuid; center uuid; source text; title_id uuid; closing_id uuid; link public.payroll_finance_links%rowtype; ref_date date; label text; normalized_reference text:=btrim(coalesce(p_reference,''));
begin
 if actor is null or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem autorização para esta empresa';end if;
 if p_month is null or extract(day from p_month)<>1 or p_month<date '2026-11-01' or p_due is null or p_amount is null or p_amount<=0 or round(p_amount,2)<>p_amount then raise exception 'Informe competência a partir de novembro de 2026, vencimento e valor líquido positivo conferido';end if;
 if p_kind not in ('advance','net_salary','vacation','termination','thirteenth') or p_kind is null then raise exception 'Tipo de pagamento inválido';end if;
 select * into ec from public.employment_contracts where tenant_id=p_tenant_id and company_id=p_company_id and id=p_contract_id for update;
 if not found or ec.hired_on>(p_month+interval '1 month - 1 day')::date or (ec.terminated_on is not null and ec.terminated_on<p_month and p_kind not in ('termination','thirteenth')) then raise exception 'Vínculo não encontrado ou fora da competência';end if;
 select full_name into strict emp from public.employees where tenant_id=p_tenant_id and id=ec.employee_id;
 if p_kind='net_salary' then
  select id into closing_id from public.payroll_closings where tenant_id=p_tenant_id and company_id=p_company_id and employment_contract_id=ec.id and competence_month=p_month and status='closed';
  if closing_id is null then raise exception 'Feche a folha mensal antes de confirmar o líquido';end if;
  source:='net_salary:'||closing_id::text;category_name:='PAGAMENTO DE SALÁRIO';label:='Salário líquido';
 elsif p_kind='advance' then
  if normalized_reference not in ('1','2') then raise exception 'Informe a quinzena';end if;
  source:='advance:'||ec.id::text||':'||p_month::text||':'||normalized_reference;category_name:='PAGAMENTO DE SALÁRIO';label:='Vale salarial · '||normalized_reference||'ª quinzena';
 elsif p_kind='vacation' then
  if normalized_reference !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Informe a data inicial das férias';end if;
  ref_date:=normalized_reference::date;
  if ref_date<ec.hired_on or (ec.terminated_on is not null and ref_date>ec.terminated_on) then raise exception 'Data de férias fora do vínculo';end if;
  source:='vacation:'||ec.id::text||':'||ref_date::text;category_name:='FÉRIAS';label:='Férias · início '||to_char(ref_date,'DD/MM/YYYY');
 elsif p_kind='termination' then
  if ec.terminated_on is null then raise exception 'Registre o desligamento antes de confirmar a rescisão';end if;
  if ec.terminated_on<date '2026-11-01' then raise exception 'Rescisão histórica não gera título automaticamente';end if;
  source:='termination:'||ec.id::text||':'||ec.terminated_on::text;category_name:='RESCISÃO';label:='Rescisão · '||to_char(ec.terminated_on,'DD/MM/YYYY');
 else
  if normalized_reference not in ('1','2') then raise exception 'Informe a parcela do 13º';end if;
  source:='thirteenth:'||ec.id::text||':'||extract(year from p_month)::text||':'||normalized_reference;category_name:='PAGAMENTO DE SALÁRIO';label:='13º salário · '||normalized_reference||'ª parcela';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant_id::text||':'||p_company_id::text||':'||source,0));
 select * into link from public.payroll_finance_links where tenant_id=p_tenant_id and company_id=p_company_id and source_key=source;
 if found then
  if link.generated_amount<>p_amount or not exists(select 1 from public.financial_installments i where i.id=link.financial_installment_id and i.tenant_id=p_tenant_id and i.company_id=p_company_id and i.amount=p_amount and i.due_date=p_due and i.competence_month=p_month) then raise exception 'Já existe título para esta origem com outros valores. Confira no Financeiro';end if;
  return link.financial_entry_id;
 end if;
 if p_kind='advance' then
  if exists(select 1 from public.payroll_closings p where p.tenant_id=p_tenant_id and p.company_id=p_company_id and p.employment_contract_id=ec.id and p.competence_month=p_month and p.status='closed') then raise exception 'Folha mensal já fechada: confira o adiantamento antes de alterar';end if;
  if exists(select 1 from public.payroll_events pe where pe.tenant_id=p_tenant_id and pe.company_id=p_company_id and pe.employment_contract_id=ec.id and pe.competence_month=p_month and pe.event_kind='advance' and pe.status='active' and pe.idempotency_key not like 'finance-approved-advance:%') then raise exception 'Já existe adiantamento manual nesta competência. Confira para não descontar duas vezes';end if;
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_tenant_id::text||p_company_id::text||category_name,0));
 select id into cat from public.financial_categories where tenant_id=p_tenant_id and company_id=p_company_id and status='active' and kind in ('expense','both') and upper(btrim(name))=category_name order by id limit 1;
 if cat is null then
  if exists(select 1 from public.financial_categories where tenant_id=p_tenant_id and company_id=p_company_id and upper(btrim(name))=category_name) then raise exception 'Categoria % existente mas inativa/incompatível',category_name;end if;
  insert into public.financial_categories(tenant_id,company_id,name,kind) values(p_tenant_id,p_company_id,category_name,'expense') returning id into cat;
 end if;
 if exists(select 1 from public.financial_entries e join public.financial_installments i on i.tenant_id=e.tenant_id and i.company_id=e.company_id and i.entry_id=e.id where e.tenant_id=p_tenant_id and e.company_id=p_company_id and e.entry_type='expense' and e.category_id=cat and e.competence_month=p_month and (lower(btrim(coalesce(e.counterparty_name,'')))=lower(btrim(emp)) or (i.amount=p_amount and i.due_date=p_due) or e.counterparty_name is null) and not exists(select 1 from public.payroll_finance_links l where l.tenant_id=p_tenant_id and l.company_id=p_company_id and l.financial_entry_id=e.id)) then raise exception 'Possível lançamento manual da mesma despesa; confira no Financeiro';end if;
 select a.cost_center_id into center from public.employee_allocations a join public.cost_centers cc on cc.id=a.cost_center_id and cc.tenant_id=a.tenant_id and cc.company_id=a.company_id and cc.status='active' where a.tenant_id=p_tenant_id and a.company_id=p_company_id and a.employment_contract_id=ec.id and a.valid_from<=(p_month+interval '1 month - 1 day')::date and (a.valid_to is null or a.valid_to>=p_month) order by a.allocation_percent desc,a.valid_from desc limit 1;
 if p_kind='advance' then
  perform app_private.record_payroll_event_impl(p_tenant_id,p_company_id,ec.id,center,p_month,null,'advance',null,null,p_amount,label,'finance-approved-'||source);
 end if;
 title_id:=app_private.upsert_payroll_payable(p_tenant_id,p_company_id,p_month,p_kind,source,closing_id,cat,label||' - '||emp||' - '||to_char(p_month,'MM/YYYY'),emp,p_due,p_amount,actor);
 update public.financial_entries set cost_center_id=center,notes='RH · valor líquido confirmado antes da geração. Origem: '||source where tenant_id=p_tenant_id and company_id=p_company_id and id=title_id;
 update public.payroll_finance_links set confirmed_at=now(),confirmed_by=actor where tenant_id=p_tenant_id and company_id=p_company_id and source_key=source;
 insert into public.audit_log(tenant_id,company_id,actor_user_id,action,entity_type,entity_id,metadata) values(p_tenant_id,p_company_id,actor,'hr.payment_approved','financial_entry',title_id,jsonb_build_object('source',source,'amount',p_amount,'due_date',p_due,'competence',p_month));
 return title_id;
end;$function$;
