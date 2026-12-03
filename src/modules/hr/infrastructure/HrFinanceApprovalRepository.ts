import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
export type HrPaymentKind='net_salary'|'vacation'|'termination'|'thirteenth';
type Scope={tenantId:string;companyId:string;month:string;dueDate:string};
export async function approveHrPayment(input:Scope&{contractId:string;kind:HrPaymentKind;reference:string;amount:number}):Promise<void>{
 const r=await getSupabaseClient().rpc('approve_hr_payment',{p_tenant_id:input.tenantId,p_company_id:input.companyId,p_contract_id:input.contractId,p_month:input.month,p_kind:input.kind,p_reference:input.reference,p_due:input.dueDate,p_amount:input.amount});
 if(r.error)throw Error(r.error.message);
 window.dispatchEvent(new Event('finance-data-changed'));
}
export async function approveHrFortnight(input:Scope&{half:number;rows:{contract_id:string;amount:number}[];filters:Record<string,string>}):Promise<void>{
 const r=await getSupabaseClient().rpc('approve_hr_fortnight',{p_tenant_id:input.tenantId,p_company_id:input.companyId,p_month:input.month,p_half:input.half,p_due:input.dueDate,p_rows:input.rows,p_filters:input.filters});
 if(r.error)throw Error(r.error.message);
 window.dispatchEvent(new Event('finance-data-changed'));
}
