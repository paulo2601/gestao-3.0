import {useEffect,useState} from 'react';
import {ChartNoAxesCombined,CalendarDays,Wallet,Receipt,Scale,TrendingUp,TrendingDown} from 'lucide-react';
import {FinancialMetricCard,financialBalanceTone} from '../../../shared/ui/FinancialMetricCard';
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
  const reload=()=>setRevision(v=>v+1);
  window.addEventListener('finance-data-changed',reload);
  window.addEventListener('focus',reload);
  return()=>{window.removeEventListener('finance-data-changed',reload);window.removeEventListener('focus',reload);};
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
 const tone=financialBalanceTone(result.balance);
 const signed=(v:number)=>v>0?'+'+currency.format(v):currency.format(v);
 return <Card className="personal-annual-balance">
 <h2 className="personal-annual-balance__heading"><ChartNoAxesCombined size={23} aria-hidden="true"/>Saldo do orçamento — {year}</h2>
 <div className="financial-metric-grid">
 <FinancialMetricCard label="Receitas anuais" value={currency.format(result.income)} icon={Wallet} tone="green"/>
 <FinancialMetricCard label="Despesas anuais" value={currency.format(result.expense)} icon={Receipt} tone="red"/>
 <FinancialMetricCard label="Saldo anual" value={signed(result.balance)} icon={Scale} tone={tone}/>
 </div>
 <h3 className="personal-annual-balance__heading"><CalendarDays size={20} aria-hidden="true"/>Média mensal</h3>
 <div className="financial-metric-grid">
 <FinancialMetricCard label="Receita média" value={currency.format(result.monthlyIncome)} icon={TrendingUp} tone="blue"/>
 <FinancialMetricCard label="Despesa média" value={currency.format(result.monthlyExpense)} icon={TrendingDown} tone="orange"/>
 <FinancialMetricCard label="Diferença mensal" value={signed(result.monthlyBalance)} icon={ChartNoAxesCombined} tone={tone}/>
 </div>
 {!result.incomeCount&&<p className="ui-muted">Nenhum orçamento de receita neste ano.</p>}
 {!result.expenseCount&&<p className="ui-muted">Nenhum orçamento de despesa neste ano.</p>}
 </Card>;
}
