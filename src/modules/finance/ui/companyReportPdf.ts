import { jsPDF } from 'jspdf';

export function statementDueLabel(month:string,day:number,savedDate?:string|null):string {
 const date = savedDate?.slice(0,10);
 if(date&&/^\d{4}-\d{2}-\d{2}$/.test(date)) return date.split('-').reverse().join('/');
 if(!/^\d{4}-\d{2}(?:-01)?$/.test(month)||!Number.isInteger(day)||day<1||day>31)return '—';
 const year=Number(month.slice(0,4)),m=Number(month.slice(5,7));
 if(m<1||m>12)return '—';
 const last=new Date(Date.UTC(year,m,0)).getUTCDate();
 return `${String(Math.min(day,last)).padStart(2,'0')}/${String(m).padStart(2,'0')}/${year}`;
}
export interface CompanyReportData {
 card:string;period:string;dueDate:string;filter:string;
 groups:readonly {name:string;total:number}[];
 rows:readonly {date:string;description:string;company:string;amount:number}[];
}
const money=(amount:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(amount).replace(/\u00a0/g,' ');
const printable=(value:string)=>value.replace(/[\u0000-\u001f\u007f]/g,' ').replace(/[\u2013\u2014]/g,'-');
export function createCompanyReportPdf(data:CompanyReportData):ArrayBuffer {
 const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 const total=data.rows.reduce((sum,row)=>sum+Math.round(row.amount*100),0)/100;
 const left=10,right=200,limit=278;
 let y=0;
 function text(value:string,x:number,yy:number,size=9,bold=false){
  pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(24,35,58);pdf.text(printable(value),x,yy);
 }
 function wrap(value:string,width:number,size=9):string[]{
  pdf.setFont('helvetica','normal');pdf.setFontSize(size);
  return pdf.splitTextToSize(printable(value),width) as string[];
 }
 function header(){
  pdf.setFillColor(239,245,255);pdf.roundedRect(left,10,190,17,2,2,'F');
  text('Relatório de despesas por empresa',14,17,14,true);
  text(`Fatura: ${data.period} | Vencimento: ${data.dueDate}`,14,23,9);
  y=32;
  for(const line of wrap('Cartão: '+data.card+' | Filtro: '+data.filter,190)){text(line,left,y);y+=4;}
  text(`Compras: ${data.rows.length} | Total selecionado: ${money(total)}`,left,y+2,10,true);y+=9;
 }
 function tableHead(){
  pdf.setFillColor(11,52,125);pdf.rect(left,y,190,7,'F');
  pdf.setFont('helvetica','bold');pdf.setFontSize(9);pdf.setTextColor(255,255,255);
  pdf.text('Data',12,y+4.8);pdf.text('Descrição / parcela',36,y+4.8);pdf.text('Empresa',126,y+4.8);pdf.text('Valor',198,y+4.8,{align:'right'});y+=7;
 }
 function nextPage(table=false){pdf.addPage();header();if(table)tableHead();}
 header();
 for(const group of data.groups){
  const lines=wrap(group.name+': '+money(group.total),185);
  for(const line of lines){if(y+5>limit)nextPage();text(line,left+2,y);y+=5;}
 }
 if(y+12>limit)nextPage();tableHead();
 for(const [index,row] of data.rows.entries()){
  const desc=wrap(row.description,86),company=wrap(row.company,42);
  const lineCount=Math.max(desc.length,company.length,1);
  let offset=0;
  while(offset<lineCount){
   if(y+9>limit)nextPage(true);
   const count=Math.min(lineCount-offset,Math.max(1,Math.floor((limit-y-4)/4)));
   const height=count*4+4;
   if(index%2===1){pdf.setFillColor(245,248,253);pdf.rect(left,y,190,height,'F');}
   if(offset===0){text(row.date,12,y+4.5,8);pdf.setFont('helvetica','normal');pdf.setFontSize(9);pdf.text(money(row.amount),198,y+4.5,{align:'right'});}
   desc.slice(offset,offset+count).forEach((line,i)=>text(line,36,y+4.5+i*4));
   company.slice(offset,offset+count).forEach((line,i)=>text(line,126,y+4.5+i*4,8));
   y+=height;offset+=count;
   pdf.setDrawColor(220,229,242);pdf.line(left,y,right,y);
  }
 }
 if(!data.rows.length){text('Nenhuma compra encontrada neste filtro.',left,y+6);y+=10;}
 if(y+22>limit)nextPage();
 text('Total selecionado: '+money(total),left,y+7,11,true);y+=13;
 for(const line of wrap('Valores das parcelas desta fatura. Pagamentos não são contabilizados como compras. Lançamentos sem empresa identificada aparecem como Não classificado.',190,8)){
  if(y+5>limit)nextPage();text(line,left,y,8);y+=4;
 }
 const pages=pdf.getNumberOfPages();
 for(let i=1;i<=pages;i++){pdf.setPage(i);pdf.setFontSize(8);pdf.setTextColor(100,116,139);pdf.text(`Página ${i} de ${pages}`,200,288,{align:'right'});}
 const bytes=pdf.output('arraybuffer');
 const u=new Uint8Array(bytes);const decoder=new TextDecoder();
 if(u.byteLength<100||!decoder.decode(u.subarray(0,5)).startsWith('%PDF-')||!decoder.decode(u.subarray(Math.max(0,u.length-32))).includes('%%EOF'))throw new Error('PDF inválido ou vazio. Não foi enviado ao aplicativo.');
 return bytes;
}
