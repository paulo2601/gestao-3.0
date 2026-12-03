import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import type { CompanyScope } from '../domain/registries';

export type ExpenseCardPayment = CompanyScope & { installmentId: string; cardId: string; paidOn: string; amount: number; notes: string | null };

export async function recordExpenseCardPayment(input: ExpenseCardPayment): Promise<string> {
  const rpcResult = await getSupabaseClient().rpc('record_expense_card_payment', {
    p_tenant_id: input.tenantId,
    p_company_id: input.companyId,
    p_installment_id: input.installmentId,
    p_card_id: input.cardId,
    p_paid_on: input.paidOn,
    p_amount: input.amount,
    p_notes: input.notes,
  });
  if (rpcResult.error) throw new Error(rpcResult.error.message);
  const data: unknown = rpcResult.data;
  if (typeof data !== 'string' || !data) throw new Error('Não foi possível confirmar a compra no cartão.');
  return data;
}
