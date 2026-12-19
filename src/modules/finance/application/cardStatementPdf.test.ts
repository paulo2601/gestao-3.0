import {describe,expect,it} from 'vitest';
import type {CardStatementActivity} from '../domain/cards';
import {filterCardActivitiesByCompany} from './cardCompanyFilter';
import {buildCardStatementPdf} from './exportCardStatementPdf';
const row:CardStatementActivity={tenantId:'t',companyId:'cr',cardId:'card',statementMonth:'2026-12-01',activityKey:'a',activityType:'purchase',sourceId:'a',expenseCompanyId:'cr',activityDate:'2026-12-17',description:'Seguro',counterpartyName:null,installmentNumber:1,installmentCount:1,amount:448.04,sourceTotalAmount:448.04};
const rows=[row,{...row,activityKey:'b',expenseCompanyId:'pr',amount:100},{...row,activityKey:'c',expenseCompanyId:null,amount:20},{...row,activityKey:'d',activityType:'payment' as const,expenseCompanyId:null,amount:500}];
describe('card report and responsible company',()=>{
 it('filters purchases without assigning statement payments to a company',()=>{
  const known=new Set(['cr','pr']);
  expect(filterCardActivitiesByCompany(rows,'cr',known)).toEqual([row]);
  expect(filterCardActivitiesByCompany(rows,'unclassified',known).map(r=>r.activityKey)).toEqual(['c']);
  expect(filterCardActivitiesByCompany(rows,'all',known)).toHaveLength(4);
 });
 it('fits a short company report including long descriptions on one A4 page',async()=>{
  const doc=await buildCardStatementPdf({cardName:'Nubank CR',month:'2026-12-01',filterLabel:'CR Engenharia',companyReport:true,rows:Array.from({length:9},(_,i)=>({...row,activityKey:String(i),description:i===0?'Compra de material para instalações elétricas e hidráulicas em obra residencial com descrição detalhada':'Seguro '+i})),companyName:()=> 'CR Engenharia'});
  expect(doc.getNumberOfPages()).toBe(1);
  expect(doc.internal.pageSize.getWidth()).toBeCloseTo(210,0);
  expect(doc.internal.pageSize.getHeight()).toBeCloseTo(297,0);
 });
 it('produces a valid multipage PDF directly from statement rows',async()=>{
  const doc=await buildCardStatementPdf({cardName:'Nubank CR',month:'2026-12-01',filterLabel:'CR Engenharia',companyReport:true,rows:Array.from({length:120},(_,i)=>({...row,activityKey:String(i),description:'Seguro '+i})),companyName:()=> 'CR Engenharia'});
  expect(doc.getNumberOfPages()).toBeGreaterThan(1);
  expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(1000);
  expect(doc.output().startsWith('%PDF-')).toBe(true);
 });
});
