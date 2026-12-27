import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import type { CompanyScope } from '../domain/registries';

export type ForecastSettlement = CompanyScope & {
  ruleId: string;
  occurrence: string;
  accountId: string;
  settledOn: string;
  amount: number;
  idempotencyKey: string;
  notes: string | null;
  settlesInFull: boolean;
};

export async function settleFinancialRecurrenceForecast(input: ForecastSettlement): Promise<void> {
  const response = await getSupabaseClient().rpc('settle_financial_recurrence_forecast', {
    p_tenant_id: input.tenantId,
    p_company_id: input.companyId,
    p_rule_id: input.ruleId,
    p_occurrence: input.occurrence,
    p_account_id: input.accountId,
    p_settled_on: input.settledOn,
    p_amount: input.amount,
    p_idempotency_key: input.idempotencyKey,
    p_notes: input.notes,
    p_settles_in_full: input.settlesInFull,
  });
  if (response.error) throw new Error(response.error.message);
}
