import {useState} from 'react';
import {Button} from '../../../shared/ui/Button';
import {Input} from '../../../shared/ui/Input';
import {Select} from '../../../shared/ui/Select';
import {Feedback} from '../../../shared/ui/Feedback';
import {Dialog} from '../../../shared/ui/Dialog';
import {saveVacationReview,scheduleReviewedVacation,type VacationReview} from '../infrastructure/HrVacationRepository';
import type {HrComplianceRecord} from '../infrastructure/HrWorkspaceService';
import {vacationCycles,vacationStatusLabels,daysBetween,shiftDay,type VacationEmployee,type VacationCycle} from './hrVacationCycles';
import {localToday,messageFrom} from './hrWorkspaceHelpers';
import './hr-vacation-control.css';

type Props={employees:VacationEmployee[];records:HrComplianceRecord[];reviews:VacationReview[];loading:boolean;error:string|null;initialEmployeeId:string;onChanged:()=>void;onClose:()=>void};
const date=(v:string|null|undefined)=>v?v.split('-').reverse().join('/'):'—';
const statusClass=(s:VacationCycle['status'])=>s==='expired'?'expired':s==='soon'?'soon':s==='review'?'review':s==='acquiring'||s==='completed'?'missing':s==='scheduled'?'scheduled':'valid';
export function HrVacationControl({employees,records,reviews,loading,error,initialEmployeeId,onChanged,onClose}:Props){
 const eligible=employees.filter(e=>e.contractStatus==='active'&&e.employmentType==='clt').sort((a,b)=>a.fullName.localeCompare(b.fullName,'pt-BR'));
 const [employeeId,setEmployeeId]=useState(initialEmployeeId||eligible[0]?.employmentContractId||''),[cycleId,setCycleId]=useState(''),[draft,setDraft]=useState<VacationReview|null>(null),[schedule,setSchedule]=useState<{start:string;end:string;notes:string;confirmed:boolean}|null>(null),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState<{tone:'success'|'danger';message:string}|null>(null),[checked,setChecked]=useState(false);
 const today=localToday(),employee=eligible.find(e=>e.employmentContractId===employeeId);
 const cycles=employee?vacationCycles(employee,records,reviews,today):[];
 const cycle=cycles.find(c=>c.start===cycleId)??cycles.find(c=>c.status!=='acquiring'&&c.status!=='completed')??cycles[0];
 const historical=records.filter(r=>r.employmentContractId===employeeId&&r.kind==='vacation'&&!r.vacationCycleStart);
 const allGozo=records.filter(r=>r.employmentContractId===employeeId&&r.kind==='vacation');
 function openReview(){
  if(!employee||!cycle||loading||error)return;
  setFeedback(null);setChecked(false);
  setDraft(cycle.review?{...cycle.review}:{tenantId:employee.tenantId,companyId:employee.companyId,employmentContractId:employee.employmentContractId,cycleStart:cycle.start,acquisitionStart:cycle.acquisitionStart,acquisitionEnd:cycle.acquisitionEnd,concessionEnd:cycle.concessionEnd,entitlementDays:30,externalTakenDays:0,soldDays:0,notes:''});
 }
 async function confirmReview(){
  if(!draft||!cycle||busy||!checked)return;
  if(!draft.acquisitionStart||!draft.acquisitionEnd||!draft.concessionEnd||draft.acquisitionEnd<draft.acquisitionStart||draft.concessionEnd<=draft.acquisitionEnd||draft.acquisitionEnd>=today||draft.externalTakenDays+draft.soldDays+cycle.reserved>draft.entitlementDays||draft.soldDays>Math.floor(draft.entitlementDays/3)){setFeedback({tone:'danger',message:'Confira as datas, os dias de direito e os dias já utilizados ou vendidos.'});return;}
  if(cycle.records.some(r=>(r.startsOn??'')<=draft.acquisitionEnd||(r.endsOn??'')>draft.concessionEnd)){setFeedback({tone:'danger',message:'A alteração das datas conflita com um gozo já registrado.'});return;}
  if(!draft.notes.trim()){setFeedback({tone:'danger',message:'Informe a referência da conferência (recibo, histórico, afastamento ou observação).'});return;}
  setBusy(true);setFeedback(null);
  try{await saveVacationReview(draft);setDraft(null);setFeedback({tone:'success',message:'Período aquisitivo conferido e salvo.'});onChanged();}catch(e){setFeedback({tone:'danger',message:messageFrom(e)});}finally{setBusy(false);}
 }
 async function confirmSchedule(){
  if(!employee||!cycle?.review||!schedule||!schedule.confirmed||busy)return;
  const count=daysBetween(schedule.start,schedule.end);
  if(schedule.start<today||schedule.start<=cycle.acquisitionEnd||schedule.end>cycle.concessionEnd||count<5||count>(cycle.available??0)){setFeedback({tone:'danger',message:'Confira as datas de gozo e o saldo disponível. Este fluxo atende à programação normal dentro do prazo concessivo.'});return;}
  setBusy(true);setFeedback(null);
  try{await scheduleReviewedVacation(employee,cycle.start,schedule.start,schedule.end,schedule.notes);setSchedule(null);setFeedback({tone:'success',message:'Gozo registrado e integrado à frequência. Nenhum pagamento foi gerado.'});onChanged();}catch(e){setFeedback({tone:'danger',message:messageFrom(e)});}finally{setBusy(false);}
 }
 const canSchedule=!!cycle?.review&&!!cycle.available&&cycle.available>0&&cycle.acquisitionEnd<today&&cycle.concessionEnd>=today&&!historical.length&&!loading&&!error;
 return <section className="hr-vacation-control">
 <header><div><h3>Controle de férias</h3><p>Períodos, saldos e programação por colaborador</p></div><Button size="sm" variant="secondary" onClick={onClose}>Voltar ao mapa</Button></header>
 <div className="hr-vacation-filters">
 <Select label="Colaborador" value={employeeId} options={[{value:'',label:'Selecione'},...eligible.map(e=>({value:e.employmentContractId,label:e.fullName+' · '+e.companyName}))]} onChange={e=>{setEmployeeId(e.target.value);setCycleId('');setFeedback(null);}}/>
 <Select label="Período aquisitivo" value={cycle?.start??''} options={[{value:'',label:'Selecione'},...cycles.map(c=>({value:c.start,label:date(c.acquisitionStart)+' a '+date(c.acquisitionEnd)+' · '+vacationStatusLabels[c.status]}))]} onChange={e=>{setCycleId(e.target.value);setFeedback(null);}}/>
 </div>
 {employee&&<p className="hr-compliance-note">Admissão: <strong>{date(employee.hiredOn)}</strong> · CLT</p>}
 {loading&&<p className="ui-muted">Consultando períodos conferidos...</p>}
 {error&&<Feedback title="Férias" tone="danger" message={error}/>}
 {feedback&&!draft&&!schedule&&<Feedback title="Férias" tone={feedback.tone} message={feedback.message}/>}
 {cycle&&!loading&&!error&&<>
 <div className="hr-vacation-summary"><div><small>Período aquisitivo</small><strong>{date(cycle.acquisitionStart)} a {date(cycle.acquisitionEnd)}</strong></div><div><small>Período concessivo</small><strong>{date(shiftDay(cycle.acquisitionEnd,1))} a {date(cycle.concessionEnd)}</strong></div><div><small>Situação</small><span className={'hr-doc-status hr-doc-status--'+statusClass(cycle.status)}>{vacationStatusLabels[cycle.status]}</span></div></div>
 <div className="hr-vacation-balances"><div><small>Dias de direito</small><strong>{cycle.review?.entitlementDays??'Até 30'}</strong></div><div><small>Gozados</small><strong>{cycle.review?cycle.used+cycle.review.externalTakenDays:'A conferir'}</strong></div><div><small>Abono</small><strong>{cycle.review?.soldDays??'A conferir'}</strong></div><div><small>Programados (a gozar)</small><strong>{cycle.reserved-cycle.used}</strong></div><div><small>Saldo para programar</small><strong>{cycle.available===null?'A conferir':cycle.available+' dias'}</strong></div></div>
 <div className="hr-compliance-buttons"><Button size="sm" variant="secondary" disabled={cycle.acquisitionEnd>=today} onClick={openReview}>{cycle.review?'Editar conferência':'Conferir período e saldo'}</Button><Button size="sm" disabled={!canSchedule} onClick={()=>{setSchedule({start:'',end:'',notes:'',confirmed:false});setFeedback(null);}}>+ Programar gozo</Button></div>
 {historical.length>0&&<p className="hr-vacation-warning">Existem gozos antigos sem período aquisitivo vinculado. O saldo precisa de conciliação antes de novas programações automáticas.</p>}
 {!cycle.review&&<p className="hr-vacation-warning">Datas projetadas pelo vínculo. Confirme faltas, afastamentos, férias anteriores, transferências e abono com o histórico do RH antes de assumir um saldo ou atraso.</p>}
 <h3>Histórico de períodos aquisitivos</h3>
 <div className="hr-compliance-scroll"><table className="hr-compliance-table"><thead><tr><th>Período aquisitivo</th><th>Limite concessivo</th><th>Saldo</th><th>Situação</th></tr></thead><tbody>{cycles.map(c=><tr key={c.start}><th><button className="hr-doc-cell" onClick={()=>{setCycleId(c.start);setFeedback(null);}}>{date(c.acquisitionStart)} a {date(c.acquisitionEnd)}{c.start===cycle.start?' · selecionado':''}</button></th><td>{date(c.concessionEnd)}</td><td>{c.available===null?'A conferir':c.available+' dias'}</td><td><span className={'hr-doc-status hr-doc-status--'+statusClass(c.status)}>{vacationStatusLabels[c.status]}</span></td></tr>)}</tbody></table></div>
 <h3>Gozo registrado</h3>
 {allGozo.length?<div className="hr-compliance-scroll"><table className="hr-compliance-table"><thead><tr><th>Início</th><th>Fim</th><th>Dias corridos</th><th>Referência aquisitiva</th></tr></thead><tbody>{allGozo.map(r=><tr key={r.id}><td>{date(r.startsOn)}</td><td>{date(r.endsOn)}</td><td>{daysBetween(r.startsOn??'',r.endsOn??'')}</td><td>{r.vacationCycleStart?date(r.vacationCycleStart):'A conciliar'}</td></tr>)}</tbody></table></div>:<p className="ui-muted">Nenhum gozo registrado no sistema.</p>}
 </>}
 <Dialog open={!!draft} title="Conferência do período aquisitivo" loading={busy} onClose={()=>{if(!busy){setDraft(null);setFeedback(null);}}} footer={<><Button variant="secondary" disabled={busy} onClick={()=>{setDraft(null);setFeedback(null);}}>Voltar</Button><Button loading={busy} disabled={!checked} onClick={()=>void confirmReview()}>Salvar conferência</Button></>}>
 {draft&&<div className="hr-workspace__edit-grid">
 <Input label="Início aquisitivo" type="date" value={draft.acquisitionStart} onChange={e=>{setDraft({...draft,acquisitionStart:e.target.value});setChecked(false);}}/>
 <Input label="Fim aquisitivo" type="date" value={draft.acquisitionEnd} onChange={e=>{setDraft({...draft,acquisitionEnd:e.target.value});setChecked(false);}}/>
 <Input label="Limite concessivo" type="date" value={draft.concessionEnd} onChange={e=>{setDraft({...draft,concessionEnd:e.target.value});setChecked(false);}}/>
 <Select label="Dias de direito conferidos" value={String(draft.entitlementDays)} options={[30,24,18,12,0].map(n=>({value:String(n),label:n+' dias'}))} onChange={e=>{setDraft({...draft,entitlementDays:Number(e.target.value)});setChecked(false);}}/>
 <Input label="Dias já gozados fora do sistema" type="number" min="0" max="30" value={String(draft.externalTakenDays)} onChange={e=>{setDraft({...draft,externalTakenDays:Number(e.target.value)});setChecked(false);}}/>
 <Input label="Dias vendidos (abono)" type="number" min="0" max="10" value={String(draft.soldDays)} onChange={e=>{setDraft({...draft,soldDays:Number(e.target.value)});setChecked(false);}}/>
 <Input label="Referência / justificativa da conferência" value={draft.notes} onChange={e=>{setDraft({...draft,notes:e.target.value});setChecked(false);}}/>
 <label className="hr-workspace__edit-wide hr-vacation-check"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)}/>Conferi o histórico, o direito, as datas e os dias gozados/vendidos.</label>
 {feedback&&<Feedback title="Conferência" tone={feedback.tone} message={feedback.message}/>}
 </div>}
 </Dialog>
 <Dialog open={!!schedule} title="Programar período de gozo" loading={busy} onClose={()=>{if(!busy){setSchedule(null);setFeedback(null);}}} footer={<><Button variant="secondary" disabled={busy} onClick={()=>{setSchedule(null);setFeedback(null);}}>Voltar</Button><Button loading={busy} disabled={!schedule?.confirmed} onClick={()=>void confirmSchedule()}>Salvar gozo</Button></>}>
 {schedule&&cycle&&<div className="hr-workspace__edit-grid"><p className="hr-workspace__edit-wide">Saldo conferido: <strong>{cycle.available} dias</strong> · Limite: {date(cycle.concessionEnd)}</p>
 <Input label="Início do gozo" type="date" min={today} value={schedule.start} onChange={e=>{const start=e.target.value;setSchedule({...schedule,start,end:start?shiftDay(start,Math.max(1,cycle.available??1)-1):'',confirmed:false});}}/>
 <Input label="Final do gozo" type="date" min={schedule.start} max={cycle.concessionEnd} value={schedule.end} onChange={e=>setSchedule({...schedule,end:e.target.value,confirmed:false})}/>
 <p className="hr-workspace__edit-wide">Dias corridos: <strong>{daysBetween(schedule.start,schedule.end)}</strong> · Saldo após gozo: {(cycle.available??0)-daysBetween(schedule.start,schedule.end)} dias</p>
 <Input label="Observações" value={schedule.notes} onChange={e=>setSchedule({...schedule,notes:e.target.value})}/>
 <label className="hr-workspace__edit-wide hr-vacation-check"><input type="checkbox" checked={schedule.confirmed} onChange={e=>setSchedule({...schedule,confirmed:e.target.checked})}/>Conferi o aviso prévio de férias, o fracionamento, a concordância do empregado e a data de início em relação a feriados e repouso semanal.</label>
 {feedback&&<Feedback title="Programação" tone={feedback.tone} message={feedback.message}/>}
 </div>}
 </Dialog>
 </section>;
}
