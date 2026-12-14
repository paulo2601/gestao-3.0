export type RecurringReceiptMode=''|'planned'|'received';

// A future income can only be scheduled, never credited in advance.
export function effectiveRecurringReceiptMode(date:string,today:string,selected:RecurringReceiptMode):RecurringReceiptMode {
 return date>today?'planned':selected;
}

// Planned recurring income does not move money and need not have a bank yet.
export function requiresImmediatePaymentAccount(method:string,personalRecurringIncome:boolean,mode:RecurringReceiptMode):boolean {
 return ['pix','debit','cash'].includes(method)&&!(personalRecurringIncome&&mode==='planned');
}
