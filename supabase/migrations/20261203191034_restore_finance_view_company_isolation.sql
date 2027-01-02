begin;
alter view public.finance_monthly_items set (security_invoker = true);
alter view public.budget_limit_transaction_details_base set (security_invoker = true);
alter view public.projected_cash_flow set (security_invoker = true);
notify pgrst,'reload schema';
commit;
