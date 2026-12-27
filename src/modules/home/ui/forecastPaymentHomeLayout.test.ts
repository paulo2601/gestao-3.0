import {describe,expect,it} from 'vitest';
import payments from './PlanningPaymentsDialog.tsx?raw';
import home from './HomePage.tsx?raw';
import settlement from '../../finance/infrastructure/settleFinancialRecurrenceForecast.ts?raw';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('./home.css',import.meta.url),'utf8');
const categories=readFileSync(new URL('../../budget/ui/HomeExpenseCategories.tsx',import.meta.url),'utf8');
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
  expect(home).toContain('preserveAspectRatio="xMidYMid meet"');
  expect(css).toContain('grid-template-columns:repeat(2,minmax(0,1fr))');
  expect(css).toContain('max-height:215px;overflow:auto');
  expect(css).toContain('aspect-ratio:680/245');
  expect(home).toContain('balance-axis-labels');
  expect(home).toContain('home-daily-week-chart');
 });
 it('keeps the originating summary and its filters open for a direct payment',()=>{
  const action=home.slice(home.indexOf('function runSummaryAction'),home.indexOf('function runSummaryAction')+300);
  expect(action).toContain('setDirectAction(');
  expect(action).not.toContain('setSummaryDetail(null)');
  expect(action).not.toContain('setPlanningOpen(true)');
  expect(home).toContain('onDirectFeedback={setSummaryFeedback}');
  expect(payments).toContain('if(open||action!==null||busy)return;');
 });
 it('provides each day in the 30-day chart and lets users inspect actual daily movements',()=>{
  expect(home).toContain('chartDays<=30||');
  expect(home).toContain('onPointerEnter=');
  expect(home).toContain('setChartSelectedDate(date)');
  expect(home).toContain('activeChartMovement?.inflow??0');
  expect(home).toContain('activeChartMovement?.outflow??0');
  expect(home).toContain('balanceSeries[activeChartIndex]??0');
  expect(home).toContain('privacyHidden?\'••••\':money(value)');
  expect(css).toContain('.home-approved .balance-chart-tooltip{pointer-events:none');
  expect(css).toContain('.home-approved .home-two-column{align-items:stretch}');
 });
 it('keeps the five time ranges below the plot and the month filter next to details',()=>{
  expect(home).toContain('balance-current__text');
  expect(home).toContain('</svg></div><div className="balance-range"');
  expect(home).toContain("variant={chartDays===p.days?'primary':'secondary'}");
  expect(home).toContain("days:365,label:'1 ano'");
  expect(home).not.toContain('<Select label="Período do gráfico"');
  expect(categories).toContain('actions={<div className="home-expense-categories__filters"><Input label="Mês / ano"');
  expect(css).toContain('grid-row:4!important;width:min(100%,460px)');
 });
 it('renders readable percentages inside slices and aligns the category legend in fixed columns',()=>{
  expect(categories).toContain('slice.percent>=5');
  expect(categories).toContain('percentText(slice.percent,0)');
  expect(categories).not.toContain('role="columnheader">Valor');
  expect(categories).not.toContain('Despesas realizadas · Critério do orçamento');
  expect(categories).toContain('<strong>{money(slice.amount)}</strong>');
  expect(categories).toContain('<small>{percentText(slice.percent)}</small>');
  expect(css).toContain('grid-template-columns:minmax(0,1fr) minmax(90px,8.5em) 42px');
  expect(css).toContain('text-overflow:ellipsis;white-space:nowrap');
 });
 it('opens the selected category from the chart or legend and uses the same realized movements',()=>{
  expect(categories.match(/onClick=\{\(\)=>openCategory\(slice.name\)\}/g)).toHaveLength(2);
  expect(categories).toContain("groups(data,'expense',false)");
  expect(categories).toContain('g.rows.filter(row=>row.realized!==0)');
  expect(categories).toContain('current.amount+=g.realized');
  expect(categories).toContain('money(row.realized)');
  expect(categories).toContain('money(detail.amount)');
  expect(categories).toContain('selectedCategory?.scope===selectionScope');
  expect(categories).toContain('useScreenRefreshRevision()');
  expect(categories).toContain("'Compra no cartão'");
  expect(css).toContain('max-width:255px');
 });
});
