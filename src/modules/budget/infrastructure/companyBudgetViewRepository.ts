import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import {cents,type Data,type Flow,type Movement,type Plan} from '../application/companyBudgetViewModel';
type Page<T>={data:T[]|null;error:{message:string}|null};
async function pages<T>(q:(a:number,b:number)=>PromiseLike<Page<T>>){const out:T[]=[];for(let a=0;;a+=500){const {data,error}=await q(a,a+499);if(error)throw Error(error.message);out.push(...(data??[]));if(!data||data.length<500)return out;}}
async function byIds<T>(ids:string[],q:(ids:string[],a:number,b:number)=>PromiseLike<Page<T>>){const u=[...new Set(ids)];const out:T[]=[];for(let i=0;i<u.length;i+=100)out.push(...await pages<T>((a,b)=>q(u.slice(i,i+100),a,b)));return out;}
type Item={item_id:string;parent_id:string;source_kind:string;competence_month:string;due_date:string;entry_type:Flow;description:string;category_id:string|null;cost_center_id:string|null;planned_amount:number|string;realized_amount:number|string;pending_amount:number|string};
type Entry={id:string;include_in_budget:boolean;payment_method:string|null};
type Rule={id:string;category_id:string|null;cost_center_id:string|null;payment_method:string|null};
type Forecast={item_key:string;description:string;due_date:string;entry_type:Flow;amount:number|string};
type Payment={installment_id:string;account_id:string|null;card_transaction_id:string|null};
type CardItem={id:string;card_id:string};type CardPurchase=CardItem&{purchase_date:string};type Named={id:string;name:string};
export async function loadBudgetView(tenantId:string,companyId:string,period:string,center=''):Promise<Data>{
 const c=getSupabaseClient(),year=period.slice(0,4),annual=period.endsWith('-all'),from=annual?year+'-01-01':period+'-01',to=annual?year+'-12-01':from,last=new Date(Date.UTC(Number(to.slice(0,4)),Number(to.slice(5,7)),1)).toISOString().slice(0,10);
 const [plans,items,categories,centers,forecasts,rules]=await Promise.all([
 pages<Plan>((a,b)=>c.from('budget_plans').select('flow_type,category_id,cost_center_id,competence_month,planned_amount').eq('tenant_id',tenantId).eq('company_id',companyId).eq('source_kind','manual').gte('competence_month',from).lte('competence_month',to).order('id').range(a,b).returns<Plan[]>()),
 pages<Item>((a,b)=>c.from('budget_monthly_items_v2').select('item_id,parent_id,source_kind,competence_month,due_date,entry_type,description,category_id,cost_center_id,planned_amount,realized_amount,pending_amount').eq('tenant_id',tenantId).eq('company_id',companyId).gte('competence_month',from).lte('competence_month',to).order('item_id').range(a,b).returns<Item[]>()),
 pages<Data['categories'][number]>((a,b)=>c.from('financial_categories').select('id,name,kind,status').eq('tenant_id',tenantId).eq('company_id',companyId).order('id').range(a,b).returns<Data['categories']>()),
 pages<Data['centers'][number]>((a,b)=>c.from('cost_centers').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId).eq('status','active').order('id').range(a,b).returns<Data['centers']>()),
 pages<Forecast>((a,b)=>c.from('finance_planning_items').select('item_key,description,due_date,entry_type,amount').eq('tenant_id',tenantId).eq('company_id',companyId).eq('source_kind','financial_recurrence_forecast').gte('due_date',from).lt('due_date',last).order('item_key').range(a,b).returns<Forecast[]>()),
 pages<Rule>((a,b)=>c.from('financial_recurrence_rules').select('id,category_id,cost_center_id,payment_method').eq('tenant_id',tenantId).eq('company_id',companyId).order('id').range(a,b).returns<Rule[]>())
 ]);
 const financial=items.filter(i=>i.source_kind==='financial_installment');
 const [entries,payments,cardItems]=await Promise.all([
 byIds<Entry>(financial.map(i=>i.parent_id),(ids,a,b)=>c.from('financial_entries').select('id,include_in_budget,payment_method').eq('tenant_id',tenantId).eq('company_id',companyId).in('id',ids).order('id').range(a,b).returns<Entry[]>()),
 byIds<Payment>(financial.map(i=>i.item_id),(ids,a,b)=>c.from('financial_settlements').select('installment_id,account_id,card_transaction_id').eq('tenant_id',tenantId).eq('company_id',companyId).in('installment_id',ids).order('id').range(a,b).returns<Payment[]>()),
 byIds<CardItem>(items.filter(i=>i.source_kind==='card_installment').map(i=>i.item_id),(ids,a,b)=>c.from('card_installments').select('id,card_id').eq('tenant_id',tenantId).in('id',ids).order('id').range(a,b).returns<CardItem[]>())
 ]);
 const tx=await byIds<CardPurchase>([...payments.flatMap(p=>p.card_transaction_id?[p.card_transaction_id]:[]),...items.filter(i=>i.source_kind==='card_installment').map(i=>i.parent_id)],(ids,a,b)=>c.from('card_transactions').select('id,card_id,purchase_date').eq('tenant_id',tenantId).in('id',ids).order('id').range(a,b).returns<CardPurchase[]>());
 const purchaseDates=new Map(tx.map(t=>[t.id,t.purchase_date]));
 const [cards,accounts]=await Promise.all([
 byIds<Named>([...cardItems,...tx].map(i=>i.card_id),(ids,a,b)=>c.from('credit_cards').select('id,name').eq('tenant_id',tenantId).in('id',ids).order('id').range(a,b).returns<Named[]>()),
 byIds<Named>(payments.flatMap(p=>p.account_id?[p.account_id]:[]),(ids,a,b)=>c.from('financial_accounts').select('id,name').eq('tenant_id',tenantId).in('id',ids).order('id').range(a,b).returns<Named[]>())
 ]);
 const em=new Map(entries.map(e=>[e.id,e])),rm=new Map(rules.map(e=>[e.id,e])),cm=new Map(cards.map(e=>[e.id,e.name])),am=new Map(accounts.map(e=>[e.id,e.name])),im=new Map([...cardItems,...tx].map(e=>[e.id,e.card_id]));const inScope=(id:string|null)=>!center||center===id;
 const movements:Movement[]=items.filter(i=>inScope(i.cost_center_id)&&(i.source_kind==='card_installment'||em.get(i.parent_id)?.include_in_budget)).map(i=>{
 const via=payments.filter(p=>p.installment_id===i.item_id).map(p=>p.card_transaction_id?'Cartão · '+(cm.get(im.get(p.card_transaction_id)??'')??'Crédito'):am.get(p.account_id??'')??'Conta bancária');
 return {id:i.source_kind+':'+i.item_id,flow:i.entry_type,categoryId:i.category_id,centerId:i.cost_center_id,description:i.description,date:i.source_kind==='card_installment'?(purchaseDates.get(i.parent_id)??i.due_date):i.due_date,...(i.source_kind==='card_installment'?{dueDate:i.due_date}:{}),month:i.competence_month,planned:cents(i.planned_amount),realized:cents(i.realized_amount),pending:cents(i.pending_amount),source:i.source_kind,method:i.source_kind==='card_installment'?'Cartão · '+(cm.get(im.get(i.item_id)??'')??'Crédito'):[...new Set(via)].join(' / ')||em.get(i.parent_id)?.payment_method||'Conta a pagar/receber'};
 });
 for(const f of forecasts){const id=f.item_key.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0]??'';const r=rm.get(id);if(!r||!inScope(r.cost_center_id))continue;if(movements.some(i=>i.source==='financial_installment'&&i.date===f.due_date&&i.flow===f.entry_type&&i.categoryId===r.category_id&&i.centerId===r.cost_center_id&&i.description.trim().toLowerCase()===f.description.trim().toLowerCase()))continue;movements.push({id:f.item_key,flow:f.entry_type,categoryId:r.category_id,centerId:r.cost_center_id,description:f.description,date:f.due_date,month:f.due_date.slice(0,7)+'-01',planned:cents(f.amount),realized:0,pending:cents(f.amount),source:'forecast',method:r.payment_method||'Recorrência prevista'});}
 return {plans:plans.filter(p=>inScope(p.cost_center_id)),movements,categories,centers};
}
export async function saveBudgetMonth(input:{tenantId:string;companyId:string;month:string;flow:Flow;categoryId:string;centerId:string;amount:number}){const r=await getSupabaseClient().rpc('save_company_month_budget',{p_tenant_id:input.tenantId,p_company_id:input.companyId,p_month:input.month+'-01',p_flow:input.flow,p_category_id:input.categoryId,p_cost_center_id:input.centerId||null,p_amount:input.amount});if(r.error)throw Error(r.error.message);}
