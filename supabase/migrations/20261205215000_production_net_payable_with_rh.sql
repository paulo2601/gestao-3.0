alter table public.engineering_production_periods add column if not exists closed_payable_amount numeric(14,2);
create function app_private.production_net_rows(p_period uuid)
returns table(employee_id uuid, original numeric, adjustment numeric, rh_discount numeric, payable numeric)
language sql stable set search_path='' as $$
 select x.employment_contract_id,x.base_value,x.adjustment,d.amount,round(x.base_value+x.adjustment-d.amount,2)
 from public.engineering_production_periods p cross join lateral app_private.production_employee_values(p.id) x
 cross join lateral (select 500::numeric*count(*) amount from public.employee_attendance_daily a where a.tenant_id=p.tenant_id and a.company_id=p.company_id and a.employment_contract_id=x.employment_contract_id and a.attendance_date>=p.competence and a.attendance_date<p.competence+interval '1 month' and a.status='absence') d
 where p.id=p_period;
$$;
revoke all on function app_private.production_net_rows(uuid) from public,anon,authenticated;
create function app_private.production_period_totals_impl(p_period uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v public.engineering_production_periods%rowtype; original numeric; net numeric; rh numeric; adj numeric; details jsonb; recorded numeric;
begin
 select * into v from public.engineering_production_periods where id=p_period;
 if auth.uid() is null or not found or not app_private.can_access_company(v.tenant_id,v.company_id) or not public.platform_module_allowed(v.tenant_id,'producao') or not public.platform_module_allowed(v.tenant_id,'rh') then raise exception 'Competência não autorizada';end if;
 select coalesce(sum(e.production_value),0) into original from public.engineering_production_entries e where e.production_period_id=v.id and e.tenant_id=v.tenant_id and e.company_id=v.company_id;
 select coalesce(sum(x.payable),0),coalesce(sum(x.rh_discount),0),coalesce(sum(x.adjustment),0),coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) into net,rh,adj,details from app_private.production_net_rows(v.id) x;
 if v.status='closed' then
  select l.generated_amount into recorded from public.payroll_finance_links l where l.tenant_id=v.tenant_id and l.company_id=v.company_id and l.source_key='production:'||v.id::text;
  net:=coalesce(v.closed_payable_amount,recorded);
  details:='[]'::jsonb;
 end if;
 return jsonb_build_object('period_id',v.id,'original',original,'adjustment',adj,'rh_discount',rh,'payable',net,'employees',details);
end;$$;
revoke all on function app_private.production_period_totals_impl(uuid) from public,anon;
grant execute on function app_private.production_period_totals_impl(uuid) to authenticated;
create function public.production_period_totals(p_period uuid) returns jsonb language sql stable security invoker set search_path='' as $$ select app_private.production_period_totals_impl(p_period); $$;
revoke all on function public.production_period_totals(uuid) from public,anon;
grant execute on function public.production_period_totals(uuid) to authenticated;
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
 select total+coalesce(sum(a.amount),0) into total from public.engineering_production_adjustments a where a.production_period_id=v.id and a.tenant_id=v.tenant_id and a.company_id=v.company_id;
 if exists(select 1 from app_private.production_employee_values(v.id) x where x.base_value+x.adjustment<0) then raise exception 'Ajuste deixou valor individual negativo; confira antes de fechar';end if;
 if total<0 then raise exception 'Valor de produção inválido';end if;
 if exists(select 1 from public.engineering_production_entries e join lateral(select count(*) as n,coalesce(sum(t.participant_value),0) as subtotal from public.engineering_production_participants t where t.production_entry_id=e.id and t.tenant_id=e.tenant_id and t.company_id=e.company_id) s on true where e.tenant_id=v.tenant_id and e.company_id=v.company_id and e.production_period_id=v.id and s.n>0 and round(s.subtotal,2)<>round(e.production_value,2)) then raise exception 'Valores dos participantes divergem da produção; confira antes de fechar';end if;
 if exists(select 1 from app_private.production_net_rows(v.id) x where x.payable<0) then raise exception 'Valor a pagar negativo para um colaborador. Revise os ajustes antes de fechar';end if;
 if exists(select 1 from app_private.production_net_rows(v.id) x join public.engineering_production_periods other on other.tenant_id=v.tenant_id and other.company_id=v.company_id and other.competence=v.competence and other.id<>v.id where x.rh_discount>0 and exists(select 1 from app_private.production_employee_values(other.id) z where z.employment_contract_id=x.employee_id)) then raise exception 'Colaborador com desconto RH em mais de uma obra na competência. Confira a distribuição antes de fechar';end if;
 select coalesce(sum(x.payable),0) into total from app_private.production_net_rows(v.id) x;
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


create or replace function app_private.guard_production_finance_status()
returns trigger language plpgsql set search_path='' as $$
declare net numeric; linked numeric; data jsonb;
begin
 if new.status is distinct from old.status then
  if old.status='closed' and (old.closed_payable_amount is not null or exists(select 1 from public.payroll_finance_links l where l.tenant_id=old.tenant_id and l.company_id=old.company_id and l.source_key='production:'||old.id::text)) then raise exception 'Produção vinculada ao Financeiro: não pode reabrir diretamente';end if;
  if new.status='closed' and new.competence>=date '2026-11-01' then
   data:=app_private.production_period_totals_impl(old.id);
   net:=(data->>'payable')::numeric;
   if net is null or net<0 or exists(select 1 from jsonb_array_elements(data->'employees') x where (x->>'payable')::numeric<0) then raise exception 'Valor de produção inválido';end if;
   select l.generated_amount into linked from public.payroll_finance_links l where l.tenant_id=old.tenant_id and l.company_id=old.company_id and l.source_key='production:'||old.id::text;
   if net>0 and linked is distinct from net then raise exception 'Feche a produção com integração financeira pelo valor líquido';end if;
   new.closed_payable_amount:=net;
  else new.closed_payable_amount:=old.closed_payable_amount;
  end if;
 else new.closed_payable_amount:=old.closed_payable_amount;
 end if;
 return new;
end;$$;
drop trigger guard_production_finance_status on public.engineering_production_periods;
create trigger guard_production_finance_status before update on public.engineering_production_periods for each row execute function app_private.guard_production_finance_status();
notify pgrst,'reload schema';