import {useMemo,useState} from 'react';
import {Button} from '../../../shared/ui/Button';
import {currency,type CategoryRow,type FlowType,type PlanRow} from './budgetWorkspaceModel';
import {buildPersonalBudgetRows} from './personalBudgetCategoryRows';
import './personal-budget-category-panel.css';
type Actual={byCategory:Record<string,number>;plannedByCategory?:Record<string,number>};
interface Props{categories:CategoryRow[];plans:PlanRow[];actual:Actual|null;saving:boolean;onNew:(flow:FlowType)=>void;onEdit:(flow:FlowType,id:string,plan:PlanRow|undefined,suggested:number)=>void;onManage:()=>void}
export function PersonalBudgetCategoryPanel({categories,plans,actual,saving,onNew,onEdit,onManage}:Props){
 const [flow,setFlow]=useState<FlowType>('expense');
 const [search,setSearch]=useState('');
 const rows=useMemo(()=>buildPersonalBudgetRows(categories,plans,actual,flow),[categories,plans,actual,flow]);
 const visible=rows.filter(r=>r.name.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
 const budget=rows.reduce((n,r)=>n+r.budget,0),committed=rows.reduce((n,r)=>n+r.committed,0);
 const balance=flow==='expense'?budget-committed:committed-budget;
 return <section className="personal-budget-category-panel">
  <div className="personal-budget-category-tabs" role="group" aria-label="Tipo de orçamento"><button type="button" aria-pressed={flow==='expense'} onClick={()=>{setFlow('expense');setSearch('');}}>Despesas</button><button type="button" aria-pressed={flow==='income'} onClick={()=>{setFlow('income');setSearch('');}}>Receitas</button></div>
  <div className="personal-budget-category-overview"><div><small>Orçamento do mês</small><strong>{currency.format(budget)}</strong></div><div><small>Previsto no financeiro</small><strong>{actual?currency.format(committed):'—'}</strong></div><div className={balance<0?'is-negative':''}><small>{flow==='expense'?'Saldo projetado':'Diferença prevista'}</small><strong>{actual?currency.format(balance):'—'}</strong></div></div>
  <div className="personal-budget-category-tools"><input aria-label="Buscar categoria" placeholder="Buscar categoria…" value={search} onChange={e=>setSearch(e.target.value)}/><Button size="sm" disabled={saving} onClick={()=>onNew(flow)}>＋ Previsão</Button></div>
  {!actual&&<p className="ui-muted">Valores do financeiro em carregamento ou indisponíveis.</p>}
  <div className="personal-budget-category-list">{visible.map(row=>{const difference=flow==='expense'?row.budget-row.committed:row.committed-row.budget;const used=row.budget>0?Math.min(100,row.committed/row.budget*100):0;return <article key={row.id} className="personal-budget-category-card"><header><div><h3>{row.name}</h3><small>{row.plans.length?'Orçamento cadastrado':'Sem orçamento'}</small></div>{row.plans.length<=1&&<Button size="sm" variant="secondary" disabled={saving||!row.id} onClick={()=>onEdit(flow,row.id,row.plans[0],row.committed)}>{row.plans.length?'Editar':'Definir'}</Button>}</header>
  <div className="personal-budget-category-values"><div><small>Orçado</small><strong>{currency.format(row.budget)}</strong></div><div><small>Previsto total</small><strong>{actual?currency.format(row.committed):'—'}</strong></div><div><small>{flow==='expense'?'Pago':'Recebido'}</small><strong>{actual?currency.format(row.paid):'—'}</strong></div><div><small>Pendente</small><strong>{actual?currency.format(row.pending):'—'}</strong></div></div>
  <div className="personal-budget-category-balance"><span>{flow==='expense'?'Saldo projetado':'Diferença prevista'}</span><strong className={difference<0?'is-negative':''}>{actual&&row.plans.length?currency.format(difference):'—'}</strong></div>
  {actual&&row.budget>0&&<progress max={100} value={used} aria-label="Percentual do orçamento comprometido"/>}
  {row.plans.length>1&&<div className="personal-budget-category-scopes">{row.plans.map((plan,i)=><div key={plan.id}><span>Previsão {i+1} · {currency.format(Number(plan.planned_amount))}</span><Button size="sm" variant="secondary" onClick={()=>onEdit(flow,row.id,plan,row.committed)}>Editar</Button></div>)}</div>}
  </article>;})}{!visible.length&&<p className="ui-muted">Nenhuma categoria encontrada.</p>}</div>
  <Button variant="secondary" onClick={onManage}>Gerenciar cadastro de categorias</Button>
 </section>;
}
