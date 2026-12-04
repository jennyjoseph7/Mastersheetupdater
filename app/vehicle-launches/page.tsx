'use client';

import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import * as XLSXStyle from 'xlsx-js-style';
import { useAuth } from '@/hooks/useAuth';
import Nav from '@/components/Nav';
import BrandLogo from '@/components/BrandLogo';
import ThemeToggle from '@/components/ThemeToggle';
import { excelSafe, excelSafeCsvCell } from '@/lib/excel-safe';
import styles from './vehicle-launches.module.css';

const XLSX: typeof XLSXStyle =
  (XLSXStyle as unknown as { utils?: unknown }).utils
    ? XLSXStyle
    : ((XLSXStyle as unknown as { default?: typeof XLSXStyle }).default || XLSXStyle);

type TimeframeKey = 'this_month' | '3m' | '6m' | '9m' | '12m' | 'this_year';

interface LaunchItem {
  brand: string;
  market: string;
  vehicleModel: string;
  modelYear: number | null;
  launchDate: string | null;
  launchMonth: string | null;
  dateType?: 'expected' | 'reported';
  confidence?: 'low' | 'medium' | 'high';
  headline?: string;
  publishedAt?: string;
  source: string;
  sourceUrl: string;
}

interface LaunchReport {
  brand: string;
  market: string;
  headline: string;
  publishedAt: string;
  publisher?: string;
  source: string;
  sourceUrl: string;
}

interface BrandSummary {
  brand: string;
  market: string;
  nonAutomotive: boolean;
  count: number;
  reportCount?: number;
  status: string;
}

interface LaunchDataset {
  generatedAt: string;
  totalRawBrands: number;
  totalUniqueBrands: number;
  totalVehicles: number;
  brands: BrandSummary[];
  launches: LaunchItem[];
  reports?: LaunchReport[];
  totalReports?: number;
  sourceWarnings?: string[];
}

const TIMEFRAME_PRESETS: { key: TimeframeKey; label: string }[] = [
  { key: 'this_month', label: 'This Month' },
  { key: '3m', label: 'Next 3 Months' },
  { key: '6m', label: 'Next 6 Months' },
  { key: '9m', label: 'Next 9 Months' },
  { key: '12m', label: 'Next 12 Months' },
  { key: 'this_year', label: 'This Year' },
];

function getDataUrl(): string {
  const prefix = process.env.NODE_ENV === 'development' ? '' : '/Mastersheetupdater';
  return `${prefix}/data/vehicle-launches.json`;
}

function matchesTimeframe(item: LaunchItem, timeframe: TimeframeKey, now: Date): boolean {
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = new Date(Date.UTC(year, month, now.getDate())).toISOString().slice(0, 10);
  const currentMonthKey = `${year}-${String(month + 1).padStart(2, '0')}`;

  if (!item.launchDate) {
    return timeframe === 'this_year' && item.modelYear === year;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(item.launchDate)) return false;
  const date = new Date(`${item.launchDate}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== item.launchDate) return false;
  if (item.launchDate < today) return false;

  if (timeframe === 'this_month') {
    return item.launchDate.slice(0, 7) === currentMonthKey;
  }

  if (timeframe === 'this_year') {
    return item.launchDate <= `${year}-12-31`;
  }

  const monthsAhead =
    timeframe === '3m' ? 3 : timeframe === '6m' ? 6 : timeframe === '9m' ? 9 : 12;

  const endMonth = new Date(Date.UTC(year, month + monthsAhead, 1));
  const lastDay = new Date(Date.UTC(endMonth.getUTCFullYear(), endMonth.getUTCMonth() + 1, 0)).getUTCDate();
  const endDay = Math.min(now.getDate(), lastDay);
  const endDate = `${endMonth.getUTCFullYear()}-${String(endMonth.getUTCMonth() + 1).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
  return item.launchDate <= endDate;
}

function formatLaunchLabel(item: LaunchItem): string {
  if (!item.launchDate) return item.modelYear ? `Year only: ${item.modelYear}` : 'Date not confirmed';
  const d = new Date(`${item.launchDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return item.launchDate;
  const formatted = d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return formatted;
}

function formatPublishedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export default function VehicleLaunchesPage() {
  const { isAuthenticated, loading } = useAuth();
  const router = useRouter();

  const [dataset, setDataset] = useState<LaunchDataset | null>(null);
  const [fetching, setFetching] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [timeframe, setTimeframe] = useState<TimeframeKey>('3m');
  const [selectedBrand, setSelectedBrand] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!loading && !isAuthenticated) router.push('/login');
  }, [loading, isAuthenticated, router]);

  const loadDataset = useCallback(async () => {
    setFetching(true);
    setFetchError('');
    try {
      const res = await fetch(`${getDataUrl()}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: LaunchDataset = await res.json();
      if (!Array.isArray(json?.launches) || !Array.isArray(json?.brands)) {
        throw new Error('Unexpected launch dataset format');
      }
      const legacyReports = json.launches.filter((item) => item.dateType === 'reported');
      const reportCounts = new Map<string, number>();
      const reports = [
        ...(Array.isArray(json.reports) ? json.reports : []),
        ...legacyReports.map((item) => ({
          brand: item.brand,
          market: item.market,
          headline: item.headline ?? '',
          publishedAt: item.publishedAt ?? item.launchDate ?? '',
          publisher: '',
          source: item.source,
          sourceUrl: item.sourceUrl,
        })),
      ];
      for (const report of reports) reportCounts.set(report.brand, (reportCounts.get(report.brand) || 0) + 1);
      setDataset({
        ...json,
        launches: json.launches
          .filter((item) => item.dateType !== 'reported')
          .map((item) => ({
            ...item,
            modelYear: item.launchDate || /\b(202[4-9]|203[0-5])\b/.test(item.vehicleModel) ? item.modelYear : null,
          })),
        reports,
        brands: json.brands.map((brand) => ({
          ...brand,
          reportCount: brand.reportCount ?? reportCounts.get(brand.brand) ?? 0,
        })),
      });
    } catch (err) {
      setFetchError(err instanceof Error ? err.message : 'Failed to load vehicle launches');
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) loadDataset();
  }, [isAuthenticated, loadDataset]);

  const now = useMemo(() => new Date(), []);

  const windowLaunches = useMemo(() => {
    if (!dataset) return [];
    return dataset.launches.filter((item) => matchesTimeframe(item, timeframe, now));
  }, [dataset, timeframe, now]);

  const brandCountsInWindow = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of windowLaunches) {
      counts.set(item.brand, (counts.get(item.brand) || 0) + 1);
    }
    return counts;
  }, [windowLaunches]);

  const filteredLaunches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return windowLaunches.filter((item) => {
      if (selectedBrand !== 'ALL' && item.brand !== selectedBrand) return false;
      if (q) {
        const hay = `${item.brand} ${item.vehicleModel} ${item.modelYear} ${item.market}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [windowLaunches, selectedBrand, searchQuery]);

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (dataset?.reports ?? []).filter((report) => {
      if (selectedBrand !== 'ALL' && report.brand !== selectedBrand) return false;
      if (!q) return true;
      return `${report.brand} ${report.headline} ${report.market} ${report.publisher ?? ''} ${report.source}`.toLowerCase().includes(q);
    });
  }, [dataset, selectedBrand, searchQuery]);

  const trackedBrandCount = dataset?.brands.filter((brand) => !brand.nonAutomotive).length ?? 0;
  const generatedAtTime = dataset?.generatedAt ? Date.parse(dataset.generatedAt) : Number.NaN;
  const datasetIsStale = !Number.isFinite(generatedAtTime) || Date.now() - generatedAtTime > 36 * 60 * 60 * 1000;

  const activeBrandCount = useMemo(
    () => new Set(filteredLaunches.map((l) => l.brand)).size,
    [filteredLaunches]
  );

  const indiaCount = useMemo(
    () => filteredLaunches.filter((l) => l.market === 'IN-4W' || l.market === 'IN-2W').length,
    [filteredLaunches]
  );

  const globalHeavyCount = useMemo(
    () => filteredLaunches.filter((l) => l.market === 'US-4W' || l.market === 'IN-CE').length,
    [filteredLaunches]
  );

  const exportExcel = () => {
    if (filteredLaunches.length === 0) return;
    const rows = filteredLaunches.map((item) => ({
      Brand: excelSafe(item.brand),
      'Vehicle Model': excelSafe(item.vehicleModel),
      'Model Year': item.modelYear ?? '',
      'Launch Window': excelSafe(formatLaunchLabel(item)),
      Market: excelSafe(item.market),
      Source: excelSafe(item.source),
      'Source URL': excelSafe(item.sourceUrl),
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Vehicle Launches');
    XLSX.writeFile(wb, `vehicle-launches-${timeframe}.xlsx`);
  };

  const exportCsv = () => {
    if (filteredLaunches.length === 0) return;
    const headers = ['Brand', 'Vehicle Model', 'Model Year', 'Launch Window', 'Market', 'Source', 'Source URL'];
    const lines = [
      headers.map(excelSafeCsvCell).join(','),
      ...filteredLaunches.map((item) =>
        [
          excelSafe(item.brand),
          excelSafe(item.vehicleModel),
          String(item.modelYear ?? ''),
          excelSafe(formatLaunchLabel(item)),
          excelSafe(item.market),
          excelSafe(item.source),
          excelSafe(item.sourceUrl),
        ]
          .map(excelSafeCsvCell)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vehicle-launches-${timeframe}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!isAuthenticated && !loading) return null;

  return (
    <div className="sub-page">
      <header>
        <div className="header-inner">
          <div className="header-left">
            <BrandLogo />
            <div>
              <h1>Vehicle Launches</h1>
              <div className="header-sub">Upcoming listings with separate news reports</div>
            </div>
          </div>
          <div className="header-right">
            <Nav />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main style={{ maxWidth: '1580px', width: '96%', margin: '0 auto', padding: '1.25rem 1rem' }}>
        {fetchError && (
          <div className={styles.statusError}>
            <span>Could not load launch dataset: {fetchError}</span>
            <button type="button" className={styles.secondaryBtn} onClick={loadDataset}>
              Retry
            </button>
          </div>
        )}

        <p className={styles.dataNote}>
          Launch windows come from CarWale and BikeWale listings and are estimates unless confirmed. Confidence appears when the source publishes it. Google News RSS adds separate news reports; it is not the same results set as Google Search. Article publication dates are kept separate from launch dates.
        </p>
        {dataset && datasetIsStale && (
          <div className={styles.dataWarning} role="status">
            Saved scrape is older than 36 hours or has no valid update time. This page refreshes when the scheduled scrape publishes new data.
          </div>
        )}
        {!!dataset?.sourceWarnings?.length && (
          <div className={styles.dataWarning} role="status">
            <p>Some source pages could not be read. Results may be incomplete.</p>
            <ul>
              {dataset.sourceWarnings.map((warning) => <li key={warning}>{warning}</li>)}
            </ul>
          </div>
        )}

        <section className={styles.toolbar}>
          <div className={styles.timeframeGroup} role="group" aria-label="Launch timeframe">
            {TIMEFRAME_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => setTimeframe(preset.key)}
                aria-pressed={timeframe === preset.key}
                className={`${styles.presetBtn} ${timeframe === preset.key ? styles.presetBtnActive : ''}`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className={styles.toolbarActions}>
            <label htmlFor="launch-search" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden' }}>
              Search brand, model, market, headline, or year
            </label>
            <input
              id="launch-search"
              type="search"
              className={styles.searchInput}
              placeholder="Search brand, model, market, headline, or year"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={loadDataset}
              disabled={fetching}
            >
              {fetching ? 'Loading' : 'Reload'}
            </button>
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={exportCsv}
              disabled={filteredLaunches.length === 0}
            >
              Export CSV
            </button>
            <button
              type="button"
              className={styles.primaryBtn}
              onClick={exportExcel}
              disabled={filteredLaunches.length === 0}
            >
              Export Excel
            </button>
          </div>
        </section>

        <section className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <div className={styles.kpiLabel}>Vehicles in window</div>
            <div className={`${styles.kpiValue} ${styles.kpiAccent}`}>{filteredLaunches.length}</div>
          </div>
          <div className={styles.kpiCard}>
            <div className={styles.kpiLabel}>Active brands</div>
            <div className={styles.kpiValue}>
              {activeBrandCount} / {dataset ? trackedBrandCount : '—'}
            </div>
          </div>
          <div className={styles.kpiCard}>
            <div className={styles.kpiLabel}>India (4W + 2W)</div>
            <div className={styles.kpiValue}>{indiaCount}</div>
          </div>
          <div className={styles.kpiCard}>
            <div className={styles.kpiLabel}>USA &amp; Heavy</div>
            <div className={styles.kpiValue}>{globalHeavyCount}</div>
          </div>
        </section>

        <section className={styles.splitGrid}>
          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Production Brands</h2>
              {selectedBrand !== 'ALL' ? (
                <button
                  type="button"
                  className={styles.linkBtn}
                  onClick={() => setSelectedBrand('ALL')}
                >
                  Show all
                </button>
              ) : (
                <span className={styles.cardMeta}>{dataset ? `${trackedBrandCount} tracked` : 'Loading'}</span>
              )}
            </div>
            <div className={styles.brandList}>
              {(dataset?.brands ?? []).map((b) => {
                const count = brandCountsInWindow.get(b.brand) || 0;
                const isActive = selectedBrand === b.brand;
                return (
                  <button
                    key={b.brand}
                    type="button"
                    aria-pressed={isActive}
                    className={`${styles.brandItem} ${isActive ? styles.brandItemActive : ''}`}
                    onClick={() => setSelectedBrand(isActive ? 'ALL' : b.brand)}
                  >
                    <span className={styles.brandName}>{b.brand}</span>
                    <span className={styles.brandMetaRight}>
                      {b.nonAutomotive ? (
                        <span className={styles.nonAutoPill}>Non-auto</span>
                      ) : <span className={count > 0 ? styles.countPillActive : styles.countPillMuted}>{count}</span>}
                      {!!b.reportCount && <span className={styles.reportPill}>News {b.reportCount}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className={styles.card}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>
                {selectedBrand === 'ALL' ? 'Upcoming Vehicles' : selectedBrand}
              </h2>
              <span className={styles.cardMeta}>
                {dataset && Number.isFinite(generatedAtTime)
                  ? `Updated ${new Date(generatedAtTime).toLocaleString()}`
                  : dataset ? 'Update time unavailable' : ''}
              </span>
            </div>

            {fetching && !dataset ? (
              <div className={styles.emptyState}>Loading vehicle launch dataset...</div>
            ) : filteredLaunches.length === 0 ? (
              <div className={styles.emptyState}>
                <p>No dated launches matched the selected timeframe and filters.</p>
                <button
                  type="button"
                  className={styles.secondaryBtn}
                  style={{ marginTop: '0.75rem' }}
                  onClick={() => {
                    setTimeframe('this_year');
                    setSelectedBrand('ALL');
                    setSearchQuery('');
                  }}
                >
                  Show This Year
                </button>
              </div>
            ) : (
              <div className={styles.tableWrap} role="region" tabIndex={0} aria-label="Upcoming vehicle launches; scroll horizontally to see all columns">
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Brand</th>
                      <th>Vehicle Model</th>
                      <th className={styles.numCol}>Model Year</th>
                      <th className={styles.numCol}>Launch Window</th>
                      <th>Market</th>
                      <th>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLaunches.map((item, idx) => (
                      <tr key={`${item.brand}-${item.vehicleModel}-${item.modelYear}-${idx}`}>
                        <td>{item.brand}</td>
                        <td>{item.vehicleModel}</td>
                        <td className={styles.numCol}>{item.modelYear ?? '—'}</td>
                        <td className={styles.numCol}>
                          <div className={styles.launchDateCell}>
                            <span>{formatLaunchLabel(item)}</span>
                            {item.dateType === 'expected' && <span className={styles.expectedBadge}>Expected</span>}
                            {item.confidence && (
                              <span className={`${styles.confidenceBadge} ${styles[`confidence${item.confidence[0].toUpperCase()}${item.confidence.slice(1)}`]}`}>
                                {item.confidence[0].toUpperCase() + item.confidence.slice(1)} confidence
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className={styles.marketBadge}>{item.market}</span>
                        </td>
                        <td>
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={styles.sourceLink}
                          >
                            {item.source}
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className={`${styles.card} ${styles.reportSection}`}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>News reports</h2>
            <span className={styles.cardMeta}>{filteredReports.length} articles; publication dates</span>
          </div>
          <p className={styles.sectionNote}>
            These articles can help verify a vehicle mention, but they do not confirm its launch date.
          </p>
          {filteredReports.length === 0 ? (
            <div className={styles.emptyState}>No news reports match the current brand and search filters.</div>
          ) : (
            <div className={styles.tableWrap} role="region" tabIndex={0} aria-label="Vehicle news reports; scroll horizontally to see all columns">
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Brand</th>
                    <th>Article headline</th>
                    <th>Published</th>
                    <th>Market</th>
                    <th>Publisher</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReports.map((report, idx) => (
                    <tr key={`${report.brand}-${report.sourceUrl}-${idx}`}>
                      <td>{report.brand}</td>
                      <td>
                        <a href={report.sourceUrl} target="_blank" rel="noopener noreferrer" className={styles.sourceLink}>
                          {report.headline || 'Headline unavailable in this saved dataset'}
                        </a>
                      </td>
                      <td>{formatPublishedAt(report.publishedAt)}</td>
                      <td><span className={styles.marketBadge}>{report.market}</span></td>
                      <td>{report.publisher || report.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
