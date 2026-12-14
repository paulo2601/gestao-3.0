/** Refinancing an existing card statement is a cash obligation, not a new budget expense. */
export function isStatementRefinancingCategory(name:string|null|undefined):boolean{
 return (name??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toUpperCase()==='PARCELAMENTO DE FATURA';
}
export function isExcludedPersonalBudgetCategory(flow:string,name:string|null|undefined):boolean{
 return flow==='expense'&&isStatementRefinancingCategory(name);
}
