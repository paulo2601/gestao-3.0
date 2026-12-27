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
 const status=state.key===key?state.status:'loading';const rows=state.key===key?state.rows:[];const total=rows.reduce((n,r)=>n+r.amount,0);let offset=0;
 return <Card className="home-expense-categories" title="Despesas por categoria" actions={<div className="home-expense-categories__filters"><Input label="Mês / ano" type="month" value={competence} onChange={e=>setSelectedMonth(e.target.value)}/><Button variant="secondary" size="sm" onClick={onOpen}><PieChart size={15}/> Detalhes</Button></div>}>
 <span className="home-expense-categories__criterion">Despesas realizadas · Critério do orçamento</span>
 {status==='loading'?<p className="ui-muted">Carregando categorias…</p>:status==='error'?<p role="status" className="ui-muted">Não foi possível consultar as categorias. Atualize para tentar novamente.</p>:total<=0?<p className="ui-muted">Nenhuma despesa realizada nesta competência.</p>:<div className="home-expense-categories__body"><div className="home-expense-categories__donut"><svg viewBox="0 0 120 120" role="img" aria-label="Distribuição das despesas realizadas por categoria"><circle cx="60" cy="60" r="49" fill="none" stroke="var(--border)" strokeWidth="18"/>{rows.map((r,i)=>{const percent=r.amount/total*100;const start=offset;offset+=percent;return <circle key={r.name} cx="60" cy="60" r="49" fill="none" stroke={colors[i%colors.length]} strokeWidth="18" pathLength="100" strokeDasharray={percent+' '+(100-percent)} strokeDashoffset={-start} transform="rotate(-90 60 60)"><title>{r.name}: {money(r.amount)}</title></circle>;})}</svg><div className="home-expense-categories__total"><small>Total realizado</small><strong>{money(total)}</strong></div></div><div className="home-expense-categories__legend">{rows.map((r,i)=><div className="home-expense-categories__row" key={r.name}><i className={`home-expense-categories__swatch--${i%colors.length}`} aria-hidden="true"/><span>{r.name}</span><div><strong>{money(r.amount)}</strong><small>{(r.amount/total*100).toLocaleString('pt-BR',{maximumFractionDigits:1})}%</small></div></div>)}</div></div>}
 </Card>;
}
