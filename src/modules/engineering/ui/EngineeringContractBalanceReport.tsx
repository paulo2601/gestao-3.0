import { contractBalanceStatus } from '../domain/serviceOrdering';
import './contract-balance-completed.css';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { Select } from '../../../shared/ui/Select';
import { EmptyState, LoadingState } from '../../../shared/ui/Feedback';
import { loadMeasurementParity, type MeasurementParityModel } from '../infrastructure/LegacyMeasurementParityRepository';
import { sharePrintableElement } from '../../../shared/utils/reportShare';

interface Props{scope:{tenantId:string;companyId:string};contractId:string;contractNumber:string;workName:string}
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const qty=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
const esc=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]??c));

export function EngineeringContractBalanceReport({scope,contractId,contractNumber,workName}:Props){
 const [model,setModel]=useState<MeasurementParityModel|null>(null);const [error,setError]=useState('');const [originId,setOriginId]=useState('all');
 useEffect(()=>{let active=true;setError('');void loadMeasurementParity({tenantId:scope.tenantId,companyId:scope.companyId},contractId).then(v=>{if(active)setModel(v)}).catch(e=>{if(active)setError(e instanceof Error?e.message:'Não foi possível carregar o saldo do contrato.')});return()=>{active=false}},[scope.tenantId,scope.companyId,contractId]);
 const origins=useMemo(()=>(model?.origins??[]).map(origin=>({...origin,services:origin.services.filter(service=>origin.type==='tower'||!service.balanceClosed)})).filter(origin=>origin.services.length>0),[model]);
 const selected=originId==='all'?origins:origins.filter(o=>o.id===originId);
 const rows=useMemo(()=>selected.flatMap(origin=>origin.services.map(service=>{const lines=(model?.lines??[]).filter(l=>l.targetKind===service.targetKind&&l.targetId===service.targetId&&['draft','closed','approved'].includes(l.measurementStatus));const measured=lines.reduce((s,l)=>s+l.measuredQuantity,0);const measuredValue=lines.reduce((s,l)=>s+(l.exactGrossValue??l.measuredQuantity*(l.unitPriceSnapshot||service.unitPrice)),0);const remaining=Math.max(0,service.contractedQuantity-measured);const refs=[...new Set(lines.map(l=>l.reference).filter((v):v is string=>Boolean(v)))];const configured=service.scopeUnits.length?service.scopeUnits:service.scopeFloors;const pending=configured.length?configured.filter(v=>!refs.some(r=>r.toLocaleLowerCase('pt-BR').includes(v.toLocaleLowerCase('pt-BR')))):[];const balance=Math.max(0,service.contractedQuantity*service.unitPrice-measuredValue);const status=contractBalanceStatus(remaining,balance,lines.some(l=>l.measurementStatus==='draft'));return {origin,service,measured,measuredValue,remaining,balance,pending,status};})),[selected,model]);
 const totals=rows.reduce((a,r)=>({contracted:a.contracted+r.service.contractedQuantity*r.service.unitPrice,measured:a.measured+r.measuredValue,balance:a.balance+r.balance}),{contracted:0,measured:0,balance:0});
 async function print(mode:'print'|'share'='print'){
   document.getElementById('measurement-goal-root')?.remove();
   document.getElementById('measurement-goal-style')?.remove();
   document.getElementById('contract-balance-print-root')?.remove();
   document.getElementById('contract-balance-print-style')?.remove();
   const root=document.createElement('div');root.id='contract-balance-print-root';
   const style=document.createElement('style');style.id='contract-balance-print-style';
   style.textContent='#contract-balance-print-root{position:absolute;left:-100000px;top:0;width:1060px;color:#111827;background:white;font:11px Arial,sans-serif}#contract-balance-print-root *{box-sizing:border-box}#contract-balance-print-root .page{position:relative;width:1060px;padding:12px;background:#fff;color:#111827}#contract-balance-print-root .report-head{display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #1d4ed8;padding-bottom:6px;margin-bottom:8px}#contract-balance-print-root .report-head img{width:150px;max-height:42px;object-fit:contain;object-position:left center}#contract-balance-print-root .report-head>div{text-align:right}#contract-balance-print-root h1{margin:0;font-size:17px}#contract-balance-print-root h2{display:flex;justify-content:space-between;background:#eef2ff;border:1px solid #dbe3ef;padding:6px;margin:8px 0;font-size:13px}#contract-balance-print-root .totals{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}#contract-balance-print-root .totals div{border:1px solid #dbe3ef;padding:6px;border-radius:5px}#contract-balance-print-root .totals b{display:block;font-size:13px}#contract-balance-print-root table{width:100%;border-collapse:collapse;table-layout:fixed}#contract-balance-print-root thead{display:table-header-group}#contract-balance-print-root tr{break-inside:avoid;page-break-inside:avoid}#contract-balance-print-root th,#contract-balance-print-root td{border:1px solid #e5e7eb;padding:4px;vertical-align:top;overflow-wrap:anywhere;white-space:normal;font-size:10px;line-height:1.25}#contract-balance-print-root th{background:#f8fafc;font-weight:bold}#contract-balance-print-root .num{text-align:right}#contract-balance-print-root .contract-balance-zero td{background:#fee2e2;color:#991b1b;border-color:#fca5a5}#contract-balance-print-root .contract-balance-zero td *{color:#991b1b}#contract-balance-print-root .page-footer{text-align:right;padding-top:6px;font-size:10px;color:#475569}#contract-balance-print-root .watermark{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;opacity:.055}#contract-balance-print-root .watermark img{width:400px;max-width:60%;object-fit:contain}#contract-balance-print-root .page-content{position:relative}#contract-balance-print-root th:nth-child(1){width:6%}#contract-balance-print-root th:nth-child(2){width:25%}#contract-balance-print-root th:nth-child(3){width:5%}#contract-balance-print-root th:nth-child(4),#contract-balance-print-root th:nth-child(5),#contract-balance-print-root th:nth-child(6){width:8%}#contract-balance-print-root th:nth-child(7),#contract-balance-print-root th:nth-child(8){width:9%}#contract-balance-print-root th:nth-child(9){width:22%}@media print{@page{size:A4 landscape;margin:8mm}body>*{display:none!important}#contract-balance-print-root{display:block!important;position:static!important;width:100%!important;left:auto!important;top:auto!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}#contract-balance-print-root .page{width:100%!important;padding:8px;break-after:page;page-break-after:always;overflow:visible}#contract-balance-print-root .page:last-child{break-after:auto;page-break-after:auto}#contract-balance-print-root .page-content{overflow:visible}}';
   document.head.appendChild(style);document.body.appendChild(root);
   const logos:Record<string,string>={'1ac1cde3-30fa-4fab-9ea0-8afbb34732e5':'/company-cr.webp','68e55f19-6d77-45cf-a86b-6a661f4c285a':'/company-pr.webp'};
   const logo=logos[scope.companyId]??'/gestao-brand.svg';
   const columnHead='<thead><tr><th>Cód.</th><th>Serviço</th><th>Un.</th><th>Qtd. contratada</th><th>Qtd. medida</th><th>Qtd. saldo</th><th>V. unit.</th><th>Saldo</th><th>Falta medir / localização</th></tr></thead>';
   const totalHtml='<div class="totals"><div>Contratado (origens exibidas)<b>'+money.format(totals.contracted)+'</b></div><div>Medido (origens exibidas)<b>'+money.format(totals.measured)+'</b></div><div>Saldo atual<b>'+money.format(totals.balance)+'</b></div></div>';
   const pages:HTMLElement[]=[];
   const makePage=(name:string,subtotal:number,continued:boolean)=>{
     const page=document.createElement('section');page.className='page';
     page.innerHTML='<div class="watermark"><img src="'+logo+'" alt=""></div><div class="page-content"><div class="report-head"><img src="'+logo+'" alt="Logo da empresa"><div><h1>Saldo do contrato</h1><strong>'+esc(workName)+'</strong><div>Contrato '+esc(contractNumber)+'</div></div></div>'+(pages.length===0?totalHtml:'')+'<h2><span>'+esc(name)+(continued?' — continuação':'')+'</span><b>Saldo '+money.format(subtotal)+'</b></h2><table>'+columnHead+'<tbody></tbody></table><div class="page-footer"></div></div>';
     root.appendChild(page);pages.push(page);
     return {page,body:page.querySelector('tbody')!};
   };
   for(const origin of selected){
     const rs=rows.filter(r=>r.origin.id===origin.id);
     if(!rs.length)continue;
     const subtotal=rs.reduce((sum,r)=>sum+r.balance,0);
     let current=makePage(origin.name,subtotal,false);
     for(const r of rs){
       const tr=document.createElement('tr');if(r.status!=='pending')tr.className='contract-balance-zero';
       const cells=[r.service.code||'—',r.service.description,r.service.unit,qty.format(r.service.contractedQuantity),qty.format(r.measured),qty.format(r.remaining),money.format(r.service.unitPrice),money.format(r.balance),r.status==='completed'?'Concluído':r.status==='projected'?'Sem saldo · projetado':r.pending.length?r.pending.join(', '):'Saldo pendente sem unidade individual cadastrada'];
       cells.forEach((value,index)=>{const td=document.createElement('td');td.textContent=value;if(index>=3&&index<=7)td.className='num';tr.appendChild(td);});
       current.body.appendChild(tr);
       // Measure complete rendered rows; never slice a long bitmap at arbitrary y offsets.
       if(current.page.scrollHeight>700&&current.body.rows.length>1){tr.remove();current=makePage(origin.name,subtotal,true);current.body.appendChild(tr);}
     }
   }
   pages.forEach((page,index)=>{const footer=page.querySelector('.page-footer');if(footer)footer.textContent='Página '+(index+1)+' de '+pages.length;});
   try{
     await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode().catch(()=>undefined)));
     if(mode==='share')await sharePrintableElement(root,'Saldo contrato '+contractNumber,'landscape');
     else window.print();
   }catch(e){setError(e instanceof Error?e.message:'Não foi possível gerar o PDF.');}
 }

 if(error)return <EmptyState title="Saldo indisponível" message={error}/>;
 if(!model)return <LoadingState label="Carregando saldo detalhado do contrato…"/>;
 return <div className="engineering-contract-balance-report"><div className="engineering-sheet__toolbar engineering-contract-balance-report__toolbar"><div className="engineering-contract-balance-report__filter"><Select label="Imprimir" value={originId} onChange={e=>setOriginId(e.target.value)} options={[{value:'all',label:'Contrato completo'},...origins.map(o=>({value:o.id,label:o.name}))]}/></div><Button className="engineering-contract-balance-report__print" onClick={()=>{void print('print');}}>⎙ Imprimir saldo do contrato</Button><Button variant="secondary" onClick={()=>{void print('share');}}>↗ Compartilhar PDF</Button></div><div className="engineering-sheet__stats"><div><span>Origens</span><strong>{selected.length}</strong></div><div><span>Contratado (origens exibidas)</span><strong>{money.format(totals.contracted)}</strong></div><div><span>Medido (origens exibidas)</span><strong>{money.format(totals.measured)}</strong></div><div><span>Saldo</span><strong>{money.format(totals.balance)}</strong></div></div><div className="engineering-sheet__table-wrap"><table className="engineering-sheet__table"><thead><tr><th>Origem</th><th>Código</th><th>Serviço</th><th>Qtd.</th><th>Medido</th><th>Saldo qtd.</th><th>Saldo R$</th><th>Falta medir</th></tr></thead><tbody>{rows.map(r=><tr className={r.status==='pending'?undefined:'contract-balance-zero'} key={`${r.origin.id}-${r.service.targetKind}-${r.service.targetId}`}><td><strong>{r.origin.name}</strong></td><td>{r.service.code||'—'}</td><td>{r.service.description}</td><td>{qty.format(r.service.contractedQuantity)}</td><td>{qty.format(r.measured)}</td><td><strong>{qty.format(r.remaining)}</strong></td><td><strong>{money.format(r.balance)}</strong></td><td>{r.status==='completed'?'Concluído':r.status==='projected'?'Sem saldo · projetado':r.pending.length?r.pending.join(', '):'Pendente'}</td></tr>)}</tbody></table>{rows.length===0&&<EmptyState title="Sem serviços" message="Não há serviços nesta origem."/ >}</div></div>;
}
