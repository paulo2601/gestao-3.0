import { loadInfrastructurePricingGroups } from './InfrastructurePricingRepository';
import type { PricingClosure,ReserveRelease } from '../domain/infrastructurePricing';
import { serviceContractBalance } from '../domain/serviceControlProgress';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import { loadMeasurementParity } from './LegacyMeasurementParityRepository';

export interface ServiceControlItem { id:string;description:string;category:string|null;unit:string;contractedQuantity:number;unitPrice:number;contractedValue:number;notes:string|null; }
export interface ServiceControlEntry { id:string;itemId:string;executionDate:string;executedQuantity:number;notes:string|null; }
export interface ServiceControl { id:string;tenantId:string;companyId:string;contractId:string;name:string;status:string;items:ServiceControlItem[];entries:ServiceControlEntry[]; }
interface ServiceControlRow { id:string;tenant_id:string;company_id:string;contract_id:string;name:string;status:string; }
interface ServiceControlItemRow { id:string;control_id:string;source_contract_service_id?:string|null;description:string;category:string|null;unit:string;contracted_quantity:number|string;unit_price:number|string;contracted_value:number|string;contracted_amount:number|string;notes:string|null; }
interface ServiceControlEntryRow { id:string;control_id:string;item_id:string;execution_date:string;executed_quantity:number|string;notes:string|null; }

export async function listServiceControls(scope:{tenantId:string;companyId:string}){
 const client=getSupabaseClient();
 const c=await client.from('engineering_service_controls').select('id,tenant_id,company_id,contract_id,name,status').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).order('created_at');
 if(c.error)throw c.error; const controls=(c.data??[]) as ServiceControlRow[]; if(!controls.length)return [];
 const ids=controls.map(x=>x.id);
 const items:ServiceControlItemRow[]=[],entries:ServiceControlEntryRow[]=[];
 const limit=500;
 for(let from=0;;from+=limit){
  const result=await client.from('engineering_service_control_items').select('id,control_id,source_contract_service_id,description,category,unit,contracted_quantity,unit_price,contracted_value,contracted_amount,notes').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('control_id',ids).order('created_at').order('id').range(from,from+limit-1).returns<ServiceControlItemRow[]>();
  if(result.error)throw result.error;
  const page=result.data??[];items.push(...page);if(page.length<limit)break;
 }
 for(let from=0;;from+=limit){
  const result=await client.from('engineering_service_control_entries').select('id,control_id,item_id,execution_date,executed_quantity,notes').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('control_id',ids).order('execution_date').order('id').range(from,from+limit-1).returns<ServiceControlEntryRow[]>();
  if(result.error)throw result.error;
  const page=result.data??[];entries.push(...page);if(page.length<limit)break;
 }
 return controls.map(row=>({id:row.id,tenantId:row.tenant_id,companyId:row.company_id,contractId:row.contract_id,name:row.name,status:row.status,
  items:items.filter(x=>x.control_id===row.id&&x.source_contract_service_id==null).map(x=>({id:x.id,description:x.description,category:x.category,unit:x.unit,contractedQuantity:Number(x.contracted_quantity),unitPrice:Number(x.unit_price),contractedValue:Number(x.contracted_amount),notes:x.notes})),
  entries:entries.filter(x=>x.control_id===row.id).map(x=>({id:x.id,itemId:x.item_id,executionDate:x.execution_date,executedQuantity:Number(x.executed_quantity),notes:x.notes}))
 })) as ServiceControl[];
}
export async function addServiceControlEntry(scope:{tenantId:string;companyId:string},controlId:string,itemId:string,date:string,quantity:number,notes:string){
 const client=getSupabaseClient();const r=await client.from('engineering_service_control_entries').insert({tenant_id:scope.tenantId,company_id:scope.companyId,control_id:controlId,item_id:itemId,execution_date:date,executed_quantity:quantity,notes:notes.trim()||null});if(r.error)throw r.error;
}
export async function updateServiceControlEntry(scope:{tenantId:string;companyId:string},controlId:string,id:string,itemId:string,date:string,quantity:number,notes:string){
 const client=getSupabaseClient();const r=await client.from('engineering_service_control_entries').update({item_id:itemId,execution_date:date,executed_quantity:quantity,notes:notes.trim()||null}).eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('control_id',controlId).eq('id',id).select('id,item_id').single();if(r.error)throw r.error;if(r.data?.item_id!==itemId)throw new Error('O serviço não foi atualizado. Tente novamente.');
}
export async function deleteServiceControlEntry(id:string){const client=getSupabaseClient();const r=await client.from('engineering_service_control_entries').delete().eq('id',id);if(r.error)throw r.error;}

export async function ensureServiceControl(scope:{tenantId:string;companyId:string},contractId:string,name:string){
 const client=getSupabaseClient();const existing=await client.from('engineering_service_controls').select('id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('contract_id',contractId).maybeSingle();if(existing.error)throw existing.error;if(existing.data)return String(existing.data.id);
 const created=await client.from('engineering_service_controls').insert({tenant_id:scope.tenantId,company_id:scope.companyId,contract_id:contractId,name}).select('id').single();if(created.error)throw created.error;return String(created.data.id);
}
export async function addServiceControlItem(scope:{tenantId:string;companyId:string},controlId:string,description:string,unit:string,contractedQuantity:number,totalValue:number,notes:string){
 const client=getSupabaseClient();const unitPrice=contractedQuantity>0?totalValue/contractedQuantity:0;const r=await client.from('engineering_service_control_items').insert({tenant_id:scope.tenantId,company_id:scope.companyId,control_id:controlId,source_contract_service_id:null,description:description.trim(),category:'Controle',unit,contracted_quantity:contractedQuantity,unit_price:unitPrice,contracted_amount:Math.round(totalValue*100)/100,notes:notes.trim()||null});if(r.error)throw r.error;
}
export async function updateServiceControlItem(scope:{tenantId:string;companyId:string},id:string,description:string,unit:string,contractedQuantity:number,totalValue:number,notes:string){
 const client=getSupabaseClient();const unitPrice=contractedQuantity>0?totalValue/contractedQuantity:0;const r=await client.from('engineering_service_control_items').update({description:description.trim(),unit,contracted_quantity:contractedQuantity,unit_price:unitPrice,notes:notes.trim()||null,updated_at:new Date().toISOString()}).eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('id',id).is('source_contract_service_id',null);if(r.error)throw r.error;
}
export async function deleteServiceControlItem(scope:{tenantId:string;companyId:string},id:string){
 const client=getSupabaseClient();const existing=await client.from('engineering_service_control_entries').select('id',{count:'exact',head:true}).eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('item_id',id);if(existing.error)throw existing.error;if((existing.count??0)>0)throw new Error('Este serviço possui execuções lançadas e não pode ser excluído.');const r=await client.from('engineering_service_control_items').delete().eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('id',id).is('source_contract_service_id',null);if(r.error)throw r.error;
}

export async function deleteServiceControlEntryScoped(scope:{tenantId:string;companyId:string},controlId:string,id:string):Promise<void>{
 const client=getSupabaseClient();
 const r=await client.from('engineering_service_control_entries').delete().eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('control_id',controlId).eq('id',id).select('id');
 if(r.error)throw r.error;
 if(!r.data||r.data.length!==1)throw new Error('Lançamento não encontrado ou exclusão não autorizada.');
}

// Use the exact same financial source and formula as EngineeringContractBalanceReport.
// Physical execution and internal reserves do not change the approved measurement history.
export interface ServiceControlContractBalance { id:string; code:string; description:string; itemIds:string[]; contracted:number; measured:number; draft:number; balance:number; projectedBalance:number; closures:PricingClosure[]; reserveReleases:readonly ReserveRelease[]; draftCompetences:string[]; draftNumbers:string[]; }
export async function loadServiceControlContractBalances(scope:{tenantId:string;companyId:string},control:ServiceControl):Promise<ServiceControlContractBalance[]> {
 const db=getSupabaseClient();
 const itemIds=control.items.map(item=>item.id);
 const [model,links]=await Promise.all([
  loadMeasurementParity(scope,control.contractId),
  itemIds.length?db.from('engineering_goal_physical_service_links').select('addendum_line_id,control_item_id').in('control_item_id',itemIds):Promise.resolve({data:[],error:null})
 ]);
 if(links.error)throw links.error;
 const linked=new Map<string,string[]>();
 for(const link of links.data??[]){const key=String(link.addendum_line_id);const id=String(link.control_item_id);linked.set(key,[...new Set([...(linked.get(key)??[]),id])]);}
 const pricingGroups=new Map((await loadInfrastructurePricingGroups(model,[...linked].flatMap(([targetId,ids])=>ids.map(itemId=>({targetId,itemId}))))).map(g=>[g.id,g]));
 const services=new Map(model.origins.flatMap(origin=>origin.services).filter(service=>service.targetKind==='addendum'&&(linked.has(service.targetId)||(/^0*220$/.test(service.code)&&/elevador/i.test(service.description)))).map(service=>[service.targetId,service]));
 const round=(value:number)=>Math.round(value*100)/100;
 return [...services.values()].map(service=>{
  const contracted=round(service.contractedQuantity*service.unitPrice);
  const lines=model.lines.filter(line=>line.targetKind===service.targetKind&&line.targetId===service.targetId);
  const sum=(statuses:string[])=>round(lines.filter(line=>statuses.includes(line.measurementStatus)).reduce((total,line)=>total+(line.exactGrossValue??line.measuredQuantity*line.unitPriceSnapshot),0));
  const measured=sum(['closed','approved']),draft=sum(['draft']);
  const drafts=model.measurements.filter(m=>m.status==='draft');
  const draftCompetences=[...new Set(drafts.map(m=>m.competence.slice(0,7)))].sort();
  const draftNumbers=drafts.map(m=>m.measurementNumber).filter(Boolean);
  const ids=linked.get(service.targetId)??[];
  const primary=control.items.find(item=>ids.includes(item.id)&&item.category!=='Reserva');
  return {id:service.targetId,code:service.code,description:primary?.description??service.description,itemIds:ids,contracted,measured,draft,closures:pricingGroups.get(service.targetId)?.closures??[],reserveReleases:pricingGroups.get(service.targetId)?.reserveReleases??[],draftCompetences,draftNumbers,...serviceContractBalance(contracted,measured,draft,service.balanceClosed)};
 });
}
