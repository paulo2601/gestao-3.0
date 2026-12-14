import type {MonthlyExpense} from './personalMonthlyCategory';
export type SavedBudgetPlan={flow_type:'income'|'expense';planned_amount:number|string;category_id:string|null;cost_center_id:string|null};
export function sumSavedPersonalBudget(plans:readonly SavedBudgetPlan[]){
 // Category-specific plans replace a legacy aggregate of the same flow,
 // avoiding counting the old general forecast and its breakdown twice.
 const categoryFlows=new Set(plans.filter(p=>p.category_id!==null).map(p=>p.flow_type));
 const rows=plans.filter(p=>p.category_id!==null||!categoryFlows.has(p.flow_type));
 let income=0,expense=0;for(const row of rows){const cents=Math.round(Number(row.planned_amount)*100);if(!Number.isFinite(cents))continue;if(row.flow_type==='income')income+=cents;else expense+=cents;}
 return {count:rows.length,income:income/100,expense:expense/100};
}

export function groupSavedExpenseBudget(plans:readonly SavedBudgetPlan[],names:ReadonlyMap<string,string>,expenses:readonly MonthlyExpense[],activeExpenseIds:readonly string[]=[]){
 const saved=plans.filter(p=>p.flow_type==='expense');
 const detailed=saved.some(p=>p.category_id!==null);
 const groups=new Map<string,{id:string;name:string;budgetCents:number|null;rows:MonthlyExpense[]}>();
 const ensure=(id:string)=>{const existing=groups.get(id);if(existing)return existing;const group={id,name:id==='general'?'Orçamento geral':names.get(id)??(id==='uncategorized'?'Sem categoria':'Categoria não encontrada'),budgetCents:null as number|null,rows:[] as MonthlyExpense[]};groups.set(id,group);return group;};
 for(const id of activeExpenseIds)ensure(id);
 for(const plan of saved){if(detailed&&plan.category_id===null)continue;const group=ensure(plan.category_id??'general');group.budgetCents=(group.budgetCents??0)+Math.round(Number(plan.planned_amount)*100);}
 for(const row of expenses){const group=ensure(detailed?(row.categoryId??'uncategorized'):saved.length?'general':(row.categoryId??'uncategorized'));group.rows.push(row);}
 return [...groups.values()].map(g=>({...g,paidCents:g.rows.reduce((n,r)=>n+r.paidCents,0),plannedCents:g.rows.reduce((n,r)=>n+r.plannedCents,0),rows:[...g.rows].sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.description.localeCompare(b.description,'pt-BR'))})).sort((a,b)=>(b.budgetCents??b.plannedCents)-(a.budgetCents??a.plannedCents)||a.name.localeCompare(b.name,'pt-BR'));
}
