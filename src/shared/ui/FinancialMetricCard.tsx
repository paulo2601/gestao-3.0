import type {LucideIcon} from 'lucide-react';
import type {ReactNode} from 'react';
import './financial-metric-card.css';

export type FinancialMetricTone='green'|'red'|'blue'|'orange'|'neutral';
export function FinancialMetricCard({label,value,icon:Icon,tone='neutral'}:{label:string;value:ReactNode;icon:LucideIcon;tone?:FinancialMetricTone}){
 return <div className={'financial-metric-card financial-metric-card--'+tone}>
  <Icon className="financial-metric-card__icon" size={23} aria-hidden="true"/>
  <span className="financial-metric-card__label">{label}</span>
  <strong className="financial-metric-card__value">{value}</strong>
 </div>;
}
export const financialBalanceTone=(value:number):FinancialMetricTone=>value<0?'red':value>0?'green':'neutral';
