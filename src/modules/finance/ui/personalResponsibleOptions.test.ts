import {describe,it,expect} from 'vitest';
import type {CostCenter} from '../domain/registries';
import {personalResponsibleOptions} from './personalResponsibleOptions';
const scope={tenantId:'tenant-f',companyId:'company-f'};
const row=(name:string,overrides:Partial<CostCenter>={}):CostCenter=>({...scope,id:name,name,code:null,status:'active',...overrides});
describe('personal responsible options',()=>{
 it('includes arbitrary active names in the selected household',()=>expect(personalResponsibleOptions([row('FELLIPE'),row('Ana')],scope).map(x=>x.label)).toEqual(['Ana','FELLIPE']));
 it('excludes inactive and other environments even with identical names',()=>expect(personalResponsibleOptions([row('FELLIPE'),row('Inactive',{status:'inactive'}),row('Paulo',{tenantId:'other'}),row('Camila',{companyId:'other'})],scope).map(x=>x.label)).toEqual(['FELLIPE']));
 it('supports the original household without hardcoded names',()=>expect(personalResponsibleOptions([row('Paulo'),row('Camila')],scope).map(x=>x.label)).toEqual(['Camila','Paulo']));
});
