import { describe, expect, it } from 'vitest';
import balance from '../../modules/engineering/ui/EngineeringContractBalanceReport.tsx?raw';
import contract from '../../modules/engineering/ui/EngineeringContractWorkspace.tsx?raw';
import addenda from '../../modules/engineering/ui/EngineeringAddendumSheetDialog.tsx?raw';
import closeReview from '../../modules/engineering/ui/InfrastructureMeasurementCloseDialog.tsx?raw';
import banks from '../../modules/finance/ui/AllBanksList.tsx?raw';
import hr from '../../modules/hr/ui/useHrOperations.ts?raw';
import hrBudget from '../../modules/hr/ui/useHrBudgetOverview.ts?raw';
import epi from '../../modules/hr/ui/HrEpiSection.tsx?raw';
import pricing from '../../modules/budget/ui/BudgetPricingPanel.tsx?raw';
import dialog from './Dialog.tsx?raw';

describe('internal refresh wiring', () => {
  it('refreshes the existing contract, balances, addenda and closing review without remounting the dialog', () => {
    for (const source of [balance, contract, addenda, closeReview]) {
      expect(source).toContain('useScreenRefreshRevision()');
      expect(source).not.toContain('window.location.reload()');
    }
    expect(balance).toContain('[scope.tenantId,scope.companyId,contractId,screenRevision]');
    expect(contract).toContain('[scope,contract.contractId,screenRevision]');
    expect(addenda).toContain('[open, scope, addendumId,screenRevision]');
    expect(closeReview).toContain('[open,measurementId,revision,screenRevision]');
    expect(dialog).toContain('onClick={()=>void refreshDialog()}');
    expect(dialog).toContain('requestScreenRefresh();');
  });
  it('refreshes the selected bank statement without reopening it or resetting its period', () => {
    expect(banks).toContain('[load,screenRevision]');
    expect(banks).toContain("if(dialog!=='extract'||!selected)return;");
    expect(banks).toContain('void refreshExtract(selected)');
    expect(banks).toContain('handledExtractRefresh.current=screenRevision');
  });
  it('connects the remaining HR and budget data loaders to the local refresh event', () => {
    expect(hr).toContain('[reload,screenRevision]');
    expect(hrBudget).toContain('[repository, tenantId, companyId, refreshToken, selectedMonth,screenRevision]');
    expect(epi).toContain('[scopes,revision,screenRevision]');
    expect(pricing).toContain('[load,screenRevision]');
  });
});
