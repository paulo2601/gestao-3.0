import {useEffect,useState} from 'react';
import type {CompanySummary} from '../../platform/domain/AccessContext';
import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import {Button} from '../../../shared/ui/Button';
import {Card} from '../../../shared/ui/Card';
import {Feedback,LoadingState} from '../../../shared/ui/Feedback';
import {loadPersonalMonthlyMovements} from './loadPersonalMonthlyMovements';
import {summarizePersonalBudget} from '../../budget/application/summarizePersonalBudget';
import {sumSavedPersonalBudget,type SavedBudgetPlan} from './personalHomeBudgetModel';
import './personal-home-budget.css';
const money=(v:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v);
type Data={count:number;income:number;expense:number;paidIncome:number|null;paidExpense:number|null};
type State={key:string;data:Data|null;error:string|null;loading:boolean};
async function readPlans(tenantId:string,companyId:string,month:string){
 const client=getSupabaseClient();const plans:SavedBudgetPlan[]=[];
 for(let offset=0;;offset+=500){const {data,error}=await client.from('budget_plans').select('flow_type,planned_amount,category_id,cost_center_id').eq('tenant_id',tenantId).eq('company_id',companyId).eq('competence_month',month+'-01').eq('source_kind','manual').order('id').range(offset,offset+499).returns<SavedBudgetPlan[]>();if(error)throw new Error(error.message);plans.push(...(data??[]));if(!data||data.length<500)break;}
 return sumSavedPersonalBudget(plans);
}
export function PersonalHomeBudgetCard({companies,month,refreshToken,onOpen}:{companies:readonly CompanySummary[];month:string;refreshToken:number;onOpen:(path:string)=>void}){
 const company=companies.find(c=>c.legalName.trim().toLocaleLowerCase('pt-BR')==='gestão pessoal - novo');const tenantId=company?.tenantId,companyId=company?.id;
 const key=(companyId??'')+':'+month;
 const [state,setState]=useState<State>({key:'',data:null,error:null,loading:true});
 useEffect(()=>{let active=true;setState(previous=>({key,data:previous.key===key?previous.data:null,error:null,loading:true}));if(!tenantId||!companyId){setState({key,data:null,error:'Empresa pessoal não disponível.',loading:false});return;}
 void readPlans(tenantId,companyId,month).then(async plans=>{
  if(!active)return;
  setState({key,data:{...plans,paidIncome:null,paidExpense:null},error:null,loading:false});
  if(!plans.count)return;
  try{const [income,expense]=await Promise.all([loadPersonalMonthlyMovements(tenantId,companyId,month,'income'),loadPersonalMonthlyMovements(tenantId,companyId,month,'expense')]);const totals=summarizePersonalBudget(income,expense);if(active)setState({key,data:{...plans,paidIncome:totals.income,paidExpense:totals.expense},error:null,loading:false});}catch{ /* Saved budget remains visible if actuals cannot be loaded. */ }
 }).catch(e=>{if(active)setState(previous=>({key,data:previous.key===key?previous.data:null,error:e instanceof Error?e.message:'Não foi possível consultar o orçamento.',loading:false}));});
 return()=>{active=false;};
 },[tenantId,companyId,month,key,refreshToken]);
 const data=state.key===key?state.data:null;const error=state.key===key?state.error:null;
 const open=()=>onOpen('/orcamento?companyId='+encodeURIComponent(companyId??'')+'&competence='+encodeURIComponent(month));
 const label=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T12:00:00Z'));
 return <Card title="Orçamento do mês" actions={<Button size="sm" onClick={open}>{data?.count?'Ver / editar orçamento':'＋ Definir orçamento'}</Button>}>
  <div className="personal-home-budget"><span className="personal-home-budget__month">{label}</span>
  {error&&<Feedback tone="danger" title="Não foi possível atualizar o orçamento" message={error}/>}
  {!data&&!error?<LoadingState label="Consultando orçamento…"/>:data?.count===0?<p className="ui-muted">Nenhum orçamento criado nesta competência.</p>:data&&<><div className="personal-home-budget__grid">
  <div><small>Receitas orçadas</small><strong>{money(data.income)}</strong><span>Recebido: {data.paidIncome===null?'—':money(data.paidIncome)}</span></div>
  <div><small>Despesas orçadas</small><strong>{money(data.expense)}</strong><span>Pago: {data.paidExpense===null?'—':money(data.paidExpense)}</span></div></div>
  <div className="personal-home-budget__result"><span>Resultado orçado</span><strong className={data.income-data.expense<0?'is-danger':'is-success'}>{money(data.income-data.expense)}</strong></div>
  {data.paidExpense!==null&&data.expense>0&&<><progress max={100} value={Math.min(100,data.paidExpense/data.expense*100)} aria-label="Orçamento de despesas realizado"/><small>{money(data.expense-data.paidExpense)} de saldo no orçamento de despesas</small></>}
  {state.loading&&<small>Atualizando…</small>}</>}
  </div>
 </Card>;
}
