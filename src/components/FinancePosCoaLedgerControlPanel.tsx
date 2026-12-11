import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  Link2,
  Receipt,
  Scale,
  Search,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppView,
  MutasiItem,
  PengeluaranItem,
} from '../types';
import { PosKeuanganItem } from '../posKeuanganData';
import { PosPemasukanGroup } from '../posPemasukanData';
import { PosPengeluaranGroup } from '../posPengeluaranData';
import { KebutuhanPengeluaranItem } from '../kebutuhanPengeluaranData';
import { CoaAccount } from '../accountingData';
import {
  BukuBesarAnomalyItem,
  FinancePosCoaLedgerDigest,
  PengeluaranComplianceIssueItem,
  executeOneClickAutoLinkAndHealPengeluaran,
  executeOneClickHealCoaMasterAndKebutuhan,
  executeOneClickNormalizePosAndLinkCoa,
  executeOneClickReclassifyFallbackLedgerAndSync,
  executeOneClickSinglePengeluaranLink,
} from '../utils/financePosCoaLedgerAuditHelper';

export type FinanceControlPanelMode =
  | 'pos'
  | 'coa'
  | 'pengeluaran'
  | 'buku_besar';

type PanelTabKey =
  | 'pos_alokasi'
  | 'coa_kebutuhan'
  | 'pengeluaran_bon'
  | 'buku_besar';

interface FinancePosCoaLedgerControlPanelProps {
  mode: FinanceControlPanelMode;
  digest: FinancePosCoaLedgerDigest;
  posKeuanganList: PosKeuanganItem[];
  posPemasukanList: PosPemasukanGroup[];
  posPengeluaranList: PosPengeluaranGroup[];
  kebutuhanList: KebutuhanPengeluaranItem[];
  coaList: CoaAccount[];
  pengeluaranList: PengeluaranItem[];
  mutasiItems: MutasiItem[];
  currentActorName?: string;
  onUpdatePosKeuangan?: (updated: PosKeuanganItem[]) => void;
  onUpdatePosPemasukan?: (updated: PosPemasukanGroup[]) => void;
  onUpdatePosPengeluaran?: (updated: PosPengeluaranGroup[]) => void;
  onUpdateKebutuhanList?: (updated: KebutuhanPengeluaranItem[]) => void;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  onUpdateMutasi?: (updated: MutasiItem[]) => void;
  onOpenBuktiBon?: (item: PengeluaranItem) => void;
  onEditPengeluaran?: (item: PengeluaranItem) => void;
  onInspectLedgerAccount?: (noAkun: string) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

function getDefaultTab(mode: FinanceControlPanelMode): PanelTabKey {
  switch (mode) {
    case 'pos':
      return 'pos_alokasi';
    case 'coa':
      return 'coa_kebutuhan';
    case 'pengeluaran':
      return 'pengeluaran_bon';
    case 'buku_besar':
      return 'buku_besar';
  }
}

function getModeTitle(mode: FinanceControlPanelMode): {
  title: string;
  subtitle: string;
} {
  switch (mode) {
    case 'pos':
      return {
        title: 'Kendali Alokasi Pos Keuangan & Tautan COA',
        subtitle:
          'Validasi porsi alokasi 100% dan kelengkapan akun COA Aktiva di seluruh Pos Keuangan, Pemasukan, dan Pengeluaran',
      };
    case 'coa':
      return {
        title: 'Kendali Master COA & Kebutuhan Pengeluaran',
        subtitle:
          'Deteksi dini akun COA yatim, posisi normal saldo D/K, neraca saldo awal, dan pemetaan kebutuhan biaya',
      };
    case 'pengeluaran':
      return {
        title: 'Kendali Pengeluaran, Bukti Bon & Mutasi Debit',
        subtitle:
          'Audit kepatuhan bukti nota, kelengkapan pos keluar, dan pencocokan 1-klik ke mutasi bank debit',
      };
    case 'buku_besar':
      return {
        title: 'Kendali Integritas Buku Besar & Neraca Saldo',
        subtitle:
          'Pantau akun bersaldo terbalik, posting akun sementara (fallback COA), dan keselarasan saldo Kas dengan Pos Keuangan',
      };
  }
}

export const FinancePosCoaLedgerControlPanel: React.FC<
  FinancePosCoaLedgerControlPanelProps
> = ({
  mode,
  digest,
  posKeuanganList,
  posPemasukanList,
  posPengeluaranList,
  kebutuhanList,
  coaList,
  pengeluaranList,
  mutasiItems,
  currentActorName = 'Admin Keuangan',
  onUpdatePosKeuangan,
  onUpdatePosPemasukan,
  onUpdatePosPengeluaran,
  onUpdateKebutuhanList,
  onUpdateCoaList,
  onUpdatePengeluaran,
  onUpdateMutasi,
  onOpenBuktiBon,
  onEditPengeluaran,
  onInspectLedgerAccount,
  onNavigateView,
  onShowToast,
}) => {
  const modeIssueCount = useMemo(() => {
    if (mode === 'pos') return digest.pillar1IssueCount;
    if (mode === 'coa') return digest.pillar2IssueCount;
    if (mode === 'pengeluaran') return digest.pillar3IssueCount;
    return digest.pillar4IssueCount;
  }, [mode, digest]);

  const [isExpanded, setIsExpanded] = useState<boolean>(modeIssueCount > 0);
  const [activeTab, setActiveTab] = useState<PanelTabKey>(() =>
    getDefaultTab(mode)
  );
  const [searchQuery, setSearchQuery] = useState('');

  const { title, subtitle } = getModeTitle(mode);

  const handleNormalizePosAndCoa = () => {
    const res = executeOneClickNormalizePosAndLinkCoa(
      posKeuanganList,
      posPemasukanList,
      posPengeluaranList,
      coaList,
      onUpdatePosKeuangan,
      onUpdatePosPemasukan,
      onUpdatePosPengeluaran,
      onUpdateCoaList,
      currentActorName
    );
    if (res.normalizedGroupsCount > 0 || res.linkedPosCoaCount > 0) {
      onShowToast?.(
        `${res.normalizedGroupsCount} grup dinormalisasi ke 100% dan ${res.linkedPosCoaCount} Pos ditautkan ke COA Aktiva.`
      );
    } else {
      onShowToast?.('Seluruh alokasi Pos Keuangan & tautan COA sudah sesuai 100%.');
    }
  };

  const handleHealCoaAndKebutuhan = () => {
    const res = executeOneClickHealCoaMasterAndKebutuhan(
      coaList,
      digest.coaMasterIssues,
      kebutuhanList,
      posPengeluaranList,
      onUpdateCoaList,
      onUpdateKebutuhanList,
      currentActorName
    );
    if (res.addedOrFixedCoaCount > 0 || res.fixedKebutuhanCount > 0) {
      onShowToast?.(
        `${res.addedOrFixedCoaCount} akun COA diperbaiki/didaftarkan dan ${res.fixedKebutuhanCount} Kebutuhan Pengeluaran dilengkapi.`
      );
    } else {
      onShowToast?.('Master COA & pemetaan Kebutuhan Pengeluaran sudah rapi.');
    }
  };

  const handleAutoLinkAndHealPengeluaran = () => {
    const res = executeOneClickAutoLinkAndHealPengeluaran(
      pengeluaranList,
      mutasiItems,
      digest.pengeluaranComplianceIssues,
      onUpdatePengeluaran,
      onUpdateMutasi,
      currentActorName
    );
    if (res.linkedMutasiCount > 0 || res.healedMetadataCount > 0) {
      onShowToast?.(
        `${res.linkedMutasiCount} pengeluaran ditautkan ke Mutasi DB dan ${res.healedMetadataCount} metadata Pos/Divisi dilengkapi.`
      );
    } else {
      onShowToast?.(
        'Belum ada kandidat mutasi DB atau pos keluar baru yang dapat otomatis dilengkapi.'
      );
    }
  };

  const handleSinglePengeluaranFix = (issue: PengeluaranComplianceIssueItem) => {
    if (issue.issueType === 'missing_bon') {
      if (onOpenBuktiBon) {
        onOpenBuktiBon(issue.item);
      } else if (onEditPengeluaran) {
        onEditPengeluaran(issue.item);
      }
      return;
    }
    if (issue.issueType === 'invalid_nominal') {
      onEditPengeluaran?.(issue.item);
      return;
    }
    const ok = executeOneClickSinglePengeluaranLink(
      issue,
      pengeluaranList,
      mutasiItems,
      onUpdatePengeluaran,
      onUpdateMutasi,
      currentActorName
    );
    if (ok) {
      onShowToast?.(
        `Pengeluaran No. ${issue.item.no || '-'} berhasil diperbaiki & disinkronkan.`
      );
    }
  };

  const handleBatchReclassifyLedger = () => {
    const res = executeOneClickReclassifyFallbackLedgerAndSync(
      digest.bukuBesarAnomalies,
      currentActorName
    );
    if (res.reclassifiedCount > 0) {
      onShowToast?.(
        `${res.reclassifiedCount} baris Buku Besar dari COA sementara berhasil direklasifikasi.`
      );
    } else {
      onShowToast?.('Tidak ada baris COA sementara yang perlu direklasifikasi.');
    }
  };

  const handleSingleLedgerFix = (anom: BukuBesarAnomalyItem) => {
    if (anom.issueType === 'fallback_coa_posting') {
      const res = executeOneClickReclassifyFallbackLedgerAndSync(
        [anom],
        currentActorName
      );
      if (res.reclassifiedCount > 0) {
        onShowToast?.(
          `Jurnal ${anom.entry?.nomorJurnal || ''} direklasifikasi ke ${anom.suggestedCoaCode}.`
        );
      }
      return;
    }
    if (anom.noAkun && anom.noAkun !== 'TOTAL' && anom.noAkun !== '1000x') {
      onInspectLedgerAccount?.(anom.noAkun);
    } else if (onNavigateView) {
      onNavigateView('posKeuangan');
    }
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredPosAllocations = useMemo(() => {
    if (!q) return digest.posAllocationIssues;
    return digest.posAllocationIssues.filter((i) =>
      `${i.groupName} ${i.reason} ${i.kind}`.toLowerCase().includes(q)
    );
  }, [digest.posAllocationIssues, q]);

  const filteredPosCoaGaps = useMemo(() => {
    if (!q) return digest.posKeuanganCoaGaps;
    return digest.posKeuanganCoaGaps.filter((i) =>
      `${i.posItem.namaPos} ${i.suggestedCoaNo} ${i.reason}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.posKeuanganCoaGaps, q]);

  const filteredCoaIssues = useMemo(() => {
    if (!q) return digest.coaMasterIssues;
    return digest.coaMasterIssues.filter((i) =>
      `${i.noAkun} ${i.namaAkun} ${i.sourceHint} ${i.reason}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.coaMasterIssues, q]);

  const filteredKebutuhanIssues = useMemo(() => {
    if (!q) return digest.kebutuhanMappingIssues;
    return digest.kebutuhanMappingIssues.filter((i) =>
      `${i.item.kebutuhan} ${i.item.posPengeluaran} ${i.reason}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.kebutuhanMappingIssues, q]);

  const filteredPengeluaranIssues = useMemo(() => {
    if (!q) return digest.pengeluaranComplianceIssues;
    return digest.pengeluaranComplianceIssues.filter((i) =>
      `${i.item.no} ${i.item.kebutuhan} ${i.item.keterangan} ${i.item.dikeluarkan} ${i.reason}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.pengeluaranComplianceIssues, q]);

  const filteredLedgerAnomalies = useMemo(() => {
    if (!q) return digest.bukuBesarAnomalies;
    return digest.bukuBesarAnomalies.filter((i) =>
      `${i.noAkun} ${i.namaAkun} ${i.reason} ${i.entry?.nomorJurnal || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.bukuBesarAnomalies, q]);

  const tabs: Array<{
    key: PanelTabKey;
    label: string;
    count: number;
  }> = [
    {
      key: 'pos_alokasi',
      label: 'Pos & Alokasi',
      count: digest.pillar1IssueCount,
    },
    {
      key: 'coa_kebutuhan',
      label: 'COA & Kebutuhan',
      count: digest.pillar2IssueCount,
    },
    {
      key: 'pengeluaran_bon',
      label: 'Pengeluaran & Bon',
      count: digest.pillar3IssueCount,
    },
    {
      key: 'buku_besar',
      label: 'Buku Besar',
      count: digest.pillar4IssueCount,
    },
  ];

  return (
    <section
      aria-label={title}
      className="w-full mb-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
    >
      {/* Header Strip */}
      <div className="px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
              digest.totalAllIssues > 0
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800/60 text-amber-700 dark:text-amber-300'
                : 'bg-teal-50 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800/60 text-[#05828e] dark:text-teal-300'
            }`}
          >
            <Scale className="w-4.5 h-4.5" />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
              <h3 className="text-sm sm:text-[15px] font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {title}
              </h3>
              <span className="text-xs text-slate-400 dark:text-slate-500">·</span>
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  digest.totalAllIssues > 0
                    ? 'text-amber-700 dark:text-amber-300'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {digest.totalAllIssues > 0
                  ? `${digest.totalAllIssues} temuan aktif`
                  : 'Semua pilar seimbang'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {subtitle}
            </p>
          </div>
        </div>

        {/* Right Header Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {digest.pillar1IssueCount > 0 && (
            <button
              type="button"
              onClick={handleNormalizePosAndCoa}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Rapikan Pos &amp; COA ({digest.pillar1IssueCount})</span>
            </button>
          )}

          {digest.pillar2IssueCount > 0 && (
            <button
              type="button"
              onClick={handleHealCoaAndKebutuhan}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Pulihkan COA ({digest.pillar2IssueCount})</span>
            </button>
          )}

          {(digest.unlinkedPengeluaranWithCandidateCount > 0 ||
            digest.missingPosOrDivisiPengeluaranCount > 0) && (
            <button
              type="button"
              onClick={handleAutoLinkAndHealPengeluaran}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                Tautkan Pengeluaran (
                {digest.unlinkedPengeluaranWithCandidateCount +
                  digest.missingPosOrDivisiPengeluaranCount}
                )
              </span>
            </button>
          )}

          {digest.fallbackPostingCount > 0 && (
            <button
              type="button"
              onClick={handleBatchReclassifyLedger}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>
                Reklasifikasi Buku Besar ({digest.fallbackPostingCount})
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Detail' : 'Lihat Detail'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-slate-200 dark:border-slate-800 px-4 py-4 sm:px-5 space-y-4">
          {/* 4-Column Contextual KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => setActiveTab('pos_alokasi')}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                activeTab === 'pos_alokasi'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium">Pos &amp; Alokasi 100%</span>
                <Wallet className="w-4 h-4 text-[#05828e]" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {digest.pillar1IssueCount}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {digest.posAllocationIssues.length} porsi ·{' '}
                  {digest.posKeuanganCoaGaps.length} taut COA
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('coa_kebutuhan')}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                activeTab === 'coa_kebutuhan'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium">COA &amp; Kebutuhan</span>
                <Layers className="w-4 h-4 text-[#05828e]" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {digest.pillar2IssueCount}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {digest.coaMasterIssues.length} COA ·{' '}
                  {digest.kebutuhanMappingIssues.length} kebutuhan
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('pengeluaran_bon')}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                activeTab === 'pengeluaran_bon'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium">Pengeluaran &amp; Bon</span>
                <Receipt className="w-4 h-4 text-[#05828e]" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {digest.pillar3IssueCount}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {digest.unlinkedPengeluaranWithCandidateCount} mutasi ·{' '}
                  {digest.missingBonCount} bon
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('buku_besar')}
              className={`text-left rounded-xl border p-3.5 transition-colors cursor-pointer ${
                activeTab === 'buku_besar'
                  ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/20'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="font-medium">Buku Besar &amp; Neraca</span>
                <BookOpen className="w-4 h-4 text-[#05828e]" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {digest.pillar4IssueCount}
                </span>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {digest.journalCount} jurnal ·{' '}
                  {Math.abs(digest.ledgerDiff) < 1
                    ? 'Seimbang'
                    : `Selisih Rp${Math.abs(
                        Math.round(digest.ledgerDiff)
                      ).toLocaleString('id-ID')}`}
                </span>
              </div>
            </button>
          </div>

          {/* Segmented Tabs + Search + Cross-Module Nav */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-x-auto">
              {tabs.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`font-mono tabular-nums ${
                        tab.count > 0
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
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
                  placeholder="Cari akun, pos, pengeluaran..."
                  className="pl-8 pr-7 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#05828e] w-56"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {onNavigateView && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onNavigateView('posKeuangan')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] hover:text-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                  >
                    <span>Pos Keuangan</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateView('coa')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] hover:text-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                  >
                    <span>COA</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateView('pengeluaran')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] hover:text-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                  >
                    <span>Pengeluaran</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateView('laporanKeuangan')}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#05828e] hover:text-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                  >
                    <span>Buku Besar</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Tab Content List */}
          <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {activeTab === 'pos_alokasi' && (
              <>
                {filteredPosAllocations.length === 0 &&
                filteredPosCoaGaps.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Seluruh Pos Keuangan, Pemasukan, dan Pengeluaran tervalidasi 100%
                    </p>
                    <p>
                      Setiap grup alokasi sudah tepat 100% dan semua Pos Keuangan tertaut ke akun COA Aktiva.
                    </p>
                  </div>
                ) : (
                  <>
                    {filteredPosAllocations.map((iss) => (
                      <div
                        key={iss.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-amber-700 dark:text-amber-300">
                              {iss.kind === 'pemasukan'
                                ? 'Pos Pemasukan'
                                : 'Pos Pengeluaran'}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {iss.groupName}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              Total {iss.totalPercent}% ({iss.allocationCount} pos)
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            {iss.reason}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleNormalizePosAndCoa}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Normalisasi 100%
                        </button>
                      </div>
                    ))}
                    {filteredPosCoaGaps.map((gap) => (
                      <div
                        key={gap.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-amber-700 dark:text-amber-300">
                              Pos Keuangan
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {gap.posItem.namaPos}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                              Saran COA {gap.suggestedCoaNo} ({gap.suggestedCoaName})
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            {gap.reason}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleNormalizePosAndCoa}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Tautkan COA Aktiva
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}

            {activeTab === 'coa_kebutuhan' && (
              <>
                {filteredCoaIssues.length === 0 &&
                filteredKebutuhanIssues.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Master COA &amp; Kebutuhan Pengeluaran dalam kondisi sehat
                    </p>
                    <p className="font-mono tabular-nums">
                      Saldo Awal Debet Rp{' '}
                      {Math.round(digest.openingTrialBalanceDebet).toLocaleString(
                        'id-ID'
                      )}{' '}
                      · Kredit Rp{' '}
                      {Math.round(
                        digest.openingTrialBalanceKredit
                      ).toLocaleString('id-ID')}
                    </p>
                  </div>
                ) : (
                  <>
                    {filteredCoaIssues.map((iss) => (
                      <div
                        key={iss.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`font-semibold ${
                                iss.severity === 'kritis'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {iss.severity === 'kritis' ? 'Kritis' : 'Tinjau'}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                              {iss.noAkun}
                            </span>
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {iss.namaAkun}
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {iss.sourceHint}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            {iss.reason}
                          </p>
                        </div>

                        {iss.issueType !== 'opening_balance_imbalance' ? (
                          <button
                            type="button"
                            onClick={handleHealCoaAndKebutuhan}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {iss.issueType === 'missing_coa'
                              ? 'Daftarkan Akun COA'
                              : 'Perbaiki Master COA'}
                          </button>
                        ) : (
                          onNavigateView && (
                            <button
                              type="button"
                              onClick={() => onNavigateView('coa')}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Tinjau Saldo Awal COA
                            </button>
                          )
                        )}
                      </div>
                    ))}
                    {filteredKebutuhanIssues.map((iss) => (
                      <div
                        key={iss.id}
                        className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-semibold text-amber-700 dark:text-amber-300">
                              Kebutuhan Pengeluaran
                            </span>
                            <span className="text-slate-300 dark:text-slate-600">
                              ·
                            </span>
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {iss.item.kebutuhan}
                            </span>
                            {iss.suggestedCoaNo && (
                              <>
                                <span className="text-slate-300 dark:text-slate-600">
                                  ·
                                </span>
                                <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                  Saran COA {iss.suggestedCoaNo}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                            {iss.reason}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleHealCoaAndKebutuhan}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Lengkapi Pemetaan
                        </button>
                      </div>
                    ))}
                  </>
                )}
              </>
            )}

            {activeTab === 'pengeluaran_bon' && (
              <>
                {filteredPengeluaranIssues.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Seluruh Pengeluaran patuh bukti bon, pos keluar, &amp; mutasi debit
                    </p>
                    <p>
                      Tidak ditemukan antrean pengeluaran tanpa pos atau kandidat mutasi tertunda.
                    </p>
                  </div>
                ) : (
                  filteredPengeluaranIssues.slice(0, 40).map((iss) => (
                    <div
                      key={iss.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              iss.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {iss.issueType === 'unlinked_mutasi'
                              ? 'Belum Taut Mutasi'
                              : iss.issueType === 'missing_bon'
                              ? 'Belum Ada Bukti Bon'
                              : iss.issueType === 'missing_pos_or_divisi'
                              ? 'Pos / Divisi Kosong'
                              : 'Nominal Tidak Valid'}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            No. {iss.item.no || '-'}
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-xs">
                            {iss.item.kebutuhan || iss.item.keterangan}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                            Rp{' '}
                            {Math.round(Number(iss.item.nominal) || 0).toLocaleString(
                              'id-ID'
                            )}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {iss.item.tanggal}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {iss.reason}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {iss.issueType === 'missing_bon' ? (
                          <button
                            type="button"
                            onClick={() => handleSinglePengeluaranFix(iss)}
                            className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-300 hover:bg-[#05828e] hover:text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Unggah Bukti Bon
                          </button>
                        ) : iss.canAutoFix ? (
                          <button
                            type="button"
                            onClick={() => handleSinglePengeluaranFix(iss)}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {iss.issueType === 'unlinked_mutasi'
                              ? 'Tautkan Mutasi 1-Klik'
                              : 'Lengkapi Pos & Divisi'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onEditPengeluaran?.(iss.item)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Edit Pengeluaran
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </>
            )}

            {activeTab === 'buku_besar' && (
              <>
                {filteredLedgerAnomalies.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      Buku Besar &amp; Neraca Saldo tervalidasi seimbang
                    </p>
                    <p className="font-mono tabular-nums">
                      Total Debet Rp{' '}
                      {Math.round(digest.ledgerDebetTotal).toLocaleString(
                        'id-ID'
                      )}{' '}
                      · Total Kredit Rp{' '}
                      {Math.round(digest.ledgerKreditTotal).toLocaleString(
                        'id-ID'
                      )}
                    </p>
                  </div>
                ) : (
                  filteredLedgerAnomalies.map((anom) => (
                    <div
                      key={anom.id}
                      className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              anom.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-300'
                            }`}
                          >
                            {anom.issueType === 'fallback_coa_posting'
                              ? 'COA Sementara'
                              : anom.issueType === 'contra_balance'
                              ? 'Saldo Terbalik'
                              : anom.issueType === 'pos_kas_drift'
                              ? 'Selisih Pos Kas'
                              : 'Selisih Neraca Saldo'}
                          </span>
                          <span className="text-slate-300 dark:text-slate-600">
                            ·
                          </span>
                          <span className="font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                            {anom.noAkun}
                          </span>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {anom.namaAkun}
                          </span>
                          {anom.suggestedCoaCode && (
                            <>
                              <span className="text-slate-300 dark:text-slate-600">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-[#05828e] dark:text-teal-300">
                                Target {anom.suggestedCoaCode} ({anom.suggestedCoaName})
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                          {anom.reason}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {anom.issueType === 'fallback_coa_posting' ? (
                          <button
                            type="button"
                            onClick={() => handleSingleLedgerFix(anom)}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Reklasifikasi 1-Klik
                          </button>
                        ) : anom.noAkun !== 'TOTAL' && anom.noAkun !== '1000x' ? (
                          <button
                            type="button"
                            onClick={() => handleSingleLedgerFix(anom)}
                            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                          >
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                            <span>Buka Akun</span>
                          </button>
                        ) : (
                          onNavigateView && (
                            <button
                              type="button"
                              onClick={() => onNavigateView('posKeuangan')}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                            >
                              Tinjau Pos Keuangan
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
