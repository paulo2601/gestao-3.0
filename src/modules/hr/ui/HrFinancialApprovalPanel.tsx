import {useEffect,useState} from 'react';
import {Button} from '../../../shared/ui/Button';
import {Card} from '../../../shared/ui/Card';
import {Feedback} from '../../../shared/ui/Feedback';
import {Input} from '../../../shared/ui/Input';
import {Select} from '../../../shared/ui/Select';
import {MoneyInput} from '../../../shared/ui/MoneyInput';
import {getSupabaseClient} from '../../../shared/infrastructure/supabase/client';
import {approveHrPayment,type HrPaymentKind} from '../infrastructure/HrFinanceApprovalRepository';
import {calculateInss,calculateIrrf} from './hrCompensation';
import type {FortnightEmployee} from './HrFortnightClosingSection';

const labels=[{value:'net_salary',label:'Salário mensal'},{value:'vacation',label:'Férias'},{value:'termination',label:'Rescisão'},{value:'thirteenth',label:'13º salário'}];
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const cents=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
const dateIso=(d:Date)=>d.toISOString().slice(0,10);
function countAvos(year:number,hired:string,terminated:string|null){
 let avos=0;
 for(let m=0;m<12;m++){
  const start=dateIso(new Date(Date.UTC(year,m,1))),end=dateIso(new Date(Date.UTC(year,m+1,0)));
  const from=hired>start?hired:start,to=terminated&&terminated<end?terminated:end;
  if(to>=from&&(Date.parse(to)-Date.parse(from))/86400000+1>=15)avos++;
 }
 return avos;
}
function defaultDue(year:number,part:string){
 const date=new Date(Date.UTC(year,part==='1'?10:11,part==='1'?30:20));
 while(date.getUTCDay()===0||date.getUTCDay()===6)date.setUTCDate(date.getUTCDate()-1);
 return dateIso(date);
}
type Preview={key:string;salary:number;avos:number;firstRegistered:number|null;currentRegistered:number|null};
type Props={employees:FortnightEmployee[];competence:string;onChanged:()=>void};
export function HrFinancialApprovalPanel({employees,competence,onChanged}:Props){
 const [kind,setKind]=useState<HrPaymentKind>('net_salary'),[contractId,setContractId]=useState(''),[reference,setReference]=useState('1'),[amount,setAmount]=useState(0),[dueDate,setDueDate]=useState(''),[busy,setBusy]=useState(false),[feedback,setFeedback]=useState<{tone:'success'|'danger';message:string}|null>(null);
 const [preview,setPreview]=useState<Preview|null>(null),[loadingPreview,setLoadingPreview]=useState(false),[previewError,setPreviewError]=useState(''),[firstAmount,setFirstAmount]=useState<number|null>(null),[extraBase,setExtraBase]=useState(0),[confirmed,setConfirmed]=useState(false),[edited,setEdited]=useState(false);
 const year=Number(competence.slice(0,4));
 const list=kind==='termination'?employees.filter(e=>e.terminatedOn):kind==='thirteenth'?employees.filter(e=>e.contractStatus==='active'&&e.employmentType==='clt'&&!e.terminatedOn&&e.hiredOn<=dateIso(new Date(Date.UTC(year,Number(competence.slice(5,7)),0)))).sort((a,b)=>a.fullName.localeCompare(b.fullName,'pt-BR')):employees;
 const employee=list.find(e=>e.employmentContractId===contractId);
 const tenantId=employee?.tenantId??'',companyId=employee?.companyId??'',hiredOn=employee?.hiredOn??'',terminatedOn=employee?.terminatedOn??null;
 const key=kind+':'+contractId+':'+competence+':'+reference;
 const current=preview?.key===key?preview:null;
 useEffect(()=>{
  setPreview(null);setPreviewError('');setFirstAmount(null);setExtraBase(0);setConfirmed(false);setEdited(false);
  if(kind!=='thirteenth'||!contractId||!tenantId||!companyId||!hiredOn){setLoadingPreview(false);return;}
  let cancelled=false;setLoadingPreview(true);
  const month=Number(competence.slice(5,7));
  const baseDate=reference==='1'?dateIso(new Date(Date.UTC(year,month-1,0))):year+'-12-31';
  const source='thirteenth:'+contractId+':'+year+':';
  void Promise.all([
   getSupabaseClient().from('compensation_terms').select('base_salary').eq('tenant_id',tenantId).eq('company_id',companyId).eq('employment_contract_id',contractId).lte('valid_from',baseDate).or('valid_to.is.null,valid_to.gte.'+baseDate).order('valid_from',{ascending:false}).limit(1).maybeSingle(),
   getSupabaseClient().from('payroll_finance_links').select('source_key,generated_amount').eq('tenant_id',tenantId).eq('company_id',companyId).eq('source_kind','thirteenth').in('source_key',[source+'1',source+'2'])
  ]).then(([salary,links])=>{
   if(cancelled)return;
   if(salary.error||links.error)throw Error(salary.error?.message??links.error?.message??'Erro na consulta');
   if(!salary.data)throw Error('Não há salário vigente para a referência do cálculo. Confira o holerite.');
   const rows=(links.data??[]) as {source_key:string;generated_amount:number|string}[];
   const first=rows.find(x=>x.source_key===source+'1'),existing=rows.find(x=>x.source_key===source+reference);
   const value={key,salary:Number(salary.data.base_salary),avos:countAvos(year,hiredOn,terminatedOn),firstRegistered:first?Number(first.generated_amount):null,currentRegistered:existing?Number(existing.generated_amount):null};
   setPreview(value);setFirstAmount(value.firstRegistered);
  }).catch(error=>{if(!cancelled)setPreviewError(error instanceof Error?error.message:'Não foi possível calcular a prévia');}).finally(()=>{if(!cancelled)setLoadingPreview(false);});
  return()=>{cancelled=true;};
 },[kind,contractId,tenantId,companyId,hiredOn,terminatedOn,year,competence,reference,key]);
 const gross=current?cents(current.salary*current.avos/12+extraBase):0;
 const inss=year===2026&&reference==='2'?cents(calculateInss(gross)):0;
 const irrf=year===2026&&reference==='2'?cents(calculateIrrf(gross,Math.max(inss,607.20))):0;
 const canEstimate=!!current&&(reference==='1'||(year===2026&&firstAmount!==null));
 const estimated=canEstimate?Math.max(0,reference==='1'?cents(gross/2):cents(gross-(firstAmount??0)-inss-irrf)):null;
 const finalAmount=kind==='thirteenth'&&!edited?(current?.currentRegistered??estimated??0):amount;
 const unavailable=kind==='thirteenth'&&(loadingPreview||!current||!confirmed||current.currentRegistered!==null||(reference==='2'&&firstAmount===null));
 const currentIndex=list.findIndex(e=>e.employmentContractId===contractId);
 const nextIndex=currentIndex+1;
 const hasNext=nextIndex<list.length;
 const selectEmployee=(id:string)=>{setContractId(id);setAmount(0);setEdited(false);setConfirmed(false);setFeedback(null);};
 async function approve(){
  if(!employee||!dueDate||finalAmount<=0||unavailable||(kind==='vacation'&&!reference)){setFeedback({tone:'danger',message:'Confira o colaborador, o recibo, o valor líquido e o vencimento.'});return;}
  setBusy(true);setFeedback(null);
  try{
   await approveHrPayment({tenantId:employee.tenantId,companyId:employee.companyId,contractId:employee.employmentContractId,month:competence,kind,reference:kind==='vacation'||kind==='thirteenth'?reference:'',amount:cents(finalAmount),dueDate});
   if(kind==='thirteenth'&&current){
    setPreview({...current,currentRegistered:cents(finalAmount),firstRegistered:reference==='1'?cents(finalAmount):current.firstRegistered});
    if(hasNext){selectEmployee(list[nextIndex]!.employmentContractId);setFeedback({tone:'success',message:employee.fullName+' · '+money.format(finalAmount)+' registrado. Confira o próximo colaborador.'});}
    else setFeedback({tone:'success',message:employee.fullName+' · '+money.format(finalAmount)+' registrado. Último colaborador da lista; confira eventuais pendências anteriores.'});
   }else{setFeedback({tone:'success',message:'Conta a pagar registrada com sucesso.'});setAmount(0);setDueDate('');onChanged();}
  }catch(e){setFeedback({tone:'danger',message:e instanceof Error?e.message:'Não foi possível gerar o título.'});}finally{setBusy(false);}
 }
 const grid={display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,210px),1fr))',gap:8};
 const line={display:'flex',justifyContent:'space-between',gap:8,padding:'4px 0',borderBottom:'1px solid var(--border)'};
 return <Card title="Fechamento financeiro do RH" description="Confira o recibo e aprove o líquido antes de gerar a conta a pagar."><div style={{display:'grid',gap:10}}>
  <div style={grid}>
   <Select label="Tipo de fechamento" value={kind} disabled={busy} options={labels} onChange={e=>{const k=e.target.value as HrPaymentKind;const part=competence.slice(5,7)==='12'?'2':'1';setKind(k);setContractId('');setReference(k==='thirteenth'?part:'');setDueDate(k==='thirteenth'?defaultDue(year,part):'');setAmount(0);setEdited(false);setConfirmed(false);setFeedback(null);}}/>
   <div style={{alignSelf:'center'}}><strong>Competência {competence.slice(0,7).split('-').reverse().join('/')}</strong><small style={{display:'block',color:'var(--muted)'}}>Altere o mês no cartão Salários e folha acima.</small></div>
   <Select label="Colaborador" value={contractId} disabled={busy} options={[{value:'',label:'Selecione…'},...list.map(e=>({value:e.employmentContractId,label:e.fullName+' · '+e.companyName}))]} onChange={e=>selectEmployee(e.target.value)}/>
   {kind==='thirteenth'&&<Select label="Parcela" value={reference} disabled={busy} options={[{value:'1',label:'1ª parcela'},{value:'2',label:'2ª parcela'}]} onChange={e=>{setReference(e.target.value);setDueDate(defaultDue(year,e.target.value));setAmount(0);setEdited(false);setConfirmed(false);setFeedback(null);}}/>}
   {kind==='vacation'&&<Input label="Início das férias" type="date" value={reference} onChange={e=>setReference(e.target.value)}/>}
  </div>
  {kind==='thirteenth'&&employee&&<div style={{display:'grid',gap:6}}>
   <strong>{employee.fullName} · {list.findIndex(e=>e.employmentContractId===contractId)+1} de {list.length}</strong>
   {loadingPreview&&<p className="ui-muted">Calculando prévia…</p>}
   {previewError&&<Feedback tone="danger" title="Prévia indisponível" message={previewError}/>}
   {current&&<>
    <div style={{...grid,border:'1px solid var(--border)',borderRadius:10,padding:10}}>
     <div><small>Salário de referência</small><div><strong>{money.format(current.salary)}</strong></div></div>
     <div><small>Avos estimados pelo vínculo</small><div><strong>{current.avos}/12</strong></div></div>
     <div><small>13º bruto estimado</small><div><strong>{money.format(gross)}</strong></div></div>
     <div><small>Parcela líquida prevista</small><div style={{fontSize:'1.25rem',color:'var(--primary)'}}><strong>{estimated===null?'Conferir':money.format(estimated)}</strong></div></div>
    </div>
    {reference==='2'&&<><div style={line}><span>1ª parcela registrada</span><strong>{current.firstRegistered===null?'Não localizada':money.format(current.firstRegistered)}</strong></div><MoneyInput label="1ª parcela efetivamente paga" value={firstAmount??0} disabled={busy||current.currentRegistered!==null} onValueChange={v=>{setFirstAmount(v);setEdited(false);setConfirmed(false);}}/><div style={line}><span>INSS sobre o 13º</span><strong>{year===2026?money.format(inss):'Conferir tabela do ano'}</strong></div><div style={line}><span>IRRF sobre o 13º</span><strong>{year===2026?money.format(irrf):'Conferir tabela do ano'}</strong></div></>}
    <details><summary>Verbas variáveis e ajustes do 13º</summary><MoneyInput label="Valor adicional na base do 13º" value={extraBase} disabled={busy||current.currentRegistered!==null} onValueChange={v=>{setExtraBase(v);setEdited(false);setConfirmed(false);}}/><p className="ui-muted">Informe a parcela das médias e demais verbas que integram o 13º, conforme holerite.</p></details>
    <small className="ui-muted">Prévia de salário fixo. Confira avos, afastamentos, faltas, transferências, médias e encargos. A 1ª parcela registrada não comprova pagamento bancário.{year!==2026?' A tabela tributária automática é somente de 2026.':''}</small>
    {current.currentRegistered!==null?<Feedback tone="success" title="Parcela já registrada" message={money.format(current.currentRegistered)+' · O título existente foi preservado.'}/>:<label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>Conferi os avos, verbas, encargos, adiantamento e valor final com o holerite.</span></label>}
   </>}
  </div>}
  {kind!=='thirteenth'&&<small className="ui-muted">Para salário, feche a folha mensal primeiro. Para rescisão, registre o desligamento. Férias e rescisão exigem o líquido do recibo.</small>}
  <div style={grid}>
   <MoneyInput label="Valor líquido aprovado" value={finalAmount} disabled={busy||current?.currentRegistered!=null} onValueChange={v=>{setAmount(v);setEdited(true);setConfirmed(false);}}/>
   <Input label="Vencimento" type="date" value={dueDate} onChange={e=>setDueDate(e.target.value)} required/>
  </div>
  {feedback&&<Feedback tone={feedback.tone} title="Integração financeira" message={feedback.message}/>}
  <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
   {kind==='thirteenth'&&employee&&<Button size="sm" variant="secondary" disabled={busy||currentIndex<=0} onClick={()=>selectEmployee(list[currentIndex-1]!.employmentContractId)}>Anterior</Button>}
   {kind==='thirteenth'&&current?.currentRegistered!=null?<Button disabled={busy||!hasNext} onClick={()=>selectEmployee(list[nextIndex]!.employmentContractId)}>{hasNext?'Próximo colaborador':'Último colaborador'}</Button>:<Button disabled={!employee||!dueDate||finalAmount<=0||busy||unavailable} loading={busy} onClick={()=>void approve()}>{kind==='thirteenth'?(hasNext?'Confirmar, gerar conta a pagar e próximo':'Confirmar e gerar conta a pagar'):'Confirmar e gerar conta a pagar'}</Button>}
   {kind==='thirteenth'&&employee&&hasNext&&current?.currentRegistered==null&&<Button size="sm" variant="secondary" disabled={busy} onClick={()=>selectEmployee(list[nextIndex]!.employmentContractId)}>Pular por agora</Button>}
  </div>
 </div></Card>;
}
