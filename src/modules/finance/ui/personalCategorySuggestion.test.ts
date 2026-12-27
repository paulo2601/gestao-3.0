import { describe, expect, it } from 'vitest';
import { suggestPersonalCategory, type PersonalCategoryHistory } from './personalCategorySuggestion';

const categories=[{id:'food',name:'ALIMENTAÇÃO'},{id:'car',name:'VEÍCULOS'},{id:'market',name:'MERCADO'}];
const history:PersonalCategoryHistory[]=[
 {description:'Café do posto',entryType:'expense',categoryId:'food'},
 {description:'Combustível Spin',entryType:'expense',categoryId:'car'},
 {description:'Café em pó',entryType:'expense',categoryId:'market'},
 {description:'Combustível antigo',entryType:'expense',categoryId:'deleted'},
 {description:'Café',entryType:'income',categoryId:'market'},
];

describe('personal category autofill',()=>{
 it('uses historical descriptions regardless of accents or casing',()=>{
  expect(suggestPersonalCategory('CAFE DO POSTO','expense',history,categories)).toBe('food');
  expect(suggestPersonalCategory('combust','expense',history,categories)).toBe('car');
 });
 it('uses only existing categories for familiar expense terms',()=>{
  expect(suggestPersonalCategory('café','expense',[],categories)).toBe('food');
  expect(suggestPersonalCategory('combustível','expense',[],categories)).toBe('car');
  expect(suggestPersonalCategory('combustível','expense',[],[{id:'gas',name:'Combustível'},...categories])).toBe('gas');
 });
 it('avoids inferring from other entry types or unavailable categories',()=>{
  expect(suggestPersonalCategory('Combustível antigo','expense',history,[categories[0]!])).toBe('');
  expect(suggestPersonalCategory('Combustível Spin','income',history,categories)).toBe('');
 });
 it('avoids ambiguous mixed terms and very short input',()=>{
  expect(suggestPersonalCategory('café combustível','expense',[],categories)).toBe('');
  expect(suggestPersonalCategory('ca','expense',history,categories)).toBe('');
 });
 it('honors the newest exact historical match',()=>{
  expect(suggestPersonalCategory('Café','expense',[{description:'Café',entryType:'expense',categoryId:'market'},{description:'Café',entryType:'expense',categoryId:'food'}],categories)).toBe('market');
 });
});
