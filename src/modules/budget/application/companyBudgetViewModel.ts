export type Flow='income'|'expense';
export type Plan={flow_type:Flow;category_id:string|null;cost_center_id:string|null;competence_month:string;planned_amount:number|string};
export type Movement={id:string;flow:Flow;categoryId:string|null;centerId:string|null;description:string;date:string;month:string;planned:number;realized:number;pending:number;source:string;method:string};
export type Data={plans:Plan[];movements:Movement[];categories:{id:string;name:string;kind:string;status:string}[];centers:{id:string;name:string}[]};
export type Group={id:string;categoryId:string|null;centerId:string|null;name:string;center:string;budget:number;hasBudget:boolean;committed:number;realized:number;pending:number;rows:Movement[]};
export const cents=(v:number|string)=>Math.round(Number(v)*100)||0;
export const money=(v:number)=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v/100);
export const sum=(g:Group[],key:'budget'|'committed'|'realized'|'pending')=>g.reduce((n,r)=>n+r[key],0);
export function groups(data:Data,flow:Flow,byCenter:boolean){
 const m=new Map<string,Group>();
 function get(categoryId:string|null,centerId:string|null){const id=(categoryId??'none')+(byCenter?':'+(centerId??'general'):'');let g=m.get(id);if(!g){g={id,categoryId,centerId:byCenter?centerId:null,name:data.categories.find(c=>c.id===categoryId)?.name??'Sem categoria / geral',center:data.centers.find(c=>c.id===centerId)?.name??'Geral',budget:0,hasBudget:false,committed:0,realized:0,pending:0,rows:[]};m.set(id,g);}return g;}
 for(const p of data.plans){if(p.flow_type!==flow)continue;const g=get(p.category_id,p.cost_center_id);g.hasBudget=true;g.budget+=cents(p.planned_amount);}
 for(const r of data.movements){if(r.flow!==flow)continue;const g=get(r.categoryId,r.centerId);g.committed+=Math.max(r.planned,r.realized+r.pending);g.realized+=r.realized;g.pending+=r.pending;g.rows.push(r);}
 return [...m.values()].sort((a,b)=>Math.max(b.budget,b.committed)-Math.max(a.budget,a.committed)||a.name.localeCompare(b.name,'pt-BR'));
}
export function status(r:Movement,today:string){return r.source==='card_installment'?'consumed':r.pending<=0?'paid':r.date<today?'late':'pending';}
export function tone(name:string){const n=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();if(/EMPREST|FGTS|INSS/.test(n))return 'purple';if(/COMBUST|PEDAG|VEICUL/.test(n))return 'gold';if(/MATERIAL|FERRAMENT|EQUIP/.test(n))return 'blue';if(/MAO DE OBRA|SALARIO|FOLHA/.test(n))return 'teal';if(/IMPOST|CONTABIL|SIMPLES/.test(n))return 'orange';if(/ALIMENT|MERCADO|CAFE/.test(n))return 'green';if(/SAUDE/.test(n))return 'pink';return 'slate';}
