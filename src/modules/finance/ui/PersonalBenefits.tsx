import { useCallback, useEffect, useState } from 'react';
import { Wallet, Layers, Coins, ShoppingCart, TrendingUp, CalendarDays, Download, List, Search, CreditCard, Utensils } from 'lucide-react';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import { Button } from '../../../shared/ui/Button';
import { Dialog } from '../../../shared/ui/Dialog';
import './personal-benefits.css';

export type BenefitCard = { id: string; tenant_id: string; company_id: string; name: string; provider: string; opening_balance: number; status: string };
type RecurringCredit = { id: string; card_id: string; description: string; amount: number; day_of_month: number; active: boolean;cost_center_id?:string|null };
type BenefitMovement = { id: string; card_id: string; movement_date: string; description: string; amount: number; direction: 'credit' | 'debit';cost_center_id?:string|null };
const brl = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
export const benefitBalance = (card: BenefitCard, movements: BenefitMovement[]) =>
  Number(card.opening_balance) + movements.filter(m => m.card_id === card.id).reduce((sum, m) => sum + Number(m.amount) * (m.direction === 'credit' ? 1 : -1), 0);

export function PersonalBenefits({ companies, createSignal = 0 }: { companies: readonly CompanySummary[]; createSignal?: number }) {
  const [cards, setCards] = useState<BenefitCard[]>([]);
  const [movements, setMovements] = useState<BenefitMovement[]>([]);
  const [recurring, setRecurring] = useState<RecurringCredit[]>([]);
  const [responsibles,setResponsibles]=useState<{id:string;name:string;company_id:string;status:string}[]>([]);
  const [creditResponsible,setCreditResponsible]=useState<Record<string,string>>({});
  const [recurringAmount, setRecurringAmount] = useState<Record<string,string>>({});
  const [recurringDay, setRecurringDay] = useState<Record<string,string>>({});
  const [name, setName] = useState('VR Alimentação');
  const [companyId, setCompanyId] = useState('');
  const [opening, setOpening] = useState('0');
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selectedCard, setSelectedCard] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [movementFilter,setMovementFilter]=useState<'all'|'credit'|'debit'>('all');
  const [movementSearch,setMovementSearch]=useState('');
  const [reportMonth, setReportMonth] = useState(() => new Date().toISOString().slice(0, 7));
  useEffect(() => { if (createSignal > 0) { setCreating(true); setSelectedCard(null); } }, [createSignal]);
  const companyKeys = companies.map(c => c.id).join(',');
  const load = useCallback(async () => {
    const companyIds = companyKeys.split(',').filter(Boolean);
    if (!companyIds.length) return;
    const db = getSupabaseClient();
    const [c, m, rules, people] = await Promise.all([
      db.from('personal_benefit_cards').select('*').in('company_id', companyIds).eq('status', 'active'),
      db.from('personal_benefit_movements').select('id,card_id,movement_date,description,amount,direction,cost_center_id').in('company_id', companyIds).order('movement_date', { ascending: false }),
      db.from('personal_benefit_recurring_credits').select('*').in('company_id', companyIds),
      db.from('cost_centers').select('id,name,company_id,status').in('company_id',companyIds).returns<{id:string;name:string;company_id:string;status:string}[]>(),
    ]);
    if (c.error || m.error || rules.error || people.error) { setError(c.error?.message || m.error?.message || rules.error?.message || people.error?.message || 'Erro ao consultar benefícios'); return; }
    setError('');
    setCards((c.data || []) as BenefitCard[]);
    setMovements((m.data || []) as BenefitMovement[]);
    setRecurring((rules.data || []) as RecurringCredit[]);
    setResponsibles(people.data??[]);
  }, [companyKeys]);
  useEffect(() => { void load(); const refresh = () => { void load(); }; window.addEventListener('finance-benefit-changed', refresh); return () => window.removeEventListener('finance-benefit-changed', refresh); }, [load]);
  async function create() {
    const company = companies.find(c => c.id === (companyId || companies[0]?.id));
    const amount = Number(opening.replace(',', '.'));
    if (!company || !name.trim() || !Number.isFinite(amount) || amount < 0) { setError('Informe nome e saldo inicial válidos.'); return; }
    setBusy(true); setError('');
    const { error: issue } = await getSupabaseClient().from('personal_benefit_cards').insert({ tenant_id: company.tenantId, company_id: company.id, name: name.trim(), provider: 'VR', opening_balance: amount });
    setBusy(false);
    if (issue) { setError(issue.message); return; }
    setCreating(false); setOpening('0'); await load();
  }
  const responsibleFor=(card:BenefitCard)=>creditResponsible[card.id]??recurring.find(rule=>rule.card_id===card.id)?.cost_center_id??'';
  const responsibleValid=(card:BenefitCard)=>responsibles.some(person=>person.company_id===card.company_id&&person.id===responsibleFor(card)&&person.status==='active');
  const responsibleField=(card:BenefitCard)=><label>Responsável<select required value={responsibleFor(card)} onChange={e=>setCreditResponsible(current=>({...current,[card.id]:e.target.value}))}><option value="">Selecione o responsável</option>{responsibles.filter(person=>person.company_id===card.company_id&&person.status==='active').map(person=><option key={person.id} value={person.id}>{person.name}</option>)}</select></label>;
  async function saveRecurring(card: BenefitCard) {
    if(!responsibleValid(card)){setError('Selecione o responsável pelo crédito.');return;}
    const amount = Number((recurringAmount[card.id] || '').replace(',', '.'));
    const day = Number(recurringDay[card.id]);
    if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(day) || day < 1 || day > 31) { setError('Informe valor e dia do mês válidos.'); return; }
    setBusy(true); setError('');
    const { error: issue } = await getSupabaseClient().from('personal_benefit_recurring_credits').upsert({ tenant_id: card.tenant_id, company_id: card.company_id, card_id: card.id, description: 'Crédito mensal de ' + card.name, amount, day_of_month: day, active: true,cost_center_id:responsibleFor(card) }, { onConflict: 'card_id' });
    setBusy(false); if (issue) { setError(issue.message); return; } await load();
  }
  async function confirmCredit(card: BenefitCard, rule: RecurringCredit) {
    if(!responsibleValid(card)){setError('Selecione o responsável pelo recebimento.');return;}
    const now = new Date(); const year = now.getFullYear(); const month = now.getMonth();
    const day = Math.min(rule.day_of_month, new Date(year, month + 1, 0).getDate());
    const date = [year, String(month + 1).padStart(2,'0'), String(day).padStart(2,'0')].join('-');
    if (new Date(year, month, day) > now) { setError('O crédito mensal ainda não venceu.'); return; }
    setBusy(true); setError('');
    const { error: issue } = await getSupabaseClient().from('personal_benefit_movements').insert({ tenant_id: card.tenant_id, company_id: card.company_id, card_id: card.id, movement_date: date, description: rule.description, amount: rule.amount, direction: 'credit', recurring_credit_id: rule.id,cost_center_id:responsibleFor(card) });
    setBusy(false); if (issue) { setError(issue.code === '23505' ? 'Este crédito mensal já foi confirmado.' : issue.message); return; }
    await load(); window.dispatchEvent(new Event('finance-benefit-changed'));
  }
  const activeCard = cards.find(card => card.id === selectedCard);
  const reportMovements = movements.filter(m => m.card_id === selectedCard && m.movement_date.startsWith(reportMonth));
  const reportCredits = reportMovements.filter(m => m.direction === 'credit').reduce((s,m) => s + Number(m.amount), 0);
  const reportExpenses = reportMovements.filter(m => m.direction === 'debit').reduce((s,m) => s + Number(m.amount), 0);
  const usagePercent=reportCredits>0?reportExpenses/reportCredits*100:0;
  const searchTerm=movementSearch.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const filteredMovements=reportMovements.filter(m=>(movementFilter==='all'||m.direction===movementFilter)&&(!searchTerm||`${m.description} ${m.movement_date} ${m.movement_date.split('-').reverse().join('/')} ${brl(Number(m.amount))} ${m.direction==='credit'?'entrada crédito':'saída despesa'}`.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(searchTerm)));
  function exportReport() {
    const quote = (value: string) => '"' + value.replaceAll('"','""') + '"';
    const lines = [['Data','Cartão','Descrição','Tipo','Valor (R$)'].map(quote).join(';'), ...reportMovements.map(m => [m.movement_date, cards.find(c => c.id === m.card_id)?.name || '', m.description, m.direction === 'credit' ? 'Crédito' : 'Despesa', Number(m.amount).toFixed(2).replace('.',',')].map(quote).join(';'))];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'relatorio-beneficios-' + reportMonth + '.csv'; link.click(); URL.revokeObjectURL(url);
  }
  return <section className="personal-benefits">
    {error && <p role="alert" className="personal-benefits__error">{error}</p>}
    <Dialog open={creating} title="Novo cartão de benefício" description="VR e outros cartões pré-pagos" onClose={() => setCreating(false)}>
      
      <div className="personal-benefits__form">
        <label>Nome do cartão<input value={name} onChange={e => setName(e.target.value)} /></label>
        <label>Responsável / empresa<select value={companyId || companies[0]?.id || ''} onChange={e => setCompanyId(e.target.value)}>{companies.map(company => <option key={company.id} value={company.id}>{company.tradeName || company.legalName}</option>)}</select></label>
        <label>Saldo inicial (R$)<input type="number" min="0" step="0.01" value={opening} onChange={e => setOpening(e.target.value)} /></label>
        <Button disabled={busy} onClick={() => { void create(); }}>Salvar benefício</Button>
      </div>
    </Dialog>
    {cards.length > 0 && <div className="personal-benefits__cards">
      {cards.map(card => <button type="button" key={card.id} className="personal-benefits__card" onClick={() => { setSelectedCard(card.id); setCreating(false);setMovementFilter('all');setMovementSearch(''); }}>
        <span className="personal-benefits__card-top"><span className="personal-benefits__brand" aria-label="VR Benefícios">VR</span><span className="personal-benefits__card-name">{card.name}</span><span className="personal-benefits__card-menu" aria-hidden="true">•••</span></span>
        <span className="personal-benefits__card-provider">{card.provider} Benefícios</span>
        <span className="personal-benefits__card-stats"><span><small>Saldo disponível</small><strong>{brl(benefitBalance(card, movements))}</strong></span><span><small>Créditos do mês</small><strong>{brl(movements.filter(m => m.card_id === card.id && m.direction === 'credit' && m.movement_date.startsWith(reportMonth)).reduce((sum,m) => sum + Number(m.amount), 0))}</strong></span></span>
      </button>)}
    </div>}
    <Dialog open={activeCard !== undefined} title={activeCard?.name || "Cartão de benefício"} description="Extrato e informações do benefício" variant="personal-benefit-statement" onRefresh={()=>{void load();}} onClose={() => setSelectedCard(null)}>
    {activeCard && <div className="personal-benefits__panel" aria-label="Detalhes do cartão de benefício">
      
      {error&&<p role="alert" className="personal-benefits__error">{error}</p>}
      <div className="benefit-statement-hero">
        <div className="benefit-statement-brand"><span className="benefit-statement-logo">VR</span><div><h2>{activeCard.name}</h2><small><Utensils size={16}/> Benefício de alimentação</small></div></div>
        <div className="benefit-statement-hero-metrics">
          <div><span><Wallet size={16}/> Saldo disponível</span><strong>{brl(benefitBalance(activeCard,movements))}</strong></div>
          <div><span><Layers size={16}/> Utilizado no mês</span><strong>{brl(reportExpenses)}</strong>{reportCredits>0&&<small>{usagePercent.toLocaleString('pt-BR',{maximumFractionDigits:2})}% dos créditos</small>}</div>
          <div><span><Coins size={16}/> Créditos do mês</span><strong>{brl(reportCredits)}</strong></div>
        </div>
        {reportCredits>0&&<div className="benefit-statement-progress"><div role="progressbar" aria-label="Percentual dos créditos utilizados" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,usagePercent)}><span style={{width:Math.max(0,Math.min(100,usagePercent))+'%'}}/></div><b>{usagePercent.toLocaleString('pt-BR',{maximumFractionDigits:2})}% utilizado</b></div>}
      </div>
      <div className="personal-benefits__summary benefit-statement-summary">
        <div className="benefit-metric--balance"><Wallet/><section><span>Saldo disponível</span><strong>{brl(benefitBalance(activeCard,movements))}</strong></section></div>
        <div className="benefit-metric--credit"><Layers/><section><span>Créditos do mês</span><strong>{brl(reportCredits)}</strong></section></div>
        <div className="benefit-metric--expense"><ShoppingCart/><section><span>Despesas do mês</span><strong>{brl(reportExpenses)}</strong></section></div>
        <div className="benefit-metric--variation"><TrendingUp/><section><span>Variação do mês</span><strong>{brl(reportCredits-reportExpenses)}</strong></section></div>
      </div>
      <div className="personal-benefits__toolbar benefit-statement-toolbar"><label><CalendarDays size={22}/><span>Competência<input type="month" value={reportMonth} onChange={e=>{if(e.target.value)setReportMonth(e.target.value);}}/></span></label><Button variant="secondary" onClick={exportReport} disabled={!reportMovements.length}><Download size={18}/> Exportar CSV</Button></div>
      <section className="benefit-statement-activity"><h3><List size={23}/> Movimentações do mês ({filteredMovements.length})</h3>
        <div className="benefit-statement-filters" role="group" aria-label="Filtrar movimentações">{([{value:'all',label:'Todas'},{value:'credit',label:'Entradas'},{value:'debit',label:'Saídas'}] as const).map(option=><Button key={option.value} variant="secondary" aria-pressed={movementFilter===option.value} onClick={()=>setMovementFilter(option.value)}>{option.label}</Button>)}</div>
        <label className="benefit-statement-search"><Search size={20}/><input aria-label="Pesquisar movimentações" placeholder="Filtrar por descrição, data ou valor..." value={movementSearch} onChange={e=>setMovementSearch(e.target.value)}/></label>
        {filteredMovements.length===0?<p>Nenhuma movimentação encontrada.</p>:<div className="personal-benefits__movements">{filteredMovements.map(m=><div key={m.id} className={m.direction==='credit'?'benefit-credit':'benefit-debit'}><span className="benefit-movement-icon">{m.direction==='credit'?<CreditCard size={20}/>:<ShoppingCart size={20}/>}</span><span className="benefit-movement-description"><strong>{m.description}</strong><small>{m.movement_date.split('-').reverse().join('/')}{m.cost_center_id?` · ${responsibles.find(person=>person.id===m.cost_center_id)?.name??'Sem responsável'}`:''}</small></span><strong className="benefit-movement-value">{m.direction==='credit'?'+':'−'} {brl(Number(m.amount))}</strong></div>)}</div>}
      </section>
      <div className="personal-benefits__recurring"><h3>Crédito mensal</h3>
        {recurring.find(rule => rule.card_id === activeCard.id && rule.active) ? (() => { const rule = recurring.find(item => item.card_id === activeCard.id && item.active)!; const now = new Date(); const currentMonth = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0'); const credited = movements.some(m => m.card_id === activeCard.id && m.direction === 'credit' && m.movement_date.startsWith(currentMonth) && m.description === rule.description); return <div><p>{brl(Number(rule.amount))} · dia {rule.day_of_month} · {credited ? 'Crédito registrado neste mês' : 'Aguardando confirmação'}</p>{!credited&&responsibleField(activeCard)}<Button disabled={busy || credited} onClick={() => { void confirmCredit(activeCard, rule); }}>Confirmar recebimento deste mês</Button></div>; })() : <div className="personal-benefits__form"><label>Valor mensal (R$)<input type="number" min="0.01" step="0.01" value={recurringAmount[activeCard.id] || ''} onChange={e => setRecurringAmount(v => ({ ...v, [activeCard.id]: e.target.value }))} /></label><label>Dia do crédito<input type="number" min="1" max="31" value={recurringDay[activeCard.id] || ''} onChange={e => setRecurringDay(v => ({ ...v, [activeCard.id]: e.target.value }))} /></label>{responsibleField(activeCard)}<Button disabled={busy} onClick={() => { void saveRecurring(activeCard); }}>Configurar crédito mensal</Button></div>}
      </div>
    </div>}
    </Dialog>
  </section>;
}
