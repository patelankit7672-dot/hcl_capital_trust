import React from 'react';
import { Download } from 'lucide-react';
import { AuditStepRow } from '../types/creditRisk';
import { exportAuditStepsToCsv } from '../utils/csvProcessor';

interface DataAuditPageProps {
  sourceName: string;
  rawRows: number;
  cleanRows: number;
  auditSteps: AuditStepRow[];
  isCustomUpload: boolean;
}

export const DataAuditPage: React.FC<DataAuditPageProps> = ({
  sourceName,
  rawRows,
  cleanRows,
  auditSteps,
  isCustomUpload,
}) => {
  const droppedRows = Math.max(0, rawRows - cleanRows);
  const retentionPct = rawRows > 0 ? (cleanRows / rawRows) * 100 : 0;

  return (
    <div className="space-y-4">
      {/* Compact Reconciliation Summary Strip */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
          <div className="p-4">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              Source Ledger
            </div>
            <div
              className="mt-1 text-[14px] font-mono font-semibold text-[#0F172A] truncate"
              title={sourceName}
            >
              {sourceName}
            </div>
            <div className="mt-0.5 text-[11px] text-[#64748B]">
              {isCustomUpload ? 'Uploaded CSV intake' : 'Production snapshot'}
            </div>
          </div>

          <div className="p-4">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              Raw Records Ingested
            </div>
            <div className="mt-1 text-[18px] font-mono font-semibold text-[#0F172A] tabular-nums">
              {rawRows.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-[#64748B]">Pre-validation count</div>
          </div>

          <div className="p-4 border-t lg:border-t-0 border-[#E2E8F0]">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              Records Excluded
            </div>
            <div className="mt-1 text-[18px] font-mono font-semibold text-[#B91C1C] tabular-nums">
              {droppedRows.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-[#64748B]">Duplicates + domain violations</div>
          </div>

          <div className="p-4 border-t lg:border-t-0 border-[#E2E8F0]">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              Clean Reconciled Rows
            </div>
            <div className="mt-1 text-[18px] font-mono font-semibold text-[#047857] tabular-nums">
              {cleanRows.toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] font-mono text-[#64748B] tabular-nums">
              {retentionPct.toFixed(2)}% retention · 0 nulls
            </div>
          </div>
        </div>
      </section>

      {/* Structured Reconciliation Ledger Table */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold text-[#0F172A]">
              Data Reconciliation &amp; QA Audit Log
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Deterministic preprocessing pipeline applied to{' '}
              <span className="font-mono text-[#0F172A]">{sourceName}</span> prior to model scoring
            </p>
          </div>

          <button
            type="button"
            onClick={() => exportAuditStepsToCsv(sourceName, auditSteps)}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#FFFFFF] bg-[#1E293B] hover:bg-[#0F172A] rounded-md cursor-pointer whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Export Audit CSV</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F9FA] border-b border-[#E2E8F0] text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">Step</th>
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">Stage</th>
                <th className="py-2.5 px-4 font-medium">Reconciliation Detail</th>
                <th className="py-2.5 px-4 font-medium whitespace-nowrap">Target Fields</th>
                <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">
                  Records Impacted
                </th>
                <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">
                  Row Transition
                </th>
                <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-[12.5px]">
              {auditSteps.map((step) => (
                <tr key={step.stepId} className="hover:bg-[#F8F9FA]">
                  <td className="py-3 px-4 font-mono text-[12px] text-[#64748B] whitespace-nowrap tabular-nums">
                    {step.stepId}
                  </td>
                  <td className="py-3 px-4 font-semibold text-[#0F172A] whitespace-nowrap">
                    {step.stage}
                  </td>
                  <td className="py-3 px-4 text-[#0F172A] leading-relaxed min-w-[280px]">
                    {step.operation}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11.5px] text-[#475569] whitespace-nowrap">
                    {step.targetColumns}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[12px] text-[#0F172A] whitespace-nowrap tabular-nums">
                    {step.recordsImpacted}
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-[12px] text-[#475569] whitespace-nowrap tabular-nums">
                    {step.rowDelta}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <span className="font-mono text-[11.5px] font-medium text-[#047857]">
                      {step.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
