export interface EngineeringContractSummary {
  contractId: string;
  workId?: string;
  companyId: string;
  contractNumber: string;
  workName: string;
  clientName: string | null;
  status: string;
  updatedContractValue: number;
  /** Contract-only measured gross (legacy field name). */
  measuredNet: number;
  /** Gross of finalized measurements, including non-contract services. */
  measuredGross?: number;
  grossBalance: number;
  measuredPercent: number;
}

export interface EngineeringMeasurementSummary {
  measurementId: string;
  contractId?: string;
  companyId?: string;
  competence: string;
  status: string;
  grossAmount: number;
  retainedAmount: number;
  netAmount: number;
}

export interface EngineeringProductionSummary {
  employmentContractId: string;
  competence: string;
  executedQuantity: number;
  productionValue: number;
}

export interface EngineeringAddendumSummary {
  id: string;
  addendumNumber: string;
  addendumType: string;
  status: string;
  statedValue: number | null;
}

export interface EngineeringProvisionalSummary {
  id: string;
  workId?: string | null;
  companyId: string;
  provisionalNumber: string;
  title: string | null;
  status: string;
  clientName: string | null;
  negotiatedValue: number;
}

export interface EngineeringOverview {
  contracts: readonly EngineeringContractSummary[];
  measurements: readonly EngineeringMeasurementSummary[];
  production: readonly EngineeringProductionSummary[];
  addenda: readonly EngineeringAddendumSummary[];
  provisionals: readonly EngineeringProvisionalSummary[];
}
