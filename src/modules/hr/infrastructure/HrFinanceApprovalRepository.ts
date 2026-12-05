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

export async function getThirteenthSalaryReference(input:{tenantId:string;companyId:string;contractId:string;baseDate:string;year:number}):Promise<{salary:number;firstRegistered:number|null;secondRegistered:number|null}>{
 const {tenantId,companyId,contractId,baseDate,year}=input;
 const source='thirteenth:'+contractId+':'+year+':';
 const [salary,links]=await Promise.all([
  getSupabaseClient().from('compensation_terms').select('base_salary').eq('tenant_id',tenantId).eq('company_id',companyId).eq('employment_contract_id',contractId).lte('valid_from',baseDate).or('valid_to.is.null,valid_to.gte.'+baseDate).order('valid_from',{ascending:false}).limit(1).maybeSingle(),
  getSupabaseClient().from('payroll_finance_links').select('source_key,generated_amount').eq('tenant_id',tenantId).eq('company_id',companyId).eq('source_kind','thirteenth').in('source_key',[source+'1',source+'2'])
 ]);
 if(salary.error||links.error)throw Error(salary.error?.message??links.error?.message??'Erro na consulta');
 if(!salary.data)throw Error('Não há salário vigente para a referência do cálculo. Confira o holerite.');
 const rows=(links.data??[]) as {source_key:string;generated_amount:number|string}[];
 const first=rows.find(x=>x.source_key===source+'1'),second=rows.find(x=>x.source_key===source+'2');
 return {salary:Number(salary.data.base_salary),firstRegistered:first?Number(first.generated_amount):null,secondRegistered:second?Number(second.generated_amount):null};
}
