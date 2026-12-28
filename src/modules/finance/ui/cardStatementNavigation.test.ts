import { describe, expect, it } from 'vitest';
import type { CardStatementActivity, CardStatementBalance } from '../domain/cards';
import { adjacentCards, personalStatementStatus, personalStatementReturnMonth } from './cardStatementNavigation';

const december='2026-12-01', january='2027-01-01';
const statement=(overrides:Partial<CardStatementBalance>={}):CardStatementBalance=>({
 tenantId:'tenant',companyId:'company',statementId:'statement',cardId:'card',statementMonth:december,dueDate:'2026-12-25',statementAmount:2606.85,paidAmount:2606.85,remainingAmount:0,paymentStatus:'paid',...overrides
});
describe('personal card statement status',()=>{
 it('shows fully paid current-calendar-month statements as paid',()=>{
  expect(personalStatementStatus(december,december,january,statement(),[])).toBe('Fatura paga');
 });
 it('does not mislabel old outstanding statements as paid',()=>{
  const old=statement({statementMonth:'2026-11-01',paidAmount:0,remainingAmount:2606.85,paymentStatus:'pending'});
  expect(personalStatementStatus(old.statementMonth,december,january,old,[])).toBe('Fatura fechada');
 });
 it('distinguishes partial payment',()=>{
  expect(personalStatementStatus(december,december,january,statement({paidAmount:100,remainingAmount:2506.85,paymentStatus:'partial'}),[])).toBe('Fatura parcialmente paga');
 });
 it('keeps the current statement and does not mark empty months paid',()=>{
  expect(personalStatementStatus(january,december,january,undefined,[])).toBe('Fatura atual');
  expect(personalStatementStatus(december,december,january,undefined,[])).toBe('Fatura fechada');
 });
 it('recognizes recorded payments even without a closed statement',()=>{
  const activity=(activityType:'purchase'|'payment',amount:number)=>({statementMonth:december,activityType,amount} as CardStatementActivity);
  expect(personalStatementStatus(december,december,january,undefined,[activity('purchase',2606.85),activity('payment',2606.85)])).toBe('Fatura paga');
 });
});
describe('ordered card navigation',()=>{
 const cards=[{cardId:'cr',companyId:'p'},{cardId:'paulo',companyId:'p'},{cardId:'camila',companyId:'p'}];
 it('shows only existing neighbors in the visible list order',()=>{
  expect(adjacentCards(cards,cards[0]!)).toEqual({previous:undefined,next:cards[1]});
  expect(adjacentCards(cards,cards[1]!)).toEqual({previous:cards[0],next:cards[2]});
  expect(adjacentCards(cards,cards[2]!)).toEqual({previous:cards[1],next:undefined});
  expect(adjacentCards(cards,{cardId:'cr',companyId:'other'})).toEqual({previous:undefined,next:undefined});
  expect(adjacentCards(cards,null)).toEqual({previous:undefined,next:undefined});
 });
});

describe('return after editing a statement activity',()=>{
 it('keeps the viewed invoice instead of the original purchase month',()=>{
  expect(personalStatementReturnMonth(january,'2026-09-01',december)).toBe(january);
 });
 it('keeps historical and future invoices even if the edited item moves away',()=>{
  expect(personalStatementReturnMonth('2026-08-01',december,january)).toBe('2026-08-01');
  expect(personalStatementReturnMonth('2027-06-01',december,january)).toBe('2027-06-01');
 });
 it('falls back to the activity invoice when no valid selection exists',()=>{
  expect(personalStatementReturnMonth('',december,january)).toBe(december);
  expect(personalStatementReturnMonth('2026-13-01','',january)).toBe(january);
 });
});
