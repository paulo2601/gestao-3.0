declare const __GESTAO_APP_VARIANT__: 'primary' | 'secondary';
const PERSONAL_APP = __GESTAO_APP_VARIANT__ === 'secondary';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import type { CardStatementActivity, CardStatementBalance, CreditCard, CreditCardLimit } from '../domain/cards';
import type { CostCenter, FinancialBankInstitution, FinancialCategory } from '../domain/registries';
import { getFinanceRepositories } from '../infrastructure/createFinanceRepositories';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import {FinancialMetricCard,financialBalanceTone} from '../../../shared/ui/FinancialMetricCard';
import {CreditCard as CreditCardIcon,Receipt,Wallet,CalendarDays,ChevronLeft,ChevronRight,Plus,FileText,Printer,Share2,Layers,List,Pencil,Trash2,Search,ShoppingCart,Tag,Building2,UserRound,Save,X,Info,Gift,Utensils,CirclePlus,ShoppingBag,Fuel,Ticket,House,Landmark,Repeat,Shirt,Heart,Hourglass,Download,Hammer,RotateCcw} from 'lucide-react';
import { Dialog } from '../../../shared/ui/Dialog';
import { EmptyState, Feedback, LoadingState } from '../../../shared/ui/Feedback';
import { Input } from '../../../shared/ui/Input';
import { PageHeader } from '../../../shared/ui/PageHeader';
import { Select } from '../../../shared/ui/Select';
import { SortableHandle } from '../../../shared/ui/SortableHandle';
import '../../home/ui/bank-brand.css';
import { BankLogo } from '../../home/ui/BankLogo';
import './cards-page.css';
import './statement-view.css';
import './company-report.css';
import './card-statement-refresh.css';
import purchaseEditStyles from './personal-purchase-edit.css?raw';
import personalStatementStyles from './personal-statement-approved.css?raw';
import { personalCardLogo } from './personalCardLogos';
import { safeReportFileName, sharePrintableElement } from '../../../shared/utils/reportShare';
import { createCompanyReportPdf, statementDueLabel } from './companyReportPdf';
import { QuickEntryDialog } from './QuickEntryDialog';
import { PersonalBenefits } from './PersonalBenefits';
import { adjacentCards, personalStatementStatus, personalStatementReturnMonth } from './cardStatementNavigation';
import { cardCategoryTone, normalizeCardSearch } from './cardCategoryTone';

function StatementCategoryIcon({category,description,payment}:{category:string|undefined;description:string;payment:boolean}) {
 const tone=cardCategoryTone(category);
 const icons={market:ShoppingCart,food:Utensils,health:CirclePlus,goods:ShoppingBag,gift:Gift,vehicle:Fuel,materials:Hammer,leisure:Ticket,home:House,loan:Landmark,subscription:Repeat,clothing:Shirt,care:Heart};
 const giftVisual=/\b(panetones?|panettones?|chocotones?|presentes?)\b/.test(normalizeCardSearch(description));
 const Icon=payment?Download:(giftVisual&&(tone==='gift'||tone==='food'||tone==='market'||tone==='goods'||tone==='neutral'))?Gift:icons[tone as keyof typeof icons]??Tag;
 return <Icon size={19} aria-hidden="true"/>;
}

type CardTone = 'itau' | 'nubank' | 'inter' | 'santander' | 'caixa' | 'sicoob' | 'bradesco' | 'bb' | 'sicredi' | 'c6' | 'mercadopago' | 'renner' | 'havan' | 'cea' | 'generic';
type ListedCard = CreditCardLimit & { companyName: string; bankInstitution: FinancialBankInstitution | null; lastFour: string | null; dueDay: number; closingDay: number; defaultPaymentAccountId: string | null; status: CreditCard['status'] };
type CardDialog = 'companyReport' | 'details' | 'create' | 'edit' | 'delete' | 'activityEdit' | 'activityDelete' | 'refund' | null;
type CardForm = { companyId: string; sourceCompanyId: string; name: string; bankInstitution: FinancialBankInstitution | ''; creditLimit: string; closingDay: string; dueDay: string; status: CreditCard['status']; lastFour: string; defaultPaymentAccountId: string };
type ActivityFilter = 'all' | 'purchase' | 'payment' | 'refund';
const isRefund=(row:CardStatementActivity)=>row.activityType==='purchase'&&row.amount<0;
const localDate=()=>{const date=new Date();return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;};
type ActivityForm = { date:string; description:string; amount:string; expenseCompanyId:string; cardId:string; counterparty:string; categoryId:string; costCenterId:string; installmentCount:string; notes:string };

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const bankInstitutionOptions = [
  { value: '', label: 'Selecione…' },
  { value: 'itau', label: 'Itaú' }, { value: 'nubank', label: 'Nubank' }, { value: 'inter', label: 'Inter' },
  { value: 'santander', label: 'Santander' }, { value: 'caixa', label: 'Caixa' }, { value: 'sicoob', label: 'Sicoob' }, { value: 'mercadopago', label: 'Mercado Pago' },
  { value: 'renner', label: 'Lojas Renner' }, { value: 'havan', label: 'Havan' }, { value: 'cea', label: 'C&A' }, { value: 'bradesco', label: 'Bradesco' }, { value: 'bb', label: 'Banco do Brasil' }, { value: 'sicredi', label: 'Sicredi' }, { value: 'c6', label: 'C6 Bank' },
];
const emptyActivityForm: ActivityForm = { date:'', description:'', amount:'', expenseCompanyId:'', cardId:'', counterparty:'', categoryId:'', costCenterId:'', installmentCount:'1', notes:'' };
function companyName(company: CompanySummary): string { return company.tradeName ?? company.legalName; }
function monthKey(date = new Date()): string { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`; }
function monthLabel(value: string): string { return value.slice(0, 7).split('-').reverse().join('/'); }
function shiftMonth(value: string, offset: number): string { const parts = value.slice(0, 7).split('-'); const year = Number(parts[0] ?? 0); const month = Number(parts[1] ?? 1); const date = new Date(year, month - 1 + offset, 1); return monthKey(date); }
function dateLabel(value: string): string { return value.split('-').reverse().join('/'); }
function money(value: string): number { return Number(value.replace(',', '.')); }
function cardVisual(institution: FinancialBankInstitution | null, name: string): { tone: CardTone; mark: string; institution: string } {
  const raw = `${institution ?? ''} ${name}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleUpperCase('pt-BR');
  if (institution === 'cea' || raw.includes('C&A') || raw.includes('C E A')) return { tone: 'cea', mark: 'C&A', institution: 'C&A' };
  if (institution === 'renner' || raw.includes('RENNER')) return { tone: 'renner', mark: 'Renner', institution: 'Lojas Renner' };
  if (institution === 'havan' || raw.includes('HAVAN')) return { tone: 'havan', mark: 'Havan', institution: 'Havan' };
  if (institution === 'mercadopago' || raw.includes('MERCADO PAGO')) return { tone: 'mercadopago', mark: 'mercado pago', institution: 'Mercado Pago' };
  if (institution === 'nubank' || raw.includes('NUBANK') || raw.includes('NU ')) return { tone: 'nubank', mark: 'nu', institution: 'Nubank' };
  if (institution === 'itau' || raw.includes('ITAU') || raw.includes('ITI') || (PERSONAL_APP && raw.includes('SAMSUNG'))) return { tone: 'itau', mark: raw.includes('ITI') ? 'iti' : 'itaú', institution: 'Itaú' };
  if (institution === 'inter' || raw.includes('INTER')) return { tone: 'inter', mark: 'inter', institution: 'Inter' };
  if (institution === 'santander' || raw.includes('SANTANDER')) return { tone: 'santander', mark: 'Santander', institution: 'Santander' };
  if (institution === 'caixa' || raw.includes('CAIXA')) return { tone: 'caixa', mark: 'CAIXA', institution: 'Caixa' };
  if (institution === 'sicoob' || raw.includes('SICOOB')) return { tone: 'sicoob', mark: 'SICOOB', institution: 'Sicoob' };
  if (institution === 'bradesco' || raw.includes('BRADESCO')) return { tone: 'bradesco', mark: 'bradesco', institution: 'Bradesco' };
  if (institution === 'bb' || raw.includes('BANCO DO BRASIL') || /(^|\s)BB(\s|$)/.test(raw)) return { tone: 'bb', mark: 'BB', institution: 'Banco do Brasil' };
  if (institution === 'sicredi' || raw.includes('SICREDI')) return { tone: 'sicredi', mark: 'Sicredi', institution: 'Sicredi' };
  if (institution === 'c6' || raw.includes('C6')) return { tone: 'c6', mark: 'C6', institution: 'C6 Bank' };
  return { tone: 'generic', mark: 'CARD', institution: 'Cartão' };
}

export function CardsPage({ companies, availableCompanies = companies }: { companies: readonly CompanySummary[]; availableCompanies?: readonly CompanySummary[] }) {
  const repositories = useMemo(() => getFinanceRepositories(), []);
  const uniqueCompanies = useMemo(() => [...new Map(companies.map((company) => [company.id, company])).values()], [companies]);
  const formCompanies = useMemo(() => [...new Map(availableCompanies.map((company) => [company.id, company])).values()], [availableCompanies]);
  const defaultCompanyId = uniqueCompanies[0]?.id ?? formCompanies[0]?.id ?? '';
  const [benefitCreateSignal, setBenefitCreateSignal] = useState(0);
  const [cards, setCards] = useState<readonly ListedCard[]>([]);
  const [selected, setSelected] = useState<ListedCard | null>(null);
  const [dialog, setDialog] = useState<CardDialog>(null);
  const detailsHistoryRef = useRef(false);
  const cardsRequestRef = useRef(0);
  const detailsRequestRef = useRef(0);
  const [menuCardId, setMenuCardId] = useState<string | null>(null);
  const [cardForm, setCardForm] = useState<CardForm>({ companyId: defaultCompanyId, sourceCompanyId: defaultCompanyId, name: '', bankInstitution: '', creditLimit: '', closingDay: '10', dueDay: '20', status: 'active', lastFour: '', defaultPaymentAccountId: '' });
  const [activities, setActivities] = useState<readonly CardStatementActivity[]>([]);
  const [statements, setStatements] = useState<readonly CardStatementBalance[]>([]);
  const [selectedStatementMonth, setSelectedStatementMonth] = useState('');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('all');
  const [statementSearch, setStatementSearch] = useState('');
  const editReturnRef = useRef<{month:string;scrollTop:number}|null>(null);
  const statementSurfaceRef = useRef<HTMLDivElement>(null);
  const [statementCategories, setStatementCategories] = useState<readonly FinancialCategory[]>([]);
  const [statementResponsibles, setStatementResponsibles] = useState<readonly CostCenter[]>([]);
  const [reportCompanyId, setReportCompanyId] = useState('all');
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSharing, setReportSharing] = useState(false);
  const reportShareLock = useRef(false);
  const [selectedActivity, setSelectedActivity] = useState<CardStatementActivity | null>(null);
  const [refundSource,setRefundSource]=useState<CardStatementActivity|null>(null);
  const [refundForm,setRefundForm]=useState({amount:'',date:'',month:'',responsible:'',notes:''});
  const [refundMax,setRefundMax]=useState(0);
  const [refundLoading,setRefundLoading]=useState(false);
  const [refundError,setRefundError]=useState<string|null>(null);
  const refundRequestId=useRef('');
  const refundOpenRequest=useRef(0);
  const refundLock=useRef(false);
  const [activityForm, setActivityForm] = useState<ActivityForm>(emptyActivityForm);
  const [purchaseCategories, setPurchaseCategories] = useState<readonly FinancialCategory[]>([]);
  const [purchaseCostCenters, setPurchaseCostCenters] = useState<readonly CostCenter[]>([]);
  const [loading, setLoading] = useState(true);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quickEntryCard, setQuickEntryCard] = useState<ListedCard | null>(null);
  const tenantId = formCompanies[0]?.tenantId ?? uniqueCompanies[0]?.tenantId ?? '';
  const currentMonth = monthKey();
  useEffect(()=>{
    if(!PERSONAL_APP||dialog!=='details'||detailsLoading||!editReturnRef.current)return;
    const frame=window.requestAnimationFrame(()=>{
      const content=statementSurfaceRef.current?.closest<HTMLElement>('.ui-dialog__content');
      if(content&&editReturnRef.current){content.scrollTop=editReturnRef.current.scrollTop;editReturnRef.current=null;}
    });
    return ()=>window.cancelAnimationFrame(frame);
  },[dialog,detailsLoading,selectedStatementMonth]);

  useEffect(() => {
    const handlePopState = () => {
      if (!detailsHistoryRef.current) return;
      detailsHistoryRef.current = false;
      setDialog((current) => current === 'details' ? null : current);
      setSelectedActivity(null);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const load = useCallback(async (background = false) => {
    const request = ++cardsRequestRef.current;
    if (!background) { setLoading(true); setError(null); }
    try {
      const groups = await Promise.all(uniqueCompanies.map(async (company) => {
        const scope = { tenantId: company.tenantId, companyId: company.id };
        const [limits, registered] = await Promise.all([repositories.cards.listLimits(scope), repositories.cards.listCards(scope)]);
        const byId = new Map<string, CreditCard>(registered.map((item) => [item.id, item]));
        return limits.flatMap((item) => {
          const card = byId.get(item.cardId);
          if (!card || card.status !== 'active') return [];
          return [{ ...item, companyName: companyName(company), bankInstitution: card.bankInstitution, lastFour: card.lastFour ?? null, dueDay: card.dueDay ?? 0, closingDay: card.closingDay ?? 0, defaultPaymentAccountId: card.defaultPaymentAccountId ?? null, status: card.status }];
        });
      }));
      if (request !== cardsRequestRef.current) return;
      const fresh = [...new Map(groups.flat().map((item) => [item.cardId, item])).values()].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
      setCards(fresh);
      setSelected(current => current ? fresh.find(item => item.cardId === current.cardId && item.companyId === current.companyId) ?? current : null);
    } catch { if (request === cardsRequestRef.current) setError('Não foi possível atualizar os cartões.'); }
    finally { if (request === cardsRequestRef.current) setLoading(false); }
  }, [repositories.cards, uniqueCompanies]);

  useEffect(() => { void load(); }, [load]);
  const loadDetails = useCallback(async (item: ListedCard, preferredMonth?: string, background = false, preserveMonth = false) => {
    const request = ++detailsRequestRef.current;
    if (!background) { setDetailsLoading(true); setDetailsError(null); }
    try {
      const scope = { tenantId: item.tenantId, companyId: item.companyId };
      const [activityRows, closed, categories] = await Promise.all([
        repositories.cards.listStatementActivities(scope, item.cardId),
        repositories.cards.listStatements(scope, item.cardId),
        PERSONAL_APP ? repositories.registries.listCategories(scope).catch(()=>null) : Promise.resolve(null),
      ]);
      const responsibles = PERSONAL_APP ? (await Promise.all([...new Set([scope.companyId,...activityRows.flatMap(row=>row.expenseCompanyId?[row.expenseCompanyId]:[])])].map(companyId=>repositories.registries.listCostCenters({tenantId:scope.tenantId,companyId}).catch(()=>[])))).flat() : [];
      if (request !== detailsRequestRef.current) return;
      setStatementResponsibles(responsibles);
      setActivities(activityRows);
      setStatements(closed);
      setDetailsError(null);
      if (categories) setStatementCategories(categories);
      const activeMonth = shiftMonth(monthKey(), 1);
      const months = [...new Set([...activityRows.map((line) => line.statementMonth), ...closed.map((line) => line.statementMonth), activeMonth])].sort((a, b) => b.localeCompare(a));
      setSelectedStatementMonth(current => PERSONAL_APP && (background || preserveMonth) ? personalStatementReturnMonth(background ? current : preferredMonth ?? '', preferredMonth ?? '', activeMonth) : background && months.includes(current) ? current : preferredMonth && months.includes(preferredMonth) ? preferredMonth : activeMonth);
    } catch { if (request === detailsRequestRef.current) { const message='Não foi possível atualizar a fatura deste cartão.'; setError(message); setDetailsError(message); } }
    finally { if (request === detailsRequestRef.current) setDetailsLoading(false); }
  }, [repositories.cards, repositories.registries]);

  const refreshTargetRef = useRef<{card:ListedCard|null;month:string}>({card:null,month:''});
  useEffect(() => { refreshTargetRef.current = {card:quickEntryCard ?? ((dialog === 'details' || dialog === 'companyReport') ? selected : null),month:selectedStatementMonth}; }, [quickEntryCard,dialog,selected,selectedStatementMonth]);
  useEffect(() => {
    let scheduled: number | undefined;
    const refreshCards = () => {
      if (scheduled !== undefined) window.clearTimeout(scheduled);
      scheduled = window.setTimeout(() => {
        scheduled = undefined;
        const target = refreshTargetRef.current;
        void load(true);
        if (target.card) void loadDetails(target.card,target.month,true);
      },0);
    };
    window.addEventListener('finance-card-order-changed',refreshCards);
    window.addEventListener('finance-data-changed',refreshCards);
    return () => {if(scheduled!==undefined)window.clearTimeout(scheduled);window.removeEventListener('finance-card-order-changed',refreshCards);window.removeEventListener('finance-data-changed',refreshCards);};
  }, [load,loadDetails]);

  async function loadPurchaseRegistries(companyId:string) {
    if (!selected || !companyId) { setPurchaseCategories([]); setPurchaseCostCenters([]); return; }
    const scope={tenantId:selected.tenantId,companyId};
    const [categories,costCenters]=await Promise.all([repositories.registries.listCategories(scope),repositories.registries.listCostCenters(scope)]);
    setPurchaseCategories(categories);
    setPurchaseCostCenters(costCenters);
  }

  async function reorder(orderedIds: readonly string[]) { if (!tenantId || orderedIds.length < 2) return; try { await repositories.cards.reorder(tenantId, orderedIds); await load(); window.dispatchEvent(new Event('finance-card-order-changed')); } catch { setError('Não foi possível salvar a nova ordem dos cartões.'); } }
  function openCreate() { setSelected(null); setCardForm({ companyId: defaultCompanyId, sourceCompanyId: defaultCompanyId, name: '', bankInstitution: '', creditLimit: '', closingDay: '10', dueDay: '20', status: 'active', lastFour: '', defaultPaymentAccountId: '' }); setDialog('create'); }
  async function openDetails(item: ListedCard, preferredMonth?: string) {
    setMenuCardId(null); setSelected(item); setActivityFilter('all');
    if (PERSONAL_APP) {
      editReturnRef.current=null;
      // Never expose a previous card's activities while the new card loads.
      setActivities([]); setStatements([]); setStatementCategories([]); setStatementResponsibles([]); setSelectedActivity(null);
      setStatementSearch(''); setError(null); setDetailsError(null);
      setSelectedStatementMonth(preferredMonth ?? '');
      refreshTargetRef.current = {card:item,month:preferredMonth ?? ''};
    }
    if (!detailsHistoryRef.current) { window.history.pushState({ ...(window.history.state ?? {}), __gestaoLayer: 'card-details' }, '', window.location.href); detailsHistoryRef.current = true; }
    setDialog('details'); await loadDetails(item, preferredMonth);
  }
  function openEdit(item: ListedCard) { setMenuCardId(null); setSelected(item); setCardForm({ companyId: item.companyId, sourceCompanyId: item.companyId, name: item.name, bankInstitution: item.bankInstitution ?? '', creditLimit: String(item.creditLimit), closingDay: String(item.closingDay || 1), dueDay: String(item.dueDay || 1), status: item.status, lastFour: item.lastFour ?? '', defaultPaymentAccountId: item.defaultPaymentAccountId ?? '' }); setDialog('edit'); }
  function openDelete(item: ListedCard) { setMenuCardId(null); setSelected(item); setDialog('delete'); }
  function closeDialog() { if (dialog === 'details' && detailsHistoryRef.current) { window.history.back(); return; } setDialog(null); setSelectedActivity(null); }

  async function openRefund(item:CardStatementActivity){
    if(!PERSONAL_APP||!selected||item.activityType!=='purchase'||item.amount<=0)return;
    const request=++refundOpenRequest.current;refundRequestId.current=crypto.randomUUID();
    setRefundSource(item);setRefundMax(0);setRefundLoading(true);setRefundError(null);
    const active=shiftMonth(monthKey(),1);
    const viewed=selectedStatementMonth;
    const viewedBalance=statements.find(row=>row.statementMonth===viewed);
    const month=viewed&&viewed>=monthKey()&&(!viewedBalance||viewedBalance.remainingAmount>0)?viewed:active;
    setRefundForm({amount:'',date:localDate(),month,responsible:item.costCenterId??'',notes:''});
    setDialog('refund');
    try{
      const db=getSupabaseClient();
      const [original,previous]=await Promise.all([
        db.from('card_transactions').select('total_amount,refund_of_transaction_id,source_financial_installment_id,is_third_party_purchase,expense_company_id').eq('tenant_id',selected.tenantId).eq('company_id',selected.companyId).eq('card_id',selected.cardId).eq('id',item.sourceId).single<{total_amount:number|string;refund_of_transaction_id:string|null;source_financial_installment_id:string|null;is_third_party_purchase:boolean;expense_company_id:string}>(),
        db.from('card_transactions').select('total_amount').eq('tenant_id',selected.tenantId).eq('company_id',selected.companyId).eq('refund_of_transaction_id',item.sourceId).returns<{total_amount:number|string}[]>(),
      ]);
      if(request!==refundOpenRequest.current)return;
      if(original.error||previous.error)throw new Error(original.error?.message??previous.error?.message??'Não foi possível consultar a compra.');
      if(!original.data||original.data.refund_of_transaction_id||original.data.source_financial_installment_id||original.data.is_third_party_purchase||original.data.expense_company_id!==selected.companyId)throw new Error('Esta compra está vinculada a outro lançamento e precisa de conciliação específica.');
      const remaining=Math.round((Number(original.data.total_amount)+(previous.data??[]).reduce((sum,row)=>sum+Number(row.total_amount),0))*100)/100;
      setRefundMax(Math.max(0,remaining));
      if(remaining<=0)setRefundError('A compra já foi integralmente estornada.');
    }catch(issue){if(request===refundOpenRequest.current)setRefundError(issue instanceof Error?issue.message:'Não foi possível carregar o saldo estornável.');}
    finally{if(request===refundOpenRequest.current)setRefundLoading(false);}
  }
  function closeRefund(){if(refundLock.current)return;refundOpenRequest.current++;setRefundLoading(false);setDialog('details');}
  async function saveRefund(){
    if(!selected||!refundSource||refundLoading||refundLock.current)return;
    const amount=money(refundForm.amount);
    setRefundError(null);
    if(!Number.isFinite(amount)||amount<=0||amount>refundMax||Math.abs(amount*100-Math.round(amount*100))>0.00001){setRefundError('Informe um valor de estorno dentro do saldo estornável.');return;}
    if(!refundForm.date||!refundForm.month||!statementResponsibles.some(person=>person.id===refundForm.responsible&&person.companyId===selected.companyId&&person.tenantId===selected.tenantId&&person.status==='active')){setRefundError('Informe a data, a fatura e o responsável.');return;}
    refundLock.current=true;setSaving(true);
    try{
      const {error:issue}=await getSupabaseClient().rpc('record_personal_card_refund',{p_tenant_id:selected.tenantId,p_company_id:selected.companyId,p_transaction_id:refundSource.sourceId,p_refund_on:refundForm.date,p_statement_month:refundForm.month,p_amount:amount,p_cost_center_id:refundForm.responsible,p_request_id:refundRequestId.current,p_notes:refundForm.notes||null});
      if(issue)throw new Error(issue.message);
      setDialog('details');setActivityFilter('all');setStatementSearch('');setRefundSource(null);
      await loadDetails(selected,refundForm.month,false,true);await load(true);
      window.dispatchEvent(new Event('finance-data-changed'));
    }catch(issue){setRefundError(issue instanceof Error?issue.message:'Não foi possível registrar o estorno.');}
    finally{refundLock.current=false;setSaving(false);}
  }

  async function openActivityEdit(item: CardStatementActivity) {
    if(PERSONAL_APP&&isRefund(item))return;
    if(PERSONAL_APP)editReturnRef.current={month:selectedStatementMonth,scrollTop:statementSurfaceRef.current?.closest<HTMLElement>('.ui-dialog__content')?.scrollTop??0};
    setSelectedActivity(item);
    if(PERSONAL_APP){setActivityForm(emptyActivityForm);setError(null);}
    setDialog('activityEdit');
    if (item.activityType === 'payment') {
      setActivityForm({ ...emptyActivityForm, date:item.activityDate, description:item.counterpartyName ?? '', amount:String(item.sourceTotalAmount) });
      return;
    }
    if (!selected) return;
    setSaving(true); setError(null);
    try {
      const details=await repositories.cards.getPurchase({tenantId:selected.tenantId,companyId:selected.companyId,transactionId:item.sourceId});
      await loadPurchaseRegistries(details.expenseCompanyId);
      setActivityForm({date:details.purchaseDate,description:details.description,amount:String(details.totalAmount),expenseCompanyId:details.expenseCompanyId,cardId:details.cardId,counterparty:details.counterpartyName ?? '',categoryId:details.categoryId,costCenterId:details.costCenterId ?? '',installmentCount:String(details.installmentCount),notes:details.notes ?? ''});
    } catch { setError('Não foi possível carregar todos os dados desta compra.'); setDialog('details'); setSelectedActivity(null); }
    finally { setSaving(false); }
  }
  async function changeActivityExpenseCompany(companyId:string) {
    setActivityForm((current)=>({...current,expenseCompanyId:companyId,categoryId:'',costCenterId:''}));
    try { await loadPurchaseRegistries(companyId); } catch { setPurchaseCategories([]); setPurchaseCostCenters([]); setError('Não foi possível carregar categorias e centros de custo desta empresa.'); }
  }
  function openActivityDelete(item: CardStatementActivity) { setError(null);setSelectedActivity(item); setDialog('activityDelete'); }
  async function saveActivity() {
    if (!selected || !selectedActivity) return;
    setSaving(true); setError(null);
    try {
      const scope = { tenantId: selected.tenantId, companyId: selected.companyId };
      if (selectedActivity.activityType === 'purchase') await repositories.cards.updatePurchase({ ...scope, transactionId: selectedActivity.sourceId, expenseCompanyId:activityForm.expenseCompanyId, cardId:activityForm.cardId, purchaseDate: activityForm.date, description: activityForm.description, counterpartyName:activityForm.counterparty || null, categoryId:activityForm.categoryId, costCenterId:activityForm.costCenterId || null, totalAmount: money(activityForm.amount), installmentCount:Number(activityForm.installmentCount), notes:activityForm.notes || null });
      else await repositories.cards.updateStatementPayment({ ...scope, paymentId: selectedActivity.sourceId, paidOn: activityForm.date, amount: money(activityForm.amount), notes: activityForm.description || null });
      const savedDate = activityForm.date;
      const savedCardId = selectedActivity.activityType === 'purchase' ? activityForm.cardId : selected.cardId;
      const targetCard = cards.find((card) => card.cardId === savedCardId) ?? selected;
      const targetMonth = PERSONAL_APP ? personalStatementReturnMonth(editReturnRef.current?.month ?? selectedStatementMonth,selectedActivity.statementMonth,shiftMonth(monthKey(),1)) : savedDate ? monthKey(new Date(`${savedDate}T12:00:00`)) : selectedStatementMonth;
      if(PERSONAL_APP){
        refreshTargetRef.current={card:targetCard,month:targetMonth};
        if(targetCard.cardId!==selected.cardId){setActivities([]);setStatements([]);}
      }
      setSelected(targetCard);
      setSelectedStatementMonth(targetMonth);
      setDialog('details');
      setSelectedActivity(null);
      await loadDetails(targetCard, targetMonth, false, PERSONAL_APP);
      await load();
      window.dispatchEvent(new Event('finance-data-changed'));
    } catch (cause) { const detail=cause instanceof Error?cause.message:typeof cause==='object'&&cause!==null&&'message' in cause&&typeof cause.message==='string'?cause.message:'';setError(PERSONAL_APP&&detail?detail:'Não foi possível editar esta movimentação.'); }
    finally { setSaving(false); }
  }
  async function deleteActivity() {
    if (!selected || !selectedActivity) return;
    setSaving(true); setError(null);
    try {
      const scope = { tenantId: selected.tenantId, companyId: selected.companyId };
      if(PERSONAL_APP&&isRefund(selectedActivity)){
        const {error:issue}=await getSupabaseClient().rpc('delete_personal_card_refund',{p_tenant_id:scope.tenantId,p_company_id:scope.companyId,p_refund_id:selectedActivity.sourceId});
        if(issue)throw new Error(issue.message);
        window.dispatchEvent(new Event('finance-data-changed'));
      }else if (selectedActivity.activityType === 'purchase') await repositories.cards.deletePurchase({ ...scope, transactionId: selectedActivity.sourceId });
      else await repositories.cards.deleteStatementPayment({ ...scope, paymentId: selectedActivity.sourceId });
      setDialog('details'); setSelectedActivity(null); await loadDetails(selected, selectedStatementMonth); await load();
    } catch (issue) { setError(issue instanceof Error?issue.message:'Não foi possível excluir esta movimentação.'); }
    finally { setSaving(false); }
  }

  async function saveCreate() { const company = formCompanies.find((item) => item.id === cardForm.companyId); if (!company) return; setSaving(true); setError(null); try { await repositories.cards.createCard({ tenantId: company.tenantId, companyId: company.id, name: cardForm.name, bankInstitution: cardForm.bankInstitution || null, lastFour: null, creditLimit: money(cardForm.creditLimit), closingDay: Number(cardForm.closingDay), dueDay: Number(cardForm.dueDay), defaultPaymentAccountId: null }); closeDialog(); await load(); } catch { setError('Não foi possível cadastrar o cartão.'); } finally { setSaving(false); } }
  async function saveEdit() { if (!selected) return; const company = formCompanies.find((item) => item.id === cardForm.companyId); if (!company) return; setSaving(true); setError(null); try { await repositories.cards.updateCard({ tenantId: company.tenantId, companyId: company.id, sourceCompanyId: cardForm.sourceCompanyId, id: selected.cardId, name: cardForm.name, bankInstitution: cardForm.bankInstitution || null, lastFour: cardForm.lastFour || null, creditLimit: money(cardForm.creditLimit), closingDay: Number(cardForm.closingDay), dueDay: Number(cardForm.dueDay), defaultPaymentAccountId: cardForm.companyId === cardForm.sourceCompanyId ? cardForm.defaultPaymentAccountId || null : null, status: cardForm.status }); closeDialog(); await load(); } catch { setError('Não foi possível salvar as alterações do cartão.'); } finally { setSaving(false); } }
  async function confirmDelete() { if (!selected) return; setSaving(true); try { await repositories.cards.updateCard({ tenantId: selected.tenantId, companyId: selected.companyId, id: selected.cardId, name: selected.name, bankInstitution: selected.bankInstitution, lastFour: selected.lastFour, creditLimit: selected.creditLimit, closingDay: selected.closingDay, dueDay: selected.dueDay, defaultPaymentAccountId: selected.defaultPaymentAccountId, status: 'inactive' }); closeDialog(); await load(); } catch { setError('Não foi possível excluir o cartão.'); } finally { setSaving(false); } }

  const selectableMonths = useMemo(() => [...new Set([...activities.map((line) => line.statementMonth), ...statements.map((line) => line.statementMonth), shiftMonth(currentMonth, 1), ...(PERSONAL_APP&&selectedStatementMonth?[selectedStatementMonth]:[])])].sort((a, b) => b.localeCompare(a)), [activities, statements, currentMonth, selectedStatementMonth]);
  const monthActivities = useMemo(() => activities.filter((item) => item.statementMonth === selectedStatementMonth), [activities, selectedStatementMonth]);
  const categoryById = useMemo(()=>new Map(statementCategories.map(category=>[category.id,category.name])),[statementCategories]);
  const responsibleById = useMemo(()=>new Map(statementResponsibles.map(person=>[person.id,person.name])),[statementResponsibles]);
  const filteredActivities = useMemo(() => monthActivities.filter((item) => {
    const kind=PERSONAL_APP&&isRefund(item)?'refund':item.activityType;
    if(activityFilter !== 'all' && kind !== activityFilter) return false;
    if(!statementSearch.trim()) return true;
    const text = `${item.description} ${item.counterpartyName ?? ''} ${formCompanies.find(company=>company.id===item.expenseCompanyId)?.tradeName ?? ''}`;
    return PERSONAL_APP ? normalizeCardSearch(text+' '+(categoryById.get(item.categoryId??'')??'')+' '+(responsibleById.get(item.costCenterId??'')??'')+' '+currency.format(item.amount)+' '+dateLabel(item.activityDate)).includes(normalizeCardSearch(statementSearch)) : text.toLocaleLowerCase('pt-BR').includes(statementSearch.trim().toLocaleLowerCase('pt-BR'));
  }), [monthActivities, activityFilter, statementSearch, formCompanies,categoryById,responsibleById]);
  const selectedClosedStatement = statements.find((statement) => statement.statementMonth === selectedStatementMonth) ?? null;
  const selectedDueLabel = selected ? statementDueLabel(selectedStatementMonth, selected.dueDay, selectedClosedStatement?.dueDate) : '—';
  const purchaseTotal = monthActivities.filter((item) => item.activityType === 'purchase').reduce((sum, item) => sum + item.amount, 0);
  const refundTotal = -monthActivities.filter(isRefund).reduce((sum,item)=>sum+item.amount,0);
  const reportPurchases = monthActivities.filter((item) => item.activityType === 'purchase');
  const reportCompanies = formCompanies.filter((company) => reportPurchases.some((item) => item.expenseCompanyId === company.id));
  const reportUnclassified = reportPurchases.some((item) => !item.expenseCompanyId || !formCompanies.some((company) => company.id === item.expenseCompanyId));
  const reportRows = reportPurchases.filter((item) => reportCompanyId === 'all' || (reportCompanyId === 'unclassified' ? !item.expenseCompanyId || !formCompanies.some((company) => company.id === item.expenseCompanyId) : item.expenseCompanyId === reportCompanyId));
  const reportTotal = reportRows.reduce((sum, item) => sum + item.amount, 0);
  const reportCompanyName = (id: string | null) => formCompanies.find((company) => company.id === id)?.tradeName ?? formCompanies.find((company) => company.id === id)?.legalName ?? 'Não classificado';
  const paymentTotal = monthActivities.filter((item) => item.activityType === 'payment').reduce((sum, item) => sum + item.amount, 0);
  const selectedTotal = selectedClosedStatement?.statementAmount ?? purchaseTotal;
  const selectedPaymentTotal = selectedClosedStatement?.paidAmount ?? paymentTotal;
  const selectedGrossTotal = Math.round((selectedTotal + refundTotal) * 100) / 100;
  const selectedRemainingTotal = selectedClosedStatement?.remainingAmount ?? Math.max(0,Math.round((selectedTotal-selectedPaymentTotal)*100)/100);
  const companyOptions = formCompanies.map((company) => ({ value: company.id, label: companyName(company) }));
  const purchaseCardOptions = cards.filter((card)=>card.companyId===selected?.companyId).map((card)=>({value:card.cardId,label:card.name}));
  const purchaseCategoryOptions = purchaseCategories.filter((category)=>category.status==='active'&&category.kind!=='income').map((category)=>({value:category.id,label:category.name}));
  const purchaseCostCenterOptions = [{value:'',label:PERSONAL_APP?'Sem responsável':'Sem centro de custo'},...purchaseCostCenters.filter((costCenter)=>costCenter.status==='active').map((costCenter)=>({value:costCenter.id,label:costCenter.name}))];
  const currentMonthIndex = selectableMonths.indexOf(selectedStatementMonth);
  const cardNeighbors = adjacentCards(cards, selected);
  const activityInstallmentLabel=(item:CardStatementActivity)=>PERSONAL_APP&&isRefund(item)?(item.installmentCount&&item.installmentCount>1?(item.installmentNumber===1?'Crédito aplicado':'Saldo de estorno'):'Estorno'):item.activityType==='purchase'&&item.installmentCount&&item.installmentCount>1?`Parcela ${item.installmentNumber ?? 1}/${item.installmentCount}`:'';

  function moveMonth(delta: number) { const next = selectableMonths[currentMonthIndex + delta]; if (next) setSelectedStatementMonth(next); }
  function printStatement() { setActivityFilter('all'); window.setTimeout(() => window.print(), 0); }
  function shareStatement(){setActivityFilter('all');window.setTimeout(()=>{const el=document.querySelector<HTMLElement>('.statement-print-surface');if(el)void sharePrintableElement(el,`Fatura ${selected?.name??'cartao'} ${selectedStatementMonth}`,'portrait').catch(e=>setError(e instanceof Error?e.message:'Não foi possível compartilhar o PDF.'));},0);}
  function companyReportFile():File {
    if(!selected||detailsLoading||!selectedStatementMonth)throw new Error('Aguarde o carregamento da fatura.');
    const filter=reportCompanyId==='all'?'Todas as empresas':reportCompanyId==='unclassified'?'Não classificado':reportCompanyName(reportCompanyId);
    const groups=reportCompanyId==='all'?[...reportCompanies.map(company=>({id:company.id,name:companyName(company)})),...(reportUnclassified?[{id:'unclassified',name:'Não classificado'}]:[])].map(group=>({name:group.name,total:reportPurchases.filter(item=>group.id==='unclassified'?(!item.expenseCompanyId||!formCompanies.some(company=>company.id===item.expenseCompanyId)):item.expenseCompanyId===group.id).reduce((sum,item)=>sum+item.amount,0)})):[];
    const bytes=createCompanyReportPdf({card:selected.name,period:monthLabel(selectedStatementMonth),dueDate:selectedDueLabel,filter,groups,rows:reportRows.map(item=>({date:dateLabel(item.activityDate),description:item.description+(activityInstallmentLabel(item)?' · '+activityInstallmentLabel(item):''),company:reportCompanyName(item.expenseCompanyId),amount:item.amount}))});
    const name=safeReportFileName(`Despesas por empresa - ${selected.name} - ${selectedStatementMonth.slice(0,7)}`);
    const file=new File([bytes],name+'.pdf',{type:'application/pdf',lastModified:Date.now()});
    if(file.size!==bytes.byteLength||file.size===0)throw new Error('O PDF ficou vazio e não foi compartilhado.');
    return file;
  }
  async function shareCompanyReport() {
    if(reportShareLock.current)return;
    reportShareLock.current=true;setReportError(null);setReportSharing(true);
    try{
      // Synchronous PDF creation preserves the tap's user activation for Android.
      const file=companyReportFile();const data:ShareData={files:[file],title:file.name};
      if(typeof navigator.share!=='function'||navigator.canShare?.(data)!==true)throw new Error('O navegador não permite enviar arquivos diretamente. Use Salvar PDF como alternativa.');
      await navigator.share(data);
    }catch(error){if(!(error instanceof Error&&error.name==='AbortError'))setReportError(error instanceof Error?error.message:'Não foi possível compartilhar o PDF.');}
    finally{reportShareLock.current=false;setReportSharing(false);}
  }
  function saveCompanyReport(){
    setReportError(null);
    try{const file=companyReportFile(),url=URL.createObjectURL(file);const link=document.createElement('a');link.href=url;link.download=file.name;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),60000);}
    catch(error){setReportError(error instanceof Error?error.message:'Não foi possível salvar o PDF.');}
  }

  if (loading) return <LoadingState label="Carregando cartões…" />;
  const totalLimit = cards.reduce((sum, item) => sum + item.creditLimit, 0), totalUsed = cards.reduce((sum, item) => sum + item.committedAmount, 0), totalAvailable = cards.reduce((sum, item) => sum + item.availableLimit, 0);
  const cardFormFields = <div className="finance-form-grid"><Select label="Empresa" value={cardForm.companyId} onChange={(event) => setCardForm((current) => ({ ...current, companyId: event.target.value }))} options={companyOptions} required /><Input label="Nome do cartão" value={cardForm.name} onChange={(event) => setCardForm((current) => ({ ...current, name: event.target.value }))} required /><Select label="Instituição" value={cardForm.bankInstitution} onChange={(event) => setCardForm((current) => ({ ...current, bankInstitution: event.target.value as FinancialBankInstitution | '' }))} options={bankInstitutionOptions} required /><Select label="Tipo" value="card" disabled options={[{ value: 'card', label: 'Cartão' }]} /><Select label="Status" value={cardForm.status} disabled={dialog === 'create'} onChange={(event) => setCardForm((current) => ({ ...current, status: event.target.value === 'inactive' ? 'inactive' : 'active' }))} options={[{ value: 'active', label: 'Ativo' }, { value: 'inactive', label: 'Inativo' }]} /><Input label="Limite" type="number" min="0" step="0.01" value={cardForm.creditLimit} onChange={(event) => setCardForm((current) => ({ ...current, creditLimit: event.target.value }))} required /><Input label="Dia de fechamento da fatura" type="number" min={1} max={31} value={cardForm.closingDay} onChange={(event) => setCardForm((current) => ({ ...current, closingDay: event.target.value }))} required /><Input label="Dia de vencimento da fatura" type="number" min={1} max={31} value={cardForm.dueDay} onChange={(event) => setCardForm((current) => ({ ...current, dueDay: event.target.value }))} required /></div>;

  return <div className="cards-page"><PageHeader title="Cartões" actions={<>{__GESTAO_APP_VARIANT__ === 'secondary' && <Button variant="secondary" onClick={() => setBenefitCreateSignal(value => value + 1)}>+ Cartão de benefício</Button>}<Button onClick={openCreate}>Novo cartão</Button></>} />{error && <Feedback tone="danger" title="Cartões" message={error} />}{cards.length === 0 ? <EmptyState title="Nenhum cartão" message="Não há cartões ativos para exibir." /> : <>{PERSONAL_APP?<div className="financial-metric-grid"><FinancialMetricCard label="Limite total" value={currency.format(totalLimit)} icon={CreditCardIcon} tone="blue"/><FinancialMetricCard label="Utilizado" value={currency.format(totalUsed)} icon={Receipt} tone="orange"/><FinancialMetricCard label="Disponível" value={currency.format(totalAvailable)} icon={Wallet} tone={financialBalanceTone(totalAvailable)}/></div>:<div className="cards-page__summary"><Card><span>Limite total</span><strong>{currency.format(totalLimit)}</strong></Card><Card><span>Utilizado</span><strong className="cards-page__used">{currency.format(totalUsed)}</strong></Card><Card><span>Disponível</span><strong className="cards-page__available">{currency.format(totalAvailable)}</strong></Card></div>}<div className="cards-page__list">{cards.map((item) => { const visual = cardVisual(item.bankInstitution, item.name); return <div key={item.cardId} className={`cards-page__item bank-brand bank-brand--${visual.tone}`} data-sort-group="credit-card-global" data-sort-tenant={tenantId} data-sort-id={item.cardId}><SortableHandle itemId={item.cardId} tenantId={tenantId} group="credit-card-global" label={`Arrastar ${item.name} para reorganizar`} onReorder={reorder} /><Button variant="tertiary" className="cards-page__menu-trigger" aria-label={`Ações de ${item.name}`} onClick={() => setMenuCardId(menuCardId === item.cardId ? null : item.cardId)}>⋯</Button>{menuCardId === item.cardId && <div className="cards-page__menu"><Button variant="tertiary" onClick={() => openEdit(item)}>Editar</Button><Button variant="tertiary" className="is-danger" onClick={() => openDelete(item)}>Excluir</Button></div>}<Button variant="tertiary" className="cards-page__card" onClick={() => { void openDetails(item); }}><span className="bank-brand__mark"><BankLogo institution={item.bankInstitution} name={visual.institution} fallback={visual.mark} /></span><span className="cards-page__identity"><strong>{item.name}</strong><small>{item.companyName}</small><small>{visual.institution}</small></span><span className="cards-page__limits"><span><small>Limite</small><strong>{currency.format(item.creditLimit)}</strong></span><span><small>Utilizado</small><strong className="cards-page__used">{currency.format(item.committedAmount)}</strong></span><span><small>Disponível</small><strong className="cards-page__available">{currency.format(item.availableLimit)}</strong></span></span><span className="cards-page__chevron">›</span></Button></div>; })}{__GESTAO_APP_VARIANT__ === 'secondary' && <section aria-label="Cartões de benefício VR" className="cards-page__benefits"><PersonalBenefits companies={formCompanies} createSignal={benefitCreateSignal} /></section>}</div></>}

    <Dialog open={dialog === 'details' && selected !== null} title={selected ? selected.name : 'Fatura do cartão'} description={PERSONAL_APP?undefined:selected?.companyName} onClose={closeDialog} onBack={closeDialog} onRefresh={PERSONAL_APP&&selected?()=>{void loadDetails(selected,selectedStatementMonth,true,true);void load(true);}:undefined} variant={PERSONAL_APP?'personal-card-statement':undefined}>{selected && <div className={`statement-view statement-view--refreshed statement-print-surface${PERSONAL_APP?' statement-view--personal-polished':''}`} data-card-brand={PERSONAL_APP?cardVisual(selected.bankInstitution,selected.name).tone:undefined} ref={statementSurfaceRef}>
      {PERSONAL_APP&&<style>{personalStatementStyles}{`
@media screen and (min-width:1000px){.ui-dialog[data-variant="personal-card-statement"] .statement-approved-movements .statement-view__table-head,.ui-dialog[data-variant="personal-card-statement"] .statement-approved-movements .statement-view__row{grid-template-columns:88px minmax(0,1.6fr) minmax(0,1.15fr) minmax(0,1.15fr) minmax(58px,.65fr) minmax(66px,.65fr) minmax(100px,.9fr) 104px!important}}
@media screen{.ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-filter-toolbar .statement-view__filters{grid-template-columns:repeat(4,minmax(0,1fr))}.ui-dialog[data-variant="personal-card-statement"] .statement-view__actions .statement-action--refund{color:#087548}.ui-dialog[data-variant="personal-card-statement"] .statement-refund-total{font-size:.8rem;color:var(--success-text,#087548);font-weight:700}.ui-dialog[data-variant="personal-card-statement"] .statement-refund-total strong{font:inherit}}

@media screen {
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;align-items:stretch}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view__totals--refund-summary>.statement-total-card--refund{background:color-mix(in srgb,#16a34a 10%,var(--surface,#fff));border:1px solid #16a34a45}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view__totals--refund-summary>.statement-total-card--refund strong{color:var(--success-text,#087548)}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view__totals--refund-summary>.statement-total-card--refund .statement-tile-icon{color:#087548;background:#16a34a20}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view__totals--refund-summary>.statement-total-card--payment{background:color-mix(in srgb,#2563eb 8%,var(--surface,#fff));border:1px solid #2563eb40}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view__totals--refund-summary>.statement-total-card--payment strong{color:var(--primary,#2563eb)}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view__totals--refund-summary>.statement-total-card--payment .statement-tile-icon{color:#2563eb;background:#2563eb1c}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view__totals--refund-summary>.statement-total-card--open strong{color:var(--warning-text,#b7791f)}
}
@media screen and (min-width:761px) and (max-width:1149px){
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary>.statement-total-card{grid-template-columns:minmax(0,1fr);gap:4px;padding:8px 10px 8px 42px;min-height:54px}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary .statement-total-card strong{text-align:left}
}
@media screen and (max-width:760px){
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary{grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;align-items:stretch}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary>.statement-total-card{display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:auto 1fr;align-content:start;align-items:center;min-width:0;min-height:49px;padding:7px 4px;gap:5px}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary .statement-total-card strong{display:block;font-size:clamp(.62rem,2.65vw,.95rem);letter-spacing:-.025em;white-space:normal;overflow-wrap:anywhere;text-align:left;line-height:1.2}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary .ui-card__title{font-size:clamp(.60rem,2.6vw,.8rem);line-height:1.15;white-space:normal;overflow-wrap:normal}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary .statement-tile-icon{display:none}
}
@media screen and (max-width:375px){
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary{gap:3px}
 .ui-dialog[data-variant="personal-card-statement"] .statement-view--personal-polished .statement-view__totals--refund-summary>.statement-total-card{padding:6px 3px;gap:4px}
}
@media print{
 .statement-view__totals.statement-view__totals--refund-summary{grid-template-columns:repeat(4,minmax(0,1fr))!important}
 .statement-view__totals.statement-view__totals--refund-summary>.statement-total-card--refund{background:#ecfdf5!important;border:1px solid #bbf7d0!important}
 .statement-view__totals.statement-view__totals--refund-summary>.statement-total-card--refund strong{color:#047857!important}
 .statement-view__totals.statement-view__totals--refund-summary>.statement-total-card--payment{background:#eff6ff!important;border:1px solid #bfdbfe!important}
 .statement-view__totals.statement-view__totals--refund-summary>.statement-total-card--payment strong{color:#1d4ed8!important}
 .statement-view__totals.statement-view__totals--refund-summary>.statement-total-card--open{background:#fffbeb!important;border:1px solid #fde68a!important}
 .statement-view__totals.statement-view__totals--refund-summary>.statement-total-card--open strong{color:#92400e!important}
}
`}</style>}
      {PERSONAL_APP&&<div className="statement-view__top-actions statement-polished-toolbar">
       <div className="statement-card-navigation" role="group" aria-label="Navegar entre cartões">
        {cardNeighbors.previous&&<Button className="statement-action--navigate" size="sm" variant="secondary" disabled={detailsLoading} title={cardNeighbors.previous.name} onClick={()=>{if(cardNeighbors.previous)void openDetails(cardNeighbors.previous,selectedStatementMonth);}}><ChevronLeft size={16} aria-hidden="true"/>Cartão anterior</Button>}
        {cardNeighbors.next&&<Button className="statement-action--navigate" size="sm" variant="secondary" disabled={detailsLoading} title={cardNeighbors.next.name} onClick={()=>{if(cardNeighbors.next)void openDetails(cardNeighbors.next,selectedStatementMonth);}}>Próximo cartão<ChevronRight size={16} aria-hidden="true"/></Button>}
       </div>
       <div className="statement-operation-actions">
        <Button className="statement-action--add" size="sm" disabled={detailsLoading} onClick={()=>{setQuickEntryCard(selected);setDialog(null);}}><Plus size={16} aria-hidden="true"/>Adicionar lançamento</Button>
        <Button className="statement-action--report" size="sm" variant="secondary" disabled={detailsLoading||!!detailsError} onClick={()=>{setReportCompanyId("all");setReportError(null);setDialog("companyReport");}}><FileText size={16} aria-hidden="true"/>Relatório por empresa — PDF</Button>
        <Button className="statement-action--print" size="sm" disabled={detailsLoading||!!detailsError} onClick={printStatement}><Printer size={16} aria-hidden="true"/>Imprimir</Button>
        <Button className="statement-action--share" size="sm" variant="secondary" disabled={detailsLoading||!!detailsError} onClick={shareStatement}><Share2 size={16} aria-hidden="true"/>Compartilhar PDF</Button>
       </div>
      </div>}
      {PERSONAL_APP&&detailsError&&!detailsLoading&&(activities.length>0||statements.length>0)&&<Feedback tone="warning" title="Atualização da fatura" message={detailsError}/>}
      {detailsLoading ? <LoadingState label="Carregando fatura…" /> : PERSONAL_APP&&detailsError&&activities.length===0&&statements.length===0 ? <><Feedback tone="danger" title="Fatura indisponível" message={detailsError}/><Button onClick={()=>{void loadDetails(selected,selectedStatementMonth);}}>Tentar novamente</Button></> : <>{!PERSONAL_APP&&<div className="statement-view__top-actions"><Button onClick={() => { setQuickEntryCard(selected); setDialog(null); }}>+ Adicionar lançamento</Button><Button variant="secondary" onClick={() => {setReportCompanyId("all");setReportError(null);setDialog("companyReport");}}>Relatório por empresa — PDF</Button><Button onClick={printStatement}>Imprimir</Button><Button variant="secondary" onClick={shareStatement}>Compartilhar PDF</Button></div>}<div className="statement-view__hero"><div className="statement-view__identity">{PERSONAL_APP?<span key={selected.cardId} className={`statement-view__bank-symbol statement-local-bank-logo bank-brand--${cardVisual(selected.bankInstitution,selected.name).tone}${personalCardLogo(cardVisual(selected.bankInstitution,selected.name).tone)?'':' statement-view__logo-fallback'}`}>{personalCardLogo(cardVisual(selected.bankInstitution,selected.name).tone)&&<img className="statement-view__mercadopago-logo" src={personalCardLogo(cardVisual(selected.bankInstitution,selected.name).tone)} alt={cardVisual(selected.bankInstitution,selected.name).institution} onError={event=>{event.currentTarget.style.display='none';event.currentTarget.parentElement?.classList.add('statement-view__logo-fallback');}}/>}<span className="statement-view__logo-fallback-text">{cardVisual(selected.bankInstitution,selected.name).mark}</span></span>:<span key={selected.cardId} className={`statement-view__bank-symbol bank-brand--${cardVisual(selected.bankInstitution, selected.name).tone}`}><img key={selected.cardId} className="statement-view__mercadopago-logo" src={`https://cdn.simpleicons.org/${({ renner: 'lojasrenner', cea: 'cea', havan: 'havan', mercadopago: 'mercadopago', nubank: 'nubank', itau: 'itau', inter: 'bancointer', caixa: 'caixa', santander: 'santander' } as Record<string, string>)[cardVisual(selected.bankInstitution, selected.name).tone] ?? 'creditcard'}/${PERSONAL_APP&&cardVisual(selected.bankInstitution, selected.name).tone==='nubank'?'820AD1':'009EE3'}`} alt={cardVisual(selected.bankInstitution, selected.name).institution} onError={(event) => { event.currentTarget.style.display = 'none'; event.currentTarget.parentElement?.classList.add('statement-view__logo-fallback'); }} /><span className="statement-view__logo-fallback-text">{cardVisual(selected.bankInstitution, selected.name).mark}</span></span>}<div><strong>{selected.name}</strong>{!PERSONAL_APP&&<span>{selected.companyName} · Cartão de crédito</span>}</div></div><div className="statement-metric statement-metric--limit"><small>{PERSONAL_APP&&<CreditCardIcon size={17} aria-hidden="true"/>}Limite total</small><strong>{currency.format(selected.creditLimit)}</strong></div><div className="statement-metric statement-metric--used"><small>{PERSONAL_APP&&<Layers size={17} aria-hidden="true"/>}Utilizado</small><strong>{currency.format(selected.committedAmount)}</strong>{PERSONAL_APP&&selected.creditLimit>0&&<span className="statement-brand-percent">{(selected.committedAmount/selected.creditLimit*100).toLocaleString("pt-BR",{maximumFractionDigits:2})}% do limite</span>}</div><div className="statement-metric statement-metric--available"><small>{PERSONAL_APP&&<Wallet size={17} aria-hidden="true"/>}Disponível</small><strong>{currency.format(selected.availableLimit)}</strong>{PERSONAL_APP&&selected.creditLimit>0&&<span className="statement-brand-percent">{(selected.availableLimit/selected.creditLimit*100).toLocaleString("pt-BR",{maximumFractionDigits:2})}% do limite</span>}</div><div className="statement-view__usage"><span>{selected.creditLimit > 0 ? `${(selected.committedAmount / selected.creditLimit * 100).toFixed(1).replace(".", ",")}% utilizado` : "Sem limite"}</span><progress max={Math.max(selected.creditLimit, 1)} value={Math.max(0, Math.min(selected.committedAmount, Math.max(selected.creditLimit, 1)))} /></div></div><div className={PERSONAL_APP?"statement-approved-controls":"statement-filter-toolbar--legacy"}><div className="statement-view__dates"><Card title="Fechamento" className="statement-date-card statement-date-card--closing">{PERSONAL_APP&&<CalendarDays className="statement-tile-icon" size={19} aria-hidden="true"/>}<strong>Dia {selected.closingDay}</strong></Card><Card title="Vencimento" className="statement-date-card statement-date-card--due">{PERSONAL_APP&&<CalendarDays className="statement-tile-icon" size={19} aria-hidden="true"/>}<strong>{PERSONAL_APP?selectedDueLabel:`Dia ${selected.dueDay}`}</strong></Card></div>{selectableMonths.length>0&&<div className={PERSONAL_APP?"statement-filter-toolbar":"statement-filter-toolbar--legacy"}><div className="statement-view__period"><Button variant="secondary" onClick={() => moveMonth(1)} disabled={currentMonthIndex >= selectableMonths.length - 1}>‹</Button><Select label="Período" className={PERSONAL_APP?"statement-period-select":undefined} icon={PERSONAL_APP?<FileText size={17}/>:undefined} value={selectedStatementMonth} onChange={(event) => setSelectedStatementMonth(event.target.value)} options={selectableMonths.map((month) => { const nextMonth = shiftMonth(currentMonth, 1); const label = PERSONAL_APP ? `${personalStatementStatus(month,currentMonth,nextMonth,statements.find(statement=>statement.statementMonth===month),activities)} · ${monthLabel(month)}` : month < currentMonth ? `Fatura paga · ${monthLabel(month)}` : month === currentMonth ? `Fatura fechada · ${monthLabel(month)}` : month === nextMonth ? `Fatura atual · ${monthLabel(month)}` : monthLabel(month); return { value: month, label }; })} /><Button variant="secondary" onClick={() => moveMonth(-1)} disabled={currentMonthIndex <= 0}>›</Button></div><div className="statement-view__filters"><Button variant={activityFilter === 'all' ? 'primary' : 'secondary'} size="sm" onClick={() => setActivityFilter('all')}>Todas {!PERSONAL_APP&&monthActivities.length}</Button><Button variant={activityFilter === 'purchase' ? 'primary' : 'secondary'} size="sm" onClick={() => setActivityFilter('purchase')}>Compras {!PERSONAL_APP&&monthActivities.filter((x) => x.activityType === 'purchase').length}</Button><Button variant={activityFilter === 'payment' ? 'primary' : 'secondary'} size="sm" onClick={() => setActivityFilter('payment')}>Pagamentos {!PERSONAL_APP&&monthActivities.filter((x) => x.activityType === 'payment').length}</Button>{PERSONAL_APP&&<Button variant={activityFilter==='refund'?'primary':'secondary'} size="sm" onClick={()=>setActivityFilter('refund')}>Estornos</Button>}</div></div>}</div>{selectableMonths.length === 0 ? <EmptyState title="Nenhuma movimentação" message="Este cartão ainda não possui movimentações." /> : <><div className={`statement-view__totals${PERSONAL_APP?' statement-view__totals--refund-summary':''}`}><Card title={PERSONAL_APP?"Fatura bruta":"Fatura"} className="statement-total-card statement-total-card--bill">{PERSONAL_APP&&<Receipt className="statement-tile-icon" size={19} aria-hidden="true"/>}<strong>{currency.format(PERSONAL_APP?selectedGrossTotal:selectedTotal)}</strong></Card>{PERSONAL_APP&&<Card title="Estornos" className="statement-total-card statement-total-card--refund"><RotateCcw className="statement-tile-icon" size={19} aria-hidden="true"/><strong>{currency.format(Math.max(0,refundTotal))}</strong></Card>}<Card title="Pagamentos" className="statement-total-card statement-total-card--payment">{PERSONAL_APP&&<Download className="statement-tile-icon" size={19} aria-hidden="true"/>}<strong>{currency.format(selectedPaymentTotal)}</strong></Card><Card title="Em aberto" className="statement-total-card statement-total-card--open">{PERSONAL_APP&&<Hourglass className="statement-tile-icon" size={19} aria-hidden="true"/>}<strong>{currency.format(PERSONAL_APP?selectedRemainingTotal:Math.max(0, selectedTotal - selectedPaymentTotal))}</strong></Card></div><div className={PERSONAL_APP?"statement-approved-movements":"statement-filter-toolbar--legacy"}><div className="statement-view__activity-heading"><strong>{PERSONAL_APP&&<List size={20} aria-hidden="true"/>}Movimentações da fatura ({filteredActivities.length})</strong><Input label="Buscar lançamento" icon={PERSONAL_APP?<Search size={17}/>:undefined} value={statementSearch} onChange={(event) => setStatementSearch(event.target.value)} placeholder={PERSONAL_APP?"Filtrar por descrição, categoria, fornecedor, responsável ou valor…":"Descrição, fornecedor ou empresa..."} /></div><div className="statement-view__table-head"><span>Data</span><span className={PERSONAL_APP?"statement-description-heading":undefined}>Descrição</span>{PERSONAL_APP&&<><span className="statement-separated-heading">Fornecedor / origem</span><span className="statement-separated-heading">Categoria</span></>}<span>Parcela</span><span>{PERSONAL_APP?'Responsável':'Empresa'}</span><span>Valor</span><span>Ações</span></div><div className="statement-view__list">{filteredActivities.map((item) => <div key={item.activityKey} className="statement-view__row" data-category-tone={PERSONAL_APP?(item.activityType==='payment'||isRefund(item)?'payment':cardCategoryTone(categoryById.get(item.categoryId??''))):undefined}><span className="statement-view__row-date">{dateLabel(item.activityDate)}</span><div className="statement-view__copy"><strong>{item.activityType === 'payment' ? 'Pagamento recebido' : item.description}</strong>{PERSONAL_APP&&isRefund(item)&&item.installmentCount!==null&&item.installmentCount>1&&<small className="statement-refund-total">Crédito original: {currency.format(Math.abs(item.sourceTotalAmount))}</small>}<span className={PERSONAL_APP?"statement-print-description":undefined}>{item.counterpartyName ?? (item.activityType === "payment" ? "Pagamento da fatura" : "Compra")}{PERSONAL_APP&&item.activityType==='purchase'&&categoryById.get(item.categoryId??'')&&<span className="statement-category-label"> · {categoryById.get(item.categoryId??'')}</span>}</span></div>{PERSONAL_APP&&<>
 <span className="statement-row-supplier" title={item.counterpartyName??undefined}><span className="statement-mobile-field-label">Fornecedor / origem</span><span className="statement-separated-value">{item.counterpartyName||(item.activityType==='payment'?'Pagamento da fatura':'—')}</span></span>
 <span className="statement-row-category"><span className="statement-mobile-field-label">Categoria</span><span className="statement-category-chip"><StatementCategoryIcon category={categoryById.get(item.categoryId??'')} description={item.description} payment={item.activityType==='payment'}/>{item.activityType==='payment'?'Pagamento':isRefund(item)?'Estorno':categoryById.get(item.categoryId??'')??'—'}</span></span>
 </>}<span className="statement-view__row-installment">{activityInstallmentLabel(item) || "—"}</span><span className="statement-view__row-company">{PERSONAL_APP?(item.activityType==='payment'?'—':responsibleById.get(item.costCenterId??'')??(item.costCenterId?'Não identificado':'Sem responsável')):item.activityType === "payment" ? "Pagamento" : reportCompanyName(item.expenseCompanyId)}</span><strong className={item.activityType === 'payment' || isRefund(item) ? 'statement-view__positive' : PERSONAL_APP?'statement-view__negative':''}>{item.activityType === 'payment' || isRefund(item) ? '+' : '-'} {currency.format(Math.abs(item.amount))}</strong><div className="statement-view__actions">{PERSONAL_APP&&item.activityType==='purchase'&&item.amount>0&&<Button variant="tertiary" size="sm" className="statement-action--refund" title="Registrar estorno" aria-label="Registrar estorno" onClick={()=>{void openRefund(item);}}><RotateCcw size={16} aria-hidden="true"/></Button>}{(!PERSONAL_APP||!isRefund(item))&&<Button variant="tertiary" size="sm" aria-label="Editar movimentação" onClick={() => { void openActivityEdit(item); }}>{PERSONAL_APP?<Pencil size={16} aria-hidden="true"/>:"✎"}</Button>}<Button variant="tertiary" size="sm" className="is-danger" aria-label="Excluir movimentação" onClick={() => openActivityDelete(item)}>{PERSONAL_APP?<Trash2 size={16} aria-hidden="true"/>:"⌫"}</Button></div></div>)}</div></div></>}</>}</div>}</Dialog>

    <Dialog open={dialog === 'companyReport' && selected !== null} title="Relatório por empresa — PDF" description={selected?.name} onClose={() => setDialog('details')} onBack={() => setDialog('details')}>
      {selected && <div>
        <div className="company-report__toolbar"><Select label="Empresa responsável" value={reportCompanyId} onChange={(event) => {setReportCompanyId(event.target.value);setReportError(null);}} options={[{value:'all',label:'Todas as empresas'},...reportCompanies.map((company)=>({value:company.id,label:companyName(company)})),...(reportUnclassified?[{value:'unclassified',label:'Não classificado'}]:[])]} /><div className="company-report__toolbar-actions"><Button loading={reportSharing} disabled={detailsLoading} onClick={() => {void shareCompanyReport();}}>Gerar / compartilhar PDF</Button><Button variant="secondary" disabled={reportSharing||detailsLoading} onClick={saveCompanyReport}>Salvar PDF</Button><Button variant="secondary" onClick={() => window.print()}>Imprimir</Button><Button variant="secondary" onClick={() => setDialog('details')}>Voltar à fatura</Button></div></div>
        {reportError&&<Feedback tone="danger" title="Não foi possível compartilhar" message={reportError} persistent/>}
        <div className="company-report-print-surface company-report__style-1">
          <div className="company-report__masthead"><div><h2 className="company-report__style-2">Relatório de despesas por empresa</h2><p className="company-report__style-3"><strong>Cartão:</strong> {selected.name} · <strong>Fatura:</strong> {monthLabel(selectedStatementMonth)} · <strong>Filtro:</strong> {reportCompanyId==='all'?'Todas as empresas':reportCompanyId==='unclassified'?'Não classificado':reportCompanyName(reportCompanyId)}</p></div><div className="company-report__grand-total"><span>Total selecionado</span><strong>{currency.format(reportTotal)}</strong></div></div>
          
          <div className="company-report__summary"><div className="company-report__summary-card"><span>Compras</span><strong>{reportRows.length}</strong></div>{reportCompanyId==='all' && <div className="company-report__style-4">{[...reportCompanies.map((company)=>({id:company.id,name:companyName(company)})),...(reportUnclassified?[{id:'unclassified',name:'Não classificado'}]:[])].map((company)=><p key={company.id} className="company-report__style-5"><strong>{company.name}:</strong> {currency.format(reportPurchases.filter((item)=>company.id==='unclassified'?(!item.expenseCompanyId||!formCompanies.some((c)=>c.id===item.expenseCompanyId)):item.expenseCompanyId===company.id).reduce((sum,item)=>sum+item.amount,0))}</p>)}</div>}</div>
          <table className="company-report__style-6">
            <thead><tr><th className="company-report__style-7">Data</th><th className="company-report__style-8">Descrição / parcela</th><th className="company-report__style-9">Empresa</th><th className="company-report__style-10">Valor</th></tr></thead>
            <tbody>{reportRows.map((item)=><tr key={item.activityKey}><td className="company-report__style-11">{dateLabel(item.activityDate)}</td><td className="company-report__style-12">{item.description}{activityInstallmentLabel(item)?' · '+activityInstallmentLabel(item):''}</td><td className="company-report__style-13">{reportCompanyName(item.expenseCompanyId)}</td><td className="company-report__style-14">{currency.format(item.amount)}</td></tr>)}</tbody>
          </table>
          {reportRows.length===0 && <p>Nenhuma compra encontrada neste filtro.</p>}
          <p className="company-report__style-15">Total selecionado: {currency.format(reportTotal)}</p>
          <p className="company-report__style-16">Valores das parcelas desta fatura. Pagamentos não são contabilizados como compras. Lançamentos sem empresa identificada aparecem como “Não classificado”.</p>
        </div>
        </div>}
    </Dialog>
    {quickEntryCard && <QuickEntryDialog open companies={formCompanies} initialCompanyId={quickEntryCard.companyId} allCompaniesMode initialPaymentMethod="credit" initialCardRef={`${quickEntryCard.companyId}::${quickEntryCard.cardId}`} embedded onClose={() => { const card = quickEntryCard; setQuickEntryCard(null); setDialog('details'); if (card) { void loadDetails(card, selectedStatementMonth,true); void load(true); } }} />}

    <Dialog open={dialog === 'activityEdit' && selectedActivity !== null} title={selectedActivity?.activityType === 'purchase' ? 'Editar compra' : 'Editar pagamento'} editSummary={selectedActivity?.activityType==='payment'?{name:activityForm.description||'Pagamento da fatura',subtitle:selected?.name??'Cartão',details:[{label:'Data',value:activityForm.date?dateLabel(activityForm.date):'—'}],amount:activityForm.amount&&Number.isFinite(money(activityForm.amount))?currency.format(money(activityForm.amount)):'—',amountLabel:'Valor do pagamento'}:undefined} variant={PERSONAL_APP&&selectedActivity?.activityType==='purchase'?'personal-purchase-edit':undefined} description={PERSONAL_APP&&selectedActivity?.activityType==='purchase'?'Altere as informações do lançamento':undefined} loading={saving} onClose={() => setDialog('details')} onBack={() => setDialog('details')} footer={<><Button variant="secondary" disabled={saving} onClick={() => setDialog('details')}>{PERSONAL_APP&&selectedActivity?.activityType==='purchase'&&<X size={17} aria-hidden="true"/>}Cancelar</Button><Button disabled={saving} onClick={() => { void saveActivity(); }}>{PERSONAL_APP&&selectedActivity?.activityType==='purchase'?<><Save size={17} aria-hidden="true"/>Salvar alterações</>:"Salvar"}</Button></>}>
      {PERSONAL_APP&&selectedActivity?.activityType==='purchase' ? <div className="purchase-edit-layout">
        <style>{purchaseEditStyles}</style>
        {error&&<div className="purchase-edit-feedback"><Feedback tone="danger" title="Não foi possível concluir" message={error} persistent/></div>}
        <aside className="purchase-edit-summary">
          <div className="purchase-edit-summary__identity"><span className="purchase-edit-summary__symbol"><ShoppingCart size={27} aria-hidden="true"/></span><div><h3>{activityForm.description||'Compra no cartão'}</h3><p>Compra no cartão de crédito</p></div></div>
          <dl className="purchase-edit-summary__details">
            <div><dt><CreditCardIcon size={17}/>Cartão</dt><dd>{purchaseCardOptions.find(option=>option.value===activityForm.cardId)?.label??'—'}</dd></div>
            <div><dt><CalendarDays size={17}/>Data da compra</dt><dd>{activityForm.date?dateLabel(activityForm.date):'—'}</dd></div>
            <div><dt><Tag size={17}/>Categoria</dt><dd><span className="purchase-edit-category">{purchaseCategoryOptions.find(option=>option.value===activityForm.categoryId)?.label??'Não selecionada'}</span></dd></div>
            <div><dt><Building2 size={17}/>Empresa</dt><dd>{companyOptions.find(option=>option.value===activityForm.expenseCompanyId)?.label??'—'}</dd></div>
            <div><dt><UserRound size={17}/>Responsável</dt><dd>{purchaseCostCenterOptions.find(option=>option.value===activityForm.costCenterId)?.label??'—'}</dd></div>
            <div><dt><Layers size={17}/>Parcelas</dt><dd>{activityForm.installmentCount||'—'}</dd></div>
          </dl>
          <div className="purchase-edit-summary__amount"><Wallet size={25} aria-hidden="true"/><div><span>Valor da compra</span><strong>{activityForm.amount&&Number.isFinite(money(activityForm.amount))?currency.format(money(activityForm.amount)):'—'}</strong></div></div>
        </aside>
        <section className="purchase-edit-form" aria-label="Dados da compra">
          <h3 className="purchase-edit-form__title"><Info size={20} aria-hidden="true"/>Dados da compra</h3>
          <fieldset disabled={saving} className="purchase-edit-fields">
            <Input label="Data da compra" type="date" value={activityForm.date} onChange={(event) => setActivityForm((current) => ({ ...current, date: event.target.value }))} required />
            <Input label="Descrição" value={activityForm.description} onChange={(event) => setActivityForm((current) => ({ ...current, description: event.target.value }))} required />
            <Input label="Valor" type="number" min="0.01" step="0.01" value={activityForm.amount} onChange={(event) => setActivityForm((current) => ({ ...current, amount: event.target.value }))} required />
            <Select label="Cartão" value={activityForm.cardId} onChange={(event) => setActivityForm((current) => ({ ...current, cardId: event.target.value }))} options={purchaseCardOptions} required />
            <Select label="Empresa" value={activityForm.expenseCompanyId} onChange={(event) => { void changeActivityExpenseCompany(event.target.value); }} options={companyOptions} required />
            <div className="purchase-edit-field--category"><Select label="Categoria" value={activityForm.categoryId} onChange={(event) => setActivityForm((current) => ({ ...current, categoryId: event.target.value }))} options={purchaseCategoryOptions} required /></div>
            <Input label="Pagador / origem" value={activityForm.counterparty} onChange={(event) => setActivityForm((current) => ({ ...current, counterparty: event.target.value }))} />
            <Select label={PERSONAL_APP ? "Responsável" : "Obra / Centro de custo"} value={activityForm.costCenterId} onChange={(event) => setActivityForm((current) => ({ ...current, costCenterId: event.target.value }))} options={purchaseCostCenterOptions} />
            <Input label="Parcelas" type="number" min={1} max={120} step={1} value={activityForm.installmentCount} onChange={(event) => setActivityForm((current) => ({ ...current, installmentCount: event.target.value }))} required />
            <div className="purchase-edit-field--notes"><Input label="Observações" placeholder="Adicione uma observação (opcional)" value={activityForm.notes} onChange={(event) => setActivityForm((current) => ({ ...current, notes: event.target.value }))} /></div>
          </fieldset>
        </section>
      </div> : selectedActivity?.activityType === 'purchase' ? <div className="finance-form-grid"><Input label="Data" type="date" value={activityForm.date} onChange={(event) => setActivityForm((current) => ({ ...current, date: event.target.value }))} required /><Input label="Descrição" value={activityForm.description} onChange={(event) => setActivityForm((current) => ({ ...current, description: event.target.value }))} required /><Input label="Valor" type="number" min="0.01" step="0.01" value={activityForm.amount} onChange={(event) => setActivityForm((current) => ({ ...current, amount: event.target.value }))} required /><Input label="Pagador / origem" value={activityForm.counterparty} onChange={(event) => setActivityForm((current) => ({ ...current, counterparty: event.target.value }))} /><Select label="Empresa" value={activityForm.expenseCompanyId} onChange={(event) => { void changeActivityExpenseCompany(event.target.value); }} options={companyOptions} required /><Select label="Cartão" value={activityForm.cardId} onChange={(event) => setActivityForm((current) => ({ ...current, cardId: event.target.value }))} options={purchaseCardOptions} required /><Select label="Categoria" value={activityForm.categoryId} onChange={(event) => setActivityForm((current) => ({ ...current, categoryId: event.target.value }))} options={purchaseCategoryOptions} required /><Select label={PERSONAL_APP ? "Responsável" : "Obra / Centro de custo"} value={activityForm.costCenterId} onChange={(event) => setActivityForm((current) => ({ ...current, costCenterId: event.target.value }))} options={purchaseCostCenterOptions} /><Input label="Parcelas" type="number" min={1} max={120} step={1} value={activityForm.installmentCount} onChange={(event) => setActivityForm((current) => ({ ...current, installmentCount: event.target.value }))} required /><Input label="Observações" value={activityForm.notes} onChange={(event) => setActivityForm((current) => ({ ...current, notes: event.target.value }))} /></div> : <div className="finance-form-grid"><Input label="Data" type="date" value={activityForm.date} onChange={(event) => setActivityForm((current) => ({ ...current, date: event.target.value }))} required /><Input label="Observação" value={activityForm.description} onChange={(event) => setActivityForm((current) => ({ ...current, description: event.target.value }))} /><Input label="Valor" type="number" min="0.01" step="0.01" value={activityForm.amount} onChange={(event) => setActivityForm((current) => ({ ...current, amount: event.target.value }))} required /></div>}
    </Dialog>
    <Dialog open={dialog==='refund'&&refundSource!==null} title="Registrar estorno" description={selected?.name??'Cartão'} loading={saving||refundLoading} onClose={closeRefund} onBack={closeRefund} footer={<><Button variant="secondary" disabled={saving} onClick={closeRefund}>Cancelar</Button><Button variant="success" loading={saving} disabled={refundLoading||refundMax<=0} onClick={()=>{void saveRefund();}}><RotateCcw size={17}/>Confirmar estorno</Button></>}>
      <div className="finance-form-grid">
        {refundSource&&<div style={{gridColumn:'1/-1',display:'grid',gap:8,padding:16,border:'1px solid #b9dfc9',borderRadius:12,background:'#e8f7ee',color:'#145a37'}}><strong>{refundSource.description}</strong><span>Compra registrada: {currency.format(refundSource.sourceTotalAmount)}</span><strong>Saldo estornável: {currency.format(refundMax)}</strong></div>}
        {refundError&&<div style={{gridColumn:'1/-1'}}><Feedback tone="danger" title="Estorno" message={refundError} persistent/></div>}
        {refundLoading?<LoadingState label="Conferindo estornos anteriores…"/>:<>
          <Input label="Valor devolvido (R$)" type="number" min="0.01" max={refundMax} step="0.01" value={refundForm.amount} onChange={e=>setRefundForm(form=>({...form,amount:e.target.value}))} required/>
          <Button variant="secondary" disabled={refundMax<=0} onClick={()=>setRefundForm(form=>({...form,amount:String(refundMax)}))}>Usar saldo estornável total</Button>
          <Input label="Data do estorno" type="date" max={localDate()} value={refundForm.date} onChange={e=>setRefundForm(form=>({...form,date:e.target.value}))} required/>
          <Select label="Fatura em que o crédito apareceu" value={refundForm.month} onChange={e=>setRefundForm(form=>({...form,month:e.target.value}))} options={[...new Set([refundForm.month,...selectableMonths].filter(Boolean))].sort((a,b)=>b.localeCompare(a)).map(month=>({value:month,label:monthLabel(month)}))} required/>
          <Select label="Responsável" value={refundForm.responsible} onChange={e=>setRefundForm(form=>({...form,responsible:e.target.value}))} options={[{value:'',label:'Selecione o responsável'},...statementResponsibles.filter(person=>person.status==='active'&&person.companyId===selected?.companyId&&person.tenantId===selected?.tenantId).map(person=>({value:person.id,label:person.name}))]} required/>
          <Input label="Observação (opcional)" value={refundForm.notes} onChange={e=>setRefundForm(form=>({...form,notes:e.target.value}))}/>
          <div style={{gridColumn:'1/-1'}}><Feedback tone="info" title="Parcelas preservadas" message="O crédito abate a fatura selecionada. Se ultrapassar o saldo a pagar, o excedente será aplicado às faturas seguintes conhecidas. Não é uma receita bancária nem pagamento."/></div>
          {refundForm.amount&&money(refundForm.amount)>0&&money(refundForm.amount)<=refundMax&&<div style={{gridColumn:'1/-1',display:'grid',gap:5,padding:12,borderRadius:10,background:'var(--surface-subtle,#f4f7fa)'}}><span>Saldo ainda estornável após este lançamento</span><strong>{currency.format(refundMax-money(refundForm.amount))}</strong></div>}
        </>}
      </div>
    </Dialog>
    <Dialog open={dialog === 'activityDelete' && selectedActivity !== null} title={selectedActivity&&isRefund(selectedActivity)?'Excluir estorno':'Excluir movimentação'} loading={saving} onClose={() => setDialog('details')} onBack={() => setDialog('details')} footer={<><Button variant="secondary" onClick={() => setDialog('details')}>Cancelar</Button><Button variant="danger" onClick={() => { void deleteActivity(); }}>Excluir</Button></>}>{error&&<Feedback tone="danger" title="Não foi possível excluir" message={error} persistent/>}<p>{selectedActivity&&isRefund(selectedActivity)?'Excluir este estorno remove o crédito inteiro de todas as faturas afetadas, sem excluir a compra original. A operação é bloqueada se houver pagamentos vinculados.':'Excluir esta movimentação atualizará automaticamente a fatura e os saldos relacionados.'}</p></Dialog>
    <Dialog open={dialog === 'create'} title="Novo cartão" onClose={closeDialog} onBack={closeDialog} loading={saving} footer={<><Button variant="secondary" onClick={closeDialog}>Cancelar</Button><Button onClick={() => { void saveCreate(); }}>Salvar cartão</Button></>}>{cardFormFields}</Dialog>
    <Dialog open={dialog === 'edit' && selected !== null} title="Editar cartão" editSummary={{name:cardForm.name||'Cartão',subtitle:'Cadastro do cartão',details:[{label:'Fechamento',value:'Dia '+cardForm.closingDay},{label:'Vencimento',value:'Dia '+cardForm.dueDay}],amount:cardForm.creditLimit&&Number.isFinite(money(cardForm.creditLimit))?currency.format(money(cardForm.creditLimit)):'—',amountLabel:'Limite total'}} onClose={closeDialog} onBack={closeDialog} loading={saving} footer={<><Button variant="secondary" onClick={closeDialog}>Cancelar</Button><Button onClick={() => { void saveEdit(); }}>Salvar alterações</Button></>}>{cardFormFields}</Dialog>
    <Dialog open={dialog === 'delete' && selected !== null} title="Excluir cartão" onClose={closeDialog} onBack={closeDialog} loading={saving} footer={<><Button variant="secondary" onClick={closeDialog}>Cancelar</Button><Button variant="danger" onClick={() => { void confirmDelete(); }}>Excluir cartão</Button></>}><p>O cartão será desativado para preservar o histórico financeiro.</p></Dialog>
  </div>;
}