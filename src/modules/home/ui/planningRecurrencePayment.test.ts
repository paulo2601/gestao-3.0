import {describe,it,expect} from 'vitest';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./PlanningPaymentsDialog.tsx',import.meta.url),'utf8');
const prepare=source.slice(source.indexOf('async function receiveRecurrence('),source.indexOf('async function openRecurrenceMaintenance('));
describe('personal recurrence payment preparation',()=>{
 it('uses the selected occurrence rather than blocking on an earlier forecast',()=>{
  expect(prepare).toContain("p_occurrence:match[2],p_operation:'edit',p_scope:'single'");
  expect(prepare).toContain(".eq('occurrence_date',match[2])");
  expect(prepare).toContain('row.entryId===entryId&&row.dueDate===match[2]&&row.entryType===item.entryType');
 });
 it('verifies the forecast and scopes the selected occurrence to the company',()=>{
  expect(prepare).toContain("Number(forecast.amount)!==item.amount");
  expect(prepare).toContain(".eq('tenant_id',scope.tenantId).eq('company_id',scope.companyId)");
  expect(prepare).toContain("if(prepareError)throw new Error(prepareError.message)");
 });
});
