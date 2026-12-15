import {describe,expect,it} from 'vitest';
import source from './GuidedMeasurementFlow.tsx?raw';
import dialog from './MeasurementRemovalDialog.tsx?raw';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('./measurement-removal.css',import.meta.url),'utf8');
describe('measurement full deselection',()=>{
 it('asks for confirmation before entering the saving state, without an unresolved promise',()=>{
  const start=source.indexOf('async function confirmSelection(');
  const end=source.indexOf('async function saveHeader()',start);
  const save=source.slice(start,end);
  expect(save).toContain('if(!confirmedRemoval){setError(null);setRemovalConfirmation(true);return;}');
  expect(save.indexOf('setRemovalConfirmation(true)')).toBeLessThan(save.indexOf('setSaving(true)'));
  expect(save).not.toContain('new Promise');
  expect(save).not.toContain('deleteLineExecution');
  expect(save).toContain('await replaceMeasurementParityStage(scope,');
  expect(save).toContain("references:effectiveQuantity===0");
  expect(save).toContain("finally{setSaving(false);}");
  expect(save).toContain("item.status==='draft'");
 });
 it('places confirmation above the picker and explicitly handles cancellation',()=>{
  expect(dialog).toContain('createPortal(');
  expect(dialog).toContain('document.body');
  expect(dialog).toContain('onClick={onCancel}');
  expect(dialog).toContain('onClick={onConfirm}');
  expect(css).toContain('z-index:2000');
  expect(source).toContain('onConfirm={()=>void confirmSelection(true)}');
  expect(source).toContain('onCancel={()=>setRemovalConfirmation(false)}');
 });
});
