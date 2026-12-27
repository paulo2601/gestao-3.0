import { useScreenRefreshRevision } from '../../../shared/ui/screenRefresh';
import { useEffect,useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { Feedback,LoadingState } from '../../../shared/ui/Feedback';
import { loadFinalizedFiscalMeasurements } from '../infrastructure/EngineeringContractModalRepository';
import { isFinalizedMeasurement,totalFiscalMeasurements,type FiscalMeasurement } from '../domain/fiscalMeasurements';

const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const labels:Record<string,string>={draft:'Rascunho',approved:'Aprovado',closed:'Fechado',cancelled:'Cancelado'};
function monthLabel(value:string){if(!value)return'—';const [y,m]=value.slice(0,7).split('-');return m&&y?`${m}/${y}`:value;}
interface Row{id:string;measurementNumber:string;competence:string;status:string}
interface Props{rows:Row[];totalCount:number;scope:{tenantId:string;companyId:string};contractId:string;refreshKey:unknown;toolbar:React.ReactNode;onReview:()=>void}
export function EngineeringTaxPanel({rows,totalCount,scope,contractId,refreshKey,toolbar,onReview}:Props){
 const screenRevision=useScreenRefreshRevision();
 const {tenantId,companyId}=scope;
 const [records,setRecords]=useState<Map<string,FiscalMeasurement>|null>(null);
 const [error,setError]=useState('');
 useEffect(()=>{
  let alive=true;setRecords(null);setError('');
  void loadFinalizedFiscalMeasurements({tenantId,companyId},contractId).then(value=>{if(alive)setRecords(value);}).catch((cause:unknown)=>{if(alive)setError(cause instanceof Error?cause.message:'Não foi possível consultar as retenções registradas.');});
  return ()=>{alive=false;};
 },[tenantId,companyId,contractId,refreshKey,screenRevision]);
 if(error)return <>{toolbar}<Feedback tone="danger" title="Retenções indisponíveis" message={error}/></>;
 if(!records)return <>{toolbar}<LoadingState label="Conferindo medições fechadas…"/></>;
 const finalized=rows.filter(item=>isFinalizedMeasurement(item.status)&&records.has(item.id));
 const fiscalRows=finalized.flatMap(item=>{const record=records.get(item.id);return record?[record]:[];});
 const totals=totalFiscalMeasurements(fiscalRows);
 return <>{toolbar}<div className="engineering-tax-summary">
  <div className="engineering-tax-summary__card engineering-tax-summary__card--records"><span className="engineering-tax-summary__icon">▤</span><span className="engineering-tax-summary__copy"><small>Medições fechadas</small><strong>{finalized.length}{finalized.length!==totalCount?` / ${totalCount}`:''}</strong><em>Fechadas ou aprovadas</em></span></div>
  <div className="engineering-tax-summary__card engineering-tax-summary__card--inss"><span className="engineering-tax-summary__icon">◇</span><span className="engineering-tax-summary__copy"><small>INSS retido</small><strong>{currency.format(totals.inss/100)}</strong><em>Valores registrados no fechamento</em></span></div>
  <div className="engineering-tax-summary__card engineering-tax-summary__card--iss"><span className="engineering-tax-summary__icon">▧</span><span className="engineering-tax-summary__copy"><small>ISS retido</small><strong>{currency.format(totals.iss/100)}</strong><em>Valores registrados no fechamento</em></span></div>
  <div className="engineering-tax-summary__card engineering-tax-summary__card--rt"><span className="engineering-tax-summary__icon">%</span><span className="engineering-tax-summary__copy"><small>Retenção técnica</small><strong>{currency.format(totals.rt/100)}</strong><em>Valores registrados no fechamento</em></span></div>
 </div><p className="ui-muted">Base bruta das medições filtradas: <strong>{currency.format(totals.gross/100)}</strong> · Inclui serviços fora do contrato. Rascunhos não entram neste total.</p><div className="engineering-sheet__table-wrap"><table className="engineering-sheet__table"><thead><tr><th>Competência</th><th>Nº medição</th><th>Medido bruto</th><th>INSS</th><th>ISS</th><th>Retenção</th><th>Status</th><th>Ações</th></tr></thead><tbody>{finalized.map(item=>{const value=records.get(item.id);if(!value)return null;return <tr key={item.id}><td><strong>{monthLabel(item.competence)}</strong></td><td>{item.measurementNumber||'—'}</td><td>{currency.format(value.gross)}</td><td>{currency.format(value.inss)}</td><td>{currency.format(value.iss)}</td><td>{currency.format(value.rt)}</td><td><span className={`engineering-status engineering-status--${item.status}`}>{labels[item.status]??item.status}</span></td><td><Button size="sm" variant="tertiary" onClick={onReview}>Revisar</Button></td></tr>})}</tbody></table>{finalized.length===0&&<div className="engineering-sheet__empty">Nenhuma medição fechada ou aprovada no filtro.</div>}</div></>;
}