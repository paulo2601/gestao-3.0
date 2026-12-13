import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import type {MonthlyExpense} from './personalMonthlyCategory';
type Named={id:string;name:string};
type CardItem={id:string;card_id:string;transaction_id:string};
type Payment={installment_id:string;account_id:string|null;card_transaction_id:string|null;settled_on:string};
type Entry={id:string;payment_method:string|null;planned_account_id:string|null;cost_center_id:string|null};
type Rule={id:string;payment_method:string|null;cost_center_id:string|null};
type Transaction={id:string;card_id:string;purchase_date:string;cost_center_id:string|null};
type QueryPage<T>={data:T[]|null;error:{message:string}|null};
async function byIds<T>(ids:readonly string[],query:(ids:string[],from:number,to:number)=>PromiseLike<QueryPage<T>>){const out:T[]=[];const unique=[...new Set(ids.filter(Boolean))];for(let i=0;i<unique.length;i+=100){const batch=unique.slice(i,i+100);for(let offset=0;;offset+=500){const {data,error}=await query(batch,offset,offset+499);if(error)throw new Error(error.message);out.push(...(data??[]));if(!data||data.length<500)break;}}return out;}
function methodLabel(method:string|null|undefined){if(!method)return '';const labels:Record<string,string>={pix:'Pix',cash:'Dinheiro',credit_card:'Cartão de crédito',debit_card:'Cartão de débito',bank_transfer:'Transferência bancária',bank_slip:'Boleto',boleto:'Boleto',other:'Outro'};return labels[method]??method.replace(/_/g,' ');}
export interface BudgetPaymentDetails{labels:Record<string,string>;dates:Record<string,string>;dateKinds:Record<string,string>;responsibleIds:Record<string,string|null>;responsibles:Named[]}
export async function loadBudgetPaymentDetails(tenantId:string,companyId:string,rows:readonly MonthlyExpense[]):Promise<BudgetPaymentDetails>{
 const c=getSupabaseClient(), scope={tenantId,companyId};
 const financial=rows.filter(r=>r.source==='Conta'),card=rows.filter(r=>r.source==='Cartão'),recurring=rows.filter(r=>r.source==='Recorrência prevista');
 const [cardItems,payments,entries,rules]=await Promise.all([
  byIds<CardItem>(card.map(r=>r.id.split(':')[1]??''),(ids,a,b)=>c.from('card_installments').select('id,card_id,transaction_id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('id',ids).order('id').range(a,b).returns<CardItem[]>()),
  byIds<Payment>(financial.map(r=>r.id.split(':')[1]??''),(ids,a,b)=>c.from('financial_settlements').select('installment_id,account_id,card_transaction_id,settled_on').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('installment_id',ids).order('id').range(a,b).returns<Payment[]>()),
  byIds<Entry>(financial.map(r=>r.parentId??''),(ids,a,b)=>c.from('financial_entries').select('id,payment_method,planned_account_id,cost_center_id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('id',ids).order('id').range(a,b).returns<Entry[]>()),
  byIds<Rule>(recurring.map(r=>r.id.split(':')[1]??''),(ids,a,b)=>c.from('financial_recurrence_rules').select('id,payment_method,cost_center_id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('id',ids).order('id').range(a,b).returns<Rule[]>())
 ]);
 const transactions=await byIds<Transaction>([...payments.map(p=>p.card_transaction_id??''),...cardItems.map(i=>i.transaction_id),...rows.filter(r=>r.source==='Cartão · compra realizada').map(r=>r.parentId??r.id.split(':')[1]??'')],(ids,a,b)=>c.from('card_transactions').select('id,card_id,purchase_date,cost_center_id').eq('tenant_id',tenantId).eq('company_id',companyId).in('id',ids).order('id').range(a,b).returns<Transaction[]>());
 const [cards,accounts,responsibleResult]=await Promise.all([
  byIds<Named>([...cardItems.map(i=>i.card_id),...transactions.map(t=>t.card_id)],(ids,a,b)=>c.from('credit_cards').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId).in('id',ids).order('id').range(a,b).returns<Named[]>()),
  byIds<Named>([...payments.map(p=>p.account_id??''),...entries.map(e=>e.planned_account_id??'')],(ids,a,b)=>c.from('financial_accounts').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId).in('id',ids).order('id').range(a,b).returns<Named[]>()),
  c.from('cost_centers').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId).order('name').returns<Named[]>()
 ]);
 if(responsibleResult.error)throw new Error(responsibleResult.error.message);
 const cardNames=new Map(cards.map(r=>[r.id,r.name])),accountNames=new Map(accounts.map(r=>[r.id,r.name])),byTransaction=new Map(transactions.map(r=>[r.id,r.card_id])),byCardItem=new Map(cardItems.map(r=>[r.id,r.card_id])),byEntry=new Map(entries.map(r=>[r.id,r])),byRule=new Map(rules.map(r=>[r.id,r]));
 const result:Record<string,string>={},dates:Record<string,string>={},dateKinds:Record<string,string>={},responsibleIds:Record<string,string|null>={};
 const transactionById=new Map(transactions.map(t=>[t.id,t]));const itemById=new Map(cardItems.map(i=>[i.id,i]));
 for(const row of rows){const id=row.id.split(':')[1]??'';if(row.source==='Cartão'||row.source==='Cartão · compra realizada'){const transaction=transactionById.get(row.source==='Cartão'?itemById.get(id)?.transaction_id??row.parentId??'':row.parentId??id);const name=cardNames.get(transaction?.card_id??byCardItem.get(id)??'');result[row.id]=name?'Cartão de crédito · '+name:'Cartão de crédito';responsibleIds[row.id]=transaction?.cost_center_id??null;dates[row.id]=transaction?.purchase_date??(row.source==='Cartão · compra realizada'?row.dueDate:'');dateKinds[row.id]='Compra';continue;}
 if(row.source==='Recorrência prevista'){const rule=byRule.get(id);result[row.id]=['Recorrência prevista',methodLabel(rule?.payment_method)].filter(Boolean).join(' · ');responsibleIds[row.id]=rule?.cost_center_id??null;dates[row.id]=row.dueDate;dateKinds[row.id]='Previsto';continue;}
 const paidVia=payments.filter(p=>p.installment_id===id).map(p=>p.card_transaction_id?'Cartão de crédito'+(cardNames.get(byTransaction.get(p.card_transaction_id)??'')?' · '+cardNames.get(byTransaction.get(p.card_transaction_id)??''):''):accountNames.get(p.account_id??'')??'Conta bancária');
 const e=byEntry.get(row.parentId??'');responsibleIds[row.id]=e?.cost_center_id??null;const actualDates=payments.filter(p=>p.installment_id===id).map(p=>p.settled_on).filter(Boolean).sort();const date=actualDates[0];dates[row.id]=date??row.dueDate;dateKinds[row.id]=date?'Pagamento':'Previsto';const method=methodLabel(e?.payment_method);const plannedAccount=accountNames.get(e?.planned_account_id??'');
 result[row.id]=paidVia.length?[...new Set(paidVia)].join(' / '):[method||'Conta a pagar',plannedAccount?'Conta prevista: '+plannedAccount:''].filter(Boolean).join(' · ');
 }
 return {labels:result,dates,dateKinds,responsibleIds,responsibles:responsibleResult.data??[]};
}
