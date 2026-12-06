import {describe,expect,it} from 'vitest';
import {daysBetween,vacationCycles,vacationOverview,type VacationEmployee} from './hrVacationCycles';
import type {VacationReview} from '../infrastructure/HrVacationRepository';
import type {HrComplianceRecord} from '../infrastructure/HrWorkspaceService';
const employee:VacationEmployee={tenantId:'t',companyId:'c',employmentContractId:'k',fullName:'Exemplo',companyName:'CR',hiredOn:'2026-09-01',employmentType:'clt',contractStatus:'active'};
const review:VacationReview={tenantId:'t',companyId:'c',employmentContractId:'k',cycleStart:'2026-09-01',acquisitionStart:'2026-09-01',acquisitionEnd:'2027-08-31',concessionEnd:'2028-08-31',entitlementDays:30,externalTakenDays:5,soldDays:10,notes:'Conferido'};
const record:HrComplianceRecord={id:'g',tenantId:'t',companyId:'c',employmentContractId:'k',kind:'vacation',title:'Férias',startsOn:'2027-12-01',endsOn:'2027-12-14',expiresOn:null,notes:null,status:'active',hasAttachment:false,vacationCycleStart:'2026-09-01'};
describe('períodos de férias',()=>{
 it('projeta aquisição e concessão sem presumir saldo',()=>{const c=vacationCycles(employee,[],[],'2026-12-05')[0];expect(c).toMatchObject({acquisitionEnd:'2027-08-31',concessionEnd:'2028-08-31',status:'acquiring',available:null});});
 it('não presume férias vencidas quando o histórico não foi conferido',()=>{const c=vacationOverview(vacationCycles(employee,[],[],'2029-01-01'));expect(c?.status).toBe('review');expect(c?.available).toBeNull();});
 it('desconta abono, gozo externo e programação vinculada',()=>{const c=vacationCycles(employee,[record],[review],'2027-11-01').find(x=>x.start===review.cycleStart);expect(c).toMatchObject({reserved:14,used:0,available:1,status:'scheduled'});});
 it('conta dias corridos de forma inclusiva',()=>expect(daysBetween('2027-12-01','2027-12-14')).toBe(14));
 it('alerta saldo conferido após o limite concessivo',()=>{const c=vacationCycles(employee,[],[review],'2028-09-01').find(x=>x.start===review.cycleStart);expect(c?.status).toBe('expired');});
 it('não calcula ciclos CLT para outros vínculos',()=>expect(vacationCycles({...employee,employmentType:'pj'},[],[],'2027-12-01')).toEqual([]));
});
