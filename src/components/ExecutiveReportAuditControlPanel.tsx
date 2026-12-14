import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BookCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  GitCompareArrows,
  Search,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  AppView,
  ComplaintItem,
  CutiKaryawanItem,
  DivisiItem,
  JenisProyekItem,
  KaryawanItem,
  ListPMItem,
  MutasiItem,
  PengeluaranItem,
  ProjectItem,
  TodoTaskItem,
} from '../types';
import { CoaAccount, JournalEntry } from '../accountingData';
import { SalurOrder, SalurProduct, getStoredSalurProducts } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { ItemDonasiEvent } from '../itemDonasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { ItemAjarEvent } from '../itemAjarData';
import { KebutuhanPengeluaranItem } from '../kebutuhanPengeluaranData';
import { PosPengeluaranGroup } from '../posPengeluaranData';
import { JOURNAL_AUDIT_UPDATED_EVENT } from '../utils/reconciliationJournalAuditHelper';
import {
  ClosingReadinessIssueItem,
  CrossReportConsistencyIssueItem,
  EXECUTIVE_REPORT_AUDIT_UPDATED_EVENT,
  LeadershipKpiIssueItem,
  ProjectPnlAttributionIssueItem,
  buildExecutiveReportAuditDigest,
  executeOneClickApproveClosingJournals,
  executeOneClickAttributeProjectTransactions,
  executeOneClickHarmonizeCrossReports,
  executeOneClickResolveLeadershipKpis,
} from '../utils/executiveReportAuditHelper';

export type ExecutiveReportControlPanelMode =
  | 'laporan_keuangan'
  | 'laporan_proyek'
  | 'portal_pimpinan';

type PillarTabKey =
  | 'tutup_buku'
  | 'laba_rugi_proyek'
  | 'konsistensi_laporan'
  | 'kpi_pimpinan';

interface ExecutiveReportAuditControlPanelProps {
  mode: ExecutiveReportControlPanelMode;
  projects: ProjectItem[];
  todoTasks?: Record<string, TodoTaskItem[]>;
  divisiList?: DivisiItem[];
  karyawanList?: KaryawanItem[];
  cutiKaryawanList?: CutiKaryawanItem[];
  salurOrders?: SalurOrder[];
  salurItems?: SalurProduct[];
  donasiOrders?: DonasiOrder[];
  itemDonasiEvents?: ItemDonasiEvent[];
  transaksiAjarList?: TransaksiAjarItem[];
  itemAjarEvents?: ItemAjarEvent[];
  mutasiItems: MutasiItem[];
  pengeluaranList: PengeluaranItem[];
  listPMList?: ListPMItem[];
  complaints?: ComplaintItem[];
  coaList?: CoaAccount[];
  kebutuhanPengeluaranList?: KebutuhanPengeluaranItem[];
  posPengeluaranList?: PosPengeluaranGroup[];
  jenisProyekList?: JenisProyekItem[];
  journalEntries?: JournalEntry[];
  divisionFilter?: string;
  currentActorName?: string;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onBulkSaveProjects?: (updated: ProjectItem[]) => void;
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void;
  onBulkSaveComplaints?: (updated: ComplaintItem[]) => void;
  onSelectKeuanganTab?: (tab: 'jurnal' | 'saldoPerRekening' | 'coa') => void;
  onSelectProjectDetail?: (projectId: string) => void;
  onOpenProjectTodos?: (project: ProjectItem) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

function getDefaultTab(mode: ExecutiveReportControlPanelMode): PillarTabKey {
  if (mode === 'laporan_proyek') return 'laba_rugi_proyek';
  if (mode === 'portal_pimpinan') return 'kpi_pimpinan';
  return 'tutup_buku';
}

function getHeaderCopy(mode: ExecutiveReportControlPanelMode): {
  title: string;
  subtitle: string;
} {
  switch (mode) {
    case 'laporan_keuangan':
      return {
        title: 'Kendali Tutup Buku, Laba Rugi Proyek & Konsistensi Laporan',
        subtitle:
          'Deteksi dini jurnal belum disetujui, keselarasan neraca kas COA, atribusi P&L proyek, dan kesiapan rapat pimpinan',
      };
    case 'laporan_proyek':
      return {
        title: 'Kendali Atribusi Laba Rugi Proyek & Realisasi Arus Kas',
        subtitle:
          'Audit transaksi mengendap di Non-Proyek, piutang proyek selesai, serta keselarasan tanggal dan mutasi bank lintas laporan',
      };
    case 'portal_pimpinan':
      return {
        title: 'Kendali Rapor Divisi, KPI Eksekutif & Kesehatan Laporan',
        subtitle:
          'Validasi konsistensi laporan keuangan terhadap KPI divisi, To-Do proyek selesai, komplain terbuka, dan atribusi laba rugi',
      };
  }
}

function formatRp(val: number): string {
  const sign = val < 0 ? '-' : '';
  return `${sign}Rp${Math.round(Math.abs(val)).toLocaleString('id-ID')}`;
}

export const ExecutiveReportAuditControlPanel: React.FC<
  ExecutiveReportAuditControlPanelProps
> = ({
  mode,
  projects,
  todoTasks = {},
  divisiList = [],
  karyawanList = [],
  cutiKaryawanList = [],
  salurOrders = [],
  salurItems: propSalurItems,
  donasiOrders = [],
  itemDonasiEvents,
  transaksiAjarList = [],
  itemAjarEvents,
  mutasiItems,
  pengeluaranList,
  listPMList = [],
  complaints = [],
  coaList,
  kebutuhanPengeluaranList = [],
  posPengeluaranList = [],
  jenisProyekList = [],
  journalEntries,
  divisionFilter = 'ALL',
  currentActorName = 'Pimpinan & Keuangan YPPLN',
  onUpdateCoaList,
  onUpdateSalurOrders,
  onUpdateDonasiOrders,
  onUpdateTransaksiAjar,
  onUpdatePengeluaran,
  onUpdateMutasiItems,
  onBulkSaveProjects,
  onUpdateAllProjectTodos,
  onBulkSaveComplaints,
  onSelectKeuanganTab,
  onSelectProjectDetail,
  onOpenProjectTodos,
  onNavigateView,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<PillarTabKey>(() =>
    getDefaultTab(mode)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isExpanded, setIsExpanded] = useState<boolean>(true);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const bump = () => setRefreshTick((t) => t + 1);
    window.addEventListener(EXECUTIVE_REPORT_AUDIT_UPDATED_EVENT, bump);
    window.addEventListener(JOURNAL_AUDIT_UPDATED_EVENT, bump);
    return () => {
      window.removeEventListener(EXECUTIVE_REPORT_AUDIT_UPDATED_EVENT, bump);
      window.removeEventListener(JOURNAL_AUDIT_UPDATED_EVENT, bump);
    };
  }, []);

  const resolvedSalurItems = useMemo(
    () =>
      propSalurItems && propSalurItems.length > 0
        ? propSalurItems
        : getStoredSalurProducts(),
    [propSalurItems, refreshTick]
  );

  const digest = useMemo(
    () =>
      buildExecutiveReportAuditDigest({
        projects,
        todoTasks,
        divisiList,
        karyawanList,
        cutiKaryawanList,
        salurOrders,
        salurItems: resolvedSalurItems,
        donasiOrders,
        itemDonasiEvents,
        transaksiAjarList,
        itemAjarEvents,
        mutasiItems,
        pengeluaranList,
        listPMList,
        complaints,
        coaList,
        kebutuhanPengeluaranList,
        posPengeluaranList,
        jenisProyekList,
        journalEntries,
        divisionFilter,
      }),
    [
      projects,
      todoTasks,
      divisiList,
      karyawanList,
      cutiKaryawanList,
      salurOrders,
      resolvedSalurItems,
      donasiOrders,
      itemDonasiEvents,
      transaksiAjarList,
      itemAjarEvents,
      mutasiItems,
      pengeluaranList,
      listPMList,
      complaints,
      coaList,
      kebutuhanPengeluaranList,
      posPengeluaranList,
      jenisProyekList,
      journalEntries,
      divisionFilter,
      refreshTick,
    ]
  );

  const headerCopy = getHeaderCopy(mode);
  const q = searchQuery.trim().toLowerCase();

  const filteredClosing = useMemo(() => {
    if (!q) return digest.closingIssues;
    return digest.closingIssues.filter((i) =>
      `${i.title} ${i.reason} ${i.nomorJurnal || ''} ${i.noAkun || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.closingIssues, q]);

  const filteredPnl = useMemo(() => {
    if (!q) return digest.projectPnlIssues;
    return digest.projectPnlIssues.filter((i) =>
      `${i.title} ${i.reason} ${i.kode} ${i.matchedProjectName || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.projectPnlIssues, q]);

  const filteredConsistency = useMemo(() => {
    if (!q) return digest.consistencyIssues;
    return digest.consistencyIssues.filter((i) =>
      `${i.title} ${i.reason} ${i.kode} ${i.suggestedMutasiLabel || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.consistencyIssues, q]);

  const filteredLeadership = useMemo(() => {
    if (!q) return digest.leadershipIssues;
    return digest.leadershipIssues.filter((i) =>
      `${i.title} ${i.reason} ${i.divisionCode}`
        .toLowerCase()
        .includes(q)
    );
  }, [digest.leadershipIssues, q]);

  // Batch handlers
  const handleFixPillar1 = (subset?: ClosingReadinessIssueItem[]) => {
    const res = executeOneClickApproveClosingJournals({
      issues: subset || digest.closingIssues,
      coaList: coaList || [],
      onUpdateCoaList,
      actorName: currentActorName,
    });
    setRefreshTick((t) => t + 1);
    onShowToast?.(
      `Tutup buku diperbarui: ${res.approvedCount} jurnal disetujui & ${res.healedCoaCount} akun COA dilengkapi.`
    );
  };

  const handleFixPillar2 = (subset?: ProjectPnlAttributionIssueItem[]) => {
    const res = executeOneClickAttributeProjectTransactions({
      issues: subset || digest.projectPnlIssues,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      pengeluaranList,
      mutasiItems,
      onUpdateSalurOrders,
      onUpdateDonasiOrders,
      onUpdateTransaksiAjar,
      onUpdatePengeluaran,
      onUpdateMutasiItems,
      actorName: currentActorName,
    });
    setRefreshTick((t) => t + 1);
    onShowToast?.(
      res.attributedCount > 0
        ? `${res.attributedCount} transaksi Non-Proyek berhasil diatribusikan ke Proyek SAPA.`
        : 'Tidak ada transaksi Non-Proyek baru yang perlu diatribusikan otomatis.'
    );
  };

  const handleFixPillar3 = (subset?: CrossReportConsistencyIssueItem[]) => {
    const res = executeOneClickHarmonizeCrossReports({
      issues: subset || digest.consistencyIssues,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      pengeluaranList,
      mutasiItems,
      onUpdateSalurOrders,
      onUpdateDonasiOrders,
      onUpdateTransaksiAjar,
      onUpdatePengeluaran,
      onUpdateMutasiItems,
      actorName: currentActorName,
    });
    setRefreshTick((t) => t + 1);
    onShowToast?.(
      `Laporan diselaraskan: ${res.normalizedDateCount} tanggal diperbaiki & ${res.linkedMutasiCount} tautan kas disambungkan.`
    );
  };

  const handleFixPillar4 = (subset?: LeadershipKpiIssueItem[]) => {
    const res = executeOneClickResolveLeadershipKpis({
      issues: subset || digest.leadershipIssues,
      projects,
      todoTasks,
      complaints,
      onBulkSaveProjects,
      onUpdateAllProjectTodos,
      onBulkSaveComplaints,
      actorName: currentActorName,
    });
    setRefreshTick((t) => t + 1);
    onShowToast?.(
      `KPI divisi diperbarui: ${res.fixedDivisionCount} divisi proyek dilengkapi, ${res.closedTodoProjectCount} paket To-Do ditutup, ${res.escalatedComplaintCount} komplain ditindaklanjuti.`
    );
  };

  const handleRunActiveFix = () => {
    if (activeTab === 'tutup_buku') handleFixPillar1();
    else if (activeTab === 'laba_rugi_proyek') handleFixPillar2();
    else if (activeTab === 'konsistensi_laporan') handleFixPillar3();
    else handleFixPillar4();
  };

  const handleRunAllAutoFixes = () => {
    const r1 = executeOneClickApproveClosingJournals({
      issues: digest.closingIssues,
      coaList: coaList || [],
      onUpdateCoaList,
      actorName: currentActorName,
    });
    const r2 = executeOneClickAttributeProjectTransactions({
      issues: digest.projectPnlIssues,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      pengeluaranList,
      mutasiItems,
      onUpdateSalurOrders,
      onUpdateDonasiOrders,
      onUpdateTransaksiAjar,
      onUpdatePengeluaran,
      onUpdateMutasiItems,
      actorName: currentActorName,
    });
    const r3 = executeOneClickHarmonizeCrossReports({
      issues: digest.consistencyIssues,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      pengeluaranList,
      mutasiItems,
      onUpdateSalurOrders,
      onUpdateDonasiOrders,
      onUpdateTransaksiAjar,
      onUpdatePengeluaran,
      onUpdateMutasiItems,
      actorName: currentActorName,
    });
    const r4 = executeOneClickResolveLeadershipKpis({
      issues: digest.leadershipIssues,
      projects,
      todoTasks,
      complaints,
      onBulkSaveProjects,
      onUpdateAllProjectTodos,
      onBulkSaveComplaints,
      actorName: currentActorName,
    });
    setRefreshTick((t) => t + 1);
    const totalDone =
      r1.approvedCount +
      r1.healedCoaCount +
      r2.attributedCount +
      r3.normalizedDateCount +
      r3.linkedMutasiCount +
      r4.fixedDivisionCount +
      r4.closedTodoProjectCount +
      r4.escalatedComplaintCount;
    onShowToast?.(
      totalDone > 0
        ? `Perbaikan menyeluruh selesai (${totalDone} item laporan & KPI diselaraskan).`
        : 'Seluruh indikator laporan eksekutif sudah dalam kondisi selaras.'
    );
  };

  const fixableInActiveTab = useMemo(() => {
    if (activeTab === 'tutup_buku') {
      return digest.closingIssues.filter((i) => i.canAutoFix).length;
    }
    if (activeTab === 'laba_rugi_proyek') {
      return digest.projectPnlIssues.filter((i) => i.canAutoFix).length;
    }
    if (activeTab === 'konsistensi_laporan') {
      return digest.consistencyIssues.filter((i) => i.canAutoFix).length;
    }
    return digest.leadershipIssues.filter((i) => i.canAutoFix).length;
  }, [activeTab, digest]);

  const activeFixLabel =
    activeTab === 'tutup_buku'
      ? `Setujui Jurnal (${fixableInActiveTab})`
      : activeTab === 'laba_rugi_proyek'
      ? `Atribusi Proyek (${fixableInActiveTab})`
      : activeTab === 'konsistensi_laporan'
      ? `Selaraskan Laporan (${fixableInActiveTab})`
      : `Perbaiki KPI Divisi (${fixableInActiveTab})`;

  return (
    <section className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden mb-5">
      {/* Header Row */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 tracking-tight">
              {headerCopy.title}
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {headerCopy.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {fixableInActiveTab > 0 && (
            <button
              type="button"
              onClick={handleRunActiveFix}
              className="px-3.5 py-2 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{activeFixLabel}</span>
            </button>
          )}

          {digest.totalAutoFixableCount > fixableInActiveTab && (
            <button
              type="button"
              onClick={handleRunAllAutoFixes}
              className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Perbaiki Semua ({digest.totalAutoFixableCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Ringkas' : 'Rincian'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* 4 Pillar Selector KPI Cards */}
      <div className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {/* Pillar 1 */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('tutup_buku');
              setIsExpanded(true);
            }}
            className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
              activeTab === 'tutup_buku'
                ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                01. Tutup Buku &amp; COA
              </span>
              <BookCheck className="w-4 h-4 text-[#05828e] dark:text-teal-400 shrink-0" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`text-xl font-bold font-mono tabular-nums ${
                  digest.pillar1IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {digest.pillar1IssueCount}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                temuan periode
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {digest.pendingApprovalCount} draft · {digest.unbalancedJournalCount} selisih
            </p>
          </button>

          {/* Pillar 2 */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('laba_rugi_proyek');
              setIsExpanded(true);
            }}
            className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
              activeTab === 'laba_rugi_proyek'
                ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                02. Atribusi Laba Rugi Proyek
              </span>
              <TrendingUp className="w-4 h-4 text-[#05828e] dark:text-teal-400 shrink-0" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`text-xl font-bold font-mono tabular-nums ${
                  digest.pillar2IssueCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {digest.pillar2IssueCount}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                hambatan proyek
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {digest.unassignedRecoverableCount} siap dipetakan · P&amp;L {formatRp(digest.projectReportSummary.labaRugiBersih)}
            </p>
          </button>

          {/* Pillar 3 */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('konsistensi_laporan');
              setIsExpanded(true);
            }}
            className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
              activeTab === 'konsistensi_laporan'
                ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                03. Konsistensi Lintas Laporan
              </span>
              <GitCompareArrows className="w-4 h-4 text-[#05828e] dark:text-teal-400 shrink-0" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`text-xl font-bold font-mono tabular-nums ${
                  digest.pillar3IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {digest.pillar3IssueCount}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                selisih akrual-kas
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Belum taut kas {formatRp(digest.unlinkedPaidOrderNominal)}
            </p>
          </button>

          {/* Pillar 4 */}
          <button
            type="button"
            onClick={() => {
              setActiveTab('kpi_pimpinan');
              setIsExpanded(true);
            }}
            className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
              activeTab === 'kpi_pimpinan'
                ? 'border-[#05828e] bg-teal-50/40 dark:bg-teal-950/30'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 hover:border-slate-300 dark:hover:border-slate-700'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                04. Rapor Divisi &amp; KPI
              </span>
              <BarChart3 className="w-4 h-4 text-[#05828e] dark:text-teal-400 shrink-0" />
            </div>
            <div className="mt-2 flex items-baseline gap-2">
              <span
                className={`text-xl font-bold font-mono tabular-nums ${
                  digest.pillar4IssueCount > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {digest.pillar4IssueCount}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                tindak lanjut KPI
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {digest.criticalDivisionCount} divisi kritis · To-Do {digest.executivePortalSummary.todoCompletionPct}%
            </p>
          </button>
        </div>

        {/* Collapsible Detail Workspace */}
        {isExpanded && (
          <div className="space-y-3 pt-1">
            {/* Segmented Tab Filter + Live Search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
                {[
                  {
                    key: 'tutup_buku' as const,
                    label: `Tutup Buku (${digest.pillar1IssueCount})`,
                  },
                  {
                    key: 'laba_rugi_proyek' as const,
                    label: `Laba Rugi Proyek (${digest.pillar2IssueCount})`,
                  },
                  {
                    key: 'konsistensi_laporan' as const,
                    label: `Konsistensi Laporan (${digest.pillar3IssueCount})`,
                  },
                  {
                    key: 'kpi_pimpinan' as const,
                    label: `KPI Pimpinan (${digest.pillar4IssueCount})`,
                  },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      activeTab === tab.key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari proyek, divisi, kode, akun..."
                  className="w-full pl-8 pr-8 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 outline-none focus:border-[#05828e]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Hapus pencarian"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Active Pillar List */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {activeTab === 'tutup_buku' &&
                (filteredClosing.length === 0 ? (
                  <EmptyPillarState label="Seluruh jurnal dan saldo COA pada pilar Tutup Buku sudah siap dan seimbang." />
                ) : (
                  filteredClosing.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <SeverityText severity={item.severity} />
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                            {formatRp(item.amount)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.reason}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => handleFixPillar1([item])}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Setujui
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (onSelectKeuanganTab) {
                              onSelectKeuanganTab(item.targetTab);
                            } else {
                              onNavigateView?.('laporanKeuangan');
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <span>Tinjau</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                ))}

              {activeTab === 'laba_rugi_proyek' &&
                (filteredPnl.length === 0 ? (
                  <EmptyPillarState label="Seluruh transaksi proyek sudah terpetakan bersih dan tidak ada piutang selesai yang tertahan." />
                ) : (
                  filteredPnl.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <SeverityText severity={item.severity} />
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                            {formatRp(item.amount)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.reason}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => handleFixPillar2([item])}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Atribusikan
                          </button>
                        )}
                        {item.matchedProjectId && (
                          <button
                            type="button"
                            onClick={() => {
                              if (onSelectProjectDetail) {
                                onSelectProjectDetail(item.matchedProjectId!);
                              } else {
                                onNavigateView?.('laporanProyekKeuangan');
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <span>Detail Proyek</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ))}

              {activeTab === 'konsistensi_laporan' &&
                (filteredConsistency.length === 0 ? (
                  <EmptyPillarState label="Angka pendapatan akrual, tanggal transaksi, dan realisasi mutasi bank sudah selaras lintas laporan." />
                ) : (
                  filteredConsistency.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <SeverityText severity={item.severity} />
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                            {formatRp(item.amount)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.reason}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => handleFixPillar3([item])}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Selaraskan
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onNavigateView?.(
                              item.source === 'pengeluaran'
                                ? 'pengeluaran'
                                : 'rekonsiliasiMutasi'
                            )
                          }
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <span>Periksa</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                ))}

              {activeTab === 'kpi_pimpinan' &&
                (filteredLeadership.length === 0 ? (
                  <EmptyPillarState label="Seluruh rapor divisi, kode divisi proyek, dan KPI Portal Pimpinan dalam kondisi optimal." />
                ) : (
                  filteredLeadership.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 text-xs">
                          <SeverityText severity={item.severity} />
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-mono text-slate-500 dark:text-slate-400">
                            {item.divisionCode}
                          </span>
                          <span aria-hidden="true" className="text-slate-300">
                            ·
                          </span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {item.reason}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.canAutoFix && (
                          <button
                            type="button"
                            onClick={() => handleFixPillar4([item])}
                            className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Perbaiki 1-Klik
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (
                              item.targetView === 'todoList' &&
                              item.project &&
                              onOpenProjectTodos
                            ) {
                              onOpenProjectTodos(item.project);
                            } else {
                              onNavigateView?.(item.targetView);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <span>Buka Modul</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};

const SeverityText: React.FC<{ severity: 'kritis' | 'tinjau' }> = ({
  severity,
}) => (
  <span
    className={`font-semibold inline-flex items-center gap-1 shrink-0 ${
      severity === 'kritis'
        ? 'text-rose-600 dark:text-rose-400'
        : 'text-amber-600 dark:text-amber-400'
    }`}
  >
    <AlertTriangle className="w-3 h-3" />
    <span>{severity === 'kritis' ? 'Kritis' : 'Tinjau'}</span>
  </span>
);

const EmptyPillarState: React.FC<{ label: string }> = ({ label }) => (
  <div className="px-4 py-6 text-center flex flex-col items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
    <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
    <span>{label}</span>
  </div>
);
