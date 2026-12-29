import { useEffect, useMemo, useRef, useState } from 'react';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import type { FinancialAccountMovement } from '../domain/accounts';
import type { FinancialEntryListItem } from '../domain/entries';
import type { FinancialAccountType, FinancialBankInstitution, RegistryStatus } from '../domain/registries';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import {Wallet,ArrowDownLeft,ArrowUpRight,ChevronLeft,ChevronRight,Plus,FileSpreadsheet,FileText,Search,List,Pencil,Trash2,ShoppingCart,Utensils,CirclePlus,ShoppingBag,Gift,Fuel,Hammer,Ticket,House,Landmark,Repeat,Shirt,Heart,Tag,ArrowLeftRight} from 'lucide-react';
import personalStatementStyles from './personal-statement-approved.css?raw';
import {personalCardLogo} from './personalCardLogos';
import {cardCategoryTone,normalizeCardSearch} from './cardCategoryTone';
declare const __GESTAO_APP_VARIANT__: 'primary' | 'secondary';
const PERSONAL_APP=__GESTAO_APP_VARIANT__==='secondary';
import { Dialog } from '../../../shared/ui/Dialog';
import { EmptyState, Feedback, LoadingState } from '../../../shared/ui/Feedback';
import { Input } from '../../../shared/ui/Input';
import { PageHeader } from '../../../shared/ui/PageHeader';
import { Select } from '../../../shared/ui/Select';
import { SortableHandle } from '../../../shared/ui/SortableHandle';
import { Tabs } from '../../../shared/ui/Tabs';
import { getFinanceRepositories } from '../infrastructure/createFinanceRepositories';
import { useFinanceOperations } from './useFinanceOperations';
import { useFinanceOverview } from './useFinanceOverview';
import { useBankBalances } from './useBankBalances';
import { QuickEntryDialog } from './QuickEntryDialog';
import {bankStatementFile,downloadBankStatement} from './bankStatementReport';
import {statementRange,statementRangeLabel,statementToday,type StatementPeriodMode,type StatementRange} from './bankStatementPeriod';
import './finance.css';
import './banks-page.css';
import './statement-view.css';
import '../../home/ui/bank-brand.css';
import { BankLogo } from '../../home/ui/BankLogo';

interface BanksPageProps { company: CompanySummary; companies?: readonly CompanySummary[]; showHeader?: boolean; }
type DialogKind = 'account' | 'accountDelete' | 'transfer' | 'plan' | 'extract' | 'movementEdit' | 'movementDelete' | null;
type ExtractTab = 'realized' | 'forecast';
type MovementFilter = 'all' | 'inflow' | 'outflow';
type BankTone = 'itau' | 'nubank' | 'inter' | 'santander' | 'caixa' | 'sicoob' | 'bradesco' | 'bb' | 'sicredi' | 'c6' | 'mercadopago' | 'generic';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const bankInstitutionOptions = [
  { value: '', label: 'Selecione…' },
  { value: 'itau', label: 'Itaú' }, { value: 'nubank', label: 'Nubank' }, { value: 'inter', label: 'Inter' },
  { value: 'santander', label: 'Santander' }, { value: 'caixa', label: 'Caixa' }, { value: 'sicoob', label: 'Sicoob' }, { value: 'mercadopago', label: 'Mercado Pago' },
  { value: 'bradesco', label: 'Bradesco' }, { value: 'bb', label: 'Banco do Brasil' }, { value: 'sicredi', label: 'Sicredi' }, { value: 'c6', label: 'C6 Bank' },
];
function companyName(company: CompanySummary): string { return company.tradeName ?? company.legalName; }
function today(): string { return new Date().toISOString().slice(0, 10); }
function monthKey(date = new Date()): string { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`; }
function monthLabel(value: string): string { const parts = value.split('-'); return `${parts[1] ?? ''}/${parts[0] ?? ''}`; }
function shiftMonth(value: string, delta: number): string { const parts = value.split('-'); const year = Number(parts[0] ?? 0); const month = Number(parts[1] ?? 1); return monthKey(new Date(year, month - 1 + delta, 1)); }
function formatDate(value: string): string { const [year, month, day] = value.split('-'); return `${day}/${month}/${year}`; }
function money(value: string): number { return Number(value.replace(',', '.')); }
function key(prefix: string): string { return `${prefix}:${crypto.randomUUID()}`; }
function bankVisual(value: string | null, fallbackName: string): { tone: BankTone; mark: string; bank: string } {
  const raw = `${value ?? ''} ${fallbackName}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase('pt-BR');
  if (value === 'mercadopago' || raw.includes('MERCADO PAGO')) return { tone: 'mercadopago', mark: 'mercado pago', bank: 'Mercado Pago' };
  if (raw.includes('NUBANK')) return { tone: 'nubank', mark: 'nu', bank: 'Nubank' };
  if (raw.includes('ITAU')) return { tone: 'itau', mark: 'itaú', bank: 'Itaú' };
  if (raw.includes('INTER')) return { tone: 'inter', mark: 'inter', bank: 'Inter' };
  if (raw.includes('SANTANDER')) return { tone: 'santander', mark: 'Santander', bank: 'Santander' };
  if (raw.includes('CAIXA')) return { tone: 'caixa', mark: 'CAIXA', bank: 'Caixa' };
  if (raw.includes('SICOOB')) return { tone: 'sicoob', mark: 'SICOOB', bank: 'Sicoob' };
  if (raw.includes('BRADESCO')) return { tone: 'bradesco', mark: 'bradesco', bank: 'Bradesco' };
  if (raw.includes('BANCO DO BRASIL') || /(^|\s)BB(\s|$)/.test(raw)) return { tone: 'bb', mark: 'BB', bank: 'Banco do Brasil' };
  if (raw.includes('SICREDI')) return { tone: 'sicredi', mark: 'Sicredi', bank: 'Sicredi' };
  if (raw.includes('C6')) return { tone: 'c6', mark: 'C6', bank: 'C6 Bank' };
  return { tone: 'generic', mark: '', bank: 'Banco' };
}

const personalBankStyles=`
@media screen{
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .statement-view__hero{grid-template-rows:auto}
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .statement-view__hero>.statement-view__identity{grid-row:1}
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .statement-view__hero>.statement-metric{min-height:62px;grid-template-rows:auto auto;align-content:center}
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .statement-view__hero>.bank-inflow strong{color:#087548!important}
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .statement-view__hero>.bank-outflow strong{color:#b91c1c!important}
 .personal-bank-statement .personal-bank-tabs{max-width:360px}
 .personal-bank-statement .personal-bank-controls{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:8px;align-items:start}
 .personal-bank-statement .bank-statement-period{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px;align-items:center;margin:0;padding:0}
 .personal-bank-statement .bank-statement-period__modes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
 .personal-bank-statement .bank-statement-period__modes>.ui-button{min-height:44px;padding:4px;font-size:.78rem}
 .personal-bank-statement .bank-statement-period__picker{display:grid;grid-template-columns:30px minmax(0,1fr) 30px;align-items:stretch;gap:0;background:#fff;border:1px solid var(--invoice-border);border-radius:9px;min-width:0;min-height:44px}
 .personal-bank-statement .bank-statement-period__picker .ui-field{min-width:0;margin:0;gap:0;display:grid}
 .personal-bank-statement .bank-statement-period__picker .ui-field__label-row{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
 .personal-bank-statement .bank-statement-period__picker .ui-field__control,.personal-bank-statement .bank-statement-period__picker .ui-input,.personal-bank-statement .bank-statement-period__picker>.ui-button{background:transparent!important;border:0!important;box-shadow:none!important;min-width:0;height:100%;color:#172033!important}
 .personal-bank-statement .bank-statement-period__picker>.ui-button{font-size:1.4rem;padding:0}
 .personal-bank-statement .bank-statement-period__custom{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
 .personal-bank-statement .bank-statement-period__label{grid-column:1/-1;font-size:.73rem;color:#526174}
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .personal-bank-controls>.statement-view__filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;padding:0;border:0;background:none;width:100%;min-height:44px}
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .personal-bank-controls>.statement-view__filters>.ui-button{height:44px;min-height:44px;font-size:.78rem}
 .personal-bank-statement .statement-view__row[data-category-tone="transfer"]{--category-accent:#2563eb}
 .personal-bank-statement .statement-view__row[data-category-tone="inflow"]{--category-accent:#16a34a}
 .personal-bank-statement .statement-view__row[data-category-tone="outflow"]{--category-accent:#dc2626}
}
@media screen and (min-width:1000px){
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-movements .statement-view__table-head,.ui-dialog[data-variant="personal-card-statement"] .personal-bank-movements .statement-view__row{grid-template-columns:88px minmax(0,1.8fr) minmax(0,1.15fr) minmax(0,1.15fr) minmax(80px,.75fr) minmax(110px,.9fr) 70px!important}
}
@media screen and (max-width:999px){
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .statement-view__hero>.statement-metric{grid-row:2}
 .personal-bank-statement .personal-bank-controls{grid-template-columns:minmax(0,1fr)}
}

@media screen{
 .personal-bank-statement .personal-bank-unified-toolbar{display:grid;grid-template-columns:minmax(0,1fr);gap:6px;align-items:start}
 .personal-bank-statement .personal-bank-unified-toolbar .personal-bank-tabs{max-width:none;min-width:0}
 .personal-bank-statement .personal-bank-tabs .ui-tabs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;padding:0;margin:0;min-width:0}
 .personal-bank-statement .personal-bank-tabs .ui-tab{min-width:0;min-height:40px;padding:5px 7px;font-size:.78rem;border-radius:8px;justify-content:center}
 .personal-bank-statement .personal-bank-tabs .ui-tab__label{white-space:nowrap}
 .personal-bank-statement .bank-statement-period__modes>.ui-button,.personal-bank-statement .bank-statement-period__picker{min-height:40px}
 .ui-dialog[data-variant="personal-card-statement"] .personal-bank-statement .personal-bank-controls>.statement-view__filters>.ui-button{height:40px;min-height:40px}
 .personal-bank-statement .bank-statement-period__label{margin:0;font-size:.7rem;line-height:1.15}
}
@media screen and (min-width:1080px){
 .personal-bank-statement .personal-bank-unified-toolbar{grid-template-columns:minmax(150px,1.15fr) minmax(0,5fr);gap:8px}
 .personal-bank-statement .personal-bank-controls{grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);gap:8px}
 .personal-bank-statement .bank-statement-period{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:6px}
 .personal-bank-statement .bank-statement-period__modes>.ui-button{padding:4px 2px}
 .personal-bank-statement .bank-statement-period__custom{min-width:0}
 .personal-bank-statement .bank-statement-period__custom .ui-input{min-width:0;width:100%;font-size:.73rem;padding:3px}
 .personal-bank-statement .bank-statement-period__custom .ui-field{min-width:0;margin:0}
}
@media screen and (max-width:560px){
 .personal-bank-statement .bank-statement-period{grid-template-columns:minmax(0,1fr)}
 .personal-bank-statement .bank-statement-period__label{grid-column:1}
 .personal-bank-statement .personal-bank-tabs{max-width:none}
}
`;

export function BanksPage({ company, companies = [company], showHeader = true }: BanksPageProps) {
  const availableCompanies = useMemo(() => [...new Map(companies.map((item) => [item.id, item])).values()], [companies]);
  const scope = useMemo(() => ({ tenantId: company.tenantId, companyId: company.id }), [company.id, company.tenantId]);
  const repositories = useMemo(() => getFinanceRepositories(), []);
  const [refreshToken, setRefreshToken] = useState(0);
  const currentDate=statementToday();
  const currentMonth=currentDate.slice(0,7),currentYear=currentDate.slice(0,4);
  const [periodMode,setPeriodMode]=useState<StatementPeriodMode>('month');
  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [selectedYear,setSelectedYear]=useState(currentYear);
  const [customRange,setCustomRange]=useState<StatementRange>({start:currentMonth+'-01',end:currentDate});
  const selectedRange=statementRange(periodMode,selectedMonth,selectedYear,customRange,currentDate);
  const rangeStart=selectedRange?.start??'',rangeEnd=selectedRange?.end??'';
  const rangeLabel=selectedRange?statementRangeLabel(selectedRange):'Período inválido';
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [menuAccountId, setMenuAccountId] = useState<string | null>(null);
  const [extractTab, setExtractTab] = useState<ExtractTab>('realized');
  const [movementFilter, setMovementFilter] = useState<MovementFilter>('all');
  const [movementSearch,setMovementSearch]=useState('');
  const [settlementLinks,setSettlementLinks]=useState<ReadonlyMap<string,string>>(new Map());
  const [paymentResponsibles,setPaymentResponsibles]=useState<ReadonlyMap<string,string>>(new Map());
  const [movementResponsibleLoading,setMovementResponsibleLoading]=useState(false);
  const originalMovementResponsible=useRef('');
  const responsibleRequest=useRef(0);
  const [movements, setMovements] = useState<readonly FinancialAccountMovement[]>([]);
  const [loadedMovementKey,setLoadedMovementKey]=useState('');
  const movementKey=[scope.tenantId,scope.companyId,selectedAccountId,rangeStart,rangeEnd,refreshToken].join('|');
  const movementsLoading=!!selectedRange&&loadedMovementKey!==movementKey;
  const [movementsError, setMovementsError] = useState<string | null>(null);
  const [quickEntryAccountId, setQuickEntryAccountId] = useState<string | null>(null);
  const [selectedMovement, setSelectedMovement] = useState<FinancialAccountMovement | null>(null);
  const [movementForm, setMovementForm] = useState({ date: '', description: '', amount: '', accountId: '', costCenterId: '' });
  const [movementSaving,setMovementSaving]=useState(false);
  const [movementSaveError,setMovementSaveError]=useState<string|null>(null);
  const canMoveSettlement=__GESTAO_APP_VARIANT__==='secondary'&&selectedMovement?.sourceType==='settlement'&&['inflow','outflow'].includes(selectedMovement.direction);
  const changingSettlementAccount=canMoveSettlement&&movementForm.accountId!==selectedMovement?.accountId;
  const [orderError, setOrderError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogKind>(() => new URLSearchParams(window.location.search).get('action') === 'transfer' ? 'transfer' : null);
  const extractHistoryRef = useRef(false);
  const [accountSaveError, setAccountSaveError] = useState<string | null>(null);
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountForm, setAccountForm] = useState({ id: '', companyId: company.id, sourceCompanyId: company.id, name: '', accountType: 'bank' as FinancialAccountType, bankInstitution: '' as FinancialBankInstitution | '', openingBalance: '0', status: 'active' as RegistryStatus });
  const [transferForm, setTransferForm] = useState({ fromAccountId: '', toAccountId: '', transferOn: today(), amount: '', notes: '', costCenterId: '' });
  const [transferError,setTransferError]=useState<string|null>(null);
  const transferKey=useRef('');
  const [planForm, setPlanForm] = useState({ entryId: '', plannedAccountId: '' });
  const overview = useFinanceOverview(scope, refreshToken);
  const bankBalances = useBankBalances(scope, refreshToken);
  const operations = useFinanceOperations(scope);
  const references = operations.state.references;

  useEffect(()=>{
    if(!PERSONAL_APP||dialog!=='extract'||extractTab!=='realized')return;
    let cancelled=false;
    const ids=[...new Set(movements.filter(row=>row.accountId===selectedAccountId&&row.sourceType==='settlement').map(row=>row.sourceId))];
    setSettlementLinks(new Map());setPaymentResponsibles(new Map());
    async function loadLinks(){
      const links=new Map<string,string>();
      const people=new Map<string,string>();
      for(let i=0;i<ids.length;i+=100){
        const {data,error}=await getSupabaseClient().from('financial_settlements').select('id,installment_id,cost_center_id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('id',ids.slice(i,i+100)).returns<{id:string;installment_id:string;cost_center_id:string|null}[]>();
        if(error)throw error;
        for(const row of data??[]){links.set(row.id,row.installment_id);if(row.cost_center_id)people.set(row.id,row.cost_center_id);}
      }
      const paymentIds=[...new Set(movements.filter(row=>row.accountId===selectedAccountId&&row.sourceType==='card_statement_payment').map(row=>row.sourceId))];
      for(let i=0;i<paymentIds.length;i+=100){const {data,error}=await getSupabaseClient().from('card_statement_payments').select('id,cost_center_id').eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId).in('id',paymentIds.slice(i,i+100)).returns<{id:string;cost_center_id:string|null}[]>();if(error)throw error;for(const row of data??[])if(row.cost_center_id)people.set(row.id,row.cost_center_id);}
      if(!cancelled){setSettlementLinks(links);setPaymentResponsibles(people);}
    }
    void loadLinks().catch(()=>{ /* Metadata unavailable: keep the financial statement usable. */ });
    return()=>{cancelled=true;};
  },[dialog,extractTab,movements,selectedAccountId,scope]);

  useEffect(() => {
    let cancelled=false;
    if(dialog!=='extract'||extractTab!=='realized'||!selectedAccountId||!rangeStart||!rangeEnd)return;
    setMovementsError(null);setLoadedMovementKey('');
    void repositories.accounts.listMovements(scope,rangeStart,rangeEnd,selectedAccountId)
      .then(items=>{if(!cancelled){setMovements(items);setLoadedMovementKey(movementKey);}})
      .catch(()=>{if(!cancelled){setMovements([]);setMovementsError('Não foi possível carregar o extrato deste período.');setLoadedMovementKey(movementKey);}});
    return()=>{cancelled=true;};
  },[repositories.accounts,scope,dialog,extractTab,selectedAccountId,rangeStart,rangeEnd,movementKey]);

  useEffect(() => { let timer:number|undefined; const refresh = () => { if(timer!==undefined)window.clearTimeout(timer);timer=window.setTimeout(()=>setRefreshToken(value=>value+1),0); }; window.addEventListener('finance-bank-order-changed',refresh);window.addEventListener('finance-data-changed',refresh); const visible=()=>{if(document.visibilityState==='visible')refresh();};window.addEventListener('focus',visible);document.addEventListener('visibilitychange',visible);return()=>{if(timer!==undefined)window.clearTimeout(timer);window.removeEventListener('finance-bank-order-changed',refresh);window.removeEventListener('finance-data-changed',refresh);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);}; }, []);

  useEffect(() => {
    const handlePopState = () => {
      if (!extractHistoryRef.current) return;
      extractHistoryRef.current = false;
      setDialog((current) => current === 'extract' ? null : current);
      setSelectedMovement(null);
      operations.clearFeedback();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [operations]);

  if (!bankBalances.balances) return bankBalances.error ? <EmptyState title="Bancos indisponíveis" message={bankBalances.error} /> : <LoadingState label="Carregando bancos…" />;

  const activeBalances = bankBalances.balances.filter((item) => item.status === 'active').sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  const activeAccounts = (references?.accounts ?? []).filter((item) => item.status === 'active');
  const selectedBalance = activeBalances.find((item) => item.accountId === selectedAccountId) ?? null;
  const effectiveAccountId = selectedBalance?.accountId ?? '';
  const accountMovements = (selectedRange&&!movementsLoading&&!movementsError?movements:[]).filter((item) => item.accountId === effectiveAccountId).sort((a, b) => `${b.movementOn}:${b.id}`.localeCompare(`${a.movementOn}:${a.id}`));
  const entryByInstallment=new Map((overview.data?.entries??[]).map(entry=>[entry.installmentId,entry]));
  const categoryById=new Map((references?.categories??[]).map(category=>[category.id,category.name]));
  const responsibleById=new Map((references?.costCenters??[]).map(person=>[person.id,person.name]));
  const transferById=new Map((references?.transfers??[]).map(item=>[item.id,item]));
  const responsibleOptions=[{value:'',label:'Selecione o responsável'},...(references?.costCenters??[]).filter(person=>person.status==='active'||person.id===movementForm.costCenterId).map(person=>({value:person.id,label:person.name}))];
  function movementMeta(item:FinancialAccountMovement){
    const entry=item.sourceType==='settlement'?entryByInstallment.get(settlementLinks.get(item.sourceId)??''):undefined;
    const category=entry?categoryById.get(entry.categoryId):undefined;
    const transfer=['transfer','financial_transfer'].includes(item.sourceType);
    const label=category??(transfer?'Transferência':item.direction==='inflow'?'Entrada':'Saída');
    return {supplier:entry?.counterpartyName??'—',category:label,responsible:responsibleById.get((transfer?transferById.get(item.sourceId)?.costCenterId:paymentResponsibles.get(item.sourceId)??entry?.costCenterId)??'')??'—',tone:category?cardCategoryTone(category):transfer?'transfer':item.direction,categoryKnown:!!category};
  }
  const filteredMovements = accountMovements.filter((item) => {
    if(movementFilter!=='all'&&item.direction!==movementFilter)return false;
    if(!PERSONAL_APP||!movementSearch.trim())return true;
    const meta=movementMeta(item);
    return normalizeCardSearch([item.description??'',meta.supplier,meta.category,meta.responsible,formatDate(item.movementOn),currency.format(item.amount)].join(' ')).includes(normalizeCardSearch(movementSearch));
  });
  const bankIndex=activeBalances.findIndex(item=>item.accountId===effectiveAccountId);
  const previousBank=bankIndex>0?activeBalances[bankIndex-1]:undefined;
  const nextBank=bankIndex>=0?activeBalances[bankIndex+1]:undefined;
  const selectedBrand=selectedBalance?bankVisual(selectedBalance.bankInstitution,selectedBalance.name):undefined;
  const logo=selectedBrand?personalCardLogo(selectedBrand.tone):undefined;
  function changeBank(accountId:string){setSelectedAccountId(accountId);setMovementSearch('');setLoadedMovementKey('');setMovementsError(null);setSelectedMovement(null);}
  const categoryIcons={market:ShoppingCart,food:Utensils,health:CirclePlus,goods:ShoppingBag,gift:Gift,vehicle:Fuel,materials:Hammer,leisure:Ticket,home:House,loan:Landmark,subscription:Repeat,clothing:Shirt,care:Heart,transfer:ArrowLeftRight,inflow:ArrowDownLeft,outflow:ArrowUpRight};
  const periodInflow = accountMovements.filter((item) => item.direction === 'inflow').reduce((sum, item) => sum + item.amount, 0);
  const periodOutflow = accountMovements.filter((item) => item.direction === 'outflow').reduce((sum, item) => sum + item.amount, 0);
  const balanceByInstallment = new Map((references?.installmentBalances ?? []).map((item) => [item.installmentId, item]));
  const openEntries = (overview.data?.entries ?? []).filter((item) => { const balance = balanceByInstallment.get(item.installmentId); return (balance?.remainingAmount ?? item.amount) > 0 && balance?.financialStatus !== 'paid'; });
  const projectedItems = openEntries.filter((item) => item.plannedAccountId === effectiveAccountId).map((item) => ({ item, remaining: Math.max(0, balanceByInstallment.get(item.installmentId)?.remainingAmount ?? item.amount) })).sort((a, b) => `${a.item.dueDate}:${a.item.installmentId}`.localeCompare(`${b.item.dueDate}:${b.item.installmentId}`));
  const projectedByAccount = new Map(activeBalances.map((account) => [account.accountId, { inflow: 0, outflow: 0 }]));
  openEntries.forEach((item) => { if (!item.plannedAccountId) return; const target = projectedByAccount.get(item.plannedAccountId); if (!target) return; const remaining = Math.max(0, balanceByInstallment.get(item.installmentId)?.remainingAmount ?? item.amount); if (item.entryType === 'income') target.inflow += remaining; else target.outflow += remaining; });
  const selectedProjection = projectedByAccount.get(effectiveAccountId) ?? { inflow: 0, outflow: 0 };
  const selectedExpected = (selectedBalance?.currentBalance ?? 0) + selectedProjection.inflow - selectedProjection.outflow;
  const accountOptions = [{ value: '', label: 'Selecione…' }, ...activeAccounts.map((item) => ({ value: item.id, label: item.name }))];
  const transferAccountOptions=PERSONAL_APP?[{value:'',label:'Selecione…'},...activeAccounts.filter(item=>item.companyId===scope.companyId&&item.tenantId===scope.tenantId).map(item=>({value:item.id,label:item.name}))]:accountOptions;
  const plannedAccountOptions = [{ value: '', label: 'Sem conta prevista' }, ...activeAccounts.map((item) => ({ value: item.id, label: item.name }))];
  const companyOptions = availableCompanies.map((item) => ({ value: item.id, label: companyName(item) }));
  const uniqueOpenEntries = Array.from(new Map(openEntries.map((item) => [item.entryId, item])).values());
  const entryOptions = [{ value: '', label: 'Selecione…' }, ...uniqueOpenEntries.map((item) => ({ value: item.entryId, label: `${item.description} · ${item.entryType === 'income' ? 'Receber' : 'Pagar'}` }))];
  const yearOptions=Array.from({length:Math.max(1,Number(currentYear)-2020+1)},(_,i)=>({value:String(Number(currentYear)-i),label:String(Number(currentYear)-i)}));
  const monthOptions=Array.from({length:Math.max(1,(Number(currentYear)-2020)*12+Number(currentMonth.slice(5)))},(_,index)=>{const value=shiftMonth(currentMonth,-index);return {value,label:monthLabel(value)};});

  function closeDialog() { if (dialog === 'extract' && extractHistoryRef.current) { window.history.back(); return; } if (dialog === 'transfer' && new URLSearchParams(window.location.search).get('action') === 'transfer') { const url = new URL(window.location.href); url.searchParams.delete('action'); window.history.replaceState(window.history.state, '', url); } setDialog(null); setSelectedMovement(null); operations.clearFeedback(); }
  function openExtract(accountId: string) { setMenuAccountId(null); setSelectedAccountId(accountId); setExtractTab('realized'); setMovementFilter('all'); setMovementSearch(''); setPeriodMode('month');setSelectedMonth(currentMonth);setSelectedYear(currentYear);setCustomRange({start:currentMonth+'-01',end:currentDate});setLoadedMovementKey(''); operations.clearFeedback(); if (!extractHistoryRef.current) { window.history.pushState({ ...(window.history.state ?? {}), __gestaoLayer: 'bank-extract' }, '', window.location.href); extractHistoryRef.current = true; } setDialog('extract'); }
  function openNewAccount() { setAccountSaveError(null); setMenuAccountId(null); setAccountForm({ id: '', companyId: company.id, sourceCompanyId: company.id, name: '', accountType: 'bank', bankInstitution: '', openingBalance: '0', status: 'active' }); operations.clearFeedback(); setDialog('account'); }
  function openEditAccount(accountId: string) { setAccountSaveError(null); const account = (references?.accounts ?? []).find((item) => item.id === accountId); if (!account) return; setMenuAccountId(null); setAccountForm({ id: account.id, companyId: account.companyId, sourceCompanyId: account.companyId, name: account.name, accountType: account.accountType, bankInstitution: account.bankInstitution ?? '', openingBalance: String(account.openingBalance), status: account.status }); operations.clearFeedback(); setDialog('account'); }
  function openDeleteAccount(accountId: string) { setMenuAccountId(null); setSelectedAccountId(accountId); operations.clearFeedback(); setDialog('accountDelete'); }
  function openTransfer(accountId = effectiveAccountId) { setMenuAccountId(null); setTransferForm({ fromAccountId: accountId, toAccountId: '', transferOn: today(), amount: '', notes: '', costCenterId: '' }); setTransferError(null);transferKey.current=''; operations.clearFeedback(); setDialog('transfer'); }
  function openPlan(item?: FinancialEntryListItem) { setPlanForm({ entryId: item?.entryId ?? '', plannedAccountId: item?.plannedAccountId ?? effectiveAccountId }); operations.clearFeedback(); setDialog('plan'); }
  async function openMovementEdit(item: FinancialAccountMovement) { const request=++responsibleRequest.current;originalMovementResponsible.current='';setSelectedMovement(item);setMovementSaveError(null);setMovementForm({ date:item.movementOn,description:item.description??'',amount:String(item.amount),accountId:item.accountId,costCenterId:transferById.get(item.sourceId)?.costCenterId??'' });setDialog('movementEdit');if(!PERSONAL_APP)return;setMovementResponsibleLoading(true);try{let person:string|null=null;const db=getSupabaseClient();if(item.sourceType==='settlement'){const s=await db.from('financial_settlements').select('installment_id,cost_center_id').eq('tenant_id',item.tenantId).eq('company_id',item.companyId).eq('id',item.sourceId).single();if(s.error)throw s.error;const i=await db.from('financial_installments').select('entry_id').eq('tenant_id',item.tenantId).eq('company_id',item.companyId).eq('id',s.data.installment_id).single();if(i.error)throw i.error;const e=await db.from('financial_entries').select('cost_center_id').eq('tenant_id',item.tenantId).eq('company_id',item.companyId).eq('id',i.data.entry_id).single();if(e.error)throw e.error;person=s.data.cost_center_id??e.data.cost_center_id;}else if(item.sourceType==='card_statement_payment'){const p=await db.from('card_statement_payments').select('cost_center_id').eq('tenant_id',item.tenantId).eq('company_id',item.companyId).eq('id',item.sourceId).single();if(p.error)throw p.error;person=p.data.cost_center_id;}else if(['transfer','financial_transfer'].includes(item.sourceType)){const t=await db.from('financial_transfers').select('cost_center_id').eq('tenant_id',item.tenantId).eq('company_id',item.companyId).eq('id',item.sourceId).single();if(t.error)throw t.error;person=t.data.cost_center_id;}if(request===responsibleRequest.current){originalMovementResponsible.current=person??'';setMovementForm(current=>({...current,costCenterId:person??''}));}}catch(error){if(request===responsibleRequest.current)setMovementSaveError('Não foi possível carregar o responsável. Volte e tente novamente.');}finally{if(request===responsibleRequest.current)setMovementResponsibleLoading(false);}}
  function openMovementDelete(item: FinancialAccountMovement) { setSelectedMovement(item); setDialog('movementDelete'); }

  async function reorderAccounts(orderedIds: readonly string[]) { try { setOrderError(null); await repositories.accounts.reorder(scope.tenantId, orderedIds); window.dispatchEvent(new Event('finance-bank-order-changed')); } catch { setOrderError('Não foi possível salvar a nova ordem das contas.'); } }
  async function refreshAll() { setRefreshToken((value) => value + 1); closeDialog(); await operations.loadReferences(); }
  async function saveAccount() {
    if (accountSaving) return;
    setAccountSaveError(null);
    const targetCompany = availableCompanies.find((item) => item.id === accountForm.companyId);
    if (!targetCompany) { setAccountSaveError('Selecione a empresa responsável pela conta.'); return; }
    if (!accountForm.name.trim()) { setAccountSaveError('Informe o nome da conta.'); return; }
    if (accountForm.accountType === 'bank' && !accountForm.bankInstitution) { setAccountSaveError('Selecione a instituição bancária.'); return; }
    const openingBalance = accountForm.openingBalance.trim() === '' ? 0 : money(accountForm.openingBalance);
    if (!accountForm.id && !Number.isFinite(openingBalance)) { setAccountSaveError('Informe um saldo inicial válido. Zero e valores negativos são permitidos.'); return; }
    setAccountSaving(true);
    try {
      if (accountForm.id) {
        await repositories.registries.updateAccount({ tenantId: targetCompany.tenantId, companyId: targetCompany.id, sourceCompanyId: accountForm.sourceCompanyId, id: accountForm.id, name: accountForm.name.trim(), accountType: accountForm.accountType, bankInstitution: accountForm.bankInstitution || null, status: accountForm.status });
      } else {
        await repositories.registries.createAccount({ tenantId: targetCompany.tenantId, companyId: targetCompany.id, name: accountForm.name.trim(), accountType: accountForm.accountType, bankInstitution: accountForm.bankInstitution || null, openingBalance });
      }
    } catch (error) {
      console.error('Erro ao salvar conta bancária:', error);
      const failure = error as { code?: string; message?: string; details?: string; hint?: string } | null;
      const message = failure?.code === '23505'
        ? 'Já existe uma conta com esse nome nesta empresa. Escolha outro nome ou edite a conta existente.'
        : failure?.code === '42501' || failure?.code === 'PGRST301'
          ? 'Seu usuário não tem permissão para cadastrar esta conta. Verifique o acesso à empresa Pessoal.'
          : failure?.message || (typeof error === 'string' ? error : 'Erro não identificado na gravação.');
      setAccountSaveError(`Não foi possível salvar a conta: ${message}${failure?.code ? ` (código ${failure.code})` : ''}`);
      setAccountSaving(false);
      return;
    }
    try {
      window.dispatchEvent(new Event('finance-bank-order-changed'));
      await refreshAll();
    } catch (error) {
      console.error('Conta salva, mas atualização da lista falhou:', error);
      setAccountSaveError('Conta salva, mas não foi possível atualizar a lista. Feche a janela e atualize a página antes de tentar novamente.');
    } finally {
      setAccountSaving(false);
    }
  }
  async function deleteAccount() { const account = (references?.accounts ?? []).find((item) => item.id === selectedAccountId); if (!account) return; try { await operations.updateAccount({ id: account.id, name: account.name, accountType: account.accountType, bankInstitution: account.bankInstitution, status: 'inactive' }); setSelectedAccountId(''); await refreshAll(); } catch { /* feedback no modal */ } }
  async function saveTransfer() { if(operations.state.busy)return;setTransferError(null);try { if(PERSONAL_APP&&!transferForm.costCenterId)throw new Error('Selecione o responsável pela transferência.');if(!transferKey.current)transferKey.current=key('bank-transfer');await operations.transfer({ fromAccountId: transferForm.fromAccountId, toAccountId: transferForm.toAccountId, transferOn: transferForm.transferOn, amount: money(transferForm.amount), idempotencyKey: transferKey.current, notes: transferForm.notes || null,...(PERSONAL_APP?{costCenterId:transferForm.costCenterId}:{}) }); transferKey.current='';await refreshAll(); } catch(error) { setTransferError(error instanceof Error?error.message:(error as {message?:string})?.message??'Não foi possível registrar a transferência.'); } }
  async function savePlan() { try { await operations.setEntryPlannedAccount(planForm.entryId, planForm.plannedAccountId || null); await refreshAll(); } catch { /* feedback no modal */ } }
  async function saveMovement() {
    if (!selectedMovement||movementSaving||movementResponsibleLoading||movementSaveError==='Não foi possível carregar o responsável. Volte e tente novamente.') return;
    setMovementSaving(true);setMovementSaveError(null);
    try {
      if(changingSettlementAccount){
        if(movementForm.costCenterId!==originalMovementResponsible.current)throw new Error('Altere o responsável separadamente da conta da movimentação.');
        if(movementForm.date!==selectedMovement.movementOn||money(movementForm.amount)!==selectedMovement.amount||movementForm.description!==(selectedMovement.description??''))throw new Error('Para trocar a conta, mantenha a data, descrição e valor originais. Salve as demais alterações separadamente.');
        const {error}=await getSupabaseClient().rpc('move_personal_receipt_account',{p_tenant_id:selectedMovement.tenantId,p_company_id:selectedMovement.companyId,p_movement_id:selectedMovement.id,p_from_account_id:selectedMovement.accountId,p_to_account_id:movementForm.accountId});
        if(error)throw new Error(error.message);
        setSelectedAccountId(movementForm.accountId);setLoadedMovementKey('');
        window.dispatchEvent(new Event('finance-data-changed'));
        window.dispatchEvent(new Event('finance-bank-order-changed'));
      }else if(PERSONAL_APP&&['transfer','financial_transfer'].includes(selectedMovement.sourceType)){
        if(!movementForm.costCenterId)throw new Error('Selecione o responsável pela transferência.');
        const {error}=await getSupabaseClient().rpc('edit_transfer_responsible',{p_tenant_id:selectedMovement.tenantId,p_company_id:selectedMovement.companyId,p_movement_id:selectedMovement.id,p_movement_on:movementForm.date,p_amount:money(movementForm.amount),p_description:movementForm.description||null,p_cost_center_id:movementForm.costCenterId});
        if(error)throw new Error(error.message);
        await operations.loadReferences().catch(()=>undefined);window.dispatchEvent(new Event('finance-data-changed'));
      }else if(PERSONAL_APP&&['settlement','card_statement_payment'].includes(selectedMovement.sourceType)){
        const {error}=await getSupabaseClient().rpc('edit_personal_bank_responsible',{p_tenant_id:selectedMovement.tenantId,p_company_id:selectedMovement.companyId,p_movement_id:selectedMovement.id,p_movement_on:movementForm.date,p_amount:money(movementForm.amount),p_description:movementForm.description||null,p_cost_center_id:movementForm.costCenterId||null});
        if(error)throw new Error(error.message);await operations.loadReferences().catch(()=>undefined);window.dispatchEvent(new Event('finance-data-changed'));
      }else await repositories.accounts.updateMovement({tenantId:selectedMovement.tenantId,companyId:selectedMovement.companyId,movementId:selectedMovement.id,movementOn:movementForm.date,amount:money(movementForm.amount),description:movementForm.description||null});
      setSelectedMovement(null);setDialog('extract');setRefreshToken(value=>value+1);
    }catch(error){setMovementSaveError(error instanceof Error?error.message:'Não foi possível editar esta movimentação.');}finally{setMovementSaving(false);}
  }
  async function deleteMovement() { if (!selectedMovement) return; try { await repositories.accounts.deleteMovement({ tenantId: selectedMovement.tenantId, companyId: selectedMovement.companyId, movementId: selectedMovement.id }); setSelectedMovement(null); setDialog('extract'); setRefreshToken((value) => value + 1); } catch { setMovementsError('Não foi possível excluir esta movimentação.'); } }
  function exportStatement(format:'pdf'|'xlsx'){if(!selectedBalance||!selectedRange||movementsLoading||movementsError)return;try{downloadBankStatement(bankStatementFile({account:selectedBalance.name,bank:bankVisual(selectedBalance.bankInstitution,selectedBalance.name).bank,company:companyName(company),period:rangeLabel,filter:movementFilter==='all'?'Todas':movementFilter==='inflow'?'Entradas':'Saídas',currentBalance:selectedBalance.currentBalance,movements:filteredMovements},format));}catch(error){setMovementsError(error instanceof Error?error.message:'Não foi possível gerar o extrato.');}}

  return <section className={`finance-overview banks-page${showHeader ? '' : ' banks-page--embedded'}`} aria-label={`Bancos ${company.tradeName ?? company.legalName}`}>
    {showHeader && <PageHeader id="banks-title" title="Bancos" actions={<div className="banks-page__top-actions"><Button onClick={openNewAccount}>Novo banco</Button><Button onClick={() => openTransfer('')}>Nova transferência</Button></div>} />}
    {bankBalances.error && <Feedback tone="warning" title="Saldo ainda não atualizado" message={bankBalances.error} persistent/>}
    {orderError && <Feedback tone="danger" title="Ordem não salva" message={orderError} />}
    {activeBalances.length > 0 && <div className="banks-page__accounts">{activeBalances.map((item) => { const brand = bankVisual(item.bankInstitution, item.name); return <div key={item.accountId} className={`banks-page__account-wrap bank-brand bank-brand--${brand.tone}`} data-sort-group="bank-account" data-sort-tenant={scope.tenantId} data-sort-id={item.accountId}><SortableHandle itemId={item.accountId} tenantId={scope.tenantId} group="bank-account" label={`Arrastar ${item.name} para reorganizar`} onReorder={reorderAccounts} /><Button variant="tertiary" className="banks-page__menu-trigger" aria-label={`Ações de ${item.name}`} onClick={() => setMenuAccountId(menuAccountId === item.accountId ? null : item.accountId)}>⋯</Button>{menuAccountId === item.accountId && <div className="banks-page__menu"><Button variant="tertiary" onClick={() => openEditAccount(item.accountId)}>Editar</Button><Button variant="tertiary" className="is-danger" onClick={() => openDeleteAccount(item.accountId)}>Excluir</Button></div>}<Button variant="tertiary" className="banks-page__account-card" onClick={() => openExtract(item.accountId)}>{brand.mark && <span className="bank-brand__mark"><BankLogo institution={item.bankInstitution} name={brand.bank} fallback={brand.mark} /></span>}<span className="banks-page__account-copy"><strong>{item.name}</strong><small>{brand.bank}</small><small>{companyName(company)}</small></span><strong className="banks-page__account-balance">{currency.format(item.currentBalance)}</strong><small className="banks-page__account-hint">Toque para abrir o extrato ›</small></Button></div>; })}</div>}

    <Dialog open={dialog === 'extract'} title={selectedBalance ? selectedBalance.name : 'Extrato'} description={!PERSONAL_APP&&selectedBalance ? companyName(company) : undefined} variant={PERSONAL_APP?'personal-card-statement':undefined} onClose={closeDialog} onBack={closeDialog} onRefresh={PERSONAL_APP?()=>setRefreshToken(value=>value+1):undefined}>{selectedBalance && <div className={`statement-view statement-print-surface${PERSONAL_APP?' statement-view--refreshed statement-view--personal-polished personal-bank-statement':''}`} data-card-brand={PERSONAL_APP?selectedBrand?.tone:undefined}>
{PERSONAL_APP&&<><style>{personalStatementStyles}</style><style>{personalBankStyles}</style>
<div className="statement-view__top-actions statement-polished-toolbar">
 <div className="statement-card-navigation" role="group" aria-label="Navegar entre bancos">
 {previousBank&&<Button size="sm" variant="secondary" className="statement-action--navigate" title={previousBank.name} onClick={()=>changeBank(previousBank.accountId)}><ChevronLeft size={16}/>Banco anterior</Button>}
 {nextBank&&<Button size="sm" variant="secondary" className="statement-action--navigate" title={nextBank.name} onClick={()=>changeBank(nextBank.accountId)}>Próximo banco<ChevronRight size={16}/></Button>}
 </div>
 <div className="statement-operation-actions">
 <Button size="sm" className="statement-action--add" onClick={()=>{setQuickEntryAccountId(effectiveAccountId);setDialog(null);}}><Plus size={16}/>Adicionar lançamento</Button>
 <Button size="sm" className="statement-action--report" variant="secondary" disabled={extractTab!=='realized'||!selectedRange||movementsLoading||!!movementsError} onClick={()=>exportStatement('xlsx')}><FileSpreadsheet size={16}/>Excel</Button>
 <Button size="sm" className="statement-action--print" disabled={extractTab!=='realized'||!selectedRange||movementsLoading||!!movementsError} onClick={()=>exportStatement('pdf')}><FileText size={16}/>PDF</Button>
 </div></div></>}
{PERSONAL_APP?<div className="statement-view__hero">
 <div className="statement-view__identity"><span key={selectedBalance.accountId} className={`statement-view__bank-symbol statement-local-bank-logo bank-brand--${selectedBrand?.tone??'generic'}${logo?'':' statement-view__logo-fallback'}`}>{logo&&<img className="statement-view__mercadopago-logo" src={logo} alt={selectedBrand?.bank??'Banco'} onError={event=>{event.currentTarget.style.display='none';event.currentTarget.parentElement?.classList.add('statement-view__logo-fallback');}}/>}<span className="statement-view__logo-fallback-text">{selectedBrand?.mark||'Banco'}</span></span><div><strong>{selectedBalance.name}</strong></div></div>
 <div className="statement-metric statement-metric--limit bank-balance"><small><Wallet size={17}/>Saldo atual</small><strong>{currency.format(selectedBalance.currentBalance)}</strong></div>
 <div className="statement-metric statement-metric--used bank-inflow"><small><ArrowDownLeft size={17}/>{extractTab==='forecast'?'A receber':'Entradas'}</small><strong>{extractTab==='forecast'?currency.format(selectedProjection.inflow):movementsLoading||!selectedRange||movementsError?'—':currency.format(periodInflow)}</strong></div>
 <div className="statement-metric statement-metric--available bank-outflow"><small><ArrowUpRight size={17}/>{extractTab==='forecast'?'A pagar':'Saídas'}</small><strong>{extractTab==='forecast'?currency.format(selectedProjection.outflow):movementsLoading||!selectedRange||movementsError?'—':currency.format(periodOutflow)}</strong></div>
 </div>:<div className="statement-view__hero"><div><strong>{selectedBalance.name}</strong><span>{bankVisual(selectedBalance.bankInstitution, selectedBalance.name).bank}</span><span>{companyName(company)}</span></div><div><small>Saldo atual</small><strong>{currency.format(selectedBalance.currentBalance)}</strong></div><div><small>Entradas no período</small><strong className="statement-view__positive">{movementsLoading||!selectedRange||movementsError?'—':currency.format(periodInflow)}</strong></div><div><small>Saídas no período</small><strong className="statement-view__negative">{movementsLoading||!selectedRange||movementsError?'—':currency.format(periodOutflow)}</strong></div></div>}<div className={PERSONAL_APP?"personal-bank-unified-toolbar":undefined} style={PERSONAL_APP?undefined:{display:"contents"}}><div className={PERSONAL_APP?"personal-bank-tabs":undefined}><Tabs items={[{ id: 'realized', label: 'Extrato' }, { id: 'forecast', label: 'Previsto' }]} activeId={extractTab} onChange={(id) => setExtractTab(id as ExtractTab)} ariaLabel="Tipo de extrato" /></div>{extractTab==='realized'&&<div className={PERSONAL_APP?"personal-bank-controls":undefined}><div className="bank-statement-period"><div className="bank-statement-period__modes" role="group" aria-label="Período do extrato"><Button size="sm" variant={periodMode==='month'?'primary':'secondary'} aria-pressed={periodMode==='month'} onClick={()=>{setPeriodMode('month');setSelectedMonth(currentMonth);}}>Mês</Button><Button size="sm" variant={periodMode==='year'?'primary':'secondary'} aria-pressed={periodMode==='year'} onClick={()=>{setPeriodMode('year');setSelectedYear(currentYear);}}>Anual</Button><Button size="sm" variant={periodMode==='custom'?'primary':'secondary'} aria-pressed={periodMode==='custom'} onClick={()=>setPeriodMode('custom')}>Período</Button></div>
{periodMode==='month'?<div className="bank-statement-period__picker"><Button size="sm" variant="secondary" aria-label="Mês anterior" disabled={selectedMonth<=monthOptions[monthOptions.length-1]!.value} onClick={()=>setSelectedMonth(shiftMonth(selectedMonth,-1))}>‹</Button><Select id="bank-statement-month" label="Mês do extrato" aria-label="Mês do extrato" value={selectedMonth} onChange={e=>setSelectedMonth(e.target.value)} options={monthOptions}/><Button size="sm" variant="secondary" aria-label="Próximo mês" onClick={()=>setSelectedMonth(shiftMonth(selectedMonth,1))} disabled={selectedMonth>=currentMonth}>›</Button></div>:periodMode==='year'?<div className="bank-statement-period__picker"><Button size="sm" variant="secondary" aria-label="Ano anterior" disabled={Number(selectedYear)<=2020} onClick={()=>setSelectedYear(String(Number(selectedYear)-1))}>‹</Button><Select id="bank-statement-year" label="Ano do extrato" aria-label="Ano do extrato" value={selectedYear} onChange={e=>setSelectedYear(e.target.value)} options={yearOptions}/><Button size="sm" variant="secondary" aria-label="Próximo ano" disabled={selectedYear>=currentYear} onClick={()=>setSelectedYear(String(Number(selectedYear)+1))}>›</Button></div>:<div className="bank-statement-period__custom"><Input id="bank-statement-from" label="De" type="date" aria-label="Data inicial" value={customRange.start} max={currentDate} onChange={e=>setCustomRange(r=>({...r,start:e.target.value}))}/><Input id="bank-statement-to" label="Até" type="date" aria-label="Data final" value={customRange.end} min={customRange.start||undefined} max={currentDate} onChange={e=>setCustomRange(r=>({...r,end:e.target.value}))}/></div>}
<div className="bank-statement-period__label" aria-live="polite">{selectedRange?rangeLabel:'Informe um intervalo válido, com início até hoje e fim a partir do início.'}</div></div><div className="statement-view__filters"><Button variant={movementFilter === 'all' ? 'primary' : 'secondary'} size="sm" onClick={() => setMovementFilter('all')}>Todas {!PERSONAL_APP&&accountMovements.length}</Button><Button variant={movementFilter === 'inflow' ? 'primary' : 'secondary'} size="sm" onClick={() => setMovementFilter('inflow')}>Entradas {!PERSONAL_APP&&accountMovements.filter((x) => x.direction === 'inflow').length}</Button><Button variant={movementFilter === 'outflow' ? 'primary' : 'secondary'} size="sm" onClick={() => setMovementFilter('outflow')}>Saídas {!PERSONAL_APP&&accountMovements.filter((x) => x.direction === 'outflow').length}</Button></div></div>}</div>{extractTab === 'realized' ? <>{PERSONAL_APP&&<div className="statement-view__activity-heading"><strong><List size={17}/>Movimentações do extrato ({filteredMovements.length})</strong><Input label="Buscar lançamento" icon={<Search size={17}/>} value={movementSearch} onChange={event=>setMovementSearch(event.target.value)} placeholder="Filtrar por descrição, categoria, fornecedor, responsável ou valor…"/></div>}{selectedRange&&movementsError && <Feedback tone="danger" title="Extrato" message={movementsError} />}{!selectedRange?<EmptyState title="Selecione o período" message="Informe datas válidas para consultar o extrato."/>:movementsLoading ? <LoadingState label="Carregando extrato…" /> : filteredMovements.length === 0 ? <EmptyState title="Nenhuma movimentação" message="Não há movimentações neste período." /> : PERSONAL_APP?<div className="statement-approved-movements personal-bank-movements"><div className="statement-view__table-head"><span>Data</span><span>Descrição</span><span>Fornecedor / origem</span><span>Categoria</span><span>Responsável</span><span>Valor</span><span>Ações</span></div><div className="statement-view__list">{filteredMovements.map(item=>{const meta=movementMeta(item);const Icon=categoryIcons[meta.tone as keyof typeof categoryIcons]??Tag;return <div key={item.id} className="statement-view__row" data-category-tone={meta.tone}><span className="statement-view__row-date">{formatDate(item.movementOn)}</span><div className="statement-view__copy"><strong>{item.description||'Movimentação'}</strong></div><span className="statement-row-supplier"><span className="statement-mobile-field-label">Fornecedor / origem</span><span className="statement-separated-value">{meta.supplier}</span></span><span className="statement-row-category"><span className="statement-mobile-field-label">Categoria / tipo</span><span className="statement-category-chip"><Icon size={19}/>{meta.category}</span></span><span className="statement-view__row-company">{meta.responsible}</span><strong className={item.direction==='inflow'?'statement-view__positive':'statement-view__negative'}>{item.direction==='inflow'?'+':'-'} {currency.format(item.amount)}</strong><div className="statement-view__actions"><Button variant="tertiary" size="sm" aria-label="Editar movimentação" onClick={()=>openMovementEdit(item)}><Pencil size={16}/></Button><Button variant="tertiary" size="sm" className="is-danger" aria-label="Excluir movimentação" onClick={()=>openMovementDelete(item)}><Trash2 size={16}/></Button></div></div>})}</div></div> : <div className="statement-view__list">{filteredMovements.map((item) => <div key={item.id} className="statement-view__row"><div className={`statement-view__icon statement-view__icon--${item.direction}`}>{item.direction === 'inflow' ? '↑' : '↓'}</div><div className="statement-view__copy"><strong>{item.description || 'Movimentação'}</strong><span>{formatDate(item.movementOn)} · {item.direction === 'inflow' ? 'Entrada' : 'Saída'}</span></div><strong className={item.direction === 'inflow' ? 'statement-view__positive' : 'statement-view__negative'}>{item.direction === 'inflow' ? '+' : '-'} {currency.format(item.amount)}</strong><div className="statement-view__actions"><Button variant="tertiary" size="sm" aria-label="Editar movimentação" onClick={() => openMovementEdit(item)}>✎</Button><Button variant="tertiary" size="sm" className="is-danger" aria-label="Excluir movimentação" onClick={() => openMovementDelete(item)}>⌫</Button></div></div>)}</div>}{!PERSONAL_APP&&<div className="statement-view__footer-actions bank-statement-footer"><Button aria-label="Adicionar lançamento" onClick={() => { setQuickEntryAccountId(effectiveAccountId); setDialog(null); }}><span className="bank-statement-footer__full">+ Adicionar lançamento</span><span className="bank-statement-footer__compact" aria-hidden="true">+ Adicionar</span></Button><Button aria-label="Baixar extrato em Excel" variant="secondary" disabled={!selectedRange||movementsLoading||!!movementsError} onClick={()=>exportStatement('xlsx')}><span className="bank-statement-footer__full">Baixar Excel</span><span className="bank-statement-footer__compact" aria-hidden="true">Excel</span></Button><Button aria-label="Baixar extrato em PDF" disabled={!selectedRange||movementsLoading||!!movementsError} onClick={()=>exportStatement('pdf')}><span className="bank-statement-footer__full">Baixar PDF</span><span className="bank-statement-footer__compact" aria-hidden="true">PDF</span></Button></div>}</> : <><div className="statement-view__totals"><Card title="A receber"><strong>{currency.format(selectedProjection.inflow)}</strong></Card><Card title="A pagar"><strong>{currency.format(selectedProjection.outflow)}</strong></Card><Card title="Saldo previsto"><strong>{currency.format(selectedExpected)}</strong></Card></div><div className="finance-actions"><Button size="sm" onClick={() => openPlan()}>Planejar conta</Button></div>{projectedItems.length === 0 ? <p className="ui-muted">Nenhum título aberto está planejado para esta conta.</p> : <div className="finance-list">{projectedItems.map(({ item, remaining }) => <div className="finance-list__group" key={item.installmentId}><div className="finance-list__row"><strong>{item.description}</strong><strong>{item.entryType === 'income' ? '+' : '-'} {currency.format(remaining)}</strong></div><div className="finance-list__row"><span>{item.installmentCount > 1 ? `Parcela ${item.installmentNumber}/${item.installmentCount}` : 'Parcela única'}</span><span>{formatDate(item.dueDate)}</span></div><div className="finance-actions"><Button size="sm" onClick={() => openPlan(item)}>Alterar conta prevista</Button></div></div>)}</div>}</>}</div>}</Dialog>

    {quickEntryAccountId && <QuickEntryDialog open companies={availableCompanies} initialCompanyId={company.id} allCompaniesMode initialAccountRef={`${company.id}::${quickEntryAccountId}`} embedded onSaved={() => { setRefreshToken((value) => value + 1); }} onClose={() => { setQuickEntryAccountId(null); setDialog('extract'); setRefreshToken((value) => value + 1); }} />}

    <Dialog open={dialog === 'movementEdit' && selectedMovement !== null} title="Editar movimentação" editSummary={{name:movementForm.description||'Movimentação',subtitle:selectedMovement?.direction==='inflow'?'Entrada bancária':'Saída bancária',details:[{label:'Conta',value:activeBalances.find(a=>a.accountId===movementForm.accountId)?.name??'—'},{label:'Data',value:movementForm.date?formatDate(movementForm.date):'—'},{label:'Categoria',value:selectedMovement?movementMeta(selectedMovement).category:'—'},{label:'Responsável',value:responsibleById.get(movementForm.costCenterId)??'—'}],amount:movementForm.amount&&Number.isFinite(money(movementForm.amount))?currency.format(money(movementForm.amount)):'—',amountLabel:'Valor da movimentação'}} loading={movementSaving} onClose={() => setDialog('extract')} onBack={() => setDialog('extract')} footer={<><Button variant="secondary" onClick={() => setDialog('extract')}>Cancelar</Button><Button loading={movementSaving} disabled={movementSaving||movementResponsibleLoading} onClick={() => { void saveMovement(); }}>Salvar</Button></>}><div className="finance-form-grid">{movementSaveError&&<Feedback tone="danger" title="Não foi possível salvar" message={movementSaveError} persistent/>}{PERSONAL_APP&&selectedMovement&&<Select label="Responsável" disabled={movementResponsibleLoading||changingSettlementAccount} value={movementForm.costCenterId} options={responsibleOptions} onChange={event=>setMovementForm(current=>({...current,costCenterId:event.target.value}))} required={['transfer','financial_transfer'].includes(selectedMovement.sourceType)}/>} {canMoveSettlement&&<Select label={selectedMovement?.direction==='inflow'?'Conta do recebimento':'Conta do pagamento'} value={movementForm.accountId} onChange={event=>{setMovementForm(current=>({...current,accountId:event.target.value}));setMovementSaveError(null);}} options={activeBalances.filter(a=>a.companyId===selectedMovement?.companyId&&a.tenantId===selectedMovement?.tenantId).map(a=>({value:a.accountId,label:a.name}))} required/>}{changingSettlementAccount&&<Feedback tone="info" title="Corrigir conta bancária" message="A mesma movimentação será vinculada à conta selecionada, sem duplicar a baixa. Altere os demais dados separadamente."/>}<Input label="Data" type="date" disabled={changingSettlementAccount} value={movementForm.date} onChange={(event) => setMovementForm((current) => ({ ...current, date: event.target.value }))} required /><Input label="Descrição" disabled={changingSettlementAccount} value={movementForm.description} onChange={(event) => setMovementForm((current) => ({ ...current, description: event.target.value }))} /><Input label="Valor" type="number" min="0.01" step="0.01" disabled={changingSettlementAccount} value={movementForm.amount} onChange={(event) => setMovementForm((current) => ({ ...current, amount: event.target.value }))} required /></div></Dialog>
    <Dialog open={dialog === 'movementDelete' && selectedMovement !== null} title="Excluir movimentação" onClose={() => setDialog('extract')} onBack={() => setDialog('extract')} footer={<><Button variant="secondary" onClick={() => setDialog('extract')}>Cancelar</Button><Button variant="danger" onClick={() => { void deleteMovement(); }}>Excluir</Button></>}><p>A exclusão será refletida no saldo da conta e no lançamento financeiro relacionado.</p></Dialog>

    <Dialog open={dialog === 'account'} title={accountForm.id ? 'Editar banco' : 'Novo banco'} editSummary={accountForm.id?{name:accountForm.name||'Conta bancária',subtitle:'Cadastro bancário',details:[{label:'Instituição',value:bankVisual(accountForm.bankInstitution,accountForm.name).bank},{label:'Situação',value:accountForm.status==='active'?'Ativa':'Inativa'}]}:undefined} description="Selecione a empresa responsável por esta conta." loading={accountSaving} confirmLabel="Salvar" onClose={closeDialog} onBack={closeDialog} onConfirm={() => { void saveAccount(); }}>{accountSaveError && <Feedback title="Não foi possível concluir" message={accountSaveError} tone="danger" persistent />}<div className="finance-form-grid"><Select label="Empresa" value={accountForm.companyId} onChange={(event) => setAccountForm((current) => ({ ...current, companyId: event.target.value }))} options={companyOptions} required /><Input label="Nome da conta" value={accountForm.name} onChange={(event) => setAccountForm((current) => ({ ...current, name: event.target.value }))} required /><Select label="Instituição" value={accountForm.bankInstitution} onChange={(event) => setAccountForm((current) => ({ ...current, bankInstitution: event.target.value as FinancialBankInstitution | '' }))} options={bankInstitutionOptions} required /><Select label="Tipo" value={accountForm.accountType} onChange={(event) => setAccountForm((current) => ({ ...current, accountType: event.target.value as FinancialAccountType }))} options={[{ value: 'bank', label: 'Banco' }, { value: 'cash', label: 'Dinheiro' }, { value: 'other', label: 'Outra conta' }]} /><Select label="Status" value={accountForm.status} disabled={!accountForm.id} onChange={(event) => setAccountForm((current) => ({ ...current, status: event.target.value as RegistryStatus }))} options={[{ value: 'active', label: 'Ativa' }, { value: 'inactive', label: 'Inativa' }]} />{!accountForm.id && <Input label="Saldo inicial da conta" type="number" step="0.01" allowNegativeCurrency hint="Aceita saldo positivo, zero ou negativo (ex.: -R$ 2.500,00)." value={accountForm.openingBalance} onChange={(event) => setAccountForm((current) => ({ ...current, openingBalance: event.target.value }))} />}</div></Dialog>
    <Dialog open={dialog === 'accountDelete'} title="Excluir banco" loading={operations.state.busy} onClose={closeDialog} onBack={closeDialog} footer={<><Button variant="secondary" onClick={closeDialog}>Cancelar</Button><Button variant="danger" onClick={() => { void deleteAccount(); }}>Excluir banco</Button></>}><p>O banco será desativado para preservar o extrato e o histórico financeiro.</p></Dialog>
    <Dialog open={dialog === 'transfer'} title="Nova transferência" loading={operations.state.busy} confirmLabel="Transferir" onClose={closeDialog} onBack={closeDialog} onConfirm={() => { void saveTransfer(); }}><div className="finance-form-grid">{transferError&&<Feedback title="Não foi possível transferir" message={transferError} tone="danger" persistent/>}{PERSONAL_APP&&<Select label="Responsável" value={transferForm.costCenterId} options={responsibleOptions} onChange={event=>setTransferForm(current=>({...current,costCenterId:event.target.value}))} required/>}<Select label="Conta de origem" value={transferForm.fromAccountId} onChange={(event) => setTransferForm((current) => ({ ...current, fromAccountId: event.target.value }))} options={transferAccountOptions} required /><Select label="Conta de destino" value={transferForm.toAccountId} onChange={(event) => setTransferForm((current) => ({ ...current, toAccountId: event.target.value }))} options={transferAccountOptions} required /><Input label="Data" type="date" value={transferForm.transferOn} onChange={(event) => setTransferForm((current) => ({ ...current, transferOn: event.target.value }))} required /><Input label="Valor" type="number" min="0.01" step="0.01" value={transferForm.amount} onChange={(event) => setTransferForm((current) => ({ ...current, amount: event.target.value }))} required /><Input label="Observação" value={transferForm.notes} onChange={(event) => setTransferForm((current) => ({ ...current, notes: event.target.value }))} /></div></Dialog>
    <Dialog open={dialog === 'plan'} title="Planejar conta do título" loading={operations.state.busy} confirmLabel="Salvar" onClose={closeDialog} onBack={closeDialog} onConfirm={() => { void savePlan(); }}><div className="finance-form-grid"><Select label="Lançamento" value={planForm.entryId} onChange={(event) => { const entry = uniqueOpenEntries.find((item) => item.entryId === event.target.value); setPlanForm({ entryId: event.target.value, plannedAccountId: entry?.plannedAccountId ?? effectiveAccountId }); }} options={entryOptions} required /><Select label="Conta prevista" value={planForm.plannedAccountId} onChange={(event) => setPlanForm((current) => ({ ...current, plannedAccountId: event.target.value }))} options={plannedAccountOptions} /></div></Dialog>
  </section>;
}
