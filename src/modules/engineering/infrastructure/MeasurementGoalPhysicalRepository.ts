import { loadInfrastructurePricingGroups } from './InfrastructurePricingRepository';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import {aggregateExternalExecution,type ExternalServiceExecution,type ExternalExecutionEntry} from '../domain/externalServiceExecution';
import type { MeasurementParityModel } from './LegacyMeasurementParityRepository';

export async function loadMeasurementGoalPhysicalQuantities(model:MeasurementParityModel):Promise<Map<string,{quantity:number;unit:string}>> {
 const physicalByAddendum=new Map<string,{quantity:number;unit:string}>();
 const addendumIds=[...new Set(model.origins.filter(origin=>origin.type==='addendum').flatMap(origin=>origin.services.filter(service=>service.targetKind==='addendum').map(service=>service.targetId)))];
 if(!addendumIds.length)return physicalByAddendum;
 const db=getSupabaseClient();
 const {data:links,error:linkError}=await db.from('engineering_goal_physical_service_links').select('addendum_line_id,control_item_id,physical_quantity,physical_unit').in('addendum_line_id',addendumIds);
 if(linkError)throw linkError;
 const itemIds=[...new Set((links??[]).filter(link=>link.control_item_id).map(link=>String(link.control_item_id)))];
 (links??[]).forEach(link=>{if(!link.control_item_id&&Number(link.physical_quantity)>0&&link.physical_unit)physicalByAddendum.set(String(link.addendum_line_id),{quantity:Number(link.physical_quantity),unit:String(link.physical_unit)});});
 if(!itemIds.length)return physicalByAddendum;
 const {data:items,error:itemError}=await db.from('engineering_service_control_items').select('id,unit,contracted_quantity,control_id').in('id',itemIds);
 if(itemError)throw itemError;
 const controlIds=[...new Set((items??[]).map(item=>String(item.control_id)))];
 if(!controlIds.length)return physicalByAddendum;
 const {data:controls,error:controlError}=await db.from('engineering_service_controls').select('id,contract_id').in('id',controlIds);
 if(controlError)throw controlError;
 const validControlIds=new Set((controls??[]).filter(control=>control.contract_id===model.contractId).map(control=>String(control.id)));
 const itemById=new Map((items??[]).filter(item=>validControlIds.has(String(item.control_id))).map(item=>[String(item.id),item]));
 (links??[]).forEach(link=>{const item=itemById.get(String(link.control_item_id));if(item&&String(item.unit).toLowerCase()!=='vb'&&Number(item.contracted_quantity)>0)physicalByAddendum.set(String(link.addendum_line_id),{quantity:Number(item.contracted_quantity),unit:String(item.unit||'m')});});
 return physicalByAddendum;
}

export async function loadExternalServiceExecution(model:MeasurementParityModel,addendumIds:string[],competence?:string,measurementNumber?:string|number):Promise<Map<string,ExternalServiceExecution>> {
 const result=new Map<string,ExternalServiceExecution>();
 if(!addendumIds.length)return result;
 const db=getSupabaseClient();
 const {data:links,error:linkError}=await db.from('engineering_goal_physical_service_links').select('addendum_line_id,control_item_id').in('addendum_line_id',addendumIds);
 if(linkError)throw linkError;
 const linked=(links??[]).filter(row=>row.control_item_id);
 const itemIds=[...new Set(linked.map(row=>String(row.control_item_id)))];
 if(!itemIds.length)return result;
 const {data:items,error:itemError}=await db.from('engineering_service_control_items').select('id,control_id,contracted_quantity,unit_price,contracted_amount,category,unit').in('id',itemIds);
 if(itemError)throw itemError;
 const controlIds=[...new Set((items??[]).map(row=>String(row.control_id)))];
 if(!controlIds.length)return result;
 const {data:controls,error:controlError}=await db.from('engineering_service_controls').select('id,contract_id').in('id',controlIds);
 if(controlError)throw controlError;
 const validControlIds=new Set((controls??[]).filter(row=>row.contract_id===model.contractId).map(row=>String(row.id)));
 const validItems=(items??[]).filter(row=>validControlIds.has(String(row.control_id)));
 if(!validItems.length)return result;
 const entries:ExternalExecutionEntry[]=[];
 const pageSize=1000;
 for(let from=0;;from+=pageSize){
  const {data,error}=await db.from('engineering_service_control_entries').select('id,item_id,execution_date,executed_quantity').in('item_id',validItems.map(row=>String(row.id))).order('id').range(from,from+pageSize-1);
  if(error)throw error;
  const page=data??[];
  entries.push(...page.map(entry=>({itemId:String(entry.item_id),date:String(entry.execution_date),quantity:Number(entry.executed_quantity)})));
  if(page.length<pageSize)break;
 }
 const legacy=measurementNumber!=null&&Number(measurementNumber)<10;
 const legacyThrough=model.measurements.filter(m=>/^\d+$/.test(m.measurementNumber)&&Number(m.measurementNumber)<10&&['draft','closed','approved'].includes(m.status)).map(m=>m.competence.slice(0,7)).sort().pop();
 const originalPrices:Record<string,number>={'052dfc93-9c41-4235-a68c-b2b79a3ef950':101.2461,'bde9edeb-012a-46c2-a2a8-1d6eec0d72c9':22.5330,'8aafdd68-b371-42d5-9865-cce6b20d7479':10.0201,'ff466dbf-220a-411e-932a-1fa0513f20a6':31.2268};
 const opening:Record<string,{paid:number;meters:number}>={'052dfc93-9c41-4235-a68c-b2b79a3ef950':{paid:44850,meters:416.4},'bde9edeb-012a-46c2-a2a8-1d6eec0d72c9':{paid:5591.20,meters:200},'8aafdd68-b371-42d5-9865-cce6b20d7479':{paid:4450,meters:380},'ff466dbf-220a-411e-932a-1fa0513f20a6':{paid:20735.40,meters:664}};
 const validIds=new Set(validItems.map(item=>String(item.id)));
 const validLinks=linked.filter(link=>validIds.has(String(link.control_item_id))).map(link=>({targetId:String(link.addendum_line_id),itemId:String(link.control_item_id)}));
 return aggregateExternalExecution(validItems.map(item=>({id:String(item.id),unit:String(item.unit??''),category:typeof item.category==='string'?item.category:null,contractedQuantity:Number(item.contracted_quantity),contractedAmount:Number(item.contracted_amount),unitPrice:Number(item.unit_price),legacyPrice:originalPrices[String(item.id)],opening:opening[String(item.id)]})),validLinks,entries,competence,legacy,legacyThrough,await loadInfrastructurePricingGroups(model,validLinks));
}
