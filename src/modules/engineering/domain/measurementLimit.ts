/** Planning ceilings, not authorization to invoice unexecuted quantities. */
export interface MeasurementLimitInput {
 balance:number; reserve:number; draft:number; periodQuantity?:number; rate?:number;
}
const cents=(n:number)=>Math.round(n*100);
const floorQuantity=(n:number)=>Math.floor(Math.max(0,n)*100+1e-7)/100;
export function measurementLimit({balance,reserve,draft,periodQuantity,rate}:MeasurementLimitInput){
 const free=Math.max(0,cents(balance)-cents(reserve));
 const known=periodQuantity!==undefined&&rate!==undefined&&Number.isFinite(rate)&&rate>0;
 const physicalCeiling=known?Math.max(0,Math.floor(periodQuantity*rate*100+1e-6)):periodQuantity!==undefined&&periodQuantity<=0?0:free;
 const maximum=Math.min(free,physicalCeiling);
 const planned=Math.max(0,cents(draft));
 const additional=Math.max(0,maximum-planned);
 return {maximum:maximum/100,additional:additional/100,excess:Math.max(0,planned-maximum)/100,
  maximumQuantity:known?floorQuantity(Math.min(periodQuantity,maximum/100/rate)):null,
  additionalQuantity:known?floorQuantity(Math.min(periodQuantity,additional/100/rate)):null};
}
