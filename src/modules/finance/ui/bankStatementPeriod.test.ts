import {describe,it,expect} from 'vitest';
import {statementRange,statementToday,statementRangeLabel} from './bankStatementPeriod';
const today='2026-12-14',custom={start:'2026-01-01',end:'2026-03-31'};
describe('bank statement period',()=>{
 it('includes current month or year only through today',()=>{expect(statementRange('month','2026-12','2026',custom,today)).toEqual({start:'2026-12-01',end:today});expect(statementRange('year','2026-12','2026',custom,today)).toEqual({start:'2026-01-01',end:today});});
 it('includes all dates in historical months, leap years and custom ranges',()=>{expect(statementRange('month','2024-02','2026',custom,today)?.end).toBe('2024-02-29');expect(statementRange('year','2026-12','2025',custom,today)?.end).toBe('2025-12-31');expect(statementRange('custom','2026-12','2026',custom,today)).toEqual(custom);expect(statementRangeLabel(custom)).toBe('01/01/2026 a 31/03/2026');});
 it('rejects inverted, missing and future ranges',()=>{expect(statementRange('custom','2026-12','2026',{start:'2026-04-01',end:'2026-03-31'},today)).toBeNull();expect(statementRange('year','2026-12','2027',custom,today)).toBeNull();expect(statementRange('custom','2026-12','2026',{start:'2026-02-30',end:'2026-03-31'},today)).toBeNull();});
 it('uses São Paulo calendar date rather than UTC',()=>expect(statementToday(new Date('2026-12-15T01:00:00Z'))).toBe('2026-12-14'));
});
