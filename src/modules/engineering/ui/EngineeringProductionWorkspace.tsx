import { ActionMenu } from '../../../shared/ui/ActionMenu';
import { useScreenRefreshTask } from '../../../shared/ui/screenRefresh';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CalendarDays, ChartNoAxesColumn, ChevronRight, ClipboardList, Coins, HardHat, Layers3, List, LockKeyhole, Pencil, Plus, Printer, Search, SlidersHorizontal, UsersRound, Wallet } from 'lucide-react';
import { ProductionMetric, ProductionEntryCards } from './ProductionModernCards';
import { productionParticipants } from './productionModernModel';
import { createPortal } from 'react-dom';
import { deleteProductionEntry } from '../infrastructure/EngineeringProductionWriteRepository';
import './production-modern.css';
import { Badge } from '../../../shared/ui/Badge';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { Dialog } from '../../../shared/ui/Dialog';
import { EmptyState, Feedback, LoadingState } from '../../../shared/ui/Feedback';
import { Input } from '../../../shared/ui/Input';
import { Select } from '../../../shared/ui/Select';
import { loadEngineeringProduction, type EngineeringProductionEntryView, type EngineeringProductionSnapshot } from '../infrastructure/EngineeringProductionReadRepository';
import { EngineeringOperationsPanel } from './EngineeringOperationsPanel';
import { EngineeringProductionEntryDialog } from './EngineeringProductionEntryDialog';
import { EngineeringProductionClosingDialog } from './EngineeringProductionClosingDialog';
import { EngineeringProductionReportDialog } from './EngineeringProductionReportDialog';
import { EngineeringProductionPriceDialog } from './EngineeringProductionPriceDialog';
import { EngineeringProductionBalanceReport } from './EngineeringProductionBalanceReport';
import { ProductionAdjustmentDialog } from './ProductionAdjustmentDialog';

type ProductionAction='productionPeriod'|'productionEntry'|'productionPrice'|'productionClosing'|'productionReport'|'productionBalance'|null;
interface Props { scope:{tenantId:string;companyId:string}; workName:string; contractNumber:string; onChanged:()=>void; }
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const dateLabel=(value:string)=>{if(!value)return'—';const [year,month,day]=value.slice(0,10).split('-');return day&&month&&year?`${day}/${month}/${year}`:value;};
const monthLabel=(value:string)=>{if(!value)return'—';const [year,month]=value.slice(0,7).split('-');return month&&year?`${month}/${year}`:value;};
const statusLabel=(status:string)=>status==='closed'?'Fechado':'Aberto';

export function EngineeringProductionWorkspace({scope,workName,contractNumber,onChanged}:Props){
  const [adjustmentEmployee,setAdjustmentEmployee]=useState<{id:string;name:string;base:number;periodId:string}|null>(null);
  const [snapshot,setSnapshot]=useState<EngineeringProductionSnapshot|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState<string|null>(null);const [search,setSearch]=useState('');const [periodFilter,setPeriodFilter]=useState('current');const [action,setAction]=useState<ProductionAction>(null);const [editEntry,setEditEntry]=useState<EngineeringProductionEntryView|null>(null);const [dateFilter,setDateFilter]=useState('');const [detailOpen,setDetailOpen]=useState(false);const [detailTab,setDetailTab]=useState<'people'|'entries'>('people');const [employeeId,setEmployeeId]=useState('');const detailRef=useRef<HTMLDivElement>(null);const [deleteEntry,setDeleteEntry]=useState<EngineeringProductionEntryView|null>(null);const [deleting,setDeleting]=useState(false);const [deleteError,setDeleteError]=useState('');
  const {tenantId,companyId}=scope;const reload=useCallback(async()=>{setLoading(true);setError(null);try{setSnapshot(await loadEngineeringProduction({tenantId,companyId},workName));}catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível carregar a Produção.');throw cause;}finally{setLoading(false);}},[tenantId,companyId,workName]);useEffect(()=>{void reload().catch(()=>undefined);},[reload]);useScreenRefreshTask(reload);
  const periods=useMemo(()=>snapshot?.periods??[],[snapshot]);const workId=snapshot?.workId??'';const entries=useMemo(()=>snapshot?.entries??[],[snapshot]);const productionPrices=useMemo(()=>snapshot?.productionPrices??[],[snapshot]);const currentCompetence=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}).slice(0,7);const currentPeriod=periods.find(item=>item.competence.slice(0,7)===currentCompetence);const normalized=search.trim().toLocaleLowerCase('pt-BR');
  const periodEntriesForDetail=useMemo(()=>entries.filter(item=>periodFilter==='all'||(periodFilter==='current'?item.periodId===currentPeriod?.id:item.periodId===periodFilter)),[entries,periodFilter,currentPeriod?.id]);
  const periodEmployees=useMemo(()=>Array.from(new Map(periodEntriesForDetail.flatMap(entry=>productionParticipants(entry).map(p=>[p.employmentContractId,{id:p.employmentContractId,name:p.employeeName}] as const))).values()).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')),[periodEntriesForDetail]);
  const visibleEntries=useMemo(()=>periodEntriesForDetail.filter(item=>{const matchesDate=!dateFilter||item.productionDate.slice(0,10)===dateFilter;const haystack=[item.employeeName,...productionParticipants(item).map(p=>p.employeeName),item.structureName,item.serviceName,item.productionDate,item.notes??'',...item.selectedUnits].join(' ').toLocaleLowerCase('pt-BR');return matchesDate&&(detailTab==='people'||!normalized||haystack.includes(normalized));}),[periodEntriesForDetail,dateFilter,normalized,detailTab]);
  const detailEntries=visibleEntries.filter(item=>!employeeId||productionParticipants(item).some(p=>p.employmentContractId===employeeId));
  useEffect(()=>{if(detailOpen)detailRef.current?.closest('.ui-dialog__content')?.scrollTo({top:0});},[detailOpen,detailTab,employeeId]);
  const registeredValue=entries.reduce((sum,item)=>sum+(item.productionValue??0),0);const monthEntries=currentPeriod?entries.filter(item=>item.periodId===currentPeriod.id):[];const monthValue=monthEntries.reduce((sum,item)=>sum+(item.productionValue??0),0);const plannedProductionValue=productionPrices.reduce((sum,item)=>sum+((item.plannedQuantity??1)*item.unitValue),0);
  const employeeReport=useMemo(()=>{const map=new Map<string,{id:string;name:string;value:number;entries:number}>();for(const entry of visibleEntries){const shares=entry.participants.length?entry.participants:[{employmentContractId:entry.employmentContractId,employeeName:entry.employeeName,percentage:100,value:entry.productionValue??0}];for(const share of shares){const current=map.get(share.employmentContractId)??{id:share.employmentContractId,name:share.employeeName,value:0,entries:0};current.value+=share.value;current.entries+=1;map.set(share.employmentContractId,current);}}return [...map.values()].filter(item=>detailTab!=='people'||!normalized||item.name.toLocaleLowerCase('pt-BR').includes(normalized)).sort((a,b)=>b.value-a.value);},[visibleEntries,detailTab,normalized]);
  const selectedPeriod=periodFilter==='current'?currentPeriod:periods.find(p=>p.id===periodFilter);const fullPeriod=Boolean(selectedPeriod&&!dateFilter&&(detailTab==='people'||!normalized));const relevantAdjustments=fullPeriod?(snapshot?.adjustments??[]).filter(a=>a.periodId===selectedPeriod?.id):[];const adjustmentFor=(id:string)=>relevantAdjustments.filter(a=>a.employeeId===id).reduce((sum,a)=>sum+a.amount,0);
  const detailOriginal=periodEntriesForDetail.reduce((sum,item)=>sum+(item.productionValue??0),0);
  const detailPayable=selectedPeriod?snapshot?.payableTotals?.[selectedPeriod.id]?.payable:null;
  function openPeriod(id:string){setPeriodFilter(id);setSearch('');setDateFilter('');setEmployeeId('');setDetailTab('people');setDetailOpen(true);}
  function closeDetail(){setDetailOpen(false);setEmployeeId('');setSearch('');setDateFilter('');}
  function backDetail(){if(detailTab==='entries'&&employeeId){setEmployeeId('');setSearch('');setDateFilter('');setDetailTab('people');}else closeDetail();}
  async function confirmDelete(){if(!deleteEntry||deleting||periods.find(p=>p.id===deleteEntry.periodId)?.status!=='open')return;setDeleting(true);setDeleteError('');try{await deleteProductionEntry({tenantId,companyId,entryId:deleteEntry.id});setDeleteEntry(null);changed();}catch(cause){setDeleteError(cause instanceof Error?cause.message:'Não foi possível excluir o lançamento.');}finally{setDeleting(false);}}
  const changed=()=>{onChanged();void reload().catch(()=>undefined);};const priceSaved=()=>{void reload().catch(()=>undefined);setAction('productionPrice');};if(loading&&!snapshot)return <LoadingState label="Carregando Produção…"/>;if(error&&!snapshot)return <Feedback title="Produção indisponível" message={error} tone="danger"/>;if(!snapshot)return null;
  return <section className="engineering-production-parity production-modern" aria-label="Produção">
    <header className="production-modern__hero"><span className="production-modern__hero-icon"><HardHat/></span><div><h3>{workName}</h3><p>Produção da obra · Contrato {contractNumber}</p></div><span className="production-modern__count"><Layers3 size={17}/>{entries.length} lançamento(s)</span></header>
    {error&&<Feedback title="Atualização incompleta" message={error} tone="warning"/>}
    <div className="production-modern__actions">
      <Button className="production-modern__launch" onClick={()=>{setEditEntry(null);setAction('productionEntry');}}><Plus size={19}/> Lançar produção</Button>
      <ActionMenu label="Mais" title="Ações da produção">
      <Button variant="secondary" onClick={()=>setAction('productionPrice')}><Coins/> Valores</Button>
      <Button variant="secondary" onClick={()=>setAction('productionPeriod')}><CalendarDays/> Competência</Button>
      <Button variant="secondary" onClick={()=>setAction('productionClosing')}><LockKeyhole/> Fechar / reabrir</Button>
      <Button variant="secondary" onClick={()=>setAction('productionReport')}><Printer/> Imprimir</Button>
      <Button variant="secondary" onClick={()=>openPeriod('current')}><UsersRound/> Por colaborador</Button>
      <Button variant="secondary" onClick={()=>setAction('productionBalance')}><Wallet/> Saldo</Button>
    </ActionMenu>
    </div>
    <div className="production-modern__metrics production-modern__metrics--overview">
      <ProductionMetric label="Produção total" value={currency.format(plannedProductionValue)} note="Valores cadastrados" icon={<ChartNoAxesColumn/>} tone="blue"/>
      <ProductionMetric label="Produção registrada" value={currency.format(registeredValue)} note="Histórico da obra" icon={<Layers3/>} tone="green"/>
      <ProductionMetric label="Produção do mês" value={currency.format(monthValue)} note={monthLabel(currentCompetence)} icon={<CalendarDays/>} tone="purple"/>
    </div>
    <div className="production-modern__section"><div className="production-modern__section-title"><CalendarDays/><div><h4>Competências</h4><p>Abertas e fechadas, sem esconder o histórico.</p></div></div>
    {periods.length===0?<EmptyState title="Nenhuma competência" message="Abra uma competência para iniciar novos lançamentos."/>:<div className="production-modern__periods">{periods.map(period=>{
      const periodEntries=entries.filter(item=>item.periodId===period.id);const original=periodEntries.reduce((sum,item)=>sum+(item.productionValue??0),0);const payable=snapshot.payableTotals?.[period.id]?.payable;
      return <Card key={period.id} className="production-modern__period"><div className="production-modern__period-head"><CalendarDays/><h4>{monthLabel(period.competence)}</h4><Badge tone={period.status==='closed'?'neutral':'success'}>{statusLabel(period.status)}</Badge></div>
        <div className="production-modern__period-values"><ProductionMetric label="Valor original" value={currency.format(original)} icon={<Coins/>}/><ProductionMetric label="Valor a pagar" value={payable==null?(period.status==='closed'?'Não registrado':'Indisponível'):currency.format(payable)} icon={<Wallet/>} tone="blue"/></div>
        {payable!=null&&<div className="production-modern__difference"><span><SlidersHorizontal size={15}/> Ajustes / descontos da competência</span><strong className={payable<original?'production-modern__negative':''}>{currency.format(payable-original)}</strong></div>}
        <Button className="production-modern__period-open" variant={period.status==='open'?'primary':'secondary'} onClick={()=>openPeriod(period.id)}>Ver lançamentos <ArrowRight size={17}/></Button>
      </Card>;
    })}</div>}</div>
    {detailOpen&&createPortal(<div onKeyDown={event=>event.stopPropagation()}><Dialog open title={workName} description={`Produção · ${selectedPeriod?monthLabel(selectedPeriod.competence):'Competências'}`} onClose={closeDetail} onBack={backDetail}>
      <div ref={detailRef} className="production-modern production-modern__detail">
        <div className="production-modern__section-title"><ClipboardList/><div><h4>{detailTab==='people'?'Lançamentos da competência':'Lançamentos'}</h4><p>{workName} · {selectedPeriod?monthLabel(selectedPeriod.competence):'Todas as competências'}</p></div>{selectedPeriod&&<Badge tone={selectedPeriod.status==='open'?'success':'neutral'}>{statusLabel(selectedPeriod.status)}</Badge>}</div>
        {error&&<Feedback title="Atualização incompleta" message={error} tone="warning"/>}
        {loading&&<p role="status" className="ui-muted">Atualizando produção…</p>}
        <div className="production-modern__metrics production-modern__metrics--detail">
          <ProductionMetric label="Valor original" value={currency.format(detailOriginal)} icon={<Coins/>}/>
          <ProductionMetric label="Valor a pagar" value={detailPayable==null?'—':currency.format(detailPayable)} icon={<Wallet/>} tone="blue"/>
          <ProductionMetric label="Ajustes / descontos" value={detailPayable==null?'—':currency.format(detailPayable-detailOriginal)} icon={<SlidersHorizontal/>} tone="red"/>
          <ProductionMetric label="Lançamentos" value={String(periodEntriesForDetail.length)} icon={<List/>}/>
        </div>
        <div className="production-modern__tabs" aria-label="Visualização da competência">
          <Button variant={detailTab==='people'?'primary':'secondary'} aria-pressed={detailTab==='people'} onClick={()=>{setDetailTab('people');setEmployeeId('');setSearch('');setDateFilter('');}}><UsersRound size={18}/> Por colaborador</Button>
          <Button variant={detailTab==='entries'?'primary':'secondary'} aria-pressed={detailTab==='entries'} onClick={()=>{setDetailTab('entries');setEmployeeId('');setSearch('');setDateFilter('');}}><List size={18}/> Lançamentos</Button>
        </div>
        <div className="production-modern__filters">
          <Select label="Competência" value={periodFilter} onChange={event=>{setPeriodFilter(event.target.value);setEmployeeId('');setDateFilter('');setSearch('');}} options={[{value:'current',label:`Atual · ${monthLabel(currentCompetence)}`},{value:'all',label:'Todas as competências'},...periods.map(p=>({value:p.id,label:monthLabel(p.competence)}))]}/>
          {detailTab==='entries'&&<Select label="Colaborador" value={employeeId} onChange={event=>setEmployeeId(event.target.value)} options={[{value:'',label:'Todos'},...periodEmployees.map(p=>({value:p.id,label:p.name}))]}/>}
          {detailTab==='entries'&&<Input label="Data do lançamento" type="date" value={dateFilter} onChange={event=>setDateFilter(event.target.value)}/>}
          <Input label={detailTab==='people'?'Buscar colaborador':'Buscar lançamento'} icon={<Search size={16}/>} value={search} onChange={event=>setSearch(event.target.value)} placeholder={detailTab==='people'?'Nome do colaborador':'Serviço, estrutura, unidade ou colaborador'}/>
        </div>
        {detailTab==='people'?<section className="production-modern__section">
          <div className="production-modern__section-title"><div><h4>Produção por colaborador</h4><p>{employeeReport.length} colaborador(es) no filtro</p></div><Button size="sm" variant="tertiary" onClick={()=>setAction('productionReport')}><Printer size={15}/> Relatório</Button></div>
          {!employeeReport.length?<EmptyState title="Nenhuma participação encontrada" message="Confira os filtros selecionados."/>:<div className="production-modern__people">{employeeReport.map(item=>{
            const adjustment=adjustmentFor(item.id);const official=selectedPeriod?snapshot.payableTotals?.[selectedPeriod.id]?.employees?.find(e=>e.employee_id===item.id):undefined;
            return <Card key={item.id} className="production-modern__person">
              <div className="production-modern__person-head"><span className="production-modern__avatar">{item.name.split(' ').filter(Boolean).slice(0,2).map(n=>n[0]).join('')}</span><div><strong>{item.name}</strong><small>{item.entries} participação(ões)</small></div><div className="production-modern__person-value"><small>{fullPeriod&&official?'A pagar':fullPeriod?'Após ajustes':'Original'}</small><strong>{currency.format(fullPeriod?(official?.payable??item.value+adjustment):item.value)}</strong></div></div>
              <div className="production-modern__person-meta"><span>Original: {currency.format(item.value)}</span>{fullPeriod&&<><span>Ajustes: {currency.format(adjustment)}</span>{official&&official.rh_discount!==0&&<span>RH: {currency.format(official.rh_discount)}</span>}</>}</div>
              <div className="production-modern__person-actions">{fullPeriod&&selectedPeriod?.status==='open'&&<Button size="sm" variant="secondary" onClick={()=>setAdjustmentEmployee({id:item.id,name:item.name,base:item.value,periodId:selectedPeriod.id})}><Pencil size={15}/> Ajustar valor</Button>}<Button size="sm" onClick={()=>{setEmployeeId(item.id);setDetailTab('entries');setSearch('');setDateFilter('');}}>Ver lançamentos <ChevronRight size={15}/></Button></div>
            </Card>;
          })}</div>}
        </section>:<ProductionEntryCards entries={detailEntries} periods={periods} employeeId={employeeId} onEdit={item=>{setEditEntry(item);setAction('productionEntry');}} onDelete={item=>{setDeleteError('');setDeleteEntry(item);}}/>}
      </div>
    </Dialog></div>,document.body)}
    {deleteEntry&&createPortal(<div onKeyDown={event=>event.stopPropagation()}><Dialog open title="Excluir lançamento" description="Esta ação não pode ser desfeita." onClose={()=>{if(!deleting)setDeleteEntry(null);}} loading={deleting} footer={<><Button variant="secondary" disabled={deleting} onClick={()=>setDeleteEntry(null)}>Cancelar</Button><Button variant="danger" loading={deleting} onClick={()=>void confirmDelete()}>Confirmar exclusão</Button></>}>
      <p>{deleteEntry.serviceName} · {dateLabel(deleteEntry.productionDate)}</p><p>O lançamento inteiro e seu rateio serão excluídos, não apenas a participação de um colaborador.</p>{deleteError&&<Feedback tone="danger" title="Exclusão não realizada" message={deleteError}/>}
    </Dialog></div>,document.body)}
    {(action!==null||adjustmentEmployee)&&createPortal(<div className="production-modern__dialogs" onKeyDown={event=>event.stopPropagation()}>{adjustmentEmployee&&<ProductionAdjustmentDialog scope={scope} competence={periods.find(p=>p.id===adjustmentEmployee.periodId)?.competence??''} key={adjustmentEmployee.periodId+adjustmentEmployee.id} periodId={adjustmentEmployee.periodId} employeeId={adjustmentEmployee.id} name={adjustmentEmployee.name} base={adjustmentEmployee.base} adjustments={(snapshot.adjustments??[]).filter(a=>a.periodId===adjustmentEmployee.periodId&&a.employeeId===adjustmentEmployee.id)} onClose={()=>setAdjustmentEmployee(null)} onSaved={changed}/>}<EngineeringProductionEntryDialog open={action==='productionEntry'} scope={scope} snapshot={snapshot} editEntry={editEntry} onClose={()=>{setEditEntry(null);setAction(null);}} onSaved={()=>{setEditEntry(null);changed();}}/><EngineeringProductionPriceDialog open={action==='productionPrice'} scope={scope} snapshot={snapshot} onClose={()=>setAction(null)} onSaved={priceSaved}/><EngineeringProductionClosingDialog open={action==='productionClosing'} snapshot={snapshot} onClose={()=>setAction(null)} onChanged={changed}/><EngineeringProductionReportDialog open={action==='productionReport'} workName={workName} contractNumber={contractNumber} scope={scope} snapshot={snapshot} onClose={()=>setAction(null)}/><EngineeringProductionBalanceReport open={action==='productionBalance'} scope={scope} workName={workName} contractNumber={contractNumber} snapshot={snapshot} onClose={()=>setAction(null)}/>{action==='productionPeriod'&&<EngineeringOperationsPanel activeTab="producao" scope={scope} onChanged={changed} focusedWorkId={workId||null} initialKind="productionPeriod" hideActions onDialogClosed={()=>setAction(null)}/>}</div>,document.body)}</section>;
}