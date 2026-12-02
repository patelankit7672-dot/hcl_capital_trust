import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CLASSIFICATION_MODELS,
  REGRESSION_MODELS,
  THRESHOLD_CURVE_DATA,
} from '../data/creditRiskData';
import {
  ClassificationModelRow,
  RegressionModelRow,
  ThresholdCurvePoint,
} from '../types/creditRisk';
import { fetchValidationData } from '../utils/apiClient';

type ClfSortKey = 'model' | 'accuracy' | 'precision' | 'recall' | 'f1' | 'rocAuc';
type RegSortKey = 'model' | 'r2' | 'rmse' | 'mae';
type SortDir = 'asc' | 'desc';

function compareNullableNumbers(a: number | null, b: number | null, dir: SortDir): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return dir === 'asc' ? a - b : b - a;
}

export const ModelValidationPage: React.FC = () => {
  const [clfSortKey, setClfSortKey] = useState<ClfSortKey>('f1');
  const [clfSortDir, setClfSortDir] = useState<SortDir>('desc');

  const [regSortKey, setRegSortKey] = useState<RegSortKey>('r2');
  const [regSortDir, setRegSortDir] = useState<SortDir>('desc');

  const [selectedThreshold, setSelectedThreshold] = useState<number>(0.4);
  const [classificationModels, setClassificationModels] =
    useState<ClassificationModelRow[]>(CLASSIFICATION_MODELS);
  const [regressionModels, setRegressionModels] =
    useState<RegressionModelRow[]>(REGRESSION_MODELS);
  const [thresholdCurve, setThresholdCurve] =
    useState<ThresholdCurvePoint[]>(THRESHOLD_CURVE_DATA);
  const [defaultPrevalencePct, setDefaultPrevalencePct] = useState<number>(19.74);

  useEffect(() => {
    const controller = new AbortController();
    fetchValidationData(controller.signal)
      .then((res) => {
        if (res.classificationModels?.length) {
          setClassificationModels(res.classificationModels);
        }
        if (res.regressionModels?.length) {
          setRegressionModels(res.regressionModels);
        }
        if (res.thresholdCurve?.length) {
          setThresholdCurve(res.thresholdCurve);
        }
        if (typeof res.defaultPrevalencePct === 'number') {
          setDefaultPrevalencePct(res.defaultPrevalencePct);
        }
      })
      .catch(() => {
        // Keep baseline validation metrics if backend is offline
      });
    return () => controller.abort();
  }, []);

  const sortedClassification = useMemo(() => {
    const copy = [...classificationModels];
    copy.sort((a, b) => {
      if (clfSortKey === 'model') {
        return clfSortDir === 'asc'
          ? a.model.localeCompare(b.model)
          : b.model.localeCompare(a.model);
      }
      return compareNullableNumbers(a[clfSortKey], b[clfSortKey], clfSortDir);
    });
    return copy;
  }, [classificationModels, clfSortKey, clfSortDir]);

  const sortedRegression = useMemo(() => {
    const copy = [...regressionModels];
    copy.sort((a, b) => {
      if (regSortKey === 'model') {
        return regSortDir === 'asc'
          ? a.model.localeCompare(b.model)
          : b.model.localeCompare(a.model);
      }
      return compareNullableNumbers(a[regSortKey], b[regSortKey], regSortDir);
    });
    return copy;
  }, [regressionModels, regSortKey, regSortDir]);

  const activeThresholdPoint = useMemo(() => {
    return (
      thresholdCurve.find((pt) => Math.abs(pt.threshold - selectedThreshold) < 0.001) ??
      thresholdCurve[Math.min(6, Math.max(0, thresholdCurve.length - 1))]
    );
  }, [thresholdCurve, selectedThreshold]);

  const baselinePolicyPoint = useMemo(() => {
    return (
      thresholdCurve.find((pt) => Math.abs(pt.threshold - 0.4) < 0.001) ??
      activeThresholdPoint
    );
  }, [thresholdCurve, activeThresholdPoint]);

  const toggleClfSort = (key: ClfSortKey) => {
    if (clfSortKey === key) {
      setClfSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setClfSortKey(key);
      setClfSortDir(key === 'model' ? 'asc' : 'desc');
    }
  };

  const toggleRegSort = (key: RegSortKey) => {
    if (regSortKey === key) {
      setRegSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setRegSortKey(key);
      setRegSortDir(key === 'rmse' || key === 'mae' || key === 'model' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (isActive: boolean, dir: SortDir) => {
    if (!isActive) return <ArrowUpDown className="w-3 h-3 text-[#94A3B8]" strokeWidth={1.5} />;
    return dir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#0F172A]" strokeWidth={1.75} />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#0F172A]" strokeWidth={1.75} />
    );
  };

  const formatPct = (val: number | null) => (val === null ? '—' : `${val.toFixed(2)}%`);
  const formatDec = (val: number | null, digits: number) =>
    val === null ? '—' : val.toFixed(digits);

  return (
    <div className="space-y-4">
      {/* Classification Models Benchmark Table */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-[#0F172A]">
              Classification Models — Default Prediction Benchmark
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Out-of-sample holdout comparison on class-imbalanced credit portfolio (
              {defaultPrevalencePct.toFixed(2)}% positive class)
            </p>
          </div>
          <div className="text-[12px] text-[#475569]">
            Committee selection:{' '}
            <span className="font-semibold text-[#0F172A]">Logistic Regression (Balanced)</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F9FA] border-b border-[#E2E8F0] text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
                {(
                  [
                    { key: 'model', label: 'Model', align: 'left' },
                    { key: 'accuracy', label: 'Accuracy', align: 'right' },
                    { key: 'precision', label: 'Precision', align: 'right' },
                    { key: 'recall', label: 'Recall', align: 'right' },
                    { key: 'f1', label: 'F1 Score', align: 'right' },
                    { key: 'rocAuc', label: 'ROC-AUC', align: 'right' },
                  ] as { key: ClfSortKey; label: string; align: 'left' | 'right' }[]
                ).map((col) => (
                  <th
                    key={col.key}
                    className={`py-2.5 px-4 font-medium whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleClfSort(col.key)}
                      className={`inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer ${col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                    >
                      <span>{col.label}</span>
                      {renderSortIcon(clfSortKey === col.key, clfSortDir)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
              {sortedClassification.map((row: ClassificationModelRow) => (
                <tr
                  key={row.id}
                  className={
                    row.recommended
                      ? 'bg-[#F8FAFC] hover:bg-[#F1F5F9]'
                      : 'bg-[#FFFFFF] hover:bg-[#F8F9FA]'
                  }
                >
                  <td className="py-3 px-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`font-medium ${row.recommended ? 'text-[#0F172A] font-semibold' : 'text-[#0F172A]'
                          }`}
                      >
                        {row.model}
                      </span>
                      {row.recommended && (
                        <span className="text-[11px] font-mono font-medium text-[#047857]">
                          · Recommended
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] text-[#64748B] mt-0.5">{row.note}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                    {formatPct(row.accuracy)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A]">
                    {formatPct(row.precision)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums ${row.recommended ? 'font-semibold text-[#1E293B]' : 'text-[#0F172A]'
                      }`}
                  >
                    {formatPct(row.recall)}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums ${row.recommended ? 'font-semibold text-[#1E293B]' : 'text-[#0F172A]'
                      }`}
                  >
                    {formatDec(row.f1, 4)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A]">
                    {formatDec(row.rocAuc, 4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Threshold Trade-off Chart + Operating Point Scrubber */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md p-5">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[#0F172A]">
              Decision Threshold Trade-off (Precision vs. Recall)
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Logistic Regression (Balanced) operating curve across probability cutoffs 0.10–0.90
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[12px]">
            <div className="flex items-center gap-4 text-[#475569]">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 h-[2px] bg-[#1E293B]" />
                <span>Recall</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block w-3 h-[2px] bg-[#64748B]" />
                <span>Precision</span>
              </span>
            </div>

            <div className="flex items-center gap-2 font-mono text-[12px] tabular-nums border-l border-[#E2E8F0] pl-4">
              <span className="text-[#64748B]">t = {activeThresholdPoint.threshold.toFixed(2)}</span>
              <span className="text-[#CBD5E1]">|</span>
              <span className="text-[#1E293B] font-semibold">
                Recall {activeThresholdPoint.recall.toFixed(2)}%
              </span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="text-[#475569]">
                Precision {activeThresholdPoint.precision.toFixed(2)}%
              </span>
            </div>
          </div>
        </div>

        <div className="w-full h-[270px]">
          <ResponsiveContainer width="100%" height={270}>
            <LineChart
              data={thresholdCurve}
              margin={{ top: 16, right: 20, left: 0, bottom: 8 }}
            >
              <CartesianGrid stroke="#F1F5F9" vertical={false} />
              <XAxis
                dataKey="threshold"
                type="number"
                domain={[0.1, 0.9]}
                ticks={[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]}
                tickFormatter={(v: number) => v.toFixed(1)}
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v: number) => `${v}%`}
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
                width={44}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const pt = payload[0].payload;
                  return (
                    <div className="bg-[#FFFFFF] border border-[#CBD5E1] rounded-md px-3 py-2 text-[12px]">
                      <div className="font-mono font-semibold text-[#0F172A] tabular-nums">
                        Threshold t = {pt.threshold.toFixed(2)}
                      </div>
                      <div className="mt-1 space-y-0.5 font-mono tabular-nums text-[#475569]">
                        <div>
                          Recall:{' '}
                          <span className="text-[#1E293B] font-semibold">
                            {pt.recall.toFixed(2)}%
                          </span>
                        </div>
                        <div>
                          Precision:{' '}
                          <span className="text-[#0F172A]">{pt.precision.toFixed(2)}%</span>
                        </div>
                        <div>F1 Score: {pt.f1.toFixed(4)}</div>
                      </div>
                    </div>
                  );
                }}
              />
              {/* Fixed policy baseline marker at t = 0.40 */}
              <ReferenceLine
                x={0.4}
                stroke="#94A3B8"
                strokeDasharray="4 4"
                strokeWidth={1.25}
                label={{
                  value: `t = 0.40 (Recall ${baselinePolicyPoint.recall.toFixed(2)}% · Prec ${baselinePolicyPoint.precision.toFixed(2)}%)`,
                  position: 'top',
                  fill: '#475569',
                  fontSize: 11,
                  fontFamily: 'JetBrains Mono',
                }}
              />
              {Math.abs(selectedThreshold - 0.4) > 0.001 && (
                <ReferenceLine x={selectedThreshold} stroke="#1E293B" strokeWidth={1.5} />
              )}
              <Line
                type="monotone"
                dataKey="recall"
                name="Recall"
                stroke="#1E293B"
                strokeWidth={2}
                dot={{ r: 2.5, fill: '#1E293B', strokeWidth: 0 }}
                activeDot={{ r: 4, fill: '#1E293B' }}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="precision"
                name="Precision"
                stroke="#64748B"
                strokeWidth={2}
                dot={{ r: 2.5, fill: '#64748B', strokeWidth: 0 }}
                activeDot={{ r: 4, fill: '#64748B' }}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Compact Operating Point Selector */}
        <div className="mt-3 pt-3 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-[240px]">
            <label
              htmlFor="validation-threshold-scrubber"
              className="text-[12px] font-medium text-[#475569] whitespace-nowrap"
            >
              Inspect Threshold
            </label>
            <input
              id="validation-threshold-scrubber"
              type="range"
              min={0.1}
              max={0.9}
              step={0.05}
              value={selectedThreshold}
              onChange={(e) => setSelectedThreshold(Number(e.target.value))}
              className="w-48 sm:w-64 h-1.5 bg-[#E2E8F0] rounded-sm cursor-pointer"
            />
            <span className="font-mono text-[12px] text-[#0F172A] tabular-nums">
              {selectedThreshold.toFixed(2)}
            </span>
          </div>
          {Math.abs(selectedThreshold - 0.4) > 0.001 && (
            <button
              type="button"
              onClick={() => setSelectedThreshold(0.4)}
              className="text-[12px] font-medium text-[#1E293B] hover:underline cursor-pointer"
            >
              Reset to policy default (t = 0.40)
            </button>
          )}
        </div>
      </section>

      {/* Regression Models Benchmark Table */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-[#0F172A]">
              Regression Models — Continuous Credit Risk Score (0–100)
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Securitization indexing accuracy evaluated via R², RMSE, and MAE
            </p>
          </div>
          <div className="text-[12px] text-[#475569]">
            Selected scorer: <span className="font-semibold text-[#0F172A]">Linear Regression</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F8F9FA] border-b border-[#E2E8F0] text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
                {(
                  [
                    { key: 'model', label: 'Model', align: 'left' },
                    { key: 'r2', label: 'R²', align: 'right' },
                    { key: 'rmse', label: 'RMSE', align: 'right' },
                    { key: 'mae', label: 'MAE', align: 'right' },
                  ] as { key: RegSortKey; label: string; align: 'left' | 'right' }[]
                ).map((col) => (
                  <th
                    key={col.key}
                    className={`py-2.5 px-4 font-medium whitespace-nowrap ${col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRegSort(col.key)}
                      className={`inline-flex items-center gap-1 hover:text-[#0F172A] cursor-pointer ${col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                    >
                      <span>{col.label}</span>
                      {renderSortIcon(regSortKey === col.key, regSortDir)}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] text-[13px]">
              {sortedRegression.map((row: RegressionModelRow) => (
                <tr
                  key={row.id}
                  className={
                    row.recommended
                      ? 'bg-[#F8FAFC] hover:bg-[#F1F5F9]'
                      : 'bg-[#FFFFFF] hover:bg-[#F8F9FA]'
                  }
                >
                  <td className="py-3 px-4">
                    <span
                      className={`font-medium ${row.recommended ? 'font-semibold text-[#0F172A]' : 'text-[#0F172A]'
                        }`}
                    >
                      {row.model}
                    </span>
                    {row.recommended && (
                      <span className="ml-2 text-[11px] font-mono font-medium text-[#047857]">
                        · Recommended
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono tabular-nums ${row.r2 < 0 ? 'text-[#B91C1C]' : 'text-[#0F172A]'
                      }`}
                  >
                    {row.r2.toFixed(4)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#0F172A]">
                    {row.rmse.toFixed(2)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[#475569]">
                    {row.mae === null ? '—' : row.mae.toFixed(2)}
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
