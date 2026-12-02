import {
  ApplicantProfile,
  AuditStepRow,
  ChannelFilter,
  ClassificationModelRow,
  PortfolioSnapshot,
  RegionFilter,
  RegressionModelRow,
  ThresholdCurvePoint,
  UnderwritingResult,
} from '../types/creditRisk';

export interface AuditResponse {
  sourceName: string;
  rawRows: number;
  cleanRows: number;
  auditSteps: AuditStepRow[];
  isCustomUpload: boolean;
}

export interface PredictionApiResponse extends UnderwritingResult {
  classifierModel?: string;
  regressorModel?: string;
}

export interface ValidationApiResponse {
  classificationModels: ClassificationModelRow[];
  regressionModels: RegressionModelRow[];
  thresholdCurve: ThresholdCurvePoint[];
  testSize: number;
  trainSize: number;
  defaultPrevalencePct: number;
}

export interface UploadDatasetResponse {
  snapshot: PortfolioSnapshot;
  audit: AuditResponse;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof payload?.error === 'string'
        ? payload.error
        : `API request failed (${response.status})`;
    throw new Error(message);
  }
  return payload as T;
}

export function fetchPortfolioSnapshot(
  region: RegionFilter,
  channel: ChannelFilter,
  signal?: AbortSignal
): Promise<PortfolioSnapshot> {
  const params = new URLSearchParams({ region, channel });
  return requestJson<PortfolioSnapshot>(`/api/portfolio?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export function predictApplicant(
  applicant: ApplicantProfile,
  cutoffThreshold: number,
  signal?: AbortSignal
): Promise<PredictionApiResponse> {
  return requestJson<PredictionApiResponse>('/api/predict', {
    method: 'POST',
    body: JSON.stringify({ applicant, cutoffThreshold }),
    signal,
  });
}

export function fetchValidationData(
  signal?: AbortSignal
): Promise<ValidationApiResponse> {
  return requestJson<ValidationApiResponse>('/api/validation', {
    method: 'GET',
    signal,
  });
}

export function fetchAuditData(signal?: AbortSignal): Promise<AuditResponse> {
  return requestJson<AuditResponse>('/api/audit', {
    method: 'GET',
    signal,
  });
}

export function uploadCsvToApi(
  fileName: string,
  csvText: string
): Promise<UploadDatasetResponse> {
  return requestJson<UploadDatasetResponse>('/api/upload-csv', {
    method: 'POST',
    body: JSON.stringify({ fileName, csvText }),
  });
}

export function resetDatasetOnApi(): Promise<UploadDatasetResponse> {
  return requestJson<UploadDatasetResponse>('/api/reset-dataset', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}
