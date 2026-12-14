import {describe,it,expect} from 'vitest';
import {createBankStatementPdf,createBankStatementXlsx,statementReportTotals,type BankStatementReport} from './bankStatementReport';
const report:BankStatementReport={account:'Conta exemplo',bank:'Banco',company:'Pessoal',period:'12/2026',filter:'Todas',currentBalance:5.49,movements:[{movementOn:'2026-12-13',description:'Transferência & recebimento',direction:'inflow',amount:250},{movementOn:'2026-12-13',description:'=Texto literal <teste>',direction:'outflow',amount:245.5}]};
function readStoredZip(buffer:ArrayBuffer){
 const v=new DataView(buffer),bytes=new Uint8Array(buffer),decoder=new TextDecoder(),files=new Map<string,string>();let i=0;
 while(i+30<=bytes.length&&v.getUint32(i,true)===0x04034b50){const size=v.getUint32(i+18,true),nameLen=v.getUint16(i+26,true),extraLen=v.getUint16(i+28,true),start=i+30+nameLen+extraLen;expect(v.getUint16(i+8,true)).toBe(0);files.set(decoder.decode(bytes.slice(i+30,i+30+nameLen)),decoder.decode(bytes.slice(start,start+size)));i=start+size;}
 expect(v.getUint32(i,true)).toBe(0x02014b50);expect(v.getUint32(bytes.length-22,true)).toBe(0x06054b50);return files;
}
describe('bank statement files',()=>{
 it('reconciles selected entries and exits in cents',()=>expect(statementReportTotals(report)).toEqual({income:250,expense:245.5,net:4.5}));
 it('produces a complete PDF for empty and populated statements',()=>{for(const movements of [report.movements,[]]){const bytes=new Uint8Array(createBankStatementPdf({...report,movements}));const txt=new TextDecoder().decode(bytes);expect(bytes.length).toBeGreaterThan(1000);expect(txt.startsWith('%PDF-')).toBe(true);expect(txt.trimEnd().endsWith('%%EOF')).toBe(true);}});
 it('paginates long statements',()=>{const pdf=new TextDecoder().decode(createBankStatementPdf({...report,movements:Array.from({length:120},()=>report.movements[0]!)}));expect((pdf.match(/\/Type \/Page\b/g)??[]).length).toBeGreaterThan(1);});
 it('creates native Excel with numeric values, dates, styles, literal descriptions and filters',()=>{const files=readStoredZip(createBankStatementXlsx(report));expect(files.size).toBe(6);const sheet=files.get('xl/worksheets/sheet1.xml')!;expect(sheet).toContain('<v>250</v>');expect(sheet).toContain('<v>245.5</v>');expect(sheet).toContain('Transferência &amp; recebimento');expect(sheet).toContain('=Texto literal &lt;teste&gt;');expect(sheet).not.toContain('<f>');expect(sheet).toContain('autoFilter ref="A8:E10"');expect(files.get('xl/styles.xml')).toContain('dd/mm/yyyy');});
});
