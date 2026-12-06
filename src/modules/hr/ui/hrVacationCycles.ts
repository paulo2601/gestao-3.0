import type {HrComplianceRecord} from '../infrastructure/HrWorkspaceService';
import type {VacationReview,VacationScope} from '../infrastructure/HrVacationRepository';
import {expiryFromMonths} from './hrComplianceDates';
export type VacationEmployee=VacationScope&{fullName:string;companyName:string;hiredOn:string;employmentType:string;contractStatus:string;costCenterName?:string|null};
export type VacationStatus='acquiring'|'review'|'available'|'soon'|'expired'|'scheduled'|'ongoing'|'completed';
export type VacationCycle={start:string;acquisitionStart:string;acquisitionEnd:string;concessionEnd:string;review:VacationReview|undefined;records:HrComplianceRecord[];reserved:number;used:number;available:number|null;status:VacationStatus};
export const vacationStatusLabels:Record<VacationStatus,string>={acquiring:'Em aquisição',review:'A conferir',available:'Adquiridas',soon:'Prazo próximo',expired:'Prazo vencido',scheduled:'Programadas',ongoing:'Em férias',completed:'Concluídas'};
export function shiftDay(date:string,n:number){const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
export function daysBetween(start:string,end:string){if(!start||!end||end<start)return 0;return Math.round((Date.parse(end)-Date.parse(start))/86400000)+1;}
export function vacationCycles(employee:VacationEmployee,records:HrComplianceRecord[],reviews:VacationReview[],today:string):VacationCycle[]{
 if(employee.employmentType!=='clt'||!employee.hiredOn||employee.hiredOn>today)return [];
 const own=records.filter(r=>r.employmentContractId===employee.employmentContractId&&r.kind==='vacation');
 const result:VacationCycle[]=[];
 for(let i=0;i<100;i++){
  const start=expiryFromMonths(employee.hiredOn,String(i*12)),next=expiryFromMonths(employee.hiredOn,String((i+1)*12)),limit=expiryFromMonths(employee.hiredOn,String((i+2)*12));
  if(!start||!next||!limit||start>today)break;
  const review=reviews.find(r=>r.employmentContractId===employee.employmentContractId&&r.companyId===employee.companyId&&r.cycleStart===start);
  const acquisitionStart=review?.acquisitionStart??start,acquisitionEnd=review?.acquisitionEnd??shiftDay(next,-1),concessionEnd=review?.concessionEnd??shiftDay(limit,-1);
  const linked=own.filter(r=>r.vacationCycleStart===start&&r.startsOn&&r.endsOn);
  const reserved=linked.reduce((sum,r)=>sum+daysBetween(r.startsOn!,r.endsOn!),0),used=linked.reduce((sum,r)=>sum+daysBetween(r.startsOn!,r.endsOn!<today?r.endsOn!:today),0);
  const available=review?review.entitlementDays-review.externalTakenDays-review.soldDays-reserved:null;
  const acquiring=today<=acquisitionEnd;
  let status:VacationStatus=acquiring?'acquiring':!review||available===null||available<0?'review':linked.some(r=>r.startsOn!<=today&&r.endsOn!>=today)?'ongoing':available>0&&concessionEnd<today?'expired':available>0&&concessionEnd<=shiftDay(today,90)?'soon':linked.some(r=>r.startsOn!>today)?'scheduled':available===0?'completed':'available';
  if(own.some(r=>!r.vacationCycleStart)&&!acquiring)status='review';
  result.push({start,acquisitionStart,acquisitionEnd,concessionEnd,review,records:linked,reserved,used,available,status});
 }
 return result.reverse();
}
export function vacationOverview(cycles:VacationCycle[]){return cycles.find(c=>c.status==='ongoing')??[...cycles].reverse().find(c=>c.status==='expired')??cycles.find(c=>c.status==='soon')??cycles.find(c=>c.status==='available'||c.status==='scheduled')??cycles.find(c=>c.status==='review')??cycles[0];}
