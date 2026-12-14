/** Budget-only policy. Card statements and cash planning keep all financial categories. */
const PAULO_PERSONAL_COMPANY='a01d9c46-fc5b-46ef-b742-5e54dca94d01';
const normalize=(name:string|null|undefined)=>(name??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toUpperCase();
const approvedExpenseCategories=new Set(['EMPRESTIMO','EMPRESTIMOS','BENS E AQUISICOES','MORADIA','OUTROS','SAUDE','VEICULOS','MERCADO','ALIMENTACAO','LAZER','PRESENTE','VESTUARIO','TELEFONIA','PURA','CUIDADOS PESSOAIS','ASSINATURAS','TAXAS','JUROS','ACERTOS PESSOAIS','MATERIAIS']);
export function isStatementRefinancingCategory(name:string|null|undefined):boolean{
 return normalize(name)==='PARCELAMENTO DE FATURA';
}
export function isExcludedPersonalBudgetCategory(flow:string,name:string|null|undefined,companyId?:string):boolean{
 if(flow!=='expense')return false;
 return isStatementRefinancingCategory(name)||(companyId===PAULO_PERSONAL_COMPANY&&!approvedExpenseCategories.has(normalize(name)));
}
