/** Quantities and estimated execution values are independent of contractual billing. */
export interface ControlExecutionTotals {contractedQuantity:number;contractedValue:number;executedQuantity:number;executedValue:number}
export function serviceExecutionProgress(input:ControlExecutionTotals){
 const round=(value:number)=>Math.round(value*100)/100;
 return {remainingQuantity:Math.max(0,round(input.contractedQuantity-input.executedQuantity)),remainingExecutionValue:round(input.contractedValue-input.executedValue),physicalPercent:input.contractedQuantity>0?input.executedQuantity/input.contractedQuantity*100:0};
}
export function serviceContractBalance(contracted:number,approved:number,draft:number,closed=false){
 const round=(value:number)=>Math.round(value*100)/100;
 return {balance:closed?0:Math.max(0,round(contracted-approved)),projectedBalance:closed?0:Math.max(0,round(contracted-approved-draft))};
}
