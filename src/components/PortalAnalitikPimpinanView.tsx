import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  FolderGit2,
  Layers,
  ShieldAlert,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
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
import { ProjectGovernanceControlPanel } from './ProjectGovernanceControlPanel';
import { ExecutiveReportAuditControlPanel } from './ExecutiveReportAuditControlPanel';
import { CoaAccount } from '../accountingData';
import { SalurOrder, SalurProduct } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  DivisionHealthStatus,
  DivisionPerformanceRow,
  ExecutiveDecisionItem,
  ExecutivePeriodFilter,
  buildExecutivePortalDigest,
  exportExecutiveDivisionCsv,
  exportExecutiveSummaryPdf,
  formatRpCompact,
  formatRpFull,
} from '../utils/executiveAnalyticsHelper';

interface PortalAnalitikPimpinanViewProps {
  projects: ProjectItem[];
  todoTasks: Record<string, TodoTaskItem[]>;
  divisiList: DivisiItem[];
  karyawanList: KaryawanItem[];
  cutiKaryawanList: CutiKaryawanItem[];
  salurOrders: SalurOrder[];
  donasiOrders: DonasiOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  pengeluaranList: PengeluaranItem[];
  mutasiItems: MutasiItem[];
  listPMList: ListPMItem[];
  complaints: ComplaintItem[];
  salurItems: SalurProduct[];
  jenisProyekList?: JenisProyekItem[];
  coaList?: CoaAccount[];
  currentActorName?: string;
  onBulkSaveProjects?: (updated: ProjectItem[]) => void;
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void;
  onBulkSaveJenisProyek?: (updated: JenisProyekItem[]) => void;
  onBulkSaveComplaints?: (updated: ComplaintItem[]) => void;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  isDark?: boolean;
  onNavigateView: (view: AppView) => void;
  onOpenProjectTodos?: (project: ProjectItem) => void;
  onOpenProjectDetail?: (project: ProjectItem) => void;
  onShowToast?: (msg: string) => void;
}

type SortKey = 'health' | 'projects' | 'todo' | 'expense' | 'headcount';
type DecisionSeverityFilter = 'all' | 'kritis' | 'perhatian';

export const PortalAnalitikPimpinanView: React.FC<PortalAnalitikPimpinanViewProps> = ({
  projects,
  todoTasks,
  divisiList,
  karyawanList,
  cutiKaryawanList,
  salurOrders,
  donasiOrders,
  transaksiAjarList,
  pengeluaranList,
  mutasiItems,
  listPMList,
  complaints,
  salurItems,
  jenisProyekList = [],
  coaList,
  currentActorName = 'Pimpinan YPPLN',
  onBulkSaveProjects,
  onUpdateAllProjectTodos,
  onBulkSaveJenisProyek,
  onBulkSaveComplaints,
  onUpdateCoaList,
  onUpdateSalurOrders,
  onUpdateDonasiOrders,
  onUpdateTransaksiAjar,
  onUpdatePengeluaran,
  onUpdateMutasiItems,
  isDark = false,
  onNavigateView,
  onOpenProjectTodos,
  onOpenProjectDetail,
  onShowToast,
}) => {
  const [period, setPeriod] = useState<ExecutivePeriodFilter>('all');
  const [divisionFilter, setDivisionFilter] = useState<string>('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('health');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [decisionFilter, setDecisionFilter] = useState<DecisionSeverityFilter>('all');
  const [selectedDivisionCode, setSelectedDivisionCode] = useState<string | null>(null);

  const digest = useMemo(
    () =>
      buildExecutivePortalDigest({
        period,
        divisionFilter,
        projects,
        todoTasks,
        divisiList,
        karyawanList,
        cutiKaryawanList,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        pengeluaranList,
        mutasiItems,
        listPMList,
        complaints,
        salurItems,
      }),
    [
      period,
      divisionFilter,
      projects,
      todoTasks,
      divisiList,
      karyawanList,
      cutiKaryawanList,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      pengeluaranList,
      mutasiItems,
      listPMList,
      complaints,
      salurItems,
    ]
  );

  const visibleDivisionRows = useMemo(() => {
    const base =
      divisionFilter === 'ALL'
        ? digest.divisionRows
        : digest.divisionRows.filter((r) => r.kodeDivisi === divisionFilter);

    const statusOrder: Record<DivisionHealthStatus, number> = {
      critical: 0,
      attention: 1,
      optimal: 2,
    };

    const sorted = [...base].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'health') {
        cmp = statusOrder[a.healthStatus] - statusOrder[b.healthStatus];
      } else if (sortKey === 'projects') {
        cmp = b.projectTotal - a.projectTotal;
      } else if (sortKey === 'todo') {
        cmp = a.todoCompletionPct - b.todoCompletionPct;
      } else if (sortKey === 'expense') {
        cmp = b.expenseTotal - a.expenseTotal;
      } else if (sortKey === 'headcount') {
        cmp = b.headcount - a.headcount;
      }
      return sortAsc ? -cmp : cmp;
    });

    return sorted;
  }, [digest.divisionRows, divisionFilter, sortKey, sortAsc]);

  const divisionChartData = useMemo(() => {
    return digest.divisionRows
      .filter((r) => r.projectTotal > 0 || r.todoTotal > 0 || r.expenseCount > 0)
      .slice(0, 10)
      .map((r) => ({
        divisi: r.kodeDivisi,
        Aktif: r.projectOngoing + r.projectWaiting,
        Selesai: r.projectDone,
        Terlambat: r.projectOverdue,
        todoPct: r.todoCompletionPct,
      }));
  }, [digest.divisionRows]);

  const visibleDecisions = useMemo(() => {
    if (decisionFilter === 'all') return digest.decisionItems;
    return digest.decisionItems.filter((d) => d.severity === decisionFilter);
  }, [digest.decisionItems, decisionFilter]);

  const selectedDivision: DivisionPerformanceRow | null = useMemo(() => {
    if (!selectedDivisionCode) return null;
    return (
      digest.divisionRows.find((r) => r.kodeDivisi === selectedDivisionCode) || null
    );
  }, [digest.divisionRows, selectedDivisionCode]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const handleDecisionAction = (item: ExecutiveDecisionItem) => {
    if (item.targetView === 'todoList' && item.project && onOpenProjectTodos) {
      onOpenProjectTodos(item.project);
      onShowToast?.(`Membuka To-Do List proyek "${item.project.namaKegiatan}"`);
      return;
    }
    onNavigateView(item.targetView);
    onShowToast?.(`Membuka ${item.category} untuk tindak lanjut.`);
  };

  const scopeLabel = divisionFilter === 'ALL' ? 'Semua Divisi' : `Divisi ${divisionFilter}`;

  const handleExportCsv = () => {
    const filename = exportExecutiveDivisionCsv(digest, scopeLabel);
    onShowToast?.(`Rapor kinerja divisi diunduh (${filename}).`);
  };

  const handleExportPdf = () => {
    const filename = exportExecutiveSummaryPdf(digest, scopeLabel);
    onShowToast?.(`Laporan eksekutif PDF diunduh (${filename}).`);
  };

  const renderHealthStatus = (row: DivisionPerformanceRow) => {
    if (row.healthStatus === 'critical') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 dark:text-rose-400">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          <span>{row.healthLabel}</span>
        </span>
      );
    }
    if (row.healthStatus === 'attention') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{row.healthLabel}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        <span>{row.healthLabel}</span>
      </span>
    );
  };

  const axisColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';

  return (
    <div className="space-y-5 font-['Plus_Jakarta_Sans',sans-serif] text-slate-900 dark:text-slate-100">
      {/* ================= TOP EXECUTIVE HEADER & CONTROLS ================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-[#05828e] dark:text-teal-400">
              Portal Pimpinan
            </span>
            <span>·</span>
            <span className="font-mono tabular-nums">
              {digest.divisionRows.length} divisi dipantau
            </span>
            <span>·</span>
            <span>{digest.periodLabel}</span>
          </div>
          <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Analitik Pimpinan &amp; Rapor Kinerja Divisi
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Ringkasan eksekutif arus kas, progres proyek &amp; tugas antar-divisi, serta prioritas keputusan siap tindak dalam satu layar.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Period Filter Segmented */}
          <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-slate-800 p-1 text-xs">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'this_month', label: 'Bulan Ini' },
                { id: 'last_30_days', label: '30 Hari' },
                { id: 'quarter', label: 'Kuartal' },
              ] as { id: ExecutivePeriodFilter; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`px-2.5 py-1.5 rounded-lg font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  period === opt.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            aria-label="Filter Divisi"
            className="text-xs font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200 outline-none focus:border-[#05828e] cursor-pointer"
          >
            <option value="ALL">Semua Divisi</option>
            {digest.divisionRows.map((d) => (
              <option key={d.kodeDivisi} value={d.kodeDivisi}>
                Divisi {d.kodeDivisi} ({d.projectTotal} proyek)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Ekspor PDF</span>
          </button>
        </div>
      </div>

      {/* ================= KENDALI EKSEKUTIF PROYEK SAPA, TIMELINE & MASTER ================= */}
      <ProjectGovernanceControlPanel
        mode="portal_pimpinan"
        projects={
          divisionFilter === 'ALL'
            ? projects
            : projects.filter(
                (p) =>
                  (p.divisi || '').trim().toUpperCase() ===
                  divisionFilter.trim().toUpperCase()
              )
        }
        todoTasks={todoTasks}
        jenisProyekList={jenisProyekList}
        currentActorName={currentActorName}
        onBulkSaveProjects={onBulkSaveProjects}
        onUpdateAllProjectTodos={onUpdateAllProjectTodos}
        onBulkSaveJenisProyek={onBulkSaveJenisProyek}
        onOpenProjectTodos={onOpenProjectTodos}
        onOpenProjectDetail={onOpenProjectDetail}
        onNavigateView={onNavigateView}
        onShowToast={onShowToast}
      />

      {/* ================= KENDALI LAPORAN KEUANGAN, LABA RUGI PROYEK & KPI PIMPINAN ================= */}
      <ExecutiveReportAuditControlPanel
        mode="portal_pimpinan"
        projects={
          divisionFilter === 'ALL'
            ? projects
            : projects.filter(
                (p) =>
                  (p.divisi || '').trim().toUpperCase() ===
                  divisionFilter.trim().toUpperCase()
              )
        }
        todoTasks={todoTasks}
        divisiList={divisiList}
        karyawanList={karyawanList}
        cutiKaryawanList={cutiKaryawanList}
        salurOrders={salurOrders}
        salurItems={salurItems}
        donasiOrders={donasiOrders}
        transaksiAjarList={transaksiAjarList}
        mutasiItems={mutasiItems}
        pengeluaranList={pengeluaranList}
        listPMList={listPMList}
        complaints={complaints}
        coaList={coaList}
        jenisProyekList={jenisProyekList}
        divisionFilter={divisionFilter}
        currentActorName={currentActorName}
        onUpdateCoaList={onUpdateCoaList}
        onUpdateSalurOrders={onUpdateSalurOrders}
        onUpdateDonasiOrders={onUpdateDonasiOrders}
        onUpdateTransaksiAjar={onUpdateTransaksiAjar}
        onUpdatePengeluaran={onUpdatePengeluaran}
        onUpdateMutasiItems={onUpdateMutasiItems}
        onBulkSaveProjects={onBulkSaveProjects}
        onUpdateAllProjectTodos={onUpdateAllProjectTodos}
        onBulkSaveComplaints={onBulkSaveComplaints}
        onOpenProjectTodos={onOpenProjectTodos}
        onNavigateView={onNavigateView}
        onShowToast={onShowToast}
      />

      {/* ================= 4 EXECUTIVE KPI CARDS ================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* KPI 1: Cashflow & Income Mix */}
        <button
          type="button"
          onClick={() => onNavigateView('laporanKeuangan')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#05828e] dark:hover:border-teal-500 rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Surplus / Arus Kas Bersih
            </span>
            <TrendingUp className="w-4 h-4 text-[#05828e] dark:text-teal-400" />
          </div>
          <div
            className={`mt-2 text-2xl font-extrabold font-mono tabular-nums ${
              digest.netCashflow >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatRpCompact(digest.netCashflow)}
          </div>
          <div className="mt-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            Masuk {formatRpCompact(digest.totalIncome)} · Keluar {formatRpCompact(digest.totalExpense)}
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Donasi {formatRpCompact(digest.totalDonasiIncome)} · Salur {formatRpCompact(digest.totalSalurIncome)} · Ajar {formatRpCompact(digest.totalAjarIncome)}
          </p>
        </button>

        {/* KPI 2: Projects & To-Do SLA */}
        <button
          type="button"
          onClick={() => onNavigateView('table')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#05828e] dark:hover:border-teal-500 rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Progres Proyek &amp; SLA To-Do
            </span>
            <FolderGit2 className="w-4 h-4 text-[#05828e] dark:text-teal-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {digest.todoCompletionPct}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({digest.todoCompleted}/{digest.todoTotal} tugas selesai)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-[#05828e] dark:bg-teal-400"
              style={{ width: `${Math.min(100, Math.max(0, digest.todoCompletionPct))}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            {digest.projectOngoing} ongoing · {digest.projectDone} selesai ·{' '}
            <span
              className={
                digest.projectOverdue > 0
                  ? 'text-rose-600 dark:text-rose-400 font-bold'
                  : ''
              }
            >
              {digest.projectOverdue} terlambat
            </span>
          </p>
        </button>

        {/* KPI 3: Bank Reconciliation Health */}
        <button
          type="button"
          onClick={() => onNavigateView('rekonsiliasiMutasi')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#05828e] dark:hover:border-teal-500 rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Kesehatan Rekonsiliasi Mutasi
            </span>
            <Wallet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {digest.mutasiReconciledPct}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({digest.mutasiConnectedCount}/{digest.mutasiTotalCount} baris)
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            Belum terhubung: {formatRpCompact(digest.mutasiUnreconciledAmount)}
          </p>
          <p className="mt-1 text-[11px] text-[#05828e] dark:text-teal-400 font-semibold">
            Klik untuk buka Rekonsiliasi 1-Klik
          </p>
        </button>

        {/* KPI 4: Operations, Complaints, PM & HR */}
        <button
          type="button"
          onClick={() => onNavigateView('complaint')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#05828e] dark:hover:border-teal-500 rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Layanan Komplain, PM &amp; SDM
            </span>
            <Users className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {digest.complaintOpenCount + digest.complaintProcessingCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              komplain aktif ({digest.complaintResolutionPct}% selesai)
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            List PM {digest.pmTotal} kampanye (rata {digest.pmAvgProgressPct}%)
          </p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {digest.totalEmployees} anggota · {digest.pendingLeaveTotal} cuti menunggu acc
          </p>
        </button>
      </div>

      {/* ================= CHARTS ROW (CASHFLOW + DIVISION WORKLOAD) ================= */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Chart 1: Monthly Income vs Expense */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Tren Pemasukan vs Pengeluaran
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Akumulasi D-DONASI, S-SALUR, dan A-AJAR dibanding biaya keluar per bulan
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              Rasio biaya {digest.expenseRatioPct}%
            </span>
          </div>

          {digest.monthlyTrends.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
              Belum ada data arus kas pada rentang periode ini.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={digest.monthlyTrends}
                  margin={{ top: 8, right: 12, left: 4, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: axisColor }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: axisColor }}
                    axisLine={false}
                    tickLine={false}
                    tickFormatter={(v) =>
                      v >= 1_000_000
                        ? `${(v / 1_000_000).toFixed(0)}jt`
                        : v >= 1000
                        ? `${(v / 1000).toFixed(0)}rb`
                        : String(v)
                    }
                  />
                  <Tooltip
                    formatter={(value: any) => formatRpFull(Number(value) || 0)}
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar
                    dataKey="pemasukan"
                    name="Pemasukan"
                    fill="#05828e"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="pengeluaran"
                    name="Pengeluaran"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Chart 2: Division Workload & Project Distribution */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Sebaran Proyek Aktif &amp; Penyelesaian per Divisi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Perbandingan proyek berjalan, selesai, dan melewati tenggat
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {digest.projectOnTrackPct}% tepat jadwal
            </span>
          </div>

          {divisionChartData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-xs text-slate-400 dark:text-slate-500">
              Belum ada aktivitas proyek antar-divisi tercatat.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={divisionChartData}
                  margin={{ top: 8, right: 12, left: -12, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis
                    dataKey="divisi"
                    tick={{ fontSize: 11, fill: axisColor }}
                    axisLine={{ stroke: gridColor }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: axisColor }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#cbd5e1',
                      borderRadius: '0.75rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px' }} />
                  <Bar dataKey="Aktif" fill="#05828e" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Selesai" fill="#16a34a" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Terlambat" fill="#dc2626" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* ================= MAIN WORKSPACE SPLIT: DIVISION MATRIX + DECISION QUEUE ================= */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT (7 cols): Matriks Rapor Kinerja Divisi */}
        <div className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Matriks Rapor Kinerja Divisi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Klik salah satu baris divisi untuk membuka rincian anggota, proyek, dan biaya
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(
                [
                  { id: 'health', label: 'Kondisi' },
                  { id: 'projects', label: 'Proyek' },
                  { id: 'todo', label: 'To-Do %' },
                  { id: 'expense', label: 'Biaya' },
                ] as { id: SortKey; label: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => toggleSort(s.id)}
                  className={`px-2 py-1 rounded-lg border font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer ${
                    sortKey === s.id
                      ? 'border-[#05828e] bg-teal-50 dark:bg-teal-950/40 text-[#05828e] dark:text-teal-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <ArrowDownUp className="w-3 h-3" />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Divisi</th>
                  <th className="px-3 py-2.5 font-semibold">Kondisi</th>
                  <th className="px-3 py-2.5 font-semibold text-right">SDM</th>
                  <th className="px-3 py-2.5 font-semibold text-right">Proyek</th>
                  <th className="px-3 py-2.5 font-semibold text-right">To-Do</th>
                  <th className="px-3 py-2.5 font-semibold text-right">PM</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Pengeluaran</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {visibleDivisionRows.map((row) => {
                  const isSelected = selectedDivisionCode === row.kodeDivisi;
                  return (
                    <tr
                      key={row.kodeDivisi}
                      onClick={() =>
                        setSelectedDivisionCode(isSelected ? null : row.kodeDivisi)
                      }
                      className={`transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-teal-50/70 dark:bg-teal-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {row.kodeDivisi}
                        </div>
                        {row.namaDivisiLengkap !== row.kodeDivisi && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[110px]">
                            {row.namaDivisiLengkap}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap">
                        {renderHealthStatus(row)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        <div>{row.activeMembers}</div>
                        {(row.onLeaveCount > 0 || row.pendingLeaveCount > 0) && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400">
                            {row.onLeaveCount} cuti · {row.pendingLeaveCount} acc
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {row.projectOngoing + row.projectWaiting} / {row.projectTotal}
                        </div>
                        {row.projectOverdue > 0 && (
                          <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
                            {row.projectOverdue} terlambat
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums">
                        <span
                          className={`font-bold ${
                            row.todoCompletionPct >= 75
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : row.todoCompletionPct >= 50
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {row.todoCompletionPct}%
                        </span>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">
                          {row.todoCompleted}/{row.todoTotal}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {row.pmTotal > 0 ? `${row.pmTotal} (${row.pmAvgProgressPct}%)` : '-'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatRpCompact(row.expenseTotal)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* RIGHT (5 cols): Pusat Keputusan Siap Tindak */}
        <div className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Pusat Keputusan Siap Tindak
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Prioritas tindakan cepat berdasarkan kondisi data aktual
              </p>
            </div>

            <div className="inline-flex items-center rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px]">
              {(
                [
                  { id: 'all', label: 'Semua' },
                  { id: 'kritis', label: 'Kritis' },
                  { id: 'perhatian', label: 'Perhatian' },
                ] as { id: DecisionSeverityFilter; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDecisionFilter(f.id)}
                  className={`px-2 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    decisionFilter === f.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {visibleDecisions.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada item keputusan pada tingkat prioritas ini.
              </div>
            ) : (
              visibleDecisions.map((item) => {
                const isCritical = item.severity === 'kritis';
                const isAttention = item.severity === 'perhatian';
                return (
                  <div
                    key={item.id}
                    className="p-4 space-y-2 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`inline-flex items-center gap-1.5 font-bold ${
                          isCritical
                            ? 'text-rose-700 dark:text-rose-400'
                            : isAttention
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {isCritical ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : isAttention ? (
                          <Clock className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        <span>{item.category}</span>
                      </span>
                      <span className="font-mono tabular-nums text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {item.metricValue}
                      </span>
                    </div>

                    <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                      {item.title}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {item.detail}
                    </p>

                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleDecisionAction(item)}
                        className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#05828e] hover:bg-[#046c76] text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>{item.actionLabel}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* ================= SELECTED DIVISION DRILL-DOWN PANEL ================= */}
      {selectedDivision && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1 font-semibold text-[#05828e] dark:text-teal-400">
                  <Layers className="w-3.5 h-3.5" />
                  Rincian Divisi
                </span>
                <span>·</span>
                {renderHealthStatus(selectedDivision)}
              </div>
              <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-white">
                Divisi {selectedDivision.kodeDivisi}
                {selectedDivision.namaDivisiLengkap !== selectedDivision.kodeDivisi
                  ? ` — ${selectedDivision.namaDivisiLengkap}`
                  : ''}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {selectedDivision.healthReasons.length > 0
                  ? `Sorotan: ${selectedDivision.healthReasons.join(' · ')}`
                  : 'Semua metrik divisi berjalan stabil tanpa keterlambatan.'}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDivisionFilter(selectedDivision.kodeDivisi);
                  onShowToast?.(`Memfokuskan seluruh portal ke Divisi ${selectedDivision.kodeDivisi}`);
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Fokus ke Divisi Ini
              </button>
              <button
                type="button"
                onClick={() => setSelectedDivisionCode(null)}
                aria-label="Tutup panel divisi"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Column 1: Team & Leave Status */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5" />
                  Tim &amp; Status Cuti ({selectedDivision.members.length})
                </h4>
                <button
                  type="button"
                  onClick={() => onNavigateView('formCutiKaryawan')}
                  className="text-[11px] font-semibold text-[#05828e] dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Kelola Cuti
                </button>
              </div>
              {selectedDivision.members.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada karyawan terdaftar di divisi ini.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {selectedDivision.members.slice(0, 6).map((m) => (
                    <li key={m.id} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {m.namaLengkap}
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {m.kodeKaryawan}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {m.aktif === false ? 'Non-aktif' : 'Aktif'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Column 2: Division Projects */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Proyek Divisi ({selectedDivision.projects.length})
                </h4>
                <button
                  type="button"
                  onClick={() => onNavigateView('table')}
                  className="text-[11px] font-semibold text-[#05828e] dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Tabel Proyek
                </button>
              </div>
              {selectedDivision.projects.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada proyek di divisi ini.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {selectedDivision.projects.slice(0, 6).map((p) => {
                    const pTodos = todoTasks[p.id] || [];
                    const pDone = pTodos.filter((t) => t.completed || t.status === 'completed').length;
                    return (
                      <li key={p.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              onOpenProjectDetail
                                ? onOpenProjectDetail(p)
                                : onNavigateView('table')
                            }
                            className="font-semibold text-slate-800 dark:text-slate-100 hover:text-[#05828e] truncate block text-left cursor-pointer"
                          >
                            {p.namaKegiatan}
                          </button>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            {p.status} · {pDone}/{pTodos.length} tugas · {p.tanggal}
                          </div>
                        </div>
                        {onOpenProjectTodos && (
                          <button
                            type="button"
                            onClick={() => onOpenProjectTodos(p)}
                            className="text-[11px] font-semibold text-[#05828e] dark:text-teal-400 hover:underline shrink-0 cursor-pointer"
                          >
                            To-Do
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            {/* Column 3: Recent Division Expenses */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Pengeluaran Terkini ({formatRpCompact(selectedDivision.expenseTotal)})
                </h4>
                <button
                  type="button"
                  onClick={() => onNavigateView('pengeluaran')}
                  className="text-[11px] font-semibold text-[#05828e] dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Semua Biaya
                </button>
              </div>
              {selectedDivision.expenses.length === 0 ? (
                <p className="text-xs text-slate-400">Belum ada catatan pengeluaran pada periode ini.</p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {selectedDivision.expenses.slice(0, 6).map((e) => (
                    <li key={e.id} className="py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                          {e.kebutuhan || e.keterangan || '-'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          {e.tanggal} · {e.posKeluar || '-'}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                        {formatRpCompact(e.nominal)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
