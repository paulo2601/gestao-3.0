import { FileText, Layers3, PieChart, ChartNoAxesCombined } from 'lucide-react';
import type { EngineeringContractSummary } from '../domain/overview';

const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
interface Props{contract:EngineeringContractSummary;onNavigate:(section:'medicao'|'saldos')=>void;}

export function EngineeringContractSummaryDashboard({contract}:Props){
  const progress=Math.max(0,Math.min(100,contract.measuredPercent));
  const remaining=Math.max(0,100-progress);
  return <div className="engineering-summary-dashboard engineering-summary-dashboard--approved">
    <div className="engineering-summary-dashboard__kpis">
      <article><span className="engineering-summary-dashboard__kpi-icon" aria-hidden="true"><FileText size={23}/></span><div><small>Contrato atualizado</small><strong>{currency.format(contract.updatedContractValue)}</strong><p>Valor vigente do contrato</p></div></article>
      <article><span className="engineering-summary-dashboard__kpi-icon engineering-summary-dashboard__kpi-icon--positive" aria-hidden="true"><Layers3 size={23}/></span><div><small>Medido contratual</small><strong className="engineering-positive">{currency.format(contract.measuredNet)}</strong><p>{progress.toFixed(1)}% executado</p></div></article>
      <article><span className="engineering-summary-dashboard__kpi-icon engineering-summary-dashboard__kpi-icon--balance" aria-hidden="true"><PieChart size={23}/></span><div><small>Saldo a executar</small><strong className="engineering-danger">{currency.format(contract.grossBalance)}</strong><p>{remaining.toFixed(1)}% restante</p></div></article>
    </div>
    <div className="engineering-summary-dashboard__charts">
      <section className="engineering-summary-dashboard__panel engineering-summary-dashboard__evolution">
        <h3><ChartNoAxesCombined size={20} aria-hidden="true"/> Evolução física do contrato</h3>
        <p className="engineering-summary-dashboard__intro">Acompanhe o percentual físico executado com base nas medições.</p>
        <div className="engineering-summary-dashboard__progress"><progress className="engineering-summary-dashboard__native-progress" max={100} value={progress} aria-label="Percentual físico executado"/></div>
        <div className="engineering-summary-dashboard__progress-label"><strong>{progress.toFixed(1)}%</strong><span>{remaining.toFixed(1)}% restante</span></div>
        <div className="engineering-summary-dashboard__evolution-stats"><div><small>Planejado</small><strong>100,0%</strong><span>Contrato total</span></div><div><small>Executado</small><strong>{progress.toFixed(1)}%</strong><span>Medições realizadas</span></div><div><small>Restante</small><strong>{remaining.toFixed(1)}%</strong><span>A executar</span></div></div>
      </section>
      <section className="engineering-summary-dashboard__panel engineering-summary-dashboard__distribution-panel">
        <h3><PieChart size={20} aria-hidden="true"/> Distribuição do contrato</h3>
        <p className="engineering-summary-dashboard__intro">Visualização do valor medido e saldo contratual.</p>
        <div className="engineering-summary-dashboard__distribution">
          <div className="engineering-summary-dashboard__donut engineering-summary-dashboard__donut--large engineering-summary-dashboard__donut--svg"><svg viewBox="0 0 100 100" className="engineering-summary-dashboard__donut-chart" aria-hidden="true"><circle cx="50" cy="50" r="43" className="engineering-summary-dashboard__donut-track"/><circle cx="50" cy="50" r="43" className="engineering-summary-dashboard__donut-fill" pathLength={100} strokeDasharray={`${progress} ${100-progress}`}/></svg><div><strong>{currency.format(contract.updatedContractValue)}</strong><span>Total do contrato</span><b>100%</b></div></div>
          <div className="engineering-summary-dashboard__legend engineering-summary-dashboard__legend--cards"><p><i className="is-measured"/>Medido <strong>{currency.format(contract.measuredNet)}</strong><span>{progress.toFixed(1)}%</span></p><p><i/>Saldo <strong>{currency.format(contract.grossBalance)}</strong><span>{remaining.toFixed(1)}%</span></p></div>
        </div>
      </section>
    </div>
  </div>;
}
