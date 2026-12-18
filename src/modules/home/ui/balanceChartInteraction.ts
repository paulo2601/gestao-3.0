export function nearestChartDay(x:number,width:number,count:number):number {
 if(count<=1||width<=0||!Number.isFinite(x))return 0;
 return Math.max(0,Math.min(count-1,Math.round(x/width*(count-1))));
}
export function chartDayTicks(count:number,width:number,minGap=44):number[]{
 if(count<=0)return [];
 if(count===1)return [0];
 const slots=Math.max(1,Math.floor(width/minGap));
 const step=Math.max(1,Math.ceil((count-1)/slots));
 const ticks=[0];
 for(let i=step;i<count-1;i+=step){if((count-1-i)*width/(count-1)>=minGap*.8)ticks.push(i);}
 ticks.push(count-1);
 return ticks;
}
// Preserve the actual marker position; only move text boxes to avoid collisions.
export function separateChartLabels<T extends {y:number}>(items:readonly T[],min:number,max:number,gap:number):(T&{labelY:number})[]{
 const sorted=[...items].sort((a,b)=>a.y-b.y).map(item=>({...item,labelY:Math.max(min,Math.min(max,item.y))}));
 for(let i=1;i<sorted.length;i++)sorted[i]!.labelY=Math.max(sorted[i]!.labelY,sorted[i-1]!.labelY+gap);
 for(let i=sorted.length-1;i>=0;i--)sorted[i]!.labelY=Math.min(sorted[i]!.labelY,i===sorted.length-1?max:sorted[i+1]!.labelY-gap);
 return sorted;
}
