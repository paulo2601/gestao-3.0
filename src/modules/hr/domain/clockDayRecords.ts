export const clockKinds=['entry','lunch_out','lunch_in','exit'] as const;
export type ClockKind=typeof clockKinds[number];
export type DayPunches=Partial<Record<ClockKind,string>>;
type Event={employment_contract_id:string;punch_kind:string;captured_at:string};
type Adjustment={employment_contract_id:string;attendance_date:string;punch_kind:ClockKind;corrected_time:string;created_at:string};
type Cancellation={employment_contract_id:string;attendance_date:string;punch_kind:ClockKind|'all';cancelled_at:string};
const validKind=(kind:string):kind is ClockKind=>clockKinds.some(k=>k===kind);
export function reconcileClockRecords(events:readonly Event[],adjustments:readonly Adjustment[],cancellations:readonly Cancellation[]){
 const records=new Map<string,DayPunches>();
 const cancelledAt=new Map<string,number>();
 const cancelledDays=new Set<string>();
 for(const c of cancellations){
  const key=c.employment_contract_id+'|'+c.attendance_date;
  const punchKey=key+'|'+c.punch_kind;
  cancelledAt.set(punchKey,Math.max(cancelledAt.get(punchKey)??0,Date.parse(c.cancelled_at)));
  if(c.punch_kind==='all')cancelledDays.add(key);
 }
 const cutoff=(key:string,kind:ClockKind)=>Math.max(cancelledAt.get(key+'|all')??0,cancelledAt.get(key+'|'+kind)??0);
 const put=(key:string,kind:ClockKind,time:string)=>{const row=records.get(key)??{};row[kind]=time.slice(0,5);records.set(key,row);};
 for(const event of [...events].sort((a,b)=>a.captured_at.localeCompare(b.captured_at))){
  if(!validKind(event.punch_kind))continue;
  const local=new Date(event.captured_at).toLocaleString('sv-SE',{timeZone:'America/Sao_Paulo',hour12:false});
  const key=event.employment_contract_id+'|'+local.slice(0,10);
  if(Date.parse(event.captured_at)>cutoff(key,event.punch_kind))put(key,event.punch_kind,local.slice(11,16));
 }
 for(const a of [...adjustments].sort((a,b)=>a.created_at.localeCompare(b.created_at))){
  const key=a.employment_contract_id+'|'+a.attendance_date;
  if(Date.parse(a.created_at)>cutoff(key,a.punch_kind))put(key,a.punch_kind,a.corrected_time);
 }
 return {records,wasCancelled:(key:string,kind:ClockKind)=>cutoff(key,kind)>0&&!records.get(key)?.[kind],dayCancelled:(key:string)=>cancelledDays.has(key)&&!clockKinds.some(kind=>records.get(key)?.[kind])};
}
export function clockRecordStatus(input:{count:number;attendanceStatus?:string|undefined;summaryOnly?:boolean;cancelled?:boolean}):string{
 const {count,attendanceStatus,summaryOnly,cancelled}=input;
 const labels:Record<string,string>={medical_certificate:'Atestado',vacation:'Férias',day_off:'Folga',absence:'Falta',other:'Outro'};
 const justified=attendanceStatus?labels[attendanceStatus]:undefined;
 if(justified)return count>0?justified+' · revisar ponto':justified;
 if(cancelled&&count===0)return 'Cancelado';
 if(count===4)return 'Presente';
 if(count>0||summaryOnly||attendanceStatus==='present')return 'Ponto incompleto';
 return 'Sem registro';
}
