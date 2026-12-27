import { describe, expect, it } from 'vitest';
import { cardCategoryTone, normalizeCardSearch } from './cardCategoryTone';
describe('invoice category presentation',()=>{
 it('assigns distinct stable colors to the approved categories',()=>{
  expect(['Mercado','Alimentação','Saúde','Bens e aquisições'].map(cardCategoryTone)).toEqual(['market','food','health','goods']);
 });
 it('ignores case and accents and handles missing categories',()=>{
  expect(cardCategoryTone(' ALIMENTACAO ')).toBe(cardCategoryTone('Alimentação'));
  expect(cardCategoryTone(undefined)).toBe('neutral');
  expect(cardCategoryTone('Categoria nova')).toBe('neutral');
  expect(cardCategoryTone('CATEGORIA NOVA')).toBe('neutral');
 });
 it('distinguishes construction materials, housing and fuel',()=>{
  expect(cardCategoryTone('MATERIAIS')).toBe('materials');
  expect(cardCategoryTone('Materiais de construção')).toBe('materials');
  expect(cardCategoryTone('Moradia')).toBe('home');
  expect(cardCategoryTone('Combustível')).toBe('vehicle');
 });
 it('normalizes search without changing stored descriptions',()=>{
  expect(normalizeCardSearch('  JANTAR · Saúde  ')).toBe('jantar · saude');
 });
});
