import {describe,expect,it} from 'vitest';
import {groupProductionEntries,productionParticipants} from './ProductionModernCards';
import type {EngineeringProductionEntryView} from '../infrastructure/EngineeringProductionReadRepository';
import source from './EngineeringProductionWorkspace.tsx?raw';
const entry=(id:string,date:string):EngineeringProductionEntryView=>({id,periodId:'p',employmentContractId:'e',employeeName:'Exemplo',structureId:'s',structureName:'Torre',serviceId:null,productionServiceId:null,serviceName:'Serviço',productionDate:date,executedQuantity:1,unitValue:280,productionValue:280,notes:null,selectedUnits:[],participants:[]});
describe('production workspace navigation and display',()=>{
 it('groups dates descending without dropping launches on the same date',()=>{const rows=[entry('a','2026-12-11'),entry('b','2026-12-14'),entry('c','2026-12-14')];expect(groupProductionEntries(rows).map(([date,items])=>[date,items.map(i=>i.id)])).toEqual([['2026-12-14',['b','c']],['2026-12-11',['a']]]);});
 it('preserves stored shares and legacy single-worker records',()=>{const a=entry('a','2026-12-14');expect(productionParticipants(a)).toEqual([{employmentContractId:'e',employeeName:'Exemplo',percentage:100,value:280}]);const shared=[{employmentContractId:'e',employeeName:'Exemplo',percentage:50,value:140},{employmentContractId:'f',employeeName:'Outro',percentage:50,value:140}];expect(productionParticipants({...a,participants:shared})).toBe(shared);});
 it('opens competence in a separate dialog and uses the stored payable totals',()=>{expect(source).toContain('onClick={()=>openPeriod(period.id)}');expect(source).toContain('onBack={backDetail}');expect(source).toContain('snapshot.payableTotals?.[period.id]?.payable');expect(source).toContain("?.status!=='open'");});
});
