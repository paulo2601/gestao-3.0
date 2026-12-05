export function expiryFromMonths(issued:string,months:string):string{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(issued)||!/^\d+$/.test(months))return '';
 const [year=0,month=0,day=0]=issued.split('-').map(Number);
 const date=new Date(Date.UTC(year,month-1,day));
 if(date.toISOString().slice(0,10)!==issued)return '';
 const first=new Date(Date.UTC(year,month-1+Number(months),1));
 const last=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
 first.setUTCDate(Math.min(day,last));
 return first.toISOString().slice(0,10);
}
