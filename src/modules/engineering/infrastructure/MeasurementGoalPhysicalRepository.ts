import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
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

export async function loadExternalServiceExecution(model:MeasurementParityModel,addendumIds:string[],competence?:string,measurementNumber?:string|number):Promise<Map<string,{ratio:number;value:number}>> {
 const result=new Map<string,{ratio:number;value:number}>();
 if(!addendumIds.length)return result;
 const db=getSupabaseClient();
 const {data:links,error:linkError}=await db.from('engineering_goal_physical_service_links').select('addendum_line_id,control_item_id').in('addendum_line_id',addendumIds);
 if(linkError)throw linkError;
 const linked=(links??[]).filter(row=>row.control_item_id);
 const itemIds=[...new Set(linked.map(row=>String(row.control_item_id)))];
 if(!itemIds.length)return result;
 const {data:items,error:itemError}=await db.from('engineering_service_control_items').select('id,control_id,contracted_quantity,unit_price,contracted_amount,category').in('id',itemIds);
 if(itemError)throw itemError;
 const controlIds=[...new Set((items??[]).map(row=>String(row.control_id)))];
 if(!controlIds.length)return result;
 const {data:controls,error:controlError}=await db.from('engineering_service_controls').select('id,contract_id').in('id',controlIds);
 if(controlError)throw controlError;
 const validControlIds=new Set((controls??[]).filter(row=>row.contract_id===model.contractId).map(row=>String(row.id)));
 const validItems=(items??[]).filter(row=>validControlIds.has(String(row.control_id)));
 if(!validItems.length)return result;
 const {data:entries,error:entryError}=await db.from('engineering_service_control_entries').select('item_id,execution_date,executed_quantity').in('item_id',validItems.map(row=>String(row.id)));
 if(entryError)throw entryError;
 const quantities=new Map<string,number>();
 for(const entry of entries??[]){
  // A medição exibe apenas lançamentos do mês de competência, não o histórico acumulado.
  if(competence && String(entry.execution_date).slice(0,7)!==competence.slice(0,7))continue;
  quantities.set(String(entry.item_id),(quantities.get(String(entry.item_id))??0)+Number(entry.executed_quantity));
 }
 const legacy=measurementNumber!=null&&Number(measurementNumber)<10;
 const originalPrices:Record<string,number>={'052dfc93-9c41-4235-a68c-b2b79a3ef950':101.2461,'bde9edeb-012a-46c2-a2a8-1d6eec0d72c9':22.5330,'8aafdd68-b371-42d5-9865-cce6b20d7479':10.0201,'ff466dbf-220a-411e-932a-1fa0513f20a6':31.2268};
 const opening:Record<string,{paid:number;meters:number}>={'052dfc93-9c41-4235-a68c-b2b79a3ef950':{paid:44850,meters:416.4},'bde9edeb-012a-46c2-a2a8-1d6eec0d72c9':{paid:5591.20,meters:200},'8aafdd68-b371-42d5-9865-cce6b20d7479':{paid:4450,meters:380},'ff466dbf-220a-411e-932a-1fa0513f20a6':{paid:20735.40,meters:664}};
 const totals=new Map<string,{value:number;base:number}>();
 for(const link of linked){
  const item=validItems.find(row=>String(row.id)===String(link.control_item_id));
  if(!item||(legacy&&item.category==='Reserva'))continue;
  const contracted=Number(item.contracted_quantity);
  if(contracted<=0)continue;
  const start=opening[String(item.id)];
  const price=legacy?(originalPrices[String(item.id)]??Number(item.unit_price)):start?Math.max(0,Number(item.contracted_amount)-start.paid)/(contracted-start.meters):Number(item.contracted_amount)/contracted;
  const quantity=quantities.get(String(item.id))??0;
  const key=String(link.addendum_line_id);
  const total=totals.get(key)??{value:0,base:0};
  total.value+=Math.round(quantity*price*100)/100;
  total.base+=!legacy&&start?Number(item.contracted_amount):contracted*price;
  totals.set(key,total);
 }
 for(const [key,total] of totals)result.set(key,{ratio:total.base>0?total.value/total.base:0,value:Math.round(total.value*100)/100});
 return result;
}
