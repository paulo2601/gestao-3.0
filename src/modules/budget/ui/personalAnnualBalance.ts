import type {PlanRow,CategoryRow} from './budgetWorkspaceModel';
import {isExcludedPersonalBudgetCategory} from '../domain/personalBudgetExclusions';

export function personalAnnualBalance(plans:readonly PlanRow[],categories:readonly CategoryRow[],year:number,companyId:string){
 const names=new Map(categories.map(c=>[c.id,c.name]));
 let incomeCents=0,expenseCents=0,incomeCount=0,expenseCount=0;
 const seen=new Set<string>();
 for(const row of plans){
  if(!row.competence_month?.startsWith(String(year)+'-')||!row.category_id||seen.has(row.id))continue;
  if(isExcludedPersonalBudgetCategory(row.flow_type,names.get(row.category_id),companyId))continue;
  const cents=Math.round(Number(row.planned_amount)*100);
  if(!Number.isSafeInteger(cents)||cents<0)throw new Error('Valor orçado inválido.');
  seen.add(row.id);
  if(row.flow_type==='income'){incomeCents+=cents;incomeCount++;}
  else if(row.flow_type==='expense'){expenseCents+=cents;expenseCount++;}
 }
 const balanceCents=incomeCents-expenseCents;
 return {income:incomeCents/100,expense:expenseCents/100,balance:balanceCents/100,monthlyIncome:incomeCents/1200,monthlyExpense:expenseCents/1200,monthlyBalance:balanceCents/1200,incomeCount,expenseCount};
}
