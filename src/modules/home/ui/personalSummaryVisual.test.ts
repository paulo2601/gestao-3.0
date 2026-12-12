import {describe,expect,it} from 'vitest';
import {classifyPersonalSummary} from './personalSummaryVisual';
describe('personal summary icons',()=>{it('distinguishes actual loan, house, vehicle and internet labels',()=>{
 for(const [description,expected] of [['Empréstimo','loan'],['Empréstimo TIM','loan'],['DN','home'],['Documento do carro','car'],['Parcela do carro','car'],['Financiamento do veículo','car'],['Internet TIM','internet'],['Fatura Mercado Pago','card']] as const)expect(classifyPersonalSummary(description,null,'financial_installment','expense')).toBe(expected);
});});