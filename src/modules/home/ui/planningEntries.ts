import type { HomeEntry } from './useHomeOverview';
export type PlanningFilter='all'|'income'|'expense';
export function filterPlanningEntries(entries:readonly HomeEntry[],filter:PlanningFilter,from:string,to:string):HomeEntry[]{
 return entries.filter(item=>(filter==='all'||item.entryType===filter)&&(!from||item.dueDate>=from)&&(!to||item.dueDate<=to)).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.description.localeCompare(b.description));
}
export function planningTotals(entries:readonly HomeEntry[]){
 const totals=entries.reduce((sum,item)=>{sum[item.entryType]+=Math.round(item.amount*100);return sum;},{income:0,expense:0});
 return {income:totals.income/100,expense:totals.expense/100,net:(totals.income-totals.expense)/100};
}

/** Overdue receivables and payables must remain visible after the due date. */
export function overduePlanningEntries(entries:readonly HomeEntry[],today:string):HomeEntry[]{
 return entries.filter(item=>item.dueDate<today&&item.amount>0&&item.paymentStatus!=='paid');
}
