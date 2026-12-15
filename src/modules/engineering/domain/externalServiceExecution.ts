/** Physical quantities are independent of money and financial reserves. */
export interface ExternalPhysicalExecution {quantity:number;unit:string;monthQuantity:number;accumulatedQuantity:number}
export interface ExternalServiceExecution {ratio:number;value:number;accumulatedValue:number;physical:ExternalPhysicalExecution|null}
export interface ExternalExecutionItem {id:string;unit:string;category:string|null;contractedQuantity:number;contractedAmount:number;unitPrice:number;legacyPrice?:number|undefined;opening?:{paid:number;meters:number}|undefined}
export interface ExternalExecutionEntry {itemId:string;date:string;quantity:number}
export interface ExternalExecutionLink {targetId:string;itemId:string}

const money=(value:number)=>Math.round(value*100)/100;
const normalizeUnit=(unit:string)=>unit.trim().toLowerCase();
function price(item:ExternalExecutionItem,legacy:boolean){
 if(legacy)return item.legacyPrice??item.unitPrice;
 if(item.opening){const remaining=item.contractedQuantity-item.opening.meters;return remaining>0?Math.max(0,item.contractedAmount-item.opening.paid)/remaining:0;}
 return item.contractedQuantity>0?item.contractedAmount/item.contractedQuantity:0;
}
export function aggregateExternalExecution(items:readonly ExternalExecutionItem[],links:readonly ExternalExecutionLink[],entries:readonly ExternalExecutionEntry[],competence:string|undefined,legacy:boolean,legacyThrough:string|undefined):Map<string,ExternalServiceExecution>{
 const result=new Map<string,ExternalServiceExecution>();
 const month=competence?.slice(0,7);
 const itemsById=new Map(items.map(item=>[item.id,item]));
 const byItem=new Map<string,Map<string,number>>();
 for(const entry of entries){const months=byItem.get(entry.itemId)??new Map<string,number>();const key=entry.date.slice(0,7);months.set(key,(months.get(key)??0)+entry.quantity);byItem.set(entry.itemId,months);}
 const targets=new Map<string,Set<string>>();
 for(const link of links){const ids=targets.get(link.targetId)??new Set<string>();ids.add(link.itemId);targets.set(link.targetId,ids);}
 for(const [targetId,ids] of targets){
  let value=0,base=0,accumulatedValue=0;
  const physicalByUnit=new Map<string,ExternalPhysicalExecution>();
  for(const id of ids){
   const item=itemsById.get(id);
   if(!item||item.contractedQuantity<=0)continue;
   const reserve=item.category==='Reserva';
   const months=byItem.get(id)??new Map<string,number>();
   const accumulated=[...months.values()].reduce((sum,q)=>sum+q,0);
   const current=month?months.get(month)??0:accumulated;
   const currentPrice=price(item,legacy);
   if(!(legacy&&reserve)){
    value+=money(current*currentPrice);
    base+=!legacy&&item.opening?item.contractedAmount:item.contractedQuantity*currentPrice;
   }
   // Reconstruct the historical value using the same legacy/new price rule by competence.
   // It is execution valued at the applicable rate, not the amount billed.
   for(const [entryMonth,quantity] of months){
    const historicLegacy=legacyThrough!==undefined&&entryMonth<=legacyThrough;
    if(!(historicLegacy&&reserve))accumulatedValue+=money(quantity*price(item,historicLegacy));
   }
   const unit=normalizeUnit(item.unit);
   if(reserve||!unit||unit==='vb')continue;
   const physical=physicalByUnit.get(unit)??{quantity:0,unit:item.unit,monthQuantity:0,accumulatedQuantity:0};
   physical.quantity+=item.contractedQuantity;
   physical.monthQuantity+=current;
   physical.accumulatedQuantity+=accumulated;
   physicalByUnit.set(unit,physical);
  }
  result.set(targetId,{ratio:base>0?value/base:0,value:money(value),accumulatedValue:money(accumulatedValue),physical:physicalByUnit.size===1?[...physicalByUnit.values()][0]!:null});
 }
 return result;
}
export function physicalProgress(total:number,planned:number,monthDone:number,accumulatedDone:number){
 return {remainingGoal:Math.max(0,planned-monthDone),remainingContract:Math.max(0,total-accumulatedDone),goalPercent:planned>0?monthDone/planned*100:0,contractPercent:total>0?accumulatedDone/total*100:0};
}
