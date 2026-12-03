import type { MonthlyExpense } from '../../home/ui/personalMonthlyCategory';

export function summarizePersonalBudget(income:readonly MonthlyExpense[],expense:readonly MonthlyExpense[]){
 const plannedByCategory:Record<string,number>={},byCategory:Record<string,number>={};
 let paidIncome=0,paidExpense=0,pendingIncome=0,pendingExpense=0;
 for(const [flow,rows] of [['income',income],['expense',expense]] as const){
  for(const item of rows){const key=flow+':'+(item.categoryId??'');const planned=item.plannedCents;const paid=Math.max(0,Math.min(planned,item.paidCents));
   plannedByCategory[key]=(plannedByCategory[key]??0)+planned;byCategory[key]=(byCategory[key]??0)+paid;
   if(flow==='income'){paidIncome+=paid;pendingIncome+=planned-paid;}else{paidExpense+=paid;pendingExpense+=planned-paid;}
  }
 }
 for(const key of Object.keys(plannedByCategory)){plannedByCategory[key]=(plannedByCategory[key]??0)/100;byCategory[key]=(byCategory[key]??0)/100;}
 return {income:paidIncome/100,expense:paidExpense/100,pendingIncome:pendingIncome/100,pendingExpense:pendingExpense/100,byCategory,plannedByCategory};
}
