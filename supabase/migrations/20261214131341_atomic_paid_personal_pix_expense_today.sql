create or replace function public.create_paid_personal_pix_expense(
 p_tenant_id uuid,p_company_id uuid,p_description text,p_counterparty_name text,p_category_id uuid,p_cost_center_id uuid,p_payment_date date,p_amount numeric,p_account_id uuid,p_notes text,p_idempotency_key text
) returns uuid language plpgsql security invoker set search_path='' as $$
declare v_entry uuid;v_installment uuid;v_result record;v_today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
 if auth.uid() is null or not app_private.is_personal_company(p_tenant_id,p_company_id) or not app_private.can_manage_company(p_tenant_id,p_company_id) then raise exception 'Sem permissão para este ambiente.' using errcode='42501';end if;
 if p_payment_date is distinct from v_today then raise exception 'A baixa automática de Pix nesta operação exige a data de hoje.';end if;
 if p_idempotency_key is null or length(p_idempotency_key)>200 or btrim(p_idempotency_key)='' then raise exception 'Identificador de pagamento inválido.';end if;
 if not exists(select 1 from public.financial_accounts a where a.tenant_id=p_tenant_id and a.company_id=p_company_id and a.id=p_account_id and a.status='active') then raise exception 'Selecione uma conta ativa do seu ambiente pessoal.';end if;
 select e.entry_id,e.installment_id into strict v_entry,v_installment from public.create_single_financial_entry(p_tenant_id,p_company_id,'expense',p_description,p_counterparty_name,p_category_id,p_cost_center_id,date_trunc('month',p_payment_date)::date,p_payment_date,p_amount,p_notes) e;
 update public.financial_entries set payment_method='pix',include_in_budget=true where tenant_id=p_tenant_id and company_id=p_company_id and id=v_entry;
 if not found then raise exception 'Não foi possível atualizar o lançamento.';end if;
 perform public.set_financial_entry_planned_account(p_tenant_id,p_company_id,v_entry,p_account_id);
 select * into strict v_result from public.record_financial_settlement(p_tenant_id,p_company_id,v_installment,p_account_id,p_payment_date,p_amount,p_idempotency_key,'Liquidação automática via Pix',false);
 if v_result.financial_status is distinct from 'paid' or not exists(select 1 from public.financial_account_movements m where m.tenant_id=p_tenant_id and m.company_id=p_company_id and m.account_id=p_account_id and m.source_id=v_result.settlement_id and m.direction='outflow' and m.amount=p_amount and m.movement_on=p_payment_date) then raise exception 'Baixa Pix não confirmada; nenhum lançamento foi criado.';end if;
 return v_entry;
end;
$$;
revoke all on function public.create_paid_personal_pix_expense(uuid,uuid,text,text,uuid,uuid,date,numeric,uuid,text,text) from public,anon,authenticated;
grant execute on function public.create_paid_personal_pix_expense(uuid,uuid,text,text,uuid,uuid,date,numeric,uuid,text,text) to authenticated;
