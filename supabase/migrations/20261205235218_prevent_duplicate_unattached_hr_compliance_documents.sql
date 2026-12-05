create unique index if not exists employee_documents_compliance_unique_unattached
on public.employee_documents (tenant_id,company_id,employment_contract_id,document_type,coalesce(document_number,''),issued_on,expires_on)
where file_path is null and file_name is null and status='valid' and issued_on is not null and expires_on is not null and (document_type='aso' or (document_type='other' and (document_number ~* '^NR[[:space:]-]*[0-9]' or document_number ~* '^Ordem de Servi')));
