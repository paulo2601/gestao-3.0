begin;
create policy measurement_finance_links_insert_manager on public.measurement_finance_links for insert to authenticated with check (
 linked_by=auth.uid() and app_private.can_manage_company(tenant_id,company_id)
 and exists(select 1 from public.measurements m join public.financial_entries e on e.tenant_id=m.tenant_id and e.company_id=m.company_id and e.measurement_id=m.id join public.financial_installments i on i.tenant_id=e.tenant_id and i.company_id=e.company_id and i.entry_id=e.id join public.measurement_financial_summary s on s.measurement_id=m.id and s.tenant_id=m.tenant_id and s.company_id=m.company_id
 where m.id=measurement_finance_links.measurement_id and m.tenant_id=measurement_finance_links.tenant_id and m.company_id=measurement_finance_links.company_id and m.status='approved' and m.competence>=date '2026-11-01' and m.legacy_source is null and e.id=measurement_finance_links.financial_entry_id and e.entry_type='income' and i.id=measurement_finance_links.financial_installment_id and i.amount=s.net_amount));
notify pgrst,'reload schema';commit;
