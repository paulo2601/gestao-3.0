import { isExcludedPersonalBudgetCategory } from '../../budget/domain/personalBudgetExclusions';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import { cents,nextMonth,plannedPaid,proportionalPaid,type MonthlyExpense } from './personalMonthlyCategory';

type MonthlyRow={item_id:string;parent_id:string;installment_number:number;installment_count:number;source_kind:string;description:string;due_date:string;category_id:string|null;planned_amount:number|string;realized_amount:number|string;payment_status:string};
type ForecastRow={item_key:string;description:string;due_date:string;amount:number|string};
type CategoryRow={id:string;name:string};
type RuleRow={id:string;category_id:string|null};
type InstallmentRow={id:string;card_id:string;statement_month:string};
type StatementRow={card_id:string;statement_month:string;statement_amount:number|string;paid_amount:number|string};
type QueryPage<T>={data:T[]|null;error:{message:string}|null};
async function pages<T>(query:(start:number,end:number)=>PromiseLike<QueryPage<T>>):Promise<T[]>{
 const rows:T[]=[];for(let offset=0;;offset+=500){const {data,error}=await query(offset,offset+499);if(error)throw new Error(error.message);rows.push(...(data??[]));if(!data||data.length<500)return rows;}
}
export async function loadPersonalMonthlyMovements(tenantId:string,companyId:string,month:string,flow:'income'|'expense'='expense',budgetMode=false,exclusiveEnd?:string):Promise<MonthlyExpense[]>{
 const client=getSupabaseClient();const from=month+'-01',to=exclusiveEnd??nextMonth(month);
 const [items,forecasts,categories,rules,installments,statements]=await Promise.all([
  pages<MonthlyRow>((a,b)=>client.from('finance_monthly_items').select('item_id,parent_id,installment_number,installment_count,source_kind,description,due_date,category_id,planned_amount,realized_amount,payment_status').eq('tenant_id',tenantId).eq('company_id',companyId).eq('entry_type',flow).gte('due_date',from).lt('due_date',to).order('item_id').range(a,b).returns<MonthlyRow[]>()),
  pages<ForecastRow>((a,b)=>client.from('finance_planning_items').select('item_key,description,due_date,amount').eq('tenant_id',tenantId).eq('company_id',companyId).eq('source_kind','financial_recurrence_forecast').eq('entry_type',flow).gte('due_date',from).lt('due_date',to).order('item_key').range(a,b).returns<ForecastRow[]>()),
  pages<CategoryRow>((a,b)=>client.from('financial_categories').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId).order('id').range(a,b).returns<CategoryRow[]>()),
  pages<RuleRow>((a,b)=>client.from('financial_recurrence_rules').select('id,category_id').eq('tenant_id',tenantId).eq('company_id',companyId).order('id').range(a,b).returns<RuleRow[]>()),
  pages<InstallmentRow>((a,b)=>client.from('card_installments').select('id,card_id,statement_month').eq('tenant_id',tenantId).eq('company_id',companyId).gte('statement_month',from).lt('statement_month',to).order('id').range(a,b).returns<InstallmentRow[]>()),
  pages<StatementRow>((a,b)=>client.from('credit_card_statement_balances').select('card_id,statement_month,statement_amount,paid_amount').eq('tenant_id',tenantId).eq('company_id',companyId).gte('statement_month',from).lt('statement_month',to).order('card_id').order('statement_month').range(a,b).returns<StatementRow[]>())
 ]);
 const names=new Map(categories.map(c=>[c.id,c.name.trim()]));const category=(id:string|null|undefined)=>id?names.get(id)||'Sem categoria':'Sem categoria';
 const excluded=(id:string|null|undefined)=>budgetMode&&isExcludedPersonalBudgetCategory(flow,names.get(id??''),companyId);
 const marketIds=categories.filter(c=>c.name.trim().toUpperCase()==='MERCADO').map(c=>c.id);
 const marketPurchases=budgetMode&&flow==='expense'&&marketIds.length?await pages<{id:string;description:string;purchase_date:string;category_id:string;total_amount:number|string}>((a,b)=>client.from('card_transactions').select('id,description,purchase_date,category_id,total_amount').eq('tenant_id',tenantId).eq('company_id',companyId).in('category_id',marketIds).gte('purchase_date',from).lt('purchase_date',to).or('is_third_party_purchase.is.null,is_third_party_purchase.eq.false').order('id').range(a,b)): [];
 const ruleCategories=new Map(rules.map(r=>[r.id,r.category_id]));const byItem=new Map(installments.map(i=>[i.id,i]));const byStatement=new Map(statements.map(s=>[s.card_id+':'+s.statement_month,s]));
 return [...items.filter(row=>!excluded(row.category_id)&&!(budgetMode&&flow==='expense'&&row.source_kind==='card_installment'&&marketIds.includes(row.category_id??''))).map((row):MonthlyExpense=>{
  const planned=cents(row.planned_amount);const card=row.source_kind==='card_installment';let paid=plannedPaid(planned,row.payment_status,cents(row.realized_amount));
  if(card){const item=byItem.get(row.item_id);const statement=item?byStatement.get(item.card_id+':'+item.statement_month):undefined;paid=row.payment_status==='paid'?planned:statement?proportionalPaid(planned,cents(statement.statement_amount),cents(statement.paid_amount)):0;}
  return {id:row.source_kind+':'+row.item_id,description:row.description,dueDate:row.due_date,category:category(row.category_id),categoryId:row.category_id,parentId:row.parent_id,installmentNumber:row.installment_number,installmentCount:row.installment_count,source:card?'Cartão':'Conta',plannedCents:planned,paidCents:paid};
 }),...marketPurchases.map((row):MonthlyExpense=>({id:'card_purchase:'+row.id,parentId:row.id,description:row.description,dueDate:row.purchase_date,category:category(row.category_id),categoryId:row.category_id,source:'Cartão · compra realizada',plannedCents:cents(row.total_amount),paidCents:cents(row.total_amount)})),...forecasts.filter(row=>!excluded(ruleCategories.get(row.item_key.split(':')[1]??''))).map((row):MonthlyExpense=>({id:row.item_key,description:row.description,dueDate:row.due_date,category:category(ruleCategories.get(row.item_key.split(':')[1]??'')),categoryId:ruleCategories.get(row.item_key.split(':')[1]??'')??null,source:'Recorrência prevista',plannedCents:cents(row.amount),paidCents:0}))];
}

