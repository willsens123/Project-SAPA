import jsPDF from 'jspdf';
import {
  AppView,
  ComplaintItem,
  CutiKaryawanItem,
  DivisiItem,
  KaryawanItem,
  ListPMItem,
  MutasiItem,
  PengeluaranItem,
  ProjectItem,
  TodoTaskItem,
} from '../types';
import { SalurOrder, SalurProduct } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { getStoredStokSalurItems } from '../stokSalurData';
import { parseMoneySafe } from './mutasiAutoMatcher';
import { parseFinancialDateToIso } from './financialDateFilter';
import {
  diffDaysBetweenIso,
  resolveProjectDeadlineIso,
  SEED_REFERENCE_DATE_ISO,
  toLocalIsoDate,
} from './projectDeadlineUtils';

export type ExecutivePeriodFilter = 'all' | 'this_month' | 'last_30_days' | 'quarter';

export type DivisionHealthStatus = 'optimal' | 'attention' | 'critical';

export interface DivisionPerformanceRow {
  kodeDivisi: string;
  namaDivisiLengkap: string;
  headcount: number;
  activeMembers: number;
  onLeaveCount: number;
  pendingLeaveCount: number;
  projectTotal: number;
  projectWaiting: number;
  projectOngoing: number;
  projectDone: number;
  projectOverdue: number;
  projectDueSoon: number;
  todoTotal: number;
  todoCompleted: number;
  todoCompletionPct: number;
  pmTotal: number;
  pmAvgProgressPct: number;
  expenseTotal: number;
  expenseCount: number;
  healthStatus: DivisionHealthStatus;
  healthLabel: string;
  healthReasons: string[];
  projects: ProjectItem[];
  members: KaryawanItem[];
  expenses: PengeluaranItem[];
  leaves: CutiKaryawanItem[];
}

export interface MonthlyCashflowPoint {
  monthKey: string; // YYYY-MM
  label: string; // Nov 2021
  pemasukan: number;
  pengeluaran: number;
  netCashflow: number;
}

export interface ExecutiveDecisionItem {
  id: string;
  severity: 'kritis' | 'perhatian' | 'info';
  category: string;
  title: string;
  detail: string;
  metricValue: string;
  targetView: AppView;
  actionLabel: string;
  divisionCode?: string;
  project?: ProjectItem;
}

export interface ExecutivePortalDigest {
  periodLabel: string;
  referenceDateIso: string;
  totalDonasiIncome: number;
  totalSalurIncome: number;
  totalAjarIncome: number;
  totalIncome: number;
  totalExpense: number;
  netCashflow: number;
  expenseRatioPct: number;
  mutasiTotalCount: number;
  mutasiConnectedCount: number;
  mutasiReconciledPct: number;
  mutasiUnreconciledAmount: number;
  projectTotal: number;
  projectWaiting: number;
  projectOngoing: number;
  projectDone: number;
  projectOverdue: number;
  projectOnTrackPct: number;
  todoTotal: number;
  todoCompleted: number;
  todoCompletionPct: number;
  pmTotal: number;
  pmAvgProgressPct: number;
  pmOverdueCount: number;
  complaintTotal: number;
  complaintOpenCount: number;
  complaintProcessingCount: number;
  complaintResolvedCount: number;
  complaintResolutionPct: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalEmployees: number;
  pendingLeaveTotal: number;
  approvedLeaveTotal: number;
  monthlyTrends: MonthlyCashflowPoint[];
  divisionRows: DivisionPerformanceRow[];
  decisionItems: ExecutiveDecisionItem[];
}

export interface BuildExecutiveDigestInput {
  period: ExecutivePeriodFilter;
  divisionFilter?: string;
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
}

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatRpCompact(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toFixed(2)} M`;
  }
  if (abs >= 1_000_000) {
    return `${sign}Rp${(abs / 1_000_000).toFixed(1)} jt`;
  }
  return `${sign}Rp${Math.round(abs).toLocaleString('id-ID')}`;
}

export function formatRpFull(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}Rp${Math.round(Math.abs(amount)).toLocaleString('id-ID')}`;
}

export function getPeriodLabel(period: ExecutivePeriodFilter): string {
  switch (period) {
    case 'this_month':
      return 'Bulan Berjalan';
    case 'last_30_days':
      return '30 Hari Terakhir';
    case 'quarter':
      return 'Kuartal Berjalan (90 Hari)';
    case 'all':
    default:
      return 'Semua Periode';
  }
}

function normalizeDivCode(raw?: string): string {
  const cleaned = (raw || '').trim().toUpperCase();
  return cleaned || 'UMM';
}

function isTodoDone(task: TodoTaskItem): boolean {
  if (task.completed) return true;
  if (task.status === 'completed' || task.statusPengerjaan === 'selesai') return true;
  if (Array.isArray(task.subTasks) && task.subTasks.length > 0) {
    return task.subTasks.every((st) => st.completed);
  }
  return false;
}

function isProjectDone(status?: string): boolean {
  const s = (status || '').toLowerCase();
  return s.includes('done') || s.includes('complete') || s.includes('selesai');
}

function isProjectWaiting(status?: string): boolean {
  const s = (status || '').toLowerCase();
  return s.includes('waiting') || s.includes('pending');
}

function resolveAnchorIso(dates: (string | undefined)[]): string {
  const parsed = dates
    .map((d) => parseFinancialDateToIso(d))
    .filter((iso): iso is string => Boolean(iso));

  const todayIso = toLocalIsoDate(new Date());
  const currentYearPrefix = todayIso.slice(0, 4);
  if (parsed.some((iso) => iso.startsWith(currentYearPrefix))) {
    return todayIso;
  }
  if (parsed.some((iso) => iso.startsWith('2021-'))) {
    return SEED_REFERENCE_DATE_ISO;
  }
  if (parsed.length > 0) {
    return [...parsed].sort().pop() || todayIso;
  }
  return todayIso;
}

function isDateInPeriod(
  rawDate: string | undefined,
  period: ExecutivePeriodFilter,
  anchorIso: string
): boolean {
  if (period === 'all') return true;
  const iso = parseFinancialDateToIso(rawDate);
  if (!iso) return true; // Keep records without parseable date visible rather than silently dropping

  if (period === 'this_month') {
    return iso.slice(0, 7) === anchorIso.slice(0, 7);
  }
  const diff = diffDaysBetweenIso(anchorIso, iso); // positive means iso <= anchorIso
  if (period === 'last_30_days') {
    return diff >= -7 && diff <= 30;
  }
  if (period === 'quarter') {
    return diff >= -7 && diff <= 90;
  }
  return true;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return monthKey;
  return `${MONTH_SHORT_ID[m - 1]} ${y}`;
}

export function buildExecutivePortalDigest(
  input: BuildExecutiveDigestInput
): ExecutivePortalDigest {
  const {
    period,
    divisionFilter = 'ALL',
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
  } = input;

  const anchorIso = resolveAnchorIso([
    ...donasiOrders.map((d) => d.date),
    ...salurOrders.map((s) => s.date),
    ...transaksiAjarList.map((a) => a.date),
    ...pengeluaranList.map((e) => e.tanggal),
    ...mutasiItems.map((m) => m.date),
  ]);

  const divFilterNorm =
    divisionFilter && divisionFilter !== 'ALL' ? normalizeDivCode(divisionFilter) : 'ALL';

  // Filter period-sensitive collections
  const filteredDonasi = donasiOrders.filter((d) => isDateInPeriod(d.date, period, anchorIso));
  const filteredSalur = salurOrders.filter((s) => isDateInPeriod(s.date, period, anchorIso));
  const filteredAjar = transaksiAjarList.filter((a) => isDateInPeriod(a.date, period, anchorIso));
  const filteredExpensesAllDiv = pengeluaranList.filter((e) =>
    isDateInPeriod(e.tanggal, period, anchorIso)
  );
  const filteredMutasi = mutasiItems.filter((m) => isDateInPeriod(m.date, period, anchorIso));
  const filteredComplaints = complaints.filter((c) => isDateInPeriod(c.tanggal, period, anchorIso));

  const filteredExpenses =
    divFilterNorm === 'ALL'
      ? filteredExpensesAllDiv
      : filteredExpensesAllDiv.filter((e) => normalizeDivCode(e.divisi) === divFilterNorm);

  // Financial aggregates
  const totalDonasiIncome = filteredDonasi.reduce(
    (sum, d) => sum + parseMoneySafe(d.totalDana),
    0
  );
  const totalSalurIncome = filteredSalur.reduce(
    (sum, s) => sum + parseMoneySafe(s.totalDana),
    0
  );
  const totalAjarIncome = filteredAjar.reduce(
    (sum, a) => sum + parseMoneySafe(a.totalDana),
    0
  );
  const totalIncome = totalDonasiIncome + totalSalurIncome + totalAjarIncome;
  const totalExpense = filteredExpenses.reduce(
    (sum, e) => sum + Math.abs(Number(e.nominal) || 0),
    0
  );
  const netCashflow = totalIncome - totalExpense;
  const expenseRatioPct =
    totalIncome > 0 ? Math.round((totalExpense / totalIncome) * 100) : 0;

  // Mutasi reconciliation
  const mutasiTotalCount = filteredMutasi.length;
  const mutasiConnectedCount = filteredMutasi.filter(
    (m) => Boolean(m.linkedTransactions && m.linkedTransactions.length > 0)
  ).length;
  const mutasiReconciledPct =
    mutasiTotalCount > 0
      ? Math.round((mutasiConnectedCount / mutasiTotalCount) * 100)
      : 100;
  const mutasiUnreconciledAmount = filteredMutasi
    .filter((m) => !m.linkedTransactions || m.linkedTransactions.length === 0)
    .reduce((sum, m) => sum + Math.abs(Number(m.amount) || 0), 0);

  // Monthly cashflow chart points
  const monthlyMap = new Map<string, { pemasukan: number; pengeluaran: number }>();
  const addMonthly = (rawDate: string | undefined, kind: 'in' | 'out', amt: number) => {
    const iso = parseFinancialDateToIso(rawDate);
    if (!iso || amt <= 0) return;
    const key = iso.slice(0, 7);
    const cur = monthlyMap.get(key) || { pemasukan: 0, pengeluaran: 0 };
    if (kind === 'in') cur.pemasukan += amt;
    else cur.pengeluaran += amt;
    monthlyMap.set(key, cur);
  };

  filteredDonasi.forEach((d) => addMonthly(d.date, 'in', parseMoneySafe(d.totalDana)));
  filteredSalur.forEach((s) => addMonthly(s.date, 'in', parseMoneySafe(s.totalDana)));
  filteredAjar.forEach((a) => addMonthly(a.date, 'in', parseMoneySafe(a.totalDana)));
  filteredExpenses.forEach((e) =>
    addMonthly(e.tanggal, 'out', Math.abs(Number(e.nominal) || 0))
  );

  const monthlyTrends: MonthlyCashflowPoint[] = Array.from(monthlyMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([monthKey, vals]) => ({
      monthKey,
      label: formatMonthLabel(monthKey),
      pemasukan: vals.pemasukan,
      pengeluaran: vals.pengeluaran,
      netCashflow: vals.pemasukan - vals.pengeluaran,
    }));

  // Map projects by id for To-Do attribution
  const projectMap = new Map<string, ProjectItem>();
  projects.forEach((p) => projectMap.set(p.id, p));

  // Build canonical set of division codes
  const divDescMap = new Map<string, string>();
  divisiList.forEach((d) => {
    const code = normalizeDivCode(d.namaDivisi);
    divDescMap.set(code, d.keterangan && d.keterangan !== '-' ? d.keterangan : code);
  });
  projects.forEach((p) => {
    const code = normalizeDivCode(p.divisi);
    if (!divDescMap.has(code)) divDescMap.set(code, code);
  });
  karyawanList.forEach((k) => {
    const code = normalizeDivCode(k.divisi);
    if (!divDescMap.has(code)) divDescMap.set(code, code);
  });
  filteredExpensesAllDiv.forEach((e) => {
    const code = normalizeDivCode(e.divisi);
    if (!divDescMap.has(code)) divDescMap.set(code, code);
  });
  listPMList.forEach((pm) => {
    const code = normalizeDivCode(pm.proyekKode);
    if (!divDescMap.has(code)) divDescMap.set(code, code);
  });

  // Division aggregation
  const divisionRows: DivisionPerformanceRow[] = [];
  const allDivCodes = Array.from(divDescMap.keys());

  for (const kodeDivisi of allDivCodes) {
    const divMembers = karyawanList.filter(
      (k) => normalizeDivCode(k.divisi) === kodeDivisi
    );
    const activeMembers = divMembers.filter((k) => k.aktif !== false).length;

    const divLeaves = cutiKaryawanList.filter(
      (c) => normalizeDivCode(c.divisi) === kodeDivisi
    );
    const pendingLeaveCount = divLeaves.filter(
      (c) => c.status === 'Menunggu Acc'
    ).length;
    const onLeaveCount = divLeaves.filter((c) => {
      if (c.status !== 'Disetujui') return false;
      const startIso = parseFinancialDateToIso(c.tanggalMulai);
      const endIso = parseFinancialDateToIso(c.tanggalSelesai);
      if (!startIso || !endIso) return false;
      const refIso = startIso.startsWith('2021-') ? SEED_REFERENCE_DATE_ISO : anchorIso;
      return refIso >= startIso && refIso <= endIso;
    }).length;

    const divProjects = projects.filter(
      (p) => normalizeDivCode(p.divisi) === kodeDivisi
    );
    let projectWaiting = 0;
    let projectOngoing = 0;
    let projectDone = 0;
    let projectOverdue = 0;
    let projectDueSoon = 0;

    for (const proj of divProjects) {
      if (isProjectDone(proj.status)) {
        projectDone += 1;
      } else if (isProjectWaiting(proj.status)) {
        projectWaiting += 1;
      } else {
        projectOngoing += 1;
        const deadlineIso = resolveProjectDeadlineIso(proj);
        if (deadlineIso) {
          const refIso = deadlineIso.startsWith('2021-')
            ? SEED_REFERENCE_DATE_ISO
            : anchorIso;
          const diffDays = diffDaysBetweenIso(deadlineIso, refIso);
          if (diffDays < 0) projectOverdue += 1;
          else if (diffDays <= 7) projectDueSoon += 1;
        }
      }
    }

    // Todos linked to projects of this division OR non-project todos assigned to this division
    let todoTotal = 0;
    let todoCompleted = 0;
    Object.entries(todoTasks).forEach(([projId, tasks]) => {
      const parentProj = projectMap.get(projId);
      (tasks || []).forEach((task) => {
        const ownerDiv = normalizeDivCode(task.divisi || parentProj?.divisi);
        if (ownerDiv === kodeDivisi) {
          todoTotal += 1;
          if (isTodoDone(task)) todoCompleted += 1;
        }
      });
    });
    const todoCompletionPct =
      todoTotal > 0 ? Math.round((todoCompleted / todoTotal) * 100) : 100;

    const divPMs = listPMList.filter(
      (pm) => normalizeDivCode(pm.proyekKode) === kodeDivisi
    );
    const pmAvgProgressPct =
      divPMs.length > 0
        ? Math.round(
            divPMs.reduce((s, pm) => s + (Number(pm.progressPercent) || 0), 0) /
              divPMs.length
          )
        : 0;

    const divExpenses = filteredExpensesAllDiv.filter(
      (e) => normalizeDivCode(e.divisi) === kodeDivisi
    );
    const expenseTotal = divExpenses.reduce(
      (sum, e) => sum + Math.abs(Number(e.nominal) || 0),
      0
    );

    const healthReasons: string[] = [];
    if (projectOverdue > 0) {
      healthReasons.push(`${projectOverdue} proyek melewati tenggat`);
    }
    if (projectDueSoon > 0) {
      healthReasons.push(`${projectDueSoon} proyek tenggat <= 7 hari`);
    }
    if (todoTotal > 0 && todoCompletionPct < 50) {
      healthReasons.push(`penyelesaian To-Do ${todoCompletionPct}%`);
    }
    if (pendingLeaveCount > 0) {
      healthReasons.push(`${pendingLeaveCount} pengajuan cuti menunggu persetujuan`);
    }
    if (onLeaveCount > 0) {
      healthReasons.push(`${onLeaveCount} anggota sedang cuti`);
    }

    let healthStatus: DivisionHealthStatus = 'optimal';
    let healthLabel = 'Optimal';
    if (projectOverdue > 0 || (todoTotal >= 3 && todoCompletionPct < 45)) {
      healthStatus = 'critical';
      healthLabel = 'Beban Tinggi';
    } else if (
      projectDueSoon > 0 ||
      pendingLeaveCount > 0 ||
      (todoTotal > 0 && todoCompletionPct < 75) ||
      projectOngoing >= 4
    ) {
      healthStatus = 'attention';
      healthLabel = 'Perlu Perhatian';
    }

    divisionRows.push({
      kodeDivisi,
      namaDivisiLengkap: divDescMap.get(kodeDivisi) || kodeDivisi,
      headcount: divMembers.length,
      activeMembers,
      onLeaveCount,
      pendingLeaveCount,
      projectTotal: divProjects.length,
      projectWaiting,
      projectOngoing,
      projectDone,
      projectOverdue,
      projectDueSoon,
      todoTotal,
      todoCompleted,
      todoCompletionPct,
      pmTotal: divPMs.length,
      pmAvgProgressPct,
      expenseTotal,
      expenseCount: divExpenses.length,
      healthStatus,
      healthLabel,
      healthReasons,
      projects: divProjects,
      members: divMembers,
      expenses: divExpenses,
      leaves: divLeaves,
    });
  }

  // Sort divisions: critical first, then attention, then by active activity
  const statusWeight: Record<DivisionHealthStatus, number> = {
    critical: 0,
    attention: 1,
    optimal: 2,
  };
  divisionRows.sort((a, b) => {
    const sw = statusWeight[a.healthStatus] - statusWeight[b.healthStatus];
    if (sw !== 0) return sw;
    const scoreA = a.projectTotal + a.expenseCount + a.headcount;
    const scoreB = b.projectTotal + b.expenseCount + b.headcount;
    return scoreB - scoreA;
  });

  // Scope project & todo totals to active divisionFilter if selected
  const scopedDivisionRows =
    divFilterNorm === 'ALL'
      ? divisionRows
      : divisionRows.filter((r) => r.kodeDivisi === divFilterNorm);

  const projectTotal = scopedDivisionRows.reduce((s, r) => s + r.projectTotal, 0);
  const projectWaiting = scopedDivisionRows.reduce((s, r) => s + r.projectWaiting, 0);
  const projectOngoing = scopedDivisionRows.reduce((s, r) => s + r.projectOngoing, 0);
  const projectDone = scopedDivisionRows.reduce((s, r) => s + r.projectDone, 0);
  const projectOverdue = scopedDivisionRows.reduce((s, r) => s + r.projectOverdue, 0);
  const projectOnTrackPct =
    projectTotal > 0
      ? Math.round(((projectTotal - projectOverdue) / projectTotal) * 100)
      : 100;

  const todoTotal = scopedDivisionRows.reduce((s, r) => s + r.todoTotal, 0);
  const todoCompleted = scopedDivisionRows.reduce((s, r) => s + r.todoCompleted, 0);
  const todoCompletionPct =
    todoTotal > 0 ? Math.round((todoCompleted / todoTotal) * 100) : 100;

  // PM metrics
  const scopedPMs =
    divFilterNorm === 'ALL'
      ? listPMList
      : listPMList.filter((pm) => normalizeDivCode(pm.proyekKode) === divFilterNorm);
  const pmTotal = scopedPMs.length;
  const pmAvgProgressPct =
    pmTotal > 0
      ? Math.round(
          scopedPMs.reduce((s, pm) => s + (Number(pm.progressPercent) || 0), 0) /
            pmTotal
        )
      : 0;
  const pmOverdueCount = scopedPMs.filter((pm) => {
    if ((pm.progressPercent || 0) >= 100) return false;
    const iso = parseFinancialDateToIso(pm.deadline);
    if (!iso) return false;
    const refIso = iso.startsWith('2021-') ? SEED_REFERENCE_DATE_ISO : anchorIso;
    return diffDaysBetweenIso(iso, refIso) < 0;
  }).length;

  // Complaints
  const complaintTotal = filteredComplaints.length;
  const complaintOpenCount = filteredComplaints.filter(
    (c) => (c.status || 'Open') === 'Open'
  ).length;
  const complaintProcessingCount = filteredComplaints.filter(
    (c) => c.status === 'Diproses'
  ).length;
  const complaintResolvedCount = filteredComplaints.filter(
    (c) => c.status === 'Selesai'
  ).length;
  const complaintResolutionPct =
    complaintTotal > 0
      ? Math.round((complaintResolvedCount / complaintTotal) * 100)
      : 100;

  // Stock low / out of stock
  const containerStok = getStoredStokSalurItems();
  let lowStockCount = 0;
  let outOfStockCount = 0;
  if (containerStok.length > 0) {
    containerStok.forEach((st) => {
      const qty = Number(st.stok || 0);
      if (qty <= 0) outOfStockCount += 1;
      else if (qty <= 20) lowStockCount += 1;
    });
  } else {
    salurItems.forEach((item) => {
      const qty = Number(item.stock || 0);
      if (qty <= 0) outOfStockCount += 1;
      else if (qty <= 20) lowStockCount += 1;
    });
  }

  const totalEmployees = scopedDivisionRows.reduce((s, r) => s + r.headcount, 0);
  const pendingLeaveTotal = scopedDivisionRows.reduce(
    (s, r) => s + r.pendingLeaveCount,
    0
  );
  const approvedLeaveTotal = scopedDivisionRows.reduce(
    (s, r) => s + r.onLeaveCount,
    0
  );

  // Build Actionable Decision Queue (real items requiring leader action)
  const decisionItems: ExecutiveDecisionItem[] = [];

  // 1. Overdue or due-soon ongoing projects
  scopedDivisionRows.forEach((divRow) => {
    divRow.projects.forEach((proj) => {
      if (isProjectDone(proj.status) || isProjectWaiting(proj.status)) return;
      const deadlineIso = resolveProjectDeadlineIso(proj);
      if (!deadlineIso) return;
      const refIso = deadlineIso.startsWith('2021-')
        ? SEED_REFERENCE_DATE_ISO
        : anchorIso;
      const diffDays = diffDaysBetweenIso(deadlineIso, refIso);
      if (diffDays <= 7) {
        const projTodos = todoTasks[proj.id] || [];
        const doneTodos = projTodos.filter(isTodoDone).length;
        const isLate = diffDays < 0;
        decisionItems.push({
          id: `dec-proj-${proj.id}`,
          severity: isLate ? 'kritis' : 'perhatian',
          category: `Proyek ${divRow.kodeDivisi}`,
          title: `${proj.namaKegiatan} (${isLate ? `Terlambat ${Math.abs(diffDays)} hari` : `Tenggat ${diffDays} hari lagi`})`,
          detail: `Progres To-Do ${doneTodos}/${projTodos.length} selesai · Lokasi ${proj.lokasi || '-'}`,
          metricValue: `${doneTodos}/${projTodos.length} tugas`,
          targetView: 'todoList',
          actionLabel: 'Buka To-Do Proyek',
          divisionCode: divRow.kodeDivisi,
          project: proj,
        });
      }
    });
  });

  // 2. Unreconciled Bank Mutations
  const unreconciledCount = mutasiTotalCount - mutasiConnectedCount;
  if (unreconciledCount > 0) {
    decisionItems.push({
      id: 'dec-mutasi-reconcile',
      severity: unreconciledCount >= 5 ? 'kritis' : 'perhatian',
      category: 'Keuangan & Bank',
      title: `${unreconciledCount} mutasi rekening bank belum terekonsiliasi`,
      detail: `Nominal belum terhubung sebesar ${formatRpFull(mutasiUnreconciledAmount)}. Gunakan konfirmasi 1-klik agar pembukuan kas sinkron.`,
      metricValue: formatRpCompact(mutasiUnreconciledAmount),
      targetView: 'rekonsiliasiMutasi',
      actionLabel: 'Rekonsiliasi 1-Klik',
      divisionCode: 'KEU',
    });
  }

  // 3. Open / Diproses Complaints
  if (complaintOpenCount + complaintProcessingCount > 0) {
    decisionItems.push({
      id: 'dec-complaint-backlog',
      severity: complaintOpenCount > 0 ? 'kritis' : 'perhatian',
      category: 'Layanan & Komplain',
      title: `${complaintOpenCount} komplain Open & ${complaintProcessingCount} sedang diproses`,
      detail: `Segera tindak lanjuti keluhan terbuka agar SLA layanan donatur & customer terjaga (${complaintResolutionPct}% selesai).`,
      metricValue: `${complaintOpenCount + complaintProcessingCount} aktif`,
      targetView: 'complaint',
      actionLabel: 'Tangani Komplain',
    });
  }

  // 4. Pending Leave Approvals
  if (pendingLeaveTotal > 0) {
    decisionItems.push({
      id: 'dec-cuti-pending',
      severity: 'perhatian',
      category: 'SDM & Divisi',
      title: `${pendingLeaveTotal} pengajuan cuti karyawan menunggu persetujuan`,
      detail: `Tinjau jadwal cuti agar kapasitas operasional divisi tetap seimbang.`,
      metricValue: `${pendingLeaveTotal} pengajuan`,
      targetView: 'formCutiKaryawan',
      actionLabel: 'Tinjau Cuti',
    });
  }

  // 5. Overdue PM Campaigns
  if (pmOverdueCount > 0) {
    decisionItems.push({
      id: 'dec-pm-overdue',
      severity: 'perhatian',
      category: 'Distribusi PM',
      title: `${pmOverdueCount} kampanye List PM melewati batas waktu`,
      detail: `Tindak lanjuti penerima PM yang masih tertunda agar target pesan tersampaikan.`,
      metricValue: `${pmOverdueCount} kampanye`,
      targetView: 'listPM',
      actionLabel: 'Buka List PM',
    });
  }

  // 6. Low / Out of stock S-SALUR
  if (outOfStockCount + lowStockCount > 0) {
    decisionItems.push({
      id: 'dec-stock-low',
      severity: outOfStockCount > 0 ? 'kritis' : 'perhatian',
      category: 'Stok S-SALUR',
      title: `${outOfStockCount} stok habis & ${lowStockCount} item stok menipis (<= 20)`,
      detail: `Jadwalkan cetak ulang atau mutasi stok gudang agar pemenuhan order tidak terhambat.`,
      metricValue: `${outOfStockCount + lowStockCount} item`,
      targetView: 'stokItemSalur',
      actionLabel: 'Kelola Stok',
    });
  }

  // Fallback positive status item if queue is empty
  if (decisionItems.length === 0) {
    decisionItems.push({
      id: 'dec-all-healthy',
      severity: 'info',
      category: 'Status Organisasi',
      title: 'Seluruh indikator divisi dan keuangan berada pada batas aman',
      detail: 'Tidak ada proyek terlambat, komplain Open, atau tunggakan mendesak pada filter ini.',
      metricValue: '100% Terkendali',
      targetView: 'table',
      actionLabel: 'Lihat Tabel Proyek',
    });
  }

  const severityOrder: Record<ExecutiveDecisionItem['severity'], number> = {
    kritis: 0,
    perhatian: 1,
    info: 2,
  };
  decisionItems.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return {
    periodLabel: getPeriodLabel(period),
    referenceDateIso: anchorIso,
    totalDonasiIncome,
    totalSalurIncome,
    totalAjarIncome,
    totalIncome,
    totalExpense,
    netCashflow,
    expenseRatioPct,
    mutasiTotalCount,
    mutasiConnectedCount,
    mutasiReconciledPct,
    mutasiUnreconciledAmount,
    projectTotal,
    projectWaiting,
    projectOngoing,
    projectDone,
    projectOverdue,
    projectOnTrackPct,
    todoTotal,
    todoCompleted,
    todoCompletionPct,
    pmTotal,
    pmAvgProgressPct,
    pmOverdueCount,
    complaintTotal,
    complaintOpenCount,
    complaintProcessingCount,
    complaintResolvedCount,
    complaintResolutionPct,
    lowStockCount,
    outOfStockCount,
    totalEmployees,
    pendingLeaveTotal,
    approvedLeaveTotal,
    monthlyTrends,
    divisionRows,
    decisionItems,
  };
}

function escapeCsv(val: string | number): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export function exportExecutiveDivisionCsv(
  digest: ExecutivePortalDigest,
  scopeLabel: string
): string {
  const headers = [
    'Kode Divisi',
    'Keterangan Divisi',
    'Status Kondisi',
    'Anggota Aktif',
    'Sedang Cuti',
    'Cuti Menunggu Acc',
    'Total Proyek',
    'Ongoing',
    'Waiting Acc',
    'Selesai',
    'Terlambat',
    'To-Do Selesai',
    'To-Do Total',
    'Penyelesaian To-Do (%)',
    'Kampanye PM',
    'Rata-rata Progres PM (%)',
    'Total Pengeluaran (Rp)',
    'Catatan Kondisi',
  ];

  const lines = digest.divisionRows.map((row) =>
    [
      escapeCsv(row.kodeDivisi),
      escapeCsv(row.namaDivisiLengkap),
      escapeCsv(row.healthLabel),
      escapeCsv(row.activeMembers),
      escapeCsv(row.onLeaveCount),
      escapeCsv(row.pendingLeaveCount),
      escapeCsv(row.projectTotal),
      escapeCsv(row.projectOngoing),
      escapeCsv(row.projectWaiting),
      escapeCsv(row.projectDone),
      escapeCsv(row.projectOverdue),
      escapeCsv(row.todoCompleted),
      escapeCsv(row.todoTotal),
      escapeCsv(`${row.todoCompletionPct}%`),
      escapeCsv(row.pmTotal),
      escapeCsv(`${row.pmAvgProgressPct}%`),
      escapeCsv(row.expenseTotal),
      escapeCsv(row.healthReasons.join(' | ') || 'Berjalan normal'),
    ].join(',')
  );

  const csvContent = '\uFEFF' + [headers.map(escapeCsv).join(','), ...lines].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeScope = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const filename = `rapor-kinerja-divisi-${safeScope}-${dateStamp}.csv`;
  a.setAttribute('href', url);
  a.setAttribute('download', filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function exportExecutiveSummaryPdf(
  digest: ExecutivePortalDigest,
  scopeLabel: string
): string {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const usableWidth = pageWidth - marginX * 2;
  const nowStr = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Header Banner
  doc.setFillColor(5, 130, 142);
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('PORTAL ANALITIK PIMPINAN & RAPOR KINERJA DIVISI', marginX, 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Cakupan: ${scopeLabel}   |   Periode: ${digest.periodLabel}   |   Dicetak: ${nowStr}`,
    marginX,
    17
  );

  let cursorY = 28;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. Ringkasan Eksekutif Lintas Modul', marginX, cursorY);
  cursorY += 4;

  const boxWidth = (usableWidth - 9) / 4;
  const kpiCards = [
    {
      title: 'ARUS KAS BERSIH',
      val: formatRpFull(digest.netCashflow),
      sub: `Masuk ${formatRpCompact(digest.totalIncome)} · Keluar ${formatRpCompact(digest.totalExpense)}`,
    },
    {
      title: 'PROYEK & SLA TO-DO',
      val: `${digest.todoCompletionPct}% Tugas Selesai`,
      sub: `${digest.projectOngoing} ongoing · ${digest.projectDone} selesai · ${digest.projectOverdue} terlambat`,
    },
    {
      title: 'REKONSILIASI BANK',
      val: `${digest.mutasiReconciledPct}% Terekonsiliasi`,
      sub: `${digest.mutasiConnectedCount}/${digest.mutasiTotalCount} mutasi terhubung`,
    },
    {
      title: 'KOMPLAIN & LIST PM',
      val: `${digest.complaintResolutionPct}% Komplain Selesai`,
      sub: `${digest.complaintOpenCount} Open · Rata PM ${digest.pmAvgProgressPct}%`,
    },
  ];

  kpiCards.forEach((box, idx) => {
    const x = marginX + idx * (boxWidth + 3);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(x, cursorY, boxWidth, 17, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.title, x + 3, cursorY + 5);
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text(box.val, x + 3, cursorY + 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(71, 85, 105);
    doc.text(box.sub, x + 3, cursorY + 15);
  });

  cursorY += 23;

  // Division Scorecard Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Matriks Rapor Kinerja per Divisi', marginX, cursorY);
  cursorY += 3;

  const cols = [24, 34, 22, 26, 26, 26, 38, 77];
  const headers = [
    'Divisi',
    'Kondisi',
    'SDM',
    'Proyek',
    'To-Do',
    'Progres PM',
    'Pengeluaran',
    'Catatan Prioritas',
  ];

  doc.setFillColor(30, 41, 59);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.rect(marginX, cursorY, usableWidth, 7, 'F');
  let cx = marginX;
  headers.forEach((h, idx) => {
    doc.text(h, cx + 2, cursorY + 4.8);
    cx += cols[idx];
  });
  cursorY += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);

  digest.divisionRows.forEach((row, idx) => {
    if (cursorY > pageHeight - 18) {
      doc.addPage();
      cursorY = 14;
    }
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, cursorY, usableWidth, 6.5, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, cursorY + 6.5, marginX + usableWidth, cursorY + 6.5);
    doc.setTextColor(15, 23, 42);

    const vals = [
      row.kodeDivisi,
      row.healthLabel,
      `${row.activeMembers} (${row.onLeaveCount} cuti)`,
      `${row.projectOngoing} act / ${row.projectDone} ok`,
      `${row.todoCompleted}/${row.todoTotal} (${row.todoCompletionPct}%)`,
      `${row.pmTotal} (${row.pmAvgProgressPct}%)`,
      formatRpCompact(row.expenseTotal),
      (row.healthReasons.join(' · ') || 'Berjalan normal').slice(0, 48),
    ];

    let x = marginX;
    vals.forEach((v, i) => {
      doc.text(v, x + 2, cursorY + 4.4);
      x += cols[i];
    });
    cursorY += 6.5;
  });

  cursorY += 7;
  if (cursorY > pageHeight - 36) {
    doc.addPage();
    cursorY = 14;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('3. Daftar Keputusan & Tindak Lanjut Prioritas', marginX, cursorY);
  cursorY += 5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  digest.decisionItems.slice(0, 8).forEach((dec, idx) => {
    if (cursorY > pageHeight - 12) {
      doc.addPage();
      cursorY = 14;
    }
    const prefix = dec.severity === 'kritis' ? '[KRITIS]' : dec.severity === 'perhatian' ? '[PERHATIAN]' : '[INFO]';
    doc.text(
      `${idx + 1}. ${prefix} ${dec.category}: ${dec.title} — Aksi: ${dec.actionLabel}`,
      marginX + 2,
      cursorY
    );
    cursorY += 5;
  });

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeScope = scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const filename = `laporan-pimpinan-${safeScope}-${dateStamp}.pdf`;
  doc.save(filename);
  return filename;
}
