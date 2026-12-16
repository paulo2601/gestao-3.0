import {describe,expect,it} from 'vitest';
import {calculateInfrastructureBudget,createInfrastructurePricing,type PricingItem,type PricingGroup} from './infrastructurePricing';
const gas:PricingItem={id:'gas',category:'Controle',unit:'m',contractedQuantity:1020,contractedAmount:68000,unitPrice:66.6667};
const reserve:PricingItem={id:'reserve',category:'Reserva',unit:'vb',contractedQuantity:1,contractedAmount:10000,unitPrice:10000};
const entries=[{itemId:'gas',date:'2026-10-15',quantity:416.4},{itemId:'gas',date:'2026-11-15',quantity:313},{itemId:'gas',date:'2026-12-15',quantity:100}];
const group:PricingGroup={id:'g',itemIds:['gas','reserve'],contracted:78000,closures:[{month:'2026-10',amount:44850},{month:'2026-11',amount:12090}]};
describe('pricing by finalized competence and protected reserves',()=>{
 it('recalculates gas using the November closing and keeps open execution outside the denominator',()=>{
  const b=calculateInfrastructureBudget(group,[gas,reserve],entries,'2026-12-01');
  expect(b.free).toBe(11060);expect(b.reserve).toBe(10000);expect(b.measured).toBe(56940);
  expect(b.remaining.get('gas')).toBeCloseTo(290.6);expect(b.rates.get('gas')).toBeCloseTo(38.0591879,5);
  expect((b.rates.get('gas')??0)*290.6).toBeCloseTo(11060,2);
 });
 it('does not reprice November after December closes',()=>{
  const extended={...group,closures:[...group.closures,{month:'2026-12',amount:3805.92}]};
  const p=createInfrastructurePricing([gas,reserve],entries,[extended]);
  expect(p.rate(gas,'2026-11')).toBeCloseTo(23150/603.6,6);
  expect(p.rate(gas,'2026-12')).toBeCloseTo(11060/290.6,6);
  expect(p.rate(gas,'2027-01')).toBeCloseTo(7254.08/190.6,6);
 });
 it('never allocates the same financial balance twice to several linked physical items',()=>{
  const other={...gas,id:'other',contractedQuantity:100,unitPrice:10};
  const b=calculateInfrastructureBudget({...group,itemIds:[...group.itemIds,'other']},[gas,reserve,other],entries,'2026-12');
  expect([...b.remaining].reduce((sum,[id,q])=>sum+q*(b.rates.get(id)??0),0)).toBeCloseTo(11060,2);
 });
 it('returns zero free budget when the balance is already committed to reserves',()=>{
  const b=calculateInfrastructureBudget({...group,contracted:60000},[gas,reserve],entries,'2026-12');
  expect(b.free).toBe(0);expect(b.rates.get('gas')).toBe(0);
 });
});

describe('explicit reserve release accounting',()=>{
 it('does not consume reserves simply because a reserve activity was executed',()=>{
  const done=[...entries,{itemId:'reserve',date:'2026-11-20',quantity:0.5}];
  const b=calculateInfrastructureBudget(group,[gas,reserve],done,'2026-12');
  expect(b.reserve).toBe(10000);expect(b.free).toBe(11060);
 });
 it('reduces the protected reserve only by an authorized closed amount',()=>{
  const released={...group,closures:[{month:'2026-10',amount:44850},{month:'2026-11',amount:17090}],reserveReleases:[{itemId:'reserve',month:'2026-11',amount:5000}]};
  const b=calculateInfrastructureBudget(released,[gas,reserve],entries,'2026-12');
  expect(b.reserve).toBe(5000);expect(b.free).toBe(11060);
 });
});
