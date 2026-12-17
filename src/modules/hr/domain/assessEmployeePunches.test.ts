import {describe,it,expect} from 'vitest';
import {weekdayIndex,assessEmployeePunches} from './assessEmployeePunches';
import {schedule42Hours,scheduledWeekMinutes,scheduledDayMinutes,applyDailyTolerance} from './assessScheduledDay';
import type {WorkScheduleVersion} from '../infrastructure/HrWorkspaceService';
const weekday:import('./assessScheduledDay').ScheduleDay={active:true,entry:'07:00',lunchOut:'12:00',lunchIn:'13:00',exit:'17:00'};
const versions:WorkScheduleVersion[]=[
 {employment_contract_id:'c',effective_on:'2026-01-01',weekdays:Array.from({length:7},()=>({...weekday})),tolerance_minutes:5,review_required:true},
 {employment_contract_id:'c',effective_on:'2026-11-02',weekdays:Array.from({length:7},()=>({...weekday,entry:'08:00'})),tolerance_minutes:5,review_required:true}
];
describe('integração de escala e ponto',()=>{
 it('respeita segunda-feira e domingo',()=>{expect(weekdayIndex('2026-11-02')).toBe(0);expect(weekdayIndex('2026-11-01')).toBe(6)});
 it('seleciona a escala vigente na data',()=>{expect(assessEmployeePunches(versions,'c','2026-11-01',{entry:'07:00',lunch_out:'12:00',lunch_in:'13:00',exit:'17:00'})?.lateMinutes).toBe(0);expect(assessEmployeePunches(versions,'c','2026-11-02',{entry:'07:00',lunch_out:'12:00',lunch_in:'13:00',exit:'17:00'})?.scheduledMinutes).toBe(480)});
 it('não inventa apuração sem escala cadastrada',()=>{expect(assessEmployeePunches(versions,'outro','2026-11-02',{})).toBeNull()});
});

describe('transição da jornada de 44 para 42 horas',()=>{
 const oldDays=Array.from({length:7},(_,i)=>({...weekday,active:i<5,exit:i===4?'16:00':'17:00'}));
 const newDays=schedule42Hours('preserve-friday');
 const history:WorkScheduleVersion[]=[{...versions[0]!,weekdays:oldDays},{...versions[0]!,effective_on:'2026-12-16',weekdays:newDays}];
 it('calcula exatamente 42h nos dois modelos e mantém a sexta curta no primeiro',()=>{
  expect(scheduledWeekMinutes(oldDays)).toBe(2640);
  expect(scheduledWeekMinutes(newDays)).toBe(2520);
  expect(scheduledWeekMinutes(schedule42Hours('equal-days'))).toBe(2520);
  expect(scheduledDayMinutes(newDays[4]!)).toBe(480);
  expect(scheduledDayMinutes(newDays[5]!)).toBe(0);
 });
 it('respeita o dia de vigência inclusive em mês misto',()=>{
  const punches={entry:'07:00',lunch_out:'12:00',lunch_in:'13:00',exit:'17:00'};
  const before=assessEmployeePunches(history,'c','2026-12-15',punches)!;
  const after=assessEmployeePunches(history,'c','2026-12-16',punches)!;
  expect(before.scheduledMinutes).toBe(540);expect(after.scheduledMinutes).toBe(510);
  expect(before.workedMinutes).toBe(540);expect(after.workedMinutes).toBe(540);
  expect(applyDailyTolerance(after.workedMinutes!-after.scheduledMinutes,[])).toBe(30);
  expect(assessEmployeePunches(history,'c','2026-12-18',{...punches,exit:'16:00'})?.scheduledMinutes).toBe(480);
 });
});
