import { describe, expect, it } from 'vitest';
import quickEntrySource from './QuickEntryDialog.tsx?raw';
import {effectiveRecurringReceiptMode,requiresImmediatePaymentAccount} from './recurringReceiptMode';

describe('quick entry immediate payment regression guard', () => {
  it('requires a bank account for immediate Pix, debit and cash payments', () => {
    for (const method of ['pix','debit','cash']) {
      expect(requiresImmediatePaymentAccount(method,false,'')).toBe(true);
      expect(requiresImmediatePaymentAccount(method,false,'planned')).toBe(true);
      expect(requiresImmediatePaymentAccount(method,true,'received')).toBe(true);
      expect(requiresImmediatePaymentAccount(method,true,'')).toBe(true);
    }
    expect(quickEntrySource).toContain("const immediatePayment = requiresImmediatePaymentAccount(form.paymentMethod, personalExplicitIncome, receiptMode)");
    expect(quickEntrySource).toContain("if (immediatePayment && !form.accountRef)");
    expect(quickEntrySource).toContain("payment_method: form.paymentMethod");
  });

  it('allows a scheduled recurring income without a bank account and never credits future salary',()=>{
    const mode=effectiveRecurringReceiptMode('2026-12-20','2026-12-14','received');
    expect(mode).toBe('planned');
    for(const method of ['pix','debit','cash']) expect(requiresImmediatePaymentAccount(method,true,mode)).toBe(false);
    expect(quickEntrySource).toContain("p_received: receiptMode === 'received'");
    expect(quickEntrySource).toContain("if (personalExplicitIncome && !receiptMode)");
    expect(quickEntrySource).toContain("receiptMode === 'received' && (!form.accountRef || form.date > today())");
  });

  it('keeps the atomic same-day personal Pix expense debit',()=>{
    expect(quickEntrySource).toContain("const paidPixToday = PERSONAL_APP && form.entryType === 'expense' && form.launchType === 'single' && form.paymentMethod === 'pix' && form.date === today()");
    expect(quickEntrySource).toContain("rpc('create_paid_personal_pix_expense'");
    expect(quickEntrySource).toContain("p_account_id:account.resourceId");
  });

  it('auto-settles only single current or past Pix, debit and cash payments', () => {
    expect(quickEntrySource).toContain("const shouldAutoSettle = (!PERSONAL_APP || (form.entryType==='expense' && autoSettleReady && autoSettleEffective)) && ['pix', 'debit', 'cash'].includes(form.paymentMethod)");
    expect(quickEntrySource).toContain("today() >= autoSettleFrom");
    expect(quickEntrySource).toContain("setAutoSettleFrom(data?.auto_settle_from ?? null)");
    expect(quickEntrySource).toContain("&& form.launchType === 'single'");
    expect(quickEntrySource).toContain("&& form.date <= today()");
    expect(quickEntrySource).toContain('await operations.settleInstallment({');
    expect(quickEntrySource).toContain("settledOn: form.date");
    expect(quickEntrySource).toContain("window.dispatchEvent(new Event('finance-bank-order-changed'))");
  });

  it('requires explicit receipt mode for personal single income even when automatic expense settlement is enabled',()=>{
    expect(quickEntrySource).toContain('const personalExplicitIncome=personalRecurringIncome||personalSingleIncome');
    expect(quickEntrySource).toContain("rpc('create_personal_single_income'");
    expect(quickEntrySource).toContain("p_received:receiptMode==='received'");
    expect(quickEntrySource).toContain("if (personalExplicitIncome && !receiptMode)");
    expect(quickEntrySource).toContain("form.entryType==='expense' && autoSettleReady && autoSettleEffective");
    expect(effectiveRecurringReceiptMode('2026-12-15','2026-12-14','received')).toBe('planned');
    expect(requiresImmediatePaymentAccount('pix',true,'planned')).toBe(false);
  });

  it('keeps future and installment payments pending', () => {
    expect(quickEntrySource).toContain("form.launchType === 'single'");
    expect(quickEntrySource).toContain("form.date <= today()");
  });
});
