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
 const title=input.companyReport?'Relatório de despesas por empresa':'Movimentações do cartão';
 const purchases=rows.filter(r=>r.activityType==='purchase').reduce((n,r)=>n+r.amount,0);
 const payments=rows.filter(r=>r.activityType==='payment').reduce((n,r)=>n+r.amount,0);
 let y=0;
 function header(){
  doc.setTextColor(17,52,104);doc.setFont('helvetica','bold');doc.setFontSize(15);doc.text(title,12,17);
  doc.setFont('helvetica','normal');doc.setFontSize(9);doc.setTextColor(50,60,75);
  const subtitle=doc.splitTextToSize('Cartão: '+input.cardName+' | Fatura: '+month+' | Empresa: '+input.filterLabel,186) as string[];
  doc.text(subtitle,12,24);y=27+subtitle.length*4;
  doc.text('Compras selecionadas: '+money(purchases)+' | Registros: '+rows.length,12,y);y+=5;
  if(!input.companyReport){doc.text('Pagamentos selecionados: '+money(payments)+' (não são despesas adicionais)',12,y);y+=5;}
  doc.setFillColor(17,52,104);doc.rect(12,y,186,8,'F');doc.setTextColor(255,255,255);doc.setFont('helvetica','bold');doc.text('Data',14,y+5.3);doc.text('Descrição / parcela',38,y+5.3);doc.text('Empresa',124,y+5.3);doc.text('Valor',196,y+5.3,{align:'right'});y+=12;
  doc.setTextColor(30,41,59);doc.setFont('helvetica','normal');doc.setFontSize(9);
 }
 header();
 for(const row of rows){
  const installment=row.activityType==='purchase'&&(row.installmentCount??0)>1?' | '+(row.installmentNumber??1)+'/'+row.installmentCount:'';
  const description=doc.splitTextToSize((row.activityType==='payment'?'Pagamento da fatura':row.description)+installment,82) as string[];
  const company=doc.splitTextToSize(row.activityType==='payment'?'Pagamento':input.companyName(row.expenseCompanyId),39) as string[];
  const count=Math.max(description.length,company.length,1);
  for(let start=0;start<count;){
   if(y>265) {doc.addPage();header();}
   const take=Math.min(count-start,Math.max(1,Math.floor((269-y)/4.2)));
   if(start===0){doc.text(date(row.activityDate),14,y);doc.text((row.activityType==='payment'?'+ ':'')+money(row.amount),196,y,{align:'right'});}
   const d=description.slice(start,start+take),c=company.slice(start,start+take);
   if(d.length)doc.text(d,38,y);if(c.length)doc.text(c,124,y);
   y+=take*4.2+3;start+=take;
   doc.setDrawColor(220,228,240);doc.line(12,y-1.5,198,y-1.5);
  }
 }
 if(!rows.length){doc.text('Nenhum lançamento neste filtro.',12,y);y+=6;}
 if(y>263){doc.addPage();header();}
 doc.setFont('helvetica','bold');doc.text('Total de compras selecionadas: '+money(purchases),196,y+5,{align:'right'});
 const pageCount=doc.getNumberOfPages();
 for(let page=1;page<=pageCount;page++){doc.setPage(page);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(90,100,115);doc.text('Gestão 3.0 | Valores das parcelas no período selecionado',12,286);doc.text(page+' / '+pageCount,198,286,{align:'right'});}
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
