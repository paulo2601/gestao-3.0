import {useScreenRefreshRevision} from '../../../shared/ui/screenRefresh';
import { useEffect, useMemo, useState } from 'react';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import type { BankInstitution } from '../../finance/domain/accounts';
import { getFinanceRepositories } from '../../finance/infrastructure/createFinanceRepositories';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';

export interface HomeEntry { tenantId:string; companyId:string; installmentId:string; sourceKind:'financial_installment'|'card_statement'|'financial_recurrence_forecast'; entryType:'income'|'expense'; description:string; counterpartyName:string|null; installmentNumber:number; installmentCount:number; dueDate:string; amount:number; paymentStatus:string; companyName:string; }
export interface HomeBalanceMovement { movementOn:string; signedAmount:number; }
export interface HomeBudgetLimit { id:string; categoryName:string|null; limitAmount:number; warningPercent:number; consumedAmount:number; remainingAmount:number; consumedPercent:number; }
export interface HomeBudgetItem { companyId:string; companyName:string; costCenterId:string|null; costCenterName:string|null; plannedTotal:number; realizedTotal:number; limitTotal:number; plannedIncome:number; realizedIncome:number; limits:readonly HomeBudgetLimit[]; }
export interface HomeBankAccount { tenantId:string; companyId:string; companyName:string; accountId:string; name:string; bankInstitution:BankInstitution|null; currentBalance:number; sortOrder:number; }
export interface HomeCard { tenantId:string; companyId:string; companyName:string; cardId:string; name:string; creditLimit:number; committedAmount:number; availableLimit:number; sortOrder:number; }
export interface HomeOverviewData { month:string; bankBalance:number; incomePlanned:number; incomeRealized:number; expensePlanned:number; expenseRealized:number; entries:readonly HomeEntry[]; balanceMovements:readonly HomeBalanceMovement[]; budgets:readonly HomeBudgetItem[]; bankAccounts:readonly HomeBankAccount[]; cards:readonly HomeCard[]; }
type HomeOverviewState = {status:'idle'|'loading';data:HomeOverviewData|null;errorMessage:null}|{status:'ready';data:HomeOverviewData;errorMessage:null}|{status:'error';data:HomeOverviewData|null;errorMessage:string};
const HOME_CACHE_KEY='gestao-home-overview-v5';
function readHomeCache(companyKey:string):HomeOverviewData|null{try{const raw=localStorage.getItem(HOME_CACHE_KEY);if(!raw)return null;const parsed=JSON.parse(raw) as {companyKey:string;savedAt?:number;data:HomeOverviewData};return parsed.companyKey===companyKey?parsed.data:null;}catch{return null;}}
function writeHomeCache(companyKey:string,data:HomeOverviewData){try{localStorage.setItem(HOME_CACHE_KEY,JSON.stringify({companyKey,data,savedAt:Date.now()}));}catch{/* cache é apenas aceleração visual */}}
type PlanningRow = { item_key:string; source_kind:'financial_installment'|'card_statement'|'financial_recurrence_forecast'; entry_type:'income'|'expense'; description:string; counterparty_name:string|null; installment_number:number; installment_count:number; due_date:string; amount:number|string; payment_status:string; };
function currentMonthStart(){const now=new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;}
function isoDate(value:Date){return `${value.getFullYear()}-${String(value.getMonth()+1).padStart(2,'0')}-${String(value.getDate()).padStart(2,'0')}`;}
function companyName(company:CompanySummary){return company.tradeName??company.legalName;}
function cardDisplayName(name:string){return name.replace(/^\s*HISTÓRICO\s*[·•-]\s*/i,'').trim();}
function normalizeLabel(value:string){return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();}
function isPersonalCompany(label:string){return normalizeLabel(label)==='PESSOAL';}
function isPersonalBalanceAccount(name:string){const normalized=normalizeLabel(name);return normalized==='NUBANK PESSOAL'||normalized==='DINHEIRO';}

export function useHomeOverview(companies:readonly CompanySummary[],refreshToken=0):HomeOverviewState{
 const screenRevision=useScreenRefreshRevision();
 const finance=useMemo(()=>getFinanceRepositories(),[]); const supabase=useMemo(()=>getSupabaseClient(),[]); const companyKey=companies.map(c=>c.id).sort().join(','); const companySnapshot=JSON.stringify(companies); const stableCompanies=useMemo<readonly CompanySummary[]>(()=>JSON.parse(companySnapshot) as CompanySummary[],[companySnapshot]);
 const [state,setState]=useState<HomeOverviewState>(()=>{const cached=readHomeCache(companyKey);return cached?{status:'ready',data:cached,errorMessage:null}:{status:'idle',data:null,errorMessage:null};});
 useEffect(()=>{
  if(stableCompanies.length===0){setState({status:'idle',data:null,errorMessage:null});return;}
  let cancelled=false; const month=currentMonthStart(); const movementTo=new Date(); const movementFrom=new Date(); movementFrom.setDate(movementTo.getDate()-364);
  setState(previous=>({status:'loading',data:previous.data,errorMessage:null}));
  const balanceRequests=new Map(stableCompanies.map(company=>[company.id,finance.accounts.listBalances({tenantId:company.tenantId,companyId:company.id})]));
  // Atualize os saldos independentemente das consultas pesadas de RH,
  // planejamento e gráficos. Não espere o dashboard completo para refletir
  // pagamentos, transferências e recebimentos.
  void Promise.all(stableCompanies.map(async company => {
    const balances = await balanceRequests.get(company.id)!;
    return {company,balances};
  })).then(results => {
    if(cancelled)return;
    setState(previous => {
      if(!previous.data)return previous;
      const bankAccounts:HomeBankAccount[]=[];
      let bankBalance=0;
      results.forEach(({company,balances})=>{
        const label=companyName(company);
        balances.filter(i=>i.status==='active'&&i.includeInDashboard&&(!isPersonalCompany(label)||isPersonalBalanceAccount(i.name))).forEach(i=>{
          bankBalance+=i.currentBalance;
          bankAccounts.push({tenantId:company.tenantId,companyId:company.id,companyName:label,accountId:i.accountId,name:i.name,bankInstitution:i.bankInstitution,currentBalance:i.currentBalance,sortOrder:i.sortOrder});
        });
      });
      bankAccounts.sort((a,b)=>a.tenantId.localeCompare(b.tenantId)||a.sortOrder-b.sortOrder||a.name.localeCompare(b.name));
      return {...previous,data:{...previous.data,bankBalance,bankAccounts}};
    });
  }).catch(()=>{ /* O carregamento completo continua sendo a alternativa. */ });
  void Promise.all(stableCompanies.map(async company=>{const scope={tenantId:company.tenantId,companyId:company.id}; const [summary,balances,movements,cardLimits,planningResult]=await Promise.all([
   finance.monthly.summarize({...scope,competenceFrom:month,competenceTo:month}),
   balanceRequests.get(company.id)!,
   finance.accounts.listMovements(scope,isoDate(movementFrom),isoDate(movementTo)),
   finance.cards.listLimits(scope),
   supabase.from('finance_planning_items').select('item_key,source_kind,entry_type,description,counterparty_name,installment_number,installment_count,due_date,amount,payment_status').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).order('due_date').returns<PlanningRow[]>()
  ]);
   if(planningResult.error)throw planningResult.error;
   return {company,summary,balances,movements,cardLimits,planning:planningResult.data??[]};}))
  .then(results=>{if(cancelled)return; let bankBalance=0,incomePlanned=0,incomeRealized=0,expensePlanned=0,expenseRealized=0; const entries:HomeEntry[]=[],balanceMovements:HomeBalanceMovement[]=[],bankAccounts:HomeBankAccount[]=[],cards:HomeCard[]=[];
   results.forEach(({company,summary,balances,movements,cardLimits,planning})=>{const label=companyName(company); const dashboardAccounts=balances.filter(i=>i.status==='active'&&i.includeInDashboard&&(!isPersonalCompany(label)||isPersonalBalanceAccount(i.name))); const ids=new Set(dashboardAccounts.map(i=>i.accountId));
    bankBalance+=dashboardAccounts.reduce((t,i)=>t+i.currentBalance,0); dashboardAccounts.forEach(i=>bankAccounts.push({tenantId:company.tenantId,companyId:company.id,companyName:label,accountId:i.accountId,name:i.name,bankInstitution:i.bankInstitution,currentBalance:i.currentBalance,sortOrder:i.sortOrder}));
    cardLimits.forEach(i=>cards.push({tenantId:company.tenantId,companyId:company.id,companyName:label,cardId:i.cardId,name:cardDisplayName(i.name),creditLimit:i.creditLimit,committedAmount:i.committedAmount,availableLimit:i.availableLimit,sortOrder:i.sortOrder}));
    movements.filter(i=>ids.has(i.accountId)).forEach(i=>balanceMovements.push({movementOn:i.movementOn,signedAmount:i.direction==='inflow'?i.amount:-i.amount}));
    summary.forEach(i=>{if(i.entryType==='income'){incomePlanned+=i.plannedAmount;incomeRealized+=i.realizedAmount;}else{expensePlanned+=i.plannedAmount;expenseRealized+=i.realizedAmount;}});
    planning.forEach(i=>entries.push({tenantId:company.tenantId,companyId:company.id,installmentId:i.item_key,sourceKind:i.source_kind,entryType:i.entry_type,description:i.description,counterpartyName:i.counterparty_name,installmentNumber:i.installment_number,installmentCount:i.installment_count,dueDate:i.due_date,amount:Number(i.amount),paymentStatus:i.payment_status,companyName:label}));
   });
   entries.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.description.localeCompare(b.description)); bankAccounts.sort((a,b)=>a.tenantId.localeCompare(b.tenantId)||a.sortOrder-b.sortOrder||a.name.localeCompare(b.name)); cards.sort((a,b)=>a.tenantId.localeCompare(b.tenantId)||a.sortOrder-b.sortOrder||a.name.localeCompare(b.name));
   const nextData={month,bankBalance,incomePlanned,incomeRealized,expensePlanned,expenseRealized,entries,balanceMovements,budgets:[],bankAccounts,cards}; writeHomeCache(companyKey,nextData); setState({status:'ready',data:nextData,errorMessage:null});
  }).catch((error:unknown)=>{if(cancelled)return;console.error('Falha ao consultar painel financeiro',error);setState(previous=>({status:'error',data:previous.data??readHomeCache(companyKey),errorMessage:'Não foi possível atualizar todos os dados financeiros. Tente novamente pelo botão Atualizar.'}));});
  return()=>{cancelled=true;};
 },[finance,supabase,companyKey,refreshToken,stableCompanies,screenRevision]); return state;
}
