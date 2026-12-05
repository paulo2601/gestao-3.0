import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
export async function addProductionAdjustment(input:{periodId:string;employeeId:string;target:number;expected:number;reason:string}){
 const {error}=await getSupabaseClient().rpc('add_production_adjustment',{p_period_id:input.periodId,p_employee_id:input.employeeId,p_target:input.target,p_expected:input.expected,p_reason:input.reason});
 if(error)throw new Error(error.message);
}
