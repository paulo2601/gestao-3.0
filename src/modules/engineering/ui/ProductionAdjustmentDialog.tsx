import { useScreenRefreshRevision } from '../../../shared/ui/screenRefresh';
import { useEffect, useState, type ReactNode } from 'react';
import { Layers, SlidersHorizontal, Tag, Wallet, Calculator, CircleDollarSign } from 'lucide-react';
import { Dialog } from '../../../shared/ui/Dialog';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { Feedback } from '../../../shared/ui/Feedback';
import { addProductionAdjustment } from '../infrastructure/EngineeringProductionAdjustmentRepository';
import { loadProductionAttendanceDiscounts } from '../infrastructure/EngineeringProductionReportRepository';
import type { EngineeringProductionAdjustment } from '../infrastructure/EngineeringProductionReadRepository';
import './production-adjustment.css';
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const round=(n:number)=>Math.round(n*100)/100;
function Metric({label,value,icon,tone=''}:{label:string;value:string;icon:ReactNode;tone?:string}){
 return <article className={`production-adjustment__card ${tone?'production-adjustment__card--'+tone:''}`}><span className="production-adjustment__card-icon" aria-hidden="true">{icon}</span><div><span>{label}</span><strong>{value}</strong></div></article>;
}
export function ProductionAdjustmentDialog({scope,competence,periodId,employeeId,name,base,adjustments,onClose,onSaved}:{scope:{tenantId:string;companyId:string};competence:string;periodId:string;employeeId:string;name:string;base:number;adjustments:EngineeringProductionAdjustment[];onClose:()=>void;onSaved:()=>void}){
  const screenRevision=useScreenRefreshRevision();
 const accumulated=round(adjustments.reduce((s,a)=>s+a.amount,0)),current=round(base+accumulated);
 const [target,setTarget]=useState(String(current)),[busy,setBusy]=useState(false),[error,setError]=useState(''),[rh,setRh]=useState<number|null>(null),[rhError,setRhError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{let active=true;setRh(null);setRhError('');const month=competence.slice(0,7),start=month+'-01';const [year,m]=month.split('-').map(Number);if(!year||!m){setRhError('Competência não identificada.');return;}const end=new Date(Date.UTC(year,m,0)).toISOString().slice(0,10);void loadProductionAttendanceDiscounts({tenantId:scope.tenantId,companyId:scope.companyId},start,end).then(rows=>{if(active)setRh(round(rows.filter(a=>a.employmentContractId===employeeId).reduce((s,a)=>s+a.amount,0)));}).catch(()=>{if(active)setRhError('Não foi possível consultar os descontos do RH.');});return()=>{active=false;};},[scope.tenantId,scope.companyId,competence,employeeId,retry,screenRevision]);
 const value=Number(target),valid=target!==''&&Number.isFinite(value)&&value>=0&&value<=99999999999.99&&Math.abs(value*100-Math.round(value*100))<0.0001;
 const delta=valid?round(value-current):0,final=valid?currency.format(value):'—';
 async function save(){if(!valid||delta===0||rh===null)return;setBusy(true);setError('');try{await addProductionAdjustment({periodId,employeeId,target:value,expected:current,reason:'Ajuste manual de produção'});onSaved();onClose();}catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível salvar o ajuste.');}finally{setBusy(false);}}
 return <Dialog open title={name} onClose={onClose} onBack={onClose} loading={busy} footer={<Button loading={busy} disabled={!valid||delta===0||rh===null} onClick={()=>void save()}>Salvar ajuste</Button>}><section className="production-adjustment">
 {error&&<Feedback tone="danger" title="Ajuste não salvo" message={error}/>}
 {rhError&&<><Feedback tone="danger" title="Descontos do RH indisponíveis" message={rhError}/><Button variant="secondary" onClick={()=>setRetry(n=>n+1)}>Consultar RH novamente</Button></>}
 <div className="production-adjustment__metrics"><Metric label="Produção original" value={currency.format(base)} icon={<Layers/>}/><Metric label="Descontos do RH" value={rh===null?'—':currency.format(rh)} icon={<Tag/>} tone={rh?'negative':''}/><Metric label="Ajustes anteriores" value={currency.format(accumulated)} icon={<SlidersHorizontal/>}/><Metric label="Saldo atual de produção" value={rh===null?'—':currency.format(round(current-rh))} icon={<Wallet/>} tone="blue"/></div>
 <div className="production-adjustment__target"><Input label="Novo valor final (R$)" type="number" value={target} onChange={e=>setTarget(e.target.value)} /></div>
 <div className="production-adjustment__result"><Metric label={delta<0?'Desconto manual':delta>0?'Acréscimo manual':'Ajuste manual'} value={valid?currency.format(delta):'—'} icon={<SlidersHorizontal/>} tone={delta<0?'negative':delta>0?'positive':''}/><Metric label="Valor final da produção" value={final} icon={<Calculator/>} tone="blue"/><Metric label="Valor a pagar" value={valid&&rh!==null?currency.format(round(value-rh)):'—'} icon={<CircleDollarSign/>} tone="positive"/></div>
 {adjustments.length>0&&<details className="production-adjustment__history"><summary>Histórico de ajustes</summary>{adjustments.map(a=><p key={a.id}><strong>{currency.format(a.amount)}</strong> · {new Date(a.createdAt).toLocaleDateString('pt-BR')}</p>)}</details>}
 </section></Dialog>;
}
