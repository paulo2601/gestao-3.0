import {useState} from 'react';
import {CalendarDays,ClipboardCheck,GraduationCap,ShieldCheck,TriangleAlert,Table2,LayoutGrid,Search} from 'lucide-react';
import {deleteHrComplianceRecord,updateHrComplianceRecord,markHrComplianceNotApplicable,type HrComplianceRecord} from '../infrastructure/HrWorkspaceService';
import {Button} from '../../../shared/ui/Button';
import {Card} from '../../../shared/ui/Card';
import {Dialog} from '../../../shared/ui/Dialog';
import {Feedback} from '../../../shared/ui/Feedback';
import {Input} from '../../../shared/ui/Input';
import {Select} from '../../../shared/ui/Select';
import {localToday,messageFrom,normalizeSearch} from './hrWorkspaceHelpers';
import './hr-compliance-map.css';
import {showNr33} from './hrComplianceCompanySettings';
import {complianceGroup,canMarkNotApplicable} from './hrComplianceIdentity';
import {HrVacationControl} from './HrVacationControl';
import {useVacationReviews} from './useVacationReviews';
import {vacationCycles,vacationOverview,vacationStatusLabels,shiftDay,type VacationEmployee,type VacationCycle} from './hrVacationCycles';

type EmployeeRef=VacationEmployee;
function vacationCellStatus(c:VacationCycle|undefined):Status{if(!c)return 'review';return c.status==='acquiring'?'missing':c.status==='available'?'valid':c.status;}
const allColumns=[{key:'aso',label:'ASO'},{key:'nr06',label:'NR-06'},{key:'nr10',label:'NR-10'},{key:'nr12',label:'NR-12'},{key:'nr18',label:'NR-18'},{key:'nr33',label:'NR-33'},{key:'nr35',label:'NR-35'},{key:'os',label:'Ordem de Serviço'},{key:'vacation',label:'Férias'}] as const;
type Status='not_applicable'|'valid'|'soon'|'expired'|'missing'|'review'|'scheduled'|'ongoing'|'completed';
const statusNames:Record<Status,string>={not_applicable:'Não se aplica',valid:'Vigente',soon:'A vencer',expired:'Vencido',missing:'Sem cadastro',review:'Revisar',scheduled:'Programadas',ongoing:'Em férias',completed:'Concluídas'};
const dateText=(date:string|null)=>date?date.split('-').reverse().join('/'):'—';
function documentKey(r:HrComplianceRecord){return complianceGroup(r.kind,r.title);}
function statusOf(r:HrComplianceRecord|undefined,today:string,soon:string):Status{
 if(!r)return 'missing';
 if(r.status==='not_applicable')return 'not_applicable';
 if(r.kind==='vacation'){
  if(!r.startsOn||!r.endsOn)return 'review';
  return r.startsOn>today?'scheduled':r.endsOn<today?'completed':'ongoing';
 }
 if(r.status!=='valid'&&r.status!=='expired')return 'review';
 if(!r.expiresOn||!r.startsOn||r.startsOn>today)return 'review';
 if(r.status==='expired'||r.expiresOn<today)return 'expired';
 return r.expiresOn<=soon?'soon':'valid';
}
function latest(records:HrComplianceRecord[],key:string){
 const items=records.filter(r=>documentKey(r)===key);
 const na=items.find(r=>r.status==='not_applicable');if(na)return na;
 return [...items].sort((a,b)=>(b.startsOn??'').localeCompare(a.startsOn??'')||(b.expiresOn??'').localeCompare(a.expiresOn??'')||a.id.localeCompare(b.id))[0];
}
function StatusLabel({status}:{status:Status}){return <span className={'hr-doc-status hr-doc-status--'+status}>{statusNames[status]}</span>}
type Edit={record:HrComplianceRecord;startsOn:string;expiresOn:string;notes:string};
export function HrComplianceSection({loading,records,employees,feedback,onNew,onChanged}:{loading:boolean;records:HrComplianceRecord[];employees:EmployeeRef[];feedback:string|null;onNew:(kind:'aso'|'nr'|'vacation')=>void;onChanged:()=>void}){
 const [view,setView]=useState<'map'|'cards'>('map'),[search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[doc,setDoc]=useState('all'),[work,setWork]=useState(''),[editing,setEditing]=useState<Edit|null>(null),[deleting,setDeleting]=useState<HrComplianceRecord|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState<{tone:'success'|'danger';text:string}|null>(null);
 const [applicability,setApplicability]=useState<{employee:EmployeeRef;key:string;label:string;reason:string;record?:HrComplianceRecord}|null>(null);
 const [vacationEmployee,setVacationEmployee]=useState<string|null>(null);
 const [indicatorDoc,setIndicatorDoc]=useState<string>('aso');
 const [indicatorFilter,setIndicatorFilter]=useState<string|null>(null);
 const vacation=useVacationReviews(employees);
 const today=localToday(),date=new Date(today+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+30);const soon=date.toISOString().slice(0,10);
 const active=employees.filter(e=>e.contractStatus==='active').sort((a,b)=>a.fullName.localeCompare(b.fullName,'pt-BR'));
 const columns=allColumns.filter(c=>c.key!=='nr33'||active.some(e=>showNr33(e.companyId)));
 const selectedDoc=columns.some(c=>c.key===doc)||doc==='other'?doc:'all';
 const works=[...new Set(active.map(e=>e.costCenterName??'').filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const scoped=active.filter(e=>(!work||e.costCenterName===work)&&normalizeSearch(e.fullName+' '+e.companyName).includes(normalizeSearch(search)));
 const byEmployee=new Map<string,HrComplianceRecord[]>();
 for(const r of records){const rows=byEmployee.get(r.employmentContractId)??[];rows.push(r);byEmployee.set(r.employmentContractId,rows);}
 const vacationByEmployee=new Map(scoped.map(e=>[e.employmentContractId,vacationOverview(vacationCycles(e,records,vacation.reviews,today))]));
 const vacationAlerts=vacation.loading||vacation.error?[]:scoped.flatMap(e=>vacationCycles(e,records,vacation.reviews,today).filter(c=>c.status==='expired'||c.status==='soon').map(c=>({e,c}))).sort((a,b)=>a.c.concessionEnd.localeCompare(b.c.concessionEnd));
 const entries=scoped.map(e=>({e,cells:columns.map(col=>({col,record:latest(byEmployee.get(e.employmentContractId)??[],col.key)}))}));
 const allCells=entries.flatMap(row=>row.cells.filter(c=>c.col.key!=='vacation'&&(c.col.key!=='nr33'||showNr33(row.e.companyId))).map(c=>({e:row.e,...c,status:statusOf(c.record,today,soon)})));
 const registered=allCells.filter(c=>c.record);
 const indicatorColumn=columns.find(c=>c.key===indicatorDoc)??allColumns[0];
 const isVacationIndicator=indicatorColumn.key==='vacation';
 // The summary uses the same current record/cycle as the map, one per active contract.
 const indicatorRows=isVacationIndicator?scoped.map(e=>({id:e.employmentContractId,status:e.employmentType!=='clt'?'not_applicable':vacationByEmployee.get(e.employmentContractId)?.status??'review'})):allCells.filter(c=>c.col.key===indicatorColumn.key).map(c=>({id:c.e.employmentContractId,status:c.status}));
 const indicatorMatches=(status:string,key:string)=>status===key||(!isVacationIndicator&&key==='valid'&&status==='soon');
 const indicatorLoading=loading||(isVacationIndicator&&(vacation.loading||!!vacation.error));
 const indicatorCards:{key:string;label:string;tone:string;icon:typeof ClipboardCheck}[]=isVacationIndicator?[
  {key:'acquiring',label:'Em aquisição',tone:'missing',icon:CalendarDays},
  {key:'available',label:'Férias disponíveis',tone:'valid',icon:ClipboardCheck},
  {key:'soon',label:'Prazo concessivo em 90 dias',tone:'soon',icon:CalendarDays},
  {key:'expired',label:'Prazo vencido',tone:'expired',icon:TriangleAlert},
  {key:'scheduled',label:'Programadas',tone:'scheduled',icon:CalendarDays},
  {key:'ongoing',label:'Em gozo',tone:'ongoing',icon:CalendarDays},
  {key:'review',label:'A conferir',tone:'review',icon:TriangleAlert},
  {key:'completed',label:'Concluídas',tone:'neutral',icon:ClipboardCheck},
  {key:'not_applicable',label:'Não se aplica',tone:'neutral',icon:ClipboardCheck},
 ]:[
  {key:'valid',label:indicatorColumn.key==='aso'?'ASOs vigentes':indicatorColumn.key==='os'?'Ordens de serviço vigentes':indicatorColumn.label+' vigentes',tone:'valid',icon:ClipboardCheck},
  {key:'soon',label:'A vencer em 30 dias',tone:'soon',icon:CalendarDays},
  {key:'expired',label:'Vencidos',tone:'expired',icon:TriangleAlert},
  {key:'missing',label:'Sem cadastro',tone:'missing',icon:GraduationCap},
  {key:'review',label:'Revisar',tone:'review',icon:TriangleAlert},
  ...(canMarkNotApplicable(indicatorColumn.key)?[{key:'not_applicable',label:'Não se aplica',tone:'neutral',icon:ClipboardCheck}]:[]),
 ];
 const indicatorIds=indicatorFilter&&!indicatorLoading?new Set(indicatorRows.filter(r=>indicatorMatches(r.status,indicatorFilter)).map(r=>r.id)):null;
 const visibleColumns=columns.filter(c=>selectedDoc==='all'||c.key===selectedDoc);
 const visibleRows=entries.filter(row=>(!indicatorIds||indicatorIds.has(row.e.employmentContractId))&&(filter==='all'||row.cells.some(c=>(c.col.key!=='nr33'||showNr33(row.e.companyId))&&(selectedDoc==='all'||selectedDoc===c.col.key)&&(c.col.key==='vacation'?vacationCellStatus(vacationByEmployee.get(row.e.employmentContractId)):statusOf(c.record,today,soon))===filter)));
 const visibleRecords=scoped.flatMap(e=>(byEmployee.get(e.employmentContractId)??[]).filter(r=>(selectedDoc==='all'||documentKey(r)===selectedDoc)&&(filter==='all'||statusOf(r,today,soon)===filter)).map(r=>({e,r})));
 const upcoming=registered.filter(c=>c.status==='soon'&&c.record?.expiresOn).sort((a,b)=>(a.record?.expiresOn??'').localeCompare(b.record?.expiresOn??''));
 const showHistory=(name:string,key:string)=>{setIndicatorFilter(null);if(key==='vacation'){setVacationEmployee(active.find(e=>e.fullName===name)?.employmentContractId??'');return;}setSearch(name);setDoc(key);setFilter('all');setView('cards');};
 async function saveApplicability(clear=false){
 if(!applicability||busy)return;
 if(!clear&&!applicability.reason.trim()){setMessage({tone:'danger',text:'Informe por que o treinamento não se aplica à atividade.'});return;}
 setBusy(true);setMessage(null);
 try{if(clear&&applicability.record){await deleteHrComplianceRecord(applicability.record);}else if(!clear){await markHrComplianceNotApplicable({...applicability.employee,documentKey:applicability.key,reason:applicability.reason});}
 setApplicability(null);setMessage({tone:'success',text:clear?'Exigência reativada.':'Não se aplica registrado.'});onChanged();
 }catch(error){setMessage({tone:'danger',text:messageFrom(error)});}finally{setBusy(false);}
 }
 async function remove(){
  if(!deleting||busy)return;setBusy(true);setMessage(null);
  try{await deleteHrComplianceRecord(deleting);setDeleting(null);setMessage({tone:'success',text:'Registro excluído com sucesso.'});onChanged();}catch(error){setMessage({tone:'danger',text:messageFrom(error)});}finally{setBusy(false);}
 }
 async function saveEdit(){
  if(!editing||busy)return;
  if(!editing.startsOn||!editing.expiresOn||editing.expiresOn<editing.startsOn){setMessage({tone:'danger',text:'Confira as datas de emissão e validade.'});return;}
  setBusy(true);setMessage(null);
  try{await updateHrComplianceRecord(editing.record,editing);setEditing(null);setMessage({tone:'success',text:'Registro atualizado com sucesso.'});onChanged();}catch(error){setMessage({tone:'danger',text:messageFrom(error)});}finally{setBusy(false);}
 }
 return <div className="hr-compliance"><Card className="hr-compliance-card">
  <header className="hr-compliance-heading"><div><ShieldCheck size={26}/><div><h2>Saúde, segurança e férias</h2><p>Controle de documentos por colaborador</p></div></div><div className="hr-compliance-buttons"><Button size="sm" onClick={()=>onNew('aso')}>+ ASO</Button><Button size="sm" onClick={()=>onNew('nr')}>+ NR / treinamento</Button><Button size="sm" onClick={()=>setVacationEmployee('')}>+ Férias</Button></div></header>
  <div className="hr-compliance-filters"><div className="hr-compliance-search"><Search size={16}/><input aria-label="Buscar colaborador" placeholder="Buscar colaborador..." value={search} onChange={e=>setSearch(e.target.value)}/></div><Select label="Obra" value={work} options={[{value:'',label:'Todas as obras'},...works.map(w=>({value:w,label:w}))]} onChange={e=>setWork(e.target.value)}/><Select label="Documento" value={selectedDoc} options={[{value:'all',label:'Todos os documentos'},...columns.map(c=>({value:c.key,label:c.label})),{value:'other',label:'Outros treinamentos'}]} onChange={e=>{setIndicatorFilter(null);setDoc(e.target.value);if(e.target.value==='other')setView('cards');}}/><div className="hr-compliance-switch"><Button size="sm" variant={view==='cards'?'primary':'secondary'} onClick={()=>{setIndicatorFilter(null);setView('cards');}}><LayoutGrid size={14}/> Cards</Button><Button size="sm" variant={view==='map'?'primary':'secondary'} onClick={()=>{setView('map');if(doc==='other')setDoc('all');}}><Table2 size={14}/> Mapa de documentação</Button></div></div>
  <div className="hr-compliance-chips">{[{value:'all',label:'Todos'},{value:'soon',label:'Prazos próximos'},{value:'expired',label:'Vencidos'},{value:'missing',label:'Sem cadastro'},{value:'not_applicable',label:'Não se aplica'},{value:'review',label:'Revisar'}].map(c=><Button key={c.value} size="sm" variant={filter===c.value?'primary':'secondary'} onClick={()=>{setIndicatorFilter(null);setFilter(c.value);if(c.value==='missing'||c.value==='not_applicable'){setView('map');if(doc==='other')setDoc('all');}}}>{c.label}</Button>)}</div>
  <div className="hr-compliance-document-tabs" role="group" aria-label="Indicadores por documento">{columns.map(c=><Button key={c.key} size="sm" aria-pressed={indicatorColumn.key===c.key} className="hr-compliance-document-tab" onClick={()=>{setIndicatorDoc(c.key);setIndicatorFilter(null);}}>{c.label}</Button>)}</div>
  <div className={'hr-compliance-kpis hr-compliance-kpis--dynamic'+(isVacationIndicator?' hr-compliance-kpis--vacation':'')} aria-label={'Indicadores de '+indicatorColumn.label}>{indicatorCards.map(({key,label,tone,icon:Icon})=><button type="button" key={key} className={'hr-doc-kpi hr-doc-kpi--'+tone} aria-pressed={indicatorFilter===key} disabled={indicatorLoading} onClick={()=>{setIndicatorFilter(indicatorFilter===key?null:key);setFilter('all');setDoc('all');setView('map');setVacationEmployee(null);}}><Icon size={22}/><div><span>{label}</span><strong>{indicatorLoading?'—':indicatorRows.filter(r=>indicatorMatches(r.status,key)).length}</strong></div></button>)}</div>
  {isVacationIndicator&&vacation.error&&<p className="ui-muted">Não foi possível consultar os períodos de férias. Atualize para tentar novamente.</p>}
  {indicatorFilter&&<div className="hr-compliance-indicator-filter"><span>Filtro: {indicatorColumn.label} · {indicatorCards.find(c=>c.key===indicatorFilter)?.label}</span><Button size="sm" variant="secondary" onClick={()=>setIndicatorFilter(null)}>Limpar filtro</Button></div>}
  {feedback&&<Feedback title="RH" message={feedback} tone={feedback.includes('sucesso')?'success':'danger'}/>}
  {message&&!editing&&!deleting&&!applicability&&<Feedback title="Documentação" message={message.text} tone={message.tone}/>}
  {vacationEmployee!==null?<HrVacationControl key={vacationEmployee} employees={active} records={records} reviews={vacation.reviews} loading={vacation.loading||loading} error={vacation.error} initialEmployeeId={vacationEmployee} onChanged={()=>{vacation.reload();onChanged();}} onClose={()=>setVacationEmployee(null)}/>:loading?<p className="ui-muted">Atualizando documentação...</p>:view==='map'?<>
    <h3>Mapa de documentação</h3>
    <div className="hr-compliance-scroll"><table className="hr-compliance-table"><thead><tr><th scope="col">Colaborador</th>{visibleColumns.map(c=><th scope="col" key={c.key}>{c.label}</th>)}</tr></thead><tbody>{visibleRows.map(({e,cells})=><tr key={e.employmentContractId}><th scope="row">{e.fullName}<small>{e.companyName}{e.costCenterName?' · '+e.costCenterName:''}</small></th>{cells.filter(c=>selectedDoc==='all'||c.col.key===selectedDoc).map(({col,record})=>{if(col.key==='nr33'&&!showNr33(e.companyId))return <td key={col.key}><StatusLabel status="not_applicable"/></td>;if(col.key==='vacation'){const c=vacationByEmployee.get(e.employmentContractId);return <td key={col.key}><button type="button" className="hr-doc-cell" onClick={()=>setVacationEmployee(e.employmentContractId)}><span className={'hr-doc-status hr-doc-status--'+(e.employmentType!=='clt'?'not_applicable':vacation.loading||vacation.error?'review':c?.status==='completed'?'valid':c?.status==='available'?'scheduled':vacationCellStatus(c))}>{e.employmentType!=='clt'?'Não se aplica':vacation.loading?'Consultando':vacation.error?'A conferir':c?vacationStatusLabels[c.status]:'A conferir'}</span>{c&&<small>{c.status==='acquiring'?'Adquire '+dateText(shiftDay(c.acquisitionEnd,1)):'Limite '+dateText(c.concessionEnd)}<br/>{c.available===null?'Saldo a conferir':c.available+' dias de saldo'}</small>}</button></td>;}const state=statusOf(record,today,soon);return <td key={col.key}><button type="button" className="hr-doc-cell" onClick={()=>{if(canMarkNotApplicable(col.key)&&(!record||record.status==='not_applicable')){setMessage(null);setApplicability({employee:e,key:col.key,label:col.label,reason:record?.notes??'',...(record?{record}:{})});}else showHistory(e.fullName,col.key);}}><StatusLabel status={state}/>{(!record&&canMarkNotApplicable(col.key))&&<small>Definir situação</small>}{record&&record.status!=='not_applicable'&&<small>{dateText(record.startsOn)}<br/>{record.kind==='vacation'?'até ': 'vence '}{dateText(record.kind==='vacation'?record.endsOn:record.expiresOn)}</small>}</button></td>})}</tr>)}</tbody></table>{!visibleRows.length&&<p className="ui-muted">Nenhum colaborador neste filtro.</p>}</div>
    <p className="hr-compliance-note">O mapa mostra o último registro de cada tipo. Sem cadastro indica ausência de registro; clique para marcar Não se aplica quando confirmado pelo responsável. Férias exibem a projeção dos períodos e os saldos conferidos; clique na célula para consultar e programar. Alertas: documentos em 30 dias, férias em 90 dias.</p>
  </>:<><h3>Documentos e histórico</h3><div className="hr-compliance-cards">{visibleRecords.map(({e,r})=><article className="hr-compliance-record" key={r.id}><div className="hr-compliance-record-heading"><div><strong>{e.fullName}</strong><small>{r.title}</small></div><StatusLabel status={statusOf(r,today,soon)}/></div><div className="hr-compliance-record-dates"><div><small>{r.kind==='vacation'?'Início':'Emissão'}</small><strong>{dateText(r.startsOn)}</strong></div><div><small>{r.kind==='vacation'?'Término':'Validade'}</small><strong>{dateText(r.kind==='vacation'?r.endsOn:r.expiresOn)}</strong></div></div>{r.notes&&<small>{r.notes}</small>}{r.kind!=='vacation'&&!r.hasAttachment&&r.status!=='not_applicable'&&<div className="hr-compliance-buttons"><Button size="sm" variant="secondary" onClick={()=>{setMessage(null);setEditing({record:r,startsOn:r.startsOn??'',expiresOn:r.expiresOn??'',notes:r.notes??''});}}>Editar</Button><Button size="sm" variant="danger" onClick={()=>{setMessage(null);setDeleting(r);}}>Excluir</Button></div>}</article>)}</div>{!visibleRecords.length&&<p className="ui-muted">Nenhum registro neste filtro.</p>}</>}
  {vacationEmployee===null&&!loading&&<div className="hr-compliance-upcoming"><h3><CalendarDays size={18}/> Próximos vencimentos</h3>{upcoming.length?upcoming.map(c=><button key={c.e.employmentContractId+c.col.key} type="button" onClick={()=>showHistory(c.e.fullName,c.col.key)}><span>{c.col.label} · {c.e.fullName}</span><strong>{dateText(c.record?.expiresOn??null)}</strong></button>):<p className="ui-muted">Nenhum vencimento nos próximos 30 dias.</p>}</div>}
  {vacationEmployee===null&&!loading&&!vacation.loading&&!vacation.error&&<div className="hr-compliance-upcoming"><h3><CalendarDays size={18}/> Férias — limites concessivos próximos ou vencidos</h3>{vacationAlerts.length?vacationAlerts.map(({e,c})=><button key={e.employmentContractId+c.start} type="button" onClick={()=>setVacationEmployee(e.employmentContractId)}><span>{e.fullName} · {vacationStatusLabels[c.status]} · {c.available} dias</span><strong>{dateText(c.concessionEnd)}</strong></button>):<p className="ui-muted">Nenhum saldo conferido em alerta. Períodos ainda não conferidos aparecem como A conferir no mapa.</p>}</div>}
 </Card>
 <Dialog open={!!applicability} title="Aplicabilidade do treinamento" loading={busy} onClose={()=>{if(!busy)setApplicability(null);}} footer={<><Button variant="secondary" disabled={busy} onClick={()=>setApplicability(null)}>Voltar</Button>{applicability?.record&&<Button variant="secondary" disabled={busy} onClick={()=>void saveApplicability(true)}>Voltar para sem cadastro</Button>}<Button loading={busy} disabled={busy||!applicability?.reason.trim()} onClick={()=>void saveApplicability()}>Salvar: não se aplica</Button></>}>{applicability&&<div className="hr-workspace__edit-grid"><strong className="hr-workspace__edit-wide">{applicability.employee.fullName} · {applicability.label}</strong><Input label="Justificativa" value={applicability.reason} onChange={e=>setApplicability({...applicability,reason:e.target.value})}/><small className="hr-workspace__edit-wide ui-muted">Use somente se o treinamento não for exigido para a atividade e os riscos avaliados. Para cadastrar um documento, remova esta marcação.</small>{message&&<Feedback title="Aplicabilidade" tone={message.tone} message={message.text}/>}</div>}</Dialog>
 <Dialog open={!!editing} title="Editar documento" loading={busy} onClose={()=>{if(!busy)setEditing(null);}} onConfirm={()=>void saveEdit()} confirmLabel="Salvar alterações">{editing&&<div className="hr-workspace__edit-grid"><strong className="hr-workspace__edit-wide">{editing.record.title}</strong><Input label="Emissão" type="date" value={editing.startsOn} onChange={e=>setEditing({...editing,startsOn:e.target.value})}/><Input label="Validade" type="date" value={editing.expiresOn} min={editing.startsOn} onChange={e=>setEditing({...editing,expiresOn:e.target.value})}/><Input label="Observações" value={editing.notes} onChange={e=>setEditing({...editing,notes:e.target.value})}/>{message&&<Feedback title="Documento" tone={message.tone} message={message.text}/>}</div>}</Dialog>
 <Dialog open={!!deleting} title="Excluir documento?" loading={busy} onClose={()=>{if(!busy)setDeleting(null);}} onConfirm={()=>void remove()} confirmLabel="Excluir registro">{deleting&&<><p>{deleting.title} · {employees.find(e=>e.employmentContractId===deleting.employmentContractId)?.fullName} · {dateText(deleting.startsOn)}</p><p>Somente este registro será excluído. Os demais documentos serão preservados.</p>{message&&<Feedback title="Documento" tone={message.tone} message={message.text}/>}</>}</Dialog>
 </div>;
}
