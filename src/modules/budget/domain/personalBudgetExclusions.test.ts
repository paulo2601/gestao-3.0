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

it('restricts this household expense budget without affecting revenues or other households',()=>{const company='a01d9c46-fc5b-46ef-b742-5e54dca94d01';for(const name of ['EMPRÉSTIMO','BENS E AQUISIÇÕES','MORADIA','OUTROS','SAÚDE','VEÍCULOS','MERCADO','ALIMENTAÇÃO','LAZER','PRESENTE','VESTUÁRIO','TELEFONIA','PURA','CUIDADOS PESSOAIS','ASSINATURAS','TAXAS','JUROS','ACERTOS PESSOAIS','MATERIAIS'])expect(isExcludedPersonalBudgetCategory('expense',name,company)).toBe(false);for(const name of ['JOÃO','TECNOLOGIA','PARCELAMENTO DE FATURA','NOVA CATEGORIA',null])expect(isExcludedPersonalBudgetCategory('expense',name,company)).toBe(true);expect(isExcludedPersonalBudgetCategory('income','RECEBIMENTO DE SALÁRIO',company)).toBe(false);expect(isExcludedPersonalBudgetCategory('expense','TECNOLOGIA','other-company')).toBe(false);});
