import { reconcileClockRecords } from '../domain/clockDayRecords';
import {assessEmployeePunches} from '../domain/assessEmployeePunches';
import type {DayAssessment} from '../domain/assessScheduledDay';
import {listClockReportEvents,listClockAdjustments,listClockCancellations,listWorkSchedulesForPeriod} from './HrWorkspaceService';
export type DailyScheduleAssessment={contractId:string;date:string;result:DayAssessment};
/** Consulta os registros reais e correções autorizadas, sem gravar descontos. */
export async function listDailyScheduleAssessments(contractIds:string[],start:string,end:string):Promise<DailyScheduleAssessment[]>{
 if(!contractIds.length)return [];
 const [events,adjustments,cancellations,versions]=await Promise.all([
  listClockReportEvents(contractIds,start,end),listClockAdjustments(contractIds,start,end),
  listClockCancellations(contractIds,start,end),listWorkSchedulesForPeriod(contractIds,start,end)
 ]);
 const {records}=reconcileClockRecords(events,adjustments,cancellations);
 const result:DailyScheduleAssessment[]=[];
 for(const [key,punches] of records){
  const separator=key.lastIndexOf('|'),contractId=key.slice(0,separator),date=key.slice(separator+1);
  // Dia integralmente cancelado não é ponto incompleto: não existem marcações válidas a apurar.
  if(!Object.values(punches).some(Boolean))continue;
  const assessment=assessEmployeePunches(versions,contractId,date,punches);
  if(assessment)result.push({contractId,date,result:assessment});
 }
 return result.sort((a,b)=>a.date.localeCompare(b.date)||a.contractId.localeCompare(b.contractId));
}
