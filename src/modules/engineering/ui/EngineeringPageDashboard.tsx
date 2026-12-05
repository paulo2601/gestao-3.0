import { useState } from 'react';
import { Building2, ChartNoAxesCombined, CheckCircle2, Coins, Handshake, HardHat, Layers3, Percent } from 'lucide-react';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import type { EngineeringOverview } from '../domain/overview';
import { EngineeringPage } from './EngineeringPage';
import './engineering-dashboard.css';
import './engineering-form-standard.css';

interface Props { companies: readonly CompanySummary[]; initialCompanyId?: string; }
type View = 'general'|'company'|'work';
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const decimal=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
const compact=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:1});
const months=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
const short=(value:number)=>value===0?'0':Math.abs(value)>=1000000?compact.format(value/1000000)+' mi':Math.abs(value)>=1000?compact.format(value/1000)+' mil':compact.format(value);
const workKey=(contract:EngineeringOverview['contracts'][number])=>contract.workId??contract.contractId;
const approved=(status:string)=>status==='approved'||status==='closed';
function period(value:string){const match=/^(\d{4})-(0[1-9]|1[0-2])(?:-|$)/.exec(value);return match?{year:Number(match[1]),month:Number(match[2])}:null;}
function ceiling(value:number){if(value<=0)return 1;const power=10**Math.floor(Math.log10(value));const scale=value/power;return (scale<=1?1:scale<=2?2:scale<=2.5?2.5:scale<=5?5:10)*power;}

function EvolutionChart({measurements,year}:{measurements:EngineeringOverview['measurements'];year:number}){
 const values=months.map((_,index)=>Math.round(measurements.reduce((sum,m)=>{const p=period(m.competence);return p?.year===year&&p.month===index+1?sum+m.grossAmount:sum;},0)*100)/100);
 const recorded=measurements.flatMap(m=>{const p=period(m.competence);return p&&p.year===year?[p]:[];});
 const first=Math.min(...recorded.map(p=>p.month-1)),last=Math.max(...recorded.map(p=>p.month-1));
 if(!recorded.length)return <div className="eng-dash-empty">Nenhuma medição fechada ou aprovada em {year} para este filtro.</div>;
 const series=values.map((value,index)=>({value,label:months[index]??'',cumulative:values.slice(0,index+1).reduce((sum,n)=>sum+n,0)})).slice(first,last+1);
 const maxBar=ceiling(Math.max(0,...values)),maxLine=ceiling(Math.max(0,...series.map(p=>p.cumulative)));
 const W=900,H=288,left=72,right=76,top=28,bottom=36,plotW=W-left-right,plotH=H-top-bottom,base=top+plotH,step=plotW/series.length;
 const x=(i:number)=>left+step*(i+.5),barY=(n:number)=>base-Math.max(0,n)/maxBar*plotH,lineY=(n:number)=>base-Math.max(0,n)/maxLine*plotH;
 const points=series.map((p,i)=>x(i)+','+lineY(p.cumulative)).join(' ');
 return <div className="eng-dash-chart-scroll"><svg className="eng-dash-chart" viewBox={'0 0 '+W+' '+H} role="img" aria-label={'Evolução mensal bruta e acumulada de '+year}>
  <defs><linearGradient id="eng-dash-bar-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#1765f2"/><stop offset="100%" stopColor="#0647c8"/></linearGradient></defs>
  {Array.from({length:6},(_,i)=>{const y=top+i*plotH/5;return <g key={i}><line x1={left} x2={W-right} y1={y} y2={y} className="eng-dash-gridline"/><text x={left-9} y={y+4} textAnchor="end" className="eng-dash-axis">R$ {short(maxBar*(5-i)/5)}</text><text x={W-right+9} y={y+4} className="eng-dash-axis">R$ {short(maxLine*(5-i)/5)}</text></g>;})}
  {series.map((p,i)=>{const y=barY(p.value),w=Math.min(step*.76,70);return <g key={p.label}><title>{p.label}: {currency.format(p.value)} · Acumulado: {currency.format(p.cumulative)}</title><rect x={x(i)-w/2} y={y} width={w} height={Math.max(0,base-y)} rx={4} fill="url(#eng-dash-bar-fill)"/><text x={x(i)} y={Math.max(13,y-7)} textAnchor="middle" className="eng-dash-bar-label">{short(p.value)}</text><text x={x(i)} y={base+23} textAnchor="middle" className="eng-dash-month">{p.label}</text></g>;})}
  <polyline points={points} fill="none" stroke="#08a34a" strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round"/>
  {series.map((p,i)=><circle key={p.label} cx={x(i)} cy={lineY(p.cumulative)} r={4.5} fill="#08a34a" stroke="white" strokeWidth={1.4}><title>{p.label}: {currency.format(p.cumulative)}</title></circle>)}
 </svg><div className="eng-dash-chart-total">Bruto acumulado no ano <strong>{currency.format(values.reduce((sum,n)=>sum+n,0))}</strong><span>Inclui serviços avulsos das medições.</span></div></div>;
}

function Dashboard({data,companies}:{data:EngineeringOverview;companies:readonly CompanySummary[]}){
 const [view,setView]=useState<View>('general');
 const [companyId,setCompanyId]=useState('');
 const [selectedWork,setSelectedWork]=useState('');
 const [year,setYear]=useState(new Date().getFullYear());
 const availableCompanies=companies.filter(c=>data.contracts.some(k=>k.companyId===c.id)||data.provisionals.some(p=>p.companyId===c.id));
 const effectiveCompany=availableCompanies.some(c=>c.id===companyId)?companyId:availableCompanies[0]?.id??'';
 const workOptions=[...new Map(data.contracts.map(c=>[workKey(c),{id:workKey(c),name:c.workName}])).values()];
 const effectiveWork=workOptions.some(w=>w.id===selectedWork)?selectedWork:workOptions[0]?.id??'';
 const contracts=data.contracts.filter(c=>view==='general'||(view==='company'?c.companyId===effectiveCompany:workKey(c)===effectiveWork));
 const ids=new Set(contracts.map(c=>c.contractId));
 const measurements=data.measurements.filter(m=>approved(m.status)&&(view==='general'||(view==='company'?m.companyId===effectiveCompany:!!m.contractId&&ids.has(m.contractId))));
 const years=[...new Set([new Date().getFullYear(),...data.measurements.flatMap(m=>{const p=period(m.competence);return p?[p.year]:[];})])].sort((a,b)=>b-a);
 const contracted=contracts.reduce((sum,c)=>sum+c.updatedContractValue,0),measured=contracts.reduce((sum,c)=>sum+c.measuredNet,0),balance=contracts.reduce((sum,c)=>sum+c.grossBalance,0);
 const percent=contracted>0?measured/contracted*100:0,progress=Math.max(0,Math.min(100,percent));
 const provisionals=data.provisionals.filter(p=>view==='general'||(view==='company'?p.companyId===effectiveCompany:p.workId===effectiveWork));
 const works=new Set(contracts.map(workKey)).size,active=new Set(contracts.filter(c=>c.status==='active').map(workKey)).size,completed=new Set(contracts.filter(c=>c.status==='completed').map(workKey)).size;
 const negotiating=provisionals.filter(p=>p.status==='draft'||p.status==='negotiation').length+contracts.filter(c=>c.status==='draft'||c.status==='negotiation').length;
 const metrics=[{name:'Contratado',value:currency.format(contracted),icon:Handshake,tone:'blue'},{name:'Medido contratual',value:currency.format(measured),icon:Layers3,tone:'green'},{name:'Saldo contratual',value:currency.format(balance),icon:Coins,tone:'amber'},{name:'Avanço financeiro',value:decimal.format(percent)+'%',icon:Percent,tone:'indigo'}];
 const statuses=[{name:works===1?'Obra':'Obras',value:works,icon:Building2,tone:'blue'},{name:'Em execução',value:active,icon:HardHat,tone:'green'},{name:'Em negociação',value:negotiating,icon:Handshake,tone:'amber'},{name:'Concluídas',value:completed,icon:CheckCircle2,tone:'green'}];
 return <section className="engineering-dashboard eng-dash" aria-label="Dashboard da Engenharia">
  <header className="eng-dash-head"><h2><HardHat size={28}/><span>Engenharia <b>· Dashboard de contratos</b></span></h2><div className="eng-dash-filters"><div className="eng-dash-tabs" aria-label="Visão do dashboard">{([{id:'general',name:'Geral'},{id:'company',name:'Por empresa'},{id:'work',name:'Por obra'}] as const).map(tab=><button type="button" key={tab.id} aria-pressed={view===tab.id} onClick={()=>setView(tab.id)}>{tab.name}</button>)}</div><label>Ano<select value={year} onChange={e=>setYear(Number(e.target.value))}>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label>{view==='company'?<label>Empresa<select value={effectiveCompany} onChange={e=>setCompanyId(e.target.value)}>{availableCompanies.map(c=><option key={c.id} value={c.id}>{c.tradeName??c.legalName}</option>)}</select></label>:<label>Obra<select value={view==='work'?effectiveWork:''} onChange={e=>{setSelectedWork(e.target.value);setView(e.target.value?'work':'general');}}><option value="">Todas</option>{workOptions.map(w=><option value={w.id} key={w.id}>{w.name}</option>)}</select></label>}</div></header>
  <div className="eng-dash-kpis">{metrics.map(m=><article className={'eng-dash-kpi tone-'+m.tone} key={m.name}><div className="eng-dash-icon"><m.icon size={26} aria-hidden="true"/></div><div><span>{m.name}</span><strong>{m.value}</strong></div></article>)}</div>
  <div className="eng-dash-main"><article className="eng-dash-panel"><header><ChartNoAxesCombined size={24}/><div><h3>Execução do contrato</h3><p>Visão financeira do contrato</p></div></header><div className="eng-dash-execution"><div className="eng-dash-ring"><svg viewBox="0 0 180 180" aria-hidden="true"><circle cx="90" cy="90" r="71" fill="none" stroke="var(--ed-remainder)" strokeWidth="23"/><circle cx="90" cy="90" r="71" fill="none" stroke="#08a34a" strokeWidth="23" pathLength="100" strokeDasharray={progress+' '+(100-progress)} transform="rotate(-90 90 90)"/></svg><div><strong>{decimal.format(percent)}%</strong><span>Executado</span></div></div><div className="eng-dash-legend"><div><i/><span>Medido<strong>{currency.format(measured)}</strong></span></div><div><i/><span>Saldo<strong>{currency.format(balance)}</strong></span></div></div></div></article>
  <article className="eng-dash-panel eng-dash-evolution"><header><ChartNoAxesCombined size={24}/><div><h3>Evolução das medições</h3><p>Bruto mensal · {year}</p></div><div className="eng-dash-keys"><span><i/>Medição mensal (bruto)</span><span><i/>Acumulado (bruto)</span></div></header><EvolutionChart measurements={measurements} year={year}/></article></div>
  <div className="eng-dash-status">{statuses.map(s=><article key={s.name} className={'eng-dash-kpi tone-'+s.tone}><div className="eng-dash-icon"><s.icon size={27} aria-hidden="true"/></div><div><strong>{s.value}</strong><span>{s.name}</span></div></article>)}</div>
 </section>;
}
export function EngineeringPageDashboard({companies,initialCompanyId}:Props){
 return <EngineeringPage companies={companies} {...(initialCompanyId?{initialCompanyId}:{})} renderDashboard={data=><Dashboard data={data} companies={companies}/>}/>;
}
