import {describe,it,expect} from 'vitest';
import {sumSavedPersonalBudget,type SavedBudgetPlan} from './personalHomeBudgetModel';
const plan=(flow_type:SavedBudgetPlan['flow_type'],planned_amount:number,category_id:string|null):SavedBudgetPlan=>({flow_type,planned_amount,category_id,cost_center_id:null});
describe('home personal budget',()=>{
 it('includes personal plans without cost centers',()=>expect(sumSavedPersonalBudget([plan('income',17939.94,'salary'),plan('expense',24830.92,'other')])).toEqual({count:2,income:17939.94,expense:24830.92}));
 it('does not double count legacy aggregates with detailed plans',()=>expect(sumSavedPersonalBudget([plan('expense',100,'food'),plan('expense',100,null),plan('income',200,null)])).toEqual({count:2,income:200,expense:100}));
 it('distinguishes a saved zero plan from no plan',()=>{expect(sumSavedPersonalBudget([plan('expense',0,null)]).count).toBe(1);expect(sumSavedPersonalBudget([]).count).toBe(0);});
});
