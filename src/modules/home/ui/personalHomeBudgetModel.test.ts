import {describe,it,expect} from 'vitest';
import {sumSavedPersonalBudget,groupSavedExpenseBudget,type SavedBudgetPlan} from './personalHomeBudgetModel';
const plan=(flow_type:SavedBudgetPlan['flow_type'],planned_amount:number,category_id:string|null):SavedBudgetPlan=>({flow_type,planned_amount,category_id,cost_center_id:null});
describe('home personal budget',()=>{
 it('includes personal plans without cost centers',()=>expect(sumSavedPersonalBudget([plan('income',17939.94,'salary'),plan('expense',24830.92,'other')])).toEqual({count:2,income:17939.94,expense:24830.92}));
 it('does not double count legacy aggregates with detailed plans',()=>expect(sumSavedPersonalBudget([plan('expense',100,'food'),plan('expense',100,null),plan('income',200,null)])).toEqual({count:2,income:200,expense:100}));
 it('distinguishes a saved zero plan from no plan',()=>{expect(sumSavedPersonalBudget([plan('expense',0,null)]).count).toBe(1);expect(sumSavedPersonalBudget([]).count).toBe(0);});
});

it('groups every monthly expense by category regardless of payment source and keeps saved limits',()=>{
 const rows=[{id:'financial_installment:a',category:'Empréstimo',categoryId:'loan',description:'Conta',dueDate:'2026-12-01',source:'Conta' as const,plannedCents:20000,paidCents:20000},{id:'card_installment:b',category:'Empréstimo',categoryId:'loan',description:'Cartão',dueDate:'2026-12-05',source:'Cartão' as const,plannedCents:30000,paidCents:0},{id:'recurring:c',category:'Empréstimo',categoryId:'loan',description:'Recorrência',dueDate:'2026-12-10',source:'Recorrência prevista' as const,plannedCents:50000,paidCents:0}];
 const result=groupSavedExpenseBudget([plan('expense',1200,'loan')],new Map([['loan','Empréstimo']]),rows);
 expect(result).toHaveLength(1);expect(result[0]).toMatchObject({budgetCents:120000,plannedCents:100000,paidCents:20000});expect(result[0]?.rows).toHaveLength(3);
 expect(groupSavedExpenseBudget([plan('expense',1000,null)],new Map(),rows)[0]?.rows).toHaveLength(3);
});

it('keeps active categories visible even when a future year has no saved budgets or commitments',()=>{const names=new Map([['food','Alimentação'],['health','Saúde']]);const groups=groupSavedExpenseBudget([],names,[],['food','health']);expect(groups).toHaveLength(2);expect(groups.every(row=>row.budgetCents===null&&row.plannedCents===0)).toBe(true);});
