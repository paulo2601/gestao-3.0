import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('./HomePage.tsx',import.meta.url),'utf8');
const chart=readFileSync(new URL('./EnterpriseBalanceChart.tsx',import.meta.url),'utf8');
const category=readFileSync(new URL('../../budget/ui/HomeExpenseCategories.tsx',import.meta.url),'utf8');
describe('enterprise dashboard interaction',()=>{
 it('reuses the existing scoped data and respects the privacy setting in the chart',()=>{
  expect(page).toContain('income={inflowSeries} expense={outflowSeries} balance={balanceSeries} focus={chartFocus} hidden={privacyHidden}');
  expect(chart).toContain('nearestChartDay');
  expect(chart).toContain('onKeyDown={selectKey}');
  expect(chart).toContain("hidden?'••••':money.format(value)");
  expect(chart).not.toMatch(/style\s*=\s*\{\s*\{/);
 });
 it('opens the existing realized category data without querying personal records',()=>{
  expect(category).toContain('loadBudgetView(c.tenantId,c.id,month)');
  expect(category).toContain("groups(data,'expense',false)");
  expect(category).toContain('item.realized!==0');
  expect(category).toContain('onClick={()=>setDetail({key,name:r.name})}');
 });
});
