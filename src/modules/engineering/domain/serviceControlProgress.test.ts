import {describe,expect,it} from 'vitest';
import {serviceExecutionProgress,serviceContractBalance} from './serviceControlProgress';
describe('controle físico e financeiro independentes',()=>{
 it('separa o avanço físico do gás da medição contratual e do rascunho',()=>{
  const result=serviceExecutionProgress({contractedQuantity:1020,contractedValue:68000,executedQuantity:729.4,executedValue:56854.56});
  expect(result.remainingQuantity).toBe(290.6);
  expect(result.remainingExecutionValue).toBe(11145.44);
  expect(result.physicalPercent).toBeCloseTo(71.51,2);
  expect(serviceContractBalance(78000,56940,12000)).toEqual({balance:21060,projectedBalance:9060});
 });
 it('preserva o saldo físico real dos postes, mesmo com reserva financeira',()=>{
  const result=serviceExecutionProgress({contractedQuantity:4990,contractedValue:20000.09,executedQuantity:2549,executedValue:11766.30});
  expect(result.remainingQuantity).toBe(2441);
  expect(result.remainingExecutionValue).toBe(8233.79);
  expect(serviceContractBalance(50000,10450,5500)).toEqual({balance:39550,projectedBalance:34050});
 });
});
