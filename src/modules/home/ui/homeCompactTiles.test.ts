import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
const ui=readFileSync(new URL('./HomePage.tsx',import.meta.url),'utf8');
const css=readFileSync(new URL('./home.css',import.meta.url),'utf8');
const sort=readFileSync(new URL('./home-sortable.css',import.meta.url),'utf8');
describe('compact dashboard preview',()=>{
 it('shows more due dates with responsive grid and financial colors',()=>{
  expect(ui).toContain('.sort((a,b)=>a.dueDate.localeCompare(b.dueDate)).slice(0,12)');
  expect(css).toContain('repeat(auto-fill,minmax(min(100%,200px),1fr))');
  expect(css).toContain('.due-tile--expense .due-tile__details>b');
  expect(css).toContain('.due-tile--income .due-tile__details>b');
 });
 it('separates the usage badge from the reordering control and preserves contrast on hover',()=>{
  expect(ui).toContain('credit-card-tile__usage');
  expect(css).toContain('padding-right:38px');
  expect(sort).toContain('width:32px;height:32px');
  expect(css).toContain('.home-approved .credit-card-tile:hover:not(:disabled)');
 });
});
