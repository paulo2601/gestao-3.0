import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';

export type ReviewRow={target_id:string;description:string;planned:number|string;free_balance:number|string;protected_reserve:number|string;physical_value:number|string;reserve_executed:number|string;reserve_needed:number|string;blocked_reason:string|null};

function isAmount(value:unknown):value is number|string{
 return (typeof value==='number'||(typeof value==='string'&&value.trim()!==''))&&Number.isFinite(Number(value));
}

function isReviewRow(value:unknown):value is ReviewRow{
 if(typeof value!=='object'||value===null)return false;
 const row=value as Record<string,unknown>;
 return typeof row.target_id==='string'&&typeof row.description==='string'
  &&isAmount(row.planned)&&isAmount(row.free_balance)&&isAmount(row.protected_reserve)
  &&isAmount(row.physical_value)&&isAmount(row.reserve_executed)&&isAmount(row.reserve_needed)
  &&(row.blocked_reason===null||typeof row.blocked_reason==='string');
}

/** Reject malformed responses rather than treating them as an empty, approved review. */
export function parseInfrastructureCloseReview(data:unknown):ReviewRow[]{
 if(!Array.isArray(data)||!data.every(isReviewRow))throw new Error('Resposta inválida na conferência de fechamento. Reconsulte antes de finalizar.');
 return data;
}

export async function loadInfrastructureCloseReview(measurementId:string):Promise<ReviewRow[]>{
 const result=await getSupabaseClient().rpc('infrastructure_measurement_close_review',{p_measurement_id:measurementId});
 if(result.error)throw result.error;
 const data:unknown=result.data;
 return parseInfrastructureCloseReview(data);
}

export async function closeInfrastructureMeasurement(measurementId:string,authorization:number):Promise<void>{
 if(!Number.isFinite(authorization)||authorization<0)throw new Error('Valor de autorização inválido.');
 const result=await getSupabaseClient().rpc('set_measurement_status',{p_measurement_id:measurementId,p_action:'close',p_reason:authorization>0?'AUTORIZAR_RESERVA:'+authorization.toFixed(2):null});
 if(result.error)throw result.error;
}
