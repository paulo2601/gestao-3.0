-- Seed only the approved starter catalog; no balances, budgets or transactions.
create or replace function app_private.seed_personal_access_categories()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.financial_categories(tenant_id,company_id,name,kind,status)
  select new.tenant_id,new.company_id,v.name,v.kind,'active'
  from (values
    ('ALIMENTAÇÃO','expense'),('BENS E AQUISIÇÕES','expense'),
    ('EMPRÉSTIMO','expense'),('LAZER','expense'),('MERCADO','expense'),
    ('MORADIA','expense'),('PRESENTE','expense'),('SAÚDE','expense'),
    ('TELEFONIA','expense'),('VESTUÁRIO','expense'),
    ('RECEBIMENTO DE SALÁRIO','income')
  ) as v(name,kind)
  on conflict (tenant_id,company_id,name) do nothing;
  return new;
end;
$$;
revoke all on function app_private.seed_personal_access_categories() from public,anon,authenticated;
create trigger seed_personal_access_categories_after_insert
after insert on app_private.personal_access_environments
for each row execute function app_private.seed_personal_access_categories();

-- Initialize previously created empty active/pending environments only.
-- Leave blocked/revoked and personalized catalogs unchanged.
insert into public.financial_categories(tenant_id,company_id,name,kind,status)
select e.tenant_id,e.company_id,v.name,v.kind,'active'
from app_private.personal_access_environments e
cross join (values
    ('ALIMENTAÇÃO','expense'),('BENS E AQUISIÇÕES','expense'),
    ('EMPRÉSTIMO','expense'),('LAZER','expense'),('MERCADO','expense'),
    ('MORADIA','expense'),('PRESENTE','expense'),('SAÚDE','expense'),
    ('TELEFONIA','expense'),('VESTUÁRIO','expense'),
    ('RECEBIMENTO DE SALÁRIO','income')
) as v(name,kind)
where e.revoked_at is null and e.status in ('active','pending')
and not exists(select 1 from public.financial_categories f where f.tenant_id=e.tenant_id and f.company_id=e.company_id)
on conflict (tenant_id,company_id,name) do nothing;
