import { SupabaseCardRepository } from '../../finance/infrastructure/SupabaseCardRepository';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { PersonalSettlementsRepository } from '../application/PersonalSettlementsRepository';
import type {
  NewPersonalSettlement,
  PersonalSettlement,
  PersonalSettlementAccount,
  PersonalSettlementItem,
  PersonalSettlementItemInput,
  PersonalSettlementMovement,
  PersonalSettlementMovementInput,
  PersonalSettlementScope,
  PersonalSettlementsSnapshot,
} from '../domain/personalSettlements';

declare const __GESTAO_APP_VARIANT__: 'primary' | 'secondary';

type SettlementRow={id:string;tenant_id:string;company_id:string;person_name:string;direction:'i_owe'|'owes_me';original_amount:number|string;started_on:string;description:string|null;notes:string|null;status:'open'|'partial'|'settled'};
type ItemRow={id:string;settlement_id:string;item_date:string;description:string;amount:number|string;notes:string|null;financial_account_id:string|null;cost_center_id?:string|null;financial_entry_id?:string|null;card_transactions?:{card_id:string;installment_count:number;cost_center_id?:string|null}|null};
type MovementRow={id:string;settlement_id:string;movement_date:string;amount:number|string;note:string|null;financial_account_id:string|null;cost_center_id?:string|null;financial_entry_id?:string|null};
type AccountRow={account_id:string;company_id:string;name:string;bank_institution:string|null;current_balance:number|string;status:string};
type RpcResponse={data:unknown;error:{message:string}|null};

const personalApp=()=>typeof __GESTAO_APP_VARIANT__!=='undefined'&&__GESTAO_APP_VARIANT__==='secondary';

function text(value:string){return value.trim();}
function nullable(value:string){const normalized=value.trim();return normalized||null;}

export class SupabasePersonalSettlementsRepository implements PersonalSettlementsRepository {
  constructor(private readonly client:SupabaseClient){}

  private async rpc(name:string,args:Record<string,unknown>):Promise<unknown>{
    const response=await this.client.rpc(name,args) as unknown as RpcResponse;
    if(response.error)throw new Error(response.error.message);
    return response.data;
  }

  async load(scope:PersonalSettlementScope):Promise<PersonalSettlementsSnapshot>{
    let accountsQuery=this.client.from('financial_account_balances').select('account_id,company_id,name,bank_institution,current_balance,status').eq('tenant_id',scope.tenantId).eq('status','active');
    if(typeof __GESTAO_APP_VARIANT__!=='undefined'&&__GESTAO_APP_VARIANT__==='secondary')accountsQuery=accountsQuery.eq('company_id',scope.companyId);
    const itemColumns='id,settlement_id,item_date,description,amount,notes,financial_account_id'+(personalApp()?',cost_center_id,financial_entry_id,card_transactions!personal_settlement_items_card_transaction_id_fkey(card_id,installment_count,cost_center_id)':'');
    const [settlementsResult,itemsResult,movementsResult,accountsResult,cards]=await Promise.all([
      this.client.from('personal_settlements').select('id,tenant_id,company_id,person_name,direction,original_amount,started_on,description,notes,status').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).order('started_on',{ascending:false}).returns<SettlementRow[]>(),
      this.client.from('personal_settlement_items').select(itemColumns).eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).order('item_date',{ascending:false}).returns<ItemRow[]>(),
      this.client.from('personal_settlement_movements').select('id,settlement_id,movement_date,amount,note,financial_account_id'+(personalApp()?',cost_center_id,financial_entry_id':'')).eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).order('movement_date',{ascending:false}).returns<MovementRow[]>(),
      accountsQuery.order('sort_order',{ascending:true}).order('name').returns<AccountRow[]>(),
      personalApp()?new SupabaseCardRepository(this.client).listCards(scope):Promise.resolve([]),
    ]);
    const error=settlementsResult.error??itemsResult.error??movementsResult.error??accountsResult.error;if(error)throw error;
    const entryResponsibles=new Map<string,string|null>();let responsibles: {id:string;name:string;status:string}[]=[];
    if(personalApp()){
      const people=await this.client.from('cost_centers').select('id,name,status').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).order('name').returns<{id:string;name:string;status:string}[]>();
      if(people.error)throw people.error;responsibles=people.data??[];
      const ids=[...new Set([...(itemsResult.data??[]),...(movementsResult.data??[])].flatMap(row=>row.financial_entry_id?[row.financial_entry_id]:[]))];
      for(let i=0;i<ids.length;i+=100){const entries=await this.client.from('financial_entries').select('id,cost_center_id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('id',ids.slice(i,i+100)).returns<{id:string;cost_center_id:string|null}[]>();if(entries.error)throw entries.error;for(const row of entries.data??[])entryResponsibles.set(row.id,row.cost_center_id);}
    }
    const settlements:PersonalSettlement[]=(settlementsResult.data??[]).map(row=>({id:row.id,tenantId:row.tenant_id,companyId:row.company_id,personName:row.person_name,direction:row.direction,originalAmount:Number(row.original_amount),startedOn:row.started_on,description:row.description,notes:row.notes,status:row.status}));
    const items:PersonalSettlementItem[]=(itemsResult.data??[]).map(row=>({id:row.id,settlementId:row.settlement_id,itemDate:row.item_date,description:row.description,amount:Number(row.amount),notes:row.notes,financialAccountId:row.financial_account_id,cardId:row.card_transactions?.card_id??null,cardInstallments:row.card_transactions?.installment_count??1,costCenterId:row.card_transactions?row.card_transactions.cost_center_id??null:row.financial_entry_id?entryResponsibles.get(row.financial_entry_id)??null:row.cost_center_id??null}));
    const movements:PersonalSettlementMovement[]=(movementsResult.data??[]).map(row=>({id:row.id,settlementId:row.settlement_id,movementDate:row.movement_date,amount:Number(row.amount),note:row.note,financialAccountId:row.financial_account_id,costCenterId:row.financial_entry_id?entryResponsibles.get(row.financial_entry_id)??null:row.cost_center_id??null}));
    const accounts:PersonalSettlementAccount[]=(accountsResult.data??[]).map(row=>({id:row.account_id,name:row.name,bankInstitution:row.bank_institution,currentBalance:Number(row.current_balance)}));
    return{settlements,items,movements,accounts,responsibles,cards:cards.filter(card=>card.status==='active').map(card=>({id:card.id,name:card.name}))};
  }

  private async saveResponsible(action:string,data:Record<string,unknown>,costCenterId:string|null|undefined):Promise<string>{if(!costCenterId)throw new Error('Selecione o responsável.');return String(await this.rpc('save_personal_settlement_responsible',{p_action:action,p_data:data,p_cost_center_id:costCenterId}));}
  async create(input:NewPersonalSettlement):Promise<string>{
    if(personalApp())return this.saveResponsible('create',{...input.scope,personName:input.personName,direction:input.direction,date:input.startedOn,description:input.description,amount:input.amount,notes:input.notes,accountId:input.accountId,cardId:input.cardId??null,installments:input.cardInstallments??1,requestId:input.requestId},input.costCenterId);
    if(input.cardId){
      if(input.direction!=='owes_me'||input.accountId||!input.requestId)throw new Error('Selecione apenas o cartão para uma compra de terceiro.');
      return String(await this.rpc('create_or_add_personal_card_item',{p_tenant_id:input.scope.tenantId,p_company_id:input.scope.companyId,p_settlement_id:null,p_person_name:text(input.personName),p_item_date:input.startedOn,p_description:nullable(input.description),p_amount:input.amount,p_notes:nullable(input.notes),p_card_id:input.cardId,p_installments:input.cardInstallments??1,p_request_id:input.requestId}));
    }
    const data=await this.rpc('create_personal_settlement',{p_tenant_id:input.scope.tenantId,p_company_id:input.scope.companyId,p_person_name:text(input.personName),p_direction:input.direction,p_started_on:input.startedOn,p_description:nullable(input.description),p_amount:input.amount,p_notes:nullable(input.notes),p_account_id:input.accountId});return String(data);
  }
  async addItem(input:PersonalSettlementItemInput):Promise<string>{
    if(personalApp())return this.saveResponsible('addItem',{id:input.settlementId,date:input.itemDate,description:input.description,amount:input.amount,notes:input.notes,accountId:input.accountId,cardId:input.cardId??null,installments:input.cardInstallments??1,requestId:input.requestId},input.costCenterId);
    if(input.cardId){
      if(!input.cardScope||input.accountId||!input.requestId)throw new Error('Selecione apenas o cartão e informe os dados da compra.');
      return String(await this.rpc('create_or_add_personal_card_item',{p_tenant_id:input.cardScope.tenantId,p_company_id:input.cardScope.companyId,p_settlement_id:input.settlementId,p_person_name:null,p_item_date:input.itemDate,p_description:text(input.description),p_amount:input.amount,p_notes:nullable(input.notes),p_card_id:input.cardId,p_installments:input.cardInstallments??1,p_request_id:input.requestId}));
    }
    const data=await this.rpc('add_personal_settlement_item',{p_settlement_id:input.settlementId,p_item_date:input.itemDate,p_description:text(input.description),p_amount:input.amount,p_notes:nullable(input.notes),p_account_id:input.accountId});return String(data);}
  async updateItem(itemId:string,input:Omit<PersonalSettlementItemInput,'settlementId'>):Promise<void>{
    if(personalApp()){
      await this.saveResponsible('editItem',{id:itemId,date:input.itemDate,description:input.description,amount:input.amount,notes:input.notes,accountId:input.accountId,cardId:input.cardId??null,installments:input.cardInstallments??1},input.costCenterId);return;
    }
    await this.rpc('update_personal_settlement_item',{p_item_id:itemId,p_item_date:input.itemDate,p_description:text(input.description),p_amount:input.amount,p_notes:nullable(input.notes),p_account_id:input.accountId});}
  async deleteItem(itemId:string):Promise<void>{if(personalApp()){await this.rpc('change_personal_card_item',{p_item_id:itemId,p_item_date:null,p_description:null,p_amount:null,p_notes:null,p_card_id:null,p_installments:1,p_account_id:null,p_delete:true});return;}await this.rpc('delete_personal_settlement_item',{p_item_id:itemId});}
  async addMovement(input:PersonalSettlementMovementInput):Promise<string>{if(personalApp())return this.saveResponsible('addMovement',{id:input.settlementId,date:input.movementDate,amount:input.amount,notes:input.note,accountId:input.accountId},input.costCenterId);const data=await this.rpc('record_personal_settlement_movement',{p_settlement_id:input.settlementId,p_movement_date:input.movementDate,p_amount:input.amount,p_note:nullable(input.note),p_account_id:input.accountId});return String(data);}
  async updateMovement(movementId:string,input:Omit<PersonalSettlementMovementInput,'settlementId'>):Promise<void>{if(personalApp()){await this.saveResponsible('editMovement',{id:movementId,date:input.movementDate,amount:input.amount,notes:input.note,accountId:input.accountId},input.costCenterId);return;}await this.rpc('update_personal_settlement_movement',{p_movement_id:movementId,p_movement_date:input.movementDate,p_amount:input.amount,p_note:nullable(input.note),p_account_id:input.accountId});}
  async deleteMovement(movementId:string):Promise<void>{await this.rpc('delete_personal_settlement_movement',{p_movement_id:movementId});}
  async deleteSettlement(settlementId:string):Promise<void>{await this.rpc('delete_personal_settlement',{p_settlement_id:settlementId});}
}
