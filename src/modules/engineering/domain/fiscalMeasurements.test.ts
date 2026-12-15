import {describe,expect,it} from 'vitest';
import {summarizeFinalizedFiscalMeasurements,totalFiscalMeasurements} from './fiscalMeasurements';
describe('finalized fiscal measurements',()=>{
 it('includes approved and closed gross with extras, excludes drafts and canceled records',()=>{
  const rows=[{id:'a',status:'approved',gross:1024618.24},{id:'d',status:'draft',gross:104300},{id:'c',status:'cancelled',gross:500},{id:'f',status:'closed',gross:100}];
  const data=summarizeFinalizedFiscalMeasurements(rows,[{measurementId:'a',type:'inss',amount:35861.65},{measurementId:'a',type:'iss',amount:51230.91},{measurementId:'a',type:'rt',amount:81969.46},{measurementId:'d',type:'rt',amount:8344},{measurementId:'f',type:'rt',amount:8}]);
  expect([...data.keys()]).toEqual(['a','f']);
  expect(totalFiscalMeasurements([...data.values()])).toEqual({gross:102471824,inss:3586165,iss:5123091,rt:8197746});
 });
 it('uses stored amounts rather than current percentages and adds exact cents',()=>{
  const result=summarizeFinalizedFiscalMeasurements([{id:'a',status:'approved',gross:1000}],[{measurementId:'a',type:'rt',amount:0.1},{measurementId:'a',type:'rt',amount:0.2}]);
  expect(result.get('a')?.rt).toBe(0.3);
 });
});
