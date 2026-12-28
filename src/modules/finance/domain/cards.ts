import type { CompanyScope, FinancialBankInstitution, RegistryStatus } from './registries';

export interface CreditCard extends CompanyScope {
  id: string;
  name: string;
  bankInstitution: FinancialBankInstitution | null;
  lastFour: string | null;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  defaultPaymentAccountId: string | null;
  status: RegistryStatus;
  sortOrder: number;
}

export interface CreateCreditCard extends CompanyScope {
  name: string;
  bankInstitution?: FinancialBankInstitution | null;
  lastFour?: string | null;
  creditLimit: number;
  closingDay: number;
  dueDay: number;
  defaultPaymentAccountId?: string | null;
}

export interface UpdateCreditCard extends CreateCreditCard {
  id: string;
  sourceCompanyId?: string;
  status: RegistryStatus;
}

export interface CreditCardLimit extends CompanyScope {
  cardId: string;
  name: string;
  creditLimit: number;
  committedAmount: number;
  availableLimit: number;
  sortOrder: number;
}

export interface CreateCardPurchase extends CompanyScope {
  expenseCompanyId?: string;
  cardId: string;
  purchaseDate: string;
  description: string;
  counterpartyName?: string | null;
  categoryId: string;
  costCenterId?: string | null;
  totalAmount: number;
  installmentCount: number;
  idempotencyKey: string;
  notes?: string | null;
}

export interface CardPurchaseDetails extends CompanyScope {
  transactionId: string;
  expenseCompanyId: string;
  cardId: string;
  purchaseDate: string;
  description: string;
  counterpartyName: string | null;
  categoryId: string;
  costCenterId: string | null;
  totalAmount: number;
  installmentCount: number;
  notes: string | null;
}

export interface UpdateCardPurchase extends CompanyScope {
  transactionId: string;
  expenseCompanyId: string;
  cardId: string;
  purchaseDate: string;
  description: string;
  counterpartyName?: string | null;
  categoryId: string;
  costCenterId?: string | null;
  totalAmount: number;
  installmentCount: number;
  notes?: string | null;
}

export interface CreatedCardPurchase {
  transactionId: string;
  firstStatementMonth: string;
  committedAmount: number;
  availableLimit: number;
}

export interface CardInstallment extends CompanyScope {
  id: string;
  cardId: string;
  transactionId: string;
  installmentNumber: number;
  installmentCount: number;
  statementMonth: string;
  amount: number;
}

export interface CardStatementItem extends CompanyScope {
  cardId: string;
  transactionId: string;
  purchaseDate: string;
  description: string;
  counterpartyName: string | null;
  installmentNumber: number;
  installmentCount: number;
  installmentLabel: string;
  statementMonth: string;
  amount: number;
  statementId: string | null;
  dueDate: string | null;
  statementStatus: 'open_statement' | 'pending' | 'partial' | 'paid';
}

export interface CardStatementActivity extends CompanyScope {
  cardId: string;
  statementMonth: string;
  activityKey: string;
  activityType: 'purchase' | 'payment';
  sourceId: string;
  categoryId?: string | null;
  costCenterId?: string | null;
  expenseCompanyId: string | null;
  activityDate: string;
  description: string;
  counterpartyName: string | null;
  installmentNumber: number | null;
  installmentCount: number | null;
  amount: number;
  sourceTotalAmount: number;
}

export interface CardStatementBalance extends CompanyScope {
  statementId: string;
  cardId: string;
  statementMonth: string;
  dueDate: string;
  statementAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: 'pending' | 'partial' | 'paid';
}

export interface CloseCardStatement extends CompanyScope {
  cardId: string;
  statementMonth: string;
}

export interface ClosedCardStatement {
  statementId: string;
  statementAmount: number;
  dueDate: string;
  paymentStatus: 'pending' | 'partial' | 'paid';
}

export interface RecordCardStatementPayment extends CompanyScope {
  statementId: string;
  accountId: string;
  paidOn: string;
  amount: number;
  idempotencyKey: string;
  notes?: string | null;
}

export interface RecordedCardStatementPayment {
  paymentId: string;
  paidTotal: number;
  remainingAmount: number;
  paymentStatus: 'partial' | 'paid';
  availableLimit: number;
}
