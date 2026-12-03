export type ExpenseFilter = 'all' | 'paid' | 'pending';
export interface MonthlyExpense { id:string; category:string; categoryId?:string|null; parentId?:string; installmentNumber?:number; installmentCount?:number; description:string; dueDate:string; source:'Conta'|'Cartão'|'Recorrência prevista'|'Cartão · compra realizada'; plannedCents:number; paidCents:number; }
export interface CategoryTotal { name:string; cents:number; rows:readonly {expense:MonthlyExpense;cents:number}[]; }
export const cents=(value:number|string|null|undefined)=>Math.max(0,Math.round(Number(value??0)*100)||0);
export function nextMonth(month:string):string { const [year,m]=month.split('-').map(Number);const d=new Date(Date.UTC(year??0,m??1,1));return d.toISOString().slice(0,10); }
export function localMonth():string {const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');}
export function plannedPaid(planned:number,status:string,settled:number):number {return status==='paid'?planned:Math.min(planned,Math.max(0,settled));}
export function proportionalPaid(planned:number,statementTotal:number,statementPaid:number):number {return statementTotal>0?Math.min(planned,Math.round(planned*Math.min(statementTotal,Math.max(0,statementPaid))/statementTotal)):0;}
export function groupExpenses(expenses:readonly MonthlyExpense[],filter:ExpenseFilter):CategoryTotal[]{
 const map=new Map<string,{cents:number;rows:{expense:MonthlyExpense;cents:number}[]}>();
 for(const expense of expenses){const paid=Math.min(expense.plannedCents,Math.max(0,expense.paidCents));const value=filter==='paid'?paid:filter==='pending'?expense.plannedCents-paid:expense.plannedCents;if(value<=0)continue;const group=map.get(expense.category)??{cents:0,rows:[]};group.cents+=value;group.rows.push({expense,cents:value});map.set(expense.category,group);}
 return [...map].map(([name,group])=>({name,...group})).sort((a,b)=>b.cents-a.cents||a.name.localeCompare(b.name,'pt-BR'));
}
