import type { EngineeringProductionEntryView } from '../infrastructure/EngineeringProductionReadRepository';
export function productionParticipants(entry:EngineeringProductionEntryView){
 return entry.participants.length?entry.participants:[{employmentContractId:entry.employmentContractId,employeeName:entry.employeeName,percentage:100,value:entry.productionValue??0}];
}
export function groupProductionEntries(entries:readonly EngineeringProductionEntryView[]){
 const groups=new Map<string,EngineeringProductionEntryView[]>();
 for(const entry of entries){const date=entry.productionDate.slice(0,10);const list=groups.get(date)??[];list.push(entry);groups.set(date,list);}
 return Array.from(groups).sort(([a],[b])=>b.localeCompare(a));
}
