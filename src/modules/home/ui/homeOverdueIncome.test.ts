import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
const home=readFileSync(new URL('./HomePage.tsx',import.meta.url),'utf8');
describe('personal overdue receipts',()=>{
 it('includes overdue and current pending receipts in the same card and detail',()=>{
  expect(home).toContain("data.entries.filter(i=>i.entryType==='income'&&i.dueDate<=today&&i.amount>0&&!['paid','cancelled'].includes(i.paymentStatus))");
  expect(home).toContain("summaryDetail==='receiveToday'?receivableThroughToday");
  expect(home).toContain("money(sum(receivableThroughToday.map(i=>i.amount)))");
  expect(home).toContain('A receber até hoje');
 });
 it('keeps daily result and overdue expenses separate',()=>{
  expect(home).toContain("const todayResult=sum(receiveToday.map(i=>i.amount))-sum(dueToday.map(i=>i.amount))");
  expect(home).toContain("overdue=data.entries.filter(i=>i.dueDate<today&&i.entryType==='expense')");
 });
});
