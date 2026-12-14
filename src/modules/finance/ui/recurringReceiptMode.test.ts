import {describe,it,expect} from 'vitest';
import {effectiveRecurringReceiptMode} from './recurringReceiptMode';
describe('recurring receipt scheduling',()=>{
 it('automatically schedules future salary without a second confirmation',()=>{
  expect(effectiveRecurringReceiptMode('2026-12-20','2026-12-14','')).toBe('planned');
 });
 it('never credits future income even with a previously selected received mode',()=>{
  expect(effectiveRecurringReceiptMode('2026-12-20','2026-12-14','received')).toBe('planned');
 });
 it('keeps explicit choice for today or past dates',()=>{
  expect(effectiveRecurringReceiptMode('2026-12-14','2026-12-14','')).toBe('');
  expect(effectiveRecurringReceiptMode('2026-12-13','2026-12-14','received')).toBe('received');
  expect(effectiveRecurringReceiptMode('2026-12-13','2026-12-14','planned')).toBe('planned');
 });
});
