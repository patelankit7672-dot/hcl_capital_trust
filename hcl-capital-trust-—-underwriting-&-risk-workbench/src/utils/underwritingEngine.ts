import {
  ApplicantProfile,
  DecisionStatus,
  SecuritizationTranche,
  UnderwritingResult,
} from '../types/creditRisk';

export const DEFAULT_APPLICANT: ApplicantProfile = {
  age: 34,
  employmentType: 'Salaried',
  channel: 'Online',
  annualIncomeInr: 1250000,
  loanAmountInr: 420000,
  debtToIncomeRatio: 0.31,
  creditScore: 718,
  previousDefault: false,
  latePayments12m: 0,
};

export const STRESS_TEST_APPLICANT: ApplicantProfile = {
  age: 29,
  employmentType: 'Unemployed',
  channel: 'Mobile App',
  annualIncomeInr: 280000,
  loanAmountInr: 950000,
  debtToIncomeRatio: 0.85,
  creditScore: 320,
  previousDefault: true,
  latePayments12m: 5,
};

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

export function evaluateApplicant(
  applicant: ApplicantProfile,
  cutoffThreshold: number
): UnderwritingResult {
  const safeIncome = Math.max(1, applicant.annualIncomeInr);
  const loanToIncomeRatio = applicant.loanAmountInr / safeIncome;

  // Calibrated Logistic Regression (Balanced) log-odds approximation
  // Aligned with Top Underwriting Drivers:
  // 1. previous_default_flag (+ Risk)
  // 2. credit_score (- Risk)
  // 3. debt_to_income_ratio (+ Risk)
  // 4. loan_amount_requested (+ Risk)
  // 5. employment_type_Unemployed (+ Risk)
  let logit = -1.18;

  // Bureau score effect (centered at 650, clamped to domain 300-900)
  const clampedScore = Math.max(300, Math.min(900, applicant.creditScore));
  logit += ((650 - clampedScore) / 100) * 0.48;

  // DTI effect (centered at 0.35)
  const clampedDti = Math.max(0.01, Math.min(0.95, applicant.debtToIncomeRatio));
  logit += (clampedDti - 0.35) * 2.15;

  // Prior default flag
  if (applicant.previousDefault) {
    logit += 1.08;
  }

  // Late payments in trailing 12m
  logit += Math.max(0, Math.min(5, applicant.latePayments12m)) * 0.24;

  // Employment segment risk differential (Unemployed 29.74% vs Salaried 18.65%)
  if (applicant.employmentType === 'Unemployed') {
    logit += 0.62;
  } else if (applicant.employmentType === 'Self-Employed') {
    logit += 0.08;
  } else if (applicant.employmentType === 'Retired') {
    logit += 0.02;
  }

  // Loan size & LTI exposure
  const loanMillions = applicant.loanAmountInr / 1_000_000;
  logit += Math.min(2.5, loanMillions) * 0.14;
  if (loanToIncomeRatio > 1.2) {
    logit += Math.min(1.0, (loanToIncomeRatio - 1.2) * 0.22);
  }

  // Subtle channel & age adjustments
  if (applicant.channel === 'Mobile App') logit += 0.08;
  else if (applicant.channel === 'Branch') logit -= 0.07;

  if (applicant.age < 24) logit += 0.14;
  else if (applicant.age >= 45 && applicant.age <= 65) logit -= 0.08;

  const defaultProbability = Math.max(0.02, Math.min(0.97, sigmoid(logit)));

  // Continuous credit_risk_score (0–100 scale, portfolio mean ~42.57)
  let riskScore = 41.2;
  riskScore += ((660 - clampedScore) / 100) * 8.4;
  riskScore += (clampedDti - 0.36) * 24.0;
  if (applicant.previousDefault) riskScore += 14.5;
  riskScore += Math.max(0, Math.min(5, applicant.latePayments12m)) * 3.1;
  if (applicant.employmentType === 'Unemployed') riskScore += 8.6;
  else if (applicant.employmentType === 'Self-Employed') riskScore += 1.4;
  else if (applicant.employmentType === 'Retired') riskScore -= 0.4;
  riskScore += Math.min(2.5, loanMillions) * 2.1;
  if (loanToIncomeRatio > 1.0) {
    riskScore += Math.min(8, (loanToIncomeRatio - 1.0) * 3.5);
  }

  const creditRiskScore = Number(Math.max(4.0, Math.min(98.5, riskScore)).toFixed(2));

  // Decision logic against policy cutoff threshold
  const reviewFloor = Math.max(0.05, cutoffThreshold - 0.12);
  let decision: DecisionStatus;
  if (defaultProbability >= cutoffThreshold) {
    decision = 'DECLINE';
  } else if (
    defaultProbability >= reviewFloor ||
    (applicant.previousDefault && applicant.debtToIncomeRatio >= 0.45)
  ) {
    decision = 'MANUAL REVIEW';
  } else {
    decision = 'APPROVE';
  }

  // Securitization tranche assignment
  let tranche: SecuritizationTranche;
  let trancheGuidance: string;
  if (creditRiskScore < 38) {
    tranche = 'Senior';
    trancheGuidance = 'Eligible for AAA/AA prime warehouse pool (risk score < 38.0).';
  } else if (creditRiskScore <= 60) {
    tranche = 'Mezzanine';
    trancheGuidance = 'Eligible for BBB/BB mezzanine strip with standard subordination (38.0–60.0).';
  } else {
    tranche = 'Subordinated';
    trancheGuidance = 'Restricted to first-loss equity / retained balance sheet (> 60.0).';
  }

  // Build 3-4 concise auditable reason codes ordered by severity
  const reasons: { code: string; severity: 'high' | 'moderate' | 'positive'; text: string }[] = [];

  if (applicant.previousDefault) {
    reasons.push({
      code: 'RC-01',
      severity: 'high',
      text: 'Prior default flag active on bureau file (top historical loss predictor).',
    });
  }

  if (applicant.debtToIncomeRatio > 0.45) {
    reasons.push({
      code: 'RC-02',
      severity: 'high',
      text: `DTI ratio (${applicant.debtToIncomeRatio.toFixed(2)}) exceeds 0.45 institutional policy guideline.`,
    });
  } else if (applicant.debtToIncomeRatio > 0.35) {
    reasons.push({
      code: 'RC-02',
      severity: 'moderate',
      text: `DTI ratio (${applicant.debtToIncomeRatio.toFixed(2)}) sits in elevated 0.35–0.45 watch band.`,
    });
  }

  if (applicant.creditScore < 580) {
    reasons.push({
      code: 'RC-03',
      severity: 'high',
      text: `Bureau score (${applicant.creditScore}) falls below 580 subprime floor.`,
    });
  } else if (applicant.creditScore < 660) {
    reasons.push({
      code: 'RC-03',
      severity: 'moderate',
      text: `Bureau score (${applicant.creditScore}) is below 660 prime underwriting benchmark.`,
    });
  }

  if (applicant.employmentType === 'Unemployed') {
    reasons.push({
      code: 'RC-04',
      severity: 'high',
      text: 'Unemployed segment carries 29.74% portfolio default rate (+10.0pp vs. portfolio avg).',
    });
  }

  if (applicant.latePayments12m >= 3) {
    reasons.push({
      code: 'RC-05',
      severity: 'high',
      text: `${applicant.latePayments12m} late payments recorded in trailing 12 months (policy cap: 2).`,
    });
  } else if (applicant.latePayments12m >= 1) {
    reasons.push({
      code: 'RC-05',
      severity: 'moderate',
      text: `${applicant.latePayments12m} delinquent payment event${applicant.latePayments12m > 1 ? 's' : ''} in trailing 12 months.`,
    });
  }

  if (loanToIncomeRatio > 1.5) {
    reasons.push({
      code: 'RC-06',
      severity: 'moderate',
      text: `Requested principal is ${loanToIncomeRatio.toFixed(2)}x annual income (above 1.50x standard multiple).`,
    });
  }

  // Add positive mitigating factors if fewer than 3 reason codes exist
  if (reasons.length < 3 && !applicant.previousDefault) {
    reasons.push({
      code: 'MIT-01',
      severity: 'positive',
      text: 'No prior default record on credit bureau history.',
    });
  }
  if (reasons.length < 3 && applicant.creditScore >= 700) {
    reasons.push({
      code: 'MIT-02',
      severity: 'positive',
      text: `Strong bureau score (${applicant.creditScore}) within prime approval band.`,
    });
  }
  if (reasons.length < 3 && applicant.debtToIncomeRatio <= 0.35) {
    reasons.push({
      code: 'MIT-03',
      severity: 'positive',
      text: `Conservative DTI ratio (${applicant.debtToIncomeRatio.toFixed(2)}) supports debt service capacity.`,
    });
  }
  if (reasons.length < 3 && applicant.latePayments12m === 0) {
    reasons.push({
      code: 'MIT-04',
      severity: 'positive',
      text: 'Clean 12-month payment history with zero recorded delinquencies.',
    });
  }

  return {
    defaultProbability,
    creditRiskScore,
    decision,
    tranche,
    trancheGuidance,
    loanToIncomeRatio,
    reasonCodes: reasons.slice(0, 4),
  };
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function buildMemoPlainText(
  caseId: string,
  applicant: ApplicantProfile,
  result: UnderwritingResult,
  cutoffThreshold: number
): string {
  const lines = [
    `HCL CAPITAL TRUST — UNDERWRITING DECISION MEMO`,
    `Case Ref: ${caseId} | Timestamp: ${new Date().toISOString()}`,
    `------------------------------------------------------------`,
    `DECISION:             ${result.decision}`,
    `Default Probability:  ${(result.defaultProbability * 100).toFixed(2)}% (Policy Cutoff: ${(cutoffThreshold * 100).toFixed(0)}%)`,
    `Credit Risk Score:    ${result.creditRiskScore.toFixed(2)} / 100`,
    `Securitization Tier:  ${result.tranche}`,
    `------------------------------------------------------------`,
    `BORROWER SUMMARY`,
    `Age: ${applicant.age} | Employment: ${applicant.employmentType} | Channel: ${applicant.channel}`,
    `Annual Income: ${formatInr(applicant.annualIncomeInr)} | Requested Loan: ${formatInr(applicant.loanAmountInr)}`,
    `DTI Ratio: ${applicant.debtToIncomeRatio.toFixed(2)} | Credit Score: ${applicant.creditScore}`,
    `Prior Default: ${applicant.previousDefault ? 'Yes' : 'No'} | Late Payments (12m): ${applicant.latePayments12m}`,
    `------------------------------------------------------------`,
    `AUDIT REASON CODES`,
    ...result.reasonCodes.map((r) => `- [${r.code}] ${r.text}`),
  ];
  return lines.join('\n');
}
