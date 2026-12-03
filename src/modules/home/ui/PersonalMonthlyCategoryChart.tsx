import { useEffect,useMemo,useState } from 'react';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import { Dialog } from '../../../shared/ui/Dialog';
import { Feedback, LoadingState } from '../../../shared/ui/Feedback';
import { cents,groupExpenses,localMonth,nextMonth,plannedPaid,proportionalPaid,type ExpenseFilter,type MonthlyExpense } from './personalMonthlyCategory';
import './personal-monthly-category.css';

type MonthlyRow={item_id:string;source_kind:string;description:string;due_date:string;category_id:string|null;planned_amount:number|string;realized_amount:number|string;payment_status:string};
type ForecastRow={item_key:string;description:string;due_date:string;amount:number|string};
type CategoryRow={id:string;name:string};
type RuleRow={id:string;category_id:string|null};
type InstallmentRow={id:string;card_id:string;statement_month:string};
type StatementRow={card_id:string;statement_month:string;statement_amount:number|string;paid_amount:number|string};
type QueryPage<T>={data:T[]|null;error:{message:string}|null};
async function pages<T>(query:(start:number,end:number)=>PromiseLike<QueryPage<T>>):Promise<T[]>{
 const rows:T[]=[];for(let offset=0;;offset+=500){const {data,error}=await query(offset,offset+499);if(error)throw new Error(error.message);rows.push(...(data??[]));if(!data||data.length<500)return rows;}
}
const money=(v:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v/100);
const monthLabel=(v:string)=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(v+'-01T12:00:00Z'));
const dateLabel=(v:string)=>v.slice(0,10).split('-').reverse().join('/');
const colors=['#2563eb','#10b981','#f59e0b','#ef4444','#9333ea','#64748b','#0891b2','#84cc16','#e8790c','#db2777','#4f46e5','#0d9488','#a16207','#a855f7','#475569','#f97316'];
const filters:readonly {id:ExpenseFilter;label:string}[]=[{id:'all',label:'Todas'},{id:'paid',label:'Pagas'},{id:'pending',label:'Pendentes'}];

async function loadExpenses(tenantId:string,companyId:string,month:string):Promise<MonthlyExpense[]>{
 const client=getSupabaseClient();const from=month+'-01',to=nextMonth(month);
 const [items,forecasts,categories,rules,installments,statements]=await Promise.all([
  pages<MonthlyRow>((a,b)=>client.from('finance_monthly_items').select('item_id,source_kind,description,due_date,category_id,planned_amount,realized_amount,payment_status').eq('tenant_id',tenantId).eq('company_id',companyId).eq('entry_type','expense').gte('due_date',from).lt('due_date',to).order('item_id').range(a,b).returns<MonthlyRow[]>()),
  pages<ForecastRow>((a,b)=>client.from('finance_planning_items').select('item_key,description,due_date,amount').eq('tenant_id',tenantId).eq('company_id',companyId).eq('source_kind','financial_recurrence_forecast').eq('entry_type','expense').gte('due_date',from).lt('due_date',to).order('item_key').range(a,b).returns<ForecastRow[]>()),
  pages<CategoryRow>((a,b)=>client.from('financial_categories').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId).order('id').range(a,b).returns<CategoryRow[]>()),
  pages<RuleRow>((a,b)=>client.from('financial_recurrence_rules').select('id,category_id').eq('tenant_id',tenantId).eq('company_id',companyId).order('id').range(a,b).returns<RuleRow[]>()),
  pages<InstallmentRow>((a,b)=>client.from('card_installments').select('id,card_id,statement_month').eq('tenant_id',tenantId).eq('company_id',companyId).gte('statement_month',from).lt('statement_month',to).order('id').range(a,b).returns<InstallmentRow[]>()),
  pages<StatementRow>((a,b)=>client.from('credit_card_statement_balances').select('card_id,statement_month,statement_amount,paid_amount').eq('tenant_id',tenantId).eq('company_id',companyId).gte('statement_month',from).lt('statement_month',to).order('card_id').order('statement_month').range(a,b).returns<StatementRow[]>())
 ]);
 const names=new Map(categories.map(c=>[c.id,c.name.trim()]));const category=(id:string|null|undefined)=>id?names.get(id)||'Sem categoria':'Sem categoria';
 const ruleCategories=new Map(rules.map(r=>[r.id,r.category_id]));const byItem=new Map(installments.map(i=>[i.id,i]));const byStatement=new Map(statements.map(s=>[s.card_id+':'+s.statement_month,s]));
 return [...items.map((row):MonthlyExpense=>{
  const planned=cents(row.planned_amount);const card=row.source_kind==='card_installment';let paid=plannedPaid(planned,row.payment_status,cents(row.realized_amount));
  if(card){const item=byItem.get(row.item_id);const statement=item?byStatement.get(item.card_id+':'+item.statement_month):undefined;paid=row.payment_status==='paid'?planned:statement?proportionalPaid(planned,cents(statement.statement_amount),cents(statement.paid_amount)):0;}
  return {id:row.source_kind+':'+row.item_id,description:row.description,dueDate:row.due_date,category:category(row.category_id),source:card?'Cartão':'Conta',plannedCents:planned,paidCents:paid};
 }),...forecasts.map((row):MonthlyExpense=>({id:row.item_key,description:row.description,dueDate:row.due_date,category:category(ruleCategories.get(row.item_key.split(':')[1]??'')),source:'Recorrência prevista',plannedCents:cents(row.amount),paidCents:0}))];
}

export function PersonalMonthlyCategoryChart({companies,refreshToken}:{companies:readonly CompanySummary[];refreshToken:number}){
 const company=companies.find(c=>c.legalName.trim().toLocaleLowerCase('pt-BR')==='gestão pessoal - novo');
 const tenantId=company?.tenantId,companyId=company?.id;
 const [month,setMonth]=useState(localMonth);const [filter,setFilter]=useState<ExpenseFilter>('all');const [detail,setDetail]=useState<string|null>(null);
 const [state,setState]=useState<{month:string;scope:string;rows:MonthlyExpense[];loading:boolean;error:string|null}>({month:'',scope:'',rows:[],loading:true,error:null});
 const scope=(tenantId??'')+':'+(companyId??'');
 useEffect(()=>{let active=true;if(!tenantId||!companyId){setState({month,scope,rows:[],loading:false,error:'Empresa pessoal não disponível.'});return;}
 setState(prev=>({month,scope,rows:prev.month===month&&prev.scope===scope?prev.rows:[],loading:true,error:null}));
 void loadExpenses(tenantId,companyId,month).then(rows=>{if(active)setState({month,scope,rows,loading:false,error:null});}).catch(error=>{if(active)setState({month,scope,rows:[],loading:false,error:error instanceof Error?error.message:'Não foi possível carregar as despesas.'});});return()=>{active=false;};},[tenantId,companyId,month,scope,refreshToken]);
 const current=state.month===month&&state.scope===scope;const groups=useMemo(()=>groupExpenses(current?state.rows:[],filter),[current,state.rows,filter]);const total=groups.reduce((v,g)=>v+g.cents,0);const selected=groups.find(g=>g.name===detail);const label=monthLabel(month);
 return <section className="personal-home-category monthly-category-approved" aria-label="Despesas mensais por categoria">
  <h2>Despesas por categoria <small>{label}</small></h2>
  <div className="monthly-category-controls"><label>Mês / ano<input aria-label="Mês e ano das despesas" type="month" value={month} min="2000-01" max="2100-12" onChange={e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)){setMonth(e.target.value);setDetail(null);}}}/></label><div className="monthly-category-filters" role="group" aria-label="Situação das despesas">{filters.map(f=><button key={f.id} type="button" aria-pressed={filter===f.id} onClick={()=>{setFilter(f.id);setDetail(null);}}>{f.label}</button>)}</div></div>
  {!current||state.loading?<LoadingState label="Consultando despesas do mês…"/>:state.error?<Feedback tone="danger" title="Não foi possível carregar o gráfico" message={state.error} persistent/>:total>0?<><div className="monthly-category-body"><div className="monthly-category-donut"><svg viewBox="0 0 100 100" role="img" aria-label={'Distribuição das despesas de '+label}><circle cx="50" cy="50" r="38" fill="none" stroke="#e5e7eb" strokeWidth="19"/>{groups.map((g,i)=>{const offset=groups.slice(0,i).reduce((n,x)=>n+x.cents,0)/total;return <circle key={g.name} cx="50" cy="50" r="38" fill="none" stroke={colors[i%colors.length]} strokeWidth="19" strokeDasharray={g.cents/total*238.761+' 238.761'} strokeDashoffset={-offset*238.761} transform="rotate(-90 50 50)" onClick={()=>setDetail(g.name)}/>;})}{groups.map((g,i)=>{const share=g.cents/total;if(share<.045)return null;const offset=groups.slice(0,i).reduce((n,x)=>n+x.cents,0)/total;const a=(offset+share/2)*Math.PI*2-Math.PI/2;return <text key={g.name} x={50+38*Math.cos(a)} y={50+38*Math.sin(a)} textAnchor="middle" dominantBaseline="central" fontSize="4" fontWeight="700" fill="white" pointerEvents="none">{Math.round(share*100)}%</text>;})}</svg><div><strong>{money(total)}</strong><small>{filter==='paid'?'Total pago':filter==='pending'?'Total pendente':'Total previsto'}</small></div></div><div className="monthly-category-list"><div className="monthly-category-list-head"><span>Categoria</span><span>Valor</span><span>%</span></div>{groups.map((g,i)=><button type="button" key={g.name} onClick={()=>setDetail(g.name)}><span><i style={{background:colors[i%colors.length]}}/>{g.name}</span><strong>{money(g.cents)}</strong><small>{(g.cents/total*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</small></button>)}</div></div><p className="monthly-category-note">Toque em uma categoria para conferir os lançamentos do mês.</p></>:<p>Sem despesas {filter==='paid'?'pagas':filter==='pending'?'pendentes':'registradas'} neste mês.</p>}
  <Dialog open={!!selected&&!state.loading} title={selected?.name??'Categoria'} description={label+' · '+filters.find(f=>f.id===filter)?.label} onClose={()=>setDetail(null)}>{selected&&<div className="monthly-category-details"><strong>Total: {money(selected.cents)}</strong>{[...selected.rows].sort((a,b)=>a.expense.dueDate.localeCompare(b.expense.dueDate)||a.expense.description.localeCompare(b.expense.description)).map(({expense,cents:value})=><div key={expense.id}><span><b>{expense.description}</b><small>{dateLabel(expense.dueDate)} · {expense.source} · {expense.paidCents>=expense.plannedCents?'Pago':expense.paidCents>0?'Parcial':'Pendente'}</small></span><strong>{money(value)}</strong></div>)}{filter!=='all'&&<p>Faturas pagas parcialmente são rateadas proporcionalmente entre as compras.</p>}</div>}</Dialog>
 </section>;
}
