import {useEffect,useRef,useState,type PointerEvent,type KeyboardEvent} from 'react';
import {nearestChartDay,chartDayTicks,separateChartLabels} from './balanceChartInteraction';
import './personal-balance-interaction.css';

type SeriesKey='income'|'expense'|'balance';
type Props={dates:readonly string[];income:readonly number[];expense:readonly number[];balance:readonly number[];focus:SeriesKey|null;hidden:boolean};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const axisNumber=new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1});
const shortDate=(date:string)=>date.slice(8,10)+'/'+date.slice(5,7);
const fullDate=(date:string)=>date.split('-').reverse().join('/');
export function PersonalBalanceChart({dates,income,expense,balance,focus,hidden}:Props){
 const host=useRef<HTMLDivElement>(null);
 const scroll=useRef<HTMLDivElement>(null);
 const [measuredWidth,setMeasuredWidth]=useState(572);
 const [chosen,setChosen]=useState<string|null>(null);
 useEffect(()=>{
  const node=scroll.current;if(!node)return;
  const measure=()=>{const w=node.clientWidth;if(w>0)setMeasuredWidth(w);};
  measure();if(typeof ResizeObserver==='undefined'){window.addEventListener('resize',measure);return()=>window.removeEventListener('resize',measure);}
  const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();
 },[]);
 const allDays=dates.length<=30;
 // Keep the monetary axis outside the horizontally scrollable timeline.
 const axisWidth=48,left=10,top=16;
 const viewportWidth=Math.max(1,measuredWidth);
 // Up to 30 days always fit the card. Longer periods may scroll without hiding the axis.
 const minimumWidth=allDays?viewportWidth:Math.max(viewportWidth,146+Math.max(0,dates.length-1)*(dates.length<=90?9:3));
 const width=Math.max(viewportWidth,minimumWidth);
 const height=Math.max(285,Math.min(430,Math.round((measuredWidth+axisWidth)*.43)));
 const bottom=height-58,plotHeight=bottom-top;
 useEffect(()=>{
  const node=scroll.current;
  if(node&&node.scrollWidth>node.clientWidth)node.scrollLeft=node.scrollWidth-node.clientWidth;
 },[dates.length,width]);
 if(!dates.length)return null;
 const last=dates.length-1,chosenIndex=chosen?dates.indexOf(chosen):-1,index=chosenIndex<0?last:chosenIndex;
 const series=[{key:'income' as const,label:'Entradas',values:income},{key:'expense' as const,label:'Saídas',values:expense},{key:'balance' as const,label:'Saldo',values:balance}];
 const visible=series.filter(s=>!focus||s.key===focus);
 const display=(value:number)=>hidden?'••••':money.format(value);
 const maxLabelLength=Math.max(10,...visible.flatMap(s=>s.values.map(v=>display(v).length)));
 const labelWidth=Math.min(132,Math.max(94,maxLabelLength*6.6+14)),labelHeight=22,right=labelWidth+15;
 const plotWidth=Math.max(1,width-left-right),endX=left+plotWidth;
 const vals=[...income,...expense,...balance,0],min=Math.min(...vals),max=Math.max(...vals);
 const rough=Math.max(1,max-min)/5,magnitude=10**Math.floor(Math.log10(rough)),normalized=rough/magnitude;
 const step=(normalized<=1?1:normalized<=2?2:normalized<=2.5?2.5:normalized<=5?5:10)*magnitude;
 const lower=Math.floor(min/step)*step,upper=Math.max(lower+step,Math.ceil(max/step)*step);
 const y=(v:number)=>top+plotHeight-(v-lower)/(upper-lower)*plotHeight;
 const x=(i:number)=>left+(last?i/last:0)*plotWidth;
 const points=(values:readonly number[])=>values.map((v,i)=>x(i)+','+y(v)).join(' ');
 const ticks=Array.from({length:Math.min(12,Math.round((upper-lower)/step)+1)},(_,i)=>lower+i*step);
 const dateTicks=allDays?dates.map((_,i)=>i):chartDayTicks(dates.length,plotWidth,43);
 const datePitch=plotWidth/Math.max(1,last);
 const rotateDates=allDays&&datePitch<43;
 const dateFontSize=rotateDates?Math.max(7,Math.min(10,datePitch-1)):11;
 const dateAngle=datePitch<17?-90:-65;
 const gridTicks=dates.length<=90?dates.map((_,i)=>i):chartDayTicks(dates.length,plotWidth,12);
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
  event.preventDefault();
  next=Math.max(0,Math.min(last,next));setChosen(dates[next]!);
  const node=scroll.current,px=x(next);
  if(node&&node.scrollWidth>node.clientWidth){
   if(px<node.scrollLeft+left)node.scrollLeft=Math.max(0,px-left);
   else if(px>node.scrollLeft+node.clientWidth-right)node.scrollLeft=px-node.clientWidth+right;
  }
 }
 const selectedDate=dates[index]!;
 const ariaValues=visible.map(s=>s.label+': '+display(s.values[index]!)).join(', ');
 return <div ref={host} className="personal-balance-interactive" style={{display:"grid",gridTemplateColumns:`${axisWidth}px minmax(0,1fr)`,gridTemplateRows:"auto",alignItems:"start",gap:0,width:"100%",minWidth:0}}>
  <svg className="personal-balance-interactive__axis" width={axisWidth} height={height} viewBox={`0 0 ${axisWidth} ${height}`} aria-hidden="true" style={{display:"block",gridColumn:1,gridRow:1,width:axisWidth,height,minWidth:0,maxWidth:"none",margin:0,padding:0}}>
   <g className="personal-balance-grid">{ticks.map(t=><text key={t} x={axisWidth-5} y={y(t)} textAnchor="end" dominantBaseline="middle">{hidden?'•••':axisNumber.format(t)}</text>)}</g>
  </svg>
  <div ref={scroll} className="personal-balance-interactive__scroll" style={{display:"block",gridColumn:2,gridRow:1,width:"100%",minWidth:0,overflowX:allDays?"hidden":"auto",overflowY:"hidden"}}>
  <svg className="personal-balance-interactive__svg" width={width} height={height} style={{display:"block",width,minWidth:width,height,maxWidth:"none",margin:0,padding:0,touchAction:width>viewportWidth?'pan-x pan-y':'pan-y'}} viewBox={`0 0 ${width} ${height}`} role="slider" tabIndex={0}
   aria-label="Data da evolução do saldo" aria-valuemin={1} aria-valuemax={dates.length} aria-valuenow={index+1} aria-valuetext={fullDate(selectedDate)+', '+ariaValues}
   onKeyDown={selectKey} onPointerDown={e=>{selectPointer(e);if(e.pointerType!=='mouse')e.currentTarget.setPointerCapture(e.pointerId);}}
   onPointerMove={e=>{if(e.pointerType==='mouse'||e.buttons!==0||e.currentTarget.hasPointerCapture(e.pointerId))selectPointer(e);}}>
   <g className="personal-balance-grid">{ticks.map(t=><line key={t} x1={left} y1={y(t)} x2={endX} y2={y(t)} className={t===0?'personal-balance-zero':''}/>)}</g>
   <g className="balance-interaction__day-grid">{gridTicks.map(i=><line key={i} x1={x(i)} y1={top} x2={x(i)} y2={bottom}/>)}</g>
   {visible.some(s=>s.key==='balance')&&<polygon className="personal-balance-area" points={`${left},${y(0)} ${points(balance)} ${endX},${y(0)}`}/>}
   {visible.map(s=><polyline key={s.key} className={`balance-chart__line balance-chart__line--${s.key}`} points={points(s.values)}/>)}
   <line className="balance-interaction__cursor" x1={selectedX} y1={top} x2={selectedX} y2={bottom+4}/>
   <g className="balance-interaction__dates">{dateTicks.map(i=>{
    const px=x(i),py=bottom+13;
    return <text key={i} className={i===index?'is-selected':undefined} x={px} y={py} style={{fontSize:dateFontSize}} transform={rotateDates?`rotate(${dateAngle} ${px} ${py})`:undefined} textAnchor={rotateDates?'end':'middle'}>{shortDate(dates[i]!)}</text>;
   })}</g>
   {!dateTicks.includes(index)&&<g className="balance-interaction__selected-date"><rect x={Math.max(0,Math.min(width-44,selectedX-22))} y={bottom+29} width={44} height={20} rx={5}/><text x={Math.max(22,Math.min(width-22,selectedX))} y={bottom+39} dominantBaseline="middle" textAnchor="middle">{shortDate(selectedDate)}</text></g>}
   {endLabels.map(s=><g key={s.key} className={`balance-interaction__value balance-interaction__value--${s.key}`}><circle cx={endX} cy={s.y} r={3.5}/><path d={`M${endX+3.5} ${s.y} L${endX+7} ${s.labelY} H${endX+10}`}/><rect x={endX+10} y={s.labelY-labelHeight/2} width={labelWidth} height={labelHeight} rx={5}/><text x={endX+10+labelWidth/2} y={s.labelY} textAnchor="middle" dominantBaseline="middle">{display(s.values[last]!)}</text></g>)}
   {index!==last&&selectedLabels.map(s=><g key={s.key} className={`balance-interaction__value balance-interaction__value--${s.key}`}><path d={`M${selectedX} ${s.y} L${labelX<selectedX?labelX+labelWidth:labelX} ${s.labelY}`}/><rect x={labelX} y={s.labelY-labelHeight/2} width={labelWidth} height={labelHeight} rx={5}/><text x={labelX+labelWidth/2} y={s.labelY} textAnchor="middle" dominantBaseline="middle">{display(s.values[index]!)}</text><circle className="balance-interaction__point" cx={selectedX} cy={s.y} r={4}/></g>)}
  </svg>
  </div>
 </div>;
}
