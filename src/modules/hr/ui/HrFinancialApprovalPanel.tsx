import {useEffect,useState} from 'react';
import {Button} from '../../../shared/ui/Button';
import {Card} from '../../../shared/ui/Card';
import {Feedback} from '../../../shared/ui/Feedback';
import {Input} from '../../../shared/ui/Input';
import {Select} from '../../../shared/ui/Select';
import {MoneyInput} from '../../../shared/ui/MoneyInput';
import './hrFinancialApproval.css';
import {approveHrPayment,getThirteenthSalaryReference,type HrPaymentKind} from '../infrastructure/HrFinanceApprovalRepository';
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
type Props={employees:FortnightEmployee[];competence:string;onCompetenceChange:(month:string)=>void;onChanged:()=>void;refreshing:boolean;payrollSaving:boolean;payrollFeedback:string|null;onEditEmployee:(employee:FortnightEmployee)=>void;onClosePayroll:(employee:FortnightEmployee)=>void};
export function HrFinancialApprovalPanel({employees,competence,onCompetenceChange,onChanged,refreshing,payrollSaving,payrollFeedback,onEditEmployee,onClosePayroll}:Props){
 const [kind,setKind]=useState<HrPaymentKind>('net_salary'),[contractId,setContractId]=useState(''),[reference,setReference]=useState('1'),[amount,setAmount]=useState(0),[dueDate,setDueDate]=useState(''),[saving,setBusy]=useState(false),[feedback,setFeedback]=useState<{tone:'success'|'danger';message:string}|null>(null);
 const [preview,setPreview]=useState<Preview|null>(null),[loadingPreview,setLoadingPreview]=useState(false),[previewError,setPreviewError]=useState(''),[firstAmount,setFirstAmount]=useState<number|null>(null),[extraBase,setExtraBase]=useState(0),[confirmed,setConfirmed]=useState(false),[edited,setEdited]=useState(false);
 const [compact,setCompact]=useState(true);
 const busy=saving||refreshing||payrollSaving;
 const year=Number(competence.slice(0,4));
 const list=kind==='termination'?employees.filter(e=>e.terminatedOn):kind==='net_salary'?employees.filter(e=>e.contractStatus==='active'):kind==='thirteenth'?employees.filter(e=>e.contractStatus==='active'&&e.employmentType==='clt'&&!e.terminatedOn&&e.hiredOn<=dateIso(new Date(Date.UTC(year,Number(competence.slice(5,7)),0)))).sort((a,b)=>a.fullName.localeCompare(b.fullName,'pt-BR')):employees;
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
  void getThirteenthSalaryReference({tenantId,companyId,contractId,baseDate,year}).then(data=>{
   if(cancelled)return;
   const value={key,salary:data.salary,avos:countAvos(year,hiredOn,terminatedOn),firstRegistered:data.firstRegistered,currentRegistered:reference==='1'?data.firstRegistered:data.secondRegistered};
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
  if(busy||!employee||!dueDate||finalAmount<=0||unavailable||(kind==='vacation'&&!reference)){setFeedback({tone:'danger',message:'Confira o colaborador, o recibo, o valor líquido e o vencimento.'});return;}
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
 return <div className={kind==='thirteenth'&&employee&&compact?'hr-financial-focus':''}><Card className={kind==='thirteenth'?'hr-financial-card--compact':''} {...(kind==='thirteenth'?{}:{title:'Fechamento financeiro do RH',description:'Confira o recibo e aprove o líquido antes de gerar a conta a pagar.'})}><div className="hr-financial-approval">
  {kind==='thirteenth'&&<div className="hr-financial-toolbar"><strong>Fechamento do 13º salário</strong>{employee&&<Button size="sm" variant="secondary" disabled={saving} onClick={()=>setCompact(v=>!v)}>{compact?'Modo normal':'Modo conferência'}</Button>}</div>}
  <div className="hr-financial-approval-grid hr-financial-filters">
   <Select label="Tipo de fechamento" value={kind} disabled={busy} options={labels} onChange={e=>{const k=e.target.value as HrPaymentKind;const part=competence.slice(5,7)==='12'?'2':'1';setKind(k);setContractId('');setReference(k==='thirteenth'?part:'');setDueDate(k==='thirteenth'?defaultDue(year,part):'');setAmount(0);setEdited(false);setConfirmed(false);setFeedback(null);}}/>
   <Input label="Competência" type="month" value={competence.slice(0,7)} disabled={busy} onChange={e=>{const month=e.target.value;if(!month||month===competence.slice(0,7))return;setContractId('');setAmount(0);setEdited(false);setConfirmed(false);setFeedback(null);if(kind==='thirteenth'){const part=month.slice(5,7)==='12'?'2':'1';setReference(part);setDueDate(defaultDue(Number(month.slice(0,4)),part));}else setDueDate('');onCompetenceChange(month);}}/>
   <Select label="Colaborador" value={contractId} disabled={busy} options={[{value:'',label:'Selecione…'},...list.map(e=>({value:e.employmentContractId,label:e.fullName+' · '+e.companyName}))]} onChange={e=>selectEmployee(e.target.value)}/>
   {kind==='thirteenth'&&<Select label="Parcela" value={reference} disabled={busy} options={[{value:'1',label:'1ª parcela'},{value:'2',label:'2ª parcela'}]} onChange={e=>{setReference(e.target.value);setDueDate(defaultDue(year,e.target.value));setAmount(0);setEdited(false);setConfirmed(false);setFeedback(null);}}/>}
   {kind==='vacation'&&<Input label="Início das férias" type="date" value={reference} disabled={busy} onChange={e=>setReference(e.target.value)}/>}
  </div>
  {kind==='thirteenth'&&employee&&<div className="hr-financial-approval-preview">
   <strong className="hr-financial-person">{employee.fullName} <small>· {currentIndex+1} de {list.length}</small></strong>
   {loadingPreview&&<p className="ui-muted">Calculando prévia…</p>}
   {previewError&&<Feedback tone="danger" title="Prévia indisponível" message={previewError}/>}
   {current&&<>
    <div className="hr-financial-approval-grid hr-financial-approval-summary">
     <div><small>Salário de referência</small><div><strong>{money.format(current.salary)}</strong></div></div>
     <div><small>Avos estimados</small><div><strong>{current.avos}/12</strong></div></div>
     <div><small>13º bruto estimado</small><div><strong>{money.format(gross)}</strong></div></div>
     <div><small>Líquido previsto</small><div className="hr-financial-approval-net"><strong>{estimated===null?'Conferir':money.format(estimated)}</strong></div></div>
    </div>
    {reference==='2'&&<div className="hr-financial-second">
      <div className="hr-financial-first"><small>1ª parcela registrada</small><strong>{current.firstRegistered===null?'Não localizada':money.format(current.firstRegistered)}</strong><small>{current.firstRegistered===null?'Informe o valor pago ao lado.':'Registro não comprova baixa bancária.'}</small></div>
      <MoneyInput label="1ª parcela efetivamente paga" value={firstAmount??0} disabled={busy||current.currentRegistered!==null} onValueChange={v=>{setFirstAmount(v);setEdited(false);setConfirmed(false);}}/>
      <div className="hr-financial-tax"><span>INSS</span><strong>{year===2026?money.format(inss):'Conferir tabela'}</strong><span>IRRF</span><strong>{year===2026?money.format(irrf):'Conferir tabela'}</strong></div>
    </div>}
    <details className="hr-financial-extras" key={key}><summary>Verbas variáveis e ajustes do 13º</summary><MoneyInput label="Valor adicional na base do 13º" value={extraBase} disabled={busy||current.currentRegistered!==null} onValueChange={v=>{setExtraBase(v);setEdited(false);setConfirmed(false);}}/><small className="ui-muted">Inclua as médias e verbas do holerite. Confira avos e afastamentos.</small></details>
    {year!==2026&&reference==='2'&&<small className="ui-muted">Encargos: informe o líquido do holerite; tabela automática disponível somente para 2026.</small>}
    {current.currentRegistered!==null&&<div className="hr-financial-registered" role="status">Parcela já registrada: <strong>{money.format(current.currentRegistered)}</strong></div>}
   </>}
  </div>}
  {kind==='net_salary'&&employee?.contractStatus==='active'&&<div className="hr-financial-approval-preview"><div className="hr-financial-approval-line"><span>Salário-base</span><strong>{money.format(employee.baseSalary)}</strong></div><div className="hr-financial-approval-actions"><Button size="sm" variant="secondary" disabled={busy} onClick={()=>onEditEmployee(employee)}>Editar salário / alocação</Button><Button size="sm" variant="secondary" disabled={busy} onClick={()=>onClosePayroll(employee)}>Fechar folha da competência</Button></div>{payrollFeedback&&<Feedback title="Folha" message={payrollFeedback} tone={payrollFeedback.includes('sucesso')?'success':'danger'}/>}</div>}
  {refreshing&&<small className="ui-muted" role="status">Atualizando dados do RH…</small>}
  {kind!=='thirteenth'&&<small className="ui-muted">Para salário, feche a folha mensal primeiro. Para rescisão, registre o desligamento. Férias e rescisão exigem o líquido do recibo.</small>}
  <div className="hr-financial-approval-grid hr-financial-final">
   <MoneyInput label="Valor líquido aprovado" value={finalAmount} disabled={busy||current?.currentRegistered!=null} onValueChange={v=>{setAmount(v);setEdited(true);setConfirmed(false);}}/>
   <Input label="Vencimento" type="date" value={dueDate} disabled={busy} onChange={e=>{setDueDate(e.target.value);if(kind==='thirteenth')setConfirmed(false);}} required/>
  </div>
  <div className={kind==='thirteenth'?'hr-financial-footer':''}>
  {feedback&&<Feedback tone={feedback.tone} title="Integração financeira" message={feedback.message}/>}
  {kind==='thirteenth'&&current&&current.currentRegistered===null&&<label className="hr-financial-approval-confirm" title="Confirme os avos, verbas, encargos, primeira parcela e valor final com o holerite"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/><span>Conferir valores</span>{confirmed&&<small>Conferido</small>}</label>}
  <div className="hr-financial-approval-actions">
   {kind==='thirteenth'&&employee&&<Button size="sm" variant="secondary" disabled={busy||currentIndex<=0} onClick={()=>selectEmployee(list[currentIndex-1]!.employmentContractId)}>Anterior</Button>}
   {kind==='thirteenth'&&current?.currentRegistered!=null?<Button disabled={busy||!hasNext} onClick={()=>selectEmployee(list[nextIndex]!.employmentContractId)}>{hasNext?'Próximo colaborador':'Último colaborador'}</Button>:<Button disabled={!employee||!dueDate||finalAmount<=0||busy||unavailable} loading={saving} onClick={()=>void approve()}>{kind==='thirteenth'?(hasNext?'Confirmar, gerar conta a pagar e próximo':'Confirmar e gerar conta a pagar'):'Confirmar e gerar conta a pagar'}</Button>}
   {kind==='thirteenth'&&employee&&hasNext&&current?.currentRegistered==null&&<Button size="sm" variant="secondary" disabled={busy} onClick={()=>selectEmployee(list[nextIndex]!.employmentContractId)}>Pular por agora</Button>}
  </div>
 </div></div></Card></div>;
}
