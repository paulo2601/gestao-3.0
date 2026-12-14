export type StatementPeriodMode='month'|'year'|'custom';
export type StatementRange={start:string;end:string};
export function statementToday(now=new Date()):string{
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const part=(type:string)=>parts.find(p=>p.type===type)?.value??'';
 return part('year')+'-'+part('month')+'-'+part('day');
}
function validDate(value:string):boolean{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T00:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
export function statementRange(mode:StatementPeriodMode,month:string,year:string,custom:StatementRange,today:string):StatementRange|null{
 let start:string,end:string;
 if(mode==='month'){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return null;
  const y=Number(month.slice(0,4)),m=Number(month.slice(5));
  start=month+'-01';end=month+'-'+String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0');
 }else if(mode==='year'){
  if(!/^\d{4}$/.test(year))return null;start=year+'-01-01';end=year+'-12-31';
 }else{start=custom.start;end=custom.end;}
 if(!validDate(start)||!validDate(end)||start>end||start>today)return null;
 return {start,end:end>today?today:end};
}
export const statementRangeLabel=(range:StatementRange)=>[range.start,range.end].map(date=>date.split('-').reverse().join('/')).join(' a ');
