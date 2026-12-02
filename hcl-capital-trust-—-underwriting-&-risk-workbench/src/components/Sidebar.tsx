import React from 'react';
import { BarChart3, Database, FileCheck2, GitCompare, X } from 'lucide-react';
import { NavSection } from '../types/creditRisk';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  sourceName: string;
  isCustomUpload: boolean;
}

const NAV_ITEMS: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string; strokeWidth?: number }> }[] = [
  { id: 'portfolio', label: 'Portfolio', icon: BarChart3 },
  { id: 'underwriting', label: 'Underwriting', icon: FileCheck2 },
  { id: 'validation', label: 'Model Validation', icon: GitCompare },
  { id: 'audit', label: 'Data Audit', icon: Database },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  mobileOpen,
  onCloseMobile,
  sourceName,
  isCustomUpload,
}) => {
  const sidebarBody = (
    <div className="flex h-full flex-col bg-[#FFFFFF] border-r border-[#E2E8F0]">
      {/* Brand Wordmark */}
      <div className="flex h-[52px] items-center justify-between px-4 border-b border-[#E2E8F0] shrink-0">
        <div className="min-w-0">
          <div className="text-[12px] font-semibold tracking-[0.06em] text-[#0F172A] leading-tight whitespace-nowrap">
            HCL CAPITAL TRUST
          </div>
          <div className="text-[11px] font-normal text-[#64748B] leading-tight mt-0.5 whitespace-nowrap">
            Credit Risk Ops
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-md text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8F9FA] focus-visible:outline-2 focus-visible:outline-[#1E293B]"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" strokeWidth={1.5} />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-2.5 py-3 space-y-0.5" aria-label="Primary workbench navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-[13px] font-medium transition-colors duration-100 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#1E293B] ${
                isActive
                  ? 'bg-[#1E293B] text-[#FFFFFF]'
                  : 'text-[#475569] hover:text-[#0F172A] hover:bg-[#F8F9FA]'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#FFFFFF]' : 'text-[#64748B]'}`}
                strokeWidth={1.5}
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Quiet Dataset Reference Footer */}
      <div className="px-4 py-3 border-t border-[#E2E8F0] text-[11px] text-[#64748B] space-y-1">
        <div className="text-[10px] font-medium tracking-wider uppercase text-[#64748B]">
          Active Dataset
        </div>
        <div
          className="font-mono text-[11px] text-[#0F172A] truncate tabular-nums"
          title={sourceName}
        >
          {sourceName}
        </div>
        <div className="text-[11px] text-[#64748B]">
          {isCustomUpload ? 'Custom CSV session' : 'Institutional baseline'}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop fixed 220px sidebar */}
      <aside className="hidden lg:block w-[220px] shrink-0 h-screen sticky top-0">
        {sidebarBody}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[220px] max-w-[80vw] h-full">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
};
