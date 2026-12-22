create or replace function app_private.move_personal_receipt_account_impl(p_tenant_id uuid,p_company_id uuid,p_movement_id uuid,p_from_account_id uuid,p_to_account_id uuid)
returns void language plpgsql security definer set search_path to '' as $fn$
declare v public.financial_account_movements%rowtype; s public.financial_settlements%rowtype; v_entry uuid;
begin
 if auth.uid() is null or not app_private.can_manage_company(p_tenant_id,p_company_id) or not app_private.is_personal_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para esta empresa.';end if;
 select * into v from public.financial_account_movements where id=p_movement_id and tenant_id=p_tenant_id and company_id=p_company_id for update;
 if not found or v.source_type<>'settlement' or v.direction<>'inflow' or v.account_id is distinct from p_from_account_id then raise exception 'Recebimento alterado ou não encontrado. Atualize o extrato.';end if;
 if p_to_account_id is null or not exists(select 1 from public.financial_accounts where id=p_to_account_id and tenant_id=p_tenant_id and company_id=p_company_id and status='active') then raise exception 'Selecione uma conta ativa desta empresa.';end if;
 if p_to_account_id=p_from_account_id then return;end if;
 select * into s from public.financial_settlements where id=v.source_id and tenant_id=p_tenant_id and company_id=p_company_id for update;
 if not found or s.account_id is distinct from v.account_id or s.amount is distinct from v.amount or s.settled_on is distinct from v.movement_on or s.card_transaction_id is not null then raise exception 'Baixa incompatível. Confira o lançamento.';end if;
 select e.id into v_entry from public.financial_installments i join public.financial_entries e on e.id=i.entry_id and e.tenant_id=i.tenant_id and e.company_id=i.company_id where i.id=s.installment_id and i.tenant_id=p_tenant_id and i.company_id=p_company_id and e.entry_type='income';
 if v_entry is null or (select count(*) from public.financial_account_movements where tenant_id=p_tenant_id and company_id=p_company_id and source_type='settlement' and source_id=s.id)<>1 then raise exception 'Recebimento inconsistente. Confira o lançamento.';end if;
 -- Preserve the original receipt and its identity; move both linked rows atomically.
 update public.financial_settlements set account_id=p_to_account_id where id=s.id;
 update public.financial_account_movements set account_id=p_to_account_id where id=v.id;
 update public.personal_settlement_movements set financial_account_id=p_to_account_id,updated_at=now() where tenant_id=p_tenant_id and company_id=p_company_id and financial_settlement_id=s.id;
 update public.personal_settlement_items set financial_account_id=p_to_account_id,updated_at=now() where tenant_id=p_tenant_id and company_id=p_company_id and financial_settlement_id=s.id;
 -- Synchronize the planned account only for an unambiguous one-installment, one-receipt entry.
 if (select count(*) from public.financial_installments where tenant_id=p_tenant_id and company_id=p_company_id and entry_id=v_entry)=1 and (select count(*) from public.financial_settlements where tenant_id=p_tenant_id and company_id=p_company_id and installment_id=s.installment_id)=1 then
 update public.financial_entries set planned_account_id=p_to_account_id,planned_account_company_id=p_company_id,updated_at=now() where id=v_entry and tenant_id=p_tenant_id and company_id=p_company_id;
 end if;
end $fn$;
revoke all on function app_private.move_personal_receipt_account_impl(uuid,uuid,uuid,uuid,uuid) from public,anon;
grant execute on function app_private.move_personal_receipt_account_impl(uuid,uuid,uuid,uuid,uuid) to authenticated;
create or replace function public.move_personal_receipt_account(p_tenant_id uuid,p_company_id uuid,p_movement_id uuid,p_from_account_id uuid,p_to_account_id uuid)
returns void language sql security invoker set search_path to '' as $fn$
 select app_private.move_personal_receipt_account_impl(p_tenant_id,p_company_id,p_movement_id,p_from_account_id,p_to_account_id);
$fn$;
revoke all on function public.move_personal_receipt_account(uuid,uuid,uuid,uuid,uuid) from public,anon;
grant execute on function public.move_personal_receipt_account(uuid,uuid,uuid,uuid,uuid) to authenticated;
