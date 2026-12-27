import {useEffect,useState} from 'react';
import {PieChart} from 'lucide-react';
import type {CompanySummary} from '../../platform/domain/AccessContext';
import {Card} from '../../../shared/ui/Card';
import {Button} from '../../../shared/ui/Button';
import {Input} from '../../../shared/ui/Input';
import {Dialog} from '../../../shared/ui/Dialog';
import {useScreenRefreshRevision} from '../../../shared/ui/screenRefresh';
import {loadBudgetView} from '../infrastructure/companyBudgetViewRepository';
import {groups,money,type Movement} from '../application/companyBudgetViewModel';
const colors=['#2563eb','#16a34a','#ea580c','#7c3aed','#0891b2','#ca8a04','#db2777','#64748b','#0f766e','#9333ea'] as const;
type CategoryMovement=Movement&{companyId:string};
type Slice={name:string;amount:number;movements:CategoryMovement[]};
const dateLabel=(date:string)=>date.slice(0,10).split('-').reverse().join('/');
export function HomeExpenseCategories({companies,month,refreshToken,onOpen}:{companies:readonly CompanySummary[];month:string;refreshToken:number;onOpen:()=>void}){
 const scope=JSON.stringify(companies.map(c=>({tenantId:c.tenantId,id:c.id})));
 const [state,setState]=useState<{key:string;status:'loading'|'ready'|'error';rows:Slice[]}>({key:'',status:'loading',rows:[]});
 const [selectedMonth,setSelectedMonth]=useState('');
 const competence=selectedMonth||month;
 const screenRevision=useScreenRefreshRevision();
 const selectionScope=scope+'|'+competence;
 const [selectedCategory,setSelectedCategory]=useState<{scope:string;name:string}|null>(null);
 const key=selectionScope+'|'+refreshToken+'|'+screenRevision;
 useEffect(()=>{let cancelled=false;const selected=JSON.parse(scope) as {tenantId:string;id:string}[];setState({key,status:'loading',rows:[]});
 void Promise.all(selected.map(c=>loadBudgetView(c.tenantId,c.id,competence))).then(results=>{if(cancelled)return;const totals=new Map<string,Slice>();for(const [index,data] of results.entries()){const companyId=selected[index]?.id;if(!companyId)continue;for(const g of groups(data,'expense',false)){if(g.realized<=0)continue;const current=totals.get(g.name)??{name:g.name,amount:0,movements:[]};current.amount+=g.realized;current.movements.push(...g.rows.filter(row=>row.realized!==0).map(row=>({...row,companyId})));totals.set(g.name,current);}}const rows=[...totals.values()].sort((a,b)=>b.amount-a.amount);setState({key,status:'ready',rows});}).catch(()=>{if(!cancelled)setState({key,status:'error',rows:[]});});return()=>{cancelled=true;};},[scope,competence,key]);
 const status=state.key===key?state.status:'loading';const rows=state.key===key?state.rows:[];const total=rows.reduce((n,r)=>n+r.amount,0);
 let offset=0;
 const slices=rows.map((row,i)=>{const percent=total>0?row.amount/total*100:0;const start=offset;offset+=percent;const angle=(start+percent/2)*Math.PI/50-Math.PI/2;return {...row,color:colors[i%colors.length],percent,start,labelX:60+46*Math.cos(angle),labelY:60+46*Math.sin(angle)};});
 const percentText=(value:number,digits=1)=>value.toLocaleString('pt-BR',{maximumFractionDigits:digits})+'%';
 const detailOpen=selectedCategory?.scope===selectionScope;
 const detail=detailOpen?rows.find(row=>row.name===selectedCategory.name):undefined;
 const detailRows=[...(detail?.movements??[])].sort((a,b)=>b.date.localeCompare(a.date)||a.description.localeCompare(b.description,'pt-BR'));
 const openCategory=(name:string)=>setSelectedCategory({scope:selectionScope,name});
 return <><Card className="home-expense-categories" title="Despesas por categoria" actions={<div className="home-expense-categories__filters"><Input label="Mês / ano" type="month" value={competence} onChange={e=>setSelectedMonth(e.target.value)}/><Button variant="secondary" size="sm" onClick={onOpen}><PieChart size={15}/> Detalhes</Button></div>}>
 {status==='loading'?<p className="ui-muted">Carregando categorias…</p>:status==='error'?<p role="status" className="ui-muted">Não foi possível consultar as categorias. Atualize para tentar novamente.</p>:total<=0?<p className="ui-muted">Nenhuma despesa realizada nesta competência.</p>:<div className="home-expense-categories__body">
  <div className="home-expense-categories__donut">
   <svg viewBox="0 0 120 120" role="img" aria-label="Distribuição das despesas realizadas por categoria">
    <circle cx="60" cy="60" r="46" fill="none" stroke="var(--border)" strokeWidth="24"/>
    {slices.map(slice=><circle key={slice.name} className="home-expense-categories__slice" onClick={()=>openCategory(slice.name)} cx="60" cy="60" r="46" fill="none" stroke={slice.color} strokeWidth="24" pathLength="100" strokeDasharray={slice.percent+' '+(100-slice.percent)} strokeDashoffset={-slice.start} transform="rotate(-90 60 60)"><title>{slice.name}: {money(slice.amount)} · {percentText(slice.percent)}</title></circle>)}
    <g className="home-expense-categories__slice-labels" aria-hidden="true">{slices.filter(slice=>slice.percent>=5).map(slice=><text key={slice.name} x={slice.labelX} y={slice.labelY} textAnchor="middle" dominantBaseline="central">{percentText(slice.percent,0)}</text>)}</g>
   </svg>
   <div className="home-expense-categories__total"><small>Total realizado</small><strong>{money(total)}</strong></div>
  </div>
  <div className="home-expense-categories__legend" aria-label="Despesas por categoria, valor e percentual">
   {slices.map((slice,i)=><Button variant="tertiary" className="home-expense-categories__row" key={slice.name} onClick={()=>openCategory(slice.name)} title={slice.name} aria-label={`Ver lançamentos de ${slice.name}: ${money(slice.amount)}, ${percentText(slice.percent)}`}><span className="home-expense-categories__name"><i className={`home-expense-categories__swatch--${i%colors.length}`} aria-hidden="true"/><span>{slice.name}</span></span><strong>{money(slice.amount)}</strong><small>{percentText(slice.percent)}</small></Button>)}
  </div>
 </div>}
 </Card>
 <Dialog open={detailOpen} title={selectedCategory?.name??'Despesas por categoria'} description={`Competência ${competence.slice(5)}/${competence.slice(0,4)} · ${companies.length===1?(companies[0]?.tradeName||companies[0]?.legalName||'Empresa selecionada'):'Empresas selecionadas'}`} onClose={()=>setSelectedCategory(null)} variant="expense-category-detail">
  {status==='loading'?<p role="status">Atualizando lançamentos…</p>:status==='error'?<p role="alert">Não foi possível consultar os lançamentos. Use Atualizar.</p>:!detail?<p>Nenhuma despesa realizada nesta categoria.</p>:<div className="expense-category-detail">
   <div className="expense-category-detail__total"><span>Total realizado · {detailRows.length} lançamentos</span><strong>{money(detail.amount)}</strong></div>
   <p className="ui-muted">Valores conforme a competência do gráfico. Compras no cartão são realizadas pelo critério do orçamento, mesmo que a fatura ainda não esteja paga.</p>
   <div className="expense-category-detail__list">{detailRows.map(row=><div className="expense-category-detail__row" key={row.companyId+'|'+row.id}><div><strong>{row.description}</strong><small>{dateLabel(row.date)} · {companies.find(c=>c.id===row.companyId)?.tradeName||companies.find(c=>c.id===row.companyId)?.legalName||'Empresa selecionada'}</small><small>{row.method}</small></div><div><strong>{money(row.realized)}</strong><small>{row.source==='card_installment'?'Compra no cartão':row.pending>0?'Pago parcialmente':'Pago'}</small></div></div>)}</div>
  </div>}
 </Dialog></>;
}
