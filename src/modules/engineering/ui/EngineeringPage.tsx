import { Building2, ChevronRight, FileText, LayoutDashboard, ChartNoAxesCombined, CheckCheck, Percent, List, Table2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import type { EngineeringContractSummary, EngineeringOverview } from '../domain/overview';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { Dialog } from '../../../shared/ui/Dialog';
import { EmptyState, LoadingState } from '../../../shared/ui/Feedback';
import { Input } from '../../../shared/ui/Input';
import { Select } from '../../../shared/ui/Select';
import { sharePrintableElement } from '../../../shared/utils/reportShare';
import { EngineeringContractWorkspace, type EngineeringContractSection } from './EngineeringContractWorkspace';
import { EngineeringContractSummaryDashboard } from './EngineeringContractSummaryDashboard';
import { EngineeringProductionWorkspace } from './EngineeringProductionWorkspace';
import { EngineeringProductionPage } from './EngineeringProductionPage';
import { EngineeringServiceControl } from './EngineeringServiceControl';
import { NewEngineeringContractDialog } from './NewEngineeringContractDialog';
import { useEngineeringOverview } from './useEngineeringOverview';
import './engineering.css';
import './engineering-contract-workspace.css';
import './engineering-contract-summary-dashboard.css';
import './engineering-parity-overview.css';
import './engineering-parity-contracts.css';
import './engineering-parity-measurement.css';
import './engineering-parity-closing.css';
import './engineering-parity-production.css';

interface EngineeringPageProps { companies: readonly CompanySummary[]; initialCompanyId?: string; renderDashboard?: (data:EngineeringOverview)=>ReactNode; }
type ContractPageSection=EngineeringContractSection;
type ContractNavItem={id:ContractPageSection;label:string;icon:typeof FileText};

const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
function companyLabel(company:CompanySummary){const raw=`${company.tradeName??''} ${company.legalName}`.toLocaleUpperCase('pt-BR');if(raw.includes('PESSOAL'))return'Pessoal';if(raw.includes('PR-HIST')||/(^|\s)PR(\s|$)/.test(raw))return'PR';if(raw.includes('CR-HIST')||/(^|\s)CR(\s|$)/.test(raw))return'CR';return company.tradeName??company.legalName;}
function statusLabel(status:string){const labels:Record<string,string>={active:'Ativo',draft:'Rascunho',suspended:'Suspenso',completed:'Concluído',cancelled:'Cancelado'};return labels[status]??status;}

const primarySections:ContractNavItem[]=[
  {id:'resumo',label:'Resumo',icon:LayoutDashboard},
  {id:'contrato',label:'Contrato',icon:FileText},
  {id:'medicao',label:'Medição',icon:ChartNoAxesCombined},
  {id:'fechamentos',label:'Fechamentos',icon:CheckCheck},
  {id:'impostos',label:'Impostos',icon:Percent},
  {id:'saldos',label:'Saldos',icon:List},
  {id:'saldo-contrato',label:'Saldo do contrato',icon:Table2},
];

export function EngineeringPage({companies,initialCompanyId,renderDashboard}:EngineeringPageProps){
  const location=useLocation();
  const [searchParams]=useSearchParams();
  const productionFocus=location.pathname==='/producao'||searchParams.get('area')==='producao';
  const serviceControlFocus=searchParams.get('area')==='controle-servico';
  const [refreshToken,setRefreshToken]=useState(0);
  const [contractSearch,setContractSearch]=useState('');
  const [contractStatus,setContractStatus]=useState('all');
  const [selectedContractId,setSelectedContractId]=useState<string|null>(null);
  const [contractSection,setContractSection]=useState<ContractPageSection>('resumo');
  const [createOpen,setCreateOpen]=useState(false);
  const selectedCompany=initialCompanyId?companies.find(item=>item.id===initialCompanyId)??null:null;
  const engineeringCompanies=companies.filter(item=>companyLabel(item)!=='Pessoal');
  const scopes=useMemo(()=>{const sourceCompanies=selectedCompany?[selectedCompany]:companies;return sourceCompanies.map(item=>({tenantId:item.tenantId,companyId:item.id}));},[selectedCompany,companies]);
  const overview=useEngineeringOverview(scopes,refreshToken);
  const maintenanceCompany=companies.find(item=>item.id===overview.data?.contracts.find(contract=>contract.contractId===selectedContractId)?.companyId)??null;
  const maintenanceTenantId=maintenanceCompany?.tenantId,maintenanceCompanyId=maintenanceCompany?.id;
  const maintenanceScope=useMemo(()=>maintenanceTenantId&&maintenanceCompanyId?{tenantId:maintenanceTenantId,companyId:maintenanceCompanyId}:null,[maintenanceTenantId,maintenanceCompanyId]);
  if(overview.status==='idle'||overview.status==='loading')return <LoadingState label="Carregando Engenharia…"/>;
  if(overview.status==='error')return <EmptyState title="Engenharia indisponível" message={overview.errorMessage}/>;
  if(overview.status!=='ready')return <EmptyState title="Engenharia indisponível" message="Não foi possível carregar os dados da Engenharia."/>;

  const data:EngineeringOverview=overview.data;
  const selectedContract=data.contracts.find(item=>item.contractId===selectedContractId)??null;
  const refresh=()=>setRefreshToken(value=>value+1);
  const empty=<p className="ui-muted engineering-contract-empty">Nenhum contrato no filtro selecionado.</p>;
  const contractUpdatedTotal=data.contracts.reduce((sum,item)=>sum+item.updatedContractValue,0);
  const contractMeasuredTotal=data.contracts.reduce((sum,item)=>sum+item.measuredNet,0);
  const contractBalanceTotal=data.contracts.reduce((sum,item)=>sum+item.grossBalance,0);
  const contractMeasuredPercent=contractUpdatedTotal>0?(contractMeasuredTotal/contractUpdatedTotal)*100:0;
  const contractStatuses=Array.from(new Set(data.contracts.map(item=>item.status))).sort();
  const normalizedSearch=contractSearch.trim().toLocaleLowerCase('pt-BR');
  const filteredContracts=data.contracts.filter(item=>{const matchesStatus=contractStatus==='all'||item.status===contractStatus;const company=companies.find(c=>c.id===item.companyId);const haystack=`${item.workName} ${item.clientName??''} ${item.contractNumber} ${statusLabel(item.status)} ${company?companyLabel(company):''}`.toLocaleLowerCase('pt-BR');return matchesStatus&&(normalizedSearch.length===0||haystack.includes(normalizedSearch));});
  const openContract=(contract:EngineeringContractSummary)=>{setContractSection('resumo');setSelectedContractId(contract.contractId);};
  const closeContract=()=>{setSelectedContractId(null);setContractSection('resumo');};
  const navigateContract=(section:ContractPageSection)=>{if(productionFocus)return;setContractSection(section);};
  const navigateLegacyContract=(section:EngineeringContractSection)=>navigateContract(section);

  if(productionFocus)return initialCompanyId?<EngineeringProductionPage companies={companies} initialCompanyId={initialCompanyId}/>:<EngineeringProductionPage companies={companies}/>;
  if(serviceControlFocus)return <section className="engineering-overview engineering-overview--service-control"><EngineeringServiceControl contracts={data.contracts} companies={companies}/></section>;

  return <section className="engineering-overview engineering-overview--contratos engineering-parity-overview" aria-labelledby="engineering-title">{overview.refreshing&&<p role="status" className="ui-muted">Atualizando Engenharia…</p>}{overview.errorMessage&&<p role="alert" className="ui-error">{overview.errorMessage} Exibindo a última consulta.</p>}
    <header className="engineering-parity-header">
      <div><h1 id="engineering-title">{productionFocus?'Produção':'Engenharia'}</h1><p className="ui-muted">{productionFocus?'Selecione a obra para acessar exclusivamente a produção':'Obras e contratos'}</p></div>
      {!productionFocus&&<div className="engineering-header-actions"><Button onClick={()=>setCreateOpen(true)} disabled={engineeringCompanies.length===0}>＋ Novo contrato</Button></div>}
    </header>

    {data.contracts.some(c=>c.status==='active')&&<section className="engineering-active-shortcuts" aria-label="Acesso rápido aos contratos ativos"><h2>Contratos ativos</h2><div className="engineering-active-shortcuts__grid">{data.contracts.filter(c=>c.status==='active').map(c=><button type="button" key={c.contractId} onClick={()=>openContract(c)} title={c.workName+' · '+c.contractNumber}><span className="engineering-active-shortcuts__icon"><Building2 size={19} aria-hidden="true"/></span><span><strong>{c.workName}</strong><small>{c.contractNumber} · {c.measuredPercent.toLocaleString('pt-BR',{maximumFractionDigits:1})}% medido</small></span><ChevronRight size={16} aria-hidden="true"/></button>)}</div></section>}
    {renderDashboard?.(data)}
    <section className="engineering-contracts-reference" aria-label="Contratos">
      <div className="engineering-parity-summaryline" aria-label="Resumo da carteira">
        <span><strong>{data.contracts.length}</strong> contrato(s)</span>
        <span><strong>{data.addenda.length}</strong> aditivo(s)</span>
        <span><strong>{filteredContracts.length}</strong> no filtro atual</span>
      </div>
      {!renderDashboard&&<div className="engineering-contracts-reference__kpis engineering-parity-kpis">
        <Card className="engineering-contract-stat engineering-contract-stat--contracted" title="Contratado"><strong>{currency.format(contractUpdatedTotal)}</strong><span>Valor vigente</span></Card>
        <Card className="engineering-contract-stat engineering-contract-stat--measured" title="Medido"><strong>{currency.format(contractMeasuredTotal)}</strong><span>{contractMeasuredPercent.toFixed(1)}% executado</span></Card>
        <Card className="engineering-contract-stat engineering-contract-stat--balance" title="Saldo"><strong>{currency.format(contractBalanceTotal)}</strong><span>A executar</span></Card>
      </div>}
      <div className="engineering-parity-tools">
        <Input label="Buscar" value={contractSearch} onChange={event=>setContractSearch(event.target.value)} placeholder="Obra, cliente ou contrato"/>
        <Select label="Status" value={contractStatus} onChange={event=>setContractStatus(event.target.value)} options={[{value:'all',label:'Todos'},...contractStatuses.map(status=>({value:status,label:statusLabel(status)}))]}/>
        <Button variant="secondary" onClick={()=>window.print()}>Imprimir saldo</Button><Button variant="secondary" onClick={()=>{const el=document.querySelector<HTMLElement>('.engineering-contracts-reference');if(el)void sharePrintableElement(el,'Saldo geral de contratos','portrait');}}>Compartilhar PDF</Button>
      </div>
      <div className="engineering-contract-list">{filteredContracts.length===0?empty:filteredContracts.map(item=>{const company=companies.find(c=>c.id===item.companyId);return <Card className="engineering-contract-card" key={item.contractId}><Button variant="tertiary" className="engineering-contract-card__open" onClick={()=>openContract(item)}><div className="engineering-contract-card__head"><div className="engineering-contract-card__icon" aria-hidden="true">▥</div><div className="engineering-contract-card__identity"><strong>{item.workName}</strong><span>{item.clientName??item.contractNumber} · {item.contractNumber}{company?` · ${companyLabel(company)}`:''}</span></div><div className="engineering-contract-card__percent">{item.measuredPercent.toFixed(1)}%</div><div className="engineering-contract-card__chevron" aria-hidden="true">›</div></div><progress className="engineering-contract-card__progress" max={100} value={Math.max(0,Math.min(100,item.measuredPercent))} aria-label={`${item.measuredPercent.toFixed(1)}% medido`}/><div className="engineering-contract-card__values"><span>Contratado <strong>{currency.format(item.updatedContractValue)}</strong></span><span>Medido <strong>{currency.format(item.measuredNet)}</strong></span><span>Saldo <strong>{currency.format(item.grossBalance)}</strong></span></div></Button></Card>;})}</div>
    </section>

    <NewEngineeringContractDialog open={createOpen} companies={companies} {...(selectedCompany ? { initialCompanyId: selectedCompany.id } : {})} onClose={()=>setCreateOpen(false)} onSaved={refresh}/>
    <Dialog open={selectedContract!==null} title={selectedContract?.workName??(productionFocus?'Produção':'Contrato')} description={selectedContract?`${selectedContract.clientName??'Cliente'} · ${selectedContract.contractNumber} · ${statusLabel(selectedContract.status)}`:undefined} onClose={closeContract} onBack={closeContract}>
      {selectedContract&&maintenanceScope&&<div className="engineering-contract-workspace engineering-parity-contract">
        <div className="engineering-contract-workspace__summary engineering-contract-workspace__summary--four"><span>Contratado <strong>{currency.format(selectedContract.updatedContractValue)}</strong></span><span>Medido contratual <strong>{currency.format(selectedContract.measuredNet)}</strong></span><span>Saldo contratual <strong>{currency.format(selectedContract.grossBalance)}</strong></span><span>Medido bruto total <strong>{currency.format(selectedContract.measuredGross??data.measurements.filter(item=>item.contractId===selectedContract.contractId&&(item.status==='closed'||item.status==='approved')).reduce((sum,item)=>sum+item.grossAmount,0))}</strong></span></div>
        {!productionFocus&&<nav className="engineering-contract-workspace__nav engineering-parity-primary-nav" aria-label="Áreas do contrato">
          {primarySections.map(section=><Button key={section.id} size="sm" variant="secondary" className={contractSection===section.id?'is-active':''} onClick={()=>navigateContract(section.id)}><span className="engineering-contract-workspace__nav-icon" aria-hidden="true"><section.icon size={17} strokeWidth={1.9}/></span>{section.label}</Button>)}
        </nav>}
        {productionFocus?<EngineeringProductionWorkspace scope={maintenanceScope} workName={selectedContract.workName} contractNumber={selectedContract.contractNumber} onChanged={refresh}/>:contractSection==='resumo'?<EngineeringContractSummaryDashboard contract={selectedContract} onNavigate={navigateLegacyContract}/>:<EngineeringContractWorkspace section={contractSection} scope={maintenanceScope} contract={selectedContract} onChanged={refresh}/>} 
      </div>}
    </Dialog>
  </section>;
}
