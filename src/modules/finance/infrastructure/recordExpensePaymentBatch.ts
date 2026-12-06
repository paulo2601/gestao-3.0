import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import type { CompanyScope } from '../domain/registries';

export interface ExpenseBatchItem extends CompanyScope {
  installmentId: string;
  description: string;
  amount: number;
}
export interface ExpenseBatchRequest extends CompanyScope {
  accountId: string;
  settledOn: string;
  batchId: string;
  items: readonly ExpenseBatchItem[];
}
export async function recordExpensePaymentBatch(input: ExpenseBatchRequest): Promise<number> {
  const { data, error } = await getSupabaseClient().rpc('record_expense_payment_batch', {
    p_tenant_id: input.tenantId, p_company_id: input.companyId, p_account_id: input.accountId,
    p_settled_on: input.settledOn, p_batch_id: input.batchId,
    p_items: input.items.map(item => ({ installment_id: item.installmentId, amount: item.amount })),
  });
  if (error) throw error;
  if (data !== input.items.length) throw new Error('Resposta inesperada da baixa em lote. Confira o extrato.');
  return data;
}
