import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
const shell=readFileSync(new URL('../../../app/AppShell.tsx',import.meta.url),'utf8');
const home=readFileSync(new URL('./HomePage.tsx',import.meta.url),'utf8');
describe('home payment navigation regression',()=>{
 it('refreshes data instead of destroying the dashboard and active dialogs',()=>{
  expect(shell).not.toContain('<HomePage key={homeRefreshToken}');
  expect(shell).toContain('<HomePage refreshToken={homeRefreshToken}');
  expect(home).toContain('const orderRefreshToken=localRefreshToken+refreshToken');
 });
 it('keeps the origin and filters while a direct action is open',()=>{
  const action=home.slice(home.indexOf('function runSummaryAction'),home.indexOf('if((overview.status'));
  expect(action).toContain('setPaymentReturnDetail(summaryDetail)');
  expect(action).not.toContain('setSummaryDetail(null)');
  expect(home).toContain('open={summaryDetail!==null&&paymentReturnDetail===null}');
  expect(home).toContain('onActionCompleted={()=>{if(paymentReturnDetail)finishSummaryAction();}}');
  expect(home).toContain('function finishSummaryAction(){setDirectAction(null);setPlanningOpen(false);setPaymentReturnDetail(null);setOrderRefreshToken(v=>v+1);}');
 });
});
