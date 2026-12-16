import { Card } from '../../../shared/ui/Card';
import { measurementLimit } from '../domain/measurementLimit';
import type { PricingBudget } from '../domain/infrastructurePricing';
import type { ServiceControl,ServiceControlContractBalance } from '../infrastructure/EngineeringServiceControlRepository';

const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const qty=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const unitMoney=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:4});
interface Props {
 control:ServiceControl; groups:readonly ServiceControlContractBalance[]; currentMonth:string;
 budget:(group:ServiceControlContractBalance,date:string)=>PricingBudget;
 reservePending:(group:ServiceControlContractBalance)=>number;
}
function nextMonth(month:string){
 const year=Number(month.slice(0,4)),m=Number(month.slice(5,7));
 return m===12?`${year+1}-01`:`${year}-${String(m+1).padStart(2,'0')}`;
}
function formatMonth(month:string){return month.slice(5,7)+'/'+month.slice(0,4)}
export function InfrastructureMeasurementLimits({control,groups,currentMonth,budget,reservePending}:Props){
 const draftMonths=[...new Set(groups.flatMap(group=>group.draftCompetences))].sort();
 const numbers=[...new Set(groups.flatMap(group=>group.draftNumbers))];
 const lastClosed=groups.flatMap(group=>group.closures.map(c=>c.month)).sort().pop();
 const next=lastClosed?nextMonth(lastClosed):currentMonth;
 const period=draftMonths[0]??(next>currentMonth?next:currentMonth);
 const multiple=draftMonths.length>1;
 const rows=groups.map(group=>{
  const physical=control.items.filter(item=>group.itemIds.includes(item.id)&&item.category!=='Reserva'&&item.unit.trim().toLowerCase()!=='vb');
  const item=physical.length===1&&!multiple?physical[0]:undefined;
  const b=budget(group,period);
  const rate=item?b.rates.get(item.id):undefined;
  const openingQuantity=item?b.remaining.get(item.id):undefined;
  const executed=item?control.entries.filter(e=>e.itemId===item.id&&e.executionDate.slice(0,7)===period).reduce((sum,e)=>sum+e.executedQuantity,0):undefined;
  const reserve=reservePending(group);
  const limit=measurementLimit({balance:group.balance,reserve,draft:group.draft,...(openingQuantity!==undefined?{periodQuantity:openingQuantity}:{}),...(rate!==undefined?{rate}:{})});
  return {group,item,rate,executed,reserve,limit};
 });
 if(!rows.length)return null;
 const total=rows.reduce((sum,r)=>({maximum:sum.maximum+r.limit.maximum,additional:sum.additional+r.limit.additional,excess:sum.excess+r.limit.excess}),{maximum:0,additional:0,excess:0});
 return <Card title="Limite para medição · sem comprometer reservas">
  <p className="ui-muted service-control__explanation">{numbers.length?`Medição ${numbers.join(', ')} · `:'Próxima medição · '}{multiple?'múltiplas competências':formatMonth(period)}. Máximo = saldo livre após o fechamento anterior. Adicional = quanto ainda cabe no rascunho. Planejamento não substitui execução registrada.</p>
  {multiple&&<p className="ui-muted">Há rascunhos em competências diferentes. Os limites em quantidade só são exibidos quando há uma competência única.</p>}
  <div className="service-control__table service-control__limits"><table><thead><tr><th>Serviço</th><th>R$ / un.</th><th>Executado no mês</th><th>Reserva protegida</th><th>Máximo na medição</th><th>Já previsto</th><th>Pode acrescentar</th><th>Ajuste necessário</th></tr></thead><tbody>{rows.map(({group,item,rate,executed,reserve,limit})=><tr key={group.id}><td>{group.description}</td><td>{rate!==undefined?unitMoney.format(rate):'—'}</td><td>{item&&executed!==undefined?qty.format(executed)+' '+item.unit:'—'}</td><td>{money.format(reserve)}</td><td><strong>{money.format(limit.maximum)}</strong>{item&&limit.maximumQuantity!==null&&<small>{qty.format(limit.maximumQuantity)} {item.unit}</small>}</td><td>{money.format(group.draft)}</td><td className="service-control__limit-positive"><strong>{money.format(limit.additional)}</strong>{item&&limit.additionalQuantity!==null&&<small>{qty.format(limit.additionalQuantity)} {item.unit}</small>}</td><td className={limit.excess>0?'service-control__limit-excess':undefined}>{limit.excess>0?'Reduzir '+money.format(limit.excess):'—'}</td></tr>)}
  <tr><td><strong>Total vinculado</strong></td><td>—</td><td>—</td><td>{money.format(rows.reduce((sum,r)=>sum+r.reserve,0))}</td><td><strong>{money.format(total.maximum)}</strong></td><td>{money.format(groups.reduce((sum,g)=>sum+g.draft,0))}</td><td><strong>{money.format(total.additional)}</strong></td><td className={total.excess>0?'service-control__limit-excess':undefined}>{total.excess>0?money.format(total.excess):'—'}</td></tr></tbody></table></div>
  <p className="ui-muted service-control__explanation">Limites de quantidade arredondados para baixo em duas casas decimais. Itens sem vínculo físico único apresentam somente o limite financeiro. Valores excedentes devem ser reduzidos no rascunho; nenhum valor é alterado automaticamente.</p>
 </Card>;
}
