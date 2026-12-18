import { useEffect, useState } from 'react';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import { Card } from '../../../shared/ui/Card';
import { Dialog } from '../../../shared/ui/Dialog';
import { Utensils, Wallet, History } from 'lucide-react';
import { RecentMovementList, sortRecentMovements, type RecentMovement } from './PersonalRecentActivity';

type CardRow = { id: string; name: string; opening_balance: number };
type MovementRow = { id:string; card_id:string; amount:number; direction:'credit'|'debit'; movement_date:string; description:string; created_at:string };
const money=(value:number)=>value.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export function PersonalBenefitOverview({companies,refreshToken=0,hidden=false,desktop=true}:{companies:readonly CompanySummary[];refreshToken?:number;hidden?:boolean;desktop?:boolean}){
 const key=companies.map(c=>c.tenantId+':'+c.id).sort().join(',');
 const [state,setState]=useState<{key:string;cards:CardRow[];movements:MovementRow[];error:boolean;loading:boolean}>({key:'',cards:[],movements:[],error:false,loading:true});
 const [revision,setRevision]=useState(0),[open,setOpen]=useState(false);
 useEffect(()=>{const listener=()=>setRevision(v=>v+1);window.addEventListener('finance-benefit-changed',listener);return()=>window.removeEventListener('finance-benefit-changed',listener);},[]);
 useEffect(()=>{
  let live=true;const db=getSupabaseClient();setOpen(false);
  setState(previous=>({...previous,key, cards:previous.key===key?previous.cards:[],movements:previous.key===key?previous.movements:[],loading:true,error:false}));
  void Promise.all(key.split(',').filter(Boolean).map(async scope=>{
   const [tenantId,companyId]=scope.split(':');
   const cardsResult=await db.from('personal_benefit_cards').select('id,name,opening_balance').eq('tenant_id',tenantId).eq('company_id',companyId).eq('status','active');
   if(cardsResult.error)throw cardsResult.error;
   const cards=(cardsResult.data??[]) as CardRow[],movements:MovementRow[]=[];
   if(cards.length)for(let offset=0;;offset+=500){
    const result=await db.from('personal_benefit_movements').select('id,card_id,amount,direction,movement_date,description,created_at').eq('tenant_id',tenantId).eq('company_id',companyId).order('movement_date',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+499);
    if(result.error)throw result.error;
    const rows=(result.data??[]) as MovementRow[];movements.push(...rows);if(rows.length<500)break;
   }
   return {cards,movements};
  })).then(parts=>{if(live)setState({key,cards:parts.flatMap(p=>p.cards),movements:parts.flatMap(p=>p.movements),error:false,loading:false});}).catch(()=>{if(live)setState({key,cards:[],movements:[],error:true,loading:false});});
  return()=>{live=false;};
 },[key,refreshToken,revision]);
 const cards=state.key===key?state.cards:[],movements=state.key===key?state.movements:[];
 const balances=cards.map(card=>({...card,balance:(Math.round(Number(card.opening_balance)*100)+movements.filter(m=>m.card_id===card.id).reduce((sum,m)=>sum+Math.round(Number(m.amount)*100)*(m.direction==='credit'?1:-1),0))/100}));
 const single=balances.length===1?balances[0]:undefined;
 const names=new Map(cards.map(c=>[c.id,c.name]));
 const recent=sortRecentMovements(movements.filter(m=>names.has(m.card_id)).map((m):RecentMovement=>({id:m.id,date:m.movement_date,description:m.description||'Movimentação',amount:Number(m.amount)*(m.direction==='credit'?1:-1),origin:names.get(m.card_id)??'Benefício',kind:'benefit',createdAt:m.created_at})));
 const display=(value:number)=>hidden?'••••':money(value);
 return <Card className="personal-benefit-summary">
 <div className="section-head"><div><span>BENEFÍCIOS</span><h2>{single?.name??'Saldo de benefícios'}</h2></div></div>
 {state.key!==key||state.loading&&!cards.length?<p className="ui-muted">Carregando benefícios…</p>:state.error?<p className="ui-muted">Não foi possível carregar os benefícios.</p>:balances.length?<>
 {balances.length>1&&<div className="personal-benefit-summary__total"><span>Saldo total</span><strong>{display(balances.reduce((sum,c)=>sum+c.balance,0))}</strong></div>}
 <div className="personal-benefit-summary__list">{balances.map(card=>{const Icon=/\bVR\b|ALIMENTA|REFEI/i.test(card.name)?Utensils:Wallet;return <div className="personal-benefit-summary__item" key={card.id}><span className="personal-benefit-summary__icon"><Icon size={21} strokeWidth={1.8} aria-hidden="true"/></span><span className="personal-benefit-summary__label">{single?'Saldo disponível':card.name}</span><strong className={card.balance<0?'is-negative':''}>{display(card.balance)}</strong></div>;})}</div>
 {desktop?<><div className="personal-subpanel-heading"><h3><History size={17} strokeWidth={1.7}/>Últimas movimentações</h3><button type="button" className="personal-activity-link" disabled={!recent.length} onClick={()=>setOpen(true)}>Ver extrato →</button></div>
 {recent.length?<RecentMovementList rows={recent.slice(0,4)} hidden={hidden}/>:<p className="activity-caption">Nenhuma movimentação do benefício.</p>}</>:<button type="button" className="personal-activity-link personal-mobile-benefit-link" disabled={!recent.length} onClick={()=>setOpen(true)}>Ver extrato →</button>}
 </>:<p className="ui-muted">Nenhum cartão de benefício cadastrado.</p>}
 <Dialog open={open} title={single?'Extrato · '+single.name:'Extrato de benefícios'} onClose={()=>setOpen(false)}><RecentMovementList rows={recent} hidden={hidden}/></Dialog>
 </Card>;
}
