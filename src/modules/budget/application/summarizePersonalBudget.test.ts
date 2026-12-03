import {describe,it,expect} from 'vitest';
import {summarizePersonalBudget} from './summarizePersonalBudget';
import type {MonthlyExpense} from '../../home/ui/personalMonthlyCategory';
function row(id:string,categoryId:string|null,plannedCents:number,paidCents:number,source:MonthlyExpense['source']='Conta'):MonthlyExpense{return{id,categoryId,category:'Teste',description:id,dueDate:'2026-12-01',source,plannedCents,paidCents};}
describe('personal monthly budget',()=>{
 it('includes classified open-card installments and recurring expenses exactly once',()=>{const data=summarizePersonalBudget([row('salary','salary',500000,200000)],[row('open-card','food',120000,0,'Cartão'),row('partial-card','food',30000,10000,'Cartão'),row('fixed','housing',100000,0,'Recorrência prevista')]);expect(data.plannedByCategory).toEqual({'income:salary':5000,'expense:food':1500,'expense:housing':1000});expect(data.byCategory['expense:food']).toBe(100);expect(data.expense).toBe(100);expect(data.pendingExpense).toBe(2400);expect(data.income+data.pendingIncome).toBe(5000);});
 it('preserves truly missing category for explicit validation',()=>{expect(summarizePersonalBudget([], [row('missing',null,5000,0)]).plannedByCategory['expense:']).toBe(50);});
});
