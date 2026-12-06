import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';

export type VacationScope={tenantId:string;companyId:string;employmentContractId:string};
export type PastVacation={id:string;start:string;end:string;notes:string};
export type VacationReview=VacationScope&{pastGozo?:PastVacation[];cycleStart:string;acquisitionStart:string;acquisitionEnd:string;concessionEnd:string;entitlementDays:number;externalTakenDays:number;soldDays:number;notes:string};
type DbRow={tenant_id:string;company_id:string;employment_contract_id:string;cycle_start:string;acquisition_start:string;acquisition_end:string;concession_end:string;entitlement_days:number;external_taken_days:number;sold_days:number;notes:string};
export async function listVacationReviews(scopes:readonly {tenantId:string;companyId:string}[]):Promise<VacationReview[]>{
 const client=getSupabaseClient();
 const rows=await Promise.all(scopes.map(async scope=>{
  const [reviewResult,pastResult]=await Promise.all([client.from('hr_vacation_cycle_reviews').select('tenant_id,company_id,employment_contract_id,cycle_start,acquisition_start,acquisition_end,concession_end,entitlement_days,external_taken_days,sold_days,notes').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<DbRow[]>(),client.from('hr_vacation_past_gozo').select('id,employment_contract_id,cycle_start,starts_on,ends_on,notes').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<{id:string;employment_contract_id:string;cycle_start:string;starts_on:string;ends_on:string;notes:string}[]>()]);
  if(reviewResult.error||pastResult.error)throw Error(reviewResult.error?.message??pastResult.error?.message??'Erro ao consultar férias');
  return (reviewResult.data??[]).map(r=>({tenantId:r.tenant_id,companyId:r.company_id,employmentContractId:r.employment_contract_id,cycleStart:r.cycle_start,acquisitionStart:r.acquisition_start,acquisitionEnd:r.acquisition_end,concessionEnd:r.concession_end,entitlementDays:r.entitlement_days,externalTakenDays:r.external_taken_days,soldDays:r.sold_days,notes:r.notes,pastGozo:(pastResult.data??[]).filter(h=>h.employment_contract_id===r.employment_contract_id&&h.cycle_start===r.cycle_start).map(h=>({id:h.id,start:h.starts_on,end:h.ends_on,notes:h.notes}))}));
 }));
 return rows.flat();
}
export async function saveVacationReview(r:VacationReview):Promise<void>{
 const client=getSupabaseClient();
 const {error}=await client.from('hr_vacation_cycle_reviews').upsert({tenant_id:r.tenantId,company_id:r.companyId,employment_contract_id:r.employmentContractId,cycle_start:r.cycleStart,acquisition_start:r.acquisitionStart,acquisition_end:r.acquisitionEnd,concession_end:r.concessionEnd,entitlement_days:r.entitlementDays,external_taken_days:r.externalTakenDays,sold_days:r.soldDays,notes:r.notes,reviewed_at:new Date().toISOString()},{onConflict:'tenant_id,company_id,employment_contract_id,cycle_start'});
 if(error)throw Error(error.message);
}
export async function scheduleReviewedVacation(scope:VacationScope,cycleStart:string,start:string,end:string,notes:string):Promise<void>{
 const {error}=await getSupabaseClient().rpc('hr_schedule_reviewed_vacation',{p_tenant:scope.tenantId,p_company:scope.companyId,p_contract:scope.employmentContractId,p_cycle:cycleStart,p_start:start,p_end:end,p_notes:notes});
 if(error)throw Error(error.message);
}

export async function recordPastVacation(scope:VacationScope,cycleStart:string,start:string,end:string,notes:string,alreadyCounted:boolean):Promise<void>{
 const {error}=await getSupabaseClient().from('hr_vacation_past_gozo').insert({tenant_id:scope.tenantId,company_id:scope.companyId,employment_contract_id:scope.employmentContractId,cycle_start:cycleStart,starts_on:start,ends_on:end,notes:notes.trim(),already_counted:alreadyCounted});
 if(error)throw Error(error.message);
}

export async function replaceFutureVacation(scope:VacationScope,cycleStart:string,original:{id:string;start:string;end:string},start:string,end:string,notes:string,past:boolean):Promise<void>{
 const {error}=await getSupabaseClient().rpc('hr_replace_future_vacation',{p_tenant:scope.tenantId,p_company:scope.companyId,p_contract:scope.employmentContractId,p_cycle:cycleStart,p_occurrence:original.id,p_old_start:original.start,p_old_end:original.end,p_start:start,p_end:end,p_notes:notes,p_past:past});
 if(error)throw Error(error.message);
}
