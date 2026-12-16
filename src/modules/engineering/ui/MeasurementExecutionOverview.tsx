import {useScreenRefreshRevision} from '../../../shared/ui/screenRefresh';
import { Dialog } from '../../../shared/ui/Dialog';
import { Button } from '../../../shared/ui/Button';
import {physicalProgress,type ExternalServiceExecution} from '../domain/externalServiceExecution';
import { loadExternalServiceExecution, loadMeasurementGoalPhysicalQuantities } from '../infrastructure/MeasurementGoalPhysicalRepository';
import { useEffect, useMemo, useState } from 'react';
import type { MeasurementParityModel } from '../infrastructure/LegacyMeasurementParityRepository';
import { chooseActiveExecutionMeasurement, deriveExecutionProjection } from '../domain/measurementExecutionProjection';
import { loadLineExecutions, loadMeasurementExecutionHistory, saveLineExecution, updateLineExecution, deleteLineExecution, type LineExecution } from '../infrastructure/MeasurementLineExecutionRepository';
const money = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
interface Props {model:MeasurementParityModel;measurementId?:string;scope:{tenantId:string;companyId:string}}
const formatMoneyInput=(raw:string)=>{const digits=raw.replace(/\D/g,'');return digits?money.format(Number(digits)/100):''};
const parseMoneyInput=(raw:string)=>Number(raw.replace(/[^\d]/g,''))/100;
const today=()=>{const date=new Date();return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')};
export function MeasurementExecutionOverview({model,measurementId,scope}:Props){
 const activeId=measurementId||chooseActiveExecutionMeasurement(model);
 const measurement=model.measurements.find(item=>item.id===activeId);
 const items=useMemo(()=>activeId?deriveExecutionProjection(model,activeId):[],[model,activeId]);
 const [entries,setEntries]=useState<LineExecution[]>([]);
 const [historicalEntries,setHistoricalEntries]=useState<LineExecution[]>([]);
 const [historyReady,setHistoryReady]=useState(false);
 const [historyRevision,setHistoryRevision]=useState(0);const screenRevision=useScreenRefreshRevision();
 const [physical,setPhysical]=useState<Map<string,{quantity:number;unit:string}>>(new Map());
 const [external,setExternal]=useState<Map<string,ExternalServiceExecution>>(new Map());
 const [externalReady,setExternalReady]=useState(false);
 const [selected,setSelected]=useState<string|null>(null);
 const [selectedReferences,setSelectedReferences]=useState<string[]>([]);
 const [editing,setEditing]=useState<string|null>(null);
 const [pendingDelete,setPendingDelete]=useState<string|null>(null);
 const [quantity,setQuantity]=useState('1');
 const [entryMode,setEntryMode]=useState<'quantity'|'value'|'percent'>('quantity');
 const [date,setDate]=useState(today);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [notice,setNotice]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);
 const [search,setSearch]=useState('');
 const [statusFilter,setStatusFilter]=useState<'all'|'pending'|'done'>('all');
 const ids=useMemo(()=>items.map(item=>item.measurementLineId),[items]);
 const measurementIds=useMemo(()=>model.measurements.map(item=>item.id),[model.measurements]);
 const activeLineIds=useMemo(()=>new Set(ids),[ids]);
 const {tenantId,companyId}=scope;
 useEffect(()=>{
  const controller=new AbortController();
  let live=true;
  setLoading(true);setHistoryReady(false);setError(null);
  void loadMeasurementExecutionHistory({tenantId,companyId},measurementIds,controller.signal)
   .then(rows=>{if(live){setHistoricalEntries(rows);setEntries(rows.filter(row=>activeLineIds.has(row.measurementLineId)));setHistoryReady(true);}})
   .catch((cause:unknown)=>{if(live&&!controller.signal.aborted)setError(cause instanceof Error?cause.message:typeof cause==='object'&&cause!==null&&'message' in cause?String(cause.message):'Falha ao carregar execução.');})
   .finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;controller.abort();};
 },[tenantId,companyId,measurementIds,activeLineIds,historyRevision,screenRevision]);
 useEffect(()=>{let live=true;setExternalReady(false);const addendumIds=[...new Set(model.origins.flatMap(origin=>origin.services.filter(item=>item.targetKind==='addendum').map(item=>item.targetId)))];void loadExternalServiceExecution(model,addendumIds,measurement?.competence,measurement?.measurementNumber).then(next=>{if(live){setExternal(next);setExternalReady(true);}}).catch(cause=>{if(live)setError(cause instanceof Error?cause.message:'Falha ao sincronizar infraestrutura externa')});return()=>{live=false}},[model,measurement?.competence,measurement?.measurementNumber,screenRevision]);
 useEffect(()=>{let live=true;void loadMeasurementGoalPhysicalQuantities(model).then(next=>{if(live)setPhysical(next)}).catch(cause=>{if(live)setError(cause instanceof Error?cause.message:'Falha ao consultar metragens físicas')});return()=>{live=false}},[model,screenRevision]);
 const accumulatedByTarget=useMemo(()=>{const sums=new Map<string,number>();const lineById=new Map(model.lines.map(line=>[line.id,line] as const));for(const entry of historicalEntries){const line=lineById.get(entry.measurementLineId);if(!line||!['draft','closed','approved'].includes(line.measurementStatus))continue;const key=line.targetKind+':'+line.targetId;sums.set(key,(sums.get(key)??0)+entry.executedQuantity);}return sums;},[model.lines,historicalEntries]);
 const doneByLine=useMemo(()=>{const sums=new Map<string,number>();for(const entry of entries)sums.set(entry.measurementLineId,(sums.get(entry.measurementLineId)??0)+entry.executedQuantity);return sums},[entries]);
 // O Controle de Serviços é filtrado pela competência da medição aberta.
 const effectiveDone=(item:typeof items[number])=>external.has(item.targetId)?external.get(item.targetId)!.ratio:(doneByLine.get(item.measurementLineId)??0);
 const contractStages=useMemo(()=>new Map(model.origins.flatMap(origin=>origin.services.map(service=>[service.targetKind+':'+service.targetId,service] as const))),[model]);
 const contractUnitPrice=(item:typeof items[number])=>contractStages.get(item.targetKind+':'+item.targetId)?.unitPrice??item.unitPrice;
 const contractValue=(item:typeof items[number])=>{const stage=contractStages.get(item.targetKind+':'+item.targetId);return stage?stage.contractedQuantity*stage.unitPrice:item.plannedValue;};
 const groupContractValue=(lines:typeof items)=>[...new Map(lines.map(line=>[line.targetKind+':'+line.targetId,contractValue(line)])).values()].reduce((sum,value)=>sum+value,0);
 const financialExecuted=(item:typeof items[number])=>external.has(item.targetId)?external.get(item.targetId)!.value:Math.max(0,doneByLine.get(item.measurementLineId)??0)*(item.targetKind==='addendum'?contractUnitPrice(item):(item.plannedQuantity>0?item.plannedValue/item.plannedQuantity:0));
 // Conciliação histórica por serviço: execução física menos medição financeira.
 // Não transfere nem altera registros de medições anteriores.
 const signedByTarget=useMemo(()=>{
  const billed=new Map<string,number>();
  const executedPhysical=new Map<string,number>();
  const prices=new Map(model.origins.flatMap(origin=>origin.services.map(service=>[service.targetKind+':'+service.targetId,service.unitPrice] as const)));
  const lineById=new Map(model.lines.map(line=>[line.id,line] as const));
  for(const line of model.lines){
   if(!['closed','approved'].includes(line.measurementStatus))continue;
   const key=line.targetKind+':'+line.targetId;
   billed.set(key,(billed.get(key)??0)+(line.exactGrossValue??line.measuredQuantity*line.unitPriceSnapshot));
  }
  for(const entry of historicalEntries){
   const line=lineById.get(entry.measurementLineId);
   if(!line||!['draft','closed','approved'].includes(line.measurementStatus))continue;
   const key=line.targetKind+':'+line.targetId;
   // Serviços vinculados ao Controle de Serviços são apurados exclusivamente por ele.
   if(line.targetKind==='addendum'&&external.has(line.targetId))continue;
   executedPhysical.set(key,(executedPhysical.get(key)??0)+entry.executedQuantity*(line.unitPriceSnapshot||prices.get(key)||0));
  }
  for(const [targetId,physical] of external)executedPhysical.set('addendum:'+targetId,physical.accumulatedValue);
  const result=new Map<string,number>();
  for(const key of new Set([...billed.keys(),...executedPhysical.keys()]))
   result.set(key,Math.round(((executedPhysical.get(key)??0)-(billed.get(key)??0))*100)/100);
  return result;
 },[model,historicalEntries,external]);
 const signedTotal=[...signedByTarget.values()].reduce((sum,value)=>sum+value,0);
 const projected=items.reduce((sum,item)=>sum+item.plannedValue,0);
 const executed=items.reduce((sum,item)=>sum+financialExecuted(item),0);
 const filtered=items.filter(item=>{
  const linked=item.targetKind==='addendum'?external.get(item.targetId)?.physical:undefined;
  const stage=contractStages.get(item.targetKind+':'+item.targetId);
  const linkedValue=item.targetKind==='addendum'?external.get(item.targetId):undefined;
  const done=linked&&linkedValue?.unitRate!==undefined?effectiveDone(item):linked&&linked.quantity>0&&stage?linked.monthQuantity/linked.quantity*stage.contractedQuantity:effectiveDone(item);
  if(statusFilter==='pending'&&done>=item.plannedQuantity)return false;
  if(statusFilter==='done'&&done<item.plannedQuantity)return false;
  const query=search.trim().toLocaleLowerCase('pt-BR');
  return !query||[item.description,item.reference??'',item.unit].some(value=>value.toLocaleLowerCase('pt-BR').includes(query));
 });
 const groups=useMemo(()=>{
  const map=new Map<string,typeof items>();
  for(const item of items){const key=item.originName+':'+item.targetKind+':'+item.targetId;const lines=map.get(key);if(lines)lines.push(item);else map.set(key,[item]);}
  return [...map.entries()].map(([key,lines])=>({key,lines}));
 },[items]);
 const filteredIds=new Set(filtered.map(item=>item.measurementLineId));
 const filteredGroups=groups.filter(group=>group.lines.some(item=>filteredIds.has(item.measurementLineId)));
 const matchedGroup=groups.find(group=>group.key===selected);
 // A quantitative manual item is one aggregate line, not a list of named units.
 const activeGroup=matchedGroup?.lines.length===1&&matchedGroup.lines[0]?.targetKind==='manual'?undefined:matchedGroup;
 const current=items.find(item=>item.measurementLineId===selected)??matchedGroup?.lines[0];
 const groupCandidates=(activeGroup?.lines??[]).filter(item=>!external.has(item.targetId)&&Math.max(0,item.plannedQuantity-(doneByLine.get(item.measurementLineId)??0))>0.0000001);
 const floorOf=(reference:string|null)=>{const value=(reference??'').trim();const match=value.match(/^(\d+)$/);return match&&match[1]!.length>=3?Number(match[1]!.slice(0,-2))+'º pavimento':/^0?[1-8]$/.test(value)?'Térreo':'Outros'};
 const floorGroups=[...new Set(groupCandidates.map(item=>floorOf(item.reference)))].sort((a,b)=>{const n=(x:string)=>x==='Outros'?-1:parseInt(x,10);return n(a)-n(b)}).map(floor=>({floor,lines:groupCandidates.filter(item=>floorOf(item.reference)===floor).sort((a,b)=>(a.reference??'').localeCompare(b.reference??'','pt-BR',{numeric:true}))}));
 const showPercent=(group:typeof items)=>group.length>0&&group.every(item=>item.targetKind==='addendum'&&item.unitKind==='unidade'&&item.plannedQuantity<=1);
 const formatCardQuantity=(value:number,percent:boolean)=>percent?`${(value*100).toLocaleString('pt-BR',{maximumFractionDigits:2})}%`:value.toLocaleString('pt-BR',{maximumFractionDigits:3});
 const groupRemaining=groupCandidates.reduce((sum,line)=>sum+Math.max(0,line.plannedQuantity-(doneByLine.get(line.measurementLineId)??0)),0);
 const remaining=current?Math.max(0,(current.targetKind==='addendum'?(contractStages.get(current.targetKind+':'+current.targetId)?.contractedQuantity??current.plannedQuantity):current.plannedQuantity)-(doneByLine.get(current.measurementLineId)??0)+(editing?entries.find(entry=>entry.id===editing)?.executedQuantity??0:0)):0;
 async function submit(){
  if(!current)return;
  const entered=entryMode==='value'?parseMoneyInput(quantity):Number(quantity.trim().replace(/\s/g,'').includes(',')?quantity.trim().replace(/\s/g,'').replace(/\./g,'').replace(',','.'):quantity.trim().replace(/\s/g,''));
  const batch=activeGroup&&!editing?groupCandidates.filter(item=>selectedReferences.includes(item.measurementLineId)):[];
  const selectedLines=activeGroup&&!editing?batch:[current];
  const value=entered;
  const totalSelectedValue=selectedLines.reduce((sum,line)=>sum+line.plannedValue,0);
  const contractBase=groupContractValue(activeGroup?.lines??[current]);
  const financialAmount=entryMode==='percent'&&current.targetKind==='addendum'?contractBase*entered/100:entryMode==='percent'?totalSelectedValue*entered/100:entered;
  const quantities=selectedLines.map(line=>{
   if(entryMode==='quantity')return value;
   const unitPrice=line.targetKind==='addendum'?contractUnitPrice(line):line.plannedQuantity>0?line.plannedValue/line.plannedQuantity:0;
   if(entryMode==='percent'){
    // Percentual por linha: 100% representa a quantidade total contratada/projetada.
    const base=line.targetKind==='addendum'?(contractStages.get(line.targetKind+':'+line.targetId)?.contractedQuantity??line.plannedQuantity):line.plannedQuantity;
    return base*entered/100;
   }
   return totalSelectedValue>0&&unitPrice>0?financialAmount*(line.plannedValue/totalSelectedValue)/unitPrice:NaN;
  });
  if(activeGroup&&!editing&&batch.length===0){setError('Selecione ao menos uma unidade.');return}
  if(!Number.isFinite(entered)||entered<=0||quantities.some(q=>!Number.isFinite(q)||q<=0)){setError('Informe uma quantidade, valor ou percentual válido.');return}
  if(current.targetKind==='manual'&&quantities[0]!>remaining+0.0000001){setError('Quantidade maior que o saldo disponível deste serviço.');return}
  if(!date){setError('Informe a data da execução.');return}
  setSaving(true);setError(null);setNotice(null);
  try{
   if(editing){await updateLineExecution({id:editing,executionDate:date,quantity:quantities[0]!})}
   else if(activeGroup){for(let i=0;i<batch.length;i++)await saveLineExecution({measurementLineId:batch[i]!.measurementLineId,executionDate:date,quantity:quantities[i]!})}
   else{await saveLineExecution({measurementLineId:current.measurementLineId,executionDate:date,quantity:quantities[0]!})}
  }catch(cause){
   const failure=cause as {message?:string;details?:string;hint?:string;code?:string};
   setError([failure?.message||'Não foi possível salvar a execução.',failure?.details,failure?.hint].filter(Boolean).join(' — '));
   setSaving(false);
   return;
  }
  setHistoryRevision(revision=>revision+1);
  setSelectedReferences([]);setEditing(null);setQuantity('');
  setNotice('Execução gravada com sucesso. Atualizando os dados…');
  try{
   const refreshed=await loadLineExecutions(scope,ids);
   setEntries(refreshed);
   setNotice(current.targetKind==='manual'?'Execução salva com sucesso. O saldo foi atualizado.':'Execução salva com sucesso. Selecione as próximas unidades para continuar.');
  }catch{
   setNotice('Execução gravada com sucesso, mas não foi possível atualizar a lista. Reabra a medição para consultar. Não salve novamente.');
  }finally{setSaving(false)}
 }
 return <section className="measurement-execution-overview">
  <style>{` .ex-card-physical{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:10px;border:1px solid #dbe5ef;border-radius:10px;background:#f5f9ff;font-size:12px;min-width:0}.ex-physical-value{display:block}.ex-physical-value--done{color:#078653}.ex-physical-value--pending{color:#1464d9}.ex-physical-full{grid-column:1/-1} .measurement-execution-overview__error{color:#b91c1c;font-weight:600}.measurement-execution-overview__notice{color:#047857;font-weight:600} .measurement-execution-overview__cards{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:9px!important}.measurement-execution-overview__cards>div{min-width:0;border:1px solid #d8e5f1;border-radius:9px;padding:12px;background:#fff}.measurement-execution-overview__cards>div:nth-child(1) strong{color:#1464d9}.measurement-execution-overview__cards>div:nth-child(2) strong{color:#078653}.measurement-execution-overview__cards>div:nth-child(3) strong{color:#dc2646}.measurement-execution-overview__items{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:12px!important}.measurement-execution-overview__service{display:flex!important;flex-direction:column!important;text-align:left!important;align-items:stretch!important;min-width:0;gap:9px!important;border:1px solid #dce6f0;border-left:4px solid #3289d9;border-radius:10px;padding:13px;background:#fff}.measurement-execution-overview__service.is-done{border-left-color:#10a76a;background:#f5fdfa}.ex-card-metrics{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;border-top:1px solid #e4eaf2;padding-top:9px}.ex-card-metrics>span{display:flex;flex-direction:column;gap:4px;min-width:0;overflow-wrap:anywhere}.ex-card-metrics>span+span{border-left:1px solid #dce5ef;padding-left:6px}.ex-card-metrics strong{font-size:15px}.ex-card-metrics small{font-size:11px}.ex-card-done{color:#078653}.ex-card-pending{color:#dc2646}.ex-card-progress{display:block!important;width:100%;height:8px;appearance:none;border:0;background:#dce7f0;border-radius:10px;overflow:hidden}.ex-card-progress::-webkit-progress-bar{background:#dce7f0;border-radius:10px}.ex-card-progress::-webkit-progress-value{background:#10b981;border-radius:10px}.ex-card-progress::-moz-progress-bar{background:#10b981;border-radius:10px}@media(max-width:1100px){.measurement-execution-overview__items{grid-template-columns:repeat(2,minmax(0,1fr))!important}}@media(max-width:620px){.measurement-execution-overview__items{grid-template-columns:1fr!important}.measurement-execution-overview__cards{grid-template-columns:repeat(2,minmax(0,1fr))!important}} `}</style>
  <style>{` .measurement-execution-overview__mode{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important;width:100%!important;align-items:stretch!important}.measurement-execution-overview__mode>button{display:flex!important;justify-content:center!important;align-items:center!important;min-width:0!important;width:100%!important;min-height:42px!important;height:42px!important;padding:5px 4px!important;margin:0!important;border:1px solid #2563eb!important;border-radius:8px!important;background:#2563eb!important;color:#fff!important;font-size:clamp(10px,2.7vw,13px)!important;line-height:1.1!important;text-align:center!important;white-space:normal!important}.measurement-execution-overview__mode>button[aria-pressed="true"]{background:#fff!important;color:#2563eb!important;border-color:#2563eb!important}.measurement-execution-overview__mode>button:focus-visible{outline:2px solid #2563eb!important;outline-offset:2px!important} `}</style>
  <header><strong>Executado</strong><small>Medição {measurement?.measurementNumber??'—'} · {measurement?.competence?.slice(0,7)??'Sem competência'}</small></header>
  <div className="measurement-execution-overview__cards">
   <div><small>Projetado</small><strong>{money.format(projected)}</strong></div>
   <div><small>Executado</small><strong>{money.format(executed)}</strong></div>
   <div><small>Pendente</small><strong>{money.format(Math.max(0,projected-executed))}</strong></div>
   <div><small>Conclusão</small><strong>{projected>0?(executed/projected*100).toLocaleString('pt-BR',{maximumFractionDigits:1}):'0'}%</strong><progress className="ex-card-progress" max={100} value={projected>0?Math.min(100,executed/projected*100):0}/></div>
  </div>
  <p role="status"><strong>Execução acumulada menos medido fechado: {historyReady&&externalReady?money.format(signedTotal):error?'Consulta indisponível':'Carregando histórico…'}</strong><small>Compara execução real com medições fechadas ou aprovadas. Rascunhos são apenas projeção e não comprometem o saldo.</small></p>
  <div className="measurement-execution-overview__filters">
   <label>Buscar serviço ou apartamento<input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Ex.: 1102 ou esgoto"/></label>
   <label>Situação<select value={statusFilter} onChange={event=>setStatusFilter(event.target.value as 'all'|'pending'|'done')}><option value="all">Todos</option><option value="pending">Pendentes</option><option value="done">Concluídos</option></select></label>
  </div>
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {loading?<p role="status">Carregando execução…</p>:!historyReady?<div><p>Não foi possível carregar o histórico de execução.</p><Button variant="secondary" onClick={()=>setHistoryRevision(value=>value+1)}>Tentar novamente</Button></div>:items.length===0?<p>Nenhum serviço lançado nesta medição.</p>:filteredGroups.length===0?<p>Nenhum serviço corresponde aos filtros.</p>:<div className="measurement-execution-overview__items">{filteredGroups.map(group=>{
   const planned=group.lines.reduce((sum,item)=>sum+item.plannedQuantity,0);
   const done=group.lines.reduce((sum,item)=>sum+effectiveDone(item),0);
   const value=group.lines.reduce((sum,item)=>sum+item.plannedValue,0);
   const executedValue=group.lines.reduce((sum,item)=>sum+financialExecuted(item),0);
   const pendingValue=value-executedValue;
   const signedGroupBalance=[...new Set(group.lines.map(line=>line.targetKind+':'+line.targetId))].reduce((sum,key)=>sum+(signedByTarget.get(key)??0),0);
   const stage=group.lines[0] ? contractStages.get(group.lines[0].targetKind+':'+group.lines[0].targetId) : undefined;
   const linkedExecution=group.lines[0]?.targetKind==='addendum'?external.get(group.lines[0].targetId):undefined;
   const linkedPhysical=linkedExecution?.physical;
   const physicalStage=linkedPhysical??(!linkedExecution&&group.lines[0]?.targetKind==='addendum'?physical.get(group.lines[0].targetId):undefined);
   // No single physical total exists for a linked group with mixed units or only financial reserves.
   const physicalTotal=linkedExecution&&!linkedPhysical?0:physicalStage?.quantity&&physicalStage.quantity>0?physicalStage.quantity:(stage?.contractedQuantity??0);
   const unitRaw=(physicalStage?.unit || group.lines[0]?.unit || '').trim();
   const unitKind=group.lines[0]?.unitKind;
   const isPercentOnly=showPercent(group.lines) && !physicalStage;
   const physicalUnit=isPercentOnly?'%':unitKind==='apartamento'?'aptos':unitKind==='hall'?'halls':unitRaw||'un';
   const contractValueForPhysical=groupContractValue(group.lines);
   const quantityBase=stage?.contractedQuantity??0;
   const physicalPlanned=linkedExecution?.unitRate!==undefined&&linkedExecution.unitRate>0?value/linkedExecution.unitRate:quantityBase>0?physicalTotal*Math.max(0,planned/quantityBase):0;
   const targetKey=group.lines[0]!.targetKind+':'+group.lines[0]!.targetId;
   const directMonth=group.lines.reduce((sum,line)=>sum+(doneByLine.get(line.measurementLineId)??0),0);
   const directAccumulated=accumulatedByTarget.get(targetKey)??0;
   const physicalDone=linkedPhysical?linkedPhysical.monthQuantity:quantityBase>0?physicalTotal*Math.max(0,directMonth/quantityBase):0;
   const physicalAccumulated=linkedPhysical?linkedPhysical.accumulatedQuantity:quantityBase>0?physicalTotal*Math.max(0,directAccumulated/quantityBase):0;
   const {remainingGoal:physicalPending,remainingContract:physicalContractPending,goalPercent,contractPercent}=physicalProgress(physicalTotal,physicalPlanned,physicalDone,physicalAccumulated);
   const physicalReady=externalReady&&(Boolean(linkedPhysical)||historyReady);
   const groupComplete=linkedPhysical?physicalPending<=0.0000001:done>=planned;
   const indivisible=unitKind==='apartamento'||unitKind==='hall'||/^(un|unidade|unidades|peça|peças|ponto|pontos|apto|aptos)$/i.test(physicalUnit);
   const physicalFormat=(amount:number)=> (isPercentOnly&&physicalTotal>0?amount/physicalTotal*100:indivisible?Math.ceil(Math.max(0,amount)-0.0000001):amount).toLocaleString('pt-BR',{maximumFractionDigits:2})+(isPercentOnly?'%':' '+physicalUnit);
   const progress=physicalTotal>0?goalPercent:value>0?Math.max(0,executedValue/value*100):0;
   const contractProgress=physicalTotal>0?contractPercent:contractValueForPhysical>0?(linkedExecution?.accumulatedValue??executedValue)/contractValueForPhysical*100:0;
   return <button type="button" key={group.key} className={`measurement-execution-overview__service ${groupComplete?'is-done':'is-pending'}`} onClick={()=>{setSelected(group.key);setSelectedReferences([]);setEditing(null);setEntryMode('quantity');setQuantity('1');setError(null);setNotice(null)}} disabled={saving}>
    <small>{group.lines[0]?.originName} · {group.lines[0]?.unitKind==='hall'?'Halls / área comum':group.lines[0]?.unitKind==='apartamento'?'Apartamentos':'Unidades'}</small>
    <strong>{group.lines[0]?.description}</strong>
    <small>Execução acumulada menos medido fechado: {historyReady&&externalReady?money.format(signedGroupBalance):'Carregando…'}</small>
    <span className="ex-card-metrics">
     <span><small>{linkedPhysical?'Projeção editável':'Projetado'}</small><strong>{formatCardQuantity(planned,showPercent(group.lines))}</strong><small>{money.format(value)}</small></span>
     <span className="ex-card-done"><small>{linkedPhysical?'Executado real (R$)':'Executado'}</small><strong>{formatCardQuantity(done,showPercent(group.lines))}</strong><small>{money.format(executedValue)}</small></span>
     <span className="ex-card-pending"><small>{linkedPhysical?'Diferença da meta':'Pendente'}</small><strong>{formatCardQuantity(planned-done,showPercent(group.lines))}</strong><small>{money.format(pendingValue)}</small></span>
    </span>
    {linkedExecution?.unitRate!==undefined&&<small>Tarifa da competência: {linkedExecution.unitRate.toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:4})}/{physicalUnit} · saldo livre no início: {money.format(linkedExecution.freeBudget??0)} · reserva: {money.format(linkedExecution.protectedReserve??0)}</small>}
    {(linkedExecution?.reserveExecutionValue??0)>0&&<small>Reserva executada aguardando conferência/autorização: {money.format(linkedExecution?.reserveExecutionValue??0)}</small>}
    {linkedExecution?.freeBudget!==undefined&&value>linkedExecution.freeBudget+0.005&&<small className="ui-error">Projeção acima do saldo livre em {money.format(value-linkedExecution.freeBudget)}. Não é saldo consumido; revise antes de fechar.</small>}
    {linkedExecution&&!linkedPhysical&&<small>Sem uma unidade física única; valores financeiros apresentados separadamente.</small>}
    {physicalTotal>0&&<span className="ex-card-physical">
      <span><small>Contrato total</small><strong className="ex-physical-value">{physicalFormat(physicalTotal)}</strong></span>
      <span><small>Meta projetada</small><strong className="ex-physical-value">{physicalFormat(physicalPlanned)}</strong></span>
      <span><small>Executado no mês</small><strong className="ex-physical-value ex-physical-value--done">{externalReady?physicalFormat(physicalDone):'Carregando…'}</strong></span>
      <span><small>Faltam para a meta</small><strong className="ex-physical-value ex-physical-value--pending">{externalReady?physicalFormat(physicalPending):'—'}</strong></span>
      <span><small>Executado acumulado</small><strong className="ex-physical-value ex-physical-value--done">{physicalReady?physicalFormat(physicalAccumulated):'—'}</strong></span>
      <span><small>Saldo físico do contrato</small><strong className="ex-physical-value">{physicalReady?physicalFormat(physicalContractPending):'—'}</strong></span>
    </span>}
    <progress className="ex-card-progress" max={100} value={Math.min(100,progress)}/>
    <small>{externalReady?`${progress.toLocaleString('pt-BR',{maximumFractionDigits:1})}% do projetado`:'—'} · {physicalReady?`${contractProgress.toLocaleString('pt-BR',{maximumFractionDigits:1})}% do contrato${physicalTotal>0||linkedExecution?' (acumulado)':''}`:'—'}</small>
    <span>{groupComplete?'Concluído · Consultar':group.lines.length===1&&group.lines[0]?.targetKind==='manual'?'Registrar quantidade ›':'Selecionar unidades ›'}</span>
   </button>})}</div>}
  <Dialog open={Boolean(current)} title={editing?"Editar execução":"Registrar execução"} description={current?`${current.originName} · ${current.description} · Medição ${measurement?.measurementNumber??"—"}`:undefined} onClose={()=>{if(!saving){setSelected(null);setEditing(null)}}}>
  {current&&<div className="measurement-execution-overview__entry" role="group" aria-label="Registrar execução">
   {error&&<p role="alert" className="measurement-execution-overview__error">{error}</p>}
   {notice&&<p role="status" className="measurement-execution-overview__notice">{notice}</p>}
   {activeGroup&&!editing&&<div className="measurement-execution-overview__units"><strong>{current.originName} · Selecione {current.unitKind==='hall'?'os halls':current.unitKind==='apartamento'?'os apartamentos':'as unidades'} executados</strong>
    <button type="button" onClick={()=>setSelectedReferences(groupCandidates.map(item=>item.measurementLineId))}>Marcar todas as pendentes</button>
    <button type="button" onClick={()=>setSelectedReferences([])}>Limpar seleção</button>
    {floorGroups.map(group=><fieldset key={group.floor}><legend>{group.floor}</legend>
     <label><input type="checkbox" checked={group.lines.every(item=>selectedReferences.includes(item.measurementLineId))} onChange={event=>setSelectedReferences(old=>event.target.checked?[...new Set([...old,...group.lines.map(item=>item.measurementLineId)])]:old.filter(id=>!group.lines.some(item=>item.measurementLineId===id)))}/> Todo o pavimento</label>
     <div className="measurement-execution-overview__unit-grid">{group.lines.map(item=><label key={item.measurementLineId}><input type="checkbox" checked={selectedReferences.includes(item.measurementLineId)} onChange={event=>setSelectedReferences(old=>event.target.checked?[...old,item.measurementLineId]:old.filter(id=>id!==item.measurementLineId))}/>{item.reference??'Serviço geral'}</label>)}</div>
    </fieldset>)}
   </div>}
   <strong>{current.description}</strong>{current.targetKind==='manual'&&<div className="ex-card-metrics"><span><small>Previsto</small><strong>{current.plannedQuantity.toLocaleString('pt-BR')}</strong></span><span className="ex-card-done"><small>Executado</small><strong>{(doneByLine.get(current.measurementLineId)??0).toLocaleString('pt-BR')}</strong></span><span className="ex-card-pending"><small>Pendente</small><strong>{Math.max(0,current.plannedQuantity-(doneByLine.get(current.measurementLineId)??0)).toLocaleString('pt-BR')}</strong></span></div>}<small>Previsto ainda não executado: {(activeGroup&&!editing?groupRemaining:remaining).toLocaleString('pt-BR')} {current.unit}</small>{activeGroup&&!editing&&<small>Selecionadas: {selectedReferences.length} · {entryMode==='percent'?'Percentual informado':entryMode==='value'?'Valor informado':'Quantidade solicitada'}: {entryMode==='quantity'?(selectedReferences.length*Number(quantity.replace(',','.'))||0).toLocaleString('pt-BR') :(entryMode==='value'?(quantity||money.format(0)):(quantity||'0'))}{entryMode==='percent'?'%':''}</small>}
   <label>Data<input type="date" value={date} onChange={event=>setDate(event.target.value)}/></label>
   <div role="group" aria-label="Forma de lançamento" className="measurement-execution-overview__mode">{(['quantity','value','percent'] as const).map(mode=><button key={mode} type="button" aria-pressed={entryMode===mode} onClick={()=>{setEntryMode(mode);setQuantity('');setError(null);setNotice(null)}}>{mode==='quantity'?'Quantidade':mode==='value'?'Valor (R$)':'Porcentagem (%)'}</button>)}</div>
   {entryMode==='percent'&&current.targetKind==='addendum'&&<small>Base: {money.format(groupContractValue(activeGroup?.lines??[current]))} do contrato do serviço. O avanço exibido compara o valor executado com o projetado.</small>}
   {entryMode==='percent'&&current.targetKind==='addendum'&&<small>O percentual é aplicado ao contrato completo deste serviço; selecione as unidades que receberão o valor. Não é percentual do projetado.</small>}
   <label>{entryMode==='quantity'?(current.targetKind==='manual'?'Quantidade executada neste lançamento':'Quantidade por unidade'):entryMode==='value'?'Valor total executado (R$)' :current.targetKind==='addendum'?'Percentual do contratado (%)':'Percentual do projetado (%)'}<input inputMode="decimal" value={quantity} onChange={event=>setQuantity(entryMode==='value'?formatMoneyInput(event.target.value):event.target.value)}/></label>
   <div><button type="button" onClick={()=>{setSelected(null);setEditing(null)}} disabled={saving}>Cancelar</button><button type="button" onClick={()=>void submit()} disabled={saving||(activeGroup&&!editing?selectedReferences.length===0:remaining<=0)}>{saving?'Salvando…':editing?'Salvar alteração':'Salvar execução'}</button></div>
  </div>}
  </Dialog>
  <details><summary>Histórico diário ({entries.length})</summary>{[...entries].sort((a,b)=>b.executionDate.localeCompare(a.executionDate)).map(entry=><div className="measurement-execution-overview__history-row" key={entry.id}><span>{entry.executionDate.split('-').reverse().join('/')} · {items.find(item=>item.measurementLineId===entry.measurementLineId)?.description??'Serviço'} · {items.find(item=>item.measurementLineId===entry.measurementLineId)?.originName??'Origem não identificada'} · {items.find(item=>item.measurementLineId===entry.measurementLineId)?.reference??'Geral'} · {entry.executedQuantity.toLocaleString('pt-BR')}</span><button type="button" disabled={saving} onClick={()=>{setSelected(entry.measurementLineId);setEditing(entry.id);setEntryMode('quantity');setQuantity(String(entry.executedQuantity));setDate(entry.executionDate);setError(null)}}>Editar</button><button type="button" disabled={saving} onClick={()=>setPendingDelete(entry.id)}>Excluir</button></div>)}</details>
  <Dialog open={Boolean(pendingDelete)} title="Excluir execução" description="Esta ação excluirá apenas o registro físico de execução, sem alterar a medição financeira." onClose={()=>{if(!saving)setPendingDelete(null)}}>
   <div className="measurement-execution-overview__entry">
    <p>Deseja realmente excluir este lançamento do histórico?</p>
    <div>
     <button type="button" disabled={saving} onClick={()=>setPendingDelete(null)}>Cancelar</button>
     <button type="button" disabled={saving} onClick={()=>{if(!pendingDelete)return;setSaving(true);setError(null);void deleteLineExecution(pendingDelete).then(()=>loadLineExecutions(scope,ids)).then(rows=>{setEntries(rows);setHistoryRevision(revision=>revision+1);setPendingDelete(null)}).catch(cause=>setError(cause instanceof Error?cause.message:'Falha ao excluir')).finally(()=>setSaving(false))}}>{saving?'Excluindo…':'Confirmar exclusão'}</button>
    </div>
   </div>
  </Dialog>
 </section>;
}
