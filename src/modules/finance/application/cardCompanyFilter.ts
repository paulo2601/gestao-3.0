import type { CardStatementActivity } from '../domain/cards';
/** Payments belong to the entire statement, not to the expense company of a purchase. */
export function filterCardActivitiesByCompany(rows:readonly CardStatementActivity[],companyId:string,knownCompanyIds:ReadonlySet<string>):CardStatementActivity[]{
 return rows.filter(row=>companyId==='all'||(row.activityType==='purchase'&&(companyId==='unclassified'?(!row.expenseCompanyId||!knownCompanyIds.has(row.expenseCompanyId)):row.expenseCompanyId===companyId)));
}
