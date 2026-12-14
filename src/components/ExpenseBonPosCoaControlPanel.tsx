import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileImage,
  FolderGit2,
  Layers,
  Receipt,
  Search,
  Sparkles,
  Tag,
  Wallet,
  X,
} from 'lucide-react';
import {
  AppView,
  JenisProyekItem,
  MutasiItem,
  PengeluaranItem,
  ProjectItem,
} from '../types';
import { PosPengeluaranGroup } from '../posPengeluaranData';
import {
  PosKeuanganItem,
  getPosKeuanganFromStorage,
} from '../posKeuanganData';
import { KebutuhanPengeluaranItem } from '../kebutuhanPengeluaranData';
import { KelompokBiayaCoaItem } from '../kelompokBiayaCoaData';
import { CoaAccount } from '../accountingData';
import {
  BonMutasiAuditIssue,
  CoaDebitSyncAuditIssue,
  CostCenterRangeAuditIssue,
  EXPENSE_BON_POS_COA_AUDIT_UPDATED_EVENT,
  ExpenseMetadataProjectIssue,
  buildExpenseBonPosCoaAuditDigest,
  executeOneClickHealBonAndBadges,
  executeOneClickHealCostCentersAndRanges,
  executeOneClickHealExpenseMetadataAndProjects,
  executeOneClickSyncDebitMutasiAndCoa,
} from '../utils/expenseBonPosCoaAuditHelper';
import { FINANCE_POS_COA_LEDGER_UPDATED_EVENT } from '../utils/financePosCoaLedgerAuditHelper';

export type ExpenseBonPosCoaPanelMode =
  | 'pengeluaran'
  | 'pos_pengeluaran'
  | 'kebutuhan'
  | 'kelompok_coa'
  | 'coa';

type PanelTabKey =
  | 'bon_mutasi'
  | 'atribut_proyek'
  | 'pos_kelompok_coa'
  | 'coa_arus_kas';

interface ExpenseBonPosCoaControlPanelProps {
  mode: ExpenseBonPosCoaPanelMode;
  pengeluaranList: PengeluaranItem[];
  posPengeluaranList: PosPengeluaranGroup[];
  posKeuanganList?: PosKeuanganItem[];
  kebutuhanPengeluaranList: KebutuhanPengeluaranItem[];
  kelompokBiayaCoaList: KelompokBiayaCoaItem[];
  coaList: CoaAccount[];
  mutasiItems: MutasiItem[];
  projects: ProjectItem[];
  jenisProyekList?: JenisProyekItem[];
  currentActorName?: string;
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onUpdatePosPengeluaran?: (updated: PosPengeluaranGroup[]) => void;
  onUpdateKebutuhanList?: (updated: KebutuhanPengeluaranItem[]) => void;
  onUpdateKelompokBiayaCoa?: (updated: KelompokBiayaCoaItem[]) => void;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  onOpenBuktiBon?: (item: PengeluaranItem) => void;
  onEditPengeluaran?: (item: PengeluaranItem) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

function getDefaultTab(mode: ExpenseBonPosCoaPanelMode): PanelTabKey {
  switch (mode) {
    case 'pengeluaran':
      return 'bon_mutasi';
    case 'pos_pengeluaran':
    case 'kebutuhan':
    case 'kelompok_coa':
      return 'pos_kelompok_coa';
    case 'coa':
      return 'coa_arus_kas';
  }
}

function getModeHeader(mode: ExpenseBonPosCoaPanelMode): {
  title: string;
  subtitle: string;
} {
  switch (mode) {
    case 'pengeluaran':
      return {
        title: 'Kendali Audit Pengeluaran, Bukti Bon & Mutasi Debit',
        subtitle:
          'Deteksi dini status warna bon, duplikasi input, nomor & proyek SAPA, serta rekonsiliasi mutasi debit bank',
      };
    case 'pos_pengeluaran':
      return {
        title: 'Kendali Pos Pengeluaran, Alokasi Biaya & COA',
        subtitle:
          'Validasi porsi alokasi 100%, tautan Pos Keuangan, serta kesesuaian kebutuhan & rentang COA biaya',
      };
    case 'kebutuhan':
      return {
        title: 'Kendali Kebutuhan Pengeluaran, Rentang COA & Pos Biaya',
        subtitle:
          'Pastikan setiap kebutuhan berada di dalam rentang Kelompok Biaya COA resmi dan terhubung ke Pos Pengeluaran',
      };
    case 'kelompok_coa':
      return {
        title: 'Kendali Rentang Kelompok Biaya COA & Cakupan Akun Beban',
        subtitle:
          'Audit tumpang tindih rentang kode COA 5xxxx–6xxxx, cakupan akun beban aktif, dan sinkronisasi kebutuhan biaya',
      };
    case 'coa':
      return {
        title: 'Kendali Audit COA Biaya, Fallback 69999 & Mutasi Debit',
        subtitle:
          'Periksa posisi normal akun biaya (D), cakupan kelompok biaya COA, dan pengeluaran yang jatuh ke akun fallback 69999',
      };
  }
}

function formatRp(val: number): string {
  return `Rp ${Math.round(val).toLocaleString('id-ID')}`;
}

export const ExpenseBonPosCoaControlPanel: React.FC<
  ExpenseBonPosCoaControlPanelProps
> = ({
  mode,
  pengeluaranList,
  posPengeluaranList,
  posKeuanganList,
  kebutuhanPengeluaranList,
  kelompokBiayaCoaList,
  coaList,
  mutasiItems,
  projects,
  jenisProyekList = [],
  currentActorName = 'Tim Keuangan YPPLN',
  onUpdatePengeluaran,
  onUpdateMutasiItems,
  onUpdatePosPengeluaran,
  onUpdateKebutuhanList,
  onUpdateKelompokBiayaCoa,
  onUpdateCoaList,
  onOpenBuktiBon,
  onEditPengeluaran,
  onNavigateView,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<PanelTabKey>(() =>
    getDefaultTab(mode)
  );
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [syncTick, setSyncTick] = useState<number>(0);

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(EXPENSE_BON_POS_COA_AUDIT_UPDATED_EVENT, bump);
    window.addEventListener(FINANCE_POS_COA_LEDGER_UPDATED_EVENT, bump);
    return () => {
      window.removeEventListener(EXPENSE_BON_POS_COA_AUDIT_UPDATED_EVENT, bump);
      window.removeEventListener(FINANCE_POS_COA_LEDGER_UPDATED_EVENT, bump);
    };
  }, []);

  const resolvedPosKeuangan = useMemo(
    () => posKeuanganList || getPosKeuanganFromStorage(),
    [posKeuanganList, syncTick]
  );

  const digest = useMemo(
    () =>
      buildExpenseBonPosCoaAuditDigest({
        pengeluaranList,
        posPengeluaranList,
        posKeuanganList: resolvedPosKeuangan,
        kebutuhanPengeluaranList,
        kelompokBiayaCoaList,
        coaList,
        mutasiItems,
        projects,
        jenisProyekList,
      }),
    [
      pengeluaranList,
      posPengeluaranList,
      resolvedPosKeuangan,
      kebutuhanPengeluaranList,
      kelompokBiayaCoaList,
      coaList,
      mutasiItems,
      projects,
      jenisProyekList,
      syncTick,
    ]
  );

  const headerInfo = getModeHeader(mode);
  const queryLower = searchQuery.trim().toLowerCase();

  const filteredBonIssues = useMemo(
    () =>
      digest.bonIssues.filter(
        (i) =>
          !queryLower ||
          i.title.toLowerCase().includes(queryLower) ||
          i.reason.toLowerCase().includes(queryLower) ||
          i.no.toLowerCase().includes(queryLower)
      ),
    [digest.bonIssues, queryLower]
  );

  const filteredMetaIssues = useMemo(
    () =>
      digest.metadataIssues.filter(
        (i) =>
          !queryLower ||
          i.title.toLowerCase().includes(queryLower) ||
          i.reason.toLowerCase().includes(queryLower) ||
          i.no.toLowerCase().includes(queryLower) ||
          (i.suggestedProjectName &&
            i.suggestedProjectName.toLowerCase().includes(queryLower))
      ),
    [digest.metadataIssues, queryLower]
  );

  const filteredCostCenterIssues = useMemo(
    () =>
      digest.costCenterIssues.filter(
        (i) =>
          !queryLower ||
          i.title.toLowerCase().includes(queryLower) ||
          i.reason.toLowerCase().includes(queryLower) ||
          i.code.toLowerCase().includes(queryLower) ||
          (i.suggestedKelompokBiaya &&
            i.suggestedKelompokBiaya.toLowerCase().includes(queryLower))
      ),
    [digest.costCenterIssues, queryLower]
  );

  const filteredCoaSyncIssues = useMemo(
    () =>
      digest.coaSyncIssues.filter(
        (i) =>
          !queryLower ||
          i.title.toLowerCase().includes(queryLower) ||
          i.reason.toLowerCase().includes(queryLower) ||
          i.code.toLowerCase().includes(queryLower) ||
          (i.suggestedCoaNo && i.suggestedCoaNo.toLowerCase().includes(queryLower))
      ),
    [digest.coaSyncIssues, queryLower]
  );

  const handleRunActiveTabFix = () => {
    if (activeTab === 'bon_mutasi') {
      const res = executeOneClickHealBonAndBadges({
        issues: digest.bonIssues,
        pengeluaranList,
        mutasiItems,
        onUpdatePengeluaran,
        actorName: currentActorName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Bon & status diselaraskan: ${res.bonAttachedCount} bon, ${res.badgeFixedCount} warna status, ${res.driftFixedCount} selisih mutasi.`
      );
      return;
    }

    if (activeTab === 'atribut_proyek') {
      const res = executeOneClickHealExpenseMetadataAndProjects({
        issues: digest.metadataIssues,
        pengeluaranList,
        onUpdatePengeluaran,
        actorName: currentActorName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Atribut pengeluaran diperbarui: ${res.renumberedCount} nomor, ${res.mappedMasterCount} master pos, ${res.attributedProjectCount} proyek SAPA.`
      );
      return;
    }

    if (activeTab === 'pos_kelompok_coa') {
      const res = executeOneClickHealCostCentersAndRanges({
        issues: digest.costCenterIssues,
        kelompokBiayaCoaList,
        kebutuhanPengeluaranList,
        posPengeluaranList,
        posKeuanganList: resolvedPosKeuangan,
        onUpdateKelompokBiayaCoa,
        onUpdateKebutuhanList,
        onUpdatePosPengeluaran,
        actorName: currentActorName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Struktur biaya dinormalkan: ${res.fixedRangeCount} rentang COA, ${res.fixedKebutuhanCount} kebutuhan, ${res.fixedPosCount} pos 100%, ${res.addedCoverageCount} cakupan COA.`
      );
      return;
    }

    const res = executeOneClickSyncDebitMutasiAndCoa({
      issues: digest.coaSyncIssues,
      pengeluaranList,
      mutasiItems,
      coaList,
      onUpdatePengeluaran,
      onUpdateMutasiItems,
      onUpdateCoaList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Mutasi debit & COA disinkronkan: ${res.linkedOrCreatedCount} mutasi debit, ${res.resolved69999Count} fallback 69999, ${res.fixedCoaPosCount} posisi normal D.`
    );
  };

  const handleRunAllPillarsFix = () => {
    const r1 = executeOneClickHealBonAndBadges({
      issues: digest.bonIssues,
      pengeluaranList,
      mutasiItems,
      onUpdatePengeluaran,
      actorName: currentActorName,
    });
    const r2 = executeOneClickHealExpenseMetadataAndProjects({
      issues: digest.metadataIssues,
      pengeluaranList,
      onUpdatePengeluaran,
      actorName: currentActorName,
    });
    const r3 = executeOneClickHealCostCentersAndRanges({
      issues: digest.costCenterIssues,
      kelompokBiayaCoaList,
      kebutuhanPengeluaranList,
      posPengeluaranList,
      posKeuanganList: resolvedPosKeuangan,
      onUpdateKelompokBiayaCoa,
      onUpdateKebutuhanList,
      onUpdatePosPengeluaran,
      actorName: currentActorName,
    });
    const r4 = executeOneClickSyncDebitMutasiAndCoa({
      issues: digest.coaSyncIssues,
      pengeluaranList,
      mutasiItems,
      coaList,
      onUpdatePengeluaran,
      onUpdateMutasiItems,
      onUpdateCoaList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    const total =
      r1.bonAttachedCount +
      r1.badgeFixedCount +
      r1.driftFixedCount +
      r2.renumberedCount +
      r2.mappedMasterCount +
      r2.attributedProjectCount +
      r2.metadataFixedCount +
      r3.fixedRangeCount +
      r3.fixedKebutuhanCount +
      r3.fixedPosCount +
      r3.addedCoverageCount +
      r4.linkedOrCreatedCount +
      r4.resolved69999Count +
      r4.fixedCoaPosCount;
    onShowToast?.(
      `Audit menyeluruh selesai: ${total} item Pengeluaran, Bon, Kelompok Biaya & COA berhasil diselaraskan.`
    );
  };

  const activeFixableCount = useMemo(() => {
    switch (activeTab) {
      case 'bon_mutasi':
        return digest.bonIssues.filter((i) => i.canAutoFix).length;
      case 'atribut_proyek':
        return digest.metadataIssues.filter((i) => i.canAutoFix).length;
      case 'pos_kelompok_coa':
        return digest.costCenterIssues.filter((i) => i.canAutoFix).length;
      case 'coa_arus_kas':
        return digest.coaSyncIssues.filter((i) => i.canAutoFix).length;
    }
  }, [activeTab, digest]);

  const handleFixSingleBon = (iss: BonMutasiAuditIssue) => {
    const res = executeOneClickHealBonAndBadges({
      issues: [iss],
      pengeluaranList,
      mutasiItems,
      onUpdatePengeluaran,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Item #${iss.no} diperbaiki (${res.bonAttachedCount} bon, ${res.badgeFixedCount} status, ${res.driftFixedCount} nominal).`
    );
  };

  const handleFixSingleMeta = (iss: ExpenseMetadataProjectIssue) => {
    executeOneClickHealExpenseMetadataAndProjects({
      issues: [iss],
      pengeluaranList,
      onUpdatePengeluaran,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(`Atribut pengeluaran #${iss.no} berhasil dilengkapi.`);
  };

  const handleFixSingleCostCenter = (iss: CostCenterRangeAuditIssue) => {
    executeOneClickHealCostCentersAndRanges({
      issues: [iss],
      kelompokBiayaCoaList,
      kebutuhanPengeluaranList,
      posPengeluaranList,
      posKeuanganList: resolvedPosKeuangan,
      onUpdateKelompokBiayaCoa,
      onUpdateKebutuhanList,
      onUpdatePosPengeluaran,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(`Master biaya "${iss.title}" berhasil diselaraskan.`);
  };

  const handleFixSingleCoaSync = (iss: CoaDebitSyncAuditIssue) => {
    executeOneClickSyncDebitMutasiAndCoa({
      issues: [iss],
      pengeluaranList,
      mutasiItems,
      coaList,
      onUpdatePengeluaran,
      onUpdateMutasiItems,
      onUpdateCoaList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(`Rekonsiliasi "${iss.title}" berhasil diproses.`);
  };

  const selectPillar = (tab: PanelTabKey) => {
    setActiveTab(tab);
    setIsExpanded(true);
  };

  return (
    <section
      aria-label={headerInfo.title}
      className="mb-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Top Header Strip */}
      <div className="px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400 flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
              {headerInfo.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {headerInfo.subtitle}
            </p>
            <div className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>{digest.totalPengeluaranCount} pengeluaran</span>
              <span aria-hidden="true">·</span>
              <span>{formatRp(digest.totalPengeluaranNominal)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {digest.bonVerifiedCount}/{digest.totalPengeluaranCount} berlampiran bon
              </span>
              <span aria-hidden="true">·</span>
              <span
                className={
                  digest.totalIssueCount > 0
                    ? 'text-amber-700 dark:text-amber-400 font-semibold'
                    : 'text-emerald-700 dark:text-emerald-400 font-semibold'
                }
              >
                {digest.totalIssueCount} temuan audit
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeFixableCount > 0 && (
            <button
              type="button"
              onClick={handleRunActiveTabFix}
              className="px-3.5 py-2 rounded-xl bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Perbaiki Tab Aktif ({activeFixableCount})</span>
            </button>
          )}

          {digest.totalAutoFixableCount > activeFixableCount && (
            <button
              type="button"
              onClick={handleRunAllPillarsFix}
              className="px-3.5 py-2 rounded-xl border border-[#05828e] text-[#05828e] dark:text-teal-400 dark:border-teal-700 hover:bg-teal-50 dark:hover:bg-teal-950/40 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Selaraskan Semua ({digest.totalAutoFixableCount})
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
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

      {/* 4-Pillar Compact KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
        <button
          type="button"
          onClick={() => selectPillar('bon_mutasi')}
          className={`px-5 py-3.5 text-left transition-colors cursor-pointer ${
            activeTab === 'bon_mutasi' && isExpanded
              ? 'bg-teal-50/50 dark:bg-teal-950/20'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              01. Bukti Bon &amp; Selisih DB
            </span>
            <FileImage className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-xl font-bold font-mono tabular-nums ${
                digest.pillar1IssueCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {digest.pillar1IssueCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {digest.staleBadgeCount} badge · {digest.missingBonCount} bon
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => selectPillar('atribut_proyek')}
          className={`px-5 py-3.5 text-left transition-colors cursor-pointer ${
            activeTab === 'atribut_proyek' && isExpanded
              ? 'bg-teal-50/50 dark:bg-teal-950/20'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              02. Nomor, PIC &amp; Proyek SAPA
            </span>
            <FolderGit2 className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-xl font-bold font-mono tabular-nums ${
                digest.pillar2IssueCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {digest.pillar2IssueCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {digest.unattributedProjectCount} proyek belum terkait
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => selectPillar('pos_kelompok_coa')}
          className={`px-5 py-3.5 text-left transition-colors cursor-pointer ${
            activeTab === 'pos_kelompok_coa' && isExpanded
              ? 'bg-teal-50/50 dark:bg-teal-950/20'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              03. Pos, Kebutuhan &amp; Rentang COA
            </span>
            <Tag className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-xl font-bold font-mono tabular-nums ${
                digest.pillar3IssueCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {digest.pillar3IssueCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {kelompokBiayaCoaList.length} kelompok · {kebutuhanPengeluaranList.length} kebutuhan
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => selectPillar('coa_arus_kas')}
          className={`px-5 py-3.5 text-left transition-colors cursor-pointer ${
            activeTab === 'coa_arus_kas' && isExpanded
              ? 'bg-teal-50/50 dark:bg-teal-950/20'
              : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              04. Mutasi Debit &amp; COA 69999
            </span>
            <Wallet className="w-4 h-4 text-slate-400 shrink-0" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span
              className={`text-xl font-bold font-mono tabular-nums ${
                digest.pillar4IssueCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {digest.pillar4IssueCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
              {digest.fallback69999Count} fallback · {formatRp(digest.unrecordedDebitNominal)}
            </span>
          </div>
        </button>
      </div>

      {/* Expandable Detail Workspace */}
      {isExpanded && (
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-5 py-4 space-y-4">
          {/* Tab Switcher + Live Search + Quick Module Links */}
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl w-fit max-w-full overflow-x-auto">
              {(
                [
                  {
                    key: 'bon_mutasi' as PanelTabKey,
                    label: `Bon & Mutasi (${digest.pillar1IssueCount})`,
                  },
                  {
                    key: 'atribut_proyek' as PanelTabKey,
                    label: `Atribut & Proyek (${digest.pillar2IssueCount})`,
                  },
                  {
                    key: 'pos_kelompok_coa' as PanelTabKey,
                    label: `Pos & Rentang COA (${digest.pillar3IssueCount})`,
                  },
                  {
                    key: 'coa_arus_kas' as PanelTabKey,
                    label: `Mutasi Debit & COA (${digest.pillar4IssueCount})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    activeTab === tab.key
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari no, keterangan, COA, proyek..."
                  className="h-9 pl-8 pr-7 w-56 sm:w-64 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-200 focus:outline-none focus:border-[#05828e]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    title="Bersihkan pencarian"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {onNavigateView && mode !== 'pengeluaran' && (
                <button
                  type="button"
                  onClick={() => onNavigateView('pengeluaran')}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Pengeluaran</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              {onNavigateView && mode !== 'kelompok_coa' && (
                <button
                  type="button"
                  onClick={() => onNavigateView('kelompokBiayaCoa')}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Kelompok COA</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              {onNavigateView && mode !== 'kebutuhan' && (
                <button
                  type="button"
                  onClick={() => onNavigateView('kebutuhanPengeluaran')}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>Kebutuhan</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
              {onNavigateView && mode !== 'coa' && (
                <button
                  type="button"
                  onClick={() => onNavigateView('coa')}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Master COA</span>
                </button>
              )}
            </div>
          </div>

          {/* Issue Lists */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
            {activeTab === 'bon_mutasi' &&
              (filteredBonIssues.length === 0 ? (
                <div className="px-4 py-7 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Seluruh bukti bon, warna status No., dan nominal mutasi telah sinkron.
                  </span>
                </div>
              ) : (
                filteredBonIssues.map((iss) => {
                  const targetItem = pengeluaranList.find(
                    (p) => p.id === iss.pengeluaranId
                  );
                  return (
                    <div
                      key={iss.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`font-bold uppercase tracking-wide ${
                              iss.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {iss.severity === 'kritis' ? 'Kritis' : 'Tinjau'}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            No. #{iss.no}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                            {formatRp(iss.amount)}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {iss.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {iss.reason}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {targetItem && onOpenBuktiBon && (
                          <button
                            type="button"
                            onClick={() => onOpenBuktiBon(targetItem)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Buka Bon
                          </button>
                        )}
                        {targetItem && onEditPengeluaran && (
                          <button
                            type="button"
                            onClick={() => onEditPengeluaran(targetItem)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Ubah
                          </button>
                        )}
                        {iss.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => handleFixSingleBon(iss)}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Perbaiki 1-Klik
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ))}

            {activeTab === 'atribut_proyek' &&
              (filteredMetaIssues.length === 0 ? (
                <div className="px-4 py-7 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Seluruh nomor urut, tanggal, PIC, pos master, dan atribusi Proyek SAPA lengkap.
                  </span>
                </div>
              ) : (
                filteredMetaIssues.map((iss) => {
                  const targetItem = pengeluaranList.find(
                    (p) => p.id === iss.pengeluaranId
                  );
                  return (
                    <div
                      key={iss.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`font-bold uppercase tracking-wide ${
                              iss.severity === 'kritis'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {iss.severity === 'kritis' ? 'Kritis' : 'Tinjau'}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            No. #{iss.no}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                            {formatRp(iss.amount)}
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {iss.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {iss.reason}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {targetItem && onEditPengeluaran && (
                          <button
                            type="button"
                            onClick={() => onEditPengeluaran(targetItem)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Ubah Item
                          </button>
                        )}
                        {iss.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => handleFixSingleMeta(iss)}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Perbaiki 1-Klik
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ))}

            {activeTab === 'pos_kelompok_coa' &&
              (filteredCostCenterIssues.length === 0 ? (
                <div className="px-4 py-7 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Rentang Kelompok Biaya COA, Kebutuhan Pengeluaran, dan alokasi Pos Biaya 100% valid.
                  </span>
                </div>
              ) : (
                filteredCostCenterIssues.map((iss) => (
                  <div
                    key={iss.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span
                          className={`font-bold uppercase tracking-wide ${
                            iss.severity === 'kritis'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {iss.severity === 'kritis' ? 'Kritis' : 'Tinjau'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {iss.code}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="text-slate-600 dark:text-slate-300 capitalize">
                          {iss.targetKind.replace('_', ' ')}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {iss.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {iss.reason}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {iss.canAutoFix && (
                        <button
                          type="button"
                          onClick={() => handleFixSingleCostCenter(iss)}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Selaraskan 1-Klik
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ))}

            {activeTab === 'coa_arus_kas' &&
              (filteredCoaSyncIssues.length === 0 ? (
                <div className="px-4 py-7 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-1.5">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    Seluruh mutasi bank debit tercatat di Pengeluaran tanpa fallback akun 69999.
                  </span>
                </div>
              ) : (
                filteredCoaSyncIssues.map((iss) => (
                  <div
                    key={iss.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span
                          className={`font-bold uppercase tracking-wide ${
                            iss.severity === 'kritis'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {iss.severity === 'kritis' ? 'Kritis' : 'Tinjau'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {iss.code}
                        </span>
                        {iss.amount > 0 && (
                          <>
                            <span aria-hidden="true" className="text-slate-300">
                              ·
                            </span>
                            <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                              {formatRp(iss.amount)}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                        {iss.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {iss.reason}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {onNavigateView && iss.sourceKind === 'mutasi' && (
                        <button
                          type="button"
                          onClick={() => onNavigateView('mutasi')}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Buka Mutasi
                        </button>
                      )}
                      {iss.canAutoFix && (
                        <button
                          type="button"
                          onClick={() => handleFixSingleCoaSync(iss)}
                          className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {iss.issueType === 'mutasi_debit_unrecorded_expense'
                            ? iss.matchedPengeluaranId
                              ? 'Tautkan 1-Klik'
                              : 'Catat Pengeluaran'
                            : 'Perbaiki 1-Klik'}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              ))}
          </div>
        </div>
      )}
    </section>
  );
};
