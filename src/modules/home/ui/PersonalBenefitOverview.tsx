import { useCallback, useEffect, useState } from 'react';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import { getSupabaseClient } from '../../../shared/infrastructure/supabase/client';
import { Card } from '../../../shared/ui/Card';
import { Utensils, Wallet } from 'lucide-react';

type CardRow = { id: string; name: string; opening_balance: number };
type MovementRow = { card_id: string; amount: number; direction: 'credit' | 'debit' };
const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
export function PersonalBenefitOverview({ companies }: { companies: readonly CompanySummary[] }) {
  const [cards, setCards] = useState<CardRow[]>([]);
  const [movements, setMovements] = useState<MovementRow[]>([]);
  const [error, setError] = useState(false);
  const companyIds = companies.map(c => c.id).join(',');
  const refresh = useCallback(async () => {
    if (!companyIds) return;
    const ids = companyIds.split(',');
    const db = getSupabaseClient();
    const [c, m] = await Promise.all([
      db.from('personal_benefit_cards').select('id,name,opening_balance').in('company_id', ids).eq('status', 'active'),
      db.from('personal_benefit_movements').select('card_id,amount,direction').in('company_id', ids),
    ]);
    if (c.error || m.error) { setError(true); return; }
    setError(false); setCards((c.data || []) as CardRow[]); setMovements((m.data || []) as MovementRow[]);
  }, [companyIds]);
  useEffect(() => { void refresh(); const listener = () => { void refresh(); }; window.addEventListener('finance-benefit-changed', listener); return () => window.removeEventListener('finance-benefit-changed', listener); }, [refresh]);
  const balances = cards.map(card => ({ ...card, balance: Number(card.opening_balance) + movements.filter(m => m.card_id === card.id).reduce((sum, m) => sum + Number(m.amount) * (m.direction === 'credit' ? 1 : -1), 0) }));
  const single = balances.length === 1 ? balances[0] : undefined;
  return <Card className="personal-benefit-summary">
    <div className="section-head"><div><span>BENEFÍCIOS</span><h2>{single?.name ?? 'Saldo de benefícios'}</h2></div></div>
    {error ? <p className="ui-muted">Não foi possível carregar os benefícios.</p> : balances.length ? <>
      {balances.length > 1 && <div className="personal-benefit-summary__total"><span>Saldo total</span><strong>{money(balances.reduce((sum, card) => sum + card.balance, 0))}</strong></div>}
      <div className="personal-benefit-summary__list">{balances.map(card => {
        const Icon = /\bVR\b|ALIMENTA|REFEI/i.test(card.name) ? Utensils : Wallet;
        return <div className="personal-benefit-summary__item" key={card.id}>
          <span className="personal-benefit-summary__icon"><Icon size={21} strokeWidth={1.8} aria-hidden="true"/></span>
          <span className="personal-benefit-summary__label">{single ? 'Saldo disponível' : card.name}</span>
          <strong className={card.balance < 0 ? 'is-negative' : ''}>{money(card.balance)}</strong>
        </div>;
      })}</div>
    </> : <p className="ui-muted">Nenhum cartão de benefício cadastrado.</p>}
  </Card>;
}
