import type { CompanyScope, CostCenter } from '../domain/registries';

// Personal responsibilities are user-defined and belong to one environment.
export function personalResponsibleOptions(rows:readonly CostCenter[],scope:CompanyScope){
 return rows.filter(item=>item.status==='active'&&item.tenantId===scope.tenantId&&item.companyId===scope.companyId)
 .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')).map(item=>({item,label:item.name}));
}
