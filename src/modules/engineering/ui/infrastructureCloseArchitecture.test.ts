import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('./InfrastructureMeasurementCloseDialog.tsx',import.meta.url),'utf8');
const repo=readFileSync(new URL('../infrastructure/InfrastructureMeasurementCloseRepository.ts',import.meta.url),'utf8');
describe('infrastructure close architecture',()=>{
 it('delegates review and close to the repository',()=>{
  expect(ui).toContain('loadInfrastructureCloseReview(measurementId)');
  expect(ui).toContain('closeInfrastructureMeasurement(measurementId,authorization)');
  expect(ui).not.toContain('getSupabaseClient');
 });
 it('retains the database review and explicit reserve authorization',()=>{
  expect(repo).toContain("rpc('infrastructure_measurement_close_review'");
  expect(repo).toContain("rpc('set_measurement_status'");
  expect(repo).toContain("'AUTORIZAR_RESERVA:'+authorization.toFixed(2)");
 });
});
