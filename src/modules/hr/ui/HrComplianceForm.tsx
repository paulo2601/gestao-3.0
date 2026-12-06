import {showNr33} from './hrComplianceCompanySettings';
import {expiryFromMonths} from './hrComplianceDates';
import {Button} from '../../../shared/ui/Button';
import {Input} from '../../../shared/ui/Input';
import {Select} from '../../../shared/ui/Select';

export type ComplianceDraft={kind:'aso'|'nr'|'vacation';employmentContractId:string;title:string;startsOn:string;endsOn:string;expiresOn:string;notes:string;periodMonths:string;trainingPreset:string};
type Employee={employmentContractId:string;fullName:string;companyName:string;companyId:string;hiredOn:string};
const trainings=[
 {value:'nr06',label:'NR-06 · Equipamentos de proteção individual (EPI)',months:'12',internal:true},
 {value:'nr12',label:'NR-12 · Segurança em máquinas e equipamentos',months:'12',internal:true},
 {value:'os',label:'Ordem de Serviço · NR-01',months:'12',internal:true},
 {value:'nr10',label:'NR-10 · Eletricidade (básico / SEP)',months:'24'},
 {value:'nr18',label:'NR-18 · Básico de segurança na construção',months:'24'},
 {value:'nr18lift',label:'NR-18 · Operação / manutenção de elevadores',months:'12'},
 {value:'nr18platform',label:'NR-18 · Operador de PEMT',months:'24'},
 {value:'nr33',label:'NR-33 · Supervisor, vigia ou trabalhador autorizado',months:'12'},
 {value:'nr33rescue',label:'NR-33 · Equipe de emergência e salvamento',months:'24'},
 {value:'nr35',label:'NR-35 · Trabalho em altura',months:'24'},
];
const periods=[{value:'',label:'Definir conforme certificado / norma'},{value:'3',label:'3 meses'},{value:'6',label:'6 meses'},{value:'12',label:'1 ano'},{value:'24',label:'2 anos'},{value:'manual',label:'Data específica'}];
export function HrComplianceForm({draft,employees,onChange,feedback,notApplicable=false,canMarkNotApplicable=false,onApplicabilityChange}:{draft:ComplianceDraft;employees:Employee[];onChange:(draft:ComplianceDraft)=>void;feedback:string|null;notApplicable?:boolean;canMarkNotApplicable?:boolean;onApplicabilityChange?:(value:boolean)=>void}){
 const employee=employees.find(e=>e.employmentContractId===draft.employmentContractId);
 const changeDate=(date:string)=>onChange({...draft,startsOn:date,expiresOn:draft.kind==='vacation'?'':expiryFromMonths(date,draft.periodMonths)});
 const availableTrainings=trainings.filter(t=>showNr33(employee?.companyId)||!t.value.startsWith('nr33'));
 const selectedTraining=availableTrainings.find(t=>t.value===draft.trainingPreset);
 const choices=draft.kind==='nr'&&selectedTraining&&!('internal' in selectedTraining)?periods.filter(p=>p.value===''||p.value==='manual'||(Number(p.value)>0&&Number(p.value)<=Number(selectedTraining.months))):periods;
 return <div className="hr-workspace__edit-grid">
  <Select label="Colaborador" value={draft.employmentContractId} onChange={e=>onChange({...draft,employmentContractId:e.target.value})} options={[{value:'',label:'Selecione'},...employees.map(e=>({value:e.employmentContractId,label:e.fullName+' · '+e.companyName}))]}/>
  {draft.kind==='nr'&&<Select label="NR / treinamento" value={draft.trainingPreset} options={[{value:'',label:'Selecione o treinamento'},...availableTrainings.map(t=>({value:t.value,label:t.label})),{value:'other',label:'Outro treinamento'}]} onChange={e=>{const preset=e.target.value;const training=availableTrainings.find(t=>t.value===preset);const months=training?.months??'';onChange({...draft,trainingPreset:preset,title:training?.label??'',periodMonths:months,expiresOn:expiryFromMonths(draft.startsOn,months)});}}/>}
  {draft.kind==='nr'&&draft.trainingPreset==='other'&&<Input label="Nome do treinamento" value={draft.title} onChange={e=>onChange({...draft,title:e.target.value})}/>}
  {canMarkNotApplicable&&<label className="hr-workspace__edit-wide hr-vacation-check"><input type="checkbox" checked={notApplicable} onChange={e=>onApplicabilityChange?.(e.target.checked)}/>Não se aplica</label>}
  {!notApplicable&&<>
  <Input label={draft.kind==='vacation'?'Data inicial':draft.kind==='aso'?'Data de emissão do ASO':draft.trainingPreset==='os'?'Data de emissão da ordem de serviço':'Data de realização do treinamento'} type="date" value={draft.startsOn} onChange={e=>changeDate(e.target.value)} required/>
  {draft.kind!=='vacation'&&employee&&<div><p className="ui-muted">Admissão: {employee.hiredOn.split('-').reverse().join('/')}</p><Button size="sm" variant="secondary" onClick={()=>changeDate(employee.hiredOn)}>Usar data de admissão</Button></div>}
  {draft.kind==='vacation'?<Input label="Data final" type="date" min={draft.startsOn} value={draft.endsOn} onChange={e=>onChange({...draft,endsOn:e.target.value})}/>:<>
   <Select label="Periodicidade" value={draft.periodMonths} options={choices} onChange={e=>{const months=e.target.value;onChange({...draft,periodMonths:months,expiresOn:months==='manual'?draft.expiresOn:expiryFromMonths(draft.startsOn,months)});}}/>
   <Input label={selectedTraining&&'internal' in selectedTraining?'Próxima revisão (controle interno)':'Validade / próxima renovação'} type="date" min={draft.startsOn} value={draft.expiresOn} onChange={e=>onChange({...draft,periodMonths:'manual',expiresOn:e.target.value})}/>
   <small className="hr-workspace__edit-wide ui-muted">{draft.kind==='aso'?'Padrão interno anual. Ajuste conforme PCMSO e orientação médica. Use a admissão apenas se coincidir com a emissão real do ASO.':selectedTraining&&'internal' in selectedTraining?'Revisão anual sugerida para controle interno, não prazo fixo legal. Ajuste conforme o PGR, riscos, atividade e exigências aplicáveis. Revise também quando houver mudanças relevantes.':'Prazo de referência do treinamento selecionado. Confira o certificado, requisitos da atividade e reciclagens eventuais. Use a admissão apenas se coincidir com a realização.'}</small>
  </>}
  </>}
  <Input label={notApplicable?'Justificativa':'Observações'} value={draft.notes} onChange={e=>onChange({...draft,notes:e.target.value})}/>
  {feedback&&<p role="alert" className="hr-workspace__edit-wide">{feedback}</p>}
 </div>;
}
