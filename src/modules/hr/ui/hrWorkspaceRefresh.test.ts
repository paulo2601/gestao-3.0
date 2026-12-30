import {describe,expect,it} from 'vitest';
import {resolveHrWorkspaceTab,withHrWorkspaceTab,tabs} from './hrWorkspaceTabs';
import hrSource from './HrWorkspacePage.tsx?raw';
import dialogSource from '../../../shared/ui/Dialog.tsx?raw';
import shellSource from '../../../app/AppShell.tsx?raw';
import refreshSource from '../../../shared/ui/screenRefresh.ts?raw';
import noticeSource from '../../../app/UpdateNotice.tsx?raw';
import bootstrapSource from '../../../main.tsx?raw';
import attendanceSource from './HrAttendanceSection.tsx?raw';
import monthlySource from './HrMonthlyClockClosing.tsx?raw';
import serviceSource from '../infrastructure/HrWorkspaceService.ts?raw';
describe('HR refresh navigation',()=>{
 it('restores each HR tab from a reconstructed URL, including both clock screens and compliance',()=>{
  for(const {id} of tabs){
   const original=new URLSearchParams('company=CR');
   const updated=withHrWorkspaceTab(original,id);
   expect(original.get('tab')).toBeNull();
   expect(updated.get('company')).toBe('CR');
   expect(resolveHrWorkspaceTab(new URLSearchParams(updated.toString()))).toBe(id);
  }
 });
 it('uses the dashboard only when the route has no valid tab',()=>{
  expect(resolveHrWorkspaceTab(new URLSearchParams())).toBe('dashboard');
  expect(resolveHrWorkspaceTab(new URLSearchParams('tab=invalid'))).toBe('dashboard');
 });
 it('keeps the HR tab URL-backed and the local refresh wired to data loaders',()=>{
  expect(hrSource).toContain('const tab=resolveHrWorkspaceTab(searchParams)');
  expect(hrSource).toContain('setSearchParams(previous=>withHrWorkspaceTab(previous,next),{replace:true})');
  expect(dialogSource).toContain('onClick={()=>void refreshDialog()}');
  expect(dialogSource).toContain('requestScreenRefresh();');
  expect(shellSource).toContain('onClick={refreshApplication}');
  expect(shellSource).not.toContain('requestScreenRefresh();');
  expect(refreshSource).toContain('new URL(window.location.href)');
  expect(refreshSource).toContain("url.searchParams.set('atualizar',String(Date.now()))");
  expect(refreshSource).toContain('window.location.replace(url.toString())');
  expect(attendanceSource).toContain('[date,employees,clockRefresh,onFeedback,screenRevision]');
  expect(monthlySource).toContain('[month,scopes,employees,refresh,screenRevision]');
 });
 it('checks for releases when the notice mounts and defers only the current build',()=>{
  expect(noticeSource).toContain("new Event('gestao-check-update')");
  expect(bootstrapSource).toContain("addEventListener('gestao-check-update'");
  expect(noticeSource).toContain('version===deferredVersion');
 });
});

describe('monthly inline correction',()=>{
 it('expands the selected employee and filters only pending days',()=>{
  expect(monthlySource).toContain('aria-expanded={selected===r.employee.employmentContractId}');
  expect(monthlySource).toContain('r.days.filter(pendingDay).map');
  expect(monthlySource).toContain('=>applySavedDay(r.employee.employmentContractId,day,punches,worked,difference)');
  expect(monthlySource).toContain('setPunchesByDay(previous=>new Map(previous).set');
  expect(monthlySource).toContain('setRows(previous=>previous.map');
  expect(monthlySource).toContain('Confirmo os horários efetivamente trabalhados.');
  expect(monthlySource).not.toContain('const openDay=');
 });
 it('saves only changed punches in one audited write',()=>{
  expect(monthlySource).toContain('punches:changed');
  expect(serviceSource).toContain(".upsert(rows,{onConflict:'employment_contract_id,attendance_date,punch_kind'})");
  expect(serviceSource).toContain('changed_by:userId');
 });
});
