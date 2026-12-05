import {useRef,useState} from 'react';
import {Button} from '../../../shared/ui/Button';
import {Dialog} from '../../../shared/ui/Dialog';
import {saveHrComplianceRecord} from '../infrastructure/HrWorkspaceService';
import {HrComplianceForm,type ComplianceDraft} from './HrComplianceForm';
import {addDays,localToday,messageFrom} from './hrWorkspaceHelpers';
type Employee={employmentContractId:string;fullName:string;companyName:string;hiredOn:string;tenantId:string;companyId:string};
type Kind=ComplianceDraft['kind'];
export function HrComplianceEntryDialog({kind,employees,complianceFeedback,setComplianceFeedback,onClose,onSaved}:{kind:Kind;employees:Employee[];complianceFeedback:string|null;setComplianceFeedback:(message:string|null)=>void;onClose:()=>void;onSaved:(kind:Kind)=>void}){
 const complianceEmployees=[...new Map(employees.map(e=>[e.employmentContractId,e])).values()].sort((a,b)=>a.fullName.localeCompare(b.fullName,'pt-BR')||a.employmentContractId.localeCompare(b.employmentContractId));
 const [complianceDraft,setComplianceDraft]=useState<ComplianceDraft|null>(()=>{const date=localToday();return {kind,employmentContractId:complianceEmployees[0]?.employmentContractId??'',title:kind==='nr'?'':kind==='aso'?'ASO':'Férias',startsOn:kind==='vacation'?date:'',endsOn:kind==='vacation'?addDays(date,29):'',expiresOn:'',notes:'',periodMonths:kind==='aso'?'12':'',trainingPreset:''};});
 const [complianceSaving,setComplianceSaving]=useState(false);
 const complianceSaveInFlight=useRef(false);
const complianceIndex=complianceDraft?complianceEmployees.findIndex(item=>item.employmentContractId===complianceDraft.employmentContractId):-1;
const complianceHasNext=complianceIndex>=0&&complianceIndex+1<complianceEmployees.length;
function nextComplianceDraft(d:ComplianceDraft,id:string):ComplianceDraft{
 return {...d,employmentContractId:id,startsOn:'',endsOn:'',expiresOn:'',notes:'',periodMonths:d.periodMonths==='manual'?(d.kind==='aso'?'12':''):d.periodMonths};
}
function navigateCompliance(direction:number){
 if(!complianceDraft||complianceSaveInFlight.current||complianceDraft.kind==='vacation')return;
 const next=complianceEmployees[complianceIndex+direction];
 if(!next)return;
 setComplianceDraft(nextComplianceDraft(complianceDraft,next.employmentContractId));setComplianceFeedback(null);
}
async function saveCompliance(){
 if(!complianceDraft||complianceSaveInFlight.current)return;const d=complianceDraft;
 if(!d.startsOn||(d.kind==='vacation'&&(!d.endsOn||d.endsOn<d.startsOn))||(d.kind==='nr'&&!d.title.trim())||(d.kind!=='vacation'&&(!d.expiresOn||d.expiresOn<d.startsOn))){setComplianceFeedback('Confira o treinamento, a emissão e a validade ou o período de férias.');return;}
 const employee=complianceEmployees.find(item=>item.employmentContractId===d.employmentContractId);
 if(!employee){setComplianceFeedback('Selecione um colaborador.');return;}
 const index=complianceEmployees.findIndex(item=>item.employmentContractId===d.employmentContractId);
 const nextEmployee=index>=0?complianceEmployees[index+1]:undefined;
 complianceSaveInFlight.current=true;setComplianceSaving(true);setComplianceFeedback(null);
 try{
 await saveHrComplianceRecord({tenantId:employee.tenantId,companyId:employee.companyId,employmentContractId:employee.employmentContractId,kind:d.kind,title:d.title,startsOn:d.startsOn,endsOn:d.endsOn,expiresOn:d.expiresOn||null,notes:d.notes||null});
 if(d.kind==='vacation'){onClose();setComplianceFeedback('Registro salvo com sucesso.');onSaved('vacation');}
 else{
  if(nextEmployee){setComplianceDraft(nextComplianceDraft(d,nextEmployee.employmentContractId));setComplianceFeedback(employee.fullName+' · Registro salvo com sucesso. Próximo colaborador: '+nextEmployee.fullName);}
  else{onClose();setComplianceFeedback(employee.fullName+' · Registro salvo com sucesso. Fim da lista de colaboradores.');}
  onSaved(d.kind);
 }
 }catch(error){setComplianceFeedback(messageFrom(error));}finally{complianceSaveInFlight.current=false;setComplianceSaving(false);}
}

 return <Dialog open={Boolean(complianceDraft)} title={complianceDraft?.kind==='aso'?'Cadastro de ASO':complianceDraft?.kind==='nr'?'Cadastro de NR / treinamento':'Registrar férias'} description={complianceDraft&&complianceDraft.kind!=='vacation'&&complianceIndex>=0?'Colaborador '+(complianceIndex+1)+' de '+complianceEmployees.length:undefined} variant={complianceDraft?.kind!=='vacation'?'quick-entry':undefined} loading={complianceSaving} onClose={()=>{if(!complianceSaving)onClose();}} onConfirm={()=>void saveCompliance()} confirmLabel="Salvar registro" footer={complianceDraft&&complianceDraft.kind!=='vacation'?<div className="hr-compliance-entry-footer"><Button variant="secondary" size="sm" disabled={complianceSaving||complianceIndex<=0} onClick={()=>navigateCompliance(-1)}>Anterior</Button><Button variant="secondary" size="sm" disabled={complianceSaving||!complianceHasNext} onClick={()=>navigateCompliance(1)}>Pular</Button><Button variant="secondary" size="sm" disabled={complianceSaving} onClick={()=>onClose()}>Concluir</Button><Button size="sm" loading={complianceSaving} disabled={complianceSaving||!complianceDraft.employmentContractId||!complianceDraft.startsOn||!complianceDraft.expiresOn||(complianceDraft.kind==='nr'&&!complianceDraft.title.trim())} onClick={()=>void saveCompliance()}>{complianceHasNext?'Salvar e próximo':'Salvar e concluir'}</Button></div>:undefined}>
{complianceDraft&&<fieldset className="hr-compliance-entry" disabled={complianceSaving}><HrComplianceForm draft={complianceDraft} employees={complianceEmployees} onChange={draft=>{if(!complianceSaveInFlight.current){setComplianceDraft(complianceDraft.kind!=='vacation'&&draft.employmentContractId!==complianceDraft.employmentContractId?nextComplianceDraft(draft,draft.employmentContractId):draft);setComplianceFeedback(null);}}} feedback={complianceFeedback}/></fieldset>}
</Dialog>;
}
