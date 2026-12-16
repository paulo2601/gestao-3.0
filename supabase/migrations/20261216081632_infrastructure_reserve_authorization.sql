create table public.infrastructure_reserve_releases (
 id uuid primary key default gen_random_uuid(), tenant_id uuid not null, company_id uuid not null,
 measurement_id uuid not null references public.measurements(id) on delete restrict,
 addendum_line_id uuid not null references public.contract_addendum_lines(id) on delete restrict,
 control_item_id uuid not null references public.engineering_service_control_items(id) on delete restrict,
 amount numeric(18,2) not null check(amount>0), authorized_by uuid not null,
 authorized_at timestamptz not null default now(), revoked_at timestamptz
);
alter table public.infrastructure_reserve_releases enable row level security;
revoke all on public.infrastructure_reserve_releases from public,anon,authenticated;
grant select on public.infrastructure_reserve_releases to authenticated;
create policy infrastructure_reserve_releases_read on public.infrastructure_reserve_releases for select to authenticated using (app_private.can_access_company(tenant_id,company_id));
create index infrastructure_reserve_releases_active_idx on public.infrastructure_reserve_releases(addendum_line_id,control_item_id,measurement_id) where revoked_at is null;

create or replace function public.infrastructure_measurement_close_review(p_measurement_id uuid)
returns table(target_id uuid,description text,planned numeric,free_balance numeric,protected_reserve numeric,physical_value numeric,reserve_executed numeric,reserve_needed numeric,blocked_reason text)
language plpgsql security invoker set search_path='' as $review$
declare v public.measurements%rowtype;
begin
 select * into v from public.measurements where id=p_measurement_id;
 if not found or not app_private.can_edit_company(v.tenant_id,v.company_id) then raise exception 'Medição não encontrada ou acesso não autorizado.'; end if;
 if v.status<>'draft' then raise exception 'Somente rascunhos podem ser conferidos para fechamento.'; end if;
 return query
 with cutoff as (
  select max(date_trunc('month',m.competence)::date) last_month,
   coalesce(bool_or(date_trunc('month',m.competence)>=date_trunc('month',v.competence)),false) out_of_order
  from public.measurements m where m.contract_id=v.contract_id and m.tenant_id=v.tenant_id and m.company_id=v.company_id and m.id<>v.id and m.status in ('closed','approved')
 ), targets as (
  select a.id target,a.description label,round(a.quantity_delta*a.unit_price,2) contracted,
   round(sum(coalesce(l.exact_gross_value,l.gross_value)),2) proposed
  from public.measurement_lines l join public.contract_addendum_lines a on a.id=l.contract_addendum_line_id
  where l.measurement_id=v.id and l.tenant_id=v.tenant_id and l.company_id=v.company_id
   and exists(select 1 from public.engineering_goal_physical_service_links x join public.engineering_service_control_items i on i.id=x.control_item_id join public.engineering_service_controls c on c.id=i.control_id where x.addendum_line_id=a.id and c.contract_id=v.contract_id and i.tenant_id=v.tenant_id and i.company_id=v.company_id)
  group by a.id
 ), linked as (
  select distinct t.target,i.id item_id,i.category,i.unit,i.contracted_quantity qty,i.contracted_amount amount,i.unit_price rate
  from targets t join public.engineering_goal_physical_service_links x on x.addendum_line_id=t.target
  join public.engineering_service_control_items i on i.id=x.control_item_id
  join public.engineering_service_controls c on c.id=i.control_id and c.contract_id=v.contract_id
  where i.tenant_id=v.tenant_id and i.company_id=v.company_id
 ), item_totals as (
  select i.*,greatest(0,i.qty-coalesce(e.prior_qty,0)) opening_qty,greatest(0,coalesce(e.month_qty,0)) month_qty,
   greatest(0,i.amount-coalesce(r.released,0)) reserve_left,
   greatest(0,least(i.amount,coalesce(e.through_qty,0)*i.rate)-coalesce(r.released,0)) reserve_ready
  from linked i cross join cutoff k
  left join lateral (
   select sum(e.executed_quantity) filter(where date_trunc('month',e.execution_date)::date<=k.last_month) prior_qty,
    sum(e.executed_quantity) filter(where date_trunc('month',e.execution_date)=date_trunc('month',v.competence)) month_qty,
    sum(e.executed_quantity) filter(where date_trunc('month',e.execution_date)<=date_trunc('month',v.competence)) through_qty
   from public.engineering_service_control_entries e where e.item_id=i.item_id and e.tenant_id=v.tenant_id and e.company_id=v.company_id
  ) e on true
  left join lateral (select sum(r.amount) released from public.infrastructure_reserve_releases r join public.measurements m on m.id=r.measurement_id where r.control_item_id=i.item_id and r.addendum_line_id=i.target and r.revoked_at is null and m.status in ('closed','approved')) r on true
 ), totals as (
  select t.*,
   coalesce((select sum(coalesce(l.exact_gross_value,l.gross_value)) from public.measurement_lines l join public.measurements m on m.id=l.measurement_id where l.contract_addendum_line_id=t.target and m.contract_id=v.contract_id and m.tenant_id=v.tenant_id and m.company_id=v.company_id and m.status in ('closed','approved') and m.id<>v.id),0) billed,
   coalesce((select sum(i.reserve_left) from item_totals i where i.target=t.target and i.category='Reserva'),0) protected,
   coalesce((select sum(trunc(i.reserve_ready,2)) from item_totals i where i.target=t.target and i.category='Reserva'),0) ready
  from targets t
 ), budgets as (
  select t.*,greatest(0,round(t.contracted-t.billed-t.protected,2)) free,round(t.contracted-t.billed,2) total_left from totals t
 ), physical_items as (
  select i.*,greatest(0,i.rate)*i.opening_qty weight,
   sum(greatest(0,i.rate)*i.opening_qty) over(partition by i.target) total_weight,
   sum(i.opening_qty) over(partition by i.target) total_qty,
   row_number() over(partition by i.target order by i.item_id) item_order,
   count(*) over(partition by i.target) item_count
  from item_totals i where i.category is distinct from 'Reserva' and lower(trim(i.unit))<>'vb' and i.opening_qty>0
 ), shares as (
  select i.*,b.free,case when i.total_weight>0 then i.weight/i.total_weight else i.opening_qty/nullif(i.total_qty,0) end proportion
  from physical_items i join budgets b on b.target=i.target
 ), allocated as (
  select s.*,case when s.item_order=s.item_count then greatest(0,s.free-coalesce(sum(round(s.free*s.proportion,2)) over(partition by s.target order by s.item_order rows between unbounded preceding and 1 preceding),0))
    else least(round(s.free*s.proportion,2),greatest(0,s.free-coalesce(sum(round(s.free*s.proportion,2)) over(partition by s.target order by s.item_order rows between unbounded preceding and 1 preceding),0))) end share
  from shares s
 ), valued as (
  select b.*,least(b.free,coalesce((select sum(round(least(i.month_qty,i.opening_qty)*i.share/nullif(i.opening_qty,0),2)) from allocated i where i.target=b.target),0)) physical,
   coalesce((select sum(greatest(0,i.opening_qty-i.month_qty)) from allocated i where i.target=b.target),0) remaining_qty,
   exists(select 1 from item_totals i where i.target=b.target and i.category is distinct from 'Reserva' and lower(trim(i.unit))<>'vb') has_physical
  from budgets b
 )
 select b.target,b.label,b.proposed,b.free,b.protected,b.physical,round(b.ready,2),greatest(0,round(b.proposed-b.physical,2)),
  case
   when k.out_of_order then 'Existe fechamento na mesma competência ou posterior; revise a ordem das medições.'
   when b.total_left<b.protected then 'O histórico já compromete a reserva. Revise o contrato antes de fechar.'
   when b.proposed>b.total_left then 'Valor acima do saldo contratual.'
   when b.proposed>b.physical+b.ready then 'Projeção acima da execução registrada. Ajuste a medição ou lance a execução real.'
   when b.has_physical and b.remaining_qty>0 and b.free<=0 then 'Há quantidade a executar sem saldo livre. Revise o contrato.'
   when b.has_physical and b.remaining_qty=0 and b.free>b.physical and b.proposed<b.free then 'Há saldo livre sem metragem restante. Revise a execução e os valores.'
   when b.has_physical and b.remaining_qty=0 and b.proposed<b.physical then 'Última metragem executada: confira o valor integral antes de fechar.'
   else null end
 from valued b cross join cutoff k order by b.label;
end;
$review$;
revoke all on function public.infrastructure_measurement_close_review(uuid) from public,anon;
grant execute on function public.infrastructure_measurement_close_review(uuid) to authenticated;

create or replace function app_private.guard_infrastructure_measurement_closure()
returns trigger language plpgsql security definer set search_path='' as $guard$
declare r record; i record; needed numeric; used numeric; authorized_total numeric:=0; actual_total numeric:=0; authorization_text text; owner_ok boolean;
begin
 if old.status in ('closed','approved') and new.status not in ('closed','approved') then
  update public.infrastructure_reserve_releases set revoked_at=now() where measurement_id=old.id and revoked_at is null;
  return new;
 end if;
 if old.status<>'draft' or new.status not in ('closed','approved') then return new; end if;
 if not app_private.can_edit_company(old.tenant_id,old.company_id) or auth.uid() is null then raise exception 'Fechamento não autorizado.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(old.contract_id::text,0));
 authorization_text:=coalesce(current_setting('app.infrastructure_reserve_authorization',true),'');
 if authorization_text ~ '^AUTORIZAR_RESERVA:[0-9]+([.][0-9]{1,2})?$' then
  authorized_total:=split_part(authorization_text,':',2)::numeric;
 end if;
 for r in select * from public.infrastructure_measurement_close_review(old.id) loop
  if r.blocked_reason is not null then raise exception '%: %',r.description,r.blocked_reason; end if;
  actual_total:=actual_total+r.reserve_needed;
 end loop;
 if actual_total>0 then
  select exists(select 1 from public.tenant_memberships t where t.tenant_id=old.tenant_id and t.user_id=auth.uid() and t.role='tenant_owner' and t.status='active') into owner_ok;
  if not owner_ok or authorized_total<>actual_total then raise exception 'Reserva exige autorização explícita do proprietário no fechamento: R$ %.',actual_total; end if;
  for r in select * from public.infrastructure_measurement_close_review(old.id) where reserve_needed>0 loop
   needed:=r.reserve_needed;
   for i in
    select distinct x.control_item_id,
     greatest(0,least(i.contracted_amount,coalesce((select sum(e.executed_quantity)*i.unit_price from public.engineering_service_control_entries e where e.item_id=i.id and e.tenant_id=old.tenant_id and e.company_id=old.company_id and date_trunc('month',e.execution_date)<=date_trunc('month',old.competence)),0))-coalesce((select sum(a.amount) from public.infrastructure_reserve_releases a where a.control_item_id=i.id and a.addendum_line_id=r.target_id and a.revoked_at is null),0)) ready
    from public.engineering_goal_physical_service_links x join public.engineering_service_control_items i on i.id=x.control_item_id join public.engineering_service_controls c on c.id=i.control_id
    where x.addendum_line_id=r.target_id and i.category='Reserva' and i.tenant_id=old.tenant_id and i.company_id=old.company_id and c.contract_id=old.contract_id order by x.control_item_id
   loop
    used:=least(needed,trunc(i.ready,2));
    if used>0 then
     insert into public.infrastructure_reserve_releases(tenant_id,company_id,measurement_id,addendum_line_id,control_item_id,amount,authorized_by) values(old.tenant_id,old.company_id,old.id,r.target_id,i.control_item_id,used,auth.uid());
     needed:=needed-used;
    end if;
    exit when needed<=0;
   end loop;
   if needed>0 then raise exception 'Reserva executada insuficiente para autorização.'; end if;
  end loop;
 end if;
 return new;
end;
$guard$;
revoke all on function app_private.guard_infrastructure_measurement_closure() from public,anon,authenticated;
create trigger guard_infrastructure_measurement_closure before update of status on public.measurements for each row execute function app_private.guard_infrastructure_measurement_closure();
CREATE OR REPLACE FUNCTION public.set_measurement_status(p_measurement_id uuid, p_action text, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v public.measurements%rowtype;
begin
  select * into v
  from public.measurements
  where id = p_measurement_id
  for update;

  if not found or not app_private.can_edit_company(v.tenant_id, v.company_id) then
    raise exception 'measurement not found or inaccessible';
  end if;

  if p_action = 'close' then
    if v.status <> 'draft' then raise exception 'only draft can be closed'; end if;
    perform set_config('app.infrastructure_reserve_authorization',coalesce(p_reason,''),true);
    update public.measurements
      set status='closed', closed_at=now(), closed_by=auth.uid()
      where id=v.id;
  elsif p_action = 'approve' then
    if v.status <> 'closed' then raise exception 'only closed can be approved'; end if;
    update public.measurements set status='approved' where id=v.id;
  elsif p_action = 'reopen' then
    if v.status not in ('closed','approved') then raise exception 'only closed/approved can be reopened'; end if;
    if nullif(trim(p_reason),'') is null then raise exception 'reopen reason is required'; end if;
    if exists (
      select 1 from public.measurement_finance_links mfl
      where mfl.tenant_id=v.tenant_id and mfl.company_id=v.company_id and mfl.measurement_id=v.id
    ) then raise exception 'measurement already linked to finance and cannot be reopened'; end if;
    update public.measurements
      set status='draft', reopened_at=now(), reopened_by=auth.uid(), reopen_reason=p_reason
      where id=v.id;
    insert into public.measurement_reopen_log(tenant_id,company_id,measurement_id,reason,actor_user_id)
    values(v.tenant_id,v.company_id,v.id,p_reason,auth.uid());
  elsif p_action = 'cancel' then
    if v.status not in ('draft','closed','approved') then raise exception 'measurement cannot be cancelled from current status'; end if;
    if nullif(trim(p_reason),'') is null then raise exception 'cancel reason is required'; end if;
    if exists (
      select 1 from public.measurement_finance_links mfl
      where mfl.tenant_id=v.tenant_id and mfl.company_id=v.company_id and mfl.measurement_id=v.id
    ) then raise exception 'measurement already linked to finance and cannot be cancelled'; end if;
    update public.measurements
      set status='cancelled', notes=concat_ws(E'\n', nullif(notes,''), 'Cancelamento: ' || p_reason)
      where id=v.id;
  else
    raise exception 'invalid measurement action';
  end if;
end;
$function$;
