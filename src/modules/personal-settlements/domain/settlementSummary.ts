import type { PersonalSettlementStatus } from './personalSettlements';

type AmountRow={amount:number};
// Monetary comparisons must use integer cents, not binary floating-point residuals.
export function summarizePersonalSettlement(items:readonly AmountRow[],movements:readonly AmountRow[],storedStatus:PersonalSettlementStatus){
 const total=items.reduce((sum,item)=>sum+Math.round(item.amount*100),0);
 const paid=movements.reduce((sum,move)=>sum+Math.round(move.amount*100),0);
 const balance=Math.max(0,total-paid);
 const status:PersonalSettlementStatus=balance===0&&(total>0||storedStatus==='settled')?'settled':paid>0?'partial':'open';
 return {total:total/100,paid:paid/100,balance:balance/100,status};
}
