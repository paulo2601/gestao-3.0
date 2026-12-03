export type SavedBudgetPlan={flow_type:'income'|'expense';planned_amount:number|string;category_id:string|null;cost_center_id:string|null};
export function sumSavedPersonalBudget(plans:readonly SavedBudgetPlan[]){
 // Category-specific plans replace a legacy aggregate of the same flow,
 // avoiding counting the old general forecast and its breakdown twice.
 const categoryFlows=new Set(plans.filter(p=>p.category_id!==null).map(p=>p.flow_type));
 const rows=plans.filter(p=>p.category_id!==null||!categoryFlows.has(p.flow_type));
 let income=0,expense=0;for(const row of rows){const cents=Math.round(Number(row.planned_amount)*100);if(!Number.isFinite(cents))continue;if(row.flow_type==='income')income+=cents;else expense+=cents;}
 return {count:rows.length,income:income/100,expense:expense/100};
}
