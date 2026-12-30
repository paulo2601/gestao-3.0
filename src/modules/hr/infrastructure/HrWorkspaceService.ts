import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';

export type AttendanceStatus = 'present' | 'absence' | 'medical_certificate' | 'vacation' | 'day_off' | 'other';

export interface AttendanceRecord {
  holidayName?: string | null;
  id: string;
  tenantId: string;
  companyId: string;
  employmentContractId: string;
  attendanceDate: string;
  status: AttendanceStatus;
  checkIn: string | null;
  checkOut: string | null;
  notes: string | null;
}

type AttendanceDbRow = {
  holiday_name: string | null;
  id: string;
  tenant_id: string;
  company_id: string;
  employment_contract_id: string;
  attendance_date: string;
  status: string;
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
};

type TransferResultRow = { new_contract_id: string };

function isTransferResultRow(value: unknown): value is TransferResultRow {
  if (typeof value !== 'object' || value === null || !('new_contract_id' in value)) return false;
  return typeof (value as Record<string, unknown>).new_contract_id === 'string';
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00`);
  value.setDate(value.getDate() + days);
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
}

export async function listAttendanceForDate(scopes: readonly { tenantId: string; companyId: string }[], attendanceDate: string): Promise<AttendanceRecord[]> {
  if (scopes.length === 0) return [];
  const client = getSupabaseClient();
  const rows = await Promise.all(scopes.map(async (scope) => {
    const result = await client
      .from('employee_attendance_daily')
      .select('id,tenant_id,company_id,employment_contract_id,attendance_date,status,check_in,check_out,notes,holiday_name')
      .eq('tenant_id', scope.tenantId)
      .eq('company_id', scope.companyId)
      .eq('attendance_date', attendanceDate)
      .returns<AttendanceDbRow[]>();
    if (result.error) throw result.error;
    return result.data ?? [];
  }));
  return rows.flat().map((row) => ({
    id: row.id,
    tenantId: row.tenant_id,
    companyId: row.company_id,
    employmentContractId: row.employment_contract_id,
    attendanceDate: row.attendance_date,
    status: row.status as AttendanceStatus,
    checkIn: row.check_in,
    checkOut: row.check_out,
    notes: row.notes,
    holidayName: row.holiday_name,
  }));
}

export async function listAttendanceForPeriod(scopes: readonly {tenantId:string;companyId:string}[], startDate:string, endDate:string):Promise<AttendanceRecord[]> {
 if(!scopes.length)return[];const client=getSupabaseClient();const groups=await Promise.all(scopes.map(async scope=>{const result=await client.from('employee_attendance_daily').select('id,tenant_id,company_id,employment_contract_id,attendance_date,status,check_in,check_out,notes,holiday_name').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).gte('attendance_date',startDate).lte('attendance_date',endDate).order('attendance_date').returns<AttendanceDbRow[]>();if(result.error)throw result.error;return result.data??[];}));
 return groups.flat().map(row=>({id:row.id,tenantId:row.tenant_id,companyId:row.company_id,employmentContractId:row.employment_contract_id,attendanceDate:row.attendance_date,status:row.status as AttendanceStatus,checkIn:row.check_in,checkOut:row.check_out,notes:row.notes,holidayName:row.holiday_name}));
}

export async function saveAttendance(input: {
  tenantId: string;
  companyId: string;
  employmentContractId: string;
  attendanceDate: string;
  status: AttendanceStatus;
  checkIn?: string | null;
  checkOut?: string | null;
  notes?: string | null;
}): Promise<void> {
  const client = getSupabaseClient();
  const row: Record<string, string | null> = {
    tenant_id: input.tenantId,
    company_id: input.companyId,
    employment_contract_id: input.employmentContractId,
    attendance_date: input.attendanceDate,
    status: input.status,
    source_system: 'gestao-3.0',
    updated_at: new Date().toISOString(),
  };

  // Undefined means "do not change". This is important for point records:
  // changing only the attendance status must never erase an existing punch.
  if (input.checkIn !== undefined) row.check_in = input.checkIn;
  if (input.checkOut !== undefined) row.check_out = input.checkOut;
  if (input.notes !== undefined) row.notes = input.notes;

  const result = await client.from('employee_attendance_daily').upsert(row, {
    onConflict: 'tenant_id,company_id,employment_contract_id,attendance_date',
  });
  if (result.error) throw result.error;
}

export async function registerAttendancePunch(input: {
  tenantId: string;
  companyId: string;
  employmentContractId: string;
  attendanceDate: string;
  punch: 'check_in' | 'check_out';
  time: string;
}): Promise<void> {
  const client = getSupabaseClient();
  const existing = await client
    .from('employee_attendance_daily')
    .select('id,check_in,check_out')
    .eq('tenant_id', input.tenantId)
    .eq('company_id', input.companyId)
    .eq('employment_contract_id', input.employmentContractId)
    .eq('attendance_date', input.attendanceDate)
    .maybeSingle();
  if (existing.error) throw existing.error;

  if (input.punch === 'check_out' && !existing.data?.check_in) {
    throw new Error('Registre a entrada antes de registrar a saída.');
  }

  const payload: Record<string, string> = {
    tenant_id: input.tenantId,
    company_id: input.companyId,
    employment_contract_id: input.employmentContractId,
    attendance_date: input.attendanceDate,
    status: 'present',
    source_system: 'gestao-3.0',
    updated_at: new Date().toISOString(),
    [input.punch]: input.time,
  };
  const result = await client.from('employee_attendance_daily').upsert(payload, {
    onConflict: 'tenant_id,company_id,employment_contract_id,attendance_date',
  });
  if (result.error) throw result.error;
}

export async function saveAttendanceBatch(inputs: readonly {
  tenantId: string;
  companyId: string;
  employmentContractId: string;
  attendanceDate: string;
  status: AttendanceStatus;
}[]): Promise<void> {
  if (inputs.length === 0) return;
  const client = getSupabaseClient();
  const rows = inputs.map((input) => ({
    tenant_id: input.tenantId,
    company_id: input.companyId,
    employment_contract_id: input.employmentContractId,
    attendance_date: input.attendanceDate,
    status: input.status,
    source_system: 'gestao-3.0',
    updated_at: new Date().toISOString(),
  }));
  const result = await client.from('employee_attendance_daily').upsert(rows, { onConflict: 'tenant_id,company_id,employment_contract_id,attendance_date' });
  if (result.error) throw result.error;
}

export async function saveAttendancePeriod(input: {
  tenantId: string;
  companyId: string;
  employmentContractId: string;
  startDate: string;
  endDate: string;
  status: 'medical_certificate' | 'vacation';
  notes?: string | null;
}): Promise<void> {
  if (input.endDate < input.startDate) throw new Error('A data final não pode ser anterior à data inicial.');
  const rows: Array<{
    tenant_id: string;
    company_id: string;
    employment_contract_id: string;
    attendance_date: string;
    status: 'medical_certificate' | 'vacation';
    check_in: null;
    check_out: null;
    notes: string | null;
    source_system: string;
    updated_at: string;
  }> = [];
  const updatedAt = new Date().toISOString();
  for (let date = input.startDate; date <= input.endDate; date = addDays(date, 1)) {
    rows.push({
      tenant_id: input.tenantId,
      company_id: input.companyId,
      employment_contract_id: input.employmentContractId,
      attendance_date: date,
      status: input.status,
      check_in: null,
      check_out: null,
      notes: input.notes ?? null,
      source_system: 'gestao-3.0',
      updated_at: updatedAt,
    });
  }
  if (rows.length === 0) return;
  const client = getSupabaseClient();
  const result = await client.from('employee_attendance_daily').upsert(rows, { onConflict: 'tenant_id,company_id,employment_contract_id,attendance_date' });
  if (result.error) throw result.error;
}

export async function transferEmployeeCompany(input: {
  tenantId: string;
  sourceCompanyId: string;
  targetCompanyId: string;
  employmentContractId: string;
  effectiveOn: string;
  targetCostCenterId?: string | null;
  allocationPercent?: number;
}): Promise<string> {
  const client = getSupabaseClient();
  const { data: rawData, error } = await client.rpc('transfer_hr_employee_company', {
    p_tenant_id: input.tenantId,
    p_source_company_id: input.sourceCompanyId,
    p_target_company_id: input.targetCompanyId,
    p_employment_contract_id: input.employmentContractId,
    p_effective_on: input.effectiveOn,
    p_target_cost_center_id: input.targetCostCenterId ?? null,
    p_allocation_percent: input.allocationPercent ?? 100,
  }) as { data: unknown; error: unknown };
  if (error !== null && error !== undefined) {
    throw error instanceof Error ? error : new Error(typeof error === 'string' ? error : 'Falha ao transferir colaborador entre empresas.');
  }
  const row: unknown = Array.isArray(rawData) ? rawData[0] : rawData;
  if (!isTransferResultRow(row)) throw new Error('A transferência foi concluída sem retornar o novo vínculo.');
  return row.new_contract_id;
}


type ComplianceDocumentDbRow={id:string;tenant_id:string;company_id:string;employment_contract_id:string;document_type:string;document_number:string|null;issued_on:string|null;expires_on:string|null;notes:string|null;status:string;file_path:string|null;file_name:string|null};
type ComplianceNaDbRow={id:string;tenant_id:string;company_id:string;employment_contract_id:string;document_key:string;reason:string};
type ComplianceOccurrenceDbRow={id:string;tenant_id:string;company_id:string;employment_contract_id:string;occurrence_type:string;starts_on:string;ends_on:string;description:string|null;vacation_cycle_start:string|null};

export type HrComplianceRecord = {
  id: string;
  tenantId: string;
  companyId: string;
  employmentContractId: string;
  kind: 'aso' | 'nr' | 'vacation';
  title: string;
  startsOn: string | null;
  endsOn: string | null;
  expiresOn: string | null;
  notes: string | null;
  status: string;
  hasAttachment: boolean;
  vacationCycleStart?: string | null;
};

export async function listHrComplianceRecords(scopes: readonly { tenantId: string; companyId: string }[]): Promise<HrComplianceRecord[]> {
  if (scopes.length === 0) return [];
  const client = getSupabaseClient();
  const groups = await Promise.all(scopes.map(async (scope) => {
    const [documents, occurrences, applicability] = await Promise.all([
      client.from('employee_documents').select('id,tenant_id,company_id,employment_contract_id,document_type,document_number,issued_on,expires_on,notes,status,file_path,file_name').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('document_type',['aso','other']).returns<ComplianceDocumentDbRow[]>(),
      client.from('employee_occurrences').select('id,tenant_id,company_id,employment_contract_id,occurrence_type,starts_on,ends_on,description,vacation_cycle_start').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).eq('status','active').eq('occurrence_type','vacation').returns<ComplianceOccurrenceDbRow[]>(),
      client.from('hr_compliance_not_applicable').select('id,tenant_id,company_id,employment_contract_id,document_key,reason').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<ComplianceNaDbRow[]>(),
    ]);
    if(applicability.error)throw applicability.error;
    if (documents.error) throw documents.error;
    if (occurrences.error) throw occurrences.error;
    const documentRows=(documents.data??[]).map((row):HrComplianceRecord=>({id:row.id,tenantId:row.tenant_id,companyId:row.company_id,employmentContractId:row.employment_contract_id,kind:row.document_type==='aso'?'aso':'nr',title:row.document_type==='aso'?'ASO':(row.document_number||'NR / treinamento'),startsOn:row.issued_on,endsOn:null,expiresOn:row.expires_on,notes:row.notes,status:row.status,hasAttachment:!!(row.file_path||row.file_name)}));
    const occurrenceRows=(occurrences.data??[]).map((row):HrComplianceRecord=>({id:row.id,tenantId:row.tenant_id,companyId:row.company_id,employmentContractId:row.employment_contract_id,kind:'vacation',title:'Férias',startsOn:row.starts_on,endsOn:row.ends_on,expiresOn:null,notes:row.description,status:'active',hasAttachment:false,vacationCycleStart:row.vacation_cycle_start}));
    const naRows=(applicability.data??[]).map((row):HrComplianceRecord=>({id:row.id,tenantId:row.tenant_id,companyId:row.company_id,employmentContractId:row.employment_contract_id,kind:'nr',title:row.document_key==='os'?'Ordem de Serviço · NR-01':'NR-'+row.document_key.slice(2),startsOn:null,endsOn:null,expiresOn:null,notes:row.reason,status:'not_applicable',hasAttachment:false}));
    return [...documentRows,...occurrenceRows,...naRows];
  }));
  return groups.flat().sort((a,b)=>(b.startsOn??b.expiresOn??'').localeCompare(a.startsOn??a.expiresOn??''));
}

export async function saveHrComplianceRecord(input: {
  tenantId:string; companyId:string; employmentContractId:string; kind:'aso'|'nr'|'vacation';
  title?:string; startsOn:string; endsOn?:string|null; expiresOn?:string|null; notes?:string|null;
}): Promise<void> {
  const client=getSupabaseClient();
  if(input.kind==='vacation'){
    const result=await client.from('employee_occurrences').insert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,occurrence_type:'vacation',starts_on:input.startsOn,ends_on:input.endsOn||input.startsOn,excused:true,payroll_effect:'none',description:input.notes??null,status:'active'});
    if(result.error)throw result.error;
    await saveAttendancePeriod({tenantId:input.tenantId,companyId:input.companyId,employmentContractId:input.employmentContractId,startDate:input.startsOn,endDate:input.endsOn||input.startsOn,status:'vacation',notes:input.notes??null});
    return;
  }
  const documentType=input.kind==='aso'?'aso':'other';
  const number=input.kind==='nr'?(input.title||'NR / treinamento'):null;
  let check=client.from('employee_documents').select('id').eq('tenant_id',input.tenantId).eq('company_id',input.companyId).eq('employment_contract_id',input.employmentContractId).eq('document_type',documentType).eq('issued_on',input.startsOn).eq('status','valid');
  check=number===null?check.is('document_number',null):check.eq('document_number',number);
  check=input.expiresOn?check.eq('expires_on',input.expiresOn):check.is('expires_on',null);
  const existing=await check.limit(1);
  if(existing.error)throw existing.error;
  if(existing.data?.length)throw new Error('Este documento já está cadastrado para o colaborador com essas datas. Selecione o próximo ou revise o registro existente.');
  const result=await client.from('employee_documents').insert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,document_type:documentType,document_number:number,issued_on:input.startsOn,expires_on:input.expiresOn??null,status:'valid',notes:input.notes??null});
  if(result.error?.code==='23505')throw new Error('Já existe este documento. Edite o original ou pule para o próximo colaborador. A renovação deve ser posterior ao vencimento.');
  if(result.error)throw result.error;
}


export async function markHrComplianceNotApplicable(input:{tenantId:string;companyId:string;employmentContractId:string;documentKey:string;reason:string}):Promise<void>{
 const result=await getSupabaseClient().from('hr_compliance_not_applicable').upsert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,document_key:input.documentKey,reason:input.reason.trim(),updated_at:new Date().toISOString()},{onConflict:'tenant_id,company_id,employment_contract_id,document_key'});
 if(result.error)throw Error(result.error.message);
}
export async function deleteHrComplianceRecord(record:HrComplianceRecord):Promise<void>{
  if(record.status==='not_applicable'){
   const result=await getSupabaseClient().from('hr_compliance_not_applicable').delete().eq('id',record.id).eq('tenant_id',record.tenantId).eq('company_id',record.companyId).eq('employment_contract_id',record.employmentContractId).select('id');
   if(result.error)throw Error(result.error.message);
   if(result.data?.length!==1)throw Error('Registro não encontrado ou sem autorização.');
   return;
  }
  if(record.kind==='vacation'||record.hasAttachment)throw new Error('Este registro exige tratamento pelo fluxo original de férias ou documentos anexados.');
  const result=await getSupabaseClient().from('employee_documents').delete().eq('id',record.id).eq('tenant_id',record.tenantId).eq('company_id',record.companyId).eq('employment_contract_id',record.employmentContractId).eq('document_type',record.kind==='aso'?'aso':'other').is('file_path',null).is('file_name',null).select('id');
  if(result.error)throw result.error;
  if(result.data?.length!==1)throw new Error('Registro não encontrado ou sem autorização para excluir.');
}
export async function updateHrComplianceRecord(record:HrComplianceRecord,input:{startsOn:string;expiresOn:string;notes:string}):Promise<void>{
  if(record.kind==='vacation'||record.hasAttachment)throw new Error('Este registro deve ser alterado no fluxo original.');
  const result=await getSupabaseClient().from('employee_documents').update({issued_on:input.startsOn,expires_on:input.expiresOn,notes:input.notes||null}).eq('id',record.id).eq('tenant_id',record.tenantId).eq('company_id',record.companyId).eq('employment_contract_id',record.employmentContractId).eq('document_type',record.kind==='aso'?'aso':'other').is('file_path',null).is('file_name',null).select('id');
  if(result.error?.code==='23505')throw new Error('Já existe documento com essas datas.');
  if(result.error)throw result.error;
  if(result.data?.length!==1)throw new Error('Registro não encontrado ou sem autorização para editar.');
}

type EpiDeliveryDbRow={id:string;tenant_id:string;company_id:string;employment_contract_id:string;epi_name:string;quantity:number;delivered_on:string;ca_number:string|null;notes:string|null;created_at:string};

export type HrEpiDelivery={
  id:string; tenantId:string; companyId:string; employmentContractId:string;
  epiName:string; quantity:number; deliveredOn:string; caNumber:string|null; notes:string|null; createdAt:string;
};

export async function listEpiDeliveries(scopes: readonly {tenantId:string;companyId:string}[]):Promise<HrEpiDelivery[]>{
  if(scopes.length===0)return[];
  const client=getSupabaseClient();
  const groups=await Promise.all(scopes.map(async scope=>{
    const result=await client.from('employee_epi_deliveries')
      .select('id,tenant_id,company_id,employment_contract_id,epi_name,quantity,delivered_on,ca_number,notes,created_at')
      .eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId)
      .order('delivered_on',{ascending:false}).order('created_at',{ascending:false})
      .returns<EpiDeliveryDbRow[]>();
    if(result.error)throw result.error;
    return result.data??[];
  }));
  return groups.flat().map(row=>({id:row.id,tenantId:row.tenant_id,companyId:row.company_id,employmentContractId:row.employment_contract_id,epiName:row.epi_name,quantity:row.quantity,deliveredOn:row.delivered_on,caNumber:row.ca_number,notes:row.notes,createdAt:row.created_at}))
    .sort((a,b)=>b.deliveredOn.localeCompare(a.deliveredOn)||b.createdAt.localeCompare(a.createdAt));
}

export async function saveEpiDelivery(input:{tenantId:string;companyId:string;employmentContractId:string;epiName:string;quantity:number;deliveredOn:string;caNumber?:string|null;notes?:string|null}):Promise<void>{
  const epiName=input.epiName.trim();
  if(!epiName)throw new Error('Informe o EPI entregue.');
  if(!Number.isInteger(input.quantity)||input.quantity<=0)throw new Error('Informe uma quantidade válida.');
  const client=getSupabaseClient();
  const result=await client.from('employee_epi_deliveries').insert({
    tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,
    epi_name:epiName,quantity:input.quantity,delivered_on:input.deliveredOn,ca_number:input.caNumber?.trim()||null,notes:input.notes?.trim()||null
  });
  if(result.error)throw result.error;
}


type BankHourDbRow={id:string;tenant_id:string;company_id:string;employment_contract_id:string;occurred_on:string;minutes:number;description:string|null;created_at:string};
export type HrBankHourMovement={id:string;tenantId:string;companyId:string;employmentContractId:string;occurredOn:string;minutes:number;description:string|null;createdAt:string};

export async function listBankHourMovements(scopes:readonly {tenantId:string;companyId:string}[],competenceMonth:string):Promise<HrBankHourMovement[]>{
 if(!scopes.length)return[];const client=getSupabaseClient();const start=competenceMonth.slice(0,7)+'-01';const end=new Date(Number(start.slice(0,4)),Number(start.slice(5,7)),0);const endDate=`${end.getFullYear()}-${String(end.getMonth()+1).padStart(2,'0')}-${String(end.getDate()).padStart(2,'0')}`;
 const groups=await Promise.all(scopes.map(async scope=>{const result=await client.from('employee_bank_hour_movements').select('id,tenant_id,company_id,employment_contract_id,occurred_on,minutes,description,created_at').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).gte('occurred_on',start).lte('occurred_on',endDate).order('occurred_on',{ascending:false}).returns<BankHourDbRow[]>();if(result.error)throw result.error;return result.data??[];}));
 return groups.flat().map(r=>({id:r.id,tenantId:r.tenant_id,companyId:r.company_id,employmentContractId:r.employment_contract_id,occurredOn:r.occurred_on,minutes:r.minutes,description:r.description,createdAt:r.created_at}));
}
export async function saveBankHourMovement(input:{tenantId:string;companyId:string;employmentContractId:string;occurredOn:string;minutes:number;description?:string|null}):Promise<void>{if(!Number.isInteger(input.minutes)||input.minutes===0)throw new Error('Informe minutos positivos para crédito ou negativos para débito.');const result=await getSupabaseClient().from('employee_bank_hour_movements').insert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,occurred_on:input.occurredOn,minutes:input.minutes,description:input.description?.trim()||null});if(result.error)throw result.error;}
export async function closeBankHourCompetence(input:{tenantId:string;companyId:string;employmentContractId:string;competenceMonth:string}):Promise<void>{const result=await getSupabaseClient().from('employee_bank_hour_closings').upsert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,competence_month:input.competenceMonth.slice(0,7)+'-01'},{onConflict:'tenant_id,company_id,employment_contract_id,competence_month'});if(result.error)throw result.error;}


type HrDocumentDbRow={id:string;tenant_id:string;company_id:string;employment_contract_id:string;document_type:string;issued_on:string|null;notes:string|null;file_path:string|null;file_name:string|null;mime_type:string|null;file_size_bytes:number|null;created_at:string};
export type HrEmployeeDocument={id:string;tenantId:string;companyId:string;employmentContractId:string;documentType:string;issuedOn:string|null;notes:string|null;filePath:string|null;fileName:string|null;mimeType:string|null;fileSizeBytes:number|null;createdAt:string};
export async function listEmployeeDocuments(scopes:readonly {tenantId:string;companyId:string}[]):Promise<HrEmployeeDocument[]>{if(!scopes.length)return[];const client=getSupabaseClient();const groups=await Promise.all(scopes.map(async scope=>{const result=await client.from('employee_documents').select('id,tenant_id,company_id,employment_contract_id,document_type,issued_on,notes,file_path,file_name,mime_type,file_size_bytes,created_at').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).not('file_path','is',null).order('created_at',{ascending:false}).returns<HrDocumentDbRow[]>();if(result.error)throw result.error;return result.data??[];}));return groups.flat().map(r=>({id:r.id,tenantId:r.tenant_id,companyId:r.company_id,employmentContractId:r.employment_contract_id,documentType:r.document_type,issuedOn:r.issued_on,notes:r.notes,filePath:r.file_path,fileName:r.file_name,mimeType:r.mime_type,fileSizeBytes:r.file_size_bytes,createdAt:r.created_at}));}
export async function uploadEmployeeDocument(input:{tenantId:string;companyId:string;employmentContractId:string;documentType:string;file:File;notes?:string|null}):Promise<void>{const client=getSupabaseClient();const safe=input.file.name.replace(/[^a-zA-Z0-9._-]+/g,'_');const path=`${input.tenantId}/${input.companyId}/${input.employmentContractId}/${crypto.randomUUID()}-${safe}`;const upload=await client.storage.from('hr-documents').upload(path,input.file,{...(input.file.type?{contentType:input.file.type}:{}),upsert:false});if(upload.error)throw upload.error;const row=await client.from('employee_documents').insert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,document_type:input.documentType,issued_on:new Date().toISOString().slice(0,10),notes:input.notes?.trim()||null,file_path:path,file_name:input.file.name,mime_type:input.file.type||null,file_size_bytes:input.file.size});if(row.error){await client.storage.from('hr-documents').remove([path]);throw row.error;}}
export async function openEmployeeDocument(filePath:string):Promise<string>{const result=await getSupabaseClient().storage.from('hr-documents').createSignedUrl(filePath,60);if(result.error)throw result.error;return result.data.signedUrl;}

export async function saveFortnightClosing(input:{tenantId:string;companyId:string;competenceMonth:string;payrollHalf:1|2;filters:Record<string,string>;totalAmount:number}){const result=await getSupabaseClient().from('hr_fortnight_closings').upsert({tenant_id:input.tenantId,company_id:input.companyId,competence_month:input.competenceMonth,payroll_half:input.payrollHalf,status:'closed',filters:input.filters,total_amount:input.totalAmount,closed_at:new Date().toISOString(),updated_at:new Date().toISOString()},{onConflict:'tenant_id,company_id,competence_month,payroll_half'});if(result.error)throw result.error;}

export type HrAddressFields={postal_code:string;address_line:string;address_number:string;address_extra:string;district:string;city:string;state:string};
export async function loadHrAddress(tenantId:string,employeeId:string){const {data,error}=await getSupabaseClient().from('employee_profiles').select('postal_code,address_line,address_number,address_extra,district,city,state').eq('tenant_id',tenantId).eq('employee_id',employeeId).maybeSingle();if(error)throw error;return data;}
export async function saveHrAddress(tenantId:string,employeeId:string,address:HrAddressFields){const client=getSupabaseClient();const payload={...address,postal_code:address.postal_code.replace(/\D/g,''),state:address.state.trim().toUpperCase()};const {data,error}=await client.from('employee_profiles').update(payload).eq('tenant_id',tenantId).eq('employee_id',employeeId).select('employee_id').maybeSingle();if(error)throw new Error('Não foi possível atualizar o endereço: '+error.message);if(!data){const {data:employee,error:lookupError}=await client.from('employees').select('id').eq('tenant_id',tenantId).eq('id',employeeId).maybeSingle();if(lookupError)throw new Error('Falha ao verificar o vínculo do colaborador: '+lookupError.message);if(!employee)throw new Error('Colaborador não encontrado ou sem acesso. O endereço não foi alterado.');const {error:insertError}=await client.from('employee_profiles').insert({tenant_id:tenantId,employee_id:employeeId,...payload});if(insertError){if(insertError.code==='23505'){const {data:retry,error:retryError}=await client.from('employee_profiles').update(payload).eq('tenant_id',tenantId).eq('employee_id',employeeId).select('employee_id').maybeSingle();if(retryError||!retry)throw new Error('Perfil já existente, mas não foi possível atualizar: '+(retryError?.message||'sem permissão'));}else throw new Error('Falha ao criar somente o perfil de endereço: '+insertError.message);}}}

export async function sendEmployeeClockInvite(employmentContractId:string):Promise<void>{const response:unknown=await getSupabaseClient().functions.invoke<unknown>('employee-clock-invite',{body:{employmentContractId}});if(typeof response!=='object'||response===null||!('error' in response))throw new Error('Resposta inválida ao solicitar convite.');if(response.error){const issue:unknown=response.error;const message=issue instanceof Error?issue.message:typeof issue==='string'?issue:'Falha desconhecida ao enviar convite do Ponto Digital.';throw new Error(message);}}

export type ClockReportEvent={employment_contract_id:string;punch_kind:string;captured_at:string};
export async function listClockReportEvents(contractIds:string[],startDate:string,endDate:string):Promise<ClockReportEvent[]>{
 if(!contractIds.length)return[];
 const start=new Date(startDate+'T00:00:00-03:00').toISOString();
 const end=new Date(new Date(endDate+'T00:00:00-03:00').getTime()+86400000).toISOString();
 const results=await Promise.all(Array.from({length:Math.ceil(contractIds.length/100)},(_,i)=>contractIds.slice(i*100,(i+1)*100)).map(async ids=>{
  const result=await getSupabaseClient().from('employee_clock_events').select('employment_contract_id,punch_kind,captured_at').in('employment_contract_id',ids).gte('captured_at',start).lt('captured_at',end).order('captured_at',{ascending:true}).limit(10000);
  if(result.error)throw result.error;return result.data??[];
 }));
 return results.flat();
}

export type ClockPunchKind='entry'|'lunch_out'|'lunch_in'|'exit';
export type ClockAdjustment={employment_contract_id:string;attendance_date:string;punch_kind:ClockPunchKind;corrected_time:string;original_time:string|null;created_at:string};
export async function listClockAdjustments(ids:string[],start:string,end:string):Promise<ClockAdjustment[]>{
 if(!ids.length)return[];
 const results=await Promise.all(Array.from({length:Math.ceil(ids.length/100)},(_,i)=>ids.slice(i*100,(i+1)*100)).map(async batch=>{
 const r=await getSupabaseClient().from('employee_clock_adjustments').select('employment_contract_id,attendance_date,punch_kind,corrected_time,original_time,created_at').in('employment_contract_id',batch).gte('attendance_date',start).lte('attendance_date',end).limit(10000);
 if(r.error)throw r.error;return r.data as ClockAdjustment[];}));
 return results.flat();
}
export async function saveClockAdjustment(input:{tenantId:string;companyId:string;employmentContractId:string;attendanceDate:string;punchKind:ClockPunchKind;correctedTime:string;originalTime:string|null;reason:string}):Promise<void>{
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.correctedTime))throw new Error('Horário inválido.');
 if(input.reason.trim().length<5)throw new Error('Informe uma justificativa com pelo menos 5 caracteres.');
 const r=await getSupabaseClient().from('employee_clock_adjustments').upsert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,attendance_date:input.attendanceDate,punch_kind:input.punchKind,corrected_time:input.correctedTime,original_time:input.originalTime,reason:input.reason.trim(),created_at:new Date().toISOString()},{onConflict:'employment_contract_id,attendance_date,punch_kind'}).select('employment_contract_id,attendance_date,punch_kind,corrected_time').single();
 if(r.error)throw r.error;
 if(!r.data||r.data.employment_contract_id!==input.employmentContractId||r.data.attendance_date!==input.attendanceDate||r.data.punch_kind!==input.punchKind||String(r.data.corrected_time).slice(0,5)!==input.correctedTime)throw new Error('A correção não foi confirmada pelo banco. Tente novamente.');
}

/** Atomic day correction using the existing RLS and clock-adjustment audit trigger. */
export async function saveClockDayAdjustments(input:{tenantId:string;companyId:string;employmentContractId:string;attendanceDate:string;reason:string;punches:{punchKind:ClockPunchKind;correctedTime:string;originalTime:string|null}[]}):Promise<void>{
 if(!input.punches.length||input.punches.length>4||new Set(input.punches.map(p=>p.punchKind)).size!==input.punches.length)throw new Error('Marcações inválidas.');
 if(input.reason.trim().length<5)throw new Error('Informe a justificativa.');
 const now=new Date().toLocaleString('sv-SE',{timeZone:'America/Sao_Paulo',hour12:false});
 if(input.attendanceDate>now.slice(0,10)||input.punches.some(p=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(p.correctedTime)||input.attendanceDate===now.slice(0,10)&&p.correctedTime>now.slice(11,16)))throw new Error('Horário inválido ou futuro.');
 const client=getSupabaseClient();
 const auth=await client.auth.getUser();if(auth.error||!auth.data.user)throw new Error('Sessão inválida. Entre novamente.');
 const userId=auth.data.user.id;
 const contract=await client.from('employment_contracts').select('id').eq('tenant_id',input.tenantId).eq('company_id',input.companyId).eq('id',input.employmentContractId).single();
 if(contract.error||!contract.data)throw new Error('Contrato não localizado no escopo autorizado.');
 const timestamp=new Date().toISOString();
 const rows=input.punches.map(p=>({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,attendance_date:input.attendanceDate,punch_kind:p.punchKind,corrected_time:p.correctedTime,original_time:p.originalTime,reason:input.reason.trim(),changed_by:userId,created_at:timestamp}));
 const result=await client.from('employee_clock_adjustments').upsert(rows,{onConflict:'employment_contract_id,attendance_date,punch_kind'}).select('employment_contract_id,attendance_date,punch_kind,corrected_time');
 if(result.error)throw result.error;
 if(result.data?.length!==rows.length||!rows.every(p=>result.data?.some(r=>r.employment_contract_id===p.employment_contract_id&&r.attendance_date===p.attendance_date&&r.punch_kind===p.punch_kind&&String(r.corrected_time).slice(0,5)===p.corrected_time)))throw new Error('O banco não confirmou todas as correções. Reconsulte antes de tentar novamente.');
}

export type ClockCancellation={employment_contract_id:string;attendance_date:string;punch_kind:ClockPunchKind|'all';reason:string;cancelled_at:string};
export async function listClockCancellations(ids:string[],start:string,end:string):Promise<ClockCancellation[]>{
 if(!ids.length)return[];
 const batches=Array.from({length:Math.ceil(ids.length/100)},(_,i)=>ids.slice(i*100,(i+1)*100));
 const result=await Promise.all(batches.map(async batch=>{
  const r=await getSupabaseClient().from('employee_clock_cancellations').select('employment_contract_id,attendance_date,punch_kind,reason,cancelled_at').in('employment_contract_id',batch).gte('attendance_date',start).lte('attendance_date',end);
  if(r.error)throw r.error;return r.data as ClockCancellation[];
 }));
 return result.flat();
}
export async function cancelClockPunch(input:{tenantId:string;companyId:string;employmentContractId:string;attendanceDate:string;punchKind:ClockPunchKind|'all';reason:string}):Promise<void>{
 if(input.reason.trim().length<5)throw new Error('Informe uma justificativa com pelo menos 5 caracteres.');
 const r=await getSupabaseClient().from('employee_clock_cancellations').insert({tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.employmentContractId,attendance_date:input.attendanceDate,punch_kind:input.punchKind,reason:input.reason.trim()});
 if(r.error)throw r.error;
}


/** Busca versões de jornada aplicáveis ao período, sem alterar registros históricos. */
export type WorkScheduleVersion={
 employment_contract_id:string;
 effective_on:string;
 weekdays:import('../domain/assessScheduledDay').ScheduleDay[];
 tolerance_minutes:number;
 review_required:boolean;
};
export async function listWorkSchedulesForPeriod(
 contractIds:string[],startDate:string,endDate:string
):Promise<WorkScheduleVersion[]>{
 if(!contractIds.length)return [];
 const client=getSupabaseClient();
 const groups=await Promise.all(Array.from({length:Math.ceil(contractIds.length/100)},(_,i)=>contractIds.slice(i*100,(i+1)*100)).map(async ids=>{
  const {data,error}=await client.from('employee_work_schedules')
   .select('employment_contract_id,effective_on,weekdays,tolerance_minutes,review_required')
   .in('employment_contract_id',ids).lte('effective_on',endDate)
   .order('effective_on',{ascending:false}).limit(10000);
  if(error)throw error;
  return (data??[]) as WorkScheduleVersion[];
 }));
 // Inclui versões anteriores ao início, necessárias para apurar os primeiros dias do período.
 return groups.flat().filter(row=>row.effective_on<=endDate);
}
export function scheduleForDate(versions:WorkScheduleVersion[],contractId:string,date:string){
 return versions.filter(v=>v.employment_contract_id===contractId&&v.effective_on<=date)
  .sort((a,b)=>b.effective_on.localeCompare(a.effective_on))[0]??null;
}

/** Persistência de jornada isolada da camada visual. */
export async function loadEmployeeWorkSchedule(contractId:string,tenantId:string,companyId:string){
 const {data,error}=await getSupabaseClient().from('employee_work_schedules')
 .select('effective_on,weekdays,review_required')
 .eq('employment_contract_id',contractId).eq('tenant_id',tenantId).eq('company_id',companyId)
 .order('effective_on',{ascending:false}).limit(1).maybeSingle();
 if(error)throw error;
 return data;
}
export async function saveEmployeeWorkSchedule(input:{
 tenantId:string;companyId:string;contractId:string;effectiveOn:string;
 weekdays:import('../domain/assessScheduledDay').ScheduleDay[];reviewRequired:boolean
}){
 const {error}=await getSupabaseClient().from('employee_work_schedules').upsert({
 tenant_id:input.tenantId,company_id:input.companyId,employment_contract_id:input.contractId,
 effective_on:input.effectiveOn,weekdays:input.weekdays,review_required:input.reviewRequired
 },{onConflict:'employment_contract_id,effective_on'});
 if(error)throw error;
}


/** Solicitações do Ponto Digital: leitura administrativa sujeita ao RLS do Supabase. */
export type ClockCorrectionRequest = {
  id:string;
  user_id:string;
  employment_contract_id:string;
  attendance_date:string;
  punch_kind:ClockPunchKind;
  requested_time:string;
  reason:string;
  status:'pending'|'approved'|'rejected';
  created_at:string;
  decided_at:string|null;
  decided_by:string|null;
  decision_reason:string|null;
  approved_time:string|null;
};

export async function listClockCorrectionRequests(contractIds:string[],startDate:string,endDate:string):Promise<ClockCorrectionRequest[]> {
  if(!contractIds.length)return [];
  const client=getSupabaseClient();
  const groups=await Promise.all(Array.from({length:Math.ceil(contractIds.length/100)},(_,i)=>contractIds.slice(i*100,(i+1)*100)).map(async ids=>{
    const result=await client.from('employee_clock_correction_requests')
      .select('id,user_id,employment_contract_id,attendance_date,punch_kind,requested_time,reason,status,created_at,decided_at,decided_by,decision_reason,approved_time')
      .in('employment_contract_id',ids)
      .gte('attendance_date',startDate)
      .lte('attendance_date',endDate)
      .order('created_at',{ascending:false})
      .limit(10000);
    if(result.error)throw result.error;
    return (result.data??[]) as ClockCorrectionRequest[];
  }));
  return groups.flat().sort((a,b)=>b.created_at.localeCompare(a.created_at));
}

/** A aprovação deve ocorrer somente na função SQL transacional, nunca via UPDATE direto do navegador. */
export async function decideClockCorrectionRequest(input:{requestId:string;decision:'approved'|'rejected';reason:string;approvedTime?:string}):Promise<void>{
  if(input.reason.trim().length<5)throw new Error('Informe a justificativa da decisão.');
  if(input.decision==='approved'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.approvedTime??''))throw new Error('Informe um horário válido.');
  const result=await getSupabaseClient().rpc('hr_decide_clock_correction_request',{
    p_request_id:input.requestId,
    p_decision:input.decision,
    p_reason:input.reason.trim(),
    p_approved_time:input.decision==='approved'?input.approvedTime:null,
  });
  if(result.error)throw result.error;
}

/** Read-only pending administrative imports; never merged into official clock records. */
export type PendingImportRow={
 id:string;employment_contract_id:string;attendance_date:string;entry_time:string;lunch_out_time:string;lunch_in_time:string;exit_time:string;source_file:string;reported_by:string;provenance_note:string;status:string;
};
export async function listPendingClockImports(ids:string[],start:string,end:string):Promise<PendingImportRow[]> {
 if(!ids.length)return [];
   const client=getSupabaseClient();
   const result=await Promise.all(Array.from({length:Math.ceil(ids.length/100)},(_,i)=>ids.slice(i*100,(i+1)*100)).map(async batch=>{
    const rows:PendingImportRow[]=[];
    for(let offset=0;;offset+=500){
     const response=await client.from('employee_clock_import_pending').select('id,employment_contract_id,attendance_date,entry_time,lunch_out_time,lunch_in_time,exit_time,source_file,reported_by,provenance_note,status').in('employment_contract_id',batch).gte('attendance_date',start).lte('attendance_date',end).eq('status','pending_verification').order('id').range(offset,offset+499).returns<PendingImportRow[]>();
     if(response.error)throw response.error;
     const page=response.data??[];rows.push(...page);if(page.length<500)break;
    }return rows;
   }));
 return result.flat();
}
