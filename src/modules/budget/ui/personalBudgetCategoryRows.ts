import type {CategoryRow,FlowType,PlanRow} from './budgetWorkspaceModel';
type Actual={byCategory:Record<string,number>;plannedByCategory?:Record<string,number>};
export function buildPersonalBudgetRows(categories:readonly CategoryRow[],plans:readonly PlanRow[],actual:Actual|null,flow:FlowType,annual=false){
 const grouped=new Map<string,PlanRow[]>();const ids=new Set<string>();
 for(const plan of plans){if(plan.flow_type!==flow||!plan.category_id)continue;const group=grouped.get(plan.category_id)??[];group.push(plan);grouped.set(plan.category_id,group);ids.add(plan.category_id);}
 for(const key of Object.keys(actual?.plannedByCategory??actual?.byCategory??{})){if(key.startsWith(flow+':'))ids.add(key.slice(flow.length+1));}
 if(annual)for(const category of categories)if(category.status==='active'&&(category.kind===flow||category.kind==='both'))ids.add(category.id);
 const names=new Map(categories.map(c=>[c.id,c.name]));
 return [...ids].map(id=>{const key=flow+':'+id;const entries=grouped.get(id)??[];const paid=actual?.byCategory[key]??0;const committed=actual?.plannedByCategory?.[key]??paid;const budget=entries.reduce((n,p)=>n+Number(p.planned_amount),0);return{id,name:names.get(id)??(id?'Categoria não localizada':'Sem categoria'),plans:entries,budget,committed,paid,pending:Math.max(0,committed-paid)};}).sort((a,b)=>Math.max(b.budget,b.committed)-Math.max(a.budget,a.committed)||a.name.localeCompare(b.name,'pt-BR'));
}
