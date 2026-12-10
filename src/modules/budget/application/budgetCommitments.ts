import type { SupabaseClient } from '@supabase/supabase-js';
import {budgetCategoryId,type Data} from './companyBudgetViewModel';

type FlowType='income'|'expense';
type MonthlyRow={source_kind:string;item_id:string;parent_id:string;competence_month:string;due_date:string;entry_type:FlowType;description:string;counterparty_name:string|null;category_id:string|null;cost_center_id:string|null;installment_number:number;installment_count:number;planned_amount:number|string;pending_amount:number|string;realized_amount:number|string};
export type BudgetCommitments=Map<string,number>;
export type UnregisteredBudgetEntry={key:string;sourceKind:string;flowType:FlowType;itemId:string;parentId:string;competenceMonth:string;dueDate:string;description:string;counterpartyName:string|null;categoryId:string|null;costCenterId:string|null;installmentNumber:number;installmentCount:number;amount:number};

const value=(raw:number|string|null|undefined)=>{const parsed=Number(raw??0);return Number.isFinite(parsed)?parsed:0;};
const key=(categoryId:string|null,costCenterId:string|null)=>`${categoryId??'none'}:${costCenterId??'general'}`;
const flowKey=(flowType:FlowType,categoryId:string|null,costCenterId:string|null)=>`${flowType}:${key(categoryId,costCenterId)}`;

async function monthlyRows(client:SupabaseClient,tenantId:string,companyId:string,competenceMonth:string){
 const result=await client.from('budget_monthly_items_v2').select('source_kind,item_id,parent_id,competence_month,due_date,entry_type,description,counterparty_name,category_id,cost_center_id,installment_number,installment_count,planned_amount,pending_amount,realized_amount').eq('tenant_id',tenantId).eq('company_id',companyId).eq('competence_month',competenceMonth);
 if(result.error)throw result.error;
 return(result.data??[])as MonthlyRow[];
}
async function budgetCategories(client:SupabaseClient,tenantId:string,companyId:string){const result=await client.from('financial_categories').select('id,name,kind,status').eq('tenant_id',tenantId).eq('company_id',companyId).returns<Data['categories']>();if(result.error)throw result.error;return result.data??[];}
export async function loadBudgetCommitments(client:SupabaseClient,tenantId:string,companyId:string,competenceMonth:string):Promise<BudgetCommitments>{
 const totals:BudgetCommitments=new Map();
 const [rows,categories]=await Promise.all([monthlyRows(client,tenantId,companyId,competenceMonth),budgetCategories(client,tenantId,companyId)]);
 for(const row of rows){if(row.entry_type!=='expense')continue;const itemKey=key(budgetCategoryId(categories,row.category_id,row.entry_type),row.cost_center_id);totals.set(itemKey,(totals.get(itemKey)??0)+Math.max(value(row.planned_amount),value(row.pending_amount)+value(row.realized_amount)));}
 return totals;
}
export async function loadUnregisteredBudgetEntries(client:SupabaseClient,tenantId:string,companyId:string,competenceMonth:string,budgetedKeys:ReadonlySet<string>,otherCategoryIds:ReadonlySet<string>):Promise<UnregisteredBudgetEntry[]>{
 const [rows,plans,limits,categories]=await Promise.all([
  monthlyRows(client,tenantId,companyId,competenceMonth),
  client.from('budget_plans').select('flow_type,category_id,cost_center_id').eq('tenant_id',tenantId).eq('company_id',companyId).eq('competence_month',competenceMonth).returns<{flow_type:FlowType;category_id:string|null;cost_center_id:string|null}[]>(),
  client.from('budget_limits').select('category_id,cost_center_id').eq('tenant_id',tenantId).eq('company_id',companyId).eq('competence_month',competenceMonth).eq('status','active').returns<{category_id:string|null;cost_center_id:string|null}[]>(),
  budgetCategories(client,tenantId,companyId)
 ]);
 if(plans.error)throw plans.error;
 if(limits.error)throw limits.error;
 const registered=new Set(budgetedKeys);
 for(const p of plans.data??[])registered.add(flowKey(p.flow_type,p.category_id,p.cost_center_id));
 for(const l of limits.data??[])registered.add(flowKey('expense',l.category_id,l.cost_center_id));
 return rows.filter(row=>{const id=budgetCategoryId(categories,row.category_id,row.entry_type);if(id!==row.category_id&&(registered.has(flowKey(row.entry_type,id,row.cost_center_id))||registered.has(flowKey(row.entry_type,id,null))))return false;return !row.category_id||!row.cost_center_id||otherCategoryIds.has(row.category_id)||!registered.has(flowKey(row.entry_type,id,row.cost_center_id));}).map(row=>({key:`${row.source_kind}:${row.item_id}`,sourceKind:row.source_kind,flowType:row.entry_type,itemId:row.item_id,parentId:row.parent_id,competenceMonth:row.competence_month,dueDate:row.due_date,description:row.description,counterpartyName:row.counterparty_name,categoryId:row.category_id,costCenterId:row.cost_center_id,installmentNumber:row.installment_number,installmentCount:row.installment_count,amount:Math.max(value(row.planned_amount),value(row.pending_amount)+value(row.realized_amount))}));
}
export function committedAmount(commitments:BudgetCommitments,categoryId:string|null,costCenterId:string|null,realized:number){return Math.max(realized,commitments.get(key(categoryId,costCenterId))??0);}
export function budgetScopeKey(categoryId:string|null,costCenterId:string|null){return key(categoryId,costCenterId);}
export function budgetFlowScopeKey(flowType:FlowType,categoryId:string|null,costCenterId:string|null){return flowKey(flowType,categoryId,costCenterId);}

export async function classifyUnregisteredBudgetEntry(client:SupabaseClient,tenantId:string,companyId:string,item:UnregisteredBudgetEntry,categoryId:string,costCenterId:string|null){
 if(!categoryId)throw new Error('Selecione uma categoria para classificar o lançamento.');
 if(item.sourceKind==='financial_installment'){
  const result=await client.from('financial_entries').update({category_id:categoryId,cost_center_id:costCenterId||null}).eq('tenant_id',tenantId).eq('company_id',companyId).eq('id',item.parentId);
  if(result.error)throw result.error;
  return;
 }
 if(item.sourceKind==='card_installment'){
  const result=await client.from('card_transactions').update({category_id:categoryId,cost_center_id:costCenterId||null}).eq('tenant_id',tenantId).eq('expense_company_id',companyId).eq('id',item.parentId);
  if(result.error)throw result.error;
  return;
 }
 throw new Error('Origem do lançamento ainda não permite classificação automática.');
}
