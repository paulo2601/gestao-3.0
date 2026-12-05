CREATE OR REPLACE FUNCTION app_private.guard_production_finance_status()
RETURNS trigger LANGUAGE plpgsql SET search_path TO '' AS $function$
declare adjusted_total numeric;
begin
 if new.status is distinct from old.status then
  if old.status='closed' and exists(select 1 from public.payroll_finance_links l where l.tenant_id=old.tenant_id and l.company_id=old.company_id and l.source_key='production:'||old.id::text) then raise exception 'Produção vinculada ao Financeiro: não pode reabrir diretamente';end if;
  if new.status='closed' and new.competence>=date '2026-11-01' then
   select coalesce(sum(e.production_value),0) into adjusted_total from public.engineering_production_entries e where e.tenant_id=new.tenant_id and e.company_id=new.company_id and e.production_period_id=new.id;
   select adjusted_total+coalesce(sum(a.amount),0) into adjusted_total from public.engineering_production_adjustments a where a.tenant_id=new.tenant_id and a.company_id=new.company_id and a.production_period_id=new.id;
   if adjusted_total<0 then raise exception 'Valor de produção inválido';end if;
   if adjusted_total>0 and not exists(select 1 from public.payroll_finance_links l where l.tenant_id=new.tenant_id and l.company_id=new.company_id and l.source_key='production:'||new.id::text) then raise exception 'Informe o vencimento no fechamento com integração financeira';end if;
  end if;
 end if;
 return new;
end;$function$;
