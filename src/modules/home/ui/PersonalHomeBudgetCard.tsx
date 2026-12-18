import { isExcludedPersonalBudgetCategory } from '../../budget/domain/personalBudgetExclusions';
import {useEffect,useState} from 'react';
import {CalendarDays,ChartPie,Pencil} from 'lucide-react';
import type {HomeEntry} from './useHomeOverview';
import './personal-dashboard-activity.css';
import type {CompanySummary} from '../../platform/domain/AccessContext';
import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import {Button} from '../../../shared/ui/Button';
import {Card} from '../../../shared/ui/Card';
import {Dialog} from '../../../shared/ui/Dialog';
import {Feedback,LoadingState} from '../../../shared/ui/Feedback';
import {loadPersonalMonthlyMovements} from './loadPersonalMonthlyMovements';
import {groupSavedExpenseBudget,sumSavedPersonalBudget,type SavedBudgetPlan} from './personalHomeBudgetModel';
import {loadBudgetPaymentDetails,type BudgetPaymentDetails} from './loadBudgetPaymentDetails';
import type {MonthlyExpense} from './personalMonthlyCategory';
import './personal-home-budget.css';
const money=(v:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v);
const amount=(v:number)=>money(v/100);
const percent=(v:number)=>v.toLocaleString('pt-BR',{maximumFractionDigits:2})+'%';
type Data={count:number;income:number;expense:number;plans:SavedBudgetPlan[];names:Map<string,string>;activeExpenseIds:string[];rows:MonthlyExpense[]|null};
type State={key:string;data:Data|null;error:string|null;loading:boolean};
type CategoryName={id:string;name:string;kind:string;status:string};
async function readPlans(tenantId:string,companyId:string,month:string){
 const client=getSupabaseClient();const plans:SavedBudgetPlan[]=[];
 for(let offset=0;;offset+=500){const {data,error}=await client.from('budget_plans').select('flow_type,planned_amount,category_id,cost_center_id').eq('tenant_id',tenantId).eq('company_id',companyId).eq('competence_month',month+'-01').eq('source_kind','manual').order('id').range(offset,offset+499).returns<SavedBudgetPlan[]>();if(error)throw new Error(error.message);plans.push(...(data??[]));if(!data||data.length<500)break;}
 return plans;
}
async function readNames(tenantId:string,companyId:string){const client=getSupabaseClient(),names=new Map<string,string>(),activeExpenseIds:string[]=[];for(let offset=0;;offset+=500){const {data,error}=await client.from('financial_categories').select('id,name,kind,status').eq('tenant_id',tenantId).eq('company_id',companyId).order('id').range(offset,offset+499).returns<CategoryName[]>();if(error)throw new Error(error.message);for(const row of data??[]){names.set(row.id,row.name);if(row.status==='active'&&(row.kind==='expense'||row.kind==='both')&&!isExcludedPersonalBudgetCategory('expense',row.name,companyId))activeExpenseIds.push(row.id);}if(!data||data.length<500)return {names,activeExpenseIds};}}
function categoryIcon(name:string){const n=name.toLocaleUpperCase('pt-BR');if(n.includes('EMPRÉST'))return '💳';if(n.includes('ALIMENT')||n.includes('MERCADO'))return '🍴';if(n.includes('MORADIA'))return '⌂';if(n.includes('VEÍCUL')||n.includes('COMBUST'))return '🚗';if(n.includes('SAÚDE'))return '✚';if(n.includes('LAZER'))return '☆';if(n.includes('TELEFON')||n.includes('TECNOLOG'))return '▣';return '▤';}
function categoryTone(name:string){const n=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();if(n.includes('EMPREST'))return 'purple';if(n.includes('BENS')||n.includes('AQUISIC'))return 'blue';if(n.includes('MORADIA'))return 'teal';if(n.includes('LAZER'))return 'orange';if(n.includes('MERCADO')||n.includes('ALIMENT'))return 'green';if(n.includes('VEICUL')||n.includes('TRANSPORT'))return 'gold';if(n.includes('SAUDE'))return 'pink';return 'slate';}
export function PersonalHomeBudgetCard({companies,month:currentMonth,refreshToken,onOpen,entries=[],hidden=false,desktop=true}:{companies:readonly CompanySummary[];month:string;refreshToken:number;onOpen:(path:string)=>void;entries?:readonly HomeEntry[];hidden?:boolean;desktop?:boolean}){
 const company=companies.find(c=>c.legalName.trim().toLocaleLowerCase('pt-BR')==='gestão pessoal - novo');const tenantId=company?.tenantId,companyId=company?.id;
 const [selection,setSelection]=useState<string|null>(null);
 const [futureYears,setFutureYears]=useState<number[]>([]);
 const currentYear=Number(currentMonth.slice(0,4));
 const lastYear=Math.max(currentYear,...futureYears);const years=Array.from({length:lastYear-currentYear+2},(_,i)=>currentYear+i);
 const month=selection&&years.includes(Number(selection.slice(0,4)))?selection:currentMonth;
 const year=Number(month.slice(0,4)), annual=month.endsWith('-all');
 const periods=annual?Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0')):[month];
 useEffect(()=>{if(!tenantId||!companyId)return;let live=true;void (async()=>{const found=new Set<number>();for(let offset=0;;offset+=500){const {data,error}=await getSupabaseClient().from('budget_plans').select('competence_month').eq('tenant_id',tenantId).eq('company_id',companyId).gte('competence_month',String(currentYear+1)+'-01-01').order('id').range(offset,offset+499);if(error)return;for(const row of data??[])found.add(Number(String(row.competence_month).slice(0,4)));if(!data||data.length<500)break;}if(live)setFutureYears([...found]);})();return()=>{live=false;};},[tenantId,companyId,currentYear,refreshToken]);
 const key=(companyId??'')+':'+month;
 const [state,setState]=useState<State>({key:'',data:null,error:null,loading:true});
 const [expanded,setExpanded]=useState(false),[full,setFull]=useState(false),[detail,setDetail]=useState<string|null>(null);
 const [metadata,setMetadata]=useState<{data:BudgetPaymentDetails|null;error:string|null;loading:boolean}>({data:null,error:null,loading:false});
 useEffect(()=>{setExpanded(false);setFull(false);setDetail(null);},[key]);
 useEffect(()=>{let active=true;setState(previous=>({key,data:previous.key===key?previous.data:null,error:null,loading:true}));if(!tenantId||!companyId){setState({key,data:null,error:'Empresa pessoal não disponível.',loading:false});return;}
 void Promise.all([Promise.all(periods.map(p=>readPlans(tenantId,companyId,p))).then(parts=>parts.flatMap(part=>{const flows=new Set(part.filter(p=>p.category_id!==null).map(p=>p.flow_type));return part.filter(p=>p.category_id!==null||!flows.has(p.flow_type));})),readNames(tenantId,companyId)]).then(async ([allPlans,{names,activeExpenseIds}])=>{
  const plans=allPlans.filter(plan=>!isExcludedPersonalBudgetCategory(plan.flow_type,names.get(plan.category_id??''),companyId));
  if(!active)return;
  const totals=sumSavedPersonalBudget(plans);
  setState(previous=>({key,data:{...totals,plans,names,activeExpenseIds,rows:previous.key===key?previous.data?.rows??null:null},error:null,loading:true}));
  try{const rows=(await Promise.all(periods.map(p=>loadPersonalMonthlyMovements(tenantId,companyId,p,'expense',true)))).flat();if(active)setState({key,data:{...totals,plans,names,activeExpenseIds,rows},error:null,loading:false});}catch(e){if(active)setState({key,data:{...totals,plans,names,activeExpenseIds,rows:null},error:e instanceof Error?e.message:'Não foi possível consultar os lançamentos.',loading:false});}
 }).catch(e=>{if(active)setState(previous=>({key,data:previous.key===key?previous.data:null,error:e instanceof Error?e.message:'Não foi possível consultar o orçamento.',loading:false}));});
 return()=>{active=false;};
 },[tenantId,companyId,month,key,refreshToken]);
 const data=state.key===key?state.data:null;const error=state.key===key?state.error:null;
 const groups=data?groupSavedExpenseBudget(data.plans,data.names,data.rows??[],data.activeExpenseIds):[];
 const selected=groups.find(g=>g.id===detail);
 const selectedRows=selected?.rows;
 const [responsibleFilter,setResponsibleFilter]=useState('all');
 useEffect(()=>setResponsibleFilter('all'),[detail,key]);
 useEffect(()=>{let active=true;setMetadata({data:null,error:null,loading:!!detail});if(!detail||!tenantId||!companyId||!selectedRows?.length){setMetadata({data:null,error:null,loading:false});return;}void loadBudgetPaymentDetails(tenantId,companyId,selectedRows).then(result=>{if(active)setMetadata({data:result,error:null,loading:false});}).catch(e=>{if(active)setMetadata({data:null,error:e instanceof Error?e.message:'Não foi possível identificar as datas e os responsáveis.',loading:false});});return()=>{active=false;};},[tenantId,companyId,detail,data]);
 const meta=metadata.data;
 const responsibleName=(id:string|null|undefined)=>id?meta?.responsibles.find(person=>person.id===id)?.name??'Responsável não identificado':'Sem responsável';
 const filteredRows=(selectedRows??[]).filter(row=>responsibleFilter==='all'||(meta!==null&&(responsibleFilter==='unassigned'?!meta.responsibleIds[row.id]:meta.responsibleIds[row.id]===responsibleFilter))).sort((a,b)=>(meta?.dates[a.id]||'9999-99-99').localeCompare(meta?.dates[b.id]||'9999-99-99')||a.description.localeCompare(b.description,'pt-BR'));
 const filteredTotal=filteredRows.reduce((sum,row)=>sum+row.plannedCents,0);
 const formatDetailDate=(row:MonthlyExpense)=>{const date=meta?.dates[row.id];return date?date.slice(0,10).split('-').reverse().join('/'):'Data não disponível';};
 const open=()=>onOpen('/orcamento?companyId='+encodeURIComponent(companyId??'')+'&competence='+encodeURIComponent(annual?year+'-01':month)+(annual?'&mode=edit&period=all':'&mode=edit'));
 const label=annual?year+' — Ano inteiro':new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
 const committed=data?.rows?.reduce((n,r)=>n+r.plannedCents,0)??0;
 const display=(v:number)=>hidden?'••••':money(v);
 const ranked=groups.filter(g=>g.plannedCents>0).sort((a,b)=>b.plannedCents-a.plannedCents);
 const chartGroups=ranked.slice(0,4).map(g=>({name:g.name,value:g.plannedCents}));
 if(ranked.length>4)chartGroups.push({name:'Demais categorias',value:ranked.slice(4).reduce((s,g)=>s+g.plannedCents,0)});
 const palette=['#2877d9','#8654bc','#16866b','#dc8c30','#8796aa'];
 let cursor=0;
 const segments=chartGroups.map((g,i)=>{const start=cursor;cursor+=committed>0?g.value/committed*100:0;return palette[i]+' '+start+'% '+cursor+'%';});
 const today=new Date();const todayKey=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0')+'-'+String(today.getDate()).padStart(2,'0');
 const dues=entries.filter(e=>e.companyId===companyId&&e.entryType==='expense'&&e.dueDate>=todayKey&&e.amount>0&&!['paid','cancelled'].includes(e.paymentStatus)&&(annual?e.dueDate.startsWith(String(year)):e.dueDate.startsWith(month))).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)).slice(0,3);
 return <Card title="Orçamento financeiro" className="personal-budget-home-card">
 <div className="personal-home-budget"><div className="personal-home-budget__years">{years.map(y=><button type="button" key={y} aria-pressed={year===y} onClick={()=>setSelection(y===currentYear?currentMonth:y+'-01')}>{y}</button>)}</div><div className="personal-home-budget__months">{['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez','Todos'].map((label,i)=>{const value=year+'-'+(i===12?'all':String(i+1).padStart(2,'0'));return <button type="button" key={label} aria-pressed={month===value} onClick={()=>setSelection(value)}>{label}</button>;})}</div><span className="personal-home-budget__month">{label}</span>
 {error&&<Feedback tone="danger" title="Não foi possível atualizar o orçamento" message={error}/>}
 {!data&&!error?<LoadingState label="Consultando orçamento…"/>:data&&<>
 {!data.count&&<p className="ui-muted">Nenhum orçamento criado nesta competência. Todas as categorias estão disponíveis para planejamento.</p>}
 {annual&&<div className="personal-home-budget__totals"><div><small>Receitas previstas</small><strong>{money(data.income)}</strong></div><div><small>Saldo projetado</small><strong>{money(data.income-data.expense)}</strong></div></div>}<button type="button" className="personal-home-budget__toggle" aria-expanded={expanded} onClick={()=>{setExpanded(v=>!v);setFull(false);}}><span className="budget-hero-heading"><small>Orçamento de despesas</small><strong>{money(data.expense)}</strong></span><span className="budget-hero-values"><span><small>Comprometido</small><strong>{data.rows?amount(committed):'—'}</strong></span><span><small>Disponível</small><strong className={data.rows&&data.expense-committed/100<0?'budget-negative':''}>{data.rows?money(data.expense-committed/100):'—'}</strong></span></span>{data.rows&&data.expense>0&&<><progress max={100} value={Math.min(100,committed/data.expense)} /></>}<span className="budget-hero-footer"><small>{data.rows&&data.expense>0?percent(committed/data.expense)+' comprometido':''}</small><small className="budget-hero-link">{expanded?'Recolher categorias ⌃':'Ver categorias ⌄'}</small></span></button>
 {expanded&&<div className="personal-home-budget__categories">{state.loading&&!data.rows?<LoadingState label="Carregando categorias…"/>:null}{(full?groups:groups.slice(0,6)).map(g=>{const budget=g.budgetCents;const balance=budget===null?null:budget-g.plannedCents;const used=budget&&budget>0?g.plannedCents/budget*100:0;return <button type="button" key={g.id} className={'personal-home-budget__category tone-'+categoryTone(g.name)+(used>=100?' budget-limit-danger':used>=80?' budget-limit-warning':'')} onClick={()=>setDetail(g.id)}><span className="personal-home-budget__icon" aria-hidden="true">{categoryIcon(g.name)}</span><span className="personal-home-budget__category-content"><span className="personal-home-budget__category-title"><strong>{g.name}</strong><strong>{budget===null?'Sem orçamento':amount(budget)}</strong></span><small>Comprometido {data.rows?amount(g.plannedCents):'—'}</small><small className={balance!==null&&balance<0?'is-danger':''}>Disponível {data.rows&&balance!==null?amount(balance):'—'}{data.rows&&budget!==null&&budget>0?' · '+percent(used)+' comprometido':''}</small>{data.rows&&budget!==null&&budget>0&&<progress max={100} value={Math.min(100,Math.max(0,used))} aria-label={percent(used)+' comprometido'}/>}</span><span className="budget-category-arrow" aria-hidden="true">›</span></button>;})}{groups.length>6&&<Button variant="secondary" onClick={()=>setFull(v=>!v)}>{full?'Mostrar resumo ↑':'Ver todas as categorias →'}</Button>}</div>}
 </>}
 {desktop&&data&&<div className="personal-dashboard-extras personal-budget-home-extras">
 <section className="personal-dashboard-subpanel"><h3><ChartPie size={17} strokeWidth={1.7}/>Despesas por categoria</h3>{!data.rows?<p className="activity-caption">Consultando despesas…</p>:chartGroups.length?<div className="personal-budget-donut-wrap"><div className="personal-budget-donut" style={{background: 'conic-gradient('+segments.join(',')+')'}} aria-hidden="true"><span>{hidden?'••••':'Total'}</span></div><div className="personal-budget-mini-list">{chartGroups.map((g,i)=><div key={g.name} className="personal-budget-mini-row"><span title={g.name}><i style={{background:palette[i]}}/>{g.name}</span><strong>{display(g.value/100)}</strong></div>)}</div></div>:<p className="activity-caption">Nenhuma despesa no período.</p>}</section>
 <section className="personal-dashboard-subpanel"><h3><CalendarDays size={17} strokeWidth={1.7}/>Próximos vencimentos</h3>{dues.length?<div className="personal-budget-mini-list">{dues.map(e=><div className="personal-budget-mini-row" key={e.installmentId}><small className="personal-budget-mini-date">{e.dueDate.slice(8,10)+'/'+e.dueDate.slice(5,7)}</small><span title={e.description}>{e.description}</span><strong>{display(e.amount)}</strong></div>)}</div>:<p className="activity-caption">Nenhum vencimento futuro neste período.</p>}<button className="personal-activity-link" type="button" onClick={()=>onOpen('/contas-do-mes')}>Ver todos →</button></section>
 </div>}
 <button type="button" className="budget-edit-button" onClick={open}>{desktop&&<Pencil size={15} strokeWidth={1.7} aria-hidden="true"/>}{annual?"Editar orçamento anual":data?.count?"Editar orçamento do mês":"Definir orçamento"}</button></div>
 <Dialog open={!!selected} title={selected?.name??'Categoria'} description={label+' · Todos os lançamentos da categoria'} onClose={()=>setDetail(null)}>{selected&&<div className="personal-home-budget__detail">
 <div className="personal-home-budget__totals"><div><small>Orçamento da categoria</small><strong>{selected.budgetCents===null?'—':amount(selected.budgetCents)}</strong></div><div><small>{responsibleFilter==='all'?'Total dos lançamentos':'Total do responsável'}</small><strong>{data?.rows?amount(filteredTotal):'—'}</strong></div></div>
 <div className="budget-status-filters budget-responsible-filters" role="group" aria-label="Filtrar por responsável"><button type="button" aria-pressed={responsibleFilter==='all'} onClick={()=>setResponsibleFilter('all')}>Todos</button>{meta?.responsibles.map(person=><button type="button" key={person.id} aria-pressed={responsibleFilter===person.id} onClick={()=>setResponsibleFilter(person.id)}>{person.name}</button>)}{meta&&selectedRows?.some(row=>!meta.responsibleIds[row.id])&&<button type="button" aria-pressed={responsibleFilter==='unassigned'} onClick={()=>setResponsibleFilter('unassigned')}>Sem responsável</button>}</div>
 {metadata.loading&&<LoadingState label="Consultando datas efetivas e responsáveis…"/>}{metadata.error&&<Feedback tone="danger" title="Detalhamento indisponível" message={metadata.error} persistent/>}
 {!data?.rows?<p className="ui-muted">Lançamentos ainda não disponíveis.</p>:metadata.loading?null:metadata.error?null:filteredRows.length===0?<p className="ui-muted">Nenhum lançamento para este responsável no período.</p>:filteredRows.map(row=><div className="personal-home-budget__movement budget-movement-neutral" key={row.id}><div><strong>{row.description}{(row.installmentCount??0)>1?' · '+row.installmentNumber+'/'+row.installmentCount:''}</strong><small>{meta?.dateKinds[row.id]??'Data'}: {formatDetailDate(row)} · {meta?.labels[row.id]??row.source}</small><span className="budget-responsible-label">{responsibleName(meta?.responsibleIds[row.id])}</span></div><strong>{amount(row.plannedCents)}</strong></div>)}
 {data?.rows&&!metadata.loading&&!metadata.error&&<div className="personal-home-budget__result"><span>{filteredRows.length} lançamento(s) · Total</span><strong>{amount(filteredTotal)}</strong></div>}</div>}</Dialog>
 </Card>;
}
