-- Extend existing payroll forecast while preserving invoker security and all calculation rules.
do $migration$
declare v text; old_expr text := 'date_trunc(''year''::text, CURRENT_DATE::timestamp with time zone) + ''11 mons''::interval'; new_expr text := 'date_trunc(''year''::text, CURRENT_DATE::timestamp with time zone) + ''23 mons''::interval';
begin
 select pg_get_viewdef('public.budget_salary_projection'::regclass,true) into v;
 if position(new_expr in v)>0 then return; end if;
 if position(old_expr in v)=0 then raise exception 'Definição de projeção divergente; nenhuma alteração aplicada'; end if;
 execute 'create or replace view public.budget_salary_projection with (security_invoker=true) as ' || replace(v,old_expr,new_expr);
end $migration$;
