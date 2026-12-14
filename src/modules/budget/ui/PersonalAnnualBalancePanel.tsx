import {useEffect,useState} from 'react';
import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import {Card} from '../../../shared/ui/Card';
import {Button} from '../../../shared/ui/Button';
import {Feedback,LoadingState} from '../../../shared/ui/Feedback';
import {currency,type CategoryRow,type PlanRow} from './budgetWorkspaceModel';
import {personalAnnualBalance} from './personalAnnualBalance';
import './personal-annual-balance.css';

export function PersonalAnnualBalancePanel({tenantId,companyId,year,categories}:{tenantId:string;companyId:string;year:number;categories:CategoryRow[]}){
 const key=[tenantId,companyId,year].join('|');
 const [snapshot,setSnapshot]=useState<{key:string;rows:PlanRow[]}|null>(null);
 const [failure,setFailure]=useState<{key:string;message:string}|null>(null);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
  let live=true;
  const reload=()=>setRevision(v=>v+1);
  window.addEventListener('finance-data-changed',reload);
  window.addEventListener('focus',reload);
  return()=>{live=false;window.removeEventListener('finance-data-changed',reload);window.removeEventListener('focus',reload);void live;};
 },[]);
 useEffect(()=>{
  let live=true;setSnapshot(null);setFailure(null);
  if(!tenantId||!companyId)return;
  void(async()=>{
   const rows:PlanRow[]=[];const db=getSupabaseClient();
   for(let offset=0;;offset+=500){
    const result=await db.from('budget_plans').select('id,category_id,cost_center_id,planned_amount,flow_type,notes,competence_month')
    .eq('tenant_id',tenantId).eq('company_id',companyId).eq('source_kind','manual')
    .gte('competence_month',year+'-01-01').lt('competence_month',(year+1)+'-01-01').order('id').range(offset,offset+499);
    if(result.error)throw new Error(result.error.message);
    const page=(result.data??[]) as PlanRow[];rows.push(...page);if(page.length<500)break;
   }
   if(live)setSnapshot({key,rows});
  })().catch(e=>{if(live)setFailure({key,message:e instanceof Error?e.message:'Falha ao consultar orçamento anual.'});});
  return()=>{live=false;};
 },[key,tenantId,companyId,year,revision]);
 if(failure?.key===key)return <Card><Feedback tone="danger" title="Saldo anual indisponível" message={failure.message}/><Button variant="secondary" onClick={()=>setRevision(v=>v+1)}>Tentar novamente</Button></Card>;
 if(snapshot?.key!==key)return <LoadingState label="Carregando saldo anual…"/>;
 const result=personalAnnualBalance(snapshot.rows,categories,year,companyId);
 const tone=result.balance<0?'negative':result.balance>0?'positive':'neutral';
 const signed=(v:number)=>v>0?'+'+currency.format(v):currency.format(v);
 return <Card className="personal-annual-balance" title={`Resumo anual (Saldo) · ${year}`} description="Comparativo de receitas e despesas orçadas de janeiro a dezembro.">
 <div className="personal-annual-balance__grid">
 <div><small>Receitas anuais programadas</small><strong className="is-positive">{currency.format(result.income)}</strong></div>
 <div><small>Despesas anuais programadas</small><strong>{currency.format(result.expense)}</strong></div>
 <div className={`is-${tone}`}><small>Saldo anual projetado</small><strong>{signed(result.balance)}</strong></div>
 </div>
 <h3>Média mensal</h3>
 <div className="personal-annual-balance__grid personal-annual-balance__grid--monthly">
 <div><small>Receita média mensal</small><strong className="is-positive">{currency.format(result.monthlyIncome)}</strong></div>
 <div><small>Despesa média mensal</small><strong>{currency.format(result.monthlyExpense)}</strong></div>
 <div className={`is-${tone}`}><small>Diferença mensal</small><strong>{signed(result.monthlyBalance)}</strong></div>
 </div>
 <p className={`personal-annual-balance__message is-${tone}`} role="status">{result.balance>0?'Mantendo os valores orçados, haverá sobra anual projetada de '+currency.format(result.balance)+'.':result.balance<0?'Mantendo os valores orçados, haverá déficit anual projetado de '+currency.format(-result.balance)+'.':'O orçamento anual está equilibrado.'}</p>
 {!result.incomeCount&&<p className="ui-muted">Nenhuma previsão de receita cadastrada no orçamento deste ano. Preencha a aba Receitas para calcular a sobra planejada.</p>}
 {!result.expenseCount&&<p className="ui-muted">Nenhuma previsão de despesa cadastrada no orçamento deste ano.</p>}
 <p className="ui-muted">As médias consideram os 12 meses do ano. Apenas valores cadastrados no orçamento; saldo bancário, lançamentos financeiros e limites não são somados novamente.</p>
 </Card>;
}
