export type RecurringReceiptMode=''|'planned'|'received';

// A future income can only be scheduled, never credited in advance.
export function effectiveRecurringReceiptMode(date:string,today:string,selected:RecurringReceiptMode):RecurringReceiptMode {
 return date>today?'planned':selected;
}
