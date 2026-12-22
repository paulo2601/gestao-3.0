import {describe,it,expect} from 'vitest';
import {settlementCents,summarizeSettlementAmounts} from './personalSettlements';
const amounts=(values:number[])=>values.map(amount=>({amount}));
describe('personal settlement exact cents',()=>{
 it('allows the entire remaining Pura balance',()=>{
  const items=amounts([75,18.93,8.93,21.94,37.30]);
  const before=summarizeSettlementAmounts(items,amounts([87.10]));
  expect(before).toEqual({total:162.10,paid:87.10,balance:75,status:'partial'});
  expect(settlementCents(before.balance)/100).toBe(75);
  expect(summarizeSettlementAmounts(items,amounts([87.10,before.balance]))).toEqual({total:162.10,paid:162.10,balance:0,status:'settled'});
 });
 it('handles cent residuals without creating phantom balances',()=>{
  expect(summarizeSettlementAmounts(amounts([0.1,0.2]),amounts([0.3])).status).toBe('settled');
  expect(summarizeSettlementAmounts(amounts([0.1,0.2]),amounts([0.29])).balance).toBe(0.01);
 });
 it('normalizes submitted decimal artifacts but preserves excessive whole-cent amounts',()=>{
  expect(settlementCents(75.00000000000003)).toBe(7500);
  expect(settlementCents(75.01)).toBeGreaterThan(7500);
 });
});
