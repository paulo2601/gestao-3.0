create table public.engineering_production_adjustments (
 id uuid primary key default gen_random_uuid(),
 tenant_id uuid not null, company_id uuid not null,
 production_period_id uuid not null references public.engineering_production_periods(id) on delete restrict,
 employment_contract_id uuid not null references public.employment_contracts(id) on delete restrict,
 amount numeric(14,2) not null check(amount<>0),
 reason text not null check(length(trim(reason))>0),
 created_by uuid not null, created_at timestamptz not null default now()
);
create index engineering_production_adjustments_period_idx on public.engineering_production_adjustments(tenant_id,company_id,production_period_id,employment_contract_id);
alter table public.engineering_production_adjustments enable row level security;
revoke all on public.engineering_production_adjustments from public,anon,authenticated;
grant select on public.engineering_production_adjustments to authenticated;
create policy engineering_production_adjustments_read on public.engineering_production_adjustments for select to authenticated using(app_private.can_access_company(tenant_id,company_id));

create function app_private.production_employee_values(p_period uuid)
returns table(employment_contract_id uuid, base_value numeric, adjustment numeric)
language sql stable set search_path='' as $$
with amounts as (
 select t.employment_contract_id,t.participant_value as base_value,0::numeric as adjustment
 from public.engineering_production_entries e join public.engineering_production_participants t on t.production_entry_id=e.id and t.tenant_id=e.tenant_id and t.company_id=e.company_id where e.production_period_id=p_period
 union all
 select e.employment_contract_id,e.production_value,0::numeric from public.engineering_production_entries e where e.production_period_id=p_period and not exists(select 1 from public.engineering_production_participants t where t.production_entry_id=e.id and t.tenant_id=e.tenant_id and t.company_id=e.company_id)
 union all
 select a.employment_contract_id,0::numeric,a.amount from public.engineering_production_adjustments a where a.production_period_id=p_period
)
select a.employment_contract_id,round(coalesce(sum(a.base_value),0),2),round(coalesce(sum(a.adjustment),0),2) from amounts a group by a.employment_contract_id;
$$;
revoke all on function app_private.production_employee_values(uuid) from public,anon,authenticated;

create function app_private.add_production_adjustment_impl(p_period_id uuid,p_employee_id uuid,p_target numeric,p_expected numeric,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v public.engineering_production_periods%rowtype; old_total numeric; delta numeric; new_id uuid; actor uuid:=auth.uid();
begin
 select * into v from public.engineering_production_periods where id=p_period_id for update;
 if actor is null or not found or not app_private.can_manage_company(v.tenant_id,v.company_id) then raise exception 'Competência não autorizada';end if;
 if v.status<>'open' then raise exception 'Competência fechada: ajuste não permitido';end if;
 if p_target is null or p_expected is null or p_target<0 or p_target>99999999999.99 or p_target<>round(p_target,2) or nullif(trim(p_reason),'') is null then raise exception 'Informe valor final válido e motivo';end if;
 if not exists(select 1 from public.employment_contracts c where c.id=p_employee_id and c.tenant_id=v.tenant_id and c.company_id=v.company_id) then raise exception 'Colaborador não autorizado';end if;
 select base_value+adjustment into old_total from app_private.production_employee_values(v.id) where employment_contract_id=p_employee_id;
 if not found then raise exception 'Colaborador sem produção nesta competência';end if;
 if old_total<>round(p_expected,2) then raise exception 'Valor atualizado por outro lançamento. Recarregue e confira novamente';end if;
 delta:=round(p_target-old_total,2);
 if delta=0 then return null;end if;
 insert into public.engineering_production_adjustments(tenant_id,company_id,production_period_id,employment_contract_id,amount,reason,created_by) values(v.tenant_id,v.company_id,v.id,p_employee_id,delta,trim(p_reason),actor) returning id into new_id;
 return new_id;
end;$$;
revoke all on function app_private.add_production_adjustment_impl(uuid,uuid,numeric,numeric,text) from public,anon;
grant execute on function app_private.add_production_adjustment_impl(uuid,uuid,numeric,numeric,text) to authenticated;
create function public.add_production_adjustment(p_period_id uuid,p_employee_id uuid,p_target numeric,p_expected numeric,p_reason text)
returns uuid language sql security invoker set search_path='' as $$select app_private.add_production_adjustment_impl(p_period_id,p_employee_id,p_target,p_expected,p_reason);$$;
revoke all on function public.add_production_adjustment(uuid,uuid,numeric,numeric,text) from public,anon;
grant execute on function public.add_production_adjustment(uuid,uuid,numeric,numeric,text) to authenticated;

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

notify pgrst,'reload schema';