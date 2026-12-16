import {describe,expect,it} from 'vitest';
import {measurementLimit} from './measurementLimit';
describe('measurement limits with protected reserves',()=>{
 it('shows gas ceiling and amount to reduce instead of treating reserve as available',()=>{
  expect(measurementLimit({balance:21060,reserve:10000,draft:12000,periodQuantity:290.6,rate:11060/290.6})).toEqual({maximum:11060,additional:0,excess:940,maximumQuantity:290.6,additionalQuantity:0});
 });
 it('reports additional quantity without exceeding money available',()=>{
  const r=measurementLimit({balance:39550,reserve:30000,draft:5500,periodQuantity:2941,rate:9550/2941});
  expect(r.maximum).toBe(9550);expect(r.additional).toBe(4050);expect(r.maximumQuantity).toBe(2941);expect(r.additionalQuantity).toBe(1247.23);
  expect(r.additionalQuantity!*(9550/2941)).toBeLessThanOrEqual(r.additional);
 });
 it('caps at physical capacity and shows money only when unit is unknown',()=>{
  expect(measurementLimit({balance:1000,reserve:0,draft:0,periodQuantity:10,rate:30}).maximum).toBe(300);
  expect(measurementLimit({balance:10000,reserve:0,draft:0}).maximumQuantity).toBeNull();
 });
});
