import {useEffect,useState} from 'react';
import {PieChart} from 'lucide-react';
import type {CompanySummary} from '../../platform/domain/AccessContext';
import {Card} from '../../../shared/ui/Card';
import {Button} from '../../../shared/ui/Button';
import {Input} from '../../../shared/ui/Input';
import {loadBudgetView} from '../infrastructure/companyBudgetViewRepository';
import {groups,money} from '../application/companyBudgetViewModel';
const colors=['#2563eb','#16a34a','#ea580c','#7c3aed','#0891b2','#ca8a04','#db2777','#64748b','#0f766e','#9333ea'] as const;
type Slice={name:string;amount:number};
export function HomeExpenseCategories({companies,month,refreshToken,onOpen}:{companies:readonly CompanySummary[];month:string;refreshToken:number;onOpen:()=>void}){
 const scope=JSON.stringify(companies.map(c=>({tenantId:c.tenantId,id:c.id})));
 const [state,setState]=useState<{key:string;status:'loading'|'ready'|'error';rows:Slice[]}>({key:'',status:'loading',rows:[]});
 const [selectedMonth,setSelectedMonth]=useState('');
 const competence=selectedMonth||month;
 const key=scope+'|'+competence+'|'+refreshToken;
 useEffect(()=>{let cancelled=false;const selected=JSON.parse(scope) as {tenantId:string;id:string}[];setState({key,status:'loading',rows:[]});
 void Promise.all(selected.map(c=>loadBudgetView(c.tenantId,c.id,competence))).then(results=>{if(cancelled)return;const totals=new Map<string,number>();for(const data of results){for(const g of groups(data,'expense',false)){if(g.realized>0)totals.set(g.name,(totals.get(g.name)??0)+g.realized);}}const rows=[...totals].map(([name,amount])=>({name,amount})).sort((a,b)=>b.amount-a.amount);setState({key,status:'ready',rows});}).catch(()=>{if(!cancelled)setState({key,status:'error',rows:[]});});return()=>{cancelled=true;};},[scope,competence,key]);
 const status=state.key===key?state.status:'loading';const rows=state.key===key?state.rows:[];const total=rows.reduce((n,r)=>n+r.amount,0);
 let offset=0;
 const slices=rows.map((row,i)=>{const percent=total>0?row.amount/total*100:0;const start=offset;offset+=percent;const angle=(start+percent/2)*Math.PI/50-Math.PI/2;return {...row,color:colors[i%colors.length],percent,start,labelX:60+46*Math.cos(angle),labelY:60+46*Math.sin(angle)};});
 const percentText=(value:number,digits=1)=>value.toLocaleString('pt-BR',{maximumFractionDigits:digits})+'%';
 return <Card className="home-expense-categories" title="Despesas por categoria" actions={<div className="home-expense-categories__filters"><Input label="Mês / ano" type="month" value={competence} onChange={e=>setSelectedMonth(e.target.value)}/><Button variant="secondary" size="sm" onClick={onOpen}><PieChart size={15}/> Detalhes</Button></div>}>
 <span className="home-expense-categories__criterion">Despesas realizadas · Critério do orçamento</span>
 {status==='loading'?<p className="ui-muted">Carregando categorias…</p>:status==='error'?<p role="status" className="ui-muted">Não foi possível consultar as categorias. Atualize para tentar novamente.</p>:total<=0?<p className="ui-muted">Nenhuma despesa realizada nesta competência.</p>:<div className="home-expense-categories__body">
  <div className="home-expense-categories__donut">
   <svg viewBox="0 0 120 120" role="img" aria-label="Distribuição das despesas realizadas por categoria">
    <circle cx="60" cy="60" r="46" fill="none" stroke="var(--border)" strokeWidth="24"/>
    {slices.map(slice=><circle key={slice.name} cx="60" cy="60" r="46" fill="none" stroke={slice.color} strokeWidth="24" pathLength="100" strokeDasharray={slice.percent+' '+(100-slice.percent)} strokeDashoffset={-slice.start} transform="rotate(-90 60 60)"><title>{slice.name}: {money(slice.amount)} · {percentText(slice.percent)}</title></circle>)}
    <g className="home-expense-categories__slice-labels" aria-hidden="true">{slices.filter(slice=>slice.percent>=5).map(slice=><text key={slice.name} x={slice.labelX} y={slice.labelY} textAnchor="middle" dominantBaseline="central">{percentText(slice.percent,0)}</text>)}</g>
   </svg>
   <div className="home-expense-categories__total"><small>Total realizado</small><strong>{money(total)}</strong></div>
  </div>
  <div className="home-expense-categories__legend" role="table" aria-label="Despesas por categoria, valor e percentual">
   <div className="home-expense-categories__row home-expense-categories__legend-head" role="row"><span role="columnheader">Categoria</span><span role="columnheader">Valor</span><span role="columnheader">%</span></div>
   {slices.map((slice,i)=><div className="home-expense-categories__row" key={slice.name} role="row"><span className="home-expense-categories__name" role="cell" title={slice.name}><i className={`home-expense-categories__swatch--${i%colors.length}`} aria-hidden="true"/><span>{slice.name}</span></span><strong role="cell">{money(slice.amount)}</strong><small role="cell">{percentText(slice.percent)}</small></div>)}
  </div>
 </div>}
 </Card>;
}
