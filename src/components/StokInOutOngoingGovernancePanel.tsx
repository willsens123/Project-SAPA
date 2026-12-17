import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Printer,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import {
  GudangLocationData,
  JenisPerubahanStockSalur,
  LokasiStokItemSalur,
  StockInOutSalurRecord,
  StokSalurItem,
} from '../stokSalurData';
import { OngoingItemSalurCard } from '../ongoingItemSalurData';
import { PercetakanSalurItem } from '../percetakanSalurData';
import { SalurProduct } from '../salurData';
import { ONGOING_SALUR_UPDATED_EVENT } from '../utils/printProcurementProjectionHelper';
import {
  STOK_IN_OUT_ONGOING_GOVERNANCE_UPDATED_EVENT,
  StokInOutOngoingIssue,
  StokInOutOngoingPillar,
  StokInOutOngoingSeverity,
  buildStokInOutOngoingGovernanceDigest,
  executeOneClickHealGudangCatalogSync,
  executeOneClickHealOngoingPipelineBlockers,
  executeOneClickHealPercetakanMaster,
  executeOneClickHealStockIoAndJenisPerubahan,
} from '../utils/stokInOutOngoingGovernanceHelper';

export type StokInOutOngoingPanelMode =
  | 'stok_gudang'
  | 'lokasi_stok'
  | 'stock_io'
  | 'jenis_perubahan'
  | 'percetakan'
  | 'ongoing';

interface StokInOutOngoingGovernancePanelProps {
  mode: StokInOutOngoingPanelMode;
  salurItems?: SalurProduct[];
  stokItems?: StokSalurItem[];
  gudangList?: GudangLocationData[];
  lokasiList?: LokasiStokItemSalur[];
  stockIoRecords?: StockInOutSalurRecord[];
  jenisPerubahanList?: JenisPerubahanStockSalur[];
  percetakanList?: PercetakanSalurItem[];
  ongoingCards?: OngoingItemSalurCard[];
  actorName?: string;
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  onRefreshParentData?: () => void;
  onShowToast?: (msg: string) => void;
  onNavigateToStok?: () => void;
  onNavigateToLokasi?: () => void;
  onNavigateToStockInOut?: () => void;
  onNavigateToJenisPerubahan?: () => void;
  onNavigateToPercetakan?: () => void;
  onNavigateToOngoing?: () => void;
}

function getDefaultPillar(mode: StokInOutOngoingPanelMode): StokInOutOngoingPillar {
  if (mode === 'stock_io' || mode === 'jenis_perubahan') return 'in_out_jenis';
  if (mode === 'percetakan') return 'percetakan_vendor';
  if (mode === 'ongoing') return 'ongoing_pipeline';
  return 'gudang_katalog';
}

function getPanelHeading(mode: StokInOutOngoingPanelMode): {
  title: string;
  subtitle: string;
} {
  switch (mode) {
    case 'stok_gudang':
      return {
        title: 'Keselarasan Katalog S-SALUR, Gudang & Rantai Pasok',
        subtitle:
          'Deteksi selisih stok katalog vs total kontainer gudang serta item katalog tanpa alokasi rak awal.',
      };
    case 'lokasi_stok':
      return {
        title: 'Audit Master Lokasi Gudang & Ketersediaan Stok Lintas Modul',
        subtitle:
          'Deteksi lokasi tanpa jenis/keterangan standar, kapasitas gudang kosong & selisih alokasi katalog.',
      };
    case 'stock_io':
      return {
        title: 'Kepatuhan Jenis Perubahan & Kronologi Stock In/Out',
        subtitle:
          'Deteksi jenis perubahan liar belum terdaftar di master, format tanggal non-standar & mutasi loop.',
      };
    case 'jenis_perubahan':
      return {
        title: 'Kendali Terpadu Master Jenis Perubahan & Audit Log In/Out',
        subtitle:
          'Pastikan seluruh kategori keluar-masuk stok di log tercatat rapi beserta panduan arah (+ / - / ⇄).',
      };
    case 'percetakan':
      return {
        title: 'Kendali Direktori Mitra Percetakan & Referensi Produksi',
        subtitle:
          'Deteksi nama percetakan di log In/Out/Ongoing yang belum masuk master serta profil placeholder.',
      };
    case 'ongoing':
      return {
        title: 'Deteksi Dini Hambatan Pipeline, Dependensi & Kendala Ongoing',
        subtitle:
          'Identifikasi kartu 100% tuntas yang tertahan, kunci dependensi induk selesai & kendala butuh tindak lanjut.',
      };
  }
}

export const StokInOutOngoingGovernancePanel: React.FC<
  StokInOutOngoingGovernancePanelProps
> = ({
  mode,
  salurItems,
  stokItems,
  gudangList,
  lokasiList,
  stockIoRecords,
  jenisPerubahanList,
  percetakanList,
  ongoingCards,
  actorName = 'Admin Operasional Gudang',
  onUpdateSalurItems,
  onRefreshParentData,
  onShowToast,
  onNavigateToStok,
  onNavigateToLokasi,
  onNavigateToStockInOut,
  onNavigateToJenisPerubahan,
  onNavigateToPercetakan,
  onNavigateToOngoing,
}) => {
  const [activePillar, setActivePillar] = useState<StokInOutOngoingPillar>(() =>
    getDefaultPillar(mode)
  );
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [severityFilter, setSeverityFilter] = useState<
    'ALL' | StokInOutOngoingSeverity
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [syncTick, setSyncTick] = useState<number>(0);
  const [isHealing, setIsHealing] = useState<boolean>(false);

  useEffect(() => {
    setActivePillar(getDefaultPillar(mode));
  }, [mode]);

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(STOK_IN_OUT_ONGOING_GOVERNANCE_UPDATED_EVENT, bump);
    window.addEventListener('stok_salur_updated', bump);
    window.addEventListener('stock_in_out_updated', bump);
    window.addEventListener(ONGOING_SALUR_UPDATED_EVENT, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(
        STOK_IN_OUT_ONGOING_GOVERNANCE_UPDATED_EVENT,
        bump
      );
      window.removeEventListener('stok_salur_updated', bump);
      window.removeEventListener('stock_in_out_updated', bump);
      window.removeEventListener(ONGOING_SALUR_UPDATED_EVENT, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildStokInOutOngoingGovernanceDigest({
        salurItems,
        stokItems,
        gudangList,
        lokasiList,
        stockIoRecords,
        jenisPerubahanList,
        percetakanList,
        ongoingCards,
      }),
    [
      salurItems,
      stokItems,
      gudangList,
      lokasiList,
      stockIoRecords,
      jenisPerubahanList,
      percetakanList,
      ongoingCards,
      syncTick,
    ]
  );

  const pillarTabs: {
    key: StokInOutOngoingPillar;
    label: string;
    count: number;
    icon: React.FC<{ className?: string }>;
  }[] = [
    {
      key: 'gudang_katalog',
      label: 'Katalog ↔ Gudang',
      count: digest.gudangKatalogIssues.length,
      icon: Boxes,
    },
    {
      key: 'in_out_jenis',
      label: 'In/Out & Jenis',
      count: digest.inOutJenisIssues.length,
      icon: ArrowLeftRight,
    },
    {
      key: 'percetakan_vendor',
      label: 'Vendor Percetakan',
      count: digest.percetakanVendorIssues.length,
      icon: Printer,
    },
    {
      key: 'ongoing_pipeline',
      label: 'Pipeline Ongoing',
      count: digest.ongoingPipelineIssues.length,
      icon: Layers,
    },
  ];

  const activeIssuesRaw: StokInOutOngoingIssue[] = useMemo(() => {
    if (activePillar === 'gudang_katalog') return digest.gudangKatalogIssues;
    if (activePillar === 'in_out_jenis') return digest.inOutJenisIssues;
    if (activePillar === 'percetakan_vendor') return digest.percetakanVendorIssues;
    return digest.ongoingPipelineIssues;
  }, [activePillar, digest]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeIssuesRaw.filter((iss) => {
      if (severityFilter !== 'ALL' && iss.severity !== severityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        iss.title.toLowerCase().includes(q) ||
        iss.detail.toLowerCase().includes(q) ||
        iss.entityLabel.toLowerCase().includes(q)
      );
    });
  }, [activeIssuesRaw, severityFilter, searchQuery]);

  const handleHealPillar = (pillar: StokInOutOngoingPillar) => {
    if (isHealing) return;
    setIsHealing(true);
    try {
      if (pillar === 'gudang_katalog') {
        const res = executeOneClickHealGudangCatalogSync({
          salurItems,
          stokItems,
          lokasiList,
          onUpdateSalurItems,
          actorName,
        });
        onShowToast?.(
          `Gudang & Katalog diselaraskan: ${res.catalogSyncedCount} selisih katalog, ${res.stokAllocatedCount} alokasi baru & ${res.lokasiEnrichedCount} lokasi dilengkapi.`
        );
      } else if (pillar === 'in_out_jenis') {
        const res = executeOneClickHealStockIoAndJenisPerubahan({
          stockIoRecords,
          jenisPerubahanList,
          actorName,
        });
        onShowToast?.(
          `In/Out & Jenis ditertibkan: ${res.jenisRegisteredCount} jenis baru terdaftar, ${res.jenisEnrichedCount} panduan arah & ${res.datesNormalizedCount} tanggal diperbaiki.`
        );
      } else if (pillar === 'percetakan_vendor') {
        const res = executeOneClickHealPercetakanMaster({
          percetakanList,
          stockIoRecords,
          ongoingCards,
          actorName,
        });
        onShowToast?.(
          `Percetakan disinkronkan: ${res.vendorsRegisteredCount} mitra didaftarkan & ${res.profilesEnrichedCount} profil dilengkapi.`
        );
      } else {
        const res = executeOneClickHealOngoingPipelineBlockers({
          ongoingCards,
          actorName,
        });
        onShowToast?.(
          `Ongoing dilancarkan: ${res.advancedToDoneCount} kartu selesai, ${res.dependenciesUnlockedCount} dependensi dibuka, ${res.kendalaClosedCount} kendala ditutup.`
        );
      }
      onRefreshParentData?.();
      setSyncTick((t) => t + 1);
    } finally {
      setIsHealing(false);
    }
  };

  const handleHealAll = () => {
    if (isHealing) return;
    setIsHealing(true);
    try {
      const r1 = executeOneClickHealGudangCatalogSync({
        salurItems,
        stokItems,
        lokasiList,
        onUpdateSalurItems,
        actorName,
      });
      const r2 = executeOneClickHealStockIoAndJenisPerubahan({
        stockIoRecords,
        jenisPerubahanList,
        actorName,
      });
      const r3 = executeOneClickHealPercetakanMaster({
        percetakanList,
        stockIoRecords,
        ongoingCards,
        actorName,
      });
      const r4 = executeOneClickHealOngoingPipelineBlockers({
        ongoingCards,
        actorName,
      });
      const totalChanges =
        r1.catalogSyncedCount +
        r1.stokAllocatedCount +
        r1.lokasiEnrichedCount +
        r2.jenisRegisteredCount +
        r2.jenisEnrichedCount +
        r2.datesNormalizedCount +
        r3.vendorsRegisteredCount +
        r3.profilesEnrichedCount +
        r4.advancedToDoneCount +
        r4.dependenciesUnlockedCount +
        r4.kendalaClosedCount +
        r4.metadataFilledCount;

      onRefreshParentData?.();
      setSyncTick((t) => t + 1);
      onShowToast?.(
        totalChanges > 0
          ? `Perbaikan menyeluruh selesai (${totalChanges} penyesuaian diterapkan lintas stok, In/Out, percetakan & Ongoing).`
          : 'Seluruh 4 pilar Stok Gudang, In/Out, Percetakan & Ongoing sudah dalam kondisi selaras.'
      );
    } finally {
      setIsHealing(false);
    }
  };

  const heading = getPanelHeading(mode);
  const activeCanAutoFix = activeIssuesRaw.some((i) => i.canAutoFix);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
      {/* Header Row */}
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              digest.criticalCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                : digest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {digest.totalIssueCount > 0 ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
              {heading.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {heading.subtitle}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-300">
              <span className="font-mono tabular-nums font-semibold">
                {digest.totalIssueCount} temuan
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {digest.summaryMetrics.catalogSyncMismatchCount} selisih katalog
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {digest.summaryMetrics.unregisteredJenisCount} jenis liar
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {digest.summaryMetrics.openKendalaCount} kendala Ongoing
              </span>
              {digest.criticalCount > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {digest.criticalCount} kritis
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeCanAutoFix && (
            <button
              type="button"
              disabled={isHealing}
              onClick={() => handleHealPillar(activePillar)}
              className="px-3.5 py-2 rounded-xl bg-[#05828e] hover:bg-[#046c76] disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Perbaiki Pilar Ini (1-Klik)</span>
            </button>
          )}

          {digest.fixableCount > 0 && (
            <button
              type="button"
              disabled={isHealing}
              onClick={handleHealAll}
              className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isHealing ? 'animate-spin' : ''}`}
              />
              <span>Selaraskan Semua ({digest.fixableCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Rincian' : 'Lihat Rincian'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Interactive 4-Pillar Tabs & Quick Cross-Module Links */}
      <div className="px-5 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          {pillarTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activePillar === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setActivePillar(tab.key);
                  if (!isExpanded) setIsExpanded(true);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-white dark:bg-slate-900 text-[#05828e] dark:text-teal-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-80">
                  ({tab.count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {onNavigateToStok && mode !== 'stok_gudang' && (
            <button
              type="button"
              onClick={onNavigateToStok}
              className="text-slate-600 dark:text-slate-300 hover:text-[#05828e] dark:hover:text-teal-300 font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Stok Gudang</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onNavigateToLokasi && mode !== 'lokasi_stok' && (
            <button
              type="button"
              onClick={onNavigateToLokasi}
              className="text-slate-600 dark:text-slate-300 hover:text-[#05828e] dark:hover:text-teal-300 font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Lokasi Stok</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onNavigateToStockInOut && mode !== 'stock_io' && (
            <button
              type="button"
              onClick={onNavigateToStockInOut}
              className="text-slate-600 dark:text-slate-300 hover:text-[#05828e] dark:hover:text-teal-300 font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Stock In/Out</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onNavigateToJenisPerubahan && mode !== 'jenis_perubahan' && (
            <button
              type="button"
              onClick={onNavigateToJenisPerubahan}
              className="text-slate-600 dark:text-slate-300 hover:text-[#05828e] dark:hover:text-teal-300 font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Jenis Perubahan</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onNavigateToPercetakan && mode !== 'percetakan' && (
            <button
              type="button"
              onClick={onNavigateToPercetakan}
              className="text-slate-600 dark:text-slate-300 hover:text-[#05828e] dark:hover:text-teal-300 font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Percetakan</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
          {onNavigateToOngoing && mode !== 'ongoing' && (
            <button
              type="button"
              onClick={onNavigateToOngoing}
              className="text-slate-600 dark:text-slate-300 hover:text-[#05828e] dark:hover:text-teal-300 font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Ongoing S-SALUR</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Expandable Issue List */}
      {isExpanded && (
        <div className="p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg self-start">
              {(['ALL', 'KRITIS', 'PERINGATAN', 'INFO'] as const).map((sev) => (
                <button
                  key={sev}
                  type="button"
                  onClick={() => setSeverityFilter(sev)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    severityFilter === sev
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {sev === 'ALL'
                    ? 'Semua'
                    : sev === 'KRITIS'
                    ? 'Kritis'
                    : sev === 'PERINGATAN'
                    ? 'Peringatan'
                    : 'Info'}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari temuan di pilar ini..."
                className="w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#05828e]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {filteredIssues.length === 0 ? (
            <div className="py-8 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Seluruh Pilar Ini Sudah Selaras
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tidak ada hambatan atau selisih yang cocok dengan filter saat ini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
              {filteredIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span
                        className={`font-semibold ${
                          issue.severity === 'KRITIS'
                            ? 'text-rose-600 dark:text-rose-400'
                            : issue.severity === 'PERINGATAN'
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {issue.severity === 'KRITIS'
                          ? 'Kritis'
                          : issue.severity === 'PERINGATAN'
                          ? 'Peringatan'
                          : 'Info'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{issue.entityLabel}</span>
                    </div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      {issue.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {issue.detail}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Dampak: {issue.impact}
                    </p>
                  </div>

                  {issue.canAutoFix && (
                    <button
                      type="button"
                      disabled={isHealing}
                      onClick={() => handleHealPillar(issue.pillar)}
                      className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Perbaiki</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
