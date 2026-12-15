import type { SupabaseClient } from '@supabase/supabase-js';
import type { EngineeringCompanyScope, EngineeringOverviewRepository } from '../application/EngineeringOverviewRepository';
import type { EngineeringOverview } from '../domain/overview';

type ContractRow = { contract_id:string; contract_number:string; status:string; updated_contract_value:number|string; measured_gross:number|string; gross_balance:number|string; measured_percent:number|string };
type ContractMetaRow = { id:string; work_id:string; client_name:string|null };
type WorkRow = { id:string; name:string };
type MeasurementRow = { measurement_id:string; contract_id:string; competence:string; status:string; gross_amount:number|string; retained_amount:number|string; net_amount:number|string };
type ProductionRow = { employment_contract_id:string; competence:string; executed_quantity:number|string; production_value:number|string };
type AddendumRow = { id:string; addendum_number:string; addendum_type:string; status:string; stated_value:number|string|null };
type ProvisionalRow = { id:string; work_id:string|null; provisional_number:string; title:string|null; status:string; client_name:string|null };
type ProvisionalLineRow = { provisional_id:string; line_total:number|string };

export class SupabaseEngineeringOverviewRepository implements EngineeringOverviewRepository {
  constructor(private readonly client: SupabaseClient) {}

  async load(scope: EngineeringCompanyScope): Promise<EngineeringOverview> {
    const [contracts, contractMeta, works, measurements, production, addenda, provisionals, provisionalLines] = await Promise.all([
      this.client.from('engineering_contract_financial_summary').select('contract_id,contract_number,status,updated_contract_value,measured_gross,gross_balance,measured_percent').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<ContractRow[]>(),
      this.client.from('engineering_contracts').select('id,work_id,client_name').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<ContractMetaRow[]>(),
      this.client.from('works').select('id,name').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<WorkRow[]>(),
      this.client.from('engineering_measurement_monthly_report').select('measurement_id,contract_id,competence,status,gross_amount,retained_amount,net_amount').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<MeasurementRow[]>(),
      this.client.from('engineering_employee_production_summary').select('employment_contract_id,competence,executed_quantity,production_value').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<ProductionRow[]>(),
      this.client.from('contract_addenda').select('id,addendum_number,addendum_type,status,stated_value').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<AddendumRow[]>(),
      this.client.from('provisional_contracts').select('id,work_id,provisional_number,title,status,client_name').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).neq('status','converted').returns<ProvisionalRow[]>(),
      this.client.from('provisional_contract_lines').select('provisional_id,line_total').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).returns<ProvisionalLineRow[]>(),
    ]);
    for (const result of [contracts,contractMeta,works,measurements,production,addenda,provisionals,provisionalLines]) if (result.error) throw result.error;
    const metaByContract=new Map((contractMeta.data??[]).map(row=>[row.id,row]));
    const workById=new Map((works.data??[]).map(row=>[row.id,row.name]));
    const negotiatedByProvisional=new Map<string,number>();
    for (const row of provisionalLines.data??[]) negotiatedByProvisional.set(row.provisional_id,(negotiatedByProvisional.get(row.provisional_id)??0)+Number(row.line_total||0));
    // Contract cards must use only amounts consuming the contract balance.
    // Gross measurements (including manual extras) remain in measurements below.
    return {
      contracts:(contracts.data ?? []).map(r=>{const meta=metaByContract.get(r.contract_id);return{companyId:scope.companyId,contractId:r.contract_id,...(meta?{workId:meta.work_id}:{}),contractNumber:r.contract_number,workName:meta?workById.get(meta.work_id)??r.contract_number:r.contract_number,clientName:meta?.client_name??null,status:r.status,updatedContractValue:Number(r.updated_contract_value),measuredNet:Math.round((Number(r.updated_contract_value)-Number(r.gross_balance))*100)/100,measuredGross:Number(r.measured_gross),grossBalance:Number(r.gross_balance),measuredPercent:Number(r.measured_percent)};}),
      measurements:(measurements.data ?? []).map(r=>({measurementId:r.measurement_id,contractId:r.contract_id,companyId:scope.companyId,competence:r.competence,status:r.status,grossAmount:Number(r.gross_amount),retainedAmount:Number(r.retained_amount),netAmount:Number(r.net_amount)})),
      production:(production.data ?? []).map(r=>({employmentContractId:r.employment_contract_id,competence:r.competence,executedQuantity:Number(r.executed_quantity),productionValue:Number(r.production_value)})),
      addenda:(addenda.data ?? []).map(r=>({id:r.id,addendumNumber:r.addendum_number,addendumType:r.addendum_type,status:r.status,statedValue:r.stated_value===null?null:Number(r.stated_value)})),
      provisionals:(provisionals.data ?? []).map(r=>({id:r.id,workId:r.work_id,companyId:scope.companyId,provisionalNumber:r.provisional_number,title:r.title,status:r.status,clientName:r.client_name,negotiatedValue:negotiatedByProvisional.get(r.id)??0})),
    };
  }
}
