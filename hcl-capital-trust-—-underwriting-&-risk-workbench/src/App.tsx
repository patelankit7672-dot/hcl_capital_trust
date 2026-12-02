import { useEffect, useMemo, useState } from 'react';
import { DataAuditPage } from './components/DataAuditPage';
import { ModelValidationPage } from './components/ModelValidationPage';
import { PortfolioPage } from './components/PortfolioPage';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { UnderwritingPage } from './components/UnderwritingPage';
import {
  BASELINE_AUDIT_STEPS,
  BASELINE_CLEAN_ROWS,
  BASELINE_RAW_ROWS,
  computePortfolioSnapshot,
} from './data/creditRiskData';
import {
  ChannelFilter,
  NavSection,
  PortfolioSnapshot,
  RegionFilter,
  UploadedDatasetBundle,
} from './types/creditRisk';
import {
  AuditResponse,
  fetchAuditData,
  fetchPortfolioSnapshot,
  resetDatasetOnApi,
  uploadCsvToApi,
} from './utils/apiClient';
import { processUploadedCsv } from './utils/csvProcessor';

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('portfolio');
  const [regionFilter, setRegionFilter] = useState<RegionFilter>('All Regions');
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('All Channels');
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

  const [uploadedBundle, setUploadedBundle] = useState<UploadedDatasetBundle | null>(null);
  const [apiSnapshot, setApiSnapshot] = useState<PortfolioSnapshot | null>(null);
  const [apiAudit, setApiAudit] = useState<AuditResponse | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fallbackSnapshot = useMemo(
    () => computePortfolioSnapshot(regionFilter, channelFilter, uploadedBundle),
    [regionFilter, channelFilter, uploadedBundle]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchPortfolioSnapshot(regionFilter, channelFilter, controller.signal)
      .then((snapshot) => {
        setApiSnapshot(snapshot);
      })
      .catch((err) => {
        if ((err as Error).name !== 'AbortError') {
          setApiSnapshot(null);
        }
      });
    return () => controller.abort();
  }, [regionFilter, channelFilter]);

  useEffect(() => {
    const controller = new AbortController();
    fetchAuditData(controller.signal)
      .then((audit) => {
        setApiAudit(audit);
      })
      .catch(() => {
        // Keep local baseline audit when backend is unavailable
      });
    return () => controller.abort();
  }, []);

  const portfolioSnapshot = apiSnapshot ?? fallbackSnapshot;

  const handleUploadCsv = async (file: File) => {
    setUploadError(null);
    try {
      const text = await file.text();
      try {
        const res = await uploadCsvToApi(file.name, text);
        setApiSnapshot(res.snapshot);
        setApiAudit(res.audit);
        setUploadedBundle(null);
        setRegionFilter('All Regions');
        setChannelFilter('All Channels');
        return;
      } catch (apiErr) {
        const msg = apiErr instanceof Error ? apiErr.message : '';
        const isBackendOffline =
          apiErr instanceof TypeError ||
          msg.includes('Failed to fetch') ||
          msg.includes('(502)') ||
          msg.includes('(503)') ||
          msg.includes('(504)');
        if (!isBackendOffline) {
          throw apiErr;
        }
      }

      const parsed = processUploadedCsv(file.name, text);
      setApiSnapshot(null);
      setApiAudit(null);
      setUploadedBundle(parsed);
      setRegionFilter('All Regions');
      setChannelFilter('All Channels');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to parse CSV file.');
    }
  };

  const handleResetDataset = async () => {
    setUploadError(null);
    setUploadedBundle(null);
    setRegionFilter('All Regions');
    setChannelFilter('All Channels');
    try {
      const res = await resetDatasetOnApi();
      setApiSnapshot(res.snapshot);
      setApiAudit(res.audit);
    } catch {
      setApiSnapshot(null);
      setApiAudit(null);
    }
  };

  const handleResetFilters = () => {
    setRegionFilter('All Regions');
    setChannelFilter('All Channels');
  };

  const isCustomUpload = apiAudit ? apiAudit.isCustomUpload : Boolean(uploadedBundle);
  const activeSourceName = apiAudit
    ? apiAudit.sourceName
    : uploadedBundle
      ? uploadedBundle.fileName
      : 'finance_credit_risk.csv';
  const activeRawRows = apiAudit
    ? apiAudit.rawRows
    : uploadedBundle
      ? uploadedBundle.rawRows
      : BASELINE_RAW_ROWS;
  const activeCleanRows = apiAudit
    ? apiAudit.cleanRows
    : uploadedBundle
      ? uploadedBundle.cleanRows
      : BASELINE_CLEAN_ROWS;
  const activeAuditSteps = apiAudit
    ? apiAudit.auditSteps
    : uploadedBundle
      ? uploadedBundle.auditSteps
      : BASELINE_AUDIT_STEPS;

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#0F172A] flex">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        sourceName={activeSourceName}
        isCustomUpload={isCustomUpload}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeSection={activeSection}
          regionFilter={regionFilter}
          channelFilter={channelFilter}
          onRegionChange={setRegionFilter}
          onChannelChange={setChannelFilter}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onUploadCsv={handleUploadCsv}
          isCustomUpload={isCustomUpload}
          onResetDataset={handleResetDataset}
          uploadError={uploadError}
          onClearUploadError={() => setUploadError(null)}
        />

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {activeSection === 'portfolio' && (
            <PortfolioPage
              snapshot={portfolioSnapshot}
              regionFilter={regionFilter}
              channelFilter={channelFilter}
              onResetFilters={handleResetFilters}
            />
          )}

          {activeSection === 'underwriting' && <UnderwritingPage />}

          {activeSection === 'validation' && <ModelValidationPage />}

          {activeSection === 'audit' && (
            <DataAuditPage
              sourceName={activeSourceName}
              rawRows={activeRawRows}
              cleanRows={activeCleanRows}
              auditSteps={activeAuditSteps}
              isCustomUpload={isCustomUpload}
            />
          )}
        </main>
      </div>
    </div>
  );
}
