import {describe,expect,it} from 'vitest';
import {groups,budgetCategoryOptions,fuelBreakdown,sum,type Data,type Movement} from './companyBudgetViewModel';

const categories:Data['categories']=[
 {id:'fuel',name:'COMBUSTÍVEL',kind:'expense',status:'active'},
 {id:'spin',name:'COMBUSTÍVEL SPIN',kind:'expense',status:'active'},
 {id:'fastback',name:'Combustivel Fastback',kind:'expense',status:'active'},
 {id:'toll',name:'PEDÁGIO',kind:'expense',status:'active'},
];
const movement=(id:string,categoryId:string,realized:number,pending=0):Movement=>({id,categoryId,centerId:null,flow:'expense',description:id,date:'2026-12-10',month:'2026-12-01',planned:realized+pending,realized,pending,source:'financial_installment',method:'PIX'});
const data:Data={categories,centers:[],plans:[{flow_type:'expense',category_id:'fuel',cost_center_id:null,competence_month:'2026-12-01',planned_amount:2500}],movements:[movement('a','spin',59462),movement('b','fastback',0,10000),movement('c','toll',26480)]};
describe('shared fuel budget',()=>{
 it('counts all vehicle costs once and preserves original categories',()=>{
  const rows=groups(data,'expense',false);
  const fuel=rows.find(r=>r.categoryId==='fuel')!;
  expect(rows.map(r=>r.categoryId)).toEqual(['fuel','toll']);
  expect(fuel.budget).toBe(250000);
  expect(fuel.realized).toBe(59462);
  expect(fuel.pending).toBe(10000);
  expect(fuel.budget-fuel.realized).toBe(190538);
  expect(sum(rows,'realized')).toBe(85942);
  expect(fuel.rows.map(r=>r.categoryId)).toEqual(['spin','fastback']);
  expect(fuelBreakdown(fuel,categories)).toEqual(expect.arrayContaining([{name:'COMBUSTÍVEL SPIN',realized:59462,pending:0},{name:'Combustivel Fastback',realized:0,pending:10000}]));
 });
 it('only offers the parent in budget allocation',()=>{
  expect(budgetCategoryOptions(categories,'expense').map(c=>c.id)).toEqual(['fuel','toll']);
 });
 it('also consolidates in the detailed budget view',()=>{
  expect(groups(data,'expense',true).map(g=>g.categoryId)).toEqual(['fuel','toll']);
 });
});
