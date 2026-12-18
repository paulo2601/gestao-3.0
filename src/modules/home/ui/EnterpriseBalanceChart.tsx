import {useEffect,useRef,useState,type PointerEvent,type KeyboardEvent} from 'react';
import {nearestChartDay,chartDayTicks,separateChartLabels} from './balanceChartInteraction';
import './enterprise-balance-interaction.css';

type SeriesKey='income'|'expense'|'balance';
type Props={dates:readonly string[];income:readonly number[];expense:readonly number[];balance:readonly number[];focus:SeriesKey|null;hidden:boolean};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const axisNumber=new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1});
const shortDate=(date:string)=>date.slice(8,10)+'/'+date.slice(5,7);
const fullDate=(date:string)=>date.split('-').reverse().join('/');
export function EnterpriseBalanceChart({dates,income,expense,balance,focus,hidden}:Props){
 const host=useRef<HTMLDivElement>(null);
 const [measuredWidth,setMeasuredWidth]=useState(620);
 const [chosen,setChosen]=useState<string|null>(null);
 useEffect(()=>{
  const node=host.current;if(!node)return;
  const measure=()=>{const w=Math.floor(node.getBoundingClientRect().width);if(w>0)setMeasuredWidth(w);};
  measure();if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);}
  const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
 },[]);
 const left=46,top=16;
 const width=Math.max(240,measuredWidth);
 const wide=width>=620;
 const height=Math.max(205,Math.min(320,Math.round(width*.37)));
 const bottom=height-32,plotHeight=bottom-top;
 if(!dates.length)return null;
 const last=dates.length-1,chosenIndex=chosen?dates.indexOf(chosen):-1,index=chosenIndex<0?last:chosenIndex;
 const series=[{key:'income' as const,label:'Entradas',values:income},{key:'expense' as const,label:'Saídas',values:expense},{key:'balance' as const,label:'Saldo',values:balance}];
 const visible=series.filter(s=>!focus||s.key===focus);
 const display=(value:number)=>hidden?'••••':money.format(value);
 const maxLabelLength=Math.max(10,...visible.flatMap(s=>s.values.map(v=>display(v).length)));
 const labelWidth=Math.min(132,Math.max(94,maxLabelLength*6.6+14)),labelHeight=22,right=wide?labelWidth+15:16;
 const plotWidth=Math.max(1,width-left-right),endX=left+plotWidth;
 const vals=[...income,...expense,...balance,0],min=Math.min(...vals),max=Math.max(...vals);
 const rough=Math.max(1,max-min)/5,magnitude=10**Math.floor(Math.log10(rough)),normalized=rough/magnitude;
 const step=(normalized<=1?1:normalized<=2?2:normalized<=2.5?2.5:normalized<=5?5:10)*magnitude;
 const lower=Math.floor(min/step)*step,upper=Math.max(lower+step,Math.ceil(max/step)*step);
 const y=(v:number)=>top+plotHeight-(v-lower)/(upper-lower)*plotHeight;
 const x=(i:number)=>left+(last?i/last:0)*plotWidth;
 const points=(values:readonly number[])=>values.map((v,i)=>x(i)+','+y(v)).join(' ');
 const ticks=Array.from({length:Math.min(12,Math.round((upper-lower)/step)+1)},(_,i)=>lower+i*step);
 const dateTicks=chartDayTicks(dates.length,plotWidth,46);
 const gridTicks=chartDayTicks(dates.length,plotWidth,18);
 const selectedX=x(index);
 const endLabels=separateChartLabels(visible.map(s=>({...s,y:y(s.values[last]!)})),top+labelHeight/2,bottom-labelHeight/2,labelHeight+3);
 const selectedLabels=separateChartLabels(visible.map(s=>({...s,y:y(s.values[index]!)})),top+labelHeight/2,bottom-labelHeight/2,labelHeight+3);
 const labelX=Math.max(left,Math.min(endX-labelWidth,selectedX-left>=labelWidth+9?selectedX-labelWidth-7:selectedX+7));
 function selectPointer(event:PointerEvent<SVGSVGElement>){
  const rect=event.currentTarget.getBoundingClientRect();if(!rect.width)return;
  const svgX=(event.clientX-rect.left)*width/rect.width;
  setChosen(dates[nearestChartDay(svgX-left,plotWidth,dates.length)]!);
 }
 function selectKey(event:KeyboardEvent<SVGSVGElement>){
  let next=index;
  if(event.key==='ArrowLeft'||event.key==='ArrowDown')next=index-1;
  else if(event.key==='ArrowRight'||event.key==='ArrowUp')next=index+1;
  else if(event.key==='Home')next=0;
  else if(event.key==='End')next=last;
  else return;
  event.preventDefault();setChosen(dates[Math.max(0,Math.min(last,next))]!);
 }
 const selectedDate=dates[index]!;
 const ariaValues=visible.map(s=>s.label+': '+display(s.values[index]!)).join(', ');
 return <div ref={host} className="enterprise-balance-interactive">
  <div className="enterprise-balance-interactive__scroll">
  <svg className="enterprise-balance-interactive__svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="slider" tabIndex={0}
   aria-label="Data da evolução do saldo" aria-valuemin={1} aria-valuemax={dates.length} aria-valuenow={index+1} aria-valuetext={fullDate(selectedDate)+', '+ariaValues}
   onKeyDown={selectKey} onPointerDown={e=>{selectPointer(e);if(e.pointerType!=='mouse')e.currentTarget.setPointerCapture(e.pointerId);}}
   onPointerMove={e=>{if(e.pointerType==='mouse'||e.buttons!==0||e.currentTarget.hasPointerCapture(e.pointerId))selectPointer(e);}}>
   <g className="enterprise-balance-grid">{ticks.map(t=><g key={t}><line x1={left} y1={y(t)} x2={endX} y2={y(t)} className={t===0?'enterprise-balance-zero':''}/><text x={left-5} y={y(t)} textAnchor="end" dominantBaseline="middle">{hidden?'•••':axisNumber.format(t)}</text></g>)}</g>
   <g className="balance-interaction__day-grid">{gridTicks.map(i=><line key={i} x1={x(i)} y1={top} x2={x(i)} y2={bottom}/>)}</g>
   {visible.some(s=>s.key==='balance')&&<polygon className="enterprise-balance-area" points={`${left},${y(0)} ${points(balance)} ${endX},${y(0)}`}/>}
   {visible.map(s=><polyline key={s.key} className={`balance-chart__line balance-chart__line--${s.key}`} points={points(s.values)}/>)}
   <line className="balance-interaction__cursor" x1={selectedX} y1={top} x2={selectedX} y2={bottom+4}/>
   <g className="balance-interaction__dates">{dateTicks.map(i=>{
    const px=x(i),py=bottom+13;
    return <text key={i} className={i===index?'is-selected':undefined} x={px} y={py} textAnchor="middle">{shortDate(dates[i]!)}</text>;
   })}</g>
   {!dateTicks.includes(index)&&<g className="balance-interaction__selected-date"><rect x={Math.max(0,Math.min(width-44,selectedX-22))} y={bottom+11} width={44} height={20} rx={5}/><text x={Math.max(22,Math.min(width-22,selectedX))} y={bottom+21} dominantBaseline="middle" textAnchor="middle">{shortDate(selectedDate)}</text></g>}
   {wide&&endLabels.map(s=><g key={s.key} className={`balance-interaction__value balance-interaction__value--${s.key}`}><circle cx={endX} cy={s.y} r={3.5}/><path d={`M${endX+3.5} ${s.y} L${endX+7} ${s.labelY} H${endX+10}`}/><rect x={endX+10} y={s.labelY-labelHeight/2} width={labelWidth} height={labelHeight} rx={5}/><text x={endX+10+labelWidth/2} y={s.labelY} textAnchor="middle" dominantBaseline="middle">{display(s.values[last]!)}</text></g>)}
   {!wide&&visible.map(s=><circle key={s.key} className={`enterprise-balance-marker enterprise-balance-marker--${s.key}`} cx={selectedX} cy={y(s.values[index]!)} r={3.5}/>)}
   {wide&&index!==last&&selectedLabels.map(s=><g key={s.key} className={`balance-interaction__value balance-interaction__value--${s.key}`}><path d={`M${selectedX} ${s.y} L${labelX<selectedX?labelX+labelWidth:labelX} ${s.labelY}`}/><rect x={labelX} y={s.labelY-labelHeight/2} width={labelWidth} height={labelHeight} rx={5}/><text x={labelX+labelWidth/2} y={s.labelY} textAnchor="middle" dominantBaseline="middle">{display(s.values[index]!)}</text><circle className="balance-interaction__point" cx={selectedX} cy={s.y} r={4}/></g>)}
  </svg>
  </div>
  <div className="enterprise-balance-readout" aria-live="off"><span className="enterprise-balance-readout__date">{fullDate(selectedDate)}</span>{visible.map(s=><span key={s.key} className={`enterprise-balance-readout__item enterprise-balance-readout__item--${s.key}`}><small>{s.label}</small><strong>{display(s.values[index]!)}</strong></span>)}</div>
 </div>;
}
