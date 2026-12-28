import type { CardStatementActivity, CardStatementBalance } from '../domain/cards';

const cents = (value: number) => Math.round(value * 100);

export function personalStatementStatus(month: string, currentMonth: string, activeMonth: string, statement: CardStatementBalance | undefined, activities: readonly CardStatementActivity[]): string {
  const rows = activities.filter(row => row.statementMonth === month);
  const total = cents(statement?.statementAmount ?? rows.filter(row => row.activityType === 'purchase').reduce((sum,row)=>sum+row.amount,0));
  const paid = cents(statement?.paidAmount ?? rows.filter(row => row.activityType === 'payment').reduce((sum,row)=>sum+row.amount,0));
  const remaining = statement ? cents(statement.remainingAmount) : total - paid;
  if (remaining <= 0 && (statement?.paymentStatus === 'paid' || (total > 0 && paid >= total))) return 'Fatura paga';
  if (paid > 0 && remaining > 0) return 'Fatura parcialmente paga';
  if (month === activeMonth) return 'Fatura atual';
  if (statement || month <= currentMonth) return 'Fatura fechada';
  return 'Fatura futura';
}

export function adjacentCards<T extends { cardId: string; companyId: string }>(cards: readonly T[], selected: T | null): { previous: T | undefined; next: T | undefined } {
  const index = selected ? cards.findIndex(card=>card.cardId===selected.cardId&&card.companyId===selected.companyId) : -1;
  return index < 0 ? {previous:undefined,next:undefined} : {previous:cards[index-1],next:cards[index+1]};
}

/** Preserve the viewed invoice independently of the original purchase/payment date. */
export function personalStatementReturnMonth(viewedMonth: string, activityMonth: string, fallbackMonth: string): string {
  const valid = (month: string) => /^\d{4}-(0[1-9]|1[0-2])-01$/.test(month);
  return valid(viewedMonth) ? viewedMonth : valid(activityMonth) ? activityMonth : fallbackMonth;
}
