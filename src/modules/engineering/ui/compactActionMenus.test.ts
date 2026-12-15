import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import measurement from './GuidedMeasurementFlow.tsx?raw';
import production from './EngineeringProductionWorkspace.tsx?raw';
const menu=readFileSync(new URL('../../../shared/ui/ActionMenu.tsx',import.meta.url),'utf8');
describe('compact action menus',()=>{
 it('keeps all seven measurement actions in the top menu without the old footer',()=>{
  const nav=measurement.slice(measurement.indexOf('<nav className="measurement-execution-tabs"'),measurement.indexOf('</nav>',measurement.indexOf('<nav className="measurement-execution-tabs"')));
  for(const label of ['Cancelar medição','Serviço não cadastrado','Imprimir medição','Imprimir meta','Compartilhar PDF','Salvar rascunho','Finalizar medição'])expect(nav).toContain(label);
  expect(nav).toContain('<ActionMenu');
  expect(measurement).not.toContain('className="ams-bottom-actions measurement-hub__footer"');
  expect(nav).toContain('finalizeMeasurement()');
 });
 it('keeps the primary production action visible and secondary actions grouped',()=>{
  const start=production.indexOf('className="production-modern__actions"');
  const end=production.indexOf('</ActionMenu>',start);
  const actions=production.slice(start,end);
  expect(actions.indexOf('Lançar produção')).toBeLessThan(actions.indexOf('<ActionMenu'));
  for(const label of ['Valores','Competência','Fechar / reabrir','Imprimir','Por colaborador','Saldo'])expect(actions).toContain(label);
 });
 it('closes the shared menu without changing the parent screen on Escape',()=>{
  expect(menu).toContain("event.key==='Escape'");
  expect(menu).toContain('event.stopPropagation()');
  expect(menu).toContain("document.removeEventListener('pointerdown',outside)");
  expect(menu).toContain('aria-expanded={visible}');
 });
});
