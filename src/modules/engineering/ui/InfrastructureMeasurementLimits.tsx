import { compareServiceCodes } from '../domain/serviceOrdering';
import './contract-balance-completed.css';
import { Card } from '../../../shared/ui/Card';
import { measurementAvailability } from '../domain/measurementLimit';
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
  const available=Math.max(0,Math.round((group.balance-reserve)*100)/100);
  const physicalAvailability=openingQuantity!==undefined&&rate!==undefined&&executed!==undefined?measurementAvailability({balance:group.balance,reserve,openingQuantity,executedQuantity:executed,rate}):null;
  const reserveExecuted=multiple?null:control.items.filter(i=>group.itemIds.includes(i.id)&&i.category==='Reserva').reduce((sum,i)=>sum+control.entries.filter(e=>e.itemId===i.id&&e.executionDate.slice(0,7)===period).reduce((q,e)=>q+e.executedQuantity,0)*i.unitPrice,0);
  return {group,item,rate,executed,reserve,available,physicalAvailability,reserveExecuted};
 });
 if(!rows.length)return null;
 const total=rows.reduce((sum,r)=>sum+r.available,0);
 return <Card title="Disponível para medição · reservas separadas">
  <p className="ui-muted service-control__explanation">{numbers.length?`Medição ${numbers.join(', ')} · `:'Próxima medição · '}{multiple?'múltiplas competências':formatMonth(period)}. A projeção é editável e não abate o saldo. Somente medições fechadas ou aprovadas comprometem o saldo contratual.</p>
  {multiple&&<p className="ui-muted">Há rascunhos em competências diferentes. As quantidades por competência só são exibidas quando há uma competência única.</p>}
  <div className="service-control__table service-control__limits"><table><thead><tr><th>Serviço</th><th>R$ / un.</th><th>Reserva protegida</th><th>Saldo livre oficial</th><th>Executado no mês</th><th>Falta executar</th><th>Projeção (editável)</th></tr></thead><tbody>{[...rows].sort((a,b)=>Number(a.group.balance<0.005)-Number(b.group.balance<0.005)||compareServiceCodes(a.group.code||a.group.description,b.group.code||b.group.description)).map(({group,item,rate,executed,reserve,available,physicalAvailability,reserveExecuted})=><tr key={group.id} className={group.balance<0.005?'contract-balance-zero':undefined}><td>{group.description}</td><td>{rate!==undefined?unitMoney.format(rate):'—'}</td><td>{money.format(reserve)}{reserveExecuted!==null&&reserveExecuted>0&&<small>Reserva executada: {money.format(reserveExecuted)}</small>}</td><td className="service-control__limit-positive"><strong>{money.format(available)}</strong>{item&&physicalAvailability&&<small>{qty.format(physicalAvailability.maximumQuantity)} {item.unit} no início da competência</small>}</td><td>{item&&physicalAvailability&&executed!==undefined?<><strong>{money.format(physicalAvailability.executedValue)}</strong><small>{qty.format(executed)} {item.unit}</small></>:'—'}</td><td>{item&&physicalAvailability?<><strong>{money.format(physicalAvailability.remainingValue)}</strong><small>{qty.format(physicalAvailability.remainingQuantity)} {item.unit}</small>{physicalAvailability.remainingQuantity>0&&physicalAvailability.remainingValue<=0&&<small className="service-control__limit-excess">Metragem sem saldo livre. Revisar antes de executar.</small>}</>:'—'}</td><td>{money.format(group.draft)}{group.draft>available+(reserveExecuted??0)+0.005&&<small className="service-control__limit-excess">Acima do saldo livre; revisar antes de fechar</small>}</td></tr>)}
  <tr><td><strong>Total vinculado</strong></td><td>—</td><td>{money.format(rows.reduce((sum,r)=>sum+r.reserve,0))}</td><td><strong>{money.format(total)}</strong></td><td>—</td><td>—</td><td>{money.format(groups.reduce((sum,g)=>sum+g.draft,0))}</td></tr></tbody></table></div>
  <p className="ui-muted service-control__explanation">O executado é calculado pelos lançamentos reais e pela tarifa da competência; o saldo livre oficial permanece até o fechamento. Valores de reserva só são executados pelos lançamentos próprios da reserva. Itens sem vínculo físico único exibem apenas valores financeiros.</p>
 </Card>;
}
