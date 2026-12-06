import {useState} from 'react';
import {CalendarDays,CalendarCheck,Sun,Layers,LockKeyhole,UserRound} from 'lucide-react';
import {Input} from '../../../shared/ui/Input';
import {Feedback} from '../../../shared/ui/Feedback';
import {daysBetween,shiftDay,vacationStatusLabels,type VacationCycle,type VacationEmployee} from './hrVacationCycles';

export type VacationEntryDraft={start:string;end:string;duration:string;notes:string;confirmed:boolean;past:boolean;alreadyCounted:boolean;replace?:{id:string;start:string;end:string}};
const date=(v:string)=>v?v.split('-').reverse().join('/'):'—';
import {vacationEnd} from './hrVacationEntryDates';
export function VacationEntryForm({entry,cycle,employee,today,undocumented,busy,feedback,onChange}:{entry:VacationEntryDraft;cycle:VacationCycle;employee:VacationEmployee;today:string;undocumented:number;busy:boolean;feedback:{tone:'success'|'danger';message:string}|null;onChange:(draft:VacationEntryDraft)=>void}){
 const balance=cycle.available??0;
 const max=Math.min(30,Math.max(0,entry.alreadyCounted?undocumented:balance));
 const min=entry.past?1:5;
 const duration=Number(entry.duration);
 const valid=Number.isInteger(duration)&&duration>=min&&duration<=max;
 const end=entry.end;
 const remaining=balance-(entry.alreadyCounted?0:(valid?duration:0));
 const options=[30,24];
 const [custom,setCustom]=useState(()=>!options.includes(Number(entry.duration)));
 function patch(next:Partial<VacationEntryDraft>){
  const value={...entry,...next,confirmed:false};
  value.end=vacationEnd(value.start,value.duration);
  onChange(value);
 }
 return <fieldset className="hr-vacation-entry" disabled={busy}>
 <header className="hr-vacation-entry-heading"><span className="hr-vacation-brand" aria-hidden="true"><CalendarCheck size={32}/><Sun size={19}/></span><div><h3>{entry.past?'Registrar férias já gozadas':entry.replace?'Editar programação de férias':'Programar período de gozo'}</h3><p>{entry.past?'Histórico de férias sem novo pagamento ou alteração de ponto.':'Planejamento de férias futuras, sem baixa antecipada de gozo.'}</p></div></header>
 <div className="hr-vacation-entry-person"><UserRound size={22}/><div><small>Colaborador</small><strong>{employee.fullName} · {employee.companyName}</strong></div><div><small>Período aquisitivo</small><strong>{date(cycle.acquisitionStart)} a {date(cycle.acquisitionEnd)}</strong></div></div>
 <div className="hr-vacation-entry-kpis"><div><small>Saldo conferido</small><strong>{balance} dias</strong></div><div><small>Limite concessivo</small><strong>{date(cycle.concessionEnd)}</strong></div><div><small>{entry.alreadyCounted?'Dias sem datas':'Dias disponíveis'}</small><strong>{max} dias</strong></div><div className={'hr-vacation-tone--'+cycle.status}><small>Situação</small><strong>{vacationStatusLabels[cycle.status]}</strong></div></div>
 <div className="hr-vacation-entry-panel">
 <h4><CalendarDays size={19}/> Período de gozo</h4>
 {entry.replace&&<p className="hr-vacation-warning">Programação anterior: <strong>{date(entry.replace.start)} a {date(entry.replace.end)}</strong>. Ao confirmar, ela será substituída {entry.past?'pelo gozo histórico':'pela nova programação'}, sem duplicar dias. Os dias reservados foram liberados apenas para este cálculo.</p>}
 {entry.past&&!entry.replace&&undocumented>0&&<label className="hr-vacation-check"><input type="checkbox" checked={entry.alreadyCounted} onChange={e=>{const alreadyCounted=e.target.checked;const nextDuration=Math.min(30,Math.max(0,alreadyCounted?undocumented:balance));setCustom(!options.includes(nextDuration));patch({alreadyCounted,duration:String(nextDuration)});}}/>Dias já abatidos do saldo — somente registrar datas ({undocumented} dias sem datas).</label>}
 <div className="hr-vacation-entry-dates">
 <Input label="Início do gozo" type="date" min={entry.past?shiftDay(cycle.acquisitionEnd,1):today} max={entry.past?shiftDay(today,-1):cycle.concessionEnd} value={entry.start} onChange={e=>patch({start:e.target.value})}/>
 <div className="hr-vacation-duration"><span className="hr-vacation-duration-label">Duração / fracionamento</span><div className="hr-vacation-duration-options" role="group" aria-label="Quantidade de dias de gozo">{options.map(n=><button type="button" key={n} disabled={n>max||n<min} aria-pressed={!custom&&duration===n} onClick={()=>{setCustom(false);patch({duration:String(n)});}}>{n} dias</button>)}<button type="button" aria-pressed={custom} onClick={()=>{setCustom(true);onChange({...entry,confirmed:false});}}>Personalizado</button>{custom&&<input id="vacation-duration" aria-label="Quantidade de dias corridos" className="ui-input hr-vacation-custom-days" type="number" min={min} max={max} step="1" value={entry.duration} onChange={e=>patch({duration:e.target.value})}/>}</div></div>
 <Input label="Final do gozo (automático)" type="date" value={end} readOnly icon={<LockKeyhole/>}/>
 </div>
 <div className="hr-vacation-entry-total"><CalendarCheck size={19}/><span>Final calculado automaticamente</span><span>Total: <strong>{end?daysBetween(entry.start,end):valid?duration:0} dias</strong></span><span><Layers size={17}/> Saldo restante: <strong>{remaining} dias</strong></span></div>
 {!valid&&<p className="hr-vacation-warning">Selecione uma quantidade inteira entre {min} e {max} dias.</p>}
 {!entry.past&&end&&end>cycle.concessionEnd&&<p className="hr-vacation-warning">O término ultrapassa o limite concessivo. Ajuste as datas ou a duração.</p>}
 {entry.past&&end&&end>cycle.concessionEnd&&<p className="hr-vacation-warning">Gozo após o limite concessivo. Confira o recibo e a regularização com a contabilidade.</p>}
 {entry.past&&end&&end>=today&&<p className="hr-vacation-warning">O gozo histórico precisa estar encerrado.</p>}
 <Input label={entry.past?'Referência do recibo / observações':'Observações'} value={entry.notes} onChange={e=>patch({notes:e.target.value})}/>
 <label className="hr-vacation-check"><input type="checkbox" checked={entry.confirmed} onChange={e=>onChange({...entry,confirmed:e.target.checked})}/>{entry.past?'Conferi as datas e o recibo de férias já gozadas.':'Conferi o aviso de férias, o fracionamento, a concordância do empregado e o início em relação a feriados e repouso semanal.'}</label>
 {feedback&&<Feedback title={entry.past?'Baixa de férias':'Programação'} tone={feedback.tone} message={feedback.message}/>}
 </div>
 </fieldset>;
}
