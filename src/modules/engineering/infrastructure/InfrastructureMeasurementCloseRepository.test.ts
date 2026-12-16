import {describe,expect,it} from 'vitest';
import {parseInfrastructureCloseReview} from './InfrastructureMeasurementCloseRepository';

const row={target_id:'gas',description:'Infra gás',planned:'12000.00',free_balance:'11060.00',protected_reserve:'10000.00',physical_value:'0.00',reserve_executed:'0.00',reserve_needed:'12000.00',blocked_reason:'Projeção acima da execução registrada.'};
describe('infrastructure closing response validation',()=>{
 it('accepts the actual array of numeric values and decimal strings',()=>{
  expect(parseInfrastructureCloseReview([row])).toEqual([row]);
  expect(parseInfrastructureCloseReview([{...row,planned:100,blocked_reason:null}])).toHaveLength(1);
  expect(parseInfrastructureCloseReview([])).toEqual([]);
 });
 it('fails closed on malformed data instead of permitting a closure',()=>{
  for(const invalid of [null,undefined,row,[{...row,reserve_needed:'invalid'}],[{...row,blocked_reason:undefined}],[{...row,physical_value:''}]])
   expect(()=>parseInfrastructureCloseReview(invalid)).toThrow('Resposta inválida');
 });
});
