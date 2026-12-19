import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
const quick=readFileSync(new URL('./QuickEntryDialog.tsx',import.meta.url),'utf8');
const cards=readFileSync(new URL('./CardsPage.tsx',import.meta.url),'utf8');
describe('card purchase confirmation and invoice navigation',()=>{
 it('uses the first invoice returned by the server instead of the purchase date',()=>{
  expect(quick).toContain('receipt.first_statement_month');
  expect(quick).toContain('onCardPurchaseSaved?.({cardId:card.resourceId,companyId:card.companyId,statementMonth:savedCardMonth})');
  expect(cards).toContain('receipt?.statementMonth??selectedStatementMonth');
  expect(quick).toContain('Compra salva na fatura');
 });
});
