import React, { useRef, useState } from 'react';
import { Menu, RotateCcw, SlidersHorizontal, Upload, X } from 'lucide-react';
import { CHANNELS, REGIONS } from '../data/creditRiskData';
import { ChannelFilter, NavSection, RegionFilter } from '../types/creditRisk';

interface TopBarProps {
  activeSection: NavSection;
  regionFilter: RegionFilter;
  channelFilter: ChannelFilter;
  onRegionChange: (region: RegionFilter) => void;
  onChannelChange: (channel: ChannelFilter) => void;
  onOpenMobileNav: () => void;
  onUploadCsv: (file: File) => void;
  isCustomUpload: boolean;
  onResetDataset: () => void;
  uploadError: string | null;
  onClearUploadError: () => void;
}

const SECTION_TITLES: Record<NavSection, string> = {
  portfolio: 'Portfolio',
  underwriting: 'Underwriting',
  validation: 'Model Validation',
  audit: 'Data Audit',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeSection,
  regionFilter,
  channelFilter,
  onRegionChange,
  onChannelChange,
  onOpenMobileNav,
  onUploadCsv,
  isCustomUpload,
  onResetDataset,
  uploadError,
  onClearUploadError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeFilterCount =
    (regionFilter !== 'All Regions' ? 1 : 0) + (channelFilter !== 'All Channels' ? 1 : 0);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCsv(file);
    }
    e.target.value = '';
  };

  return (
    <header className="sticky top-0 z-30 bg-[#FFFFFF] border-b border-[#E2E8F0]">
      <div className="h-[52px] px-4 lg:px-6 flex items-center justify-between gap-3">
        {/* Left: Mobile Menu + Breadcrumb */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileNav}
            className="lg:hidden p-1.5 -ml-1.5 rounded-md text-[#475569] hover:text-[#0F172A] hover:bg-[#F8F9FA] focus-visible:outline-2 focus-visible:outline-[#1E293B]"
            aria-label="Open navigation menu"
          >
            <Menu className="w-4 h-4" strokeWidth={1.5} />
          </button>

          <div className="flex items-center gap-1.5 text-[13px] min-w-0">
            <span className="hidden sm:inline text-[#64748B] whitespace-nowrap">
              Credit Risk Ops
            </span>
            <span className="hidden sm:inline text-[#CBD5E1]" aria-hidden="true">
              /
            </span>
            <h1 className="font-semibold text-[#0F172A] truncate whitespace-nowrap">
              {SECTION_TITLES[activeSection]}
            </h1>
          </div>
        </div>

        {/* Right: Desktop Filter Controls & Upload CSV */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden md:flex items-center gap-2">
            <label className="sr-only" htmlFor="region-filter-desktop">
              Region Filter
            </label>
            <select
              id="region-filter-desktop"
              value={regionFilter}
              onChange={(e) => onRegionChange(e.target.value as RegionFilter)}
              className="h-8 px-2.5 text-[12px] font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md hover:border-[#CBD5E1] focus:outline-none focus:border-[#1E293B] cursor-pointer"
            >
              <option value="All Regions">All Regions</option>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>

            <label className="sr-only" htmlFor="channel-filter-desktop">
              Channel Filter
            </label>
            <select
              id="channel-filter-desktop"
              value={channelFilter}
              onChange={(e) => onChannelChange(e.target.value as ChannelFilter)}
              className="h-8 px-2.5 text-[12px] font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md hover:border-[#CBD5E1] focus:outline-none focus:border-[#1E293B] cursor-pointer"
            >
              <option value="All Channels">All Channels</option>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Mobile Filter Panel Toggle */}
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((prev) => !prev)}
            className={`md:hidden h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium rounded-md border whitespace-nowrap ${
              mobileFiltersOpen || activeFilterCount > 0
                ? 'border-[#1E293B] bg-[#F8F9FA] text-[#0F172A]'
                : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569]'
            }`}
            aria-expanded={mobileFiltersOpen}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="font-mono text-[11px] text-[#1E293B] tabular-nums">
                ({activeFilterCount})
              </span>
            )}
          </button>

          {isCustomUpload && (
            <button
              type="button"
              onClick={onResetDataset}
              className="h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#475569] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md hover:text-[#0F172A] hover:bg-[#F8F9FA] whitespace-nowrap shrink-0 cursor-pointer"
              title="Restore finance_credit_risk.csv baseline"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Reset Baseline</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md hover:bg-[#F8F9FA] hover:border-[#CBD5E1] focus-visible:outline-2 focus-visible:outline-[#1E293B] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5 text-[#475569]" strokeWidth={1.5} />
            <span>Upload CSV</span>
          </button>
        </div>
      </div>

      {/* Responsive Mobile Filter Drawer */}
      {mobileFiltersOpen && (
        <div className="md:hidden px-4 py-3 bg-[#F8F9FA] border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="region-filter-mobile"
              className="block text-[11px] font-medium tracking-wider uppercase text-[#64748B] mb-1"
            >
              Region
            </label>
            <select
              id="region-filter-mobile"
              value={regionFilter}
              onChange={(e) => onRegionChange(e.target.value as RegionFilter)}
              className="w-full h-9 px-2.5 text-[13px] font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B]"
            >
              <option value="All Regions">All Regions</option>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="channel-filter-mobile"
              className="block text-[11px] font-medium tracking-wider uppercase text-[#64748B] mb-1"
            >
              Application Channel
            </label>
            <select
              id="channel-filter-mobile"
              value={channelFilter}
              onChange={(e) => onChannelChange(e.target.value as ChannelFilter)}
              className="w-full h-9 px-2.5 text-[13px] font-medium text-[#0F172A] bg-[#FFFFFF] border border-[#E2E8F0] rounded-md focus:outline-none focus:border-[#1E293B]"
            >
              <option value="All Channels">All Channels</option>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Inline CSV Parse Error Banner */}
      {uploadError && (
        <div className="px-4 lg:px-6 py-2 bg-[#FEF2F2] border-t border-[#FECACA] flex items-center justify-between gap-3 text-[12px] text-[#B91C1C]">
          <span>CSV import failed: {uploadError}</span>
          <button
            type="button"
            onClick={onClearUploadError}
            className="p-1 text-[#B91C1C] hover:text-[#7F1D1D]"
            aria-label="Dismiss error"
          >
            <X className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      )}
    </header>
  );
};
