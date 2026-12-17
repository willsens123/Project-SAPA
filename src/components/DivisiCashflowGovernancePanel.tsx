import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { DonasiOrder } from '../donasiData';
import { IdentitasItem } from '../identitasData';
import {
  OngoingItemSalurCard,
  getOngoingItemSalurFromStorage,
} from '../ongoingItemSalurData';
import { PosKeuanganItem } from '../posKeuanganData';
import { SalurOrder, SalurProduct } from '../salurData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  AppView,
  DharmaPatronRutinItem,
  MutasiItem,
  PengeluaranItem,
  RekeningItem,
  VolunteerSSebarItem,
} from '../types';
import {
  DIVISI_CASHFLOW_GOVERNANCE_UPDATED_EVENT,
  DivisiCashflowIssue,
  DivisiCashflowPillar,
  DivisiCashflowSeverity,
  buildDivisiCashflowGovernanceDigest,
  executeOneClickHealArusKasIntegrity,
  executeOneClickHealFunMadAttribution,
  executeOneClickHealKeuPosAndRekening,
  executeOneClickHealPnbPublishingAndVolunteers,
} from '../utils/divisiCashflowGovernanceAuditHelper';

export type DivisiCashflowPanelMode = 'fun' | 'mad' | 'keu' | 'pnb' | 'arus_kas';

interface DivisiCashflowGovernancePanelProps {
  mode: DivisiCashflowPanelMode;
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  dharmaPatronList?: DharmaPatronRutinItem[];
  identitasList?: IdentitasItem[];
  posKeuanganList?: PosKeuanganItem[];
  mutasiItems?: MutasiItem[];
  pengeluaranList?: PengeluaranItem[];
  rekeningList?: RekeningItem[];
  volunteerSSebarList?: VolunteerSSebarItem[];
  ongoingCards?: OngoingItemSalurCard[];
  currentActorName?: string;
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdatePosKeuanganList?: (updated: PosKeuanganItem[]) => void;
  onUpdatePengeluaranList?: (updated: PengeluaranItem[]) => void;
  onUpdateRekeningList?: (updated: RekeningItem[]) => void;
  onBulkSaveVolunteerSSebar?: (updated: VolunteerSSebarItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

function getDefaultPillar(mode: DivisiCashflowPanelMode): DivisiCashflowPillar {
  if (mode === 'keu') return 'keu_pos';
  if (mode === 'pnb') return 'pnb_terbit';
  if (mode === 'arus_kas') return 'arus_kas';
  return 'fun_mad';
}

function getModeTitle(mode: DivisiCashflowPanelMode): {
  title: string;
  subtitle: string;
} {
  switch (mode) {
    case 'fun':
      return {
        title: 'Kendali Terpadu Divisi FUN & Sebaran Buku Gratis',
        subtitle:
          'Deteksi dini klasifikasi item FUN vs MAD, kelengkapan wilayah Nusantara & piutang Dharma Patron.',
      };
    case 'mad':
      return {
        title: 'Kendali Terpadu Divisi MAD & Omzet Berbayar',
        subtitle:
          'Validasi keselarasan omzet buku berbayar, sebaran kota/provinsi & dukungan target penjualan.',
      };
    case 'keu':
      return {
        title: 'Kendali Terpadu Divisi KEU & Pos Keuangan',
        subtitle:
          'Audit sinkronisasi totalMasuk/totalKeluar Pos Keuangan, pengeluaran tanpa Pos & rekening mutasi.',
      };
    case 'pnb':
      return {
        title: 'Kendali Terpadu Divisi PNB & Relawan A-AJAK',
        subtitle:
          'Deteksi buku tanpa tahun terbit, proyek Ongoing selesai belum masuk katalog & profil relawan S-Sebar.',
      };
    case 'arus_kas':
      return {
        title: 'Kendali Integritas Dashboard Arus Kas',
        subtitle:
          'Cegah double-counting mutasi vs pengeluaran, normalkan format tanggal & klasifikasi sumber dana kas.',
      };
  }
}

export const DivisiCashflowGovernancePanel: React.FC<
  DivisiCashflowGovernancePanelProps
> = ({
  mode,
  salurItems,
  salurOrders = [],
  donasiOrders = [],
  transaksiAjarList = [],
  dharmaPatronList = [],
  identitasList = [],
  posKeuanganList,
  mutasiItems = [],
  pengeluaranList = [],
  rekeningList,
  volunteerSSebarList,
  ongoingCards,
  currentActorName = 'Admin Operasional',
  onUpdateSalurItems,
  onUpdateSalurOrders,
  onUpdatePosKeuanganList,
  onUpdatePengeluaranList,
  onUpdateRekeningList,
  onBulkSaveVolunteerSSebar,
  onUpdateMutasiItems,
  onNavigateView,
  onShowToast,
}) => {
  const [activePillar, setActivePillar] = useState<DivisiCashflowPillar>(
    getDefaultPillar(mode)
  );
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [severityFilter, setSeverityFilter] = useState<
    'ALL' | DivisiCashflowSeverity
  >('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [syncTick, setSyncTick] = useState<number>(0);
  const [isHealing, setIsHealing] = useState<boolean>(false);

  useEffect(() => {
    setActivePillar(getDefaultPillar(mode));
  }, [mode]);

  useEffect(() => {
    const handleRefresh = () => setSyncTick((t) => t + 1);
    window.addEventListener(
      DIVISI_CASHFLOW_GOVERNANCE_UPDATED_EVENT,
      handleRefresh
    );
    window.addEventListener('storage', handleRefresh);
    return () => {
      window.removeEventListener(
        DIVISI_CASHFLOW_GOVERNANCE_UPDATED_EVENT,
        handleRefresh
      );
      window.removeEventListener('storage', handleRefresh);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildDivisiCashflowGovernanceDigest({
        salurItems,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        dharmaPatronList,
        identitasList,
        posKeuanganList,
        mutasiItems,
        pengeluaranList,
        rekeningList,
        volunteerSSebarList,
        ongoingCards: ongoingCards ?? getOngoingItemSalurFromStorage(),
      }),
    [
      salurItems,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      dharmaPatronList,
      identitasList,
      posKeuanganList,
      mutasiItems,
      pengeluaranList,
      rekeningList,
      volunteerSSebarList,
      ongoingCards,
      syncTick,
    ]
  );

  const pillarTabs: {
    key: DivisiCashflowPillar;
    label: string;
    count: number;
    icon: React.FC<{ className?: string }>;
  }[] = [
    {
      key: 'fun_mad',
      label: 'FUN & MAD',
      count: digest.funMadIssues.length,
      icon: Layers,
    },
    {
      key: 'keu_pos',
      label: 'KEU Pos & Bank',
      count: digest.keuPosIssues.length,
      icon: Wallet,
    },
    {
      key: 'pnb_terbit',
      label: 'PNB Terbit & A-AJAK',
      count: digest.pnbTerbitIssues.length,
      icon: BookOpen,
    },
    {
      key: 'arus_kas',
      label: 'Arus Kas',
      count: digest.arusKasIssues.length,
      icon: TrendingUp,
    },
  ];

  const activeIssuesRaw: DivisiCashflowIssue[] = useMemo(() => {
    if (activePillar === 'fun_mad') return digest.funMadIssues;
    if (activePillar === 'keu_pos') return digest.keuPosIssues;
    if (activePillar === 'pnb_terbit') return digest.pnbTerbitIssues;
    return digest.arusKasIssues;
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

  const handleExecutePillarHeal = (pillar: DivisiCashflowPillar) => {
    if (isHealing) return;
    setIsHealing(true);
    try {
      if (pillar === 'fun_mad') {
        const res = executeOneClickHealFunMadAttribution({
          salurItems,
          salurOrders,
          identitasList,
          onUpdateSalurItems,
          onUpdateSalurOrders,
          actorName: currentActorName,
        });
        onShowToast?.(
          `FUN & MAD diselaraskan: ${res.itemsUpdated} item S-SALUR dan ${res.ordersUpdated} order diperbaiki`
        );
      } else if (pillar === 'keu_pos') {
        const res = executeOneClickHealKeuPosAndRekening({
          posKeuanganList,
          pengeluaranList,
          mutasiItems,
          salurOrders,
          donasiOrders,
          transaksiAjarList,
          rekeningList,
          onUpdatePosKeuanganList,
          onUpdatePengeluaranList,
          onUpdateRekeningList,
          actorName: currentActorName,
        });
        onShowToast?.(
          `KEU diselaraskan: ${res.pengeluaranMapped} pengeluaran dipetakan, ${res.posUpdated} Pos Keuangan dihitung ulang & ${res.rekeningAdded} rekening baru didaftarkan`
        );
      } else if (pillar === 'pnb_terbit') {
        const res = executeOneClickHealPnbPublishingAndVolunteers({
          salurItems,
          volunteerSSebarList,
          ongoingCards,
          onUpdateSalurItems,
          onBulkSaveVolunteerSSebar,
          actorName: currentActorName,
        });
        onShowToast?.(
          `PNB diperbarui: ${res.itemsEnriched} tahun terbit dilengkapi, ${res.promotedCount} item Ongoing diterbitkan & ${res.volunteersUpdated} relawan dirapikan`
        );
      } else {
        const res = executeOneClickHealArusKasIntegrity({
          mutasiItems,
          pengeluaranList,
          onUpdateMutasiItems,
          onUpdatePengeluaranList,
          actorName: currentActorName,
        });
        onShowToast?.(
          `Arus Kas disehatkan: ${res.datesNormalized} tanggal dinormalkan, ${res.linksFixed} tautan anti-duplikasi diperbaiki & ${res.descriptionsEnriched} sumber kas dilengkapi`
        );
      }
      setSyncTick((t) => t + 1);
    } finally {
      setIsHealing(false);
    }
  };

  const handleHealAllPillars = () => {
    if (isHealing) return;
    setIsHealing(true);
    try {
      const r1 = executeOneClickHealFunMadAttribution({
        salurItems,
        salurOrders,
        identitasList,
        onUpdateSalurItems,
        onUpdateSalurOrders,
        actorName: currentActorName,
      });
      const r2 = executeOneClickHealKeuPosAndRekening({
        posKeuanganList,
        pengeluaranList,
        mutasiItems,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        rekeningList,
        onUpdatePosKeuanganList,
        onUpdatePengeluaranList,
        onUpdateRekeningList,
        actorName: currentActorName,
      });
      const r3 = executeOneClickHealPnbPublishingAndVolunteers({
        salurItems: r1.updatedItems,
        volunteerSSebarList,
        ongoingCards,
        onUpdateSalurItems,
        onBulkSaveVolunteerSSebar,
        actorName: currentActorName,
      });
      const r4 = executeOneClickHealArusKasIntegrity({
        mutasiItems,
        pengeluaranList: r2.updatedPengeluaranList,
        onUpdateMutasiItems,
        onUpdatePengeluaranList,
        actorName: currentActorName,
      });

      const totalTouched =
        r1.itemsUpdated +
        r1.ordersUpdated +
        r2.pengeluaranMapped +
        r2.posUpdated +
        r2.rekeningAdded +
        r3.itemsEnriched +
        r3.promotedCount +
        r3.volunteersUpdated +
        r4.datesNormalized +
        r4.linksFixed +
        r4.descriptionsEnriched;

      onShowToast?.(
        `Perbaikan menyeluruh selesai: ${totalTouched} pembaruan diterapkan di FUN, KEU, MAD, PNB & Arus Kas`
      );
      setSyncTick((t) => t + 1);
    } finally {
      setIsHealing(false);
    }
  };

  const headerCopy = getModeTitle(mode);
  const activeFixableCount = activeIssuesRaw.filter((i) => i.canAutoFix).length;

  const getPillarActionTarget = (
    pillar: DivisiCashflowPillar
  ): { label: string; view: AppView } => {
    if (pillar === 'fun_mad') {
      return { label: 'Buka Transaksi S-SALUR', view: 'transaksiSalur' };
    }
    if (pillar === 'keu_pos') {
      return { label: 'Buka Pos Keuangan', view: 'posKeuangan' };
    }
    if (pillar === 'pnb_terbit') {
      return { label: 'Buka Ongoing PNB', view: 'ongoingCreateItemSalur' };
    }
    return { label: 'Buka Mutasi Bank', view: 'mutasi' };
  };

  const navTarget = getPillarActionTarget(activePillar);

  return (
    <section
      aria-label={headerCopy.title}
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden transition-colors"
    >
      {/* Top Bar Summary */}
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
              {headerCopy.title}
            </h3>
            <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
            {digest.totalIssueCount === 0 ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Semua sumber data sinkron
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                <AlertTriangle className="w-3.5 h-3.5" />
                {digest.totalIssueCount} temuan
                {digest.criticalCount > 0
                  ? ` (${digest.criticalCount} kritis)`
                  : ''}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {headerCopy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {digest.fixableCount > 0 && (
            <button
              type="button"
              disabled={isHealing}
              onClick={() => handleExecutePillarHeal(activePillar)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#008d91] hover:bg-[#007478] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>
                Perbaiki 1-Klik (
                {activeFixableCount > 0
                  ? activeFixableCount
                  : digest.fixableCount}
                )
              </span>
            </button>
          )}
          {digest.fixableCount > activeFixableCount && (
            <button
              type="button"
              disabled={isHealing}
              onClick={handleHealAllPillars}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#008d91] text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Selaraskan Semua Pilar</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Ringkas' : 'Lihat Detail Audit'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Live Numeric Summary Strip (tabular-nums, no static pills) */}
      <div className="px-5 py-3 bg-slate-50/70 dark:bg-slate-800/40 grid grid-cols-2 md:grid-cols-4 gap-4 border-b border-slate-100 dark:border-slate-800 text-xs">
        <div className="min-w-0">
          <div className="text-slate-500 dark:text-slate-400 truncate">
            Omzet S-SALUR Nyata · Qty
          </div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            Rp{digest.metrics.liveSalurPaidOmzet.toLocaleString('id-ID')} ·{' '}
            {digest.metrics.liveSalurPaidQty + digest.metrics.liveSalurFreeQty} eks
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-slate-500 dark:text-slate-400 truncate">
            Total Saldo Pos Keuangan
          </div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            Rp{digest.metrics.livePosTotalSaldo.toLocaleString('id-ID')} ·{' '}
            {digest.metrics.posDriftCount} selisih
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-slate-500 dark:text-slate-400 truncate">
            PNB Belum Terbit · Relawan Aktif
          </div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            {digest.metrics.pnbDoneUnpublishedCount} naskah ·{' '}
            {digest.metrics.pnbActiveVolunteerCount} relawan
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-slate-500 dark:text-slate-400 truncate">
            Net Arus Kas · Risiko Ganda
          </div>
          <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            Rp{digest.metrics.arusKasNetTotal.toLocaleString('id-ID')} ·{' '}
            {digest.metrics.arusKasDoubleCountRiskCount} risiko
          </div>
        </div>
      </div>

      {/* Expandable Interactive Pillar Inspector */}
      {isExpanded && (
        <div className="p-5 space-y-4">
          {/* Segmented Pillar Switcher + Filters */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
              {pillarTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activePillar === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActivePillar(tab.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-[#008d91] dark:text-teal-400 shadow-2xs font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                    <span className="font-mono tabular-nums opacity-75">
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari temuan..."
                  className="pl-8 pr-7 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 outline-none focus:border-[#008d91]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['ALL', 'CRITICAL', 'WARNING'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      severityFilter === sev
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {sev === 'ALL'
                      ? 'Semua'
                      : sev === 'CRITICAL'
                      ? 'Kritis'
                      : 'Peringatan'}
                  </button>
                ))}
              </div>

              {onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView(navTarget.view)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#008d91] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>{navTarget.label}</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Issue Rows (hairline divided, no nested card clutter) */}
          {filteredIssues.length === 0 ? (
            <div className="py-6 text-center border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto mb-1.5" />
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Tidak ada hambatan yang perlu ditindak pada pilar ini.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              {filteredIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold ${
                          issue.severity === 'CRITICAL'
                            ? 'text-rose-700 dark:text-rose-400'
                            : issue.severity === 'WARNING'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-sky-700 dark:text-sky-400'
                        }`}
                      >
                        {issue.severity === 'CRITICAL'
                          ? 'KRITIS'
                          : issue.severity === 'WARNING'
                          ? 'PERINGATAN'
                          : 'INFO'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="text-slate-500 dark:text-slate-400 font-medium">
                        {issue.entityLabel}
                      </span>
                    </div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                      {issue.title}
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      {issue.detail} — <span className="italic">{issue.impact}</span>
                    </p>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    {issue.canAutoFix ? (
                      <button
                        type="button"
                        disabled={isHealing}
                        onClick={() => handleExecutePillarHeal(issue.pillar)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#008d91] hover:bg-[#007478] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Perbaiki 1-Klik</span>
                      </button>
                    ) : (
                      onNavigateView && (
                        <button
                          type="button"
                          onClick={() =>
                            onNavigateView(
                              issue.id.includes('patron')
                                ? 'listDharmaPatronRutin'
                                : 'laporanKeuangan'
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#008d91] text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <span>Tinjau Modul</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
