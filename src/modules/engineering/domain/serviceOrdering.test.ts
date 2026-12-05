import {describe,expect,it} from 'vitest';
import {compareServiceCodes,compareServiceDescriptions,compareServiceStages,contractBalanceStatus} from './serviceOrdering';
describe('engineering service ordering',()=>{
 it('sorts numeric segments instead of insertion order or decimal value',()=>{
  expect(['24.1','22.2','16.8','17.4','16.10','16.2'].sort(compareServiceCodes)).toEqual(['16.2','16.8','16.10','17.4','22.2','24.1']);
 });
 it('sorts leading zero codes and puts unnumbered services last',()=>{
  expect(['QDC','0220','0007','0137','16.1'].sort(compareServiceCodes)).toEqual(['0007','16.1','0137','0220','QDC']);
 });
 it('sorts descriptions with prefixed codes',()=>{
  expect(['24.1 — Água','16.10 — Caixa','16.2 — Eletrodutos'].sort(compareServiceDescriptions)).toEqual(['16.2 — Eletrodutos','16.10 — Caixa','24.1 — Água']);
 });
 it('uses explicit stage codes even when descriptions omit them',()=>{
  expect([{code:'24.1',description:'Água'},{code:'16.2',description:'Eletrodutos'}].sort(compareServiceStages).map(x=>x.code)).toEqual(['16.2','24.1']);
 });
 it('marks only zero balance rows as completed, distinguishing drafts',()=>{
  expect(contractBalanceStatus(0,0,false)).toBe('completed');
  expect(contractBalanceStatus(0,0,true)).toBe('projected');
  expect(contractBalanceStatus(1,0,false)).toBe('pending');
  expect(contractBalanceStatus(0,10,false)).toBe('pending');
 });
});
