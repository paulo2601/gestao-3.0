import { reconcileClockRecords } from '../domain/clockDayRecords';
import {useScreenRefreshRevision} from '../../../shared/ui/screenRefresh';
import './HrMonthlyClockClosing.css';
import {Fragment,useEffect,useMemo,useState} from 'react';
import {Save,UsersRound,AlertCircle,TrendingUp,TrendingDown} from 'lucide-react';
import {listClockDayDrafts,saveClockDayDraft,removeClockDayDraft,draftPunches,type ClockDayDraft} from '../infrastructure/ClockDayDraftService';
import type {HrEmployeeRow} from '../application/HrOperationsRepository';
import {assessEmployeePunches} from '../domain/assessEmployeePunches';
import {applyDailyTolerance,scheduledDayMinutes} from '../domain/assessScheduledDay';
import {listWorkSchedulesForPeriod,listClockReportEvents,listClockAdjustments,listClockCancellations,listAttendanceForPeriod,listClockCorrectionRequests,saveClockDayAdjustments} from '../infrastructure/HrWorkspaceService';
import {weekdayIndex} from '../domain/assessEmployeePunches';
import {Button} from '../../../shared/ui/Button';
import {Card} from '../../../shared/ui/Card';

type Employee=HrEmployeeRow&{companyId:string;companyName:string;tenantId:string};
type Day={date:string;scheduled:number;worked:number|null;status:string;difference:number|null;excusedHoliday?:boolean;draft?:ClockDayDraft|undefined};
type Punch='entry'|'lunch_out'|'lunch_in'|'exit';
const punchLabels:Record<Punch,string>={entry:'Entrada',lunch_out:'Saída para almoço',lunch_in:'Retorno do almoço',exit:'Saída final'};
type Summary={employee:Employee;planned:number;worked:number;positive:number;negative:number;days:Day[];incomplete:number;hasSchedule:boolean};
const fmt=(minutes:number)=>{const abs=Math.abs(Math.round(minutes));return (minutes<0?'-':'')+String(Math.floor(abs/60)).padStart(2,'0')+'h'+String(abs%60).padStart(2,'0');};
const dateLabel=(value:string)=>value.slice(8,10)+'/'+value.slice(5,7);
const isNationalHoliday=(date:string)=>{const [year=0]=date.split('-').map(Number);const fixed=new Set(['01-01','04-21','05-01','09-07','10-12','11-02','11-15','11-20','12-25']);if(fixed.has(date.slice(5)))return true;const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k+7)%7,m=Math.floor((a+11*h+22*l)/451);const easterMonth=Math.floor((h+l-7*m+114)/31);const easterDay=(h+l-7*m+114)%31+1;const easter=new Date(Date.UTC(year,easterMonth-1,easterDay));const friday=new Date(easter.getTime()-2*86400000).toISOString().slice(0,10);return date===friday;};
const pendingDay=(d:Day)=>Boolean(d.draft)||!d.excusedHoliday&&!['Feriado nacional · compensado','Atestado médico','Férias','Folga registrada','Falta registrada'].includes(d.status)&&(d.difference!==0||d.status!=='Completo')||d.status.includes('revisar');
const statusOf=(r:Summary)=>!r.hasSchedule?'Jornada não cadastrada':r.days.some(d=>d.draft)?'Previsão pendente':r.incomplete||r.days.some(d=>pendingDay(d)&&d.worked===null)?'Ponto incompleto':r.days.some(pendingDay)?'Revisar registros':'OK';
const statusClass=(status:string)=>status==='Ponto incompleto'?'hr-monthly__status--danger':(status==='Revisar registros'||status==='Previsão pendente')?'hr-monthly__status--warning':status==='OK'?'hr-monthly__status--ok':'hr-monthly__status--neutral';


const kinds=Object.keys(punchLabels) as Punch[];
function normalizeTime(raw:string):string|null{
 const value=raw.trim();if(!value)return null;
 let h='',m='00';
 if(value.includes(':')){const parts=value.split(':');if(parts.length!==2)return null;h=parts[0]??'';m=parts[1]??'';}
 else if(/^\d{1,4}$/.test(value)){h=value.length<=2?value:value.slice(0,-2);if(value.length>2)m=value.slice(-2);}
 else return null;
 if(!/^\d{1,2}$/.test(h)||!/^\d{1,2}$/.test(m)||Number(h)>23||Number(m)>59)return null;
 return h.padStart(2,'0')+':'+m.padStart(2,'0');
}
const mins=(t:string)=>Number(t.slice(0,2))*60+Number(t.slice(3));
function PendingDayEditor({day,employee,original,disabled,onSaved,onDraftSaved}:{day:Day;employee:Employee;original:Partial<Record<Punch,string>>;disabled:boolean;onSaved:(punches:Record<Punch,string>,worked:number,difference:number|null)=>void;onDraftSaved:(draft:ClockDayDraft)=>void}){
 const [values,setValues]=useState<Partial<Record<Punch,string>>>(()=>day.draft?draftPunches(day.draft):({...original}));
 const [reason,setReason]=useState(day.draft?.reason??'');
 const [confirmed,setConfirmed]=useState(false);
 const [saving,setSaving]=useState(false);
 const [saved,setSaved]=useState(false);
 const [error,setError]=useState('');
 const normalized=kinds.map(k=>normalizeTime(values[k]??''));
 const valid=normalized.every(t=>t!==null);
 const ordered=valid&&normalized.every((t,i)=>i===0||mins(t)>=mins(normalized[i-1]!));
 const worked=ordered?mins(normalized[1]!)-mins(normalized[0]!)+mins(normalized[3]!)-mins(normalized[2]!):null;
 const difference=worked!==null&&day.scheduled>0?applyDailyTolerance(worked-day.scheduled,[]):null;
 const dirty=kinds.some(k=>(values[k]??'')!==(original[k]??''));
 const changed=kinds.flatMap((kind,i)=>normalized[i]!==null&&normalized[i]!==original[kind]?[{punchKind:kind,correctedTime:normalized[i]!,originalTime:original[kind]??null}]:[]);
 const future=(now:string)=>day.date>now.slice(0,10)||day.date===now.slice(0,10)&&normalized.some(t=>t!==null&&t>now.slice(11,16));
 const localNow=new Date().toLocaleString('sv-SE',{timeZone:'America/Sao_Paulo',hour12:false});
 const isFuture=future(localNow);
 const status=isFuture&&ordered?'Previsão · não oficial':day.draft?'Aguardando confirmação':dirty?(!ordered?'Ponto incompleto':difference===null?'Revisar':difference===0?'Prévia OK':difference>0?'Excedente':'Faltante'):day.status;
 async function save(){
  if(saving||saved||disabled||!ordered||(!changed.length&&!day.draft))return;
  const now=new Date().toLocaleString('sv-SE',{timeZone:'America/Sao_Paulo',hour12:false});
  const forecast=future(now);
  if(reason.trim().length<5||(!forecast&&!confirmed)){setError(forecast?'Informe o motivo da previsão.':'Informe a justificativa e confirme os horários efetivamente trabalhados.');return;}
  const punches={entry:normalized[0]!,lunch_out:normalized[1]!,lunch_in:normalized[2]!,exit:normalized[3]!};
  setSaving(true);setError('');
  try{
   if(forecast){
    const draft=await saveClockDayDraft({tenantId:employee.tenantId,companyId:employee.companyId,employmentContractId:employee.employmentContractId,attendanceDate:day.date,reason:reason.trim(),punches});
    onDraftSaved(draft);return;
   }
   if(changed.length)await saveClockDayAdjustments({tenantId:employee.tenantId,companyId:employee.companyId,employmentContractId:employee.employmentContractId,attendanceDate:day.date,reason:reason.trim(),punches:changed});
   if(day.draft)await removeClockDayDraft(day.draft);
   setSaved(true);onSaved(punches,worked!,difference);
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível salvar o dia. Confira os registros e tente novamente.');}finally{setSaving(false);}
 }
 return <tr className={'hr-day-inline__row'+(dirty?' hr-day-inline__row--dirty':'')}>
 <td className="hr-day-inline__date"><strong>{dateLabel(day.date)}</strong> <small>{new Date(day.date+'T12:00:00Z').toLocaleDateString('pt-BR',{weekday:'long',timeZone:'UTC'}).replace('-feira','')}</small></td>
 {kinds.map(kind=><td key={kind}><input className="hr-day-inline__time" aria-label={punchLabels[kind]+' '+dateLabel(day.date)} inputMode="numeric" maxLength={5} placeholder="--:--" value={values[kind]??''} disabled={disabled||saving||saved} onChange={e=>{const raw=e.target.value;const time=/^\d{4}$/.test(raw)?normalizeTime(raw):null;setValues(prev=>({...prev,[kind]:time??raw}));setConfirmed(false);setError('');}} onBlur={()=>{const time=normalizeTime(values[kind]??'');if(time)setValues(prev=>({...prev,[kind]:time}));}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const inputs=Array.from(e.currentTarget.closest('tr')?.querySelectorAll<HTMLInputElement>('input.hr-day-inline__time')??[]);inputs[inputs.indexOf(e.currentTarget)+1]?.focus();}}}/></td>)}
 <td className="hr-day-inline__number">{dirty?worked===null?'—':(isFuture||day.draft?'Prev. ':'')+fmt(worked):day.worked===null?'—':fmt(day.worked)}</td>
 <td className="hr-day-inline__number">{(dirty?difference:day.difference)===null?'—':((dirty?difference:day.difference)??0)>0?'+'+fmt((dirty?difference:day.difference)??0):fmt((dirty?difference:day.difference)??0)}</td>
 <td><span className={'hr-monthly__status '+(status==='Prévia OK'?'hr-monthly__status--ok':'hr-monthly__status--warning')}>{status}</span></td>
 <td className="hr-day-inline__validation">{(dirty||error||saved||day.draft)?saved?<span role="status" className="hr-clock-edit__success">Salvo</span>:<div className="hr-day-inline__justify"><input aria-label={'Justificativa '+dateLabel(day.date)} value={reason} placeholder="Justificativa" disabled={saving||disabled} onChange={e=>setReason(e.target.value)}/>{isFuture?<small>Somente previsão; não entra no ponto oficial.</small>:<label className="hr-day-inline__confirm" title="Confirmo os horários efetivamente trabalhados."><input type="checkbox" checked={confirmed} disabled={saving||disabled} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo horários reais</label>}</div>:<span className="ui-muted">—</span>}{error&&<small role="alert" className="hr-clock-edit__error">{error}</small>}</td>
 <td><Button size="sm" disabled={disabled||saving||saved||(!dirty&&!day.draft)||!ordered||(!changed.length&&!day.draft)||(!isFuture&&!confirmed)||reason.trim().length<5} onClick={()=>void save()} aria-label={'Salvar dia '+dateLabel(day.date)} title={isFuture?'Salvar previsão':day.draft?'Confirmar horários reais':'Salvar dia'}><Save size={17} aria-hidden="true"/>{saving?'…':saved?'Salvo':isFuture?'Previsão':day.draft?'Confirmar':''}</Button></td></tr>;

}

export function HrMonthlyClockClosing({employees}:{employees:Employee[]}){
 const [month,setMonth]=useState(()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'}).slice(0,7));
 const [search,setSearch]=useState('');
 const [company,setCompany]=useState('');
 const [work,setWork]=useState('');
 const [selected,setSelected]=useState<string|null>(null);
 const [rows,setRows]=useState<Summary[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [refresh,setRefresh]=useState(0);const screenRevision=useScreenRefreshRevision();
 const [punchesByDay,setPunchesByDay]=useState<Map<string,Partial<Record<Punch,string>>>>(new Map());
 const [savedNotice,setSavedNotice]=useState('');

 const scopes=useMemo(()=>employees.map(e=>e.employmentContractId).filter(Boolean),[employees]);
 useEffect(()=>{let cancelled=false;const run=async()=>{
  setError('');setLoading(true);
  try{
   const start=month+'-01',end=month+'-'+String(new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate()).padStart(2,'0');
   const attendanceScopes=[...new Map(employees.map(e=>[e.tenantId+'|'+e.companyId,{tenantId:e.tenantId,companyId:e.companyId}])).values()];
   const [versions,events,adjustments,cancellations,attendance,requests,drafts]=await Promise.all([listWorkSchedulesForPeriod(scopes,start,end),listClockReportEvents(scopes,start,end),listClockAdjustments(scopes,start,end),listClockCancellations(scopes,start,end),listAttendanceForPeriod(attendanceScopes,start,end),listClockCorrectionRequests(scopes,start,end),listClockDayDrafts(scopes,start,end)]);
   if(cancelled)return;
   const reconciled=reconcileClockRecords(events,adjustments,cancellations);
   const punchMap=reconciled.records;
   const attendanceMap=new Map(attendance.map(a=>[a.employmentContractId+'|'+a.attendanceDate,a]));
   setPunchesByDay(new Map(punchMap));
   const parse=(v:string)=>{const [h=0,m=0]=v.split(':').map(Number);return h*60+m;};
   const today=new Date().toLocaleDateString('sv-SE',{timeZone:'America/Sao_Paulo'});
   const rawWorked=(p:Partial<Record<Punch,string>>)=>p.entry&&p.lunch_out&&p.lunch_in&&p.exit&&parse(p.entry)<=parse(p.lunch_out)&&parse(p.lunch_out)<=parse(p.lunch_in)&&parse(p.lunch_in)<=parse(p.exit)?parse(p.lunch_out)-parse(p.entry)+parse(p.exit)-parse(p.lunch_in):null;
   const result:Summary[]=employees.map(employee=>{
    const id=employee.employmentContractId;const days:Day[]=[];let planned=0,worked=0,positive=0,negative=0,incomplete=0,hasSchedule=false;
    const lastDay=Number(end.slice(8));
    for(let n=1;n<=lastDay;n++){
     const date=month+'-'+String(n).padStart(2,'0');
     const version=versions.filter(v=>v.employment_contract_id===id&&v.effective_on<=date).sort((a,b)=>b.effective_on.localeCompare(a.effective_on))[0];
     const punch=punchMap.get(id+'|'+date);
     const attendanceDay=attendanceMap.get(id+'|'+date);
     const justified=attendanceDay?.status==='medical_certificate'||attendanceDay?.status==='vacation'||attendanceDay?.status==='day_off'||attendanceDay?.status==='absence';
     const justifiedLabel=attendanceDay?.status==='medical_certificate'?'Atestado médico':attendanceDay?.status==='vacation'?'Férias':attendanceDay?.status==='absence'?'Falta registrada':'Folga registrada';
      const recorded=Boolean(punch&&Object.values(punch).some(Boolean));
      if(!version){if(recorded){const raw=rawWorked(punch??{});if(raw!==null)worked+=raw;else incomplete++;days.push({date,scheduled:0,worked:raw,status:raw===null?'Ponto incompleto · sem jornada':'Sem jornada cadastrada',difference:null});}continue;}
      hasSchedule=true;
      const localHoliday=attendanceDay?.holidayName;
      const holiday=Boolean(localHoliday)||isNationalHoliday(date);
      const schedule=version.weekdays[weekdayIndex(date)];
      if(!schedule?.active){if(recorded){const raw=rawWorked(punch??{});if(raw!==null)worked+=raw;else incomplete++;days.push({date,scheduled:0,worked:raw,status:'Registro em folga · revisar',difference:null});}else if(justified){days.push({date,scheduled:0,worked:null,status:justifiedLabel,difference:null});}continue;}
     const scheduled=scheduledDayMinutes(schedule);
     if(!holiday)planned+=scheduled;
     if(!recorded){if(holiday){days.push({date,scheduled:0,worked:null,status:localHoliday||'Feriado nacional · compensado',difference:null,excusedHoliday:true});continue;}if(justified){days.push({date,scheduled,worked:null,status:justifiedLabel,difference:null});continue;}if(attendanceDay?.status==='present'||attendanceDay?.checkIn||attendanceDay?.checkOut){if(!reconciled.dayCancelled(id+'|'+date)){incomplete++;days.push({date,scheduled,worked:null,status:'Ponto incompleto · presença no resumo RH, sem batidas válidas',difference:null});continue;}}if(date<today){const canceled=reconciled.dayCancelled(id+'|'+date);days.push({date,scheduled,worked:null,status:canceled?'Registros cancelados':'Sem marcações · revisar',difference:null});}continue;}
     if(holiday){const raw=rawWorked(punch??{});if(raw!==null)worked+=raw;else incomplete++;days.push({date,scheduled:0,worked:raw,status:raw===null?'Ponto incompleto · feriado':'Trabalho em feriado · revisar',difference:null});continue;}
     const result=assessEmployeePunches(versions,id,date,punch??{});
     if(!result||result.status!=='complete'||result.workedMinutes===null){incomplete++;const missing=([['entry','entrada'],['lunch_out','saída almoço'],['lunch_in','retorno almoço'],['exit','saída final']] as const).filter(([kind])=>!punch?.[kind]).map(([,label])=>label);days.push({date,scheduled,worked:null,status:missing.length?'Ponto incompleto · falta '+missing.join(', '):'Ponto inconsistente · revisar',difference:null});continue;}
     // CLT art. 58, §1º: desconsiderar pequenas variações somente quando
     // CADA marcação estiver dentro da tolerância e a soma absoluta do dia <= 10 min.
     // Ultrapassado qualquer limite, considerar a diferença integral, sem deduzir franquia.
     const scheduledPunches=[schedule.entry,schedule.lunchOut,schedule.lunchIn,schedule.exit].map(parse);
     const actualPunches=[punch!.entry!,punch!.lunch_out!,punch!.lunch_in!,punch!.exit!].map(parse);
     const deviations=actualPunches.map((actual,i)=>Math.abs(actual-scheduledPunches[i]!));
     const diff=applyDailyTolerance(result.workedMinutes-scheduled,deviations,version.tolerance_minutes);
     worked+=result.workedMinutes;if(diff>0)positive+=diff;else if(diff<0)negative+=-diff;
     days.push({date,scheduled,worked:result.workedMinutes,status:'Completo',difference:diff});
    }
    for(const draft of drafts.filter(d=>d.employment_contract_id===id)){
     const existing=days.find(d=>d.date===draft.attendance_date);
     if(existing){existing.draft=draft;continue;}
     const version=versions.filter(v=>v.employment_contract_id===id&&v.effective_on<=draft.attendance_date).sort((a,b)=>b.effective_on.localeCompare(a.effective_on))[0];
     const schedule=version?.weekdays[weekdayIndex(draft.attendance_date)];
     const holiday=Boolean(attendanceMap.get(id+'|'+draft.attendance_date)?.holidayName)||isNationalHoliday(draft.attendance_date);
     days.push({date:draft.attendance_date,scheduled:schedule&&!holiday?scheduledDayMinutes(schedule):0,worked:null,difference:null,status:'Sem marcações oficiais',draft});
    }
    days.sort((a,b)=>a.date.localeCompare(b.date));
    for(const day of days){const review=requests.filter(r=>r.employment_contract_id===id&&r.attendance_date===day.date&&r.status==='pending');if(review.length)day.status+=' · revisar: '+review.length+' batida(s) aguardando RH';}
    return {employee,planned,worked,positive,negative,days,incomplete,hasSchedule};
   });
   setRows(result);
  }catch(e){if(!cancelled)setError(e instanceof Error?e.message:'Falha ao consultar o ponto.');}
  finally{if(!cancelled)setLoading(false);}
 };void run();return()=>{cancelled=true;};},[month,scopes,employees,refresh,screenRevision]);
 // Apply only the day confirmed by the atomic database write. Do not reload the entire month.
 function applySavedDay(employeeId:string,day:Day,punches:Record<Punch,string>,worked:number,difference:number|null){
  setPunchesByDay(previous=>new Map(previous).set(employeeId+'|'+day.date,punches));
  setRows(previous=>previous.map(r=>{
   if(r.employee.employmentContractId!==employeeId)return r;
   const old=r.days.find(d=>d.date===day.date);if(!old)return r;
   const review=old.status.includes(' · revisar: ')?old.status.slice(old.status.indexOf(' · revisar: ')):'';
   const special=old.scheduled===0||old.excusedHoliday||['Atestado médico','Férias','Folga registrada','Falta registrada'].some(s=>old.status.startsWith(s));
   const next:Day={...old,draft:undefined,worked,difference:special?null:difference,status:special?'Registro em dia especial · revisar'+review:'Completo'+review};
   const days=r.days.map(d=>d.date===old.date?next:d);
   const incomplete=days.filter(d=>d.worked===null&&(d.status.startsWith('Ponto incompleto')||d.status.startsWith('Ponto inconsistente')||d.status.startsWith('Registro em folga'))).length;
   return {...r,days,incomplete,worked:r.worked-(old.worked??0)+worked,positive:r.positive-Math.max(0,old.difference??0)+Math.max(0,next.difference??0),negative:r.negative-Math.max(0,-(old.difference??0))+Math.max(0,-(next.difference??0))};
  }));
  setSavedNotice('Dia '+dateLabel(day.date)+' salvo. Totais atualizados.');
 }
 function applyDraft(employeeId:string,draft:ClockDayDraft){
  setRows(previous=>previous.map(r=>r.employee.employmentContractId===employeeId?{...r,days:r.days.map(d=>d.date===draft.attendance_date?{...d,draft}:d)}:r));
  setSavedNotice('Previsão de '+dateLabel(draft.attendance_date)+' salva. Aguardando confirmação dos horários reais.');
 }
 const visible=rows.filter(r=>(!company||r.employee.companyId===company)&&(!work||r.employee.costCenterName===work)&&r.employee.fullName.toLocaleLowerCase('pt-BR').includes(search.toLocaleLowerCase('pt-BR'))).sort((a,b)=>a.employee.fullName.localeCompare(b.employee.fullName,'pt-BR'));
 const pendingCount=visible.filter(r=>statusOf(r)!=='OK').length;
 const totals=visible.reduce((a,r)=>({positive:a.positive+r.positive,negative:a.negative+r.negative}),{positive:0,negative:0});
 const exportCsv=()=>{const lines=[['Colaborador','Empresa','Obra','Previstas','Trabalhadas','Excedentes','Faltantes','Saldo preliminar','Pendências'],...visible.map(r=>[r.employee.fullName,r.employee.companyName,r.employee.costCenterName??'',fmt(r.planned),fmt(r.worked),fmt(r.positive),fmt(r.negative),fmt(r.positive-r.negative),String(r.days.filter(pendingDay).length)])];const csv='\uFEFF'+lines.map(line=>line.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='fechamento-ponto-'+month+'.csv';a.click();URL.revokeObjectURL(url);};
 return <div className="hr-workspace__content hr-monthly">
  <Card className="hr-monthly__filter-card"><div className="hr-monthly__toolbar"><h2 className="hr-monthly__title">Ponto Digital</h2>
  <div className="hr-monthly__filters">
   <label>Competência <input aria-label="Competência" type="month" value={month} onChange={e=>{setSelected(null);setSavedNotice('');setRows([]);setMonth(e.target.value);}} /></label>
   <label>Empresa <select value={company} onChange={e=>setCompany(e.target.value)}><option value="">Todas</option>{[...new Map(employees.map(e=>[e.companyId,e.companyName])).entries()].map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
   <label>Obra <select value={work} onChange={e=>setWork(e.target.value)}><option value="">Todas</option>{[...new Set(employees.map(e=>e.costCenterName).filter((v):v is string=>Boolean(v)))].sort().map(name=><option key={name} value={name}>{name}</option>)}</select></label>
   <label>Colaborador <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar nome" /></label>
  </div><div className="hr-monthly__actions"><Button size="sm" variant="secondary" onClick={exportCsv} disabled={loading||!visible.length}>Exportar CSV</Button></div></div></Card>
  {error&&<Card><p role="alert" className="hr-monthly__error">{error}</p></Card>}
  {loading&&<p role="status" className="hr-monthly__compact-feedback">Consultando marcações…</p>}
  {savedNotice&&!loading&&<p role="status" className="hr-monthly__compact-feedback hr-clock-edit__success">{savedNotice}</p>}
  {(!loading||rows.length>0)&&<><div className="hr-monthly__metrics hr-monthly__compact-metrics">
   {[['Colaboradores',String(visible.length)],['Com pendências',String(pendingCount)],['Excedentes',fmt(totals.positive)],['Faltantes',fmt(totals.negative)]].map(([label,value],i)=>{const MetricIcon=[UsersRound,AlertCircle,TrendingUp,TrendingDown][i]!;return <div key={label} className={'hr-monthly__compact-metric hr-monthly__compact-metric--'+i}><MetricIcon size={17} aria-hidden="true"/><span>{label}</span><strong>{value}</strong></div>;})}
  </div><Card><div className="hr-monthly__list-head"><div><h3 className="hr-monthly__list-title">Colaboradores</h3></div><Button size="sm" variant="secondary" onClick={()=>{setSavedNotice('');setRefresh(v=>v+1);}} disabled={loading}>Atualizar</Button></div><div className="hr-monthly__scroll"><table className="hr-monthly__table"><thead><tr>{['Colaborador','Previstas','Trabalhadas','Excedente','Faltante','Saldo','Situação'].map(t=><th key={t} className="hr-monthly__th">{t}</th>)}</tr></thead><tbody>{visible.map(r=><Fragment key={r.employee.employmentContractId}><tr className={selected===r.employee.employmentContractId?'hr-monthly__selected':''}><td className="hr-monthly__td hr-monthly__name"><button type="button" aria-expanded={selected===r.employee.employmentContractId} onClick={()=>setSelected(selected===r.employee.employmentContractId?null:r.employee.employmentContractId)} className="hr-monthly__employee">{r.employee.fullName} <span aria-hidden="true">{selected===r.employee.employmentContractId?'▴':'▾'}</span></button><div><small>{r.employee.costCenterName??r.employee.companyName}</small></div></td>{[r.hasSchedule?fmt(r.planned):'—',r.days.some(d=>d.worked!==null)?fmt(r.worked):'—',r.hasSchedule?fmt(r.positive):'—',r.hasSchedule?fmt(r.negative):'—',r.hasSchedule?fmt(r.positive-r.negative):'—'].map((v,i)=><td key={i} data-label={['Previstas','Trabalhadas','Excedente','Faltante','Saldo'][i]} className="hr-monthly__td hr-monthly__nowrap">{v}</td>)}<td data-label="Situação" className="hr-monthly__td"><button type="button" aria-expanded={selected===r.employee.employmentContractId} onClick={()=>setSelected(selected===r.employee.employmentContractId?null:r.employee.employmentContractId)} className={'hr-monthly__status hr-day-inline__status-button '+statusClass(statusOf(r))}>{statusOf(r)}</button></td></tr>
 {selected===r.employee.employmentContractId&&<tr className="hr-day-inline__expanded"><td colSpan={7}><section className="hr-day-inline" aria-label={'Pendências de '+r.employee.fullName}><div className="hr-day-inline__head"><strong>{r.days.filter(pendingDay).length} dia(s) com pendências</strong></div>{r.days.some(pendingDay)?<div className="hr-day-inline__scroll"><table className="hr-day-inline__table"><thead><tr>{['Dia','Entrada','Saída almoço','Retorno almoço','Saída final','Trabalhadas','Diferença','Situação','Justificativa / confirmação','Salvar'].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{r.days.filter(pendingDay).map(day=>{const original=punchesByDay.get(r.employee.employmentContractId+'|'+day.date)??{};return <PendingDayEditor key={day.date+'|'+(day.draft?.updated_at??'')+'|'+kinds.map(k=>original[k]??'').join('|')} day={day} employee={r.employee} original={original} disabled={loading||Boolean(error)} onSaved={(punches,worked,difference)=>applySavedDay(r.employee.employmentContractId,day,punches,worked,difference)} onDraftSaved={draft=>applyDraft(r.employee.employmentContractId,draft)}/>;})}</tbody></table></div>:<p className="hr-clock-edit__success">{r.hasSchedule?'OK · Nenhum dia pendente.':'Jornada não cadastrada. Confira o cadastro do colaborador.'}</p>}</section></td></tr>}
 </Fragment>)}</tbody></table></div>{!visible.length&&<p>Nenhum colaborador encontrado.</p>}</Card>
  <p className="ui-muted hr-monthly__note">Previsões não integram horas oficiais nem folha até confirmação. Saldos provisórios. Dias sem marcação são sinalizados somente após o dia transcorrer; feriados nacionais e municipais registrados são identificados separadamente. Ausências justificadas, escalas especiais, compensações e aprovação de horas extras dependem de validação do RH. Nenhuma hora é paga automaticamente.</p></>}
 </div>;
}
