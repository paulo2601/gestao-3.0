import { describe, expect, it } from 'vitest';
import {filterPlanningEntries,planningTotals,overduePlanningEntries} from './planningEntries';
import type {HomeEntry} from './useHomeOverview';
const entry=(kind:'income'|'expense',amount:number,dueDate:string,description:string):HomeEntry=>({tenantId:'tenant',companyId:'company',companyName:'Empresa',installmentId:description,sourceKind:'financial_installment',entryType:kind,description,counterpartyName:null,installmentNumber:1,installmentCount:1,dueDate,amount,paymentStatus:'pending'});
const entries=[entry('expense',200,'2026-12-10','Despesa'),entry('income',101871.67,'2026-12-15','Medição'),entry('expense',300,'2027-01-05','Fatura')];
describe('Planejamento financeiro',()=>{
 it('inclui receitas e despesas por padrão e respeita vencimentos',()=>{expect(filterPlanningEntries(entries,'all','2026-12-01','2026-12-31').map(x=>x.description)).toEqual(['Despesa','Medição']);});
 it('filtra receitas e despesas separadamente',()=>{expect(filterPlanningEntries(entries,'income','','')).toEqual([entries[1]]);expect(filterPlanningEntries(entries,'expense','','')).toEqual([entries[0],entries[2]]);});
 it('calcula saldo como entradas menos saídas, sem somar despesas como entradas',()=>{expect(planningTotals(filterPlanningEntries(entries,'all','2026-12-01','2026-12-31'))).toEqual({income:101871.67,expense:200,net:101671.67});});
});

describe('Vencimentos em aberto',()=>{
 it('mantém a medição vencida visível junto das despesas e separa seus totais',()=>{
  const overdue=overduePlanningEntries([...entries,{...entries[1]!,installmentId:'paid',paymentStatus:'paid'}],'2026-12-16');
  expect(overdue.map(x=>x.description)).toEqual(['Despesa','Medição']);
  expect(planningTotals(overdue)).toEqual({income:101871.67,expense:200,net:101671.67});
 });
});
