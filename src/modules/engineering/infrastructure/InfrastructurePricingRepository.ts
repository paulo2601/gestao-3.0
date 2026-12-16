import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import type { MeasurementParityModel } from './LegacyMeasurementParityRepository';
import type { PricingGroup } from '../domain/infrastructurePricing';
/** One group per contractual service; retain zero-amount closing periods as physical cutoffs. */
export function infrastructurePricingGroups(model:MeasurementParityModel,links:readonly {targetId:string;itemId:string}[]):PricingGroup[]{
 const targets=new Map<string,Set<string>>();
 for(const link of links){const ids=targets.get(link.targetId)??new Set<string>();ids.add(link.itemId);targets.set(link.targetId,ids);}
 const stages=new Map(model.origins.flatMap(o=>o.services).filter(s=>s.targetKind==='addendum').map(s=>[s.targetId,s]));
 const closed=model.measurements.filter(m=>m.status==='closed'||m.status==='approved');
 const closedIds=new Map(closed.map(m=>[m.id,m.competence.slice(0,7)]));
 return [...targets].flatMap(([id,ids])=>{
  const stage=stages.get(id);if(!stage)return [];
  const totals=new Map(closed.map(m=>[m.competence.slice(0,7),0]));
  for(const line of model.lines){const month=closedIds.get(line.measurementId);if(!month||line.targetKind!=='addendum'||line.targetId!==id)continue;totals.set(month,(totals.get(month)??0)+(line.exactGrossValue??line.measuredQuantity*line.unitPriceSnapshot));}
  return [{id,itemIds:[...ids],contracted:stage.contractedQuantity*stage.unitPrice,closures:[...totals].map(([month,amount])=>({month,amount:Math.round(amount*100)/100}))}];
 });
}

export async function loadInfrastructurePricingGroups(model:MeasurementParityModel,links:readonly {targetId:string;itemId:string}[]):Promise<PricingGroup[]>{
 const groups=infrastructurePricingGroups(model,links);
 const closed=new Map(model.measurements.filter(m=>m.status==='closed'||m.status==='approved').map(m=>[m.id,m.competence.slice(0,7)]));
 if(!groups.length||!closed.size)return groups;
 const client=getSupabaseClient(),byGroup=new Map(groups.map(g=>[g.id,g])),ids=[...closed.keys()];
 for(let offset=0;offset<ids.length;offset+=80){
  for(let from=0;;from+=500){
   const response=await client.from('infrastructure_reserve_releases').select('measurement_id,addendum_line_id,control_item_id,amount').in('measurement_id',ids.slice(offset,offset+80)).is('revoked_at',null).order('id').range(from,from+499).returns<{measurement_id:string;addendum_line_id:string;control_item_id:string;amount:number|string}[]>();
   if(response.error)throw response.error;
   const rows=response.data??[];
   for(const row of rows){const group=byGroup.get(row.addendum_line_id),month=closed.get(row.measurement_id);if(group&&month)group.reserveReleases=[...(group.reserveReleases??[]),{itemId:row.control_item_id,month,amount:Number(row.amount)}];}
   if(rows.length<500)break;
  }
 }
 return groups;
}
