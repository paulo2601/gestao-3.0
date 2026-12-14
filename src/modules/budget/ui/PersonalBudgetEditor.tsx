import { ArrowDownUp, CalendarDays, ChartNoAxesCombined, Check, CircleCheck, Clock, FileText, Info, Landmark, Layers3, Pencil, Receipt, Users } from 'lucide-react';
import { Button } from '../../../shared/ui/Button';
import {FinancialMetricCard,financialBalanceTone} from '../../../shared/ui/FinancialMetricCard';
import { Feedback, LoadingState } from '../../../shared/ui/Feedback';
import { MoneyInput } from '../../../shared/ui/MoneyInput';
import { Select } from '../../../shared/ui/Select';
import type { MonthlyExpense } from '../../home/ui/personalMonthlyCategory';
import { currency, type CategoryRow, type ItemDraft } from './budgetWorkspaceModel';
import './personal-budget-editor.css';

export interface PersonalBudgetMovementSnapshot {
 income: readonly MonthlyExpense[];
 expense: readonly MonthlyExpense[];
 loadedAt: string;
 scope: string;
}
interface Props {
 draft: ItemDraft;
 categories: readonly CategoryRow[];
 responsibleName: string;
 period: string;
 annual: boolean;
 forwardMonths: number;
 forwardPeriod: string;
 snapshot: PersonalBudgetMovementSnapshot|null;
 error: string;
 saveError: string|null;
 saving: boolean;
 onChange:(draft:ItemDraft)=>void;
 onCancel:()=>void;
 onSave:(scope:'month'|'forward'|'annual')=>void;
}
const money=(cents:number)=>currency.format(cents/100);
export function PersonalBudgetEditor({draft,categories,responsibleName,period,annual,forwardMonths,forwardPeriod,snapshot,error,saveError,saving,onChange,onCancel,onSave}:Props){
 const expense=draft.flowType==='expense';
 const incomeRows=snapshot?.income.filter(row=>row.categoryId===draft.categoryId)??[];
 const expenseRows=snapshot?.expense.filter(row=>row.categoryId===draft.categoryId)??[];
 const rows=[...(expense?expenseRows:incomeRows)].sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.description.localeCompare(b.description,'pt-BR'));
 const total=(items:readonly MonthlyExpense[])=>items.reduce((sum,row)=>sum+row.plannedCents,0);
 const planned=total(rows);
 const paid=rows.reduce((sum,row)=>sum+Math.max(0,Math.min(row.plannedCents,row.paidCents)),0);
 const pending=planned-paid;
 const budget=Math.max(0,Math.round((Number(draft.amount)||0)*100));
 const difference=expense?budget-planned:planned-budget;
 const ready=!!snapshot&&!!draft.categoryId&&!error;
 const display=(value:number)=>ready?money(value):'—';
 const dueCount=rows.filter(row=>row.source!=='Cartão · compra realizada'&&row.plannedCents>row.paidCents).length;
 const cards=[
  {label:'Orçado',value:money(budget),icon:Layers3,tone:'blue'},
  {label:'Previsto financeiro',value:display(planned),icon:CalendarDays,tone:'blue'},
  {label:expense?'Pago':'Recebido',value:display(paid),icon:CircleCheck,tone:'green'},
  {label:'Pendente',value:display(pending),icon:Clock,tone:'amber'},
  {label:expense?'Saldo projetado':'Diferença prevista',value:display(difference),icon:ChartNoAxesCombined,tone:ready&&difference<0?'red':'green'}
 ];
 return <div className="personal-budget-editor">
  <div className="pbe-kpis pbe-kpis--metrics">{cards.map((card,index)=><FinancialMetricCard key={card.label} label={card.label} value={card.value} icon={card.icon} tone={index===4?(ready?financialBalanceTone(difference):'neutral'):card.tone==='amber'?'orange':card.tone==='red'?'red':card.tone==='green'?'green':'blue'}/>)}</div>
  <div className="pbe-columns">
   <section className="pbe-panel pbe-form">
    <header className="pbe-heading"><Pencil size={24} aria-hidden="true"/><div><h3>Dados do orçamento</h3><p>Altere os dados da categoria para {period}.</p></div></header>
    {saveError&&<Feedback tone="danger" title="Não foi possível salvar" message={saveError}/>}
    <Select id="personal-budget-editor-category" label="Categoria" value={draft.categoryId} disabled={saving||!!draft.id} onChange={e=>onChange({...draft,categoryId:e.target.value})} options={[{value:'',label:'Selecione…'},...categories.filter(c=>(c.status==='active'&&(c.kind===draft.flowType||c.kind==='both'))||c.id===draft.categoryId).map(c=>({value:c.id,label:c.name}))]}/>
    <Select id="personal-budget-editor-responsible" label="Responsável" icon={<Users/>} value={draft.costCenterId} disabled options={[{value:draft.costCenterId,label:responsibleName}]}/>
    <MoneyInput id="personal-budget-editor-amount" label={annual?'Valor total anual':'Valor mensal do orçamento'} value={budget/100} disabled={saving} onValueChange={value=>onChange({...draft,amount:String(value)})}/>
    {annual&&<div className="pbe-annual"><strong>Média mensal: {currency.format(budget/1200)}</strong><small>Distribuição de janeiro a dezembro. Substitui somente o orçamento desta categoria e responsável nos 12 meses, com ajuste exato de centavos.</small></div>}
    {!annual&&<div className="pbe-annual"><strong><CalendarDays size={17} aria-hidden="true"/> Escolha o período de aplicação</strong><span>Somente {period}: {money(budget)}</span>{forwardMonths>1&&<span>Até dezembro ({forwardMonths} meses): {money(budget*forwardMonths)}</span>}<small>Salvar neste mês preserva todos os outros meses. Salvar até dezembro substitui os valores desta categoria e responsável de {forwardPeriod}, preservando os meses anteriores.</small></div>}
    <label className="pbe-notes" htmlFor="personal-budget-editor-notes"><span>Observação</span><textarea id="personal-budget-editor-notes" rows={3} className="ui-input" value={draft.notes} disabled={saving} onChange={e=>onChange({...draft,notes:e.target.value})}/></label>
    <div className={'pbe-note'+(ready&&difference<0?' is-negative':'')}><Info size={18} aria-hidden="true"/><div>{ready?<><span>Previsto no financeiro: {money(planned)} · </span><strong>{difference<0?'diferença negativa':'diferença positiva'} de {money(Math.abs(difference))}</strong></>:<span>O previsto será exibido quando os dados da categoria estiverem disponíveis.</span>}<small>A edição altera somente o orçamento, não despesas, receitas ou vencimentos.</small></div></div>
    <div className={'pbe-actions'+(!annual&&forwardMonths>1?' pbe-actions--scope':'')}><Button variant="secondary" disabled={saving} onClick={onCancel}>Cancelar</Button>{annual?<Button loading={saving} disabled={!draft.categoryId||saving} onClick={()=>onSave('annual')}><Check size={17} aria-hidden="true"/>Salvar orçamento anual</Button>:<><Button variant="secondary" disabled={!draft.categoryId||saving} onClick={()=>onSave('month')}>Salvar neste mês</Button>{forwardMonths>1&&<Button loading={saving} disabled={!draft.categoryId||saving} onClick={()=>onSave('forward')}>Salvar até dezembro</Button>}</>}</div>
   </section>
   <div className="pbe-side">
    <section className="pbe-panel">
     <header className="pbe-heading"><ChartNoAxesCombined size={24} aria-hidden="true"/><h3>Resumo {annual?'do ano':'do mês'}</h3></header>
     <div className="pbe-summary">
      <div><Layers3 size={19}/><span>Despesas previstas na categoria</span><strong>{display(total(expenseRows))}</strong></div>
      <div><ArrowDownUp size={19}/><span>Receitas previstas na categoria</span><strong>{display(total(incomeRows))}</strong></div>
      <div><FileText size={19}/><span>Vencimentos em aberto</span><strong>{ready?dueCount+' item(ns)':'—'}</strong></div>
      <div><CalendarDays size={19}/><span>Última consulta</span><strong>{snapshot&&!error?new Date(snapshot.loadedAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}):'—'}</strong></div>
     </div>
    </section>
    <section className="pbe-panel">
     <header className="pbe-heading"><CalendarDays size={24} aria-hidden="true"/><div><h3>Previsões financeiras</h3><p>{ready?rows.length+' lançamento(s) · '+money(planned):'Composição do valor previsto da categoria'}</p></div></header>
     {error?<Feedback tone="danger" title="Previsões indisponíveis" message={error}/>:!snapshot?<LoadingState label="Consultando lançamentos…"/>:!draft.categoryId?<p className="pbe-empty">Selecione uma categoria.</p>:rows.length===0?<p className="pbe-empty">Nenhum lançamento nesta categoria e período.</p>:<div className="pbe-movements" tabIndex={0} role="region" aria-label="Lançamentos da categoria">{rows.map(row=><article key={row.id} className="pbe-movement"><span className="pbe-icon">{row.source==='Cartão'||row.source==='Cartão · compra realizada'?<Receipt size={20}/>:<Landmark size={20}/>}</span><div className="pbe-movement-name"><strong>{row.description}{(row.installmentCount??0)>1?' · '+row.installmentNumber+'/'+row.installmentCount:''}</strong><small><CalendarDays size={14}/>{row.source==='Cartão · compra realizada'?'Compra: ':'Vencimento: '}{row.dueDate.slice(0,10).split('-').reverse().join('/')}</small><small>{row.source} · {row.paidCents>=row.plannedCents?(expense?'Pago':'Recebido'):row.paidCents>0?'Parcial':'Pendente'}</small></div><strong className="pbe-movement-value">{money(row.plannedCents)}</strong></article>)}</div>}
    </section>
   </div>
  </div>
 </div>;
}
