import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChannelFilter, PortfolioSnapshot, RegionFilter } from '../types/creditRisk';

interface PortfolioPageProps {
  snapshot: PortfolioSnapshot;
  regionFilter: RegionFilter;
  channelFilter: ChannelFilter;
  onResetFilters: () => void;
}

export const PortfolioPage: React.FC<PortfolioPageProps> = ({
  snapshot,
  regionFilter,
  channelFilter,
  onResetFilters,
}) => {
  const isFiltered = regionFilter !== 'All Regions' || channelFilter !== 'All Channels';
  const maxSegmentRate = Math.max(
    35,
    ...snapshot.employmentSegments.map((s) => Math.ceil(s.defaultRate / 5) * 5 + 5)
  );

  // Closest bin label for mean reference line on histogram
  const meanBinIndex = Math.min(19, Math.max(0, Math.floor(snapshot.avgRiskScore / 5)));
  const meanBinLabel = snapshot.scoreDistribution[meanBinIndex]?.binLabel ?? '40–45';

  return (
    <div className="space-y-4">
      {/* Subtle active slice note when filtered */}
      {isFiltered && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-[#FFFFFF] border border-[#E2E8F0] rounded-md text-[12px] text-[#475569]">
          <div>
            Active portfolio slice:{' '}
            <span className="font-medium text-[#0F172A]">{regionFilter}</span>
            <span className="mx-1.5 text-[#CBD5E1]" aria-hidden="true">
              ·
            </span>
            <span className="font-medium text-[#0F172A]">{channelFilter}</span>
          </div>
          <button
            type="button"
            onClick={onResetFilters}
            className="text-[12px] font-medium text-[#1E293B] hover:underline cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      )}

      {/* Unified 4-column KPI Strip separated by vertical 1px dividers */}
      <section
        aria-label="Portfolio summary indicators"
        className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#E2E8F0]">
          {/* KPI 1 */}
          <div className="p-4">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              CLEAN APPLICATIONS
            </div>
            <div className="mt-1.5 text-[24px] font-semibold text-[#0F172A] font-mono tabular-nums leading-tight">
              {snapshot.cleanApplications.toLocaleString()}
            </div>
            <div className="mt-1 text-[12px] text-[#64748B] font-mono tabular-nums">
              {snapshot.retentionPct.toFixed(1)}% of {snapshot.rawApplications.toLocaleString()} raw
            </div>
          </div>

          {/* KPI 2 */}
          <div className="p-4 sm:border-t lg:border-t-0 border-[#E2E8F0]">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              DEFAULT RATE
            </div>
            <div className="mt-1.5 text-[24px] font-semibold text-[#0F172A] font-mono tabular-nums leading-tight">
              {snapshot.defaultRatePct.toFixed(2)}%
            </div>
            <div className="mt-1 text-[12px] text-[#64748B] font-mono tabular-nums">
              {snapshot.nonDefaultRatio.toFixed(2)}:1 non-default ratio
            </div>
          </div>

          {/* KPI 3 */}
          <div className="p-4 sm:border-t lg:border-t-0 border-[#E2E8F0]">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              AVG RISK SCORE
            </div>
            <div className="mt-1.5 text-[24px] font-semibold text-[#0F172A] font-mono tabular-nums leading-tight">
              {snapshot.avgRiskScore.toFixed(2)}
            </div>
            <div className="mt-1 text-[12px] text-[#64748B] font-mono tabular-nums">
              0–100 scale · skew {snapshot.riskScoreSkew.toFixed(2)}
            </div>
          </div>

          {/* KPI 4 */}
          <div className="p-4 sm:border-t lg:border-t-0 border-[#E2E8F0]">
            <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
              HIGHEST RISK SEGMENT
            </div>
            <div className="mt-1.5 text-[24px] font-semibold text-[#B91C1C] leading-tight truncate">
              {snapshot.highestRiskSegment.name}
            </div>
            <div className="mt-1 text-[12px] text-[#64748B] font-mono tabular-nums">
              {snapshot.highestRiskSegment.defaultRatePct.toFixed(2)}% default rate
            </div>
          </div>
        </div>
      </section>

      {/* 2-Column Analytical Grid (60% Left / 40% Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,60fr)_minmax(0,40fr)] gap-4 items-stretch">
        {/* Left (60%): Default Rate by Employment Segment */}
        <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md p-5 flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-[14px] font-semibold text-[#0F172A]">
                Default Rate by Employment Segment
              </h2>
              <p className="text-[12px] text-[#64748B] mt-0.5">
                Observed delinquency incidence across reconciled borrower segments
              </p>
            </div>
            <div className="text-right shrink-0">
              <div className="text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
                Portfolio Avg
              </div>
              <div className="text-[13px] font-mono font-medium text-[#0F172A] tabular-nums">
                {snapshot.defaultRatePct.toFixed(2)}%
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-[240px] w-full">
            <ResponsiveContainer width="100%" height={248}>
              <BarChart
                data={snapshot.employmentSegments}
                layout="vertical"
                margin={{ top: 6, right: 58, left: 10, bottom: 6 }}
                barCategoryGap="24%"
              >
                <CartesianGrid stroke="#F1F5F9" horizontal={false} />
                <XAxis
                  type="number"
                  domain={[0, maxSegmentRate]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                  axisLine={{ stroke: '#E2E8F0' }}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="segment"
                  width={106}
                  tick={{ fill: '#0F172A', fontSize: 12, fontWeight: 500 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#F8F9FA' }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0].payload;
                    return (
                      <div className="bg-[#FFFFFF] border border-[#CBD5E1] rounded-md px-3 py-2 text-[12px]">
                        <div className="font-semibold text-[#0F172A]">{row.segment}</div>
                        <div className="mt-1 space-y-0.5 font-mono tabular-nums text-[#475569]">
                          <div>
                            Default Rate:{' '}
                            <span className="text-[#0F172A] font-medium">
                              {row.defaultRate.toFixed(2)}%
                            </span>
                          </div>
                          <div>
                            Defaults: {row.defaults.toLocaleString()} /{' '}
                            {row.applications.toLocaleString()}
                          </div>
                        </div>
                      </div>
                    );
                  }}
                />
                <ReferenceLine
                  x={snapshot.defaultRatePct}
                  stroke="#94A3B8"
                  strokeDasharray="3 3"
                  strokeWidth={1}
                />
                <Bar dataKey="defaultRate" radius={[0, 3, 3, 0]} maxBarSize={26} isAnimationActive={false}>
                  {snapshot.employmentSegments.map((entry) => (
                    <Cell
                      key={entry.segment}
                      fill={entry.segment === 'Unemployed' ? '#B91C1C' : '#334155'}
                    />
                  ))}
                  <LabelList
                    dataKey="defaultRate"
                    position="right"
                    formatter={(val: unknown) => `${Number(val).toFixed(2)}%`}
                    style={{
                      fill: '#0F172A',
                      fontSize: 12,
                      fontWeight: 500,
                      fontFamily: 'JetBrains Mono',
                    }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* Right (40%): Top Underwriting Drivers */}
        <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md p-5 flex flex-col">
          <div className="mb-4">
            <h2 className="text-[14px] font-semibold text-[#0F172A]">Top Underwriting Drivers</h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Standardized feature weights from Logistic Regression (Balanced)
            </p>
          </div>

          <div className="overflow-x-auto -mx-5 px-5 flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[11px] font-medium tracking-wider uppercase text-[#64748B]">
                  <th className="py-2 pr-3 font-medium">Feature Name</th>
                  <th className="py-2 px-2 font-medium whitespace-nowrap">Direction</th>
                  <th className="py-2 pl-3 font-medium text-right whitespace-nowrap">
                    Rel. Importance
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9] text-[12px]">
                {snapshot.drivers.map((driver) => {
                  const isRiskUp = driver.direction === '+ Risk';
                  return (
                    <tr key={driver.feature} className="hover:bg-[#F8F9FA]">
                      <td className="py-2.5 pr-3 font-mono text-[12px] text-[#0F172A] break-all">
                        {driver.feature}
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span
                          className={`font-mono text-[11px] font-medium tabular-nums ${
                            isRiskUp ? 'text-[#B91C1C]' : 'text-[#047857]'
                          }`}
                        >
                          {driver.direction}
                        </span>
                      </td>
                      <td className="py-2.5 pl-3">
                        <div className="flex items-center justify-end gap-2.5">
                          <div className="w-20 h-1.5 bg-[#F1F5F9] rounded-sm overflow-hidden shrink-0">
                            <div
                              className={`h-full ${isRiskUp ? 'bg-[#334155]' : 'bg-[#047857]'}`}
                              style={{ width: `${driver.importance}%` }}
                            />
                          </div>
                          <span className="font-mono text-[12px] text-[#0F172A] tabular-nums w-8 text-right">
                            {driver.importance}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Bottom Section: Credit Risk Score Distribution */}
      <section className="bg-[#FFFFFF] border border-[#E2E8F0] rounded-md p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-[14px] font-semibold text-[#0F172A]">
              Credit Risk Score Distribution
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Frequency distribution on 0–100 continuous scale (mean{' '}
              <span className="font-mono text-[#0F172A] tabular-nums">
                {snapshot.avgRiskScore.toFixed(2)}
              </span>
              ) segmented by realized outcome
            </p>
          </div>

          {/* Crisp institutional legend */}
          <div className="flex items-center gap-4 text-[12px] text-[#475569]">
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 bg-[#CBD5E1] rounded-[2px]" />
              <span>
                Non-Default{' '}
                <span className="font-mono text-[#64748B] tabular-nums">
                  ({snapshot.nonDefaultCount.toLocaleString()})
                </span>
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="inline-block w-2.5 h-2.5 bg-[#991B1B] rounded-[2px]" />
              <span>
                Default{' '}
                <span className="font-mono text-[#64748B] tabular-nums">
                  ({snapshot.defaultCount.toLocaleString()})
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="w-full h-[260px]">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={snapshot.scoreDistribution}
              margin={{ top: 10, right: 12, left: 0, bottom: 8 }}
              barGap={1}
              barCategoryGap="14%"
            >
              <CartesianGrid stroke="#F1F5F9" vertical={false} />
              <XAxis
                dataKey="binLabel"
                interval={1}
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={{ stroke: '#E2E8F0' }}
                tickLine={false}
              />
              <YAxis
                tick={{ fill: '#64748B', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                axisLine={false}
                tickLine={false}
                width={42}
              />
              <Tooltip
                cursor={{ fill: '#F8F9FA' }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload;
                  const binTotal = row.nonDefault + row.defaultCount;
                  const binRate = binTotal > 0 ? (row.defaultCount / binTotal) * 100 : 0;
                  return (
                    <div className="bg-[#FFFFFF] border border-[#CBD5E1] rounded-md px-3 py-2 text-[12px]">
                      <div className="font-mono font-semibold text-[#0F172A]">
                        Score Band {label}
                      </div>
                      <div className="mt-1 space-y-0.5 font-mono tabular-nums text-[#475569]">
                        <div>
                          Non-Default:{' '}
                          <span className="text-[#0F172A]">{row.nonDefault.toLocaleString()}</span>
                        </div>
                        <div>
                          Default:{' '}
                          <span className="text-[#B91C1C] font-medium">
                            {row.defaultCount.toLocaleString()}
                          </span>
                        </div>
                        <div className="pt-1 border-t border-[#E2E8F0] text-[#64748B]">
                          Band Default Rate: {binRate.toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  );
                }}
              />
              <ReferenceLine
                x={meanBinLabel}
                stroke="#1E293B"
                strokeDasharray="3 3"
                strokeWidth={1.2}
                label={{
                  value: `Mean ${snapshot.avgRiskScore.toFixed(2)}`,
                  position: 'top',
                  fill: '#1E293B',
                  fontSize: 11,
                  fontFamily: 'JetBrains Mono',
                }}
              />
              <Bar
                dataKey="nonDefault"
                name="Non-Default"
                stackId="score"
                fill="#CBD5E1"
                isAnimationActive={false}
              />
              <Bar
                dataKey="defaultCount"
                name="Default"
                stackId="score"
                fill="#991B1B"
                radius={[2, 2, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
};
