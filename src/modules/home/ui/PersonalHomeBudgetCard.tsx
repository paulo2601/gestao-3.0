import {useEffect,useState} from 'react';
import type {CompanySummary} from '../../platform/domain/AccessContext';
import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import {Button} from '../../../shared/ui/Button';
import {Card} from '../../../shared/ui/Card';
import {Dialog} from '../../../shared/ui/Dialog';
import {Feedback,LoadingState} from '../../../shared/ui/Feedback';
import {loadPersonalMonthlyMovements} from './loadPersonalMonthlyMovements';
import {groupSavedExpenseBudget,sumSavedPersonalBudget,type SavedBudgetPlan} from './personalHomeBudgetModel';
import {loadBudgetPaymentDetails} from './loadBudgetPaymentDetails';
import type {MonthlyExpense} from './personalMonthlyCategory';
import './personal-home-budget.css';
const money=(v:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v);
const amount=(v:number)=>money(v/100);
const percent=(v:number)=>v.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
type Data={count:number;income:number;expense:number;plans:SavedBudgetPlan[];names:Map<string,string>;rows:MonthlyExpense[]|null};
type State={key:string;data:Data|null;error:string|null;loading:boolean};
type CategoryName={id:string;name:string};
async function readPlans(tenantId:string,companyId:string,month:string){
 const client=getSupabaseClient();const plans:SavedBudgetPlan[]=[];
 for(let offset=0;;offset+=500){const {data,error}=await client.from('budget_plans').select('flow_type,planned_amount,category_id,cost_center_id').eq('tenant_id',tenantId).eq('company_id',companyId).eq('competence_month',month+'-01').eq('source_kind','manual').order('id').range(offset,offset+499).returns<SavedBudgetPlan[]>();if(error)throw new Error(error.message);plans.push(...(data??[]));if(!data||data.length<500)break;}
 return plans;
}
async function readNames(tenantId:string,companyId:string){const client=getSupabaseClient(),names=new Map<string,string>();for(let offset=0;;offset+=500){const {data,error}=await client.from('financial_categories').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId).order('id').range(offset,offset+499).returns<CategoryName[]>();if(error)throw new Error(error.message);for(const row of data??[])names.set(row.id,row.name);if(!data||data.length<500)return names;}}
function categoryIcon(name:string){const n=name.toLocaleUpperCase('pt-BR');if(n.includes('EMPRÉST'))return '💳';if(n.includes('ALIMENT')||n.includes('MERCADO'))return '🍴';if(n.includes('MORADIA'))return '⌂';if(n.includes('VEÍCUL')||n.includes('COMBUST'))return '🚗';if(n.includes('SAÚDE'))return '✚';if(n.includes('LAZER'))return '☆';if(n.includes('TELEFON')||n.includes('TECNOLOG'))return '▣';return '▤';}
function categoryTone(name:string){const n=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();if(n.includes('EMPREST'))return 'purple';if(n.includes('BENS')||n.includes('AQUISIC'))return 'blue';if(n.includes('MORADIA'))return 'teal';if(n.includes('LAZER'))return 'orange';if(n.includes('MERCADO')||n.includes('ALIMENT'))return 'green';if(n.includes('VEICUL')||n.includes('TRANSPORT'))return 'gold';if(n.includes('SAUDE'))return 'pink';return 'slate';}
export function PersonalHomeBudgetCard({companies,month:currentMonth,refreshToken,onOpen}:{companies:readonly CompanySummary[];month:string;refreshToken:number;onOpen:(path:string)=>void}){
 const company=companies.find(c=>c.legalName.trim().toLocaleLowerCase('pt-BR')==='gestão pessoal - novo');const tenantId=company?.tenantId,companyId=company?.id;
 const [selection,setSelection]=useState<string|null>(null);
 const [futureYears,setFutureYears]=useState<number[]>([]);
 const currentYear=Number(currentMonth.slice(0,4));
 const years=[currentYear,...futureYears.filter(y=>y>currentYear)].sort((a,b)=>a-b);
 const month=selection&&years.includes(Number(selection.slice(0,4)))?selection:currentMonth;
 const year=Number(month.slice(0,4)), annual=month.endsWith('-all');
 const periods=annual?Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0')):[month];
 useEffect(()=>{if(!tenantId||!companyId)return;let live=true;void (async()=>{const found=new Set<number>();for(let offset=0;;offset+=500){const {data,error}=await getSupabaseClient().from('budget_plans').select('competence_month').eq('tenant_id',tenantId).eq('company_id',companyId).gte('competence_month',String(currentYear+1)+'-01-01').order('id').range(offset,offset+499);if(error)return;for(const row of data??[])found.add(Number(String(row.competence_month).slice(0,4)));if(!data||data.length<500)break;}if(live)setFutureYears([...found]);})();return()=>{live=false;};},[tenantId,companyId,currentYear,refreshToken]);
 const key=(companyId??'')+':'+month;
 const [state,setState]=useState<State>({key:'',data:null,error:null,loading:true});
 const [expanded,setExpanded]=useState(false),[full,setFull]=useState(false),[detail,setDetail]=useState<string|null>(null);
 const [metadata,setMetadata]=useState<{labels:Record<string,string>;error:string|null;loading:boolean}>({labels:{},error:null,loading:false});
 useEffect(()=>{setExpanded(false);setFull(false);setDetail(null);},[key]);
 useEffect(()=>{let active=true;setState(previous=>({key,data:previous.key===key?previous.data:null,error:null,loading:true}));if(!tenantId||!companyId){setState({key,data:null,error:'Empresa pessoal não disponível.',loading:false});return;}
 void Promise.all([Promise.all(periods.map(p=>readPlans(tenantId,companyId,p))).then(parts=>parts.flatMap(part=>{const flows=new Set(part.filter(p=>p.category_id!==null).map(p=>p.flow_type));return part.filter(p=>p.category_id!==null||!flows.has(p.flow_type));})),readNames(tenantId,companyId)]).then(async ([plans,names])=>{
  if(!active)return;
  const totals=sumSavedPersonalBudget(plans);
  setState(previous=>({key,data:{...totals,plans,names,rows:previous.key===key?previous.data?.rows??null:null},error:null,loading:totals.count>0}));
  if(!totals.count)return;
  try{const rows=(await Promise.all(periods.map(p=>loadPersonalMonthlyMovements(tenantId,companyId,p,'expense',true)))).flat();if(active)setState({key,data:{...totals,plans,names,rows},error:null,loading:false});}catch(e){if(active)setState({key,data:{...totals,plans,names,rows:null},error:e instanceof Error?e.message:'Não foi possível consultar os lançamentos.',loading:false});}
 }).catch(e=>{if(active)setState(previous=>({key,data:previous.key===key?previous.data:null,error:e instanceof Error?e.message:'Não foi possível consultar o orçamento.',loading:false}));});
 return()=>{active=false;};
 },[tenantId,companyId,month,key,refreshToken]);
 const data=state.key===key?state.data:null;const error=state.key===key?state.error:null;
 const groups=data?groupSavedExpenseBudget(data.plans,data.names,data.rows??[]):[];
 const selected=groups.find(g=>g.id===detail);
 const selectedRows=selected?.rows;
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'}).format(new Date());
 const statusOf=(row:MonthlyExpense)=>row.source==='Cartão · compra realizada'?'consumed':row.paidCents>=row.plannedCents?'paid':row.dueDate.slice(0,10)<today?'late':'pending';
 const overdue=selectedRows?.reduce((sum,row)=>sum+(statusOf(row)==='late'?Math.max(0,row.plannedCents-row.paidCents):0),0)??0;
 const [statusFilter,setStatusFilter]=useState('all');
 useEffect(()=>setStatusFilter('all'),[detail,key]);
 useEffect(()=>{let active=true;setMetadata({labels:{},error:null,loading:!!detail});if(!detail||!tenantId||!companyId||!selectedRows?.length){setMetadata({labels:{},error:null,loading:false});return;}void loadBudgetPaymentDetails(tenantId,companyId,selectedRows).then(labels=>{if(active)setMetadata({labels,error:null,loading:false});}).catch(e=>{if(active)setMetadata({labels:{},error:e instanceof Error?e.message:'Não foi possível identificar a forma de pagamento.',loading:false});});return()=>{active=false;};},[tenantId,companyId,detail,data]); 
 const open=()=>onOpen('/orcamento?companyId='+encodeURIComponent(companyId??'')+'&competence='+encodeURIComponent(annual?year+'-01':month)+(annual?'&mode=year':data?.count?'&mode=edit':''));
 const label=annual?year+' — Ano inteiro':new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
 const committed=data?.rows?.reduce((n,r)=>n+r.plannedCents,0)??0;
 return <Card title="Orçamento financeiro">
 <div className="personal-home-budget"><div className="personal-home-budget__years">{years.map(y=><button type="button" key={y} aria-pressed={year===y} onClick={()=>setSelection(y===currentYear?currentMonth:y+'-01')}>{y}</button>)}</div><div className="personal-home-budget__months">{['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez','Todos'].map((label,i)=>{const value=year+'-'+(i===12?'all':String(i+1).padStart(2,'0'));return <button type="button" key={label} aria-pressed={month===value} onClick={()=>setSelection(value)}>{label}</button>;})}</div><span className="personal-home-budget__month">{label}</span>
 {error&&<Feedback tone="danger" title="Não foi possível atualizar o orçamento" message={error}/>}
 {!data&&!error?<LoadingState label="Consultando orçamento…"/>:data?.count===0?<p className="ui-muted">Nenhum orçamento criado nesta competência.</p>:data&&<>
 {annual&&<div className="personal-home-budget__totals"><div><small>Receitas previstas</small><strong>{money(data.income)}</strong></div><div><small>Saldo projetado</small><strong>{money(data.income-data.expense)}</strong></div></div>}<button type="button" className="personal-home-budget__toggle" aria-expanded={expanded} onClick={()=>{setExpanded(v=>!v);setFull(false);}}><span className="budget-hero-heading"><small>Orçamento de despesas</small><strong>{money(data.expense)}</strong></span><span className="budget-hero-values"><span><small>Comprometido</small><strong>{data.rows?amount(committed):'—'}</strong></span><span><small>Disponível</small><strong className={data.rows&&data.expense-committed/100<0?'budget-negative':''}>{data.rows?money(data.expense-committed/100):'—'}</strong></span></span>{data.rows&&data.expense>0&&<><progress max={100} value={Math.min(100,committed/data.expense)} /></>}<span className="budget-hero-footer"><small>{data.rows&&data.expense>0?percent(committed/data.expense)+' comprometido':''}</small><small className="budget-hero-link">{expanded?'Recolher categorias ⌃':'Ver categorias ⌄'}</small></span></button>
 {expanded&&<div className="personal-home-budget__categories">{state.loading&&!data.rows?<LoadingState label="Carregando categorias…"/>:null}{(full?groups:groups.slice(0,6)).map(g=>{const budget=g.budgetCents;const balance=budget===null?null:budget-g.plannedCents;const used=budget&&budget>0?g.plannedCents/budget*100:0;return <button type="button" key={g.id} className={'personal-home-budget__category tone-'+categoryTone(g.name)+(used>=100?' budget-limit-danger':used>=80?' budget-limit-warning':'')} onClick={()=>setDetail(g.id)}><span className="personal-home-budget__icon" aria-hidden="true">{categoryIcon(g.name)}</span><span className="personal-home-budget__category-content"><span className="personal-home-budget__category-title"><strong>{g.name}</strong><strong>{budget===null?'Sem orçamento':amount(budget)}</strong></span><small>Comprometido {data.rows?amount(g.plannedCents):'—'}</small><small className={balance!==null&&balance<0?'is-danger':''}>Disponível {data.rows&&balance!==null?amount(balance):'—'}{data.rows&&budget!==null&&budget>0?' · '+percent(used)+' comprometido':''}</small>{data.rows&&budget!==null&&budget>0&&<progress max={100} value={Math.min(100,Math.max(0,used))} aria-label={percent(used)+' comprometido'}/>}</span><span className="budget-category-arrow" aria-hidden="true">›</span></button>;})}{groups.length>6&&<Button variant="secondary" onClick={()=>setFull(v=>!v)}>{full?'Mostrar resumo ↑':'Ver todas as categorias →'}</Button>}</div>}
 </>}
 <button type="button" className="budget-edit-button" onClick={open}>{annual?"Editar orçamento anual":data?.count?"Editar orçamento do mês":"＋ Definir orçamento"}</button></div>
 <Dialog open={!!selected} title={selected?.name??'Categoria'} description={label+' · Todos os lançamentos da categoria'} onClose={()=>setDetail(null)}>{selected&&<div className="personal-home-budget__detail"><div className="personal-home-budget__totals"><div><small>Orçamento</small><strong>{selected.budgetCents===null?'—':amount(selected.budgetCents)}</strong></div><div><small>Comprometido</small><strong>{data?.rows?amount(selected.plannedCents):'—'}</strong></div><div><small>Consumido / pago</small><strong>{data?.rows?amount(selected.paidCents):'—'}</strong></div><div><small>A vencer</small><strong>{data?.rows?amount(Math.max(0,selected.plannedCents-selected.paidCents-overdue)):'—'}</strong></div><div className="budget-overdue"><small>Atrasado</small><strong>{data?.rows?amount(overdue):'—'}</strong></div></div><div className="budget-status-filters">{([['all','Todos'],['paid','Pagos'],['pending','Pendentes'],['late','Atrasados'],['consumed','Compras']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={statusFilter===id} onClick={()=>setStatusFilter(id)}>{label}</button>)}</div>
 {metadata.loading&&<small>Identificando contas e cartões…</small>}{metadata.error&&<Feedback tone="danger" title="Forma de pagamento indisponível" message={metadata.error}/>}
 {!data?.rows?<p className="ui-muted">Lançamentos ainda não disponíveis.</p>:selected.rows.length===0?<p className="ui-muted">Nenhum lançamento neste período.</p>:selected.rows.filter(row=>statusFilter==='all'||statusOf(row)===statusFilter).map(row=><div className={'personal-home-budget__movement budget-status-'+statusOf(row)} key={row.id}><div><strong>{row.description}{(row.installmentCount??0)>1?' · '+row.installmentNumber+'/'+row.installmentCount:''}</strong><small>{row.dueDate.split('-').reverse().join('/')} · {metadata.labels[row.id]??row.source}</small><span className="budget-status-label">{statusOf(row)==='consumed'?'Compra realizada · fatura separada':statusOf(row)==='paid'?'✓ Pago':statusOf(row)==='late'?'! Atrasado':'◷ Pendente'}{row.paidCents>0&&row.paidCents<row.plannedCents?' · Pago '+amount(row.paidCents):''}</span></div><strong>{amount(row.plannedCents)}</strong></div>)}
 {data?.rows&&<div className="personal-home-budget__result"><span>{selected.rows.length} lançamento(s) · Total</span><strong>{amount(selected.plannedCents)}</strong></div>}</div>}</Dialog>
 </Card>;
}
