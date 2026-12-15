export const isFinalizedMeasurement=(status:string)=>status==='closed'||status==='approved';
export interface FiscalMeasurement {id:string;status:string;gross:number;inss:number;iss:number;rt:number}
export interface FiscalRetention {measurementId:string;type:string;amount:number}
const cents=(value:number)=>Math.round(value*100);
export function summarizeFinalizedFiscalMeasurements(rows:readonly {id:string;status:string;gross:number}[],retentions:readonly FiscalRetention[]):Map<string,FiscalMeasurement>{
 const result=new Map<string,FiscalMeasurement>();
 const amounts=new Map<string,{inss:number;iss:number;rt:number}>();
 for(const entry of retentions){
  if(entry.type!=='inss'&&entry.type!=='iss'&&entry.type!=='rt')continue;
  const total=amounts.get(entry.measurementId)??{inss:0,iss:0,rt:0};
  total[entry.type]+=cents(entry.amount);
  amounts.set(entry.measurementId,total);
 }
 for(const row of rows){
  if(!isFinalizedMeasurement(row.status))continue;
  const total=amounts.get(row.id)??{inss:0,iss:0,rt:0};
  result.set(row.id,{...row,inss:total.inss/100,iss:total.iss/100,rt:total.rt/100});
 }
 return result;
}
export function totalFiscalMeasurements(rows:readonly FiscalMeasurement[]){
 return rows.filter(row=>isFinalizedMeasurement(row.status)).reduce((total,row)=>({gross:total.gross+cents(row.gross),inss:total.inss+cents(row.inss),iss:total.iss+cents(row.iss),rt:total.rt+cents(row.rt)}),{gross:0,inss:0,iss:0,rt:0});
}
