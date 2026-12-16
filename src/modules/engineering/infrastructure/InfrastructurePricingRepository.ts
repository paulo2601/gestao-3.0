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
