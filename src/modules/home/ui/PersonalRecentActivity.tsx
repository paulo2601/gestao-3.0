import {useEffect,useState} from 'react';
import {ArrowDownLeft,ArrowUpRight,CreditCard,Utensils,History,ChartNoAxesCombined} from 'lucide-react';
import type {CompanySummary} from '../../platform/domain/AccessContext';
import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import {Dialog} from '../../../shared/ui/Dialog';
import type {HomeBalanceMovement} from './useHomeOverview';
import './personal-dashboard-activity.css';
export type RecentMovement={id:string;date:string;description:string;amount:number;origin:string;kind:'bank'|'card'|'benefit';createdAt:string};
const money=(v:number)=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const dateLabel=(v:string)=>v.split('-').reverse().join('/');
const localDate=(d:Date)=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
export function sortRecentMovements(rows:readonly RecentMovement[]){return [...rows].sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt)||b.id.localeCompare(a.id));}
export function RecentMovementList({rows,hidden=false}:{rows:readonly RecentMovement[];hidden?:boolean}){
 return <div className="personal-activity-list">{rows.map(r=>{const Icon=r.kind==='benefit'?Utensils:r.kind==='card'?CreditCard:r.amount>=0?ArrowDownLeft:ArrowUpRight;return <div className="personal-activity-row" key={r.kind+':'+r.id}><span className={'personal-activity-icon '+(r.amount>=0?'activity-in':'activity-out')}><Icon size={16} strokeWidth={1.7} aria-hidden="true"/></span><span className="personal-activity-copy"><span title={r.description}>{r.description}</span><small>{dateLabel(r.date)} · {r.origin}</small></span><strong className={r.amount>=0?'activity-in':'activity-out'}>{hidden?'••••':(r.amount>=0?'+ ':'− ')+money(Math.abs(r.amount))}</strong></div>;})}</div>;
}
export function PersonalRecentActivity({companies,refreshToken,movements,hidden}:{companies:readonly CompanySummary[];refreshToken:number;movements:readonly HomeBalanceMovement[];hidden:boolean}){
 const scopeKey=companies.map(c=>c.tenantId+':'+c.id).sort().join(',');
 const [state,setState]=useState<{key:string;rows:RecentMovement[];error:boolean;loading:boolean}>({key:'',rows:[],error:false,loading:true});
 const [open,setOpen]=useState(false);
 const [benefitRevision,setBenefitRevision]=useState(0);
 useEffect(()=>{const listener=()=>setBenefitRevision(v=>v+1);window.addEventListener('finance-benefit-changed',listener);return()=>window.removeEventListener('finance-benefit-changed',listener);},[]);
 useEffect(()=>setOpen(false),[scopeKey]);
 useEffect(()=>{let live=true;const db=getSupabaseClient();const today=localDate(new Date());
 const scopes=scopeKey.split(',').filter(Boolean).map(k=>k.split(':'));
 setState({key:scopeKey,rows:[],error:false,loading:true});
 void Promise.all(scopes.map(async ([tenantId,companyId])=>{
 const [banks,cards,benefits,accounts,cardNames,benefitNames]=await Promise.all([
 db.from('financial_account_movements').select('id,movement_on,created_at,description,amount,direction,account_id').eq('tenant_id',tenantId).eq('company_id',companyId).lte('movement_on',today).order('movement_on',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(30),
 db.from('card_transactions').select('id,purchase_date,created_at,description,total_amount,card_id').eq('tenant_id',tenantId).eq('company_id',companyId).lte('purchase_date',today).order('purchase_date',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(30),
 db.from('personal_benefit_movements').select('id,movement_date,created_at,description,amount,direction,card_id').eq('tenant_id',tenantId).eq('company_id',companyId).lte('movement_date',today).order('movement_date',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(30),
 db.from('financial_accounts').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId),
 db.from('credit_cards').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId),
 db.from('personal_benefit_cards').select('id,name').eq('tenant_id',tenantId).eq('company_id',companyId)]);
 if([banks,cards,benefits,accounts,cardNames,benefitNames].some(r=>r.error))throw Error('Histórico indisponível');
 const names=(rows:{id:string;name:string}[]|null)=>new Map((rows??[]).map(r=>[r.id,r.name]));
 const a=names(accounts.data),c=names(cardNames.data),b=names(benefitNames.data);
 const result:RecentMovement[]=[
 ...(banks.data??[]).map(r=>({id:r.id,date:r.movement_on,description:r.description||'Movimentação bancária',amount:Number(r.amount)*(r.direction==='inflow'?1:-1),origin:a.get(r.account_id)||'Conta bancária',kind:'bank' as const,createdAt:r.created_at})),
 ...(cards.data??[]).map(r=>({id:r.id,date:r.purchase_date,description:r.description,amount:-Number(r.total_amount),origin:'Compra · '+(c.get(r.card_id)||'Cartão'),kind:'card' as const,createdAt:r.created_at})),
 ...(benefits.data??[]).map(r=>({id:r.id,date:r.movement_date,description:r.description,amount:Number(r.amount)*(r.direction==='credit'?1:-1),origin:b.get(r.card_id)||'Benefício',kind:'benefit' as const,createdAt:r.created_at}))];
 return result;
 })).then(rows=>{if(live)setState({key:scopeKey,rows:sortRecentMovements(rows.flat()).slice(0,30),error:false,loading:false});}).catch(()=>{if(live)setState({key:scopeKey,rows:[],error:true,loading:false});});
 return()=>{live=false;};
 },[scopeKey,refreshToken,benefitRevision]);
 const rows=state.key===scopeKey?state.rows:[];
 const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);const date=localDate(d);const day=movements.filter(m=>m.movementOn===date);return {date,income:day.reduce((s,m)=>s+Math.max(0,m.signedAmount),0),expense:day.reduce((s,m)=>s+Math.max(0,-m.signedAmount),0)};});
 const max=Math.max(1,...days.flatMap(d=>[d.income,d.expense]));
 return <div className="personal-dashboard-extras">
 <section className="personal-dashboard-subpanel"><h3><ChartNoAxesCombined size={17} strokeWidth={1.7}/>Entradas × saídas · 7 dias</h3><div className="personal-week-chart" aria-label="Movimentações bancárias dos últimos sete dias">{days.map(d=><div className="personal-week-day" key={d.date}><div className="personal-week-bars"><span className="week-in" style={{height:(d.income/max*100)+'%'}} title={hidden?'Entradas ocultas':money(d.income)}/><span className="week-out" style={{height:(d.expense/max*100)+'%'}} title={hidden?'Saídas ocultas':money(d.expense)}/></div><small>{d.date.slice(8)+'/'+d.date.slice(5,7)}</small></div>)}</div><div className="personal-week-legend"><span>Entradas</span><span>Saídas</span></div><small className="activity-caption">Contas bancárias · movimentações realizadas</small></section>
 <section className="personal-dashboard-subpanel"><div className="personal-subpanel-heading"><h3><History size={17} strokeWidth={1.7}/>Últimas movimentações</h3><button type="button" className="personal-activity-link" onClick={()=>setOpen(true)} disabled={!rows.length}>Ver mais →</button></div>{state.key!==scopeKey||state.loading?<p className="activity-caption">Carregando…</p>:state.error?<p className="activity-caption">Histórico indisponível.</p>:rows.length?<RecentMovementList rows={rows.slice(0,4)} hidden={hidden}/>:<p className="activity-caption">Nenhuma movimentação registrada.</p>}</section>
 <Dialog open={open} title="Últimas movimentações gerais" description="Até 30 registros recentes de bancos, cartões e benefícios. Valores não somados entre si." onClose={()=>setOpen(false)}><RecentMovementList rows={rows} hidden={hidden}/></Dialog>
 </div>;
}
