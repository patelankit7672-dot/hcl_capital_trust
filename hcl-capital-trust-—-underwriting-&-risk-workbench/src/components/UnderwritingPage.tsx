import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import { CHANNELS, EMPLOYMENT_TYPES } from '../data/creditRiskData';
import {
  ApplicantProfile,
  ChannelName,
  EmploymentType,
  UnderwritingResult,
} from '../types/creditRisk';
import { predictApplicant } from '../utils/apiClient';
import {
  buildMemoPlainText,
  DEFAULT_APPLICANT,
  evaluateApplicant,
  formatInr,
  STRESS_TEST_APPLICANT,
} from '../utils/underwritingEngine';

export const UnderwritingPage: React.FC = () => {
  const [applicant, setApplicant] = useState<ApplicantProfile>(DEFAULT_APPLICANT);
  const [cutoffThreshold, setCutoffThreshold] = useState<number>(0.4);
  const [copiedMemo, setCopiedMemo] = useState<boolean>(false);
  const [caseRef] = useState<string>('HCL-UW-2026-0419');

  const fallbackResult = useMemo(
    () => evaluateApplicant(applicant, cutoffThreshold),
    [applicant, cutoffThreshold]
  );
  const [apiResult, setApiResult] = useState<UnderwritingResult | null>(null);
  const [modelSource, setModelSource] = useState<'api' | 'fallback'>('fallback');

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      predictApplicant(applicant, cutoffThreshold, controller.signal)
        .then((res) => {
          setApiResult(res);
          setModelSource('api');
        })
        .catch((err) => {
          if ((err as Error).name !== 'AbortError') {
            setModelSource('fallback');
          }
        });
    }, 120);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [applicant, cutoffThreshold]);

  const result = modelSource === 'api' && apiResult ? apiResult : fallbackResult;

  const updateField = <K extends keyof ApplicantProfile>(key: K, value: ApplicantProfile[K]) => {
    setApplicant((prev) => ({ ...prev, [key]: value }));
  };

  const handleLoadStressTest = () => {
    setApplicant(STRESS_TEST_APPLICANT);
  };

  const handleReset = () => {
    setApplicant(DEFAULT_APPLICANT);
    setCutoffThreshold(0.4);
  };

  const handleCopyMemo = async () => {
    try {
      await navigator.clipboard.writeText(
        buildMemoPlainText(caseRef, applicant, result, cutoffThreshold)
      );
      setCopiedMemo(true);
      setTimeout(() => setCopiedMemo(false), 1800);
    } catch {
      // Clipboard may be unavailable in restricted frames
    }
  };

  const probPct = result.defaultProbability * 100;
  const cutoffPct = cutoffThreshold * 100;

  const statusStyles =
    result.decision === 'APPROVE'
      ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
      : result.decision === 'MANUAL REVIEW'
        ? 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
        : 'bg-[#FEF2F2] text-[#B91C1C] border-[#FECACA]';

  const barFillColor =
    result.decision === 'APPROVE'
      ? 'bg-[#047857]'
      : result.decision === 'MANUAL REVIEW'
        ? 'bg-[#B45309]'
        : 'bg-[#B91C1C]';

  const trancheColor =
    result.tranche === 'Senior'
      ? 'text-[#047857]'
      : result.tranche === 'Mezzanine'
        ? 'text-[#B45309]'
        : 'text-[#B91C1C]';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,55fr)_minmax(0,45fr)] gap-4 items-start">
      {/* Left Column (55%): Applicant Profile Form */}
      <div className="space-y-4">
        {/* Form Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FFFFFF] border border-[#E2E8F0] rounded-md px-5 py-3.5">
          <div>
            <h2 className="text-[14px] font-semibold text-[#0F172A]">Applicant Profile</h2>
            <p className="text-[12px] text-[#64748B]">
              Modify borrower inputs to recalculate probability of default and tranche eligibility
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#64748B] hover:text-[#0F172A] cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Reset</span>
            </button>
            <span className="text-[#E2E8F0]" aria-hidden="true">
              |
            </span>
            <button
              type="button"
              onClick={handleLoadStressTest}
              className="text-[12px] font-medium text-[#B91C1C] hover:underline cursor-pointer whitespace-nowrap"
            >
              Load Stress-Test Case
            </button>
          </div>
        </div>

        {/* Section 1: Borrower Profile */}
        <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md p-5">
          <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B] pb-3 mb-4 border-b border-[#F1F5F9]">
            Borrower Profile
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="uw-age"
                className="block text-[12px] font-medium text-[#475569] mb-1.5"
              >
                Age (18–100)
              </label>
              <input
                id="uw-age"
                type="number"
                min={18}
                max={100}
                value={applicant.age}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isNaN(val)) updateField('age', val);
                }}
                className="w-full h-9 px-3 text-[13px] font-mono tabular-nums text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label
                htmlFor="uw-employment"
                className="block text-[12px] font-medium text-[#475569] mb-1.5"
              >
                Employment Type
              </label>
              <select
                id="uw-employment"
                value={applicant.employmentType}
                onChange={(e) => updateField('employmentType', e.target.value as EmploymentType)}
                className="w-full h-9 px-2.5 text-[13px] text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B] cursor-pointer"
              >
                {EMPLOYMENT_TYPES.map((emp) => (
                  <option key={emp} value={emp}>
                    {emp}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="uw-channel"
                className="block text-[12px] font-medium text-[#475569] mb-1.5"
              >
                Application Channel
              </label>
              <select
                id="uw-channel"
                value={applicant.channel}
                onChange={(e) => updateField('channel', e.target.value as ChannelName)}
                className="w-full h-9 px-2.5 text-[13px] text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B] cursor-pointer"
              >
                {CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>
                    {ch}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Section 2: Financials */}
        <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md p-5">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-[#F1F5F9]">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              Financials
            </div>
            <div className="text-[11px] text-[#64748B] font-mono tabular-nums">
              LTI Multiple: {result.loanToIncomeRatio.toFixed(2)}x
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="uw-income"
                className="block text-[12px] font-medium text-[#475569] mb-1.5"
              >
                Annual Income (INR)
              </label>
              <input
                id="uw-income"
                type="number"
                min={50000}
                step={25000}
                value={applicant.annualIncomeInr}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isNaN(val)) updateField('annualIncomeInr', Math.max(0, val));
                }}
                className="w-full h-9 px-3 text-[13px] font-mono tabular-nums text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B]"
              />
              <div className="mt-1 text-[11px] font-mono text-[#64748B] tabular-nums">
                {formatInr(applicant.annualIncomeInr)}
              </div>
            </div>

            <div>
              <label
                htmlFor="uw-loan"
                className="block text-[12px] font-medium text-[#475569] mb-1.5"
              >
                Loan Amount Requested (INR)
              </label>
              <input
                id="uw-loan"
                type="number"
                min={10000}
                step={10000}
                value={applicant.loanAmountInr}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isNaN(val)) updateField('loanAmountInr', Math.max(0, val));
                }}
                className="w-full h-9 px-3 text-[13px] font-mono tabular-nums text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B]"
              />
              <div className="mt-1 text-[11px] font-mono text-[#64748B] tabular-nums">
                {formatInr(applicant.loanAmountInr)}
              </div>
            </div>

            <div className="sm:col-span-2 pt-1">
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="uw-dti" className="text-[12px] font-medium text-[#475569]">
                  Debt-to-Income Ratio (0.01–0.90)
                </label>
                <input
                  type="number"
                  min={0.01}
                  max={0.9}
                  step={0.01}
                  aria-label="Debt-to-Income Ratio numeric value"
                  value={applicant.debtToIncomeRatio}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isNaN(val)) {
                      updateField('debtToIncomeRatio', Math.max(0.01, Math.min(0.9, val)));
                    }
                  }}
                  className="w-20 h-7 px-2 text-right text-[12px] font-mono tabular-nums text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B]"
                />
              </div>
              <input
                id="uw-dti"
                type="range"
                min={0.01}
                max={0.9}
                step={0.01}
                value={applicant.debtToIncomeRatio}
                onChange={(e) => updateField('debtToIncomeRatio', Number(e.target.value))}
                className="w-full h-1.5 bg-[#E2E8F0] rounded-sm cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-[#64748B] mt-1 tabular-nums">
                <span>0.01</span>
                <span>0.45 policy limit</span>
                <span>0.90</span>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Bureau History */}
        <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md p-5">
          <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B] pb-3 mb-4 border-b border-[#F1F5F9]">
            Bureau History
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="uw-credit-score"
                className="block text-[12px] font-medium text-[#475569] mb-1.5"
              >
                Credit Score (300–900)
              </label>
              <input
                id="uw-credit-score"
                type="number"
                min={300}
                max={900}
                value={applicant.creditScore}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isNaN(val)) updateField('creditScore', val);
                }}
                className="w-full h-9 px-3 text-[13px] font-mono tabular-nums text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div>
              <span className="block text-[12px] font-medium text-[#475569] mb-1.5">
                Previous Default
              </span>
              <div
                className="grid grid-cols-2 border border-[#E2E8F0] rounded-md overflow-hidden h-9"
                role="group"
                aria-label="Previous Default"
              >
                <button
                  type="button"
                  onClick={() => updateField('previousDefault', false)}
                  className={`text-[12px] font-medium cursor-pointer transition-colors duration-100 ${!applicant.previousDefault
                      ? 'bg-[#1E293B] text-[#FFFFFF]'
                      : 'bg-[#FFFFFF] text-[#475569] hover:bg-[#F8F9FA]'
                    }`}
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => updateField('previousDefault', true)}
                  className={`text-[12px] font-medium border-l border-[#E2E8F0] cursor-pointer transition-colors duration-100 ${applicant.previousDefault
                      ? 'bg-[#B91C1C] text-[#FFFFFF]'
                      : 'bg-[#FFFFFF] text-[#475569] hover:bg-[#F8F9FA]'
                    }`}
                >
                  Yes
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="uw-late-payments"
                className="block text-[12px] font-medium text-[#475569] mb-1.5"
              >
                Late Payments in 12m (0–5)
              </label>
              <select
                id="uw-late-payments"
                value={applicant.latePayments12m}
                onChange={(e) => updateField('latePayments12m', Number(e.target.value))}
                className="w-full h-9 px-2.5 text-[13px] font-mono tabular-nums text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B] cursor-pointer"
              >
                {[0, 1, 2, 3, 4, 5].map((count) => (
                  <option key={count} value={count}>
                    {count}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* Right Column (45%): Sticky Live Underwriting Memo */}
      <aside className="lg:sticky lg:top-[68px] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md divide-y divide-[#E2E8F0]">
        {/* Memo Header + Decision Status */}
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
                Live Underwriting Memo
              </div>
              <div className="mt-1 font-mono text-[12px] text-[#475569] tabular-nums">
                Ref {caseRef}
              </div>
            </div>
            <span
              className={`px-2.5 py-1 text-[11px] font-semibold tracking-wider uppercase border rounded-sm font-mono whitespace-nowrap ${statusStyles}`}
            >
              {result.decision}
            </span>
          </div>

          {/* Flat Horizontal Default Probability Bar with Policy Cutoff Marker */}
          <div className="mt-5">
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <span className="text-[12px] font-medium text-[#475569]">
                Predicted Default Probability
              </span>
              <span className="text-[22px] font-semibold font-mono tabular-nums text-[#0F172A]">
                {probPct.toFixed(1)}%
              </span>
            </div>

            {/* Horizontal Track */}
            <div className="relative pt-2 pb-4">
              <div className="h-3 w-full bg-[#F1F5F9] border border-[#E2E8F0] rounded-sm overflow-hidden">
                <div
                  className={`h-full ${barFillColor}`}
                  style={{ width: `${Math.min(100, Math.max(2, probPct))}%` }}
                />
              </div>

              {/* Policy Cutoff Vertical Marker */}
              <div
                className="absolute top-0 bottom-1 w-[2px] bg-[#0F172A]"
                style={{ left: `${cutoffPct}%` }}
                aria-hidden="true"
              >
                <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[10px] font-medium text-[#0F172A] tabular-nums">
                  Cutoff {cutoffThreshold.toFixed(2)}
                </div>
              </div>
            </div>

            {/* Adjustable Policy Cutoff Threshold Control */}
            <div className="mt-4 pt-3 border-t border-[#F1F5F9]">
              <div className="flex items-center justify-between text-[12px] mb-1.5">
                <label htmlFor="policy-cutoff-slider" className="font-medium text-[#475569]">
                  Policy Cutoff Threshold
                </label>
                <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                  t = {cutoffThreshold.toFixed(2)} ({cutoffPct.toFixed(0)}%)
                </span>
              </div>
              <input
                id="policy-cutoff-slider"
                type="range"
                min={0.1}
                max={0.9}
                step={0.01}
                value={cutoffThreshold}
                onChange={(e) => setCutoffThreshold(Number(e.target.value))}
                className="w-full h-1.5 bg-[#E2E8F0] rounded-sm cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-[#64748B] mt-1 tabular-nums">
                <span>0.10 (Strict)</span>
                <span>0.40 (Default)</span>
                <span>0.90 (Permissive)</span>
              </div>
            </div>
          </div>
        </div>

        {/* Securitization Indexing Box */}
        <div className="p-5 bg-[#F8F9FA]/60">
          <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B] mb-3">
            Securitization Indexing
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className="text-[11px] text-[#64748B] font-mono">credit_risk_score</div>
              <div className="mt-0.5 text-[20px] font-semibold font-mono tabular-nums text-[#0F172A]">
                {result.creditRiskScore.toFixed(2)}
                <span className="text-[12px] font-normal text-[#64748B]"> / 100</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#64748B]">Assigned Tranche</div>
              <div className={`mt-0.5 text-[20px] font-semibold ${trancheColor}`}>
                {result.tranche}
              </div>
            </div>
          </div>
          <p className="mt-2.5 text-[12px] text-[#475569] leading-relaxed">
            {result.trancheGuidance}
          </p>
        </div>

        {/* Reason Codes List */}
        <div className="p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              Reason Codes
            </div>
            <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
              {result.reasonCodes.length} factors
            </span>
          </div>

          <ul className="space-y-2.5">
            {result.reasonCodes.map((reason) => {
              const codeTone =
                reason.severity === 'high'
                  ? 'text-[#B91C1C]'
                  : reason.severity === 'moderate'
                    ? 'text-[#B45309]'
                    : 'text-[#047857]';
              return (
                <li
                  key={reason.code}
                  className="flex items-start gap-2.5 text-[12.5px] leading-snug text-[#0F172A]"
                >
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 mt-0.5 ${codeTone}`}
                  >
                    {reason.code}
                  </span>
                  <span>{reason.text}</span>
                </li>
              );
            })}
          </ul>

          <div className="mt-5 pt-4 border-t border-[#F1F5F9] flex items-center justify-between gap-3">
            <span className="text-[11px] text-[#64748B]">
              Model: Logistic Regression (Balanced) ·{' '}
              {modelSource === 'api' ? 'Live Python ML API' : 'Local Fallback'}
            </span>
            <button
              type="button"
              onClick={handleCopyMemo}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#FFFFFF] bg-[#1E293B] hover:bg-[#0F172A] rounded-md cursor-pointer whitespace-nowrap"
            >
              {copiedMemo ? (
                <>
                  <Check className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Memo Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Copy Memo</span>
                </>
              )}
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
