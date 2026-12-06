import {shiftDay} from './hrVacationCycles';
export function vacationEnd(start:string,duration:string|number):string{
 const n=Number(duration);
 return start&&Number.isInteger(n)&&n>=1&&n<=30&&/^\d{4}-\d{2}-\d{2}$/.test(start)&&Number.isFinite(Date.parse(start))?shiftDay(start,n-1):'';
}
