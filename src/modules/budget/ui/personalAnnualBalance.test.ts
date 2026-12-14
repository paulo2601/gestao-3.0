import {describe,it,expect} from 'vitest';
import {personalAnnualBalance} from './personalAnnualBalance';
import type {PlanRow,CategoryRow} from './budgetWorkspaceModel';
const categories:CategoryRow[]=[{id:'i',name:'SALÁRIO',kind:'income',status:'active'},{id:'e',name:'MERCADO',kind:'expense',status:'active'},{id:'ref',name:'PARCELAMENTO DE FATURA',kind:'expense',status:'active'}];
const row=(id:string,flow:'income'|'expense',category:string,amount:number,month:string):PlanRow=>({id,flow_type:flow,category_id:category,cost_center_id:null,planned_amount:amount,notes:null,competence_month:month});
describe('personal annual budget balance',()=>{
 it('sums the selected year and divides the annual difference by twelve',()=>{
 const rows=Array.from({length:12},(_,i)=>{const m='2027-'+String(i+1).padStart(2,'0')+'-01';return [row('i'+i,'income','i',921.1,m),row('e'+i,'expense','e',1250,m)];}).flat();
 expect(personalAnnualBalance(rows,categories,2027,'other')).toMatchObject({income:11053.2,expense:15000,balance:-3946.8,monthlyIncome:921.1,monthlyExpense:1250,monthlyBalance:-328.9});
 });
 it('does not extrapolate missing months or include adjacent years, duplicate IDs or excluded refinancing',()=>{
 const a=row('a','income','i',1200,'2027-03-01');
 const b=personalAnnualBalance([a,a,row('prior','income','i',999,'2026-12-01'),row('future','income','i',999,'2028-01-01'),row('r','expense','ref',500,'2027-03-01'),row('e','expense','e',600,'2027-03-01')],categories,2027,'other');
 expect(b).toMatchObject({income:1200,expense:600,balance:600,monthlyIncome:100,monthlyExpense:50,monthlyBalance:50});
 });
 it('keeps an empty income budget distinct from a registered zero',()=>{
 expect(personalAnnualBalance([],categories,2027,'other')).toMatchObject({income:0,expense:0,balance:0,incomeCount:0});
 expect(personalAnnualBalance([row('zero','income','i',0,'2027-01-01')],categories,2027,'other').incomeCount).toBe(1);
 });
});
