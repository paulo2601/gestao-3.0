import { useState } from 'react';
import { Dialog } from '../../../shared/ui/Dialog';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { Feedback } from '../../../shared/ui/Feedback';
import { addProductionAdjustment } from '../infrastructure/EngineeringProductionAdjustmentRepository';
import type { EngineeringProductionAdjustment } from '../infrastructure/EngineeringProductionReadRepository';
const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
export function ProductionAdjustmentDialog({periodId,employeeId,name,base,adjustments,onClose,onSaved}:{periodId:string;employeeId:string;name:string;base:number;adjustments:EngineeringProductionAdjustment[];onClose:()=>void;onSaved:()=>void}){
 const accumulated=adjustments.reduce((s,a)=>s+a.amount,0),current=Math.round((base+accumulated)*100)/100;
 const [target,setTarget]=useState(current.toFixed(2).replace('.',',')),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const normalized=target.trim().replace(/\s/g,'');const value=Number(normalized.includes(',')?normalized.replace(/\./g,'').replace(',','.'):normalized);
 const valid=normalized!==''&&Number.isFinite(value)&&value>=0&&Math.abs(value*100-Math.round(value*100))<0.000001;
 const delta=valid?Math.round((value-current)*100)/100:0;
 async function save(){if(!valid||!reason.trim()||delta===0)return;setBusy(true);setError('');try{await addProductionAdjustment({periodId,employeeId,target:value,expected:current,reason:reason.trim()});onSaved();onClose();}catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível salvar o ajuste.');}finally{setBusy(false);}}
 return <Dialog open title="Ajustar valor da produção" description={name} onClose={onClose} onBack={onClose} footer={<Button loading={busy} disabled={!valid||!reason.trim()||delta===0} onClick={()=>void save()}>Salvar ajuste</Button>}><section className="engineering-production-closing__review">{error&&<Feedback tone="danger" title="Ajuste não salvo" message={error}/>}<p>Produção original: <strong>{currency.format(base)}</strong></p><p>Ajustes anteriores: <strong>{currency.format(accumulated)}</strong></p><p>Valor atual: <strong>{currency.format(current)}</strong></p><Input label="Novo valor final (R$)" value={target} onChange={e=>setTarget(e.target.value)}/><Input label="Motivo do ajuste" value={reason} onChange={e=>setReason(e.target.value)} required/><p>{delta<0?'Desconto':delta>0?'Acréscimo':'Ajuste'}: <strong>{currency.format(delta)}</strong></p><p>Valor final: <strong>{valid?currency.format(value):'—'}</strong></p><p className="ui-muted">Não altera os serviços, quantidades ou produção dos demais colaboradores. O ajuste será considerado no fechamento financeiro.</p>{adjustments.length>0&&<><h4>Histórico de ajustes</h4>{adjustments.map(a=><div key={a.id}><strong>{currency.format(a.amount)}</strong> · {a.reason} · {new Date(a.createdAt).toLocaleDateString('pt-BR')}</div>)}</>}</section></Dialog>;
}
