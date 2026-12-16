import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';

export type ReviewRow={target_id:string;description:string;planned:number|string;free_balance:number|string;protected_reserve:number|string;physical_value:number|string;reserve_executed:number|string;reserve_needed:number|string;blocked_reason:string|null};

export async function loadInfrastructureCloseReview(measurementId:string):Promise<ReviewRow[]>{
 const result=await getSupabaseClient().rpc('infrastructure_measurement_close_review',{p_measurement_id:measurementId}).returns<ReviewRow[]>();
 if(result.error)throw result.error;
 return result.data??[];
}

export async function closeInfrastructureMeasurement(measurementId:string,authorization:number):Promise<void>{
 if(!Number.isFinite(authorization)||authorization<0)throw new Error('Valor de autorização inválido.');
 const result=await getSupabaseClient().rpc('set_measurement_status',{p_measurement_id:measurementId,p_action:'close',p_reason:authorization>0?'AUTORIZAR_RESERVA:'+authorization.toFixed(2):null});
 if(result.error)throw result.error;
}
