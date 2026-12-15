import { describe,expect,it } from 'vitest';
import { summarizePersonalSettlement } from './settlementSummary';
describe('personal settlement monetary status',()=>{
 it('does not leave a fully paid account open because of floating point rounding',()=>{
  expect(summarizePersonalSettlement([{amount:0.1},{amount:0.2}],[{amount:0.3}],'settled')).toEqual({total:0.3,paid:0.3,balance:0,status:'settled'});
 });
 it('recognizes fully paid historical balances',()=>{
  expect(summarizePersonalSettlement([{amount:2138.01}],[{amount:1758.80},{amount:379.21}],'settled').status).toBe('settled');
  expect(summarizePersonalSettlement([{amount:200}],[{amount:200}],'settled').balance).toBe(0);
 });
 it('retains real outstanding cents and partial balances',()=>{
  expect(summarizePersonalSettlement([{amount:100}],[{amount:99.99}],'partial')).toEqual({total:100,paid:99.99,balance:0.01,status:'partial'});
  expect(summarizePersonalSettlement([{amount:1956.68}],[],'open').balance).toBe(1956.68);
  expect(summarizePersonalSettlement([{amount:2055}],[{amount:1200},{amount:200}],'partial').balance).toBe(655);
 });
});
