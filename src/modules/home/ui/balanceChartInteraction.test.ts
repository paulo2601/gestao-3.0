import {describe,it,expect} from 'vitest';
import {nearestChartDay,chartDayTicks,separateChartLabels} from './balanceChartInteraction';
describe('balance chart date selection',()=>{
 it('selects the closest day including both endpoints',()=>{
  expect(nearestChartDay(0,290,30)).toBe(0);
  expect(nearestChartDay(280,290,30)).toBe(28);
  expect(nearestChartDay(290,290,30)).toBe(29);
  expect(nearestChartDay(-10,290,30)).toBe(0);
  expect(nearestChartDay(400,290,30)).toBe(29);
  expect(nearestChartDay(10,0,1)).toBe(0);
 });
 it('keeps start and end labels while reducing crowded dates',()=>{
  expect(chartDayTicks(7,300)).toEqual([0,1,2,3,4,5,6]);
  const ticks=chartDayTicks(365,260);
  expect(ticks[0]).toBe(0);expect(ticks[ticks.length-1]).toBe(364);expect(ticks.length).toBeLessThan(8);
  expect(chartDayTicks(0,260)).toEqual([]);
 });
 it('separates coincident value labels without changing real point coordinates',()=>{
  const result=separateChartLabels([{id:'income',y:195},{id:'expense',y:195},{id:'balance',y:196}],10,200,20);
  expect(result.map(x=>x.y)).toEqual([195,195,196]);
  expect(result.map(x=>x.labelY)).toEqual([160,180,200]);
 });
});
