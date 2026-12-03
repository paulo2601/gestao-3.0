import {useState} from 'react';
import {useNavigate,useSearchParams} from 'react-router-dom';
import type {CompanySummary} from '../../platform/domain/AccessContext';
import {Button} from '../../../shared/ui/Button';
import {Select} from '../../../shared/ui/Select';
import {Feedback,LoadingState} from '../../../shared/ui/Feedback';
import {CompanyBudgetPanel} from './CompanyBudgetPanel';
import {EnterpriseBudgetAssistant} from './EnterpriseBudgetAssistant';
import {BudgetYearSummary} from './BudgetYearSummary';
import {groups,sum} from '../application/companyBudgetViewModel';
import {useCompanyBudget} from './useCompanyBudget';
import './company-budget-layout.css';
const months='Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ');
const localMonth=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};
export function CompanyBudgetPage({companies,initialCompanyId}:{companies:readonly CompanySummary[];initialCompanyId?:string|undefined}){
 const [params]=useSearchParams(),navigate=useNavigate();
 const [companyId,setCompanyId]=useState(params.get('companyId')??initialCompanyId??''),[month,setMonth]=useState(/^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('competence')??'')?params.get('competence')!:localMonth()),[center,setCenter]=useState(params.get('costCenterId')??''),[tab,setTab]=useState<'summary'|'categories'|'commitments'|'year'>(params.get('mode')==='year'?'year':params.get('mode')==='edit'?'categories':'summary'),[revision,setRevision]=useState(0);
 const company=companies.find(c=>c.id===companyId)??companies.find(c=>c.legalName.toLowerCase().includes('cr engenharia'))??companies[0];const year=Number(month.slice(0,4)),selected=Number(month.slice(5,7));
 const {data,error}=useCompanyBudget(company?.tenantId??'',company?.id??'',tab==='year'?year+'-all':month,center,revision);
 if(!company)return <p>Empresa não disponível.</p>;
 const refresh=()=>{setRevision(v=>v+1);window.dispatchEvent(new Event('finance-data-changed'));};
 const advanced=()=>{void navigate('/orcamento?mode=advanced&companyId='+encodeURIComponent(company.id)+'&competence='+month+'&costCenterId='+encodeURIComponent(center));};
 return <section className="company-budget-workspace"><h1>Orçamento financeiro</h1><div className="company-budget-selectors"><Select label="Empresa" value={company.id} options={companies.map(c=>({value:c.id,label:c.tradeName||c.legalName}))} onChange={e=>{setCompanyId(e.target.value);setCenter('');}}/><Select label="Obra / centro de custo" value={center} options={[{value:'',label:'Todos / geral'},...(data?.centers??[]).map(c=>({value:c.id,label:c.name}))]} onChange={e=>setCenter(e.target.value)}/><Select label="Mês" value={String(selected)} options={months.map((m,i)=>({value:String(i+1),label:m}))} onChange={e=>setMonth(year+'-'+e.target.value.padStart(2,'0'))}/><Select label="Ano" value={String(year)} options={Array.from(new Set([...Array.from({length:41},(_,i)=>new Date().getFullYear()-10+i),year])).sort((a,b)=>a-b).map(y=>({value:String(y),label:String(y)}))} onChange={e=>setMonth(e.target.value+'-'+month.slice(5))}/></div><nav className="company-budget-tabs" aria-label="Visões do orçamento">{([['summary','Resumo'],['categories','Categorias'],['commitments','Compromissos'],['year','Ano']] as const).map(([key,label])=><button key={key} type="button" aria-pressed={tab===key} onClick={()=>setTab(key)}>{label}</button>)}</nav>
 {error?<Feedback tone="danger" title="Orçamento indisponível" message={error}/>:!data?<LoadingState label="Consultando orçamento…"/>:tab==='year'?<BudgetYearSummary items={months.map((label,i)=>{const m=year+'-'+String(i+1).padStart(2,'0')+'-01';const monthly={...data,plans:data.plans.filter(p=>p.competence_month===m),movements:data.movements.filter(r=>r.month===m)};const inc=groups(monthly,'income',false),exp=groups(monthly,'expense',false);return {month:i+1,label,plannedIncome:sum(inc,'budget')/100,actualIncome:sum(inc,'realized')/100,plannedExpense:sum(exp,'budget')/100,actualExpense:sum(exp,'realized')/100};})} currentMonth={selected} onSelect={m=>{setMonth(year+'-'+String(m).padStart(2,'0'));setTab('categories');}}/>:<CompanyBudgetPanel key={company.id+month+center+tab} data={data} tenantId={company.tenantId} companyId={company.id} month={month} centerId={center} view={tab} onChanged={refresh} onManage={advanced}/>}
 {tab==='summary'&&<><EnterpriseBudgetAssistant key={company.id+month+center} tenantId={company.tenantId} companyId={company.id} competence={month} costCenterId={center} onChanged={refresh}/><Button variant="secondary" onClick={()=>setTab('commitments')}>Consultar compromissos</Button><Button variant="secondary" onClick={()=>setTab('categories')}>Ajustar orçamento por categoria</Button></>}
 <Button variant="secondary" onClick={advanced}>Planejamento empresarial avançado · metas, margens e retenções</Button></section>;
}
