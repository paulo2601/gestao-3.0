import { describe,it,expect } from 'vitest';
import { createCompanyReportPdf,statementDueLabel } from './companyReportPdf';
describe('statement due date',()=>{
 it('uses the selected statement month across years',()=>{expect(statementDueLabel('2026-11-01',25)).toBe('25/11/2026');expect(statementDueLabel('2026-12-01',25)).toBe('25/12/2026');expect(statementDueLabel('2027-01-01',25)).toBe('25/01/2027');});
 it('prefers recorded due dates and clamps short months',()=>{expect(statementDueLabel('2026-12-01',25,'2026-12-28')).toBe('28/12/2026');expect(statementDueLabel('2027-02-01',31)).toBe('28/02/2027');expect(statementDueLabel('2028-02-01',31)).toBe('29/02/2028');});
});
describe('company report PDF',()=>{
 const data={card:'Caixa Camila',period:'12/2026',dueDate:'25/12/2026',filter:'Todas as empresas',groups:[{name:'Pessoal',total:125}],rows:[{date:'10/12/2026',description:'Compra de material',company:'Pessoal',amount:125}]};
 it('produces complete nonempty PDF bytes for populated and empty filters',()=>{for(const rows of [data.rows,[]]){const bytes=new Uint8Array(createCompanyReportPdf({...data,rows}));expect(bytes.length).toBeGreaterThan(1000);const txt=new TextDecoder().decode(bytes);expect(txt.startsWith('%PDF-')).toBe(true);expect(txt.trimEnd().endsWith('%%EOF')).toBe(true);}});
 it('paginates large reports',()=>{const bytes=createCompanyReportPdf({...data,rows:Array.from({length:150},(_,i)=>({...data.rows[0]!,description:'Compra '+i}))});const txt=new TextDecoder().decode(bytes);expect((txt.match(/\/Type \/Page\b/g)??[]).length).toBeGreaterThan(1);});
});
