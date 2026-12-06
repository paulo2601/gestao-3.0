import {describe,expect,it} from 'vitest';
import {vacationEnd} from './hrVacationEntryDates';
describe('cálculo do final do gozo',()=>{
 it('conta o primeiro dia e cruza o mês',()=>expect(vacationEnd('2025-06-02',30)).toBe('2025-07-01'));
 it('recalcula para 24 dias',()=>expect(vacationEnd('2025-06-02',24)).toBe('2025-06-25'));
 it('aceita fracionamento de 16 dias',()=>expect(vacationEnd('2025-06-02',16)).toBe('2025-06-17'));
 it('trata ano bissexto',()=>expect(vacationEnd('2024-02-20',15)).toBe('2024-03-05'));
 it('não calcula duração inválida',()=>{for(const n of ['',0,31,1.5])expect(vacationEnd('2025-06-02',n)).toBe('');});
 it('não calcula sem início',()=>expect(vacationEnd('',30)).toBe(''));
});
