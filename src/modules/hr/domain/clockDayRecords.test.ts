import {describe,expect,it} from 'vitest';
import {clockRecordStatus,reconcileClockRecords,clockKinds} from './clockDayRecords';
describe('consistent attendance status',()=>{
 it('recognizes four RH adjustments without a daily presence row',()=>{
  const corrections=clockKinds.map((kind,index)=>({employment_contract_id:'f',attendance_date:'2026-12-16',punch_kind:kind,corrected_time:['07:02','12:01','13:02','16:57'][index]!,created_at:'2026-12-17T22:59:00Z'}));
  const {records}=reconcileClockRecords([],corrections,[]);
  expect(records.get('f|2026-12-16')).toEqual({entry:'07:02',lunch_out:'12:01',lunch_in:'13:02',exit:'16:57'});
  expect(clockRecordStatus({count:4})).toBe('Presente');
 });
 it('does not mark manual presence or partial punches complete',()=>{
  expect(clockRecordStatus({count:0,attendanceStatus:'present',summaryOnly:true})).toBe('Ponto incompleto');
  expect(clockRecordStatus({count:1,attendanceStatus:'present'})).toBe('Ponto incompleto');
  expect(clockRecordStatus({count:0,attendanceStatus:'medical_certificate'})).toBe('Atestado');
  expect(clockRecordStatus({count:0})).toBe('Sem registro');
 });
 it('keeps only corrections after cancellation, even when an earlier event exists',()=>{
  const cancellation={employment_contract_id:'a',attendance_date:'2026-12-17',punch_kind:'all' as const,cancelled_at:'2026-12-17T21:00:00Z'};
  const event={employment_contract_id:'a',punch_kind:'entry',captured_at:'2026-12-17T10:00:00Z'};
  const correction={employment_contract_id:'a',attendance_date:'2026-12-17',punch_kind:'entry' as const,corrected_time:'07:02',created_at:'2026-12-17T22:00:00Z'};
  const result=reconcileClockRecords([event],[correction],[cancellation]);
  expect(result.records.get('a|2026-12-17')?.entry).toBe('07:02');
  expect(result.wasCancelled('a|2026-12-17','exit')).toBe(true);
  expect(result.dayCancelled('a|2026-12-17')).toBe(false);
  expect(reconcileClockRecords([event],[{...correction,created_at:'2026-12-17T20:00:00Z'}],[cancellation]).dayCancelled('a|2026-12-17')).toBe(true);
 });
});
