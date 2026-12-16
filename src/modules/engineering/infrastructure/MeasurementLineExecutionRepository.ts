import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
export interface LineExecution {
 id:string; measurementLineId:string; executionDate:string; executedQuantity:number; notes:string|null;
}
export async function loadLineExecutions(scope:{tenantId:string;companyId:string},lineIds:string[]):Promise<LineExecution[]>{
 return loadCompleteHistory(scope,[...new Set(lineIds)]);
}
export async function saveLineExecution(input:{measurementLineId:string;executionDate:string;quantity:number}){
 const client=getSupabaseClient();
 const response=await client.rpc('record_measurement_line_execution',{
  p_line_id:input.measurementLineId,p_execution_date:input.executionDate,p_quantity:input.quantity,p_notes:null
 });
 if(response.error)throw response.error;
 return response.data as string;
}

export async function updateLineExecution(input:{id:string;executionDate:string;quantity:number}):Promise<void>{
 const response=await getSupabaseClient().rpc('update_measurement_line_execution',{
  p_execution_id:input.id,p_execution_date:input.executionDate,p_quantity:input.quantity
 });
 if(response.error)throw response.error;
}
export async function deleteLineExecution(id:string):Promise<void>{
 const response=await getSupabaseClient().rpc('delete_measurement_line_execution',{p_execution_id:id});
 if(response.error)throw response.error;
}

export async function saveLineExecutionsBatch(input:{measurementLineIds:string[];executionDate:string;quantity:number}):Promise<void>{
 const response=await getSupabaseClient().rpc('record_measurement_line_executions_batch',{
  p_line_ids:input.measurementLineIds,p_execution_date:input.executionDate,p_quantity:input.quantity
 });
 if(response.error)throw response.error;
}

// Pagina cada lote para não perder lançamentos quando a consulta excede o limite do PostgREST.
export async function loadCompleteHistory(scope:{tenantId:string;companyId:string},lineIds:string[]):Promise<LineExecution[]>{
 const client=getSupabaseClient();
 const all:LineExecution[]=[];
 for(let offset=0;offset<lineIds.length;offset+=80){
  const batch=lineIds.slice(offset,offset+80);
  for(let page=0;;page++){
   const start=page*500;
   const {data,error}=await client.from('engineering_measurement_line_executions')
    .select('id,measurement_line_id,execution_date,executed_quantity,notes')
    .eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId)
    .in('measurement_line_id',batch).order('id',{ascending:true}).range(start,start+499);
   if(error)throw error;
   const rows=data??[];
   all.push(...rows.map(row=>({id:String(row.id),measurementLineId:String(row.measurement_line_id),executionDate:String(row.execution_date),executedQuantity:Number(row.executed_quantity),notes:row.notes as string|null})));
   if(rows.length<500)break;
  }
 }
 return all;
}

// Read execution rows by measurement, not thousands of individual measurement-line IDs.
// The inner FK join keeps the result scoped to the supplied measurements; RLS and company filters remain in force.
type ExecutionRow={id:string;measurement_line_id:string;execution_date:string;executed_quantity:number|string;notes:string|null};
export async function loadMeasurementExecutionHistory(scope:{tenantId:string;companyId:string},measurementIds:string[],signal?:AbortSignal):Promise<LineExecution[]>{
 const ids=[...new Set(measurementIds)];
 if(!ids.length)return [];
 const client=getSupabaseClient();
 const result:LineExecution[]=[];
 const limit=500;
 for(let offset=0;offset<ids.length;offset+=80){
  const batch=ids.slice(offset,offset+80);
  for(let from=0;;from+=limit){
   signal?.throwIfAborted();
   let query=client.from('engineering_measurement_line_executions')
    .select('id,measurement_line_id,execution_date,executed_quantity,notes,measurement_lines!inner(measurement_id)')
    .eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId)
    .in('measurement_lines.measurement_id',batch).order('id').range(from,from+limit-1);
   if(signal)query=query.abortSignal(signal);
   const response=await query.returns<ExecutionRow[]>();
   if(response.error)throw response.error;
   const rows=response.data??[];
   result.push(...rows.map(row=>({id:row.id,measurementLineId:row.measurement_line_id,executionDate:row.execution_date,executedQuantity:Number(row.executed_quantity),notes:row.notes})));
   if(rows.length<limit)break;
  }
 }
 return result;
}
