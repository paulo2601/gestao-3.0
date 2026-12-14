import { useMemo, type ReactNode } from 'react';
import { CalendarDays, ChevronDown, ChevronUp, Pencil, Trash2, UserRound, UsersRound } from 'lucide-react';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { EmptyState } from '../../../shared/ui/Feedback';
import type { EngineeringProductionEntryView, EngineeringProductionPeriodView } from '../infrastructure/EngineeringProductionReadRepository';
import { useState } from 'react';

const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const quantity=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
const dateLabel=(value:string)=>value.slice(0,10).split('-').reverse().join('/');
export function productionParticipants(entry:EngineeringProductionEntryView){
 return entry.participants.length?entry.participants:[{employmentContractId:entry.employmentContractId,employeeName:entry.employeeName,percentage:100,value:entry.productionValue??0}];
}
export function groupProductionEntries(entries:readonly EngineeringProductionEntryView[]){
 const groups=new Map<string,EngineeringProductionEntryView[]>();
 for(const entry of entries){const date=entry.productionDate.slice(0,10);const list=groups.get(date)??[];list.push(entry);groups.set(date,list);}
 return Array.from(groups).sort(([a],[b])=>b.localeCompare(a));
}
export function ProductionMetric({label,value,icon,note,tone='neutral'}:{label:string;value:string;icon:ReactNode;note?:string;tone?:'neutral'|'blue'|'green'|'purple'|'red'}){
 return <div className={'production-modern__metric production-modern__metric--'+tone}><span className="production-modern__metric-icon">{icon}</span><div><small>{label}</small><strong>{value}</strong>{note&&<small>{note}</small>}</div></div>;
}
export function ProductionEntryCards({entries,periods,employeeId,onEdit,onDelete}:{entries:EngineeringProductionEntryView[];periods:EngineeringProductionPeriodView[];employeeId:string;onEdit:(entry:EngineeringProductionEntryView)=>void;onDelete:(entry:EngineeringProductionEntryView)=>void}){
 const [expanded,setExpanded]=useState<Record<string,boolean>>({});
 const groups=useMemo(()=>groupProductionEntries(entries),[entries]);
 if(!entries.length)return <EmptyState title="Nenhum lançamento encontrado" message="Confira os filtros selecionados."/>;
 return <section className="production-modern__entry-list" aria-label="Lançamentos por data">
  {groups.map(([date,items])=><section key={date} className="production-modern__day"><header><span><CalendarDays size={19}/> {dateLabel(date)}</span><small>{items.length} lançamento(s)</small></header>
   {items.map(item=>{const participants=productionParticipants(item);const open=expanded[item.id]??true;const editable=periods.find(p=>p.id===item.periodId)?.status==='open';const share=employeeId?participants.find(p=>p.employmentContractId===employeeId):undefined;
    return <Card key={item.id} className="production-modern__entry">
     <Button className="production-modern__entry-toggle" variant="tertiary" aria-expanded={open} onClick={()=>setExpanded(old=>({...old,[item.id]:!open}))}><div className="production-modern__entry-name"><strong>{item.serviceName}</strong><small>{item.structureName} · {dateLabel(item.productionDate)}</small></div><span className="production-modern__entry-amount">{item.productionValue===null?'—':currency.format(item.productionValue)}</span>{open?<ChevronUp size={18}/>:<ChevronDown size={18}/>}</Button>
     {open&&<><div className="production-modern__entry-meta"><span><UsersRound size={15}/> {participants.length} colaborador(es)</span><span>Qtd. {quantity.format(item.executedQuantity)}</span><span>Unitário: {item.unitValue===null?'—':currency.format(item.unitValue)}</span></div>
     {item.selectedUnits.length>0&&<p className="production-modern__entry-note">Unidades: {item.selectedUnits.join(', ')}</p>}{item.notes&&<p className="production-modern__entry-note">{item.notes}</p>}
     <div className="production-modern__allocation"><div className="production-modern__allocation-head"><span>Colaborador</span><span>%</span><span>Valor</span></div>{participants.map(p=><div key={p.employmentContractId} className={'production-modern__allocation-row '+(p.employmentContractId===employeeId?'is-selected':'')}><span><UserRound size={14}/>{p.employeeName}</span><span>{quantity.format(p.percentage)}%</span><strong>{currency.format(p.value)}</strong></div>)}</div>
     {share&&<div className="production-modern__share"><span>Parcela do colaborador</span><strong>{currency.format(share.value)}</strong></div>}
     <div className="production-modern__entry-total"><strong>Total do lançamento</strong><strong>{item.productionValue===null?'—':currency.format(item.productionValue)}</strong></div>
     {editable?<div className="production-modern__person-actions"><Button variant="secondary" size="sm" onClick={()=>onEdit(item)}><Pencil size={15}/> Editar</Button><Button variant="danger" size="sm" onClick={()=>onDelete(item)}><Trash2 size={15}/> Excluir</Button></div>:<p className="production-modern__entry-note">Competência fechada · somente consulta</p>}</>}
    </Card>;
   })}
  </section>)}
 </section>;
}
