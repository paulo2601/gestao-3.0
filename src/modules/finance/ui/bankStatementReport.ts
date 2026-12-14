import {jsPDF} from 'jspdf';
import type {FinancialAccountMovement} from '../domain/accounts';

export interface BankStatementReport {
 account:string;bank:string;company:string;period:string;filter:string;currentBalance:number;
 movements:readonly Pick<FinancialAccountMovement,'movementOn'|'description'|'direction'|'amount'>[];
}
const cents=(v:number)=>Math.round(v*100);
const money=(v:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v).replace(/\u00a0/g,' ');
const dateLabel=(s:string)=>s.slice(0,10).split('-').reverse().join('/');
const clean=(s:string)=>s.replace(/[\u0000-\u001f\u007f]/g,' ');
export function statementReportTotals(data:BankStatementReport){
 let income=0,expense=0;for(const row of data.movements){if(row.direction==='inflow')income+=cents(row.amount);else expense+=cents(row.amount);}
 return {income:income/100,expense:expense/100,net:(income-expense)/100};
}
export function createBankStatementPdf(data:BankStatementReport):ArrayBuffer{
 const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 const totals=statementReportTotals(data);
 let y=0;
 const text=(value:string,x:number,yy:number,size=9,bold=false,align:'left'|'right'='left',color:[number,number,number]=[28,41,57])=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color);doc.text(clean(value),x,yy,{align});};
 const wrap=(value:string,width:number,size=9):string[]=>{doc.setFont('helvetica','normal');doc.setFontSize(size);return doc.splitTextToSize(clean(value),width) as string[];};
 const header=()=>{
  doc.setFillColor(17,91,75);doc.roundedRect(10,10,190,18,2,2,'F');text('GESTÃO PESSOAL | Extrato bancário',14,21,14,true,'left',[255,255,255]);
  y=35;for(const line of wrap(data.account+' | '+data.bank+' | '+data.company,190,10)){text(line,10,y,10,true);y+=5;}
  for(const line of wrap('Período: '+data.period+' | Filtro: '+data.filter,190)){text(line,10,y);y+=5;}
  const cards=[['Saldo atual',data.currentBalance],['Entradas selecionadas',totals.income],['Saídas selecionadas',totals.expense],['Resultado do período',totals.net]] as const;
  cards.forEach(([label,val],i)=>{const x=10+i*48;doc.setFillColor(241,247,245);doc.roundedRect(x,y,46,17,2,2,'F');text(label,x+2,y+5,7.5);text(money(val),x+44,y+12,10,true,'right',val<0?[175,36,30]:[17,91,75]);});
  y+=23;
 };
 const tableHeader=()=>{doc.setFillColor(17,91,75);doc.rect(10,y,190,7,'F');const white:[number,number,number]=[255,255,255];text('Data',12,y+5,8,true,'left',white);text('Descrição',35,y+5,8,true,'left',white);text('Entrada',163,y+5,8,true,'right',white);text('Saída',198,y+5,8,true,'right',white);y+=7;};
 const nextPage=()=>{doc.addPage();header();tableHeader();};
 header();tableHeader();
 const rows=[...data.movements].sort((a,b)=>a.movementOn.localeCompare(b.movementOn));
 for(const [i,row] of rows.entries()){
  const desc=wrap(row.description||'Movimentação',94);let offset=0;
  while(offset<Math.max(1,desc.length)){
   if(y+10>276)nextPage();
   const count=Math.min(Math.max(1,desc.length-offset),Math.max(1,Math.floor((276-y-3)/4)));
   const h=count*4+3;if(i%2===0){doc.setFillColor(245,248,247);doc.rect(10,y,190,h,'F');}
   if(offset===0){text(dateLabel(row.movementOn),12,y+4.6,8);text(money(row.amount),row.direction==='inflow'?163:198,y+4.6,8.5,true,'right',row.direction==='inflow'?[17,104,72]:[175,36,30]);}
   desc.slice(offset,offset+count).forEach((line,j)=>text(line,35,y+4.6+j*4,8.5));
   y+=h;offset+=count;
  }
 }
 if(!rows.length){text('Nenhuma movimentação no período selecionado.',12,y+6);y+=10;}
 if(y+16>276)nextPage();text('Total selecionado ('+rows.length+' movimentações)',12,y+6,9,true);text(money(totals.income),163,y+6,9,true,'right');text(money(totals.expense),198,y+6,9,true,'right');
 const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);text('Extrato do sistema • saldo atual na emissão, não saldo de encerramento do mês.',10,285,7);text('Página '+i+' de '+n,200,291,8,false,'right');}
 const result=doc.output('arraybuffer'),bytes=new Uint8Array(result),decoder=new TextDecoder();
 if(bytes.length<100||decoder.decode(bytes.slice(0,5))!=='%PDF-'||!decoder.decode(bytes.slice(-32)).includes('%%EOF'))throw new Error('Não foi possível gerar um PDF válido.');
 return result;
}

const xml=(s:string)=>clean(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const prefix='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const enc=new TextEncoder();
function crc32(bytes:Uint8Array){let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
/** Store-only ZIP, standard OPC package. No external service or CSV parsing. */
function zip(files:Record<string,string>):ArrayBuffer{
 const chunks:Uint8Array[]=[],central:Uint8Array[]=[];let offset=0,centralSize=0;
 for(const [path,content] of Object.entries(files)){
  const name=enc.encode(path),data=enc.encode(content),crc=crc32(data);
  const local=new Uint8Array(30+name.length),l=new DataView(local.buffer);
  l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,33,true);l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,name.length,true);local.set(name,30);
  const dir=new Uint8Array(46+name.length),d=new DataView(dir.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(14,33,true);d.setUint32(16,crc,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);dir.set(name,46);
  chunks.push(local,data);central.push(dir);offset+=local.length+data.length;centralSize+=dir.length;
 }
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,central.length,true);e.setUint16(10,central.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 const bytes=new Uint8Array(offset+centralSize+22);let pos=0;for(const chunk of [...chunks,...central,end]){bytes.set(chunk,pos);pos+=chunk.length;}return bytes.buffer;
}
export function createBankStatementXlsx(data:BankStatementReport):ArrayBuffer{
 const totals=statementReportTotals(data),rows=[...data.movements].sort((a,b)=>a.movementOn.localeCompare(b.movementOn));
 const str=(ref:string,value:string,style=0)=>'<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xml(value)+'</t></is></c>';
 const num=(ref:string,value:number,style=2)=>'<c r="'+ref+'" s="'+style+'"><v>'+String(value)+'</v></c>';
 const row=(i:number,cells:string,height=21)=>'<row r="'+i+'" ht="'+height+'" customHeight="1">'+cells+'</row>';
 const sheetRows=[
 row(1,str('A1','EXTRATO BANCÁRIO | GESTÃO PESSOAL',1),28),
 row(2,str('A2',data.account+' | '+data.bank+' | '+data.company),23),
 row(3,str('A3','Período: '+data.period+' | Filtro: '+data.filter),23),
 row(4,str('A4','Saldo atual na emissão')+num('C4',data.currentBalance)),
 row(5,str('A5','Entradas selecionadas')+num('C5',totals.income,3)+str('D5','Saídas selecionadas')+num('E5',totals.expense,4)),
 row(6,str('A6','Resultado do período')+num('C6',totals.net)),
 row(8,['Data','Descrição','Tipo','Entrada (R$)','Saída (R$)'].map((v,i)=>str(String.fromCharCode(65+i)+'8',v,1)).join(''),24),
 ...rows.map((r,i)=>{const n=i+9;const serial=(Date.parse(r.movementOn.slice(0,10)+'T00:00:00Z')-Date.UTC(1899,11,30))/86400000;const desc=r.description||'Movimentação';return row(n,num('A'+n,serial,5)+str('B'+n,desc,6)+str('C'+n,r.direction==='inflow'?'Entrada':'Saída')+(r.direction==='inflow'?num('D'+n,r.amount,3):num('E'+n,r.amount,4)),Math.min(120,Math.max(22,Math.ceil(desc.length/55)*16+6)));})
 ];
 const last=8+rows.length;
 const styles=prefix+'<styleSheet xmlns="'+ns+'"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00;[Red]-&quot;R$&quot; #,##0.00"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><color rgb="FF116848"/><sz val="11"/><name val="Calibri"/></font><font><color rgb="FFAF241E"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF115B4B"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="164" fontId="3" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return zip({
 '[Content_Types].xml':prefix+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
 '_rels/.rels':prefix+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':prefix+'<workbook xmlns="'+ns+'" xmlns:r="'+rel+'"><sheets><sheet name="Extrato" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':prefix+'<Relationships xmlns="'+pkg+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>',
 'xl/styles.xml':styles,
 'xl/worksheets/sheet1.xml':prefix+'<worksheet xmlns="'+ns+'"><dimension ref="A1:E'+last+'"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="8" topLeftCell="A9" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="17" customWidth="1"/><col min="2" max="2" width="58" customWidth="1"/><col min="3" max="5" width="20" customWidth="1"/></cols><sheetData>'+sheetRows.join('')+'</sheetData><autoFilter ref="A8:E'+last+'"/><mergeCells count="6"><mergeCell ref="A1:E1"/><mergeCell ref="A2:E2"/><mergeCell ref="A3:E3"/><mergeCell ref="A4:B4"/><mergeCell ref="A5:B5"/><mergeCell ref="A6:B6"/></mergeCells><pageMargins left="0.3" right="0.3" top="0.5" bottom="0.5" header="0.2" footer="0.2"/><pageSetup orientation="landscape" paperSize="9" fitToWidth="1" fitToHeight="0"/></worksheet>'
 });
}
export function bankStatementFile(data:BankStatementReport,format:'pdf'|'xlsx'):File{
 const bytes=format==='pdf'?createBankStatementPdf(data):createBankStatementXlsx(data);
 const safe=(data.account+'-'+data.period+'-'+data.filter).replace(/[^\p{L}\p{N}-]+/gu,'-').slice(0,120);
 return new File([bytes],'extrato-'+safe+'.'+format,{type:format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
export function downloadBankStatement(file:File){
 const url=URL.createObjectURL(file),link=document.createElement('a');link.href=url;link.download=file.name;document.body.appendChild(link);link.click();link.remove();window.setTimeout(()=>URL.revokeObjectURL(url),60000);
}
