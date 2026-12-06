import {describe,expect,it} from 'vitest';
import {complianceGroup,complianceIdentity,existingCompliance} from './hrComplianceIdentity';
import type {HrComplianceRecord} from '../infrastructure/HrWorkspaceService';
const r:HrComplianceRecord={id:'1',tenantId:'t',companyId:'c',employmentContractId:'e',kind:'nr',title:'Ordem de Serviço · NR-01',startsOn:'2026-10-01',endsOn:null,expiresOn:'2027-10-01',notes:null,status:'valid',hasAttachment:false};
describe('documentação por colaborador',()=>{
 it('reconhece ordem de serviço e NR-01 como o mesmo registro',()=>{expect(complianceGroup('nr','NR-01')).toBe('os');expect(existingCompliance([r],'e','nr','NR-01','2026-12-05','2026-11-01')).toBe(r);});
 it('distingue treinamentos específicos da NR-18',()=>expect(complianceIdentity('nr','NR-18 · Operação de elevadores')).not.toBe(complianceIdentity('nr','NR-18 · Básico da construção')));
 it('permite renovação posterior ao vencimento',()=>expect(existingCompliance([r],'e','nr',r.title,'2027-10-03','2027-10-03')).toBeUndefined());
 it('não bloqueia outro colaborador',()=>expect(existingCompliance([r],'e2','nr',r.title,'2026-12-05','2026-11-01')).toBeUndefined());
 it('identifica não aplicabilidade registrada sem datas',()=>{const n={...r,status:'not_applicable',startsOn:null,expiresOn:null};expect(existingCompliance([n],'e','nr',r.title,'2026-12-05','')).toBe(n);});
});
