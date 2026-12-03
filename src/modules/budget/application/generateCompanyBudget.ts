import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
export type ProposalRow={month:string;flow:'income'|'expense';categoryId:string|null;category:string;center:string;amount:number;realized:number;pending:number;status:'new'|'existing'|'review'|'created'};
function isRow(value:unknown):value is ProposalRow{
 if(typeof value!=='object'||value===null)return false;
 const r=value as Record<string,unknown>;
 return typeof r.month==='string'&&(r.flow==='income'||r.flow==='expense')&&(r.categoryId===null||typeof r.categoryId==='string')&&typeof r.category==='string'&&typeof r.center==='string'&&typeof r.amount==='number'&&typeof r.realized==='number'&&typeof r.pending==='number'&&(r.status==='new'||r.status==='existing'||r.status==='review'||r.status==='created');
}
export async function generateCompanyBudget(scope:{tenantId:string;companyId:string;competence:string;costCenterId:string;annual:boolean;apply:boolean}):Promise<ProposalRow[]>{
 const year=scope.competence.slice(0,4);
 const result=await getSupabaseClient().rpc('generate_company_budget',{p_tenant_id:scope.tenantId,p_company_id:scope.companyId,p_from:scope.annual?year+'-01-01':scope.competence+'-01',p_to:scope.annual?year+'-12-01':scope.competence+'-01',p_cost_center_id:scope.costCenterId||null,p_apply:scope.apply});
 if(result.error)throw new Error(result.error.message);
 const data:unknown=result.data;
 if(!Array.isArray(data)||!data.every(isRow))throw new Error('Resposta de orçamento inválida.');
 return data;
}
