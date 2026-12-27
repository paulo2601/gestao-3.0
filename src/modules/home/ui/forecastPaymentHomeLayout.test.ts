import {describe,expect,it} from 'vitest';
import payments from './PlanningPaymentsDialog.tsx?raw';
import home from './HomePage.tsx?raw';
import settlement from '../../finance/infrastructure/settleFinancialRecurrenceForecast.ts?raw';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('./home.css',import.meta.url),'utf8');
describe('recurring forecast payment and compact dashboard',()=>{
 it('allows recurring forecasts to open the normal payment dialog and settles only on confirmation',()=>{
  expect(payments).toContain("function parseForecastItem");
  expect(payments).not.toContain('Gere o lançamento recorrente no Financeiro antes de baixar');
  expect(payments).toContain('await settleFinancialRecurrenceForecast(');
  expect(payments).not.toContain('getSupabaseClient');
  expect(settlement).toContain("rpc('settle_financial_recurrence_forecast'");
  expect(payments).toContain('idempotencyKey:forecastPaymentKey');
  expect(payments).toContain('occurrence:forecast.occurrence');
  expect(payments).not.toContain('{!isForecast&&<Button');
 });
 it('prioritizes the balance chart and limits the size of the category legend',()=>{
  expect(home).toContain('preserveAspectRatio="none"');
  expect(css).toContain('grid-template-columns:minmax(0,1.75fr) minmax(0,1fr)');
  expect(css).toContain('max-height:190px;overflow:auto');
 });
});
