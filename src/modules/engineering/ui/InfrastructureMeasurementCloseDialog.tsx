import { useEffect,useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog } from '../../../shared/ui/Dialog';
import { Button } from '../../../shared/ui/Button';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import './measurement-removal.css';
import './infrastructure-close-review.css';
type ReviewRow={target_id:string;description:string;planned:number|string;free_balance:number|string;protected_reserve:number|string;physical_value:number|string;reserve_executed:number|string;reserve_needed:number|string;blocked_reason:string|null};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const format=(value:number|string)=>money.format(Number(value));
function message(error:unknown){return error instanceof Error?error.message:typeof error==='object'&&error!==null&&'message' in error?String(error.message):'Não foi possível conferir o fechamento.';}
interface Props {open:boolean;measurementId:string;onCancel:()=>void;onClosed:()=>void}
export function InfrastructureMeasurementCloseDialog({open,measurementId,onCancel,onClosed}:Props){
 const [rows,setRows]=useState<ReviewRow[]|null>(null),[error,setError]=useState(''),[saving,setSaving]=useState(false),[revision,setRevision]=useState(0);
 useEffect(()=>{
  if(!open||!measurementId)return;
  let active=true;setRows(null);setError('');
  void getSupabaseClient().rpc('infrastructure_measurement_close_review',{p_measurement_id:measurementId}).returns<ReviewRow[]>().then(result=>{
   if(!active)return;
   if(result.error)setError(message(result.error));else setRows(result.data??[]);
  },(cause:unknown)=>{if(active)setError(message(cause));});
  return()=>{active=false;};
 },[open,measurementId,revision]);
 if(!open)return null;
 const blocked=rows?.some(row=>Boolean(row.blocked_reason))??true;
 const authorization=(rows??[]).reduce((sum,row)=>sum+Math.round(Number(row.reserve_needed)*100),0)/100;
 async function close(){
  if(!rows||blocked||saving)return;
  setSaving(true);setError('');
  try{
   const result=await getSupabaseClient().rpc('set_measurement_status',{p_measurement_id:measurementId,p_action:'close',p_reason:authorization>0?'AUTORIZAR_RESERVA:'+authorization.toFixed(2):null});
   if(result.error)throw result.error;
   onClosed();
  }catch(cause){setError(message(cause));}finally{setSaving(false);}
 }
 const cancel=()=>{if(!saving)onCancel();};
 return createPortal(<div className="measurement-removal-layer" onKeyDown={event=>event.stopPropagation()}><Dialog open variant="measurement-removal" title="Conferir fechamento" loading={saving} onClose={cancel} onBack={cancel} footer={<><Button variant="secondary" onClick={cancel} disabled={saving}>Voltar</Button>{error&&<Button variant="secondary" onClick={()=>setRevision(r=>r+1)} disabled={saving}>Reconsultar</Button>}{rows&&!blocked&&<Button onClick={()=>void close()} loading={saving}>{authorization>0?'Autorizar '+format(authorization)+' de reserva e fechar':'Confirmar fechamento'}</Button>}</>}>
 <p>A projeção não consome o saldo. Somente o executado registrado pode ser confirmado. O uso de reserva executada exige autorização do proprietário.</p>
 {error&&<p role="alert">{error}</p>}
 {!rows&&!error&&<p role="status">Conferindo execução e reservas…</p>}
 {rows?.length===0&&<p>Nenhum serviço de infraestrutura vinculado nesta medição. Confira os demais itens antes de fechar.</p>}
 {rows?.map(row=><section key={row.target_id} className="infrastructure-close-review__row"><strong>{row.description}</strong><div><span>Projeção <b>{format(row.planned)}</b></span><span>Execução física <b>{format(row.physical_value)}</b></span><span>Saldo livre <b>{format(row.free_balance)}</b></span><span>Reserva protegida <b>{format(row.protected_reserve)}</b></span><span>Reserva executada disponível <b>{format(row.reserve_executed)}</b></span></div>{row.blocked_reason?<p role="alert" className="infrastructure-close-review__blocked">{row.blocked_reason}</p>:Number(row.reserve_needed)>0?<p>Uso de reserva solicitado: <b>{format(row.reserve_needed)}</b></p>:<p>Sem uso de reserva.</p>}</section>)}
 {rows&&blocked&&<p className="infrastructure-close-review__blocked">Revise os valores ou registre a execução antes de finalizar. Nenhuma reserva será consumida.</p>}
 </Dialog></div>,document.body);
}
