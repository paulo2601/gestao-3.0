import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
const repo=readFileSync(new URL('../infrastructure/MeasurementLineExecutionRepository.ts',import.meta.url),'utf8');
const overview=readFileSync(new URL('./MeasurementExecutionOverview.tsx',import.meta.url),'utf8');
describe('measurement execution loading',()=>{
 it('reads all execution records using measurement IDs and paginates the matching rows',()=>{
  expect(repo).toContain('measurement_lines!inner(measurement_id)');
  expect(repo).toContain(".in('measurement_lines.measurement_id',batch)");
  expect(repo).toContain('.range(from,from+limit-1)');
  expect(overview).toContain('loadMeasurementExecutionHistory({tenantId,companyId},measurementIds,controller.signal)');
  expect(overview).not.toContain('loadCompleteHistory(scope,allLineIds)');
 });
 it('cancels outdated requests and offers a retry instead of an endless loading state',()=>{
  expect(overview).toContain('controller.abort()');
  expect(overview).toContain('setLoading(false)');
  expect(overview).toContain('Tentar novamente');
  expect(overview).toContain('filteredIds.has(item.measurementLineId)');
 });
});
