import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
export const INFRA_METER_NAMES=['AGUA FRIA','INCENDIO','GAS','COMUNICACAO','ELETRICA'] as const;
export const normalizeInfraName=(name:string)=>name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
export function infraMeterType(name:string):string|null {const normalized=normalizeInfraName(name);if(!normalized.startsWith('INFRA '))return null;return INFRA_METER_NAMES.find(type=>normalized==='INFRA '+type)??null;}


export interface EngineeringProductionScope { tenantId:string; companyId:string; }
export interface EngineeringProductionPeriodView { id:string; workId:string; competence:string; status:string; }
export interface EngineeringProductionParticipantView { employmentContractId:string; employeeName:string; percentage:number; value:number; }
export interface EngineeringProductionReferenceView { id:string; name:string; parentId?:string|null; structureType?:string; metadata?:Record<string,unknown>|null; }
export interface EngineeringProductionServiceView extends EngineeringProductionReferenceView { serviceId:string|null; unit:string; unitPrice:number; contractServiceId:string; }
export interface EngineeringProductionEntryView { id:string;periodId:string;employmentContractId:string;employeeName:string;structureId:string;structureName:string;serviceId:string|null;productionServiceId:string|null;serviceName:string;productionDate:string;executedQuantity:number;unitValue:number|null;productionValue:number|null;notes:string|null;selectedUnits:string[];participants:EngineeringProductionParticipantView[]; }
export interface EngineeringProductionPriceView { structureId:string|null;contractServiceId:string|null;productionServiceId:string|null;productionServiceName:string|null;productionServiceKind:'linked'|'manual'|'discount'|null;unit:string|null;unitValue:number;plannedQuantity:number|null; infrastructureMeters?:number|null; }
export interface EngineeringProductionAdjustment {id:string;periodId:string;employeeId:string;amount:number;reason:string;createdAt:string;}
export interface EngineeringProductionPayableTotal { period_id:string; original:number; adjustment:number; rh_discount:number; payable:number|null; employees:{employee_id:string;original:number;adjustment:number;rh_discount:number;payable:number}[]; }
export interface EngineeringProductionSnapshot { payableTotals?:Record<string,EngineeringProductionPayableTotal>; adjustments?:EngineeringProductionAdjustment[]; workId:string;periods:EngineeringProductionPeriodView[];entries:EngineeringProductionEntryView[];employees:EngineeringProductionReferenceView[];structures:EngineeringProductionReferenceView[];structureNodes:EngineeringProductionReferenceView[];services:EngineeringProductionServiceView[];serviceIdsByStructure:Record<string,string[]>;productionPrices:EngineeringProductionPriceView[]; }
type WorkRow={id:string;name:string};type PeriodRow={id:string;work_id:string;competence:string;status:string};type EntryRow={id:string;production_period_id:string;employment_contract_id:string;structure_id:string;service_id:string|null;production_service_id:string|null;production_date:string;executed_quantity:number|string;unit_value:number|string|null;production_value:number|string|null;notes:string|null;selected_units:string[]|null};type ParticipantRow={production_entry_id:string;employment_contract_id:string;percentage:number|string;participant_value:number|string};type StructureRow={id:string;name:string;parent_id:string|null;structure_type:string;metadata:Record<string,unknown>|null};type ServiceRow={id:string;name:string};type ContractServiceRow={id:string;service_id:string|null;description:string;unit:string;unit_price:number|string;contracted_quantity:number|string;};type EmployeeRow={id:string;employees:{full_name:string}|{full_name:string}[]|null};
const emptySnapshot=():EngineeringProductionSnapshot=>({workId:'',periods:[],entries:[],employees:[],structures:[],structureNodes:[],services:[],serviceIdsByStructure:{},productionPrices:[]});

export async function loadEngineeringProduction(scope:EngineeringProductionScope,workName:string):Promise<EngineeringProductionSnapshot>{
  const client=getSupabaseClient();
  const works=await client.from('works').select('id,name').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('name',workName).limit(1).returns<WorkRow[]>();if(works.error)throw works.error;
  const workId=works.data?.[0]?.id;if(!workId)return emptySnapshot();
  const [periods,structures,services,employees,allocations,measurementLines,productionPrices]=await Promise.all([
    client.from('engineering_production_periods').select('id,work_id,competence,status').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('work_id',workId).order('competence',{ascending:false}).returns<PeriodRow[]>(),
    client.from('work_structures').select('id,name,parent_id,structure_type,metadata').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('work_id',workId).eq('status','active').order('sort_order').returns<StructureRow[]>(),
    client.from('engineering_services').select('id,name').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('status','active').order('name').returns<ServiceRow[]>(),
    client.from('employment_contracts').select('id,employees!inner(full_name)').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('status','active').order('hired_on').returns<EmployeeRow[]>(),
    client.from('contract_service_allocations').select('structure_id,contract_service_id,allocated_quantity').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('work_id',workId).eq('status','active').returns<{structure_id:string;contract_service_id:string;allocated_quantity:number|string}[]>(),
    client.from('measurement_lines').select('structure_id,contract_service_id,measurements!inner(engineering_contracts!inner(work_id))').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('measurements.engineering_contracts.work_id',workId).not('structure_id','is',null).returns<{structure_id:string|null;contract_service_id:string}[]>(),
    client.from('engineering_production_prices').select('structure_id,contract_service_id,production_service_id,unit_value,engineering_production_services(name,kind,unit,planned_quantity)').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('work_id',workId).eq('status','active').returns<{structure_id:string|null;contract_service_id:string|null;production_service_id:string|null;unit_value:number|string;engineering_production_services:{name:string;kind:'linked'|'manual'|'discount';unit:string|null;planned_quantity:number|string|null}|{name:string;kind:'linked'|'manual'|'discount';unit:string|null;planned_quantity:number|string|null}[]|null}[]>(),
  ]);
  const baseError=[periods.error,structures.error,services.error,employees.error,allocations.error,measurementLines.error,productionPrices.error].find(Boolean);if(baseError)throw baseError;
  const periodRows=periods.data??[];
  const employeeRefs=(employees.data??[]).map(item=>{const relation=item.employees;const employee=Array.isArray(relation)?relation[0]:relation;return {id:item.id,name:employee?.full_name??'Colaborador'};}).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  const allStructureRefs=(structures.data??[]).map(item=>({id:item.id,name:item.name,parentId:item.parent_id,structureType:item.structure_type,metadata:item.metadata}));
  const structureRefs=allStructureRefs.filter(item=>item.parentId===null);
  const serviceNameById=new Map((services.data??[]).map(item=>[item.id,item.name]));
  const serviceIds=new Set((services.data??[]).map(item=>item.id));
  const historicalMappings=(measurementLines.data??[]).filter((item):item is {structure_id:string;contract_service_id:string}=>Boolean(item.structure_id));
  const allocationMappings=allocations.data??[];
  const contractServiceIds=[...new Set([...allocationMappings,...historicalMappings].map(item=>item.contract_service_id))];
  const contractServices=contractServiceIds.length?await client.from('contract_services').select('id,service_id,description,unit,unit_price,contracted_quantity').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('id',contractServiceIds).returns<ContractServiceRow[]>():{data:[] as ContractServiceRow[],error:null};
  if(contractServices.error)throw contractServices.error;
  const contractServiceById=new Map((contractServices.data??[]).map(item=>[item.id,item]));
  const productionPriceByContractService=new Map<string,number>();for(const price of productionPrices.data??[]){if(price.contract_service_id&&!productionPriceByContractService.has(price.contract_service_id))productionPriceByContractService.set(price.contract_service_id,Number(price.unit_value));}
  const serviceRefs:EngineeringProductionServiceView[]=(contractServices.data??[]).map(item=>({id:item.id,serviceId:item.service_id&&serviceIds.has(item.service_id)?item.service_id:null,name:item.description||(item.service_id?serviceNameById.get(item.service_id):null)||'Serviço',unit:item.unit,unitPrice:productionPriceByContractService.get(item.id)??0,contractServiceId:item.id})).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
  const serviceIdsByStructure:Record<string,string[]>={};
  for(const allocation of [...allocationMappings,...historicalMappings]){if(!contractServiceById.has(allocation.contract_service_id))continue;const list=serviceIdsByStructure[allocation.structure_id]??[];if(!list.includes(allocation.contract_service_id))list.push(allocation.contract_service_id);serviceIdsByStructure[allocation.structure_id]=list;}
  // Quantitativos contratados na Medição. A alocação é opcional para itens de infraestrutura.
  const meterQuantityByType=new Map<string,number>();
  // Controle de Serviços é a única fonte dos metros da infraestrutura externa.
  const contracts=await client.from('engineering_contracts').select('id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('work_id',workId).returns<{id:string}[]>();
  if(contracts.error)throw contracts.error;
  const contractIds=(contracts.data??[]).map(c=>c.id);
  if(contractIds.length){
    const controls=await client.from('engineering_service_controls').select('id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('contract_id',contractIds).returns<{id:string}[]>();
    if(controls.error)throw controls.error;
    const controlIds=(controls.data??[]).map(c=>c.id);
    if(controlIds.length){
      const controlItems=await client.from('engineering_service_control_items').select('description,unit,contracted_quantity').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('control_id',controlIds).returns<{description:string;unit:string;contracted_quantity:number|string}[]>();
      if(controlItems.error)throw controlItems.error;
      for(const item of controlItems.data??[]){
        if(!['M','MT','METRO','METROS','ML'].includes(normalizeInfraName(item.unit)))continue;
        const name=normalizeInfraName(item.description);
        let type:string|null=infraMeterType(item.description);
        if(!type&&name.startsWith('INFRA ')&&name.includes('ELETRICA'))type='ELETRICA';
        if(!type&&name.startsWith('INFRA ')&&name.includes('ENTRADA DE ENERGIA'))type='ELETRICA';
        if(!type)continue;
        const qty=Number(item.contracted_quantity);
        if(qty>0)meterQuantityByType.set(type,(meterQuantityByType.get(type)??0)+qty);
      }
    }
  }
  const productionPriceRefs=(productionPrices.data??[]).map(item=>{const relation=item.engineering_production_services;const service=Array.isArray(relation)?relation[0]:relation;return {structureId:item.structure_id,contractServiceId:item.contract_service_id,productionServiceId:item.production_service_id,productionServiceName:service?.name??null,productionServiceKind:service?.kind??null,unit:service?.unit??null,unitValue:Number(item.unit_value),plannedQuantity:service?.planned_quantity==null?null:Number(service.planned_quantity),infrastructureMeters:service?.kind==='manual'&&service.name&&infraMeterType(service.name)?meterQuantityByType.get(infraMeterType(service.name)!)??null:null};});
  if(periodRows.length===0)return {workId,periods:[],entries:[],employees:employeeRefs,structures:structureRefs,structureNodes:allStructureRefs,services:serviceRefs,serviceIdsByStructure,productionPrices:productionPriceRefs};
  const periodIds=periodRows.map(item=>item.id);
  const payableResponses=await Promise.all(periodIds.map(id=>client.rpc('production_period_totals',{p_period:id})));const payableTotals:Record<string,EngineeringProductionPayableTotal>={};for(const response of payableResponses){if(!response.error&&response.data){const item=response.data as EngineeringProductionPayableTotal;payableTotals[item.period_id]=item;}}

  const entries=await client.from('engineering_production_entries').select('id,production_period_id,employment_contract_id,structure_id,service_id,production_service_id,production_date,executed_quantity,unit_value,production_value,notes,selected_units').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('production_period_id',periodIds).order('production_date',{ascending:false}).returns<EntryRow[]>();if(entries.error)throw entries.error;
  const adjustments=await client.from('engineering_production_adjustments').select('id,production_period_id,employment_contract_id,amount,reason,created_at').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('production_period_id',periodIds).order('created_at').returns<{id:string;production_period_id:string;employment_contract_id:string;amount:number|string;reason:string;created_at:string}[]>();if(adjustments.error)throw adjustments.error;
  const entryRows=entries.data??[];const entryIds=entryRows.map(item=>item.id);
  const participants=entryIds.length?await client.from('engineering_production_participants').select('production_entry_id,employment_contract_id,percentage,participant_value').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('production_entry_id',entryIds).returns<ParticipantRow[]>():{data:[] as ParticipantRow[],error:null};
  if(participants.error)throw participants.error;
  const structureNames=new Map(allStructureRefs.map(item=>[item.id,item.name]));const serviceNames=new Map(serviceRefs.filter(item=>item.serviceId).map(item=>[item.serviceId as string,item.name]));const employeeNames=new Map(employeeRefs.map(item=>[item.id,item.name]));
  const participantsByEntry=new Map<string,EngineeringProductionParticipantView[]>();for(const item of participants.data??[]){const list=participantsByEntry.get(item.production_entry_id)??[];list.push({employmentContractId:item.employment_contract_id,employeeName:employeeNames.get(item.employment_contract_id)??'Colaborador',percentage:Number(item.percentage),value:Number(item.participant_value)});participantsByEntry.set(item.production_entry_id,list);}
  return {workId,payableTotals,adjustments:(adjustments.data??[]).map(a=>({id:a.id,periodId:a.production_period_id,employeeId:a.employment_contract_id,amount:Number(a.amount),reason:a.reason,createdAt:a.created_at})),periods:periodRows.map(item=>({id:item.id,workId:item.work_id,competence:item.competence,status:item.status})),entries:entryRows.map(item=>({id:item.id,periodId:item.production_period_id,employmentContractId:item.employment_contract_id,employeeName:employeeNames.get(item.employment_contract_id)??'Colaborador',structureId:item.structure_id,structureName:structureNames.get(item.structure_id)??'Estrutura',serviceId:item.service_id,productionServiceId:item.production_service_id,serviceName:item.production_service_id?productionPriceRefs.find(p=>p.productionServiceId===item.production_service_id)?.productionServiceName??'Serviço manual':item.service_id?serviceNames.get(item.service_id)??'Serviço':'Serviço legado / provisório',productionDate:item.production_date,executedQuantity:Number(item.executed_quantity),unitValue:item.unit_value===null?null:Number(item.unit_value),productionValue:item.production_value===null?null:Number(item.production_value),notes:item.notes,selectedUnits:item.selected_units??[],participants:participantsByEntry.get(item.id)??[]})),employees:employeeRefs,structures:structureRefs,structureNodes:allStructureRefs,services:serviceRefs,serviceIdsByStructure,productionPrices:productionPriceRefs};
}
/** The production list does not need the financial dashboard. */
export async function listProductionWorks(scope:EngineeringProductionScope):Promise<{workName:string;companyId:string;contractNumber:string}[]>{
 const client=getSupabaseClient();
 const [contracts,works]=await Promise.all([
  client.from('engineering_contracts').select('id,work_id,contract_number').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<{id:string;work_id:string;contract_number:string}[]>(),
  client.from('works').select('id,name').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<WorkRow[]>(),
 ]);
 if(contracts.error)throw contracts.error;if(works.error)throw works.error;
 const names=new Map((works.data??[]).map(w=>[w.id,w.name]));
 return (contracts.data??[]).map(c=>({workName:names.get(c.work_id)??c.contract_number,companyId:scope.companyId,contractNumber:c.contract_number}));
}
