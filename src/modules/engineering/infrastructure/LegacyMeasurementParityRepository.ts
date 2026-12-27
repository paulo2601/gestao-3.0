import { compareServiceStages } from '../domain/serviceOrdering';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';

export interface MeasurementParityScope { tenantId:string; companyId:string }
export type MeasurementOriginType='tower'|'addendum'|'provisional'|'other';
export type MeasurementTargetKind='contract'|'addendum'|'manual';

export interface MeasurementParityMeasurement { id:string; competence:string; status:string; measurementNumber:string }
export interface MeasurementParityStage {
  legacyServiceId:string;
  code:string;
  name:string;
  description:string;
  unit:string;
  contractedQuantity:number;
  unitPrice:number;
  scopeActive:boolean;
  balanceClosed?:boolean;
  startFloor:number|null;
  scopeFloors:string[];
  scopeUnits:string[];
  targetKind:MeasurementTargetKind;
  targetId:string;
}
export interface MeasurementParityOrigin {
  id:string;
  name:string;
  type:MeasurementOriginType;
  floorCount:number;
  hasGround:boolean;
  unitsPerFloor:number;
  modes:string[];
  services:MeasurementParityStage[];
}
export interface MeasurementParityLine {
  id:string;
  measurementId:string;
  measurementStatus:string;
  targetKind:MeasurementTargetKind;
  targetId:string;
  measuredQuantity:number;
  exactGrossValue:number|null;
  manualDescription:string|null;
  manualUnit:string|null;
  unitPriceSnapshot:number;
  reference:string|null;
  notes:string|null;
}
export interface MeasurementParityModel {
  contractId:string;
  legacyContractId:string;
  enterpriseType:string;
  houses:string[];
  measurements:MeasurementParityMeasurement[];
  origins:MeasurementParityOrigin[];
  lines:MeasurementParityLine[];
}

type ContractRow={id:string;work_id:string;contract_number:string};
type ContractServiceRow={id:string;description:string;unit:string;contracted_quantity:number|string;unit_price:number|string;notes:string|null};
type AddendumRow={id:string;addendum_number:string;status:string;notes:string|null};
type AddendumLineRow={id:string;addendum_id:string;description:string;unit:string;quantity_delta:number|string;unit_price:number|string;notes:string|null};
type MeasurementRow={id:string;competence:string;status:string;measurement_number:string|null};
type MeasurementLineRow={id:string;measurement_id:string;contract_service_id:string|null;contract_addendum_line_id:string|null;measured_quantity:number|string;unit_price_snapshot:number|string;gross_value:number|string|null;exact_gross_value:number|string|null;manual_description:string|null;manual_unit:string|null;notes:string|null};
type OriginProfileRow={id:string;origin_key:string;origin_name:string;origin_type:MeasurementOriginType;floor_count:number|string;has_ground:boolean;units_per_floor:number|string;modes:string[]|null;enterprise_type:string;houses:string[]|null;legacy_origin_id:string|null};
type ScopeRow={origin_key:string;service_code:string;scope_active:boolean;start_floor:number|string|null;scope_floors:string[]|null;scope_units:string[]|null};

const safeText=(value:unknown)=>typeof value==='string'?value:typeof value==='number'||typeof value==='boolean'?String(value):'';
const normalize=(value:unknown)=>safeText(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLocaleLowerCase('pt-BR');
const number=(value:unknown)=>Number(typeof value==='number'||typeof value==='string'?value:0);
const extractCode=(value:unknown)=>{
  const text=safeText(value).trim();
  const match=text.match(/^([A-Za-z0-9._-]+)\s*(?:—|-|\||$)/);
  return match?.[1]?.trim()??'';
};
const referenceFromNotes=(notes:string|null)=>notes?.match(/\[G2PARITY\]\s+reference=([^|]+)/i)?.[1]?.trim()??null;

function originFromNotes(notes:string|null):string{
  const parts=(notes??'').split('|').map(part=>part.trim()).filter(Boolean);
  if(parts.length<2)return '';
  const second=normalize(parts[1]);
  if(second==='provisorio'||second==='aditivo historico')return parts[2]??'';
  return parts[1]??'';
}

function scopeFor(rows:readonly ScopeRow[],originName:string,code:string){
  return rows.find(row=>normalize(row.origin_key)===normalize(originName)&&normalize(row.service_code)===normalize(code));
}

function profileKeys(profile:OriginProfileRow){
  return [normalize(profile.origin_name),normalize(profile.origin_key)].filter(Boolean);
}

function resolveProfileIdForService(row:{description:string;notes:string|null},profiles:readonly OriginProfileRow[],scopeRows:readonly ScopeRow[]):string|null{
  const explicit=normalize(originFromNotes(row.notes));
  if(explicit){
    const exact=profiles.filter(profile=>profileKeys(profile).includes(explicit));
    if(exact.length===1)return exact[0]!.id;
  }

  const normalizedNotes=normalize(row.notes);
  if(normalizedNotes){
    const byText=profiles.filter(profile=>profileKeys(profile).some(key=>key.length>1&&normalizedNotes.includes(key)));
    if(byText.length===1)return byText[0]!.id;
  }

  const code=normalize(extractCode(row.description));
  if(code){
    const scopedKeys=new Set(scopeRows.filter(scope=>normalize(scope.service_code)===code).map(scope=>normalize(scope.origin_key)).filter(Boolean));
    const byScope=profiles.filter(profile=>profileKeys(profile).some(key=>scopedKeys.has(key)));
    if(byScope.length===1)return byScope[0]!.id;
  }

  return profiles.length===1?profiles[0]!.id:null;
}

function stageFromContract(row:ContractServiceRow,scopeRows:readonly ScopeRow[]):MeasurementParityStage{
  const originName=originFromNotes(row.notes);
  const code=extractCode(row.description);
  const scope=scopeFor(scopeRows,originName,code);
  return {
    legacyServiceId:row.id,
    code,
    name:row.description,
    description:row.description.replace(/^([A-Za-z0-9._-]+)\s*(?:—|-)\s*/,'').trim()||row.description,
    unit:row.unit,
    contractedQuantity:number(row.contracted_quantity),
    unitPrice:number(row.unit_price),
    scopeActive:Boolean(scope?.scope_active),
    balanceClosed:row.notes?.includes('[SALDO_ENCERRADO]')??false,
    startFloor:scope?.start_floor===null||scope?.start_floor===undefined?null:number(scope.start_floor),
    scopeFloors:Array.isArray(scope?.scope_floors)?scope.scope_floors.map(value=>safeText(value)):[],
    scopeUnits:Array.isArray(scope?.scope_units)?scope.scope_units.map(value=>safeText(value)):[],
    targetKind:'contract',
    targetId:row.id,
  };
}

function stageFromAddendum(row:AddendumLineRow):MeasurementParityStage{
  const code=extractCode(row.description);
  return {
    legacyServiceId:row.id,
    code,
    name:row.description,
    description:row.description.replace(/^([A-Za-z0-9._-]+)\s*(?:—|-)\s*/,'').trim()||row.description,
    unit:row.unit,
    contractedQuantity:Math.abs(number(row.quantity_delta)),
    unitPrice:number(row.unit_price),
    scopeActive:false,
    startFloor:null,
    scopeFloors:[],
    scopeUnits:[],
    targetKind:'addendum',
    targetId:row.id,
  };
}

async function loadAllMeasurementLines(scope:MeasurementParityScope,measurementIds:string[]):Promise<MeasurementLineRow[]>{
  if(!measurementIds.length)return [];
  const client=getSupabaseClient();
  const pageSize=1000;
  const rows:MeasurementLineRow[]=[];
  for(let from=0;;from+=pageSize){
    const response=await client
      .from('measurement_lines')
      .select('id,measurement_id,contract_service_id,contract_addendum_line_id,measured_quantity,unit_price_snapshot,gross_value,exact_gross_value,manual_description,manual_unit,notes')
      .eq('tenant_id',scope.tenantId)
      .eq('company_id',scope.companyId)
      .in('measurement_id',measurementIds)
      .order('id',{ascending:true})
      .range(from,from+pageSize-1);
    if(response.error)throw response.error;
    const page=(response.data??[]) as MeasurementLineRow[];
    rows.push(...page);
    if(page.length<pageSize)break;
  }
  return rows;
}

export async function loadMeasurementParity(scope:MeasurementParityScope,contractId:string):Promise<MeasurementParityModel>{
  const client=getSupabaseClient();
  const contractResponse=await client.from('engineering_contracts').select('id,work_id,contract_number').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('id',contractId).single();
  if(contractResponse.error)throw contractResponse.error;
  const contract=contractResponse.data as ContractRow;

  const [profilesResponse,scopesResponse,contractServicesResponse,addendaResponse,measurementsResponse]=await Promise.all([
    client.from('engineering_measurement_origin_profiles').select('id,origin_key,origin_name,origin_type,floor_count,has_ground,units_per_floor,modes,enterprise_type,houses,legacy_origin_id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('work_id',contract.work_id).eq('status','active').order('origin_name'),
    client.from('engineering_measurement_service_scopes').select('origin_key,service_code,scope_active,start_floor,scope_floors,scope_units').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('work_id',contract.work_id),
    client.from('contract_services').select('id,description,unit,contracted_quantity,unit_price,notes').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('contract_id',contractId).eq('status','active').order('created_at'),
    client.from('contract_addenda').select('id,addendum_number,status,notes').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('contract_id',contractId),
    client.from('measurements').select('id,competence,status,measurement_number').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('contract_id',contractId).order('competence',{ascending:false}),
  ]);
  const firstError=[profilesResponse.error,scopesResponse.error,contractServicesResponse.error,addendaResponse.error,measurementsResponse.error].find(Boolean);
  if(firstError)throw firstError;

  const profiles=(profilesResponse.data??[]) as OriginProfileRow[];
  if(!profiles.length)throw new Error('A estrutura de medição compatível com o Gestão 2.0 ainda não foi preparada para esta obra.');
  const scopeRows=(scopesResponse.data??[]) as ScopeRow[];
  const contractServices=(contractServicesResponse.data??[]) as ContractServiceRow[];
  const addenda=(addendaResponse.data??[]) as AddendumRow[];
  const measurements=(measurementsResponse.data??[]) as MeasurementRow[];

  const addendumIds=addenda.filter(item=>item.status!=='cancelled').map(item=>item.id);
  const addendumLinesResponse=addendumIds.length
    ? await client.from('contract_addendum_lines').select('id,addendum_id,description,unit,quantity_delta,unit_price,notes').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('addendum_id',addendumIds).order('created_at')
    : {data:[],error:null};
  if(addendumLinesResponse.error)throw addendumLinesResponse.error;
  const addendumLines=(addendumLinesResponse.data??[]) as AddendumLineRow[];
  const closedAddenda=new Set(addenda.filter(item=>item.notes?.includes('[SALDO_ENCERRADO]')).map(item=>item.id));
  const addendumStage=(row:AddendumLineRow)=>({...stageFromAddendum(row),balanceClosed:closedAddenda.has(row.addendum_id)});

  const measurementIds=measurements.map(item=>item.id);
  const measurementRows=await loadAllMeasurementLines(scope,measurementIds);
  const measurementStatusById=new Map(measurements.map(item=>[item.id,item.status]));

  const contractProfileByService=new Map(contractServices.map(row=>[row.id,resolveProfileIdForService(row,profiles,scopeRows)]));
  const addendumProfileByLine=new Map(addendumLines.map(row=>[row.id,resolveProfileIdForService(row,profiles,scopeRows)]));

  const origins:MeasurementParityOrigin[]=profiles.map(profile=>{
    const contractStages=contractServices
      .filter(row=>contractProfileByService.get(row.id)===profile.id)
      .map(row=>stageFromContract(row,scopeRows));
    const addendumStages=addendumLines
      .filter(row=>addendumProfileByLine.get(row.id)===profile.id)
      .map(addendumStage);
    return {
      id:profile.id,
      name:profile.origin_name,
      type:profile.origin_type,
      floorCount:number(profile.floor_count),
      hasGround:Boolean(profile.has_ground),
      unitsPerFloor:number(profile.units_per_floor),
      modes:Array.isArray(profile.modes)?profile.modes.map(value=>safeText(value)):[],
      services:[...contractStages,...addendumStages].sort(compareServiceStages),
    };
  }).filter(origin=>origin.services.length>0);

  const unassignedContract=contractServices.filter(row=>!contractProfileByService.get(row.id)).map(row=>stageFromContract(row,scopeRows));
  const unassignedAddenda=addendumLines.filter(row=>!addendumProfileByLine.get(row.id)).map(addendumStage);
  if(unassignedContract.length||unassignedAddenda.length){
    origins.push({
      id:'unassigned-services',
      name:'Serviços sem origem',
      type:'other',
      floorCount:0,
      hasGround:false,
      unitsPerFloor:0,
      modes:['unidade','valor'],
      services:[...unassignedContract,...unassignedAddenda].sort(compareServiceStages),
    });
  }

  const lines:MeasurementParityLine[]=measurementRows.flatMap(row=>{
    const targetKind:MeasurementTargetKind|null=row.contract_service_id?'contract':row.contract_addendum_line_id?'addendum':row.manual_description?'manual':null;
    const targetId=row.contract_service_id??row.contract_addendum_line_id??(row.manual_description?`manual:${row.id}`:null);
    if(!targetKind||!targetId)return [];
    return [{
      id:row.id,
      measurementId:row.measurement_id,
      measurementStatus:measurementStatusById.get(row.measurement_id)??'',
      targetKind,
      targetId,
      measuredQuantity:number(row.measured_quantity),
      exactGrossValue:row.exact_gross_value==null?(row.manual_description?number(row.gross_value):null):number(row.exact_gross_value),
      manualDescription:row.manual_description,
      manualUnit:row.manual_unit,
      unitPriceSnapshot:number(row.unit_price_snapshot),
      reference:referenceFromNotes(row.notes),
      notes:row.notes,
    }];
  });

  const profile=profiles[0];
  return {
    contractId,
    legacyContractId:profile?.legacy_origin_id??contractId,
    enterpriseType:profile?.enterprise_type??'apartamentos',
    houses:Array.isArray(profile?.houses)?profile.houses.map(value=>safeText(value)):[],
    measurements:measurements.map(item=>({id:item.id,competence:item.competence,status:item.status,measurementNumber:item.measurement_number??''})),
    origins,
    lines,
  };
}

export async function replaceMeasurementParityStage(scope:MeasurementParityScope,input:{
  measurementId:string;
  targetKind:MeasurementTargetKind;
  targetId:string;
  quantity:number;
  references:string[];
  originName:string;
  legacyServiceId:string;
  exactValue?:number|null;
}){
  const client=getSupabaseClient();

  // Contract services can share the same visible code across towers (for example
  // 25.3 in TORRE 4 and TORRE 6). Never allow a stage opened from one origin to
  // persist a service that belongs to another origin.
  if(input.targetKind==='contract'){
    const sourceResponse=await client
      .from('contract_services')
      .select('id,notes')
      .eq('tenant_id',scope.tenantId)
      .eq('company_id',scope.companyId)
      .eq('id',input.targetId)
      .single();
    if(sourceResponse.error)throw sourceResponse.error;
    const sourceOrigin=originFromNotes((sourceResponse.data as {notes:string|null}).notes);
    if(sourceOrigin&&normalize(sourceOrigin)!==normalize(input.originName)){
      throw new Error(`Este serviço pertence a ${sourceOrigin} e não pode ser lançado em ${input.originName}.`);
    }
  }

  const normalizedReferences=Array.from(new Set(input.references.map(value=>value.trim()).filter(Boolean)));
  if(normalizedReferences.length!==input.references.filter(value=>value.trim()).length)throw new Error('Há unidades duplicadas na seleção. Revise antes de confirmar.');
  const response=await client.rpc('replace_measurement_stage',{
    p_measurement_id:input.measurementId,
    p_contract_service_id:input.targetKind==='contract'?input.targetId:null,
    p_contract_addendum_line_id:input.targetKind==='addendum'?input.targetId:null,
    p_quantity:normalizedReferences.length?null:input.quantity,
    p_references:normalizedReferences.length?normalizedReferences:null,
    p_notes:`origin=${input.originName} | legacy_service=${input.legacyServiceId}`,
    p_exact_value:input.exactValue??null,
  });
  if(response.error)throw response.error;
}

export async function loadMeasurementListTotals(scope:MeasurementParityScope,contractId:string):Promise<Record<string,{gross:number;contractGross:number}>> {
 for(let attempt=0;;attempt++){
  const response=await getSupabaseClient().rpc('engineering_measurement_list_totals',{p_tenant_id:scope.tenantId,p_company_id:scope.companyId,p_contract_id:contractId});
  if(!response.error){
   const result:Record<string,{gross:number;contractGross:number}>={};
   for(const row of (response.data??[]) as {measurement_id:string;gross_amount:number|string;contract_gross:number|string}[]){result[row.measurement_id]={gross:Number(row.gross_amount),contractGross:Number(row.contract_gross)};}
   return result;
  }
  const retryable=['57014','PGRST003','503','504'].includes(response.error.code)||/fetch failed|failed to fetch|network|timeout/i.test(response.error.message);
  if(!retryable||attempt>=1)throw response.error;
  await new Promise<void>(resolve=>setTimeout(resolve,650));
 }
}
