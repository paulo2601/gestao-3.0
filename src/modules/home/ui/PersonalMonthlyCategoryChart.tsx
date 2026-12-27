import { useEffect,useMemo,useState } from 'react';
import { CalendarDays, ListChecks, Wallet, ArrowUpRight } from 'lucide-react';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import { loadPersonalMonthlyMovements } from './loadPersonalMonthlyMovements';
import { Dialog } from '../../../shared/ui/Dialog';
import { Feedback, LoadingState } from '../../../shared/ui/Feedback';
import { groupExpenses,localMonth,type ExpenseFilter,type MonthlyExpense } from './personalMonthlyCategory';
import './personal-monthly-category.css';

const money=(v:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v/100);
const monthLabel=(v:string)=>new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(v+'-01T12:00:00Z'));
const dateLabel=(v:string)=>v.slice(0,10).split('-').reverse().join('/');
const colors=['#2563eb','#10b981','#f59e0b','#ef4444','#9333ea','#64748b','#0891b2','#84cc16','#e8790c','#db2777','#4f46e5','#0d9488','#a16207','#a855f7','#475569','#f97316'];
const filters:readonly {id:ExpenseFilter;label:string}[]=[{id:'all',label:'Todas'},{id:'paid',label:'Pagas'},{id:'pending',label:'Pendentes'}];

export function PersonalMonthlyCategoryChart({companies,refreshToken}:{companies:readonly CompanySummary[];refreshToken:number}){
 const company=companies.find(c=>c.legalName.trim().toLocaleLowerCase('pt-BR')==='gestão pessoal - novo');
 const tenantId=company?.tenantId,companyId=company?.id;
 const [month,setMonth]=useState(localMonth);const [filter,setFilter]=useState<ExpenseFilter>('all');const [detail,setDetail]=useState<string|null>(null);
 const [state,setState]=useState<{month:string;scope:string;rows:MonthlyExpense[];loaded:boolean;error:string|null}>({month:'',scope:'',rows:[],loaded:false,error:null});
 const scope=(tenantId??'')+':'+(companyId??'');
 // A refresh must not unmount the current chart or its detail dialog. Only a new
 // month/company needs a loading state; identical server snapshots retain identity.
 useEffect(()=>{
  let active=true;
  if(!tenantId||!companyId){setState({month,scope,rows:[],loaded:false,error:'Empresa pessoal não disponível.'});return;}
  setState(prev=>prev.month===month&&prev.scope===scope?prev:{month,scope,rows:[],loaded:false,error:null});
  void loadPersonalMonthlyMovements(tenantId,companyId,month).then(result=>{
   if(!active)return;
   const rows=[...result].sort((a,b)=>a.id.localeCompare(b.id));
   setState(prev=>prev.month===month&&prev.scope===scope&&prev.loaded&&!prev.error&&JSON.stringify(prev.rows)===JSON.stringify(rows)?prev:{month,scope,rows,loaded:true,error:null});
  }).catch(error=>{
   if(!active)return;
   const message=error instanceof Error?error.message:'Não foi possível carregar as despesas.';
   setState(prev=>prev.month===month&&prev.scope===scope?prev.error===message?prev:{...prev,error:message}:{month,scope,rows:[],loaded:false,error:message});
  });
  return()=>{active=false;};
 },[tenantId,companyId,month,scope,refreshToken]);
 const current=state.month===month&&state.scope===scope;const groups=useMemo(()=>groupExpenses(current?state.rows:[],filter),[current,state.rows,filter]);const total=groups.reduce((v,g)=>v+g.cents,0);const selected=groups.find(g=>g.name===detail);const label=monthLabel(month);
 return <section className="personal-home-category monthly-category-approved" aria-label="Despesas mensais por categoria">
  <div className="monthly-category-toolbar"><h2>Despesas por categoria</h2>
   <div className="monthly-category-controls"><label className="monthly-category-month"><input aria-label="Mês e ano das despesas" type="month" value={month} min="2000-01" max="2100-12" onChange={e=>{if(/^\d{4}-(0[1-9]|1[0-2])$/.test(e.target.value)){setMonth(e.target.value);setDetail(null);}}}/></label><div className="monthly-category-filters" role="group" aria-label="Situação das despesas">{filters.map(f=><button key={f.id} type="button" aria-pressed={filter===f.id} onClick={()=>{setFilter(f.id);setDetail(null);}}>{f.label}</button>)}</div></div>
  </div>
  {current&&state.loaded&&state.error&&<Feedback tone="warning" title="Não foi possível atualizar. Últimos dados mantidos." message={state.error} persistent/>}
  {!current||(!state.loaded&&!state.error)?<LoadingState label="Consultando despesas do mês…"/>:!state.loaded&&state.error?<Feedback tone="danger" title="Não foi possível carregar o gráfico" message={state.error} persistent/>:total>0?<><div className="monthly-category-body"><div className="monthly-category-donut"><svg viewBox="0 0 100 100" role="img" aria-label={'Distribuição das despesas de '+label}><circle cx="50" cy="50" r="38" fill="none" stroke="#e5e7eb" strokeWidth="19"/>{groups.map((g,i)=>{const offset=groups.slice(0,i).reduce((n,x)=>n+x.cents,0)/total;return <circle key={g.name} cx="50" cy="50" r="38" fill="none" stroke={colors[i%colors.length]} strokeWidth="19" strokeDasharray={g.cents/total*238.761+' 238.761'} strokeDashoffset={-offset*238.761} transform="rotate(-90 50 50)" onClick={()=>setDetail(g.name)}/>;})}{groups.map((g,i)=>{const share=g.cents/total;if(share<.045)return null;const offset=groups.slice(0,i).reduce((n,x)=>n+x.cents,0)/total;const a=(offset+share/2)*Math.PI*2-Math.PI/2;return <text key={g.name} x={50+38*Math.cos(a)} y={50+38*Math.sin(a)} textAnchor="middle" dominantBaseline="central" fontSize="4" fontWeight="700" fill="white" pointerEvents="none">{Math.round(share*100)}%</text>;})}</svg><div><strong>{money(total)}</strong><small>{filter==='paid'?'Total pago':filter==='pending'?'Total pendente':'Total previsto'}</small></div></div><div className="monthly-category-list"><div className="monthly-category-list-head"><span>Categoria</span><span>Valor</span><span>%</span></div>{groups.map((g,i)=><button type="button" key={g.name} onClick={()=>setDetail(g.name)}><span><i style={{background:colors[i%colors.length]}}/>{g.name}</span><strong>{money(g.cents)}</strong><small>{(g.cents/total*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</small></button>)}</div></div></>:<p>Sem despesas {filter==='paid'?'pagas':filter==='pending'?'pendentes':'registradas'} neste mês.</p>}
  <Dialog open={!!selected&&current&&state.loaded} variant="monthly-category-detail" title={selected?.name??'Categoria'} description={label+' · '+filters.find(f=>f.id===filter)?.label} onClose={()=>setDetail(null)}>
   {selected&&<div className="monthly-category-details">
    <div className="monthly-detail-metrics">
     <div className="monthly-detail-metric monthly-detail-metric--amount"><Wallet size={22} aria-hidden="true"/><span><small>{filter==='paid'?'Total pago':filter==='pending'?'Total pendente':'Total da categoria'}</small><strong>{money(selected.cents)}</strong></span></div>
     <div className="monthly-detail-metric"><ListChecks size={22} aria-hidden="true"/><span><small>Lançamentos</small><strong>{selected.rows.length}</strong></span></div>
     <div className="monthly-detail-metric"><CalendarDays size={22} aria-hidden="true"/><span><small>Competência</small><strong>{label}</strong></span></div>
    </div>
    <div className="monthly-detail-table" role="table" aria-label="Lançamentos da categoria">
     <div className="monthly-detail-head" role="row"><span role="columnheader">Descrição</span><span role="columnheader">Vencimento</span><span role="columnheader">Origem</span><span role="columnheader">Situação</span><span role="columnheader">Valor</span></div>
     {[...selected.rows].sort((a,b)=>a.expense.dueDate.localeCompare(b.expense.dueDate)||a.expense.description.localeCompare(b.expense.description)).map(({expense,cents:value})=>{
      const status=expense.paidCents>=expense.plannedCents?'paid':expense.paidCents>0?'partial':'pending';
      return <div className="monthly-detail-row" role="row" key={expense.id}><span className="monthly-detail-description" role="cell"><ArrowUpRight size={18} aria-hidden="true"/><span><b>{expense.description}</b>{expense.installmentCount&&expense.installmentCount>1?<small>Parcela {expense.installmentNumber}/{expense.installmentCount}</small>:null}</span></span><span className="monthly-detail-date" role="cell">{dateLabel(expense.dueDate)}</span><span className="monthly-detail-source" role="cell">{expense.source}</span><span role="cell" className={'monthly-detail-status monthly-detail-status--'+status}>{status==='paid'?'Pago':status==='partial'?'Parcial':'Pendente'}</span><strong className="monthly-detail-value" role="cell">{money(value)}</strong></div>;
     })}
     <div className="monthly-detail-total" role="row"><span role="cell">Total</span><strong role="cell">{money(selected.cents)}</strong></div>
    </div>
    {filter!=='all'&&<p className="monthly-detail-info">Faturas pagas parcialmente são rateadas proporcionalmente entre as compras.</p>}
   </div>}
  </Dialog>
 </section>;
}
