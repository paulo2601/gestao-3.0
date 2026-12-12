import {describe,expect,it} from 'vitest';
import {resolveHrWorkspaceTab,withHrWorkspaceTab,tabs} from './hrWorkspaceTabs';
import hrSource from './HrWorkspacePage.tsx?raw';
import dialogSource from '../../../shared/ui/Dialog.tsx?raw';
import shellSource from '../../../app/AppShell.tsx?raw';
import attendanceSource from './HrAttendanceSection.tsx?raw';
import monthlySource from './HrMonthlyClockClosing.tsx?raw';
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
  expect(dialogSource).toContain('onClick={requestScreenRefresh}');
  expect(shellSource).toContain("if(location.pathname==='/'");
  expect(attendanceSource).toContain('[date,employees,clockRefresh,onFeedback,screenRevision]');
  expect(monthlySource).toContain('[month,scopes,employees,refresh,screenRevision]');
 });
});
