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

/** Draft forecasts are informational: only the finalized balance and protected
 * reserves establish the free budget. Real execution reduces physical work left,
 * not the official contract balance until the measurement closes. */
export function measurementAvailability(input:{balance:number;reserve:number;openingQuantity:number;executedQuantity:number;rate:number}){
 const free=Math.max(0,cents(input.balance)-cents(input.reserve))/100;
 const quantity=Math.max(0,input.openingQuantity);
 const executed=Math.max(0,input.executedQuantity);
 const rate=Math.max(0,input.rate);
 const remaining=Math.max(0,quantity-executed);
 return {free,maximumQuantity:rate>0?floorQuantity(Math.min(quantity,free/rate)):0,
  executedValue:cents(executed*rate)/100,remainingQuantity:floorQuantity(remaining),
  remainingValue:cents(remaining*rate)/100};
}
