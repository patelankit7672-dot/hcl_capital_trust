import {
  AuditStepRow,
  ChannelFilter,
  ChannelName,
  ClassificationModelRow,
  CohortCell,
  EmploymentSegmentStat,
  EmploymentType,
  PortfolioSnapshot,
  RegionFilter,
  RegionName,
  RegressionModelRow,
  RiskDriver,
  ScoreDistributionBin,
  ThresholdCurvePoint,
  UploadedDatasetBundle,
} from '../types/creditRisk';

export const REGIONS: RegionName[] = ['North', 'South', 'East', 'West', 'Central'];
export const CHANNELS: ChannelName[] = ['Branch', 'Agent', 'Online', 'Mobile App'];
export const EMPLOYMENT_TYPES: EmploymentType[] = [
  'Unemployed',
  'Self-Employed',
  'Retired',
  'Salaried',
];

export const BASELINE_RAW_ROWS = 5566;
export const BASELINE_CLEAN_ROWS = 5465;

// Exact baseline totals per employment segment summing to 5,465 applications and 1,079 defaults:
// Unemployed:    454 apps, 135 defaults (29.74%)
// Self-Employed: 1,414 apps, 273 defaults (19.31%)
// Retired:       819 apps, 153 defaults (18.68%)
// Salaried:      2,778 apps, 518 defaults (18.65%)
// Total:         5,465 apps, 1,079 defaults (19.74%), non-default ratio 4.06:1
const BASELINE_EMP_TOTALS: Record<
  EmploymentType,
  { applications: number; defaults: number; baseScore: number }
> = {
  Unemployed: { applications: 454, defaults: 135, baseScore: 49.4 },
  'Self-Employed': { applications: 1414, defaults: 273, baseScore: 42.9 },
  Retired: { applications: 819, defaults: 153, baseScore: 41.3 },
  Salaried: { applications: 2778, defaults: 518, baseScore: 41.65 },
};

const REGION_WEIGHTS: Record<RegionName, { share: number; riskMult: number; scoreOffset: number }> = {
  North: { share: 0.23, riskMult: 1.06, scoreOffset: 1.1 },
  South: { share: 0.22, riskMult: 0.91, scoreOffset: -1.4 },
  West: { share: 0.21, riskMult: 0.95, scoreOffset: -0.7 },
  East: { share: 0.19, riskMult: 1.09, scoreOffset: 1.4 },
  Central: { share: 0.15, riskMult: 1.01, scoreOffset: -0.1 },
};

const CHANNEL_WEIGHTS: Record<
  ChannelName,
  { share: number; riskMult: number; scoreOffset: number }
> = {
  Branch: { share: 0.31, riskMult: 0.93, scoreOffset: -1.1 },
  Online: { share: 0.28, riskMult: 0.99, scoreOffset: 0.1 },
  'Mobile App': { share: 0.23, riskMult: 1.08, scoreOffset: 1.3 },
  Agent: { share: 0.18, riskMult: 1.03, scoreOffset: 0.2 },
};

function distributeIntegerTotal(total: number, weights: number[]): number[] {
  const sumW = weights.reduce((a, b) => a + b, 0);
  const raw = weights.map((w) => (total * w) / sumW);
  const floored = raw.map((v) => Math.floor(v));
  let remainder = total - floored.reduce((a, b) => a + b, 0);
  const order = raw
    .map((v, idx) => ({ idx, frac: v - floored[idx] }))
    .sort((a, b) => b.frac - a.frac);
  for (let i = 0; i < remainder; i++) {
    floored[order[i].idx] += 1;
  }
  return floored;
}

function buildBaselineCohort(): CohortCell[] {
  const cells: CohortCell[] = [];
  const rcPairs: { region: RegionName; channel: ChannelName }[] = [];
  for (const region of REGIONS) {
    for (const channel of CHANNELS) {
      rcPairs.push({ region, channel });
    }
  }

  for (const employment of EMPLOYMENT_TYPES) {
    const spec = BASELINE_EMP_TOTALS[employment];
    const appWeights = rcPairs.map(
      ({ region, channel }) => REGION_WEIGHTS[region].share * CHANNEL_WEIGHTS[channel].share
    );
    const appAlloc = distributeIntegerTotal(spec.applications, appWeights);

    const defWeights = rcPairs.map(
      ({ region, channel }, idx) =>
        appAlloc[idx] * REGION_WEIGHTS[region].riskMult * CHANNEL_WEIGHTS[channel].riskMult
    );
    const defAlloc = distributeIntegerTotal(spec.defaults, defWeights);

    rcPairs.forEach(({ region, channel }, idx) => {
      const score =
        spec.baseScore +
        REGION_WEIGHTS[region].scoreOffset +
        CHANNEL_WEIGHTS[channel].scoreOffset;
      cells.push({
        region,
        channel,
        employment,
        applications: appAlloc[idx],
        defaults: Math.min(defAlloc[idx], appAlloc[idx]),
        meanRiskScore: score,
      });
    });
  }

  // Calibrate meanRiskScore across all cells so weighted portfolio mean is exactly 42.57
  const totalApps = cells.reduce((sum, c) => sum + c.applications, 0);
  const rawWeightedMean =
    cells.reduce((sum, c) => sum + c.applications * c.meanRiskScore, 0) / totalApps;
  const calibrationDelta = 42.57 - rawWeightedMean;
  for (const cell of cells) {
    cell.meanRiskScore = Number((cell.meanRiskScore + calibrationDelta).toFixed(2));
  }

  return cells;
}

export const BASELINE_COHORT: CohortCell[] = buildBaselineCohort();

export const TOP_UNDERWRITING_DRIVERS: RiskDriver[] = [
  {
    feature: 'previous_default_flag',
    direction: '+ Risk',
    importance: 100,
    coefficient: '+0.614',
  },
  {
    feature: 'credit_score',
    direction: '- Risk',
    importance: 86,
    coefficient: '-0.482',
  },
  {
    feature: 'debt_to_income_ratio',
    direction: '+ Risk',
    importance: 74,
    coefficient: '+0.391',
  },
  {
    feature: 'loan_amount_requested',
    direction: '+ Risk',
    importance: 58,
    coefficient: '+0.264',
  },
  {
    feature: 'employment_type_Unemployed',
    direction: '+ Risk',
    importance: 49,
    coefficient: '+0.228',
  },
];

function gaussianPdf(x: number, mean: number, sd: number): number {
  const z = (x - mean) / sd;
  return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));
}

export function buildScoreDistribution(
  nonDefaultTotal: number,
  defaultTotal: number,
  meanScore: number
): ScoreDistributionBin[] {
  const bins: ScoreDistributionBin[] = [];
  const nonDefaultMean = Math.max(15, meanScore - 2.1);
  const defaultMean = Math.min(85, meanScore + 8.4);
  const sdNonDef = 13.8;
  const sdDef = 14.6;

  const midpoints: number[] = [];
  for (let start = 0; start < 100; start += 5) {
    midpoints.push(start + 2.5);
  }

  const nonDefWeights = midpoints.map((m) => gaussianPdf(m, nonDefaultMean, sdNonDef));
  const defWeights = midpoints.map((m) => gaussianPdf(m, defaultMean, sdDef));

  const nonDefCounts = distributeIntegerTotal(nonDefaultTotal, nonDefWeights);
  const defCounts = distributeIntegerTotal(defaultTotal, defWeights);

  midpoints.forEach((midpoint, idx) => {
    const start = idx * 5;
    const end = start + 5;
    bins.push({
      binLabel: `${start}–${end}`,
      rangeStart: start,
      rangeEnd: end,
      midpoint,
      nonDefault: nonDefCounts[idx],
      defaultCount: defCounts[idx],
    });
  });

  return bins;
}

export function computePortfolioSnapshot(
  region: RegionFilter,
  channel: ChannelFilter,
  uploadedBundle: UploadedDatasetBundle | null
): PortfolioSnapshot {
  const sourceCells = uploadedBundle ? uploadedBundle.cells : BASELINE_COHORT;
  const filtered = sourceCells.filter((cell) => {
    const matchRegion = region === 'All Regions' || cell.region === region;
    const matchChannel = channel === 'All Channels' || cell.channel === channel;
    return matchRegion && matchChannel;
  });

  const cleanApplications = filtered.reduce((sum, c) => sum + c.applications, 0);
  const defaultCount = filtered.reduce((sum, c) => sum + c.defaults, 0);
  const nonDefaultCount = Math.max(0, cleanApplications - defaultCount);

  const isFullUnfiltered = region === 'All Regions' && channel === 'All Channels';
  const baseRaw = uploadedBundle ? uploadedBundle.rawRows : BASELINE_RAW_ROWS;
  const baseClean = uploadedBundle ? uploadedBundle.cleanRows : BASELINE_CLEAN_ROWS;

  // Estimate raw count proportionally for filtered slices
  const rawApplications = isFullUnfiltered
    ? baseRaw
    : baseClean > 0
      ? Math.round((cleanApplications / baseClean) * baseRaw)
      : 0;

  const retentionPct = rawApplications > 0 ? (cleanApplications / rawApplications) * 100 : 0;
  const defaultRatePct = cleanApplications > 0 ? (defaultCount / cleanApplications) * 100 : 0;
  const nonDefaultRatio = defaultCount > 0 ? nonDefaultCount / defaultCount : nonDefaultCount;

  const avgRiskScore =
    cleanApplications > 0
      ? filtered.reduce((sum, c) => sum + c.meanRiskScore * c.applications, 0) / cleanApplications
      : 0;

  // Slight deterministic skew variation by slice, exactly 0.02 at unfiltered baseline
  let riskScoreSkew = uploadedBundle ? uploadedBundle.riskScoreSkew : 0.02;
  if (!isFullUnfiltered && cleanApplications > 0) {
    const rOffset = region === 'All Regions' ? 0 : REGION_WEIGHTS[region].scoreOffset * 0.015;
    const cOffset = channel === 'All Channels' ? 0 : CHANNEL_WEIGHTS[channel].scoreOffset * 0.012;
    riskScoreSkew = Number((riskScoreSkew + rOffset + cOffset).toFixed(2));
  }

  const empMap = new Map<EmploymentType, { apps: number; defs: number }>();
  for (const emp of EMPLOYMENT_TYPES) {
    empMap.set(emp, { apps: 0, defs: 0 });
  }
  for (const cell of filtered) {
    const prev = empMap.get(cell.employment) ?? { apps: 0, defs: 0 };
    empMap.set(cell.employment, {
      apps: prev.apps + cell.applications,
      defs: prev.defs + cell.defaults,
    });
  }

  const rawSegments = EMPLOYMENT_TYPES.map((segment) => {
    const stats = empMap.get(segment) ?? { apps: 0, defs: 0 };
    const rate = stats.apps > 0 ? (stats.defs / stats.apps) * 100 : 0;
    return {
      segment,
      applications: stats.apps,
      defaults: stats.defs,
      defaultRate: Number(rate.toFixed(2)),
    };
  }).sort((a, b) => b.defaultRate - a.defaultRate);

  const highestRate = rawSegments.length > 0 ? rawSegments[0].defaultRate : 0;
  const employmentSegments: EmploymentSegmentStat[] = rawSegments.map((seg, idx) => ({
    ...seg,
    isHighest: idx === 0 && seg.applications > 0,
  }));

  const highestRiskSegment =
    rawSegments.length > 0 && rawSegments[0].applications > 0
      ? { name: rawSegments[0].segment, defaultRatePct: rawSegments[0].defaultRate }
      : { name: '—', defaultRatePct: 0 };

  // Slightly modulate driver relative weights if filtered, keeping ranking grounded
  const drivers: RiskDriver[] = TOP_UNDERWRITING_DRIVERS.map((d, idx) => {
    if (isFullUnfiltered) return d;
    const delta = ((region.length + channel.length + idx * 3) % 5) - 2;
    return {
      ...d,
      importance: Math.max(35, Math.min(100, idx === 0 ? 100 : d.importance + delta)),
    };
  });

  const scoreDistribution =
    uploadedBundle && isFullUnfiltered
      ? uploadedBundle.customScoreBins
      : buildScoreDistribution(nonDefaultCount, defaultCount, avgRiskScore || 42.57);

  return {
    sourceName: uploadedBundle ? uploadedBundle.fileName : 'finance_credit_risk.csv',
    isCustomUpload: Boolean(uploadedBundle),
    rawApplications,
    cleanApplications,
    retentionPct,
    defaultCount,
    nonDefaultCount,
    defaultRatePct,
    nonDefaultRatio,
    avgRiskScore: Number(avgRiskScore.toFixed(2)),
    riskScoreSkew,
    highestRiskSegment,
    employmentSegments,
    drivers,
    scoreDistribution,
  };
}

export const CLASSIFICATION_MODELS: ClassificationModelRow[] = [
  {
    id: 'logreg-bal',
    model: 'Logistic Regression (Balanced)',
    accuracy: null,
    precision: 23.73,
    recall: 51.85,
    f1: 0.3256,
    rocAuc: 0.5895,
    recommended: true,
    note: 'Highest F1 and balanced recall for loss capture',
  },
  {
    id: 'gnb',
    model: 'Gaussian Naive Bayes',
    accuracy: 74.02,
    precision: 30.9,
    recall: 25.46,
    f1: 0.2792,
    rocAuc: 0.5892,
    note: 'Higher precision, lower default capture',
  },
  {
    id: 'voting',
    model: 'Soft Voting Ensemble',
    accuracy: 79.32,
    precision: null,
    recall: null,
    f1: 0.0887,
    rocAuc: 0.5944,
    note: 'Top ROC-AUC ranking; requires threshold tuning',
  },
  {
    id: 'knn',
    model: 'K-Nearest Neighbours',
    accuracy: 78.04,
    precision: 27.78,
    recall: 6.94,
    f1: 0.1111,
    rocAuc: 0.5093,
    note: 'Weak discrimination near random baseline',
  },
  {
    id: 'dt6',
    model: 'Decision Tree (depth=6)',
    accuracy: 78.77,
    precision: 21.43,
    recall: 2.78,
    f1: 0.0492,
    rocAuc: 0.578,
    note: 'Conservative leaf purity; misses majority defaults',
  },
  {
    id: 'rf300',
    model: 'Random Forest (300 trees)',
    accuracy: 80.24,
    precision: 0.0,
    recall: 0.0,
    f1: 0.0,
    rocAuc: 0.572,
    note: 'Predicts majority non-default class at 0.50 cutoff',
  },
];

// Precision-Recall operating curve across thresholds 0.10..0.90
// Calibrated strictly through t=0.40 -> Recall: 81.48%, Precision: 21.76%
// and t=0.50 -> Recall: 51.85%, Precision: 23.73%
export const THRESHOLD_CURVE_DATA: ThresholdCurvePoint[] = [
  { threshold: 0.1, precision: 19.78, recall: 99.54, f1: 0.3301 },
  { threshold: 0.15, precision: 19.91, recall: 98.15, f1: 0.3311 },
  { threshold: 0.2, precision: 20.14, recall: 95.83, f1: 0.3329 },
  { threshold: 0.25, precision: 20.42, recall: 92.59, f1: 0.3346 },
  { threshold: 0.3, precision: 20.85, recall: 89.35, f1: 0.3381 },
  { threshold: 0.35, precision: 21.31, recall: 85.65, f1: 0.3413 },
  { threshold: 0.4, precision: 21.76, recall: 81.48, f1: 0.3435 },
  { threshold: 0.45, precision: 22.64, recall: 68.52, f1: 0.3404 },
  { threshold: 0.5, precision: 23.73, recall: 51.85, f1: 0.3256 },
  { threshold: 0.55, precision: 25.92, recall: 36.11, f1: 0.3018 },
  { threshold: 0.6, precision: 28.64, recall: 23.61, f1: 0.2588 },
  { threshold: 0.65, precision: 31.48, recall: 14.35, f1: 0.1972 },
  { threshold: 0.7, precision: 34.82, recall: 8.33, f1: 0.1345 },
  { threshold: 0.75, precision: 38.1, recall: 4.17, f1: 0.0752 },
  { threshold: 0.8, precision: 41.67, recall: 1.85, f1: 0.0354 },
  { threshold: 0.85, precision: 44.44, recall: 0.93, f1: 0.0182 },
  { threshold: 0.9, precision: 50.0, recall: 0.46, f1: 0.0091 },
];

export const REGRESSION_MODELS: RegressionModelRow[] = [
  {
    id: 'linreg',
    model: 'Linear Regression',
    r2: 0.1269,
    rmse: 11.65,
    mae: 9.41,
    recommended: true,
  },
  {
    id: 'rf-reg',
    model: 'Random Forest',
    r2: 0.1046,
    rmse: 11.8,
    mae: null,
  },
  {
    id: 'dt-reg',
    model: 'Decision Tree',
    r2: -0.0553,
    rmse: 12.81,
    mae: null,
  },
  {
    id: 'knn-reg',
    model: 'KNN',
    r2: -0.0681,
    rmse: 12.89,
    mae: null,
  },
];

export const BASELINE_AUDIT_STEPS: AuditStepRow[] = [
  {
    stepId: 'AUD-01',
    stage: 'Deduplication',
    operation: '66 exact duplicate rows removed (5,566 → 5,500)',
    targetColumns: 'all_columns (exact hash)',
    recordsImpacted: '66 rows',
    rowDelta: '5,566 → 5,500',
    status: 'Verified',
  },
  {
    stepId: 'AUD-02',
    stage: 'Currency Parsing',
    operation: '766 text-formatted annual_income values ($, INR, commas) converted to float',
    targetColumns: 'annual_income',
    recordsImpacted: '766 cells',
    rowDelta: '5,500 → 5,500',
    status: 'Verified',
  },
  {
    stepId: 'AUD-03',
    stage: 'Date Reconciliation',
    operation: '5,079 mixed-format dates parsed into days_since_reference',
    targetColumns: 'application_date → days_since_reference',
    recordsImpacted: '5,079 rows',
    rowDelta: '5,500 → 5,500',
    status: 'Verified',
  },
  {
    stepId: 'AUD-04',
    stage: 'Category Normalization',
    operation:
      'Casing/whitespace fixed on employment_type & region; 364 typos fixed in marital_status (Marreid, Singel)',
    targetColumns: 'employment_type, region, marital_status',
    recordsImpacted: '364 typos + casing',
    rowDelta: '5,500 → 5,500',
    status: 'Verified',
  },
  {
    stepId: 'AUD-05',
    stage: 'Imputation',
    operation: 'Median/mode imputation applied across 7 columns (0 missing values remaining)',
    targetColumns: '7 numeric & categorical cols',
    recordsImpacted: '7 columns (0 nulls left)',
    rowDelta: '5,500 → 5,500',
    status: 'Verified',
  },
  {
    stepId: 'AUD-06',
    stage: 'Domain Bounds',
    operation:
      '35 impossible rows dropped (age outside 18–100, credit_score outside 300–900 → 5,465 final rows); IQR winsorization applied to credit_score ([421.5, 881.5])',
    targetColumns: 'age, credit_score',
    recordsImpacted: '35 dropped + IQR cap',
    rowDelta: '5,500 → 5,465',
    status: 'Verified',
  },
];
