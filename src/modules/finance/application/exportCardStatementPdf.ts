import type { CardStatementActivity } from '../domain/cards';
import { safeReportFileName } from '../../../shared/utils/reportShare';
type ReportInput={cardName:string;month:string;filterLabel:string;companyReport:boolean;rows:readonly CardStatementActivity[];companyName:(id:string|null)=>string};
const money=(amount:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(amount).replace(/\s+/g,' ');
const date=(value:string)=>value.slice(0,10).split('-').reverse().join('/');
export async function buildCardStatementPdf(input:ReportInput){
 const {jsPDF}=await import('jspdf');
 const doc=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 const rows=input.companyReport?input.rows.filter(r=>r.activityType==='purchase'):input.rows;
 const month=input.month.slice(0,7).split('-').reverse().join('/');
 const title=input.companyReport||input.filterLabel!=='Todas as empresas'?'Relatório de despesas por empresa':'Relatório de movimentações do cartão';
 const purchases=rows.filter(r=>r.activityType==='purchase').reduce((n,r)=>n+Math.round(r.amount*100),0)/100;
 const payments=rows.filter(r=>r.activityType==='payment').reduce((n,r)=>n+Math.round(r.amount*100),0)/100;
 const showPayments=rows.some(r=>r.activityType==='payment');
 const left=12,right=198,bodyBottom=267,lineHeight=4.4;
 let y=0;
 const ink=()=>doc.setTextColor(30,41,59);
 const muted=()=>doc.setTextColor(80,96,117);
 const font=(size:number,bold=false)=>{doc.setFont('helvetica',bold?'bold':'normal');doc.setFontSize(size);};
 const lines=(value:string,width:number)=>doc.splitTextToSize(value,width) as string[];
 const textLines=(values:string[],x:number,baseline:number)=>{values.forEach((value,index)=>doc.text(value,x,baseline+index*lineHeight));};
 function summaryCard(x:number,width:number,label:string,value:string){
  doc.setFillColor(241,246,253);doc.setDrawColor(212,225,242);doc.roundedRect(x,y,width,19,2,2,'FD');
  font(8);muted();doc.text(label,x+4,y+6);
  font(13,true);doc.setTextColor(20,61,122);doc.text(value,x+4,y+13.5);
 }
 function header(first:boolean){
  doc.setFillColor(17,52,104);doc.rect(left,12,right-left,10,'F');
  font(11,true);doc.setTextColor(255,255,255);doc.text('GESTÃO 3.0',16,18.5);
  font(9);doc.text('FINANCEIRO | CARTÕES',194,18.5,{align:'right'});
  font(15,true);doc.setTextColor(17,52,104);const titleLines=lines(title,186);textLines(titleLines,left,30);
  y=30+(titleLines.length-1)*lineHeight+6;
  font(10,true);ink();const cardLines=lines(input.cardName+'  |  Fatura '+month,186);textLines(cardLines,left,y);y+=cardLines.length*lineHeight+1;
  font(10);muted();const companyLines=lines('Empresa: '+input.filterLabel,186);textLines(companyLines,left,y);y+=companyLines.length*lineHeight+3;
  if(first){
   if(showPayments){summaryCard(left,64,'Total de compras',money(purchases));summaryCard(80,64,'Pagamentos da fatura',money(payments));summaryCard(148,50,'Lançamentos',String(rows.length));}
   else{summaryCard(left,112,'Total de despesas selecionadas',money(purchases));summaryCard(128,70,'Lançamentos',String(rows.length));}
   y+=25;
  }
  doc.setFillColor(17,52,104);doc.rect(left,y,186,9,'F');
  font(9,true);doc.setTextColor(255,255,255);
  doc.text('Data',14,y+6);doc.text('Descrição',38,y+6);doc.text('Parcela',119,y+6,{align:'center'});doc.text('Empresa',132,y+6);doc.text('Valor (R$)',195,y+6,{align:'right'});
  y+=9;ink();font(9);
 }
 header(true);
 for(const [index,row] of rows.entries()){
  const isPayment=row.activityType==='payment';
  const installment=!isPayment&&(row.installmentCount??0)>1?(row.installmentNumber??1)+'/'+row.installmentCount:'-';
  font(9);
  const description=lines(isPayment?'Pagamento da fatura':row.description,69);
  const company=lines(isPayment?'Pagamento':input.companyName(row.expenseCompanyId),33);
  const count=Math.max(description.length,company.length,1);
  for(let start=0;start<count;){
   const fullHeight=count*lineHeight+5;
   if(y+Math.min(fullHeight,11)>bodyBottom||(start===0&&fullHeight<=170&&y+fullHeight>bodyBottom)){doc.addPage();header(false);}
   const take=Math.min(count-start,Math.max(1,Math.floor((bodyBottom-y-5)/lineHeight)));
   const height=take*lineHeight+5,baseline=y+5;
   if(index%2===0){doc.setFillColor(245,248,253);doc.rect(left,y,186,height,'F');}
   font(9);ink();
   if(start===0){
    doc.text(date(row.activityDate),14,baseline);
    doc.text(installment,119,baseline,{align:'center'});
    font(9,true);if(isPayment)doc.setTextColor(16,112,73);doc.text((isPayment?'+ ':'')+money(row.amount),195,baseline,{align:'right'});font(9);ink();
   }
   textLines(description.slice(start,start+take),38,baseline);
   textLines(company.slice(start,start+take),132,baseline);
   y+=height;start+=take;doc.setDrawColor(219,228,240);doc.line(left,y,right,y);
  }
 }
 if(!rows.length){font(10);muted();doc.text('Nenhum lançamento no filtro selecionado.',left+2,y+7);y+=12;}
 const totalHeight=showPayments?25:19;
 if(y+totalHeight+5>bodyBottom){doc.addPage();header(false);}
 y+=5;
 doc.setFillColor(231,240,252);doc.roundedRect(left,y,186,totalHeight,2,2,'F');
 font(10,true);doc.setTextColor(17,52,104);doc.text('TOTAL DE DESPESAS',16,y+8);font(14,true);doc.text(money(purchases),194,y+8,{align:'right'});
 font(8);muted();doc.text(rows.length+' lançamento(s) | Valores das parcelas desta fatura',16,y+14);
 if(showPayments){doc.text('Pagamentos da fatura (não somados às despesas): '+money(payments),16,y+20);}
 const pageCount=doc.getNumberOfPages();
 for(let page=1;page<=pageCount;page++){
  doc.setPage(page);doc.setDrawColor(208,220,237);doc.line(left,278,right,278);font(8);muted();doc.text('Gestão 3.0 | Relatório financeiro',left,284);doc.text('Página '+page+' de '+pageCount,right,284,{align:'right'});
 }
 return doc;
}
export async function exportCardStatementPdf(input:ReportInput,mode:'download'|'share'){
 const doc=await buildCardStatementPdf(input);
 const filename=safeReportFileName((input.companyReport?'Despesas por empresa':'Fatura')+' - '+input.cardName+' - '+input.month.slice(0,7)+' - '+input.filterLabel)+'.pdf';
 if(mode==='share'&&typeof navigator.share==='function'&&typeof File!=='undefined'){
  const file=new File([doc.output('blob')],filename,{type:'application/pdf'});const data={files:[file],title:filename};
  try{if(navigator.canShare?.(data)){await navigator.share(data);return;}}catch(error){if(error instanceof Error&&error.name==='AbortError')return;}
 }
 // Desktop browsers and mobile browsers without file sharing always have a download path.
 doc.save(filename);
}
