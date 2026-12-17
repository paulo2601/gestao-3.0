/** Apuração preliminar de jornada: nunca altera o ponto original nem a folha. */
export type ScheduleDay = {active:boolean;entry:string;lunchOut:string;lunchIn:string;exit:string};
export type PunchTimes = {entry?:string|null;lunchOut?:string|null;lunchIn?:string|null;exit?:string|null};
export type DayAssessment = {status:'rest'|'incomplete'|'complete';scheduledMinutes:number;workedMinutes:number|null;lateMinutes:number|null;earlyExitMinutes:number|null;extraMinutes:number|null;requiresReview:boolean};
const toMinutes=(time:string):number|null=>{if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))return null;const [h=0,m=0]=time.split(':').map(Number);return h*60+m;};
/** Regra interna de apuração: tolerância de 10 minutos sobre o saldo líquido diário.
 * Não modifica os horários originais nem substitui a conferência da tolerância legal.
 */
export function applyDailyTolerance(rawDifference:number,_deviations:number[],_configuredTolerance=5):number{
 // A regra interna usa 10 minutos fixos de saldo líquido, independentemente da configuração por batida.
 void _configuredTolerance;
 return Number.isFinite(rawDifference)&&Math.abs(rawDifference)<=10?0:rawDifference;
}
/** The expected daily workload is derived from the effective schedule, never a fixed 44h divisor. */
export function scheduledDayMinutes(day:ScheduleDay):number{
 if(!day.active)return 0;
 const [entry,lunchOut,lunchIn,exit]=[day.entry,day.lunchOut,day.lunchIn,day.exit].map(toMinutes);
 if(entry==null||lunchOut==null||lunchIn==null||exit==null||entry>lunchOut||lunchOut>lunchIn||lunchIn>exit)return 0;
 return lunchOut-entry+exit-lunchIn;
}
export function scheduledWeekMinutes(days:readonly ScheduleDay[]):number{
 return days.reduce((sum,day)=>sum+scheduledDayMinutes(day),0);
}
export type Schedule42Pattern='preserve-friday'|'equal-days';
export function schedule42Hours(pattern:Schedule42Pattern):ScheduleDay[]{
 return Array.from({length:7},(_,i)=>({active:i<5,entry:'07:00',lunchOut:'12:00',lunchIn:'13:00',exit:pattern==='equal-days'?'16:24':i===4?'16:00':'16:30'}));
}
export function assessScheduledDay(day:ScheduleDay,punches:PunchTimes,toleranceMinutes=5):DayAssessment{
 const scheduled=[day.entry,day.lunchOut,day.lunchIn,day.exit].map(toMinutes);
 const scheduledMinutes=scheduledDayMinutes(day);
 if(!day.active)return {status:'rest',scheduledMinutes:0,workedMinutes:null,lateMinutes:null,earlyExitMinutes:null,extraMinutes:null,requiresReview:Object.values(punches).some(Boolean)};
 const actual=[punches.entry,punches.lunchOut,punches.lunchIn,punches.exit].map(v=>v?toMinutes(v):null);
 if(scheduled.some(v=>v===null)||actual.some(v=>v===null)||!(actual[0]!<=actual[1]!&&actual[1]!<=actual[2]!&&actual[2]!<=actual[3]!))
 return {status:'incomplete',scheduledMinutes,workedMinutes:null,lateMinutes:null,earlyExitMinutes:null,extraMinutes:null,requiresReview:true};
 const workedMinutes=(actual[1]!-actual[0]!)+(actual[3]!-actual[2]!);
 const lateMinutes=Math.max(0,actual[0]!-scheduled[0]!)+Math.max(0,actual[2]!-scheduled[2]!);
 const earlyExitMinutes=Math.max(0,scheduled[1]!-actual[1]!)+Math.max(0,scheduled[3]!-actual[3]!);
 const extraMinutes=Math.max(0,scheduled[0]!-actual[0]!)+Math.max(0,actual[1]!-scheduled[1]!)+Math.max(0,scheduled[2]!-actual[2]!)+Math.max(0,actual[3]!-scheduled[3]!);
 const deviations=actual.map((value,i)=>Math.abs(value!-scheduled[i]!));
 const adjustedDifference=applyDailyTolerance(workedMinutes-scheduledMinutes,deviations,toleranceMinutes);
 return {status:'complete',scheduledMinutes,workedMinutes,lateMinutes,earlyExitMinutes,extraMinutes,requiresReview:adjustedDifference!==0};
}
