import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import type {ClockKind} from '../domain/clockDayRecords';

export type ClockDayDraft={employment_contract_id:string;attendance_date:string;entry_time:string;lunch_out_time:string;lunch_in_time:string;exit_time:string;reason:string;updated_at:string};
const columns='employment_contract_id,attendance_date,entry_time,lunch_out_time,lunch_in_time,exit_time,reason,updated_at';
export function draftPunches(d:ClockDayDraft):Record<ClockKind,string>{
 return {entry:d.entry_time.slice(0,5),lunch_out:d.lunch_out_time.slice(0,5),lunch_in:d.lunch_in_time.slice(0,5),exit:d.exit_time.slice(0,5)};
}
export async function listClockDayDrafts(ids:string[],start:string,end:string):Promise<ClockDayDraft[]>{
 if(!ids.length)return [];
 const client=getSupabaseClient();
 const results=await Promise.all(Array.from({length:Math.ceil(ids.length/100)},(_,i)=>ids.slice(i*100,(i+1)*100)).map(async batch=>{
  const r=await client.from('employee_clock_day_drafts').select(columns).in('employment_contract_id',batch).gte('attendance_date',start).lte('attendance_date',end);
  if(r.error)throw r.error;
  return (r.data??[]) as ClockDayDraft[];
 }));
 return results.flat();
}
export async function saveClockDayDraft(input:{tenantId:string;companyId:string;employmentContractId:string;attendanceDate:string;reason:string;punches:Record<ClockKind,string>}):Promise<ClockDayDraft>{
 const client=getSupabaseClient();
 const auth=await client.auth.getUser();if(auth.error||!auth.data.user)throw new Error('Sessão inválida. Entre novamente.');
 const p=input.punches;
 const r=await client.from('employee_clock_day_drafts').upsert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,attendance_date:input.attendanceDate,entry_time:p.entry,lunch_out_time:p.lunch_out,lunch_in_time:p.lunch_in,exit_time:p.exit,reason:input.reason.trim(),changed_by:auth.data.user.id,updated_at:new Date().toISOString()},{onConflict:'employment_contract_id,attendance_date'}).select(columns).single();
 if(r.error)throw r.error;
 if(!r.data)throw new Error('Não foi possível confirmar a gravação da previsão.');
 return r.data as ClockDayDraft;
}
export async function removeClockDayDraft(d:ClockDayDraft):Promise<void>{
 const r=await getSupabaseClient().from('employee_clock_day_drafts').delete().eq('employment_contract_id',d.employment_contract_id).eq('attendance_date',d.attendance_date).eq('updated_at',d.updated_at).select('employment_contract_id');
 if(r.error||r.data?.length!==1)throw new Error('Previsão modificada ou não removida. Atualize a lista para conferir.');
}
