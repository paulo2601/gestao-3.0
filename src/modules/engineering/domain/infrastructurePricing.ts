/** The tariff is fixed for a competence using only preceding finalized measurements.
 * Open measurements never consume the protected reserve or reprice historical execution. */
export interface PricingItem {id:string;category:string|null;unit:string;contractedQuantity:number;contractedAmount:number;unitPrice:number}
export interface PricingEntry {itemId:string;date:string;quantity:number}
export interface PricingClosure {month:string;amount:number}
export interface ReserveRelease {itemId:string;month:string;amount:number}
export interface PricingGroup {id:string;itemIds:string[];contracted:number;closures:PricingClosure[];reserveReleases?:readonly ReserveRelease[]}
export interface PricingBudget {contracted:number;measured:number;reserve:number;free:number;rates:Map<string,number>;remaining:Map<string,number>}
const money=(n:number)=>Math.round(n*100)/100;
const historicalOpening:Record<string,{paid:number;meters:number}>={'052dfc93-9c41-4235-a68c-b2b79a3ef950':{paid:44850,meters:416.4},'bde9edeb-012a-46c2-a2a8-1d6eec0d72c9':{paid:5591.20,meters:200},'8aafdd68-b371-42d5-9865-cce6b20d7479':{paid:4450,meters:380},'ff466dbf-220a-411e-932a-1fa0513f20a6':{paid:20735.40,meters:664},'706ea7cd-a755-4821-8dc0-97701715b202':{paid:25828.80,meters:861},'96899815-6e16-4f0a-bec1-f0f51e8d2beb':{paid:5500,meters:60}};
export function calculateInfrastructureBudget(group:PricingGroup,items:readonly PricingItem[],entries:readonly PricingEntry[],date:string):PricingBudget{
 const month=date.slice(0,7);
 const closed=group.closures.filter(c=>c.month.slice(0,7)<month);
 const cutoff=closed.map(c=>c.month.slice(0,7)).sort().pop();
 const measured=money(closed.reduce((sum,c)=>sum+c.amount,0));
 const linked=items.filter(i=>group.itemIds.includes(i.id));
 const before=new Map<string,number>();
 if(cutoff)for(const e of entries){if(e.date.slice(0,7)<=cutoff)before.set(e.itemId,(before.get(e.itemId)??0)+e.quantity);}
 const reserves=linked.filter(i=>i.category==='Reserva');
 const reserve=money(reserves.reduce((sum,i)=>sum+Math.max(0,i.contractedAmount-(group.reserveReleases??[]).filter(r=>r.itemId===i.id&&r.month.slice(0,7)<month).reduce((s,r)=>s+r.amount,0)),0));
 const free=money(Math.max(0,group.contracted-measured-reserve));
 const main=linked.filter(i=>i.category!=='Reserva'&&i.unit.trim().toLowerCase()!=='vb').sort((a,b)=>a.id.localeCompare(b.id));
 const remaining=new Map(main.map(i=>[i.id,Math.max(0,i.contractedQuantity-(before.get(i.id)??0))]));
 const rates=new Map<string,number>();
 const weights=main.map(i=>(remaining.get(i.id)??0)*Math.max(0,i.unitPrice));
 const totalWeight=weights.reduce((s,n)=>s+n,0);
 const totalRemaining=[...remaining.values()].reduce((s,n)=>s+n,0);
 let available=Math.round(free*100);
 const eligible=main.filter(i=>(remaining.get(i.id)??0)>0);
 for(const [index,item] of eligible.entries()){
  const quantity=remaining.get(item.id)??0;
  const weight=quantity*Math.max(0,item.unitPrice);
  const share=index===eligible.length-1?available:Math.min(available,Math.round(free*100*(totalWeight>0?weight/totalWeight:quantity/totalRemaining)));
  rates.set(item.id,share/100/quantity);available-=share;
 }
 for(const item of main)if(!rates.has(item.id))rates.set(item.id,0);
 for(const item of reserves)rates.set(item.id,item.unitPrice);
 // Retain the previously established physical valuation of the legacy opening period.
 if(month<='2026-10')for(const item of main){const old=historicalOpening[item.id];if(old&&old.meters>0)rates.set(item.id,old.paid/old.meters);}
 return {contracted:group.contracted,measured,reserve,free,rates,remaining};
}
export function createInfrastructurePricing(items:readonly PricingItem[],entries:readonly PricingEntry[],groups:readonly PricingGroup[]){
 const byItem=new Map<string,PricingGroup>();
 for(const group of groups)for(const id of group.itemIds)if(!byItem.has(id))byItem.set(id,group);
 const cache=new Map<string,PricingBudget>();
 function budget(group:PricingGroup,date:string){const key=group.id+':'+date.slice(0,7);let result=cache.get(key);if(!result){result=calculateInfrastructureBudget(group,items,entries,date);cache.set(key,result);}return result;}
 function rate(item:PricingItem,date:string){const group=byItem.get(item.id);return group?budget(group,date).rates.get(item.id)??item.unitPrice:item.unitPrice;}
 return {rate,budget};
}
