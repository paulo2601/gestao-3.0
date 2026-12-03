import {useState} from 'react';
import type {CompanySummary} from '../../platform/domain/AccessContext';
import {Card} from '../../../shared/ui/Card';
import {Select} from '../../../shared/ui/Select';
import {Feedback,LoadingState} from '../../../shared/ui/Feedback';
import {CompanyBudgetPanel} from './CompanyBudgetPanel';
import {useCompanyBudget} from './useCompanyBudget';
import './company-budget-layout.css';
const months=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez','Todos'];
export function CompanyBudgetHomeCard({companies,month,refreshToken,onOpen}:{companies:readonly CompanySummary[];month:string;refreshToken:number;onOpen:(path:string)=>void}){
 const [companyId,setCompanyId]=useState(''),[selectedPeriod,setPeriod]=useState(month);const current=Number(month.slice(0,4));const years=month.slice(5,7)==='12'?[current,current+1]:[current];const period=years.includes(Number(selectedPeriod.slice(0,4)))?selectedPeriod:month;const year=Number(period.slice(0,4));const company=companies.find(c=>c.id===companyId)??companies.find(c=>c.legalName.toLowerCase().includes('cr engenharia'))??companies[0];
 const {data,error}=useCompanyBudget(company?.tenantId??'',company?.id??'',period,'',refreshToken);
 if(!company)return null;const annual=period.endsWith('-all');
 return <Card title="Orçamento financeiro"><div className="personal-home-budget company-budget-panel"><Select label="Empresa" value={company.id} options={companies.map(c=>({value:c.id,label:c.tradeName||c.legalName}))} onChange={e=>setCompanyId(e.target.value)}/><div className="personal-home-budget__years">{years.map(y=><button type="button" key={y} aria-pressed={year===y} onClick={()=>setPeriod(y===current?month:y+'-01')}>{y}</button>)}</div><div className="personal-home-budget__months">{months.map((label,i)=>{const value=year+'-'+(i===12?'all':String(i+1).padStart(2,'0'));return <button type="button" key={label} aria-pressed={period===value} onClick={()=>setPeriod(value)}>{label}</button>;})}</div><span className="personal-home-budget__month">{annual?year+' — Ano inteiro':new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(period+'-01T12:00:00Z'))}</span>{error?<Feedback tone="danger" title="Orçamento indisponível" message={error}/>:data?<CompanyBudgetPanel key={company.id+period} data={data} tenantId={company.tenantId} companyId={company.id} month={period} centerId="" view="home" onOpen={()=>onOpen('/orcamento?companyId='+encodeURIComponent(company.id)+'&competence='+(annual?year+'-01':period)+'&mode='+(annual?'year':'edit'))}/>:<LoadingState label="Consultando orçamento…"/>}</div></Card>;
}
