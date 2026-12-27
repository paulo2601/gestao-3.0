import { useScreenRefreshRevision } from '../../../shared/ui/screenRefresh';
import { contractBalanceStatus, compareServiceStages } from '../domain/serviceOrdering';
import './contract-balance-completed.css';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { Select } from '../../../shared/ui/Select';
import { EmptyState, LoadingState } from '../../../shared/ui/Feedback';
import { loadMeasurementParity, type MeasurementParityModel } from '../infrastructure/LegacyMeasurementParityRepository';
import { installReportShareButton } from '../../../shared/utils/reportShare';

interface Props{scope:{tenantId:string;companyId:string};contractId:string;contractNumber:string;workName:string}
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const qty=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
const esc=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));

export function EngineeringContractBalanceReport({scope,contractId,contractNumber,workName}:Props){
  const screenRevision=useScreenRefreshRevision();
 const [model,setModel]=useState<MeasurementParityModel|null>(null);const [error,setError]=useState('');const [originId,setOriginId]=useState('all');
 useEffect(()=>{let active=true;setError('');void loadMeasurementParity({tenantId:scope.tenantId,companyId:scope.companyId},contractId).then(v=>{if(active)setModel(v)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Não foi possível carregar o saldo do contrato.')});return()=>{active=false}},[scope.tenantId,scope.companyId,contractId,screenRevision]);
 const origins=useMemo(()=>(model?.origins??[]).filter(origin=>origin.services.length>0),[model]);
 const selected=originId==='all'?origins:origins.filter(o=>o.id===originId);
 const rows=useMemo(()=>selected.flatMap(origin=>origin.services.map(service=>{const lines=(model?.lines??[]).filter(l=>l.targetKind===service.targetKind&&l.targetId===service.targetId&&['draft','closed','approved'].includes(l.measurementStatus));const measured=lines.reduce((s,l)=>s+l.measuredQuantity,0);const measuredValue=lines.reduce((s,l)=>s+(l.exactGrossValue??l.measuredQuantity*(l.unitPriceSnapshot||service.unitPrice)),0);const remaining=service.balanceClosed?0:Math.max(0,service.contractedQuantity-measured);const refs=[...new Set(lines.map(l=>l.reference).filter((v):v is string=>Boolean(v)))];const configured=service.scopeUnits.length?service.scopeUnits:service.scopeFloors;const pending=configured.length?configured.filter(v=>!refs.some(r=>r.toLocaleLowerCase('pt-BR').includes(v.toLocaleLowerCase('pt-BR')))):[];const balance=service.balanceClosed?0:Math.max(0,service.contractedQuantity*service.unitPrice-measuredValue);const status=contractBalanceStatus(remaining,balance,lines.some(l=>l.measurementStatus==='draft'));return {origin,service,measured,measuredValue,remaining,balance,pending,status};}).sort((a,b)=>Number(a.status!=='pending')-Number(b.status!=='pending')||compareServiceStages(a.service,b.service))),[selected,model]);
 const totals=rows.reduce((a,r)=>({contracted:a.contracted+r.service.contractedQuantity*r.service.unitPrice,measured:a.measured+r.measuredValue,balance:a.balance+r.balance}),{contracted:0,measured:0,balance:0});
 async function print(mode:'print'|'share'='print'){
   // Isolate printing from application-wide print styles and scroll containers.
   const reportWindow=window.open('','_blank');
   if(!reportWindow){setError('O navegador bloqueou a janela do relatório. Permita pop-ups e tente novamente.');return;}
   const doc=reportWindow.document;
   doc.open();
   doc.write('<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Saldo do contrato</title></head><body id="contract-balance-print-root"></body></html>');
   doc.close();
   const root=doc.body;
   const style=doc.createElement('style');
   style.textContent=`
     *{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff;color:#111827;font:10px Arial,sans-serif}
     .page{position:relative;width:1060px;padding:8px;background:#fff;color:#111827}
     .report-head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1d4ed8;padding-bottom:4px;margin-bottom:5px}
     .report-head img{width:140px;height:34px;object-fit:contain;object-position:left center}.report-head>div{text-align:right}h1{margin:0;font-size:16px}
     h2{display:flex;justify-content:space-between;background:#eef2ff;border:1px solid #dbe3ef;padding:4px;margin:5px 0 3px;font-size:12px}
     .totals{display:grid;grid-template-columns:repeat(3,1fr);gap:5px;margin-bottom:5px}.totals div{border:1px solid #dbe3ef;padding:4px;border-radius:4px}.totals b{display:block;font-size:12px}
     table{width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:4px}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}
     th,td{border:1px solid #dbe3ef;padding:2px 3px;vertical-align:top;overflow-wrap:anywhere;white-space:normal;font-size:9px;line-height:1.15}
     th{background:#f8fafc;font-weight:bold}.num{text-align:right}.contract-balance-zero td{background:#fee2e2;color:#991b1b;border-color:#fca5a5}
     .page-footer{text-align:right;height:14px;padding-top:3px;font-size:9px;color:#475569}
     .watermark{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;opacity:.055}.watermark img{width:400px;max-width:60%;object-fit:contain}.page-content{position:relative}
     th:nth-child(1){width:6%}th:nth-child(2){width:25%}th:nth-child(3){width:5%}th:nth-child(4),th:nth-child(5),th:nth-child(6){width:8%}th:nth-child(7),th:nth-child(8){width:9%}th:nth-child(9){width:22%}
     .report-actions{padding:8px}button{cursor:pointer}
     @media print{@page{size:A4 landscape;margin:8mm}html,body{width:auto!important;height:auto!important;overflow:visible!important;margin:0!important;padding:0!important}.report-actions,.report-action{display:none!important}.page{width:100%!important;padding:8px;break-after:page;page-break-after:always;overflow:visible!important;print-color-adjust:exact;-webkit-print-color-adjust:exact}.page:last-of-type{break-after:auto;page-break-after:auto}}
   `;
   doc.head.appendChild(style);
   const logos:Record<string,string>={'1ac1cde3-30fa-4fab-9ea0-8afbb34732e5':'/company-cr.webp','68e55f19-6d77-45cf-a86b-6a661f4c285a':'/company-pr.webp'};
   const logo=new URL(logos[scope.companyId]??'/gestao-brand.svg',window.location.origin).href;
   const columnHead='<thead><tr><th>Cód.</th><th>Serviço</th><th>Un.</th><th>Qtd. contratada</th><th>Qtd. medida</th><th>Qtd. saldo</th><th>V. unit.</th><th>Saldo</th><th>Falta medir / localização</th></tr></thead>';
   const totalHtml='<div class="totals"><div>Contratado (origens exibidas)<b>'+money.format(totals.contracted)+'</b></div><div>Medido (origens exibidas)<b>'+money.format(totals.measured)+'</b></div><div>Saldo atual<b>'+money.format(totals.balance)+'</b></div></div>';
   const pages:HTMLElement[]=[];
   const makePage=()=>{
     const page=doc.createElement('section');page.className='page';
     page.innerHTML='<div class="watermark"><img src="'+logo+'" alt=""></div><div class="page-content"><div class="report-head"><img src="'+logo+'" alt="Logo da empresa"><div><h1>Saldo do contrato</h1><strong>'+esc(workName)+'</strong><div>Contrato '+esc(contractNumber)+'</div></div></div>'+(pages.length===0?totalHtml:'')+'<div class="report-groups"></div><div class="page-footer"></div></div>';
     root.appendChild(page);pages.push(page);
     return {page,groups:page.querySelector<HTMLElement>('.report-groups')!};
   };
   let current=makePage();
   const addGroup=(name:string,subtotal:number,continued:boolean)=>{
     const group=doc.createElement('section');
     group.innerHTML='<h2><span>'+esc(name)+(continued?' — continuação':'')+'</span><b>Saldo '+money.format(subtotal)+'</b></h2><table>'+columnHead+'<tbody></tbody></table>';
     current.groups.appendChild(group);
     return {group,body:group.querySelector('tbody')!};
   };
   // A4 landscape: 194 mm of printable height. Leave room for browser rounding.
   const maxPageHeight=710;
   for(const origin of selected){
     const rs=rows.filter(r=>r.origin.id===origin.id);
     if(!rs.length)continue;
     const subtotal=rs.reduce((sum,r)=>sum+r.balance,0);
     let section=addGroup(origin.name,subtotal,false);
     for(const [index,r] of rs.entries()){
       const tr=doc.createElement('tr');if(r.status!=='pending')tr.className='contract-balance-zero';
       const cells=[r.service.code||'—',r.service.description,r.service.unit,qty.format(r.service.contractedQuantity),qty.format(r.measured),qty.format(r.remaining),money.format(r.service.unitPrice),money.format(r.balance),r.service.balanceClosed?'Saldo encerrado por ajuste':r.status==='completed'?'Concluído':r.status==='projected'?'Sem saldo · projetado':r.pending.length?r.pending.join(', '):'Saldo pendente sem unidade individual cadastrada'];
       cells.forEach((value,cellIndex)=>{const td=doc.createElement('td');td.textContent=value;if(cellIndex>=3&&cellIndex<=7)td.className='num';tr.appendChild(td);});
       section.body.appendChild(tr);
       if(current.page.scrollHeight>maxPageHeight&&(section.body.rows.length>1||current.groups.children.length>1)){
         tr.remove();if(section.body.rows.length===0)section.group.remove();
         current=makePage();section=addGroup(origin.name,subtotal,index>0);section.body.appendChild(tr);
       }
     }
   }
   if(rows.length===0)current.groups.textContent='Nenhum serviço nesta seleção.';
   pages.forEach((page,index)=>{const footer=page.querySelector('.page-footer');if(footer)footer.textContent='Página '+(index+1)+' de '+pages.length;});
   try{
     await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode().catch(()=>undefined)));
     if(mode==='share'){installReportShareButton(reportWindow,'Saldo contrato '+contractNumber,'landscape');}
     else{
       const bar=doc.createElement('div');bar.className='report-actions';
       const button=doc.createElement('button');button.type='button';button.textContent='Imprimir / Salvar PDF';button.onclick=()=>reportWindow.print();bar.appendChild(button);root.prepend(bar);
       reportWindow.focus();reportWindow.print();
     }
   }catch(e){reportWindow.alert(e instanceof Error?e.message:'Não foi possível gerar o PDF.');}

 }

 if(error)return <EmptyState title="Saldo indisponível" message={error}/>;
 if(!model)return <LoadingState label="Carregando saldo detalhado do contrato…"/>;
 return <div className="engineering-contract-balance-report"><div className="engineering-sheet__toolbar engineering-contract-balance-report__toolbar"><div className="engineering-contract-balance-report__filter"><Select label="Imprimir" value={originId} onChange={e=>setOriginId(e.target.value)} options={[{value:'all',label:'Contrato completo'},...origins.map(o=>({value:o.id,label:o.name}))]}/></div><Button className="engineering-contract-balance-report__print" onClick={()=>{void print('print');}}>⎙ Imprimir saldo do contrato</Button><Button variant="secondary" onClick={()=>{void print('share');}}>↗ Compartilhar PDF</Button></div><div className="engineering-sheet__stats"><div><span>Origens</span><strong>{selected.length}</strong></div><div><span>Contratado (origens exibidas)</span><strong>{money.format(totals.contracted)}</strong></div><div><span>Medido (origens exibidas)</span><strong>{money.format(totals.measured)}</strong></div><div><span>Saldo</span><strong>{money.format(totals.balance)}</strong></div></div><div className="engineering-sheet__table-wrap"><table className="engineering-sheet__table"><thead><tr><th>Origem</th><th>Código</th><th>Serviço</th><th>Qtd.</th><th>Medido</th><th>Saldo qtd.</th><th>Saldo R$</th><th>Falta medir</th></tr></thead><tbody>{rows.map(r=><tr className={r.status==='pending'?undefined:'contract-balance-zero'} key={`${r.origin.id}-${r.service.targetKind}-${r.service.targetId}`}><td><strong>{r.origin.name}</strong></td><td>{r.service.code||'—'}</td><td>{r.service.description}</td><td>{qty.format(r.service.contractedQuantity)}</td><td>{qty.format(r.measured)}</td><td><strong>{qty.format(r.remaining)}</strong></td><td><strong>{money.format(r.balance)}</strong></td><td>{r.service.balanceClosed?'Saldo encerrado por ajuste':r.status==='completed'?'Concluído':r.status==='projected'?'Sem saldo · projetado':r.pending.length?r.pending.join(', '):'Pendente'}</td></tr>)}</tbody></table>{rows.length===0&&<EmptyState title="Sem serviços" message="Não há serviços nesta origem."/ >}</div></div>;
}
