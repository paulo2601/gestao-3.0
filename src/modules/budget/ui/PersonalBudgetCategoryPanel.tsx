import {useMemo,useState,type ReactNode} from 'react';
import {Button} from '../../../shared/ui/Button';
import {FinancialMetricCard,financialBalanceTone} from '../../../shared/ui/FinancialMetricCard';
import {Wallet,Coins,ChartNoAxesCombined,CalendarDays,Layers3,CircleCheck,Clock,Scale} from 'lucide-react';
import {currency,type CategoryRow,type FlowType,type PlanRow} from './budgetWorkspaceModel';
import {buildPersonalBudgetRows} from './personalBudgetCategoryRows';
import './personal-budget-category-panel.css';
type Actual={byCategory:Record<string,number>;plannedByCategory?:Record<string,number>};
interface Props{categories:CategoryRow[];plans:PlanRow[];actual:Actual|null;saving:boolean;annual?:boolean;annualBalance:ReactNode;onNew:(flow:FlowType)=>void;onEdit:(flow:FlowType,id:string,plan:PlanRow|undefined,suggested:number)=>void;onManage:()=>void}
export function PersonalBudgetCategoryPanel({categories,plans,actual,saving,annual=false,annualBalance,onNew,onEdit,onManage}:Props){
 const [flow,setFlow]=useState<FlowType>('expense');
 const [search,setSearch]=useState('');
 const [showBalance,setShowBalance]=useState(false);
 const rows=useMemo(()=>buildPersonalBudgetRows(categories,plans,actual,flow,annual),[categories,plans,actual,flow,annual]);
 const visible=rows.filter(r=>r.name.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
 const budget=rows.reduce((n,r)=>n+r.budget,0),committed=rows.reduce((n,r)=>n+r.committed,0);
 const balance=flow==='expense'?budget-committed:committed-budget;
 return <section className="personal-budget-category-panel">
  <div className="personal-budget-category-tabs" role="group" aria-label="Tipo de orçamento"><button type="button" aria-pressed={!showBalance&&flow==='expense'} onClick={()=>{setShowBalance(false);setFlow('expense');setSearch('');}} ><Wallet size={17} aria-hidden="true"/>Despesas</button><button type="button" aria-pressed={!showBalance&&flow==='income'} onClick={()=>{setShowBalance(false);setFlow('income');setSearch('');}} ><Coins size={17} aria-hidden="true"/>Receitas</button><button type="button" aria-pressed={showBalance} onClick={()=>setShowBalance(true)} ><ChartNoAxesCombined size={17} aria-hidden="true"/>Saldo</button></div>
  {showBalance?annualBalance:<>
  <div className="financial-metric-grid"><FinancialMetricCard label={annual?'Orçado no ano':'Orçado no mês'} value={currency.format(budget)} icon={Wallet} tone="blue"/><FinancialMetricCard label="Previsto" value={actual?currency.format(committed):'—'} icon={CalendarDays} tone={flow==='expense'?'orange':'green'}/><FinancialMetricCard label={flow==='expense'?'Saldo projetado':'Diferença prevista'} value={actual?currency.format(balance):'—'} icon={Scale} tone={actual?financialBalanceTone(balance):'neutral'}/></div>
  <div className="personal-budget-category-tools"><input aria-label="Buscar categoria" placeholder="Buscar categoria…" value={search} onChange={e=>setSearch(e.target.value)}/><Button size="sm" disabled={saving} onClick={()=>onNew(flow)}>＋ Previsão</Button></div>
  {!actual&&<p className="ui-muted">Valores do financeiro em carregamento ou indisponíveis.</p>}
  <div className="personal-budget-category-list">{visible.map(row=>{const difference=flow==='expense'?row.budget-row.committed:row.committed-row.budget;const used=row.budget>0?Math.min(100,row.committed/row.budget*100):0;const editablePlans=annual?[...new Map(row.plans.map(plan=>[plan.cost_center_id??'',plan])).values()]:row.plans;return <article key={row.id} className="personal-budget-category-card"><header><div><h3>{row.name}</h3><small>{row.plans.length?'Orçamento cadastrado':'Sem orçamento'}</small></div>{editablePlans.length<=1&&<Button size="sm" variant="secondary" disabled={saving||!row.id} onClick={()=>onEdit(flow,row.id,editablePlans[0],row.committed)}>{row.plans.length?'Editar':'Definir'}</Button>}</header>
  <div className="financial-metric-grid financial-metric-grid--two personal-budget-category-metrics"><FinancialMetricCard label="Orçado" value={currency.format(row.budget)} icon={Layers3} tone="blue"/><FinancialMetricCard label="Previsto" value={actual?currency.format(row.committed):'—'} icon={CalendarDays} tone={flow==='expense'?'red':'green'}/><FinancialMetricCard label={flow==='expense'?'Pago':'Recebido'} value={actual?currency.format(row.paid):'—'} icon={CircleCheck} tone="green"/><FinancialMetricCard label="Pendente" value={actual?currency.format(row.pending):'—'} icon={Clock} tone="orange"/><div className="personal-budget-category-metrics__balance"><FinancialMetricCard label={flow==='expense'?'Saldo projetado':'Diferença prevista'} value={actual&&row.plans.length?currency.format(difference):'—'} icon={Scale} tone={actual&&row.plans.length?financialBalanceTone(difference):'neutral'}/></div></div>
  {actual&&row.budget>0&&<progress max={100} value={used} aria-label="Percentual do orçamento comprometido"/>}
  {editablePlans.length>1&&<div className="personal-budget-category-scopes">{editablePlans.map((plan,i)=><div key={plan.id}><span>Previsão {i+1} · {currency.format(annual?row.plans.filter(x=>x.cost_center_id===plan.cost_center_id).reduce((sum,x)=>sum+Number(x.planned_amount),0):Number(plan.planned_amount))}</span><Button size="sm" variant="secondary" onClick={()=>onEdit(flow,row.id,plan,row.committed)}>Editar</Button></div>)}</div>}
  </article>;})}{!visible.length&&<p className="ui-muted">Nenhuma categoria encontrada.</p>}</div>
  <Button variant="secondary" onClick={onManage}>Gerenciar cadastro de categorias</Button></>}
 </section>;
}
