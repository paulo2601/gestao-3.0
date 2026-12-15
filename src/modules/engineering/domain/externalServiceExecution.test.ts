import {describe,expect,it} from 'vitest';
import {aggregateExternalExecution,physicalProgress,type ExternalExecutionItem} from './externalServiceExecution';
const poles:ExternalExecutionItem={id:'poles',unit:'m',category:'Controle',contractedQuantity:4990,contractedAmount:20000.09,unitPrice:3.3731,legacyPrice:10.0201,opening:{paid:4450,meters:380}};
const reserve:ExternalExecutionItem={id:'reserve',unit:'vb',category:'Reserva',contractedQuantity:1,contractedAmount:30000,unitPrice:30000};
const links=[{targetId:'0202',itemId:'poles'},{targetId:'0202',itemId:'reserve'}];
const entries=[{itemId:'poles',date:'2026-10-08',quantity:380},{itemId:'poles',date:'2026-11-20',quantity:1669},{itemId:'poles',date:'2026-12-15',quantity:240}];
describe('infraestrutura: execução física independente do financeiro',()=>{
 it('preserva os 240 metros e o valor de 809,55, sem transformar reservas em metros',()=>{
  const result=aggregateExternalExecution([poles,reserve],links,entries,'2026-12-01',false,'2026-10').get('0202')!;
  expect(result.value).toBe(809.55);
  expect(result.physical).toEqual({quantity:4990,unit:'m',monthQuantity:240,accumulatedQuantity:2289});
  const p=physicalProgress(4990,548.9,240,2289);
  expect(p.remainingGoal).toBeCloseTo(308.9);
  expect(p.remainingContract).toBe(2701);
  expect(p.goalPercent).toBeCloseTo(43.72,2);
  expect(p.contractPercent).toBeCloseTo(45.87,2);
  expect(result.accumulatedValue).toBeCloseTo(10246.93,2);
 });
 it('preserva a regra financeira legada e separa mês de acumulado',()=>{
  const result=aggregateExternalExecution([poles,reserve],links,entries,'2026-10',true,'2026-10').get('0202')!;
  expect(result.value).toBe(3807.64);
  expect(result.physical?.monthQuantity).toBe(380);
  expect(result.physical?.accumulatedQuantity).toBe(2289);
 });
 it('mantém saldo acumulado quando não houve execução na competência e não duplica vínculos',()=>{
  const result=aggregateExternalExecution([poles,reserve],[...links,links[0]!],entries,'2027-01',false,'2026-10').get('0202')!;
  expect(result.value).toBe(0);
  expect(result.physical?.monthQuantity).toBe(0);
  expect(result.physical?.accumulatedQuantity).toBe(2289);
  expect(result.accumulatedValue).toBeGreaterThan(0);
 });
 it('não agrega unidades diferentes e não conta reservas como quantidade',()=>{
  const other={...poles,id:'other',unit:'un',contractedQuantity:3};
  const result=aggregateExternalExecution([poles,reserve,other],[...links,{targetId:'0202',itemId:'other'}],entries,'2026-12',false,'2026-10').get('0202')!;
  expect(result.physical).toBeNull();
 });
});
