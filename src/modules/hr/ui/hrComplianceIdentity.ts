import type {HrComplianceRecord} from '../infrastructure/HrWorkspaceService';
export function complianceGroup(kind:HrComplianceRecord['kind'],title:string):string{
 if(kind!=='nr')return kind;
 const t=title.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 if(/^ordem de servi|^os$|^nr[\s-]*0?1(?:\D|$)/.test(t))return 'os';
 const m=t.match(/^nr[\s-]*0?(6|10|12|18|33|35)(?:\D|$)/);
 return m?'nr'+m[1]!.padStart(2,'0'):'other';
}
export function complianceIdentity(kind:HrComplianceRecord['kind'],title:string):string{
 const g=complianceGroup(kind,title),t=title.toLowerCase();
 if(g==='nr18')return t.includes('elevador')?'nr18lift':t.includes('pemt')?'nr18platform':g;
 if(g==='nr33'&&t.includes('salvamento'))return 'nr33rescue';
 return g==='other'?'other:'+t.trim():g;
}
export function canMarkNotApplicable(group:string){return ['nr06','nr10','nr12','nr18','nr33','nr35','os'].includes(group);}
export function existingCompliance(records:HrComplianceRecord[],contractId:string,kind:HrComplianceRecord['kind'],title:string,today:string,issue:string){
 if(kind==='vacation'||!title.trim()||!contractId)return undefined;
 const group=complianceGroup(kind,title),key=complianceIdentity(kind,title);
 return records.find(r=>r.employmentContractId===contractId&&r.status==='not_applicable'&&complianceGroup(r.kind,r.title)===group)??records.find(r=>r.employmentContractId===contractId&&complianceIdentity(r.kind,r.title)===key&&['valid','expired','replaced'].includes(r.status)&&((!!issue&&r.startsOn===issue)||(r.status!=='replaced'&&(!r.expiresOn||!r.startsOn||r.expiresOn>=today|| (!!issue&&(r.expiresOn>=issue||r.startsOn>=issue))))));
}
