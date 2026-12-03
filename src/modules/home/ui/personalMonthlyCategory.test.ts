import {describe,it,expect} from 'vitest';
import {groupExpenses,nextMonth,plannedPaid,proportionalPaid,type MonthlyExpense} from './personalMonthlyCategory';
const expense=(id:string,plannedCents:number,paidCents:number):MonthlyExpense=>({id,category:'Teste',description:id,dueDate:'2026-12-01',source:'Conta',plannedCents,paidCents});
describe('monthly personal expense filters',()=>{
 it('partitions planned expenses into paid and pending without duplication',()=>{const rows=[expense('a',10000,10000),expense('b',5000,2000),expense('c',3000,0)];expect(groupExpenses(rows,'all')[0]?.cents).toBe(18000);expect(groupExpenses(rows,'paid')[0]?.cents).toBe(12000);expect(groupExpenses(rows,'pending')[0]?.cents).toBe(6000);});
 it('uses calendar month boundaries across the year',()=>{expect(nextMonth('2026-12')).toBe('2027-01-01');expect(nextMonth('2027-02')).toBe('2027-03-01');});
 it('allocates partial card payments proportionally and caps overpayment',()=>{expect(proportionalPaid(10000,50000,20000)).toBe(4000);expect(proportionalPaid(10000,50000,80000)).toBe(10000);expect(plannedPaid(10000,'paid',9000)).toBe(10000);});
});
