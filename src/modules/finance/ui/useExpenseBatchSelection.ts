import { useState } from 'react';
import type { ExpenseBatchItem } from '../infrastructure/recordExpensePaymentBatch';

export const expenseBatchKey = (item: ExpenseBatchItem) => `${item.tenantId}|${item.companyId}|${item.installmentId}`;
export function homeExpenseBatchItem(item: ExpenseBatchItem & { sourceKind: string; entryType: string }): ExpenseBatchItem | null {
  if (item.sourceKind !== 'financial_installment' || item.entryType !== 'expense' || item.amount <= 0) return null;
  return { tenantId:item.tenantId, companyId:item.companyId, installmentId:item.installmentId.replace(/^financial:/,''), description:item.description, amount:item.amount };
}
export function useExpenseBatchSelection() {
  const [keys,setKeys] = useState<readonly string[]>([]);
  return { keys, setKeys, toggle: (item: ExpenseBatchItem) => setKeys(current => current.includes(expenseBatchKey(item)) ? current.filter(key=>key!==expenseBatchKey(item)) : [...current,expenseBatchKey(item)]), clear: () => setKeys([]) };
}
