import {describe,expect,it} from 'vitest';
import shell from '../../../app/AppShell.tsx?raw';
import page from './PersonalSettlementsPage.tsx?raw';
import repo from '../infrastructure/SupabasePersonalSettlementsRepository.ts?raw';
describe('isolated legacy personal settlements',()=>{
 it('keeps the CR-only company filter and gives only the authorized tenant owner the legacy scope',()=>{
  expect(shell).toContain('!crOnly||c.id===crOnlyCompany');
  expect(shell).toContain("context.tenant.tenantId===crOnlyTenant&&context.tenant.role==='tenant_owner'");
  expect(shell).toContain("company.appVariant!=='secondary'");
  expect(shell).toContain('companies={[legacySettlementCompany]} readOnlyOwnerId={session.user.id}');
 });
 it('reads only owner records and never reads bank balances in the legacy view',()=>{
  expect(repo.match(/\.eq\('user_id',readOnlyOwnerId\)/g)).toHaveLength(3);
  expect(repo).toContain('readOnlyOwnerId?Promise.resolve({data:[] as AccountRow[],error:null})');
  expect(page).toContain('if(readOnly)return;setSaving(true)');
  expect(page).toContain('open={!readOnly&&movementTarget!==null}');
  expect(page).toContain('open={!readOnly&&deleteTarget!==null}');
 });
});
