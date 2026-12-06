import {useRef,useState} from 'react';
import {Button} from '../../../shared/ui/Button';
import {Dialog} from '../../../shared/ui/Dialog';
import {saveHrComplianceRecord,markHrComplianceNotApplicable,type HrComplianceRecord} from '../infrastructure/HrWorkspaceService';
import {HrComplianceForm,type ComplianceDraft} from './HrComplianceForm';
import {showNr33} from './hrComplianceCompanySettings';
import {complianceGroup,canMarkNotApplicable,existingCompliance} from './hrComplianceIdentity';
import {addDays,localToday,messageFrom} from './hrWorkspaceHelpers';
type Employee={employmentContractId:string;fullName:string;companyName:string;hiredOn:string;tenantId:string;companyId:string};
type Kind=ComplianceDraft['kind'];
export function HrComplianceEntryDialog({kind,employees,records,recordsLoading,complianceFeedback,setComplianceFeedback,onClose,onSaved}:{kind:Kind;employees:Employee[];records:HrComplianceRecord[];recordsLoading:boolean;complianceFeedback:string|null;setComplianceFeedback:(message:string|null)=>void;onClose:()=>void;onSaved:(kind:Kind)=>void}){
 const complianceEmployees=[...new Map(employees.map(e=>[e.employmentContractId,e])).values()].sort((a,b)=>a.fullName.localeCompare(b.fullName,'pt-BR')||a.employmentContractId.localeCompare(b.employmentContractId));
 const [complianceDraft,setComplianceDraft]=useState<ComplianceDraft|null>(()=>{const date=localToday();return {kind,employmentContractId:complianceEmployees[0]?.employmentContractId??'',title:kind==='nr'?'':kind==='aso'?'ASO':'Férias',startsOn:kind==='vacation'?date:'',endsOn:kind==='vacation'?addDays(date,29):'',expiresOn:'',notes:'',periodMonths:kind==='aso'?'12':'',trainingPreset:''};});
 const [complianceSaving,setComplianceSaving]=useState(false);
 const [notApplicable,setNotApplicable]=useState(false);
 const complianceSaveInFlight=useRef(false);
const complianceIndex=complianceDraft?complianceEmployees.findIndex(item=>item.employmentContractId===complianceDraft.employmentContractId):-1;
const complianceHasNext=complianceIndex>=0&&complianceIndex+1<complianceEmployees.length;
const group=complianceDraft?complianceGroup(complianceDraft.kind,complianceDraft.title):'';
const duplicate=complianceDraft?existingCompliance(records,complianceDraft.employmentContractId,complianceDraft.kind,complianceDraft.title,localToday(),complianceDraft.startsOn):undefined;
const hiddenTraining=group==='nr33'&&!showNr33(complianceEmployees[complianceIndex]?.companyId);
const canNA=!hiddenTraining&&canMarkNotApplicable(group)&&!records.some(r=>r.employmentContractId===complianceDraft?.employmentContractId&&complianceGroup(r.kind,r.title)===group&&['valid','expired','not_applicable'].includes(r.status));
function nextComplianceDraft(d:ComplianceDraft,id:string):ComplianceDraft{
 const target=complianceEmployees.find(item=>item.employmentContractId===id);
 const hidden=!!target&&!showNr33(target.companyId)&&d.kind==='nr'&&complianceGroup(d.kind,d.title)==='nr33';
 return {...d,...(hidden?{trainingPreset:'',title:'',periodMonths:''}:{}),employmentContractId:id,startsOn:'',endsOn:'',expiresOn:'',notes:'',periodMonths:hidden?'':d.periodMonths==='manual'?(d.kind==='aso'?'12':''):d.periodMonths};
}
function navigateCompliance(direction:number){
 if(!complianceDraft||complianceSaveInFlight.current||complianceDraft.kind==='vacation')return;
 const next=complianceEmployees[complianceIndex+direction];
 if(!next)return;
 setNotApplicable(false);setComplianceDraft(nextComplianceDraft(complianceDraft,next.employmentContractId));setComplianceFeedback(null);
}
async function saveCompliance(){
 if(!complianceDraft||complianceSaveInFlight.current||recordsLoading)return;const d=complianceDraft;
 if(duplicate){setComplianceFeedback('Já existe registro para este colaborador e treinamento. Pule ou revise o documento no mapa.');return;}
 if(notApplicable&&(!canNA||!d.notes.trim())){setComplianceFeedback('Informe a justificativa para Não se aplica.');return;}
 if(!notApplicable&&(!d.startsOn||(d.kind==='vacation'&&(!d.endsOn||d.endsOn<d.startsOn))||(d.kind==='nr'&&!d.title.trim())||(d.kind!=='vacation'&&(!d.expiresOn||d.expiresOn<d.startsOn)))){setComplianceFeedback('Confira o treinamento, a emissão e a validade ou o período de férias.');return;}
 const employee=complianceEmployees.find(item=>item.employmentContractId===d.employmentContractId);
 if(!employee){setComplianceFeedback('Selecione um colaborador.');return;}
 if(!showNr33(employee.companyId)&&d.kind==='nr'&&complianceGroup(d.kind,d.title)==='nr33'){setComplianceFeedback('NR-33 está desativada para esta empresa.');return;}
 const index=complianceEmployees.findIndex(item=>item.employmentContractId===d.employmentContractId);
 const nextEmployee=index>=0?complianceEmployees[index+1]:undefined;
 complianceSaveInFlight.current=true;setComplianceSaving(true);setComplianceFeedback(null);
 try{
 if(notApplicable)await markHrComplianceNotApplicable({...employee,documentKey:group,reason:d.notes});else await saveHrComplianceRecord({tenantId:employee.tenantId,companyId:employee.companyId,employmentContractId:employee.employmentContractId,kind:d.kind,title:d.title,startsOn:d.startsOn,endsOn:d.endsOn,expiresOn:d.expiresOn||null,notes:d.notes||null});
 if(d.kind==='vacation'){onClose();setComplianceFeedback('Registro salvo com sucesso.');onSaved('vacation');}
 else{
  if(nextEmployee){setNotApplicable(false);setComplianceDraft(nextComplianceDraft(d,nextEmployee.employmentContractId));setComplianceFeedback(employee.fullName+' · Registro salvo com sucesso. Próximo colaborador: '+nextEmployee.fullName);}
  else{onClose();setComplianceFeedback(employee.fullName+' · Registro salvo com sucesso. Fim da lista de colaboradores.');}
  onSaved(d.kind);
 }
 }catch(error){setComplianceFeedback(messageFrom(error));}finally{complianceSaveInFlight.current=false;setComplianceSaving(false);}
}

 return <Dialog open={Boolean(complianceDraft)} title={complianceDraft?.kind==='aso'?'Cadastro de ASO':complianceDraft?.kind==='nr'?'Cadastro de NR / treinamento':'Registrar férias'} description={complianceDraft&&complianceDraft.kind!=='vacation'&&complianceIndex>=0?'Colaborador '+(complianceIndex+1)+' de '+complianceEmployees.length:undefined} variant={complianceDraft?.kind!=='vacation'?'quick-entry':undefined} loading={complianceSaving} onClose={()=>{if(!complianceSaving)onClose();}} onConfirm={()=>void saveCompliance()} confirmLabel="Salvar registro" footer={complianceDraft&&complianceDraft.kind!=='vacation'?<div className="hr-compliance-entry-footer"><Button variant="secondary" size="sm" disabled={complianceSaving||complianceIndex<=0} onClick={()=>navigateCompliance(-1)}>Anterior</Button><Button variant="secondary" size="sm" disabled={complianceSaving||!complianceHasNext} onClick={()=>navigateCompliance(1)}>Pular</Button><Button variant="secondary" size="sm" disabled={complianceSaving} onClick={()=>onClose()}>Concluir</Button><Button size="sm" loading={complianceSaving} disabled={complianceSaving||recordsLoading||!!duplicate||hiddenTraining||!complianceDraft.employmentContractId||(notApplicable?(!canNA||!complianceDraft.notes.trim()):(!complianceDraft.startsOn||!complianceDraft.expiresOn||(complianceDraft.kind==='nr'&&!complianceDraft.title.trim())))} onClick={()=>void saveCompliance()}>{complianceHasNext?'Salvar e próximo':'Salvar e concluir'}</Button></div>:undefined}>
{complianceDraft&&<fieldset className="hr-compliance-entry" disabled={complianceSaving}><HrComplianceForm draft={complianceDraft} employees={complianceEmployees} onChange={draft=>{if(!complianceSaveInFlight.current){if(draft.employmentContractId!==complianceDraft.employmentContractId||draft.trainingPreset!==complianceDraft.trainingPreset||draft.title!==complianceDraft.title)setNotApplicable(false);setComplianceDraft(complianceDraft.kind!=='vacation'&&draft.employmentContractId!==complianceDraft.employmentContractId?nextComplianceDraft(draft,draft.employmentContractId):draft);setComplianceFeedback(null);}}} feedback={complianceFeedback} notApplicable={notApplicable} canMarkNotApplicable={canNA&&!duplicate&&!recordsLoading} onApplicabilityChange={setNotApplicable}/>{recordsLoading&&<p className="ui-muted">Conferindo registros existentes...</p>}{duplicate&&<p role="status" className="hr-vacation-warning">{duplicate.status==='not_applicable'?'Não se aplica já registrado. Reative a exigência no mapa para cadastrar.':'Já cadastrado · emissão '+(duplicate.startsOn??'—')+' · validade '+(duplicate.expiresOn??'—')+'. Pule para o próximo ou edite o original no mapa.'}</p>}</fieldset>}
</Dialog>;
}
