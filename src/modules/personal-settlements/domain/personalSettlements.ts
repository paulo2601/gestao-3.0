export type PersonalSettlementDirection = 'i_owe' | 'owes_me';
export type PersonalSettlementStatus = 'open' | 'partial' | 'settled';

export interface PersonalSettlement {
  id: string;
  tenantId: string;
  companyId: string;
  personName: string;
  direction: PersonalSettlementDirection;
  originalAmount: number;
  startedOn: string;
  description: string | null;
  notes: string | null;
  status: PersonalSettlementStatus;
}

export interface PersonalSettlementItem {
  costCenterId?: string | null;
  id: string;
  settlementId: string;
  itemDate: string;
  description: string;
  amount: number;
  notes: string | null;
  financialAccountId: string | null;
  cardId?: string | null;
  cardInstallments?: number;
}

export interface PersonalSettlementMovement {
  costCenterId?: string | null;
  id: string;
  settlementId: string;
  movementDate: string;
  amount: number;
  note: string | null;
  financialAccountId: string | null;
}

export interface PersonalSettlementAccount {
  id: string;
  name: string;
  bankInstitution: string | null;
  currentBalance: number;
}

export interface PersonalSettlementCard { id: string; name: string; }

export interface PersonalSettlementsSnapshot {
  settlements: readonly PersonalSettlement[];
  items: readonly PersonalSettlementItem[];
  movements: readonly PersonalSettlementMovement[];
  accounts: readonly PersonalSettlementAccount[];
  cards?: readonly PersonalSettlementCard[];
  responsibles?: readonly {id:string;name:string;status:string}[];
}

export interface PersonalSettlementScope { tenantId: string; companyId: string; }

export interface NewPersonalSettlement {
  costCenterId?: string | null;
  scope: PersonalSettlementScope;
  personName: string;
  direction: PersonalSettlementDirection;
  startedOn: string;
  description: string;
  amount: number;
  notes: string;
  accountId: string | null;
  cardId?: string | null;
  cardInstallments?: number;
  requestId?: string;
}

export interface PersonalSettlementItemInput {
  costCenterId?: string | null;
  settlementId: string;
  itemDate: string;
  description: string;
  amount: number;
  notes: string;
  accountId: string | null;
  cardId?: string | null;
  cardInstallments?: number;
  requestId?: string;
  cardScope?: PersonalSettlementScope;
}

export interface PersonalSettlementMovementInput {
  costCenterId?: string | null;
  settlementId: string;
  movementDate: string;
  amount: number;
  note: string;
  accountId: string | null;
}

// Monetary arithmetic must use integer cents: decimal subtraction in JS can
// otherwise produce e.g. 75.00000000000003, rejected by the exact SQL guard.
export const settlementCents=(amount:number)=>Math.round(amount*100);
export function summarizeSettlementAmounts(items:readonly {amount:number}[],movements:readonly {amount:number}[]){
 const totalCents=items.reduce((sum,item)=>sum+settlementCents(item.amount),0);
 const paidCents=movements.reduce((sum,move)=>sum+settlementCents(move.amount),0);
 const balanceCents=Math.max(0,totalCents-paidCents);
 const status:PersonalSettlementStatus=balanceCents===0&&totalCents>0?'settled':paidCents>0?'partial':'open';
 return {total:totalCents/100,paid:paidCents/100,balance:balanceCents/100,status};
}
