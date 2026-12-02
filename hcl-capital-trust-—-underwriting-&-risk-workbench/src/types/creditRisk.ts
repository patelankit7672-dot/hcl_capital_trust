export type NavSection = 'portfolio' | 'underwriting' | 'validation' | 'audit';

export type RegionName = 'North' | 'South' | 'East' | 'West' | 'Central';
export type RegionFilter = 'All Regions' | RegionName;

export type ChannelName = 'Branch' | 'Agent' | 'Online' | 'Mobile App';
export type ChannelFilter = 'All Channels' | ChannelName;

export type EmploymentType = 'Unemployed' | 'Self-Employed' | 'Retired' | 'Salaried';

export interface CohortCell {
  region: RegionName;
  channel: ChannelName;
  employment: EmploymentType;
  applications: number;
  defaults: number;
  meanRiskScore: number;
}

export interface EmploymentSegmentStat {
  segment: EmploymentType;
  applications: number;
  defaults: number;
  defaultRate: number;
  isHighest: boolean;
}

export interface RiskDriver {
  feature: string;
  direction: '+ Risk' | '- Risk';
  importance: number; // 0 to 100 relative scale
  coefficient: string;
}

export interface ScoreDistributionBin {
  binLabel: string;
  rangeStart: number;
  rangeEnd: number;
  midpoint: number;
  nonDefault: number;
  defaultCount: number;
}

export interface PortfolioSnapshot {
  sourceName: string;
  isCustomUpload: boolean;
  rawApplications: number;
  cleanApplications: number;
  retentionPct: number;
  defaultCount: number;
  nonDefaultCount: number;
  defaultRatePct: number;
  nonDefaultRatio: number;
  avgRiskScore: number;
  riskScoreSkew: number;
  highestRiskSegment: {
    name: string;
    defaultRatePct: number;
  };
  employmentSegments: EmploymentSegmentStat[];
  drivers: RiskDriver[];
  scoreDistribution: ScoreDistributionBin[];
}

export interface ApplicantProfile {
  age: number;
  employmentType: EmploymentType;
  channel: ChannelName;
  annualIncomeInr: number;
  loanAmountInr: number;
  debtToIncomeRatio: number;
  creditScore: number;
  previousDefault: boolean;
  latePayments12m: number;
}

export type DecisionStatus = 'APPROVE' | 'MANUAL REVIEW' | 'DECLINE';
export type SecuritizationTranche = 'Senior' | 'Mezzanine' | 'Subordinated';

export interface UnderwritingResult {
  defaultProbability: number; // 0 to 1
  creditRiskScore: number; // 0 to 100
  decision: DecisionStatus;
  tranche: SecuritizationTranche;
  trancheGuidance: string;
  loanToIncomeRatio: number;
  reasonCodes: {
    code: string;
    severity: 'high' | 'moderate' | 'positive';
    text: string;
  }[];
}

export interface ClassificationModelRow {
  id: string;
  model: string;
  accuracy: number | null;
  precision: number | null;
  recall: number | null;
  f1: number;
  rocAuc: number;
  recommended?: boolean;
  note: string;
}

export interface ThresholdCurvePoint {
  threshold: number;
  precision: number;
  recall: number;
  f1: number;
}

export interface RegressionModelRow {
  id: string;
  model: string;
  r2: number;
  rmse: number;
  mae: number | null;
  recommended?: boolean;
}

export interface AuditStepRow {
  stepId: string;
  stage: string;
  operation: string;
  targetColumns: string;
  recordsImpacted: string;
  rowDelta: string;
  status: 'Verified' | 'Applied';
}

export interface UploadedDatasetBundle {
  fileName: string;
  uploadedAt: string;
  rawRows: number;
  cleanRows: number;
  cells: CohortCell[];
  customScoreBins: ScoreDistributionBin[];
  avgRiskScore: number;
  riskScoreSkew: number;
  auditSteps: AuditStepRow[];
}
