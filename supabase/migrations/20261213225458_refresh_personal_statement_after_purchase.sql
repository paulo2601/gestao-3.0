create or replace function app_private.refresh_personal_statement_after_insert() returns trigger
language plpgsql security invoker set search_path='' as $$
declare target record; total numeric(14,2);
begin
 for target in
  select s.id,s.tenant_id,s.company_id,s.card_id,s.statement_month
  from public.card_statements s
  join (select distinct tenant_id,company_id,card_id,statement_month from new_installments) i
    on i.tenant_id=s.tenant_id and i.company_id=s.company_id and i.card_id=s.card_id and i.statement_month=s.statement_month
  join public.companies c on c.id=s.company_id and c.tenant_id=s.tenant_id and c.app_variant='secondary'
  order by s.id for update of s
 loop
  select sum(i.amount)::numeric(14,2) into total from public.card_installments i
   where i.tenant_id=target.tenant_id and i.company_id=target.company_id and i.card_id=target.card_id and i.statement_month=target.statement_month;
  if total>0 then update public.card_statements set statement_amount=total where id=target.id and statement_amount is distinct from total;end if;
 end loop;
 return null;
end $$;
revoke all on function app_private.refresh_personal_statement_after_insert() from public,anon;
grant execute on function app_private.refresh_personal_statement_after_insert() to authenticated;
drop trigger if exists refresh_personal_statement_after_insert on public.card_installments;
create trigger refresh_personal_statement_after_insert after insert on public.card_installments referencing new table as new_installments for each statement execute function app_private.refresh_personal_statement_after_insert();