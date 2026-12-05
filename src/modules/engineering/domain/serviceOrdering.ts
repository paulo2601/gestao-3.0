const collator=new Intl.Collator('pt-BR',{numeric:true,sensitivity:'base'});
/** Item codes are identifiers, not decimals: 16.2 precedes 16.10. */
export function compareServiceCodes(a:string,b:string):number {
  const left=a.trim(),right=b.trim();
  const an=/^\d/.test(left),bn=/^\d/.test(right);
  if(an!==bn)return an?-1:1;
  return collator.compare(left,right);
}
export function compareServiceDescriptions(a:string,b:string):number {
  return compareServiceCodes(a,b);
}
export function compareServiceStages(a:{code:string;description:string},b:{code:string;description:string}):number {
  return compareServiceCodes(a.code||a.description,b.code||b.description)||compareServiceDescriptions(a.description,b.description);
}
export function contractBalanceStatus(remaining:number,balance:number,hasDraft:boolean):'pending'|'completed'|'projected' {
  return remaining<=0.000001&&balance<0.005?(hasDraft?'projected':'completed'):'pending';
}
