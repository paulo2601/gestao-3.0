begin;
alter table public.payroll_finance_links drop constraint payroll_finance_links_source_kind_check;
alter table public.payroll_finance_links add constraint payroll_finance_links_source_kind_check check (source_kind in ('net_salary','fgts','inss_employee','irrf','production'));
CREATE OR REPLACE FUNCTION app_private.close_production_with_payable_impl(p_period_id uuid, p_due_date date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.engineering_production_periods%rowtype; w public.works%rowtype; cat uuid; center uuid; total numeric; title_id uuid; source text; actor uuid:=auth.uid();
begin
 select * into v from public.engineering_production_periods where id=p_period_id for update;
 if actor is null or not found or not app_private.can_manage_company(v.tenant_id,v.company_id) then raise exception 'Competência não autorizada';end if;
 source:='production:'||v.id::text;
 select financial_entry_id into title_id from public.payroll_finance_links where tenant_id=v.tenant_id and company_id=v.company_id and source_key=source;
 if found then
   if v.status<>'closed' then raise exception 'Produção vinculada em estado inconsistente';end if;
   return title_id;
 end if;
 if v.status<>'open' then raise exception 'Competência fechada antes da integração: não gerar retroativamente';end if;
 if v.competence<date '2026-11-01' then raise exception 'Competência histórica não gera título financeiro';end if;
 if p_due_date is null then raise exception 'Informe o vencimento da produção';end if;
 select * into strict w from public.works where id=v.work_id and tenant_id=v.tenant_id and company_id=v.company_id;
 select round(coalesce(sum(e.production_value),0),2) into total from public.engineering_production_entries e where e.tenant_id=v.tenant_id and e.company_id=v.company_id and e.production_period_id=v.id;
 if total<0 then raise exception 'Valor de produção inválido';end if;
 if exists(select 1 from public.engineering_production_entries e join lateral(select count(*) as n,coalesce(sum(t.participant_value),0) as subtotal from public.engineering_production_participants t where t.production_entry_id=e.id and t.tenant_id=e.tenant_id and t.company_id=e.company_id) s on true where e.tenant_id=v.tenant_id and e.company_id=v.company_id and e.production_period_id=v.id and s.n>0 and round(s.subtotal,2)<>round(e.production_value,2)) then raise exception 'Valores dos participantes divergem da produção; confira antes de fechar';end if;
 if total>0 then
  select id into cat from public.financial_categories where tenant_id=v.tenant_id and company_id=v.company_id and status='active' and kind in ('expense','both') and upper(trim(name))='PRODUÇÃO';
  if cat is null then raise exception 'Cadastre a categoria de despesa PRODUÇÃO antes de fechar';end if;
  select id into center from public.cost_centers where tenant_id=v.tenant_id and company_id=v.company_id and status='active' and lower(trim(name))=lower(trim(w.name)) order by id limit 1;
  if exists(select 1 from public.financial_entries f where f.tenant_id=v.tenant_id and f.company_id=v.company_id and f.entry_type='expense' and f.category_id=cat and f.competence_month=v.competence and not exists(select 1 from public.payroll_finance_links l where l.tenant_id=v.tenant_id and l.company_id=v.company_id and l.financial_entry_id=f.id and l.source_kind='production')) then raise exception 'Já existe despesa de produção nesta competência sem vínculo. Confira para evitar duplicidade';end if;
  if exists(select 1 from public.payroll_events pe where pe.tenant_id=v.tenant_id and pe.company_id=v.company_id and pe.competence_month=v.competence and pe.status='active' and pe.event_kind in ('benefit','adjustment_earning') and pe.description ~* 'produ[cç][aã]o') then raise exception 'Existe produção lançada na folha desta competência. Confira para evitar pagamento duplicado';end if;
  title_id:=app_private.upsert_payroll_payable(v.tenant_id,v.company_id,v.competence,'production',source,null,cat,'Produção - '||w.name||' - '||to_char(v.competence,'MM/YYYY'),'Equipe de produção',p_due_date,total,actor);
  update public.financial_entries set work_id=w.id,cost_center_id=center,notes='Gerado pelo fechamento da produção. Origem: '||v.id::text where id=title_id and tenant_id=v.tenant_id and company_id=v.company_id;
 end if;
 perform public.set_engineering_production_period_status(v.id,'close',null);
 return title_id;
end;$function$;
revoke all on function app_private.close_production_with_payable_impl(uuid,date) from public,anon;
grant execute on function app_private.close_production_with_payable_impl(uuid,date) to authenticated;
CREATE OR REPLACE FUNCTION public.close_production_with_payable(p_period_id uuid, p_due_date date)
 RETURNS uuid
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select app_private.close_production_with_payable_impl(p_period_id,p_due_date); $function$;
revoke all on function public.close_production_with_payable(uuid,date) from public,anon;
grant execute on function public.close_production_with_payable(uuid,date) to authenticated;
CREATE OR REPLACE FUNCTION app_private.guard_production_finance_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if new.status is distinct from old.status then
  if old.status='closed' and exists(select 1 from public.payroll_finance_links l where l.tenant_id=old.tenant_id and l.company_id=old.company_id and l.source_key='production:'||old.id::text) then raise exception 'Produção vinculada ao Financeiro: não pode reabrir diretamente';end if;
  if new.status='closed' and new.competence>=date '2026-11-01' and exists(select 1 from public.engineering_production_entries e where e.tenant_id=new.tenant_id and e.company_id=new.company_id and e.production_period_id=new.id and e.production_value>0) and not exists(select 1 from public.payroll_finance_links l where l.tenant_id=new.tenant_id and l.company_id=new.company_id and l.source_key='production:'||new.id::text) then raise exception 'Informe o vencimento no fechamento com integração financeira';end if;
 end if;
 return new;
end;$function$;
drop trigger if exists guard_production_finance_status on public.engineering_production_periods;
create trigger guard_production_finance_status before update of status on public.engineering_production_periods for each row execute function app_private.guard_production_finance_status();
notify pgrst,'reload schema';commit;
