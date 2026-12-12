import type { CompanySummary } from '../../platform/domain/AccessContext';
export type FlowType='income'|'expense';
export type Treatment='operational_cost'|'tax_cost'|'retention';
export type CategoryRow={id:string;name:string;kind:'income'|'expense'|'both';status:string};
export type CostCenterRow={id:string;name:string;status:string};
export type PlanRow={id:string;category_id:string|null;cost_center_id:string|null;planned_amount:number|string;flow_type:FlowType;notes:string|null;competence_month?:string};
export type LimitRow={id:string;category_id:string|null;cost_center_id:string|null;limit_amount:number|string;warning_percent:number|string;notes:string|null;status:string;competence_month?:string};
export type ControlRow={category_id:string|null;cost_center_id:string|null;competence_month?:string;planned_income:number|string;planned_expense:number|string;actual_income:number|string;actual_expense:number|string};
export type AnnualPlanRow={id:string;category_id:string|null;cost_center_id:string|null;budget_year:number;flow_type:FlowType;annual_amount:number|string;start_month:number;notes:string|null};
export type TreatmentRow={id:string;category_id:string;cost_center_id:string|null;budget_year:number;treatment:Treatment};
export type ItemDraft={id:string|null;source:'plan'|'limit';flowType:FlowType;categoryId:string;costCenterId:string;amount:string;notes:string;treatment:Treatment};
export type CategoryDraft={id:string|null;name:string;kind:'income'|'expense'|'both'};
export type BudgetListRow={id:string|null;source:'plan'|'limit';categoryId:string|null;costCenterId:string|null;planned:number;actual:number;treatment:Treatment};
export type AnnualDraft={annualAmount:string;startMonth:number};
export const currency=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
export const currentMonth=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;};
export const scopeKey=(categoryId:string|null,costCenterId:string|null)=>`${categoryId}:${costCenterId}`;
export const monthDate=(y:number,m:number)=>`${y}-${String(m).padStart(2,'0')}-01`;
export function companyLabel(company:CompanySummary){const raw=`${company.tradeName??''} ${company.legalName}`.toLocaleUpperCase('pt-BR');if(raw.includes('SARTORI'))return'Sartori';if(raw.includes('PESSOAL'))return'Pessoal';if(raw.includes('BLAZE'))return'Blaze';if(raw.includes('ADMIN'))return'Admin';if(raw.includes('PR-HIST')||/(^|\s)PR(\s|$)/.test(raw))return'PR';if(raw.includes('CR-HIST')||/(^|\s)CR(\s|$)/.test(raw))return'CR';return company.tradeName??company.legalName;}
export function errorMessage(e:unknown){return e instanceof Error?e.message:'Falha';}

export const monthOptions='Janeiro Fevereiro Março Abril Maio Junho Julho Agosto Setembro Outubro Novembro Dezembro'.split(' ').map((label,index)=>({value:String(index+1),label}));
export function buildAnnualMonthlySummary(budgetYear:number,scopedYearControl:readonly ControlRow[]){return Array.from({length:12},(_,index)=>{const month=index+1;const monthKey=monthDate(budgetYear,month);const monthRows=scopedYearControl.filter(row=>row.competence_month===monthKey);const plannedIncome=monthRows.reduce((t,row)=>t+Number(row.planned_income),0);const plannedExpense=monthRows.reduce((t,row)=>t+Number(row.planned_expense),0);const actualIncome=monthRows.reduce((t,row)=>t+Number(row.actual_income),0);const actualExpense=monthRows.reduce((t,row)=>t+Number(row.actual_expense),0);return{month,label:monthOptions[index]?.label??String(month),plannedIncome,plannedExpense,actualIncome,actualExpense};});}
export function buildAnnualDrafts(annualPlans:readonly AnnualPlanRow[],isPersonal:boolean,control:readonly ControlRow[],competence:string,selectedMonth:number){const next:Record<string,AnnualDraft>={};for(const row of annualPlans){const key=`${row.flow_type}:${scopeKey(row.category_id,row.cost_center_id)}`;if(isPersonal){const current=control.find(item=>item.competence_month===`${competence}-01`&&item.category_id===row.category_id&&(item.cost_center_id??'')===(row.cost_center_id??''));const monthly=row.flow_type==='income'?Number(current?.planned_income??0):Number(current?.planned_expense??0);next[key]={annualAmount:String(monthly||Number(row.annual_amount)),startMonth:Math.max(selectedMonth,Number(row.start_month)||selectedMonth)};}else next[key]={annualAmount:String(Number(row.annual_amount)),startMonth:Number(row.start_month)||1};}return next;}
