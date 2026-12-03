import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';

export async function setEngineeringProductionPeriodStatus(input:{periodId:string;action:'close'|'reopen';reason:string|null;dueDate?:string}){
  const client=getSupabaseClient();
  if(input.action==='close'&&input.dueDate){const result=await client.rpc('close_production_with_payable',{p_period_id:input.periodId,p_due_date:input.dueDate});if(result.error)throw new Error(result.error.message);window.dispatchEvent(new Event('finance-data-changed'));return;}
  const result=await client.rpc('set_engineering_production_period_status',{p_period_id:input.periodId,p_action:input.action,p_reason:input.reason});
  if(result.error)throw result.error;
}
