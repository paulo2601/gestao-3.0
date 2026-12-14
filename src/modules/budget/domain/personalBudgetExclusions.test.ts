import { describe,it,expect } from 'vitest';
import { isExcludedPersonalBudgetCategory } from './personalBudgetExclusions';
describe('personal budget exclusions',()=>{
 it('excludes refinancing only from expense budget',()=>{
  expect(isExcludedPersonalBudgetCategory('expense','PARCELAMENTO DE FATURA')).toBe(true);
  expect(isExcludedPersonalBudgetCategory('expense',' parcelamento  de fatura ')).toBe(true);
  expect(isExcludedPersonalBudgetCategory('income','PARCELAMENTO DE FATURA')).toBe(false);
 });
 it('preserves ordinary purchases, installments, and loans',()=>{
  for(const name of ['EMPRÉSTIMO','ALIMENTAÇÃO','BENS E AQUISIÇÕES','OUTROS','MERCADO',null])expect(isExcludedPersonalBudgetCategory('expense',name)).toBe(false);
 });
});
