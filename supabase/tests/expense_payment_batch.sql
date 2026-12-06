begin;

insert into auth.users (id, email)
values ('13000000-0000-0000-0000-000000000099', 'batch-regression@example.invalid');

insert into public.tenants (id, name, slug)
values ('23000000-0000-0000-0000-000000000099', 'Batch Regression Tenant', 'batch-regression-tenant');

insert into public.companies (id, tenant_id, legal_name)
values ('33000000-0000-0000-0000-000000000099', '23000000-0000-0000-0000-000000000099', 'Batch Regression Company');

insert into public.tenant_memberships (tenant_id, user_id, role)
values ('23000000-0000-0000-0000-000000000099', '13000000-0000-0000-0000-000000000099', 'operator');

insert into public.company_memberships (tenant_id, company_id, user_id, role)
values ('23000000-0000-0000-0000-000000000099', '33000000-0000-0000-0000-000000000099', '13000000-0000-0000-0000-000000000099', 'manager');

insert into public.financial_categories (id, tenant_id, company_id, name, kind)
values ('43000000-0000-0000-0000-000000000099', '23000000-0000-0000-0000-000000000099', '33000000-0000-0000-0000-000000000099', 'Batch Regression Test', 'expense');

insert into public.financial_accounts (id, tenant_id, company_id, name, account_type)
values ('53000000-0000-0000-0000-000000000099', '23000000-0000-0000-0000-000000000099', '33000000-0000-0000-0000-000000000099', 'Batch Regression Bank', 'bank');

create temporary table settlement_test_context (installment_id uuid not null);
grant select, insert on settlement_test_context to authenticated;

insert into public.platform_legacy_tenant_exemptions(tenant_id) values ('23000000-0000-0000-0000-000000000099');
set local role authenticated;
select set_config('request.jwt.claim.sub', '13000000-0000-0000-0000-000000000099', true);

insert into settlement_test_context (installment_id)
select installment_id
from public.create_single_financial_entry(
  '23000000-0000-0000-0000-000000000099',
  '33000000-0000-0000-0000-000000000099',
  'expense',
  'Batch Regression test entry',
  'Supplier',
  '43000000-0000-0000-0000-000000000099',
  null,
  '2026-09-01',
  '2026-09-10',
  100.00,
  null
);
insert into settlement_test_context (installment_id)
select installment_id from public.create_single_financial_entry(
 '23000000-0000-0000-0000-000000000099','33000000-0000-0000-0000-000000000099','expense','Batch second expense','Supplier','43000000-0000-0000-0000-000000000099',null,'2026-09-01','2026-09-10',100.00,null);
do $$
declare v_items jsonb; v_bad jsonb; v_batch uuid:='63000000-0000-0000-0000-000000000099'; v_count integer;
begin
 select jsonb_agg(jsonb_build_object('installment_id',installment_id,'amount',100) order by installment_id) into v_items from settlement_test_context;
 v_bad:=jsonb_set(v_items,'{1,amount}','99'::jsonb);
 begin
   perform public.record_expense_payment_batch('23000000-0000-0000-0000-000000000099','33000000-0000-0000-0000-000000000099','53000000-0000-0000-0000-000000000099','2026-09-10',v_batch,v_bad);
   raise exception 'expected rollback';
 exception when others then
   if position('expense balance changed' in sqlerrm)=0 then raise; end if;
 end;
 if exists(select 1 from public.financial_settlements where installment_id in (select installment_id from settlement_test_context)) then raise exception 'partial batch was not rolled back'; end if;
 v_count:=public.record_expense_payment_batch('23000000-0000-0000-0000-000000000099','33000000-0000-0000-0000-000000000099','53000000-0000-0000-0000-000000000099','2026-09-10',v_batch,v_items);
 if v_count<>2 then raise exception 'expected two payments'; end if;
 perform public.record_expense_payment_batch('23000000-0000-0000-0000-000000000099','33000000-0000-0000-0000-000000000099','53000000-0000-0000-0000-000000000099','2026-09-10',v_batch,v_items);
 if (select count(*) from public.financial_settlements where installment_id in (select installment_id from settlement_test_context))<>2 then raise exception 'duplicate batch settlement'; end if;
end $$;
select 'batch rollback, exact payment, idempotent retry: OK' as result;
rollback;
