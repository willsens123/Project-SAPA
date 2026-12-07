import { AccountItem } from '../accountData';
import { CutiKaryawanItem } from '../cutiKaryawanData';
import { HariKhususItem, loadHariKhususList } from '../hariKhususData';
import {
  calculateEligibleLeaveDays,
  isDateNationalHoliday,
  loadPreviousLeaveBalances,
  toDateStr,
} from '../rekapAbsensiData';
import { saveTodosForProject } from '../todoListData';
import {
  KaryawanItem,
  LoginActivityRecord,
  ProjectItem,
  TodoSubTaskItem,
  TodoTaskItem,
  UserRole,
} from '../types';
import { dispatchAuditEvent } from './auditEventBus';
import { parseFinancialDateToIso, formatIsoDateIndo } from './financialDateFilter';
import {
  SEED_REFERENCE_DATE_ISO,
  diffDaysBetweenIso,
  toLocalIsoDate,
} from './projectDeadlineUtils';

export const SDM_WORKLOAD_AUDIT_UPDATED_EVENT = 'yppln_sdm_workload_audit_updated';

export function notifySdmWorkloadAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SDM_WORKLOAD_AUDIT_UPDATED_EVENT));
  }
}

export interface TodoConflictSummary {
  projectId: string;
  projectName: string;
  taskId: string;
  subTaskId: string | null;
  title: string;
  deadlineIso: string;
  divisi: string;
}

export interface CutiApprovalAuditItem {
  cuti: CutiKaryawanItem;
  employee?: KaryawanItem;
  eligibleWorkingDays: number;
  durationMismatch: boolean;
  yearlyRemainingBefore: number;
  yearlyRemainingAfter: number;
  exceedsQuota: boolean;
  conflictingTodos: TodoConflictSummary[];
  overlappingCutis: CutiKaryawanItem[];
  isSafeToApprove: boolean;
  riskSeverity: 'ok' | 'warning' | 'critical';
  reasons: string[];
}

export type TodoWorkloadIssueType =
  | 'inactive_assignee'
  | 'unassigned'
  | 'leave_conflict'
  | 'overdue';

export interface TodoWorkloadIssueItem {
  rowId: string;
  issueType: TodoWorkloadIssueType;
  projectId: string;
  projectName: string;
  taskId: string;
  subTaskId: string | null;
  title: string;
  divisi: string;
  deadlineIso: string | null;
  rawDeadline: string;
  assignedCodes: string[];
  inactiveEmployeeNames: string[];
  conflictingLeaveNomor?: string;
  daysOverdue: number;
  status: 'not_started' | 'ongoing' | 'completed';
  severity: 'critical' | 'warning';
  description: string;
}

export interface EmployeeWorkloadSummary {
  employee: KaryawanItem;
  openTasksCount: number;
  overdueTasksCount: number;
  notStartedTasksCount: number;
  ongoingTasksCount: number;
  onLeaveTodayOrUpcoming: boolean;
  upcomingLeaveLabel?: string;
  cutiTahun: number;
  cutiDigunakan: number;
  rawCutiTersisa: number;
  cutiTersisa: number;
  isOverloaded: boolean;
}

export interface DivisionImbalanceItem {
  divisi: string;
  overloadedEmployee: KaryawanItem;
  overloadedOpenCount: number;
  lightestPeer: KaryawanItem;
  lightestOpenCount: number;
  movableTaskCount: number;
}

export interface EmployeeAbsensiAuditItem {
  employee: KaryawanItem;
  year: number;
  cutiTahun: number;
  cutiDigunakan: number;
  rawRemaining: number;
  cutiTersisa: number;
  sisaTahunLalu: number;
  durationMismatchCutis: CutiKaryawanItem[];
  activeOrUpcomingLeaves: CutiKaryawanItem[];
  hasZeroPrevLeaveConfigured: boolean;
  isDeficit: boolean;
  issueLabel: string;
}

export type EmployeeHealthIssueType =
  | 'missing_role'
  | 'missing_email'
  | 'inactive_still_holding_work'
  | 'duplicate_code'
  | 'multi_active_sessions';

export interface EmployeeHealthIssueItem {
  id: string;
  employee: KaryawanItem;
  issueType: EmployeeHealthIssueType;
  severity: 'critical' | 'warning';
  openTodosCount: number;
  activeAccountsCount: number;
  activeSessionsCount: number;
  description: string;
}

export type AccountOwnershipIssueType =
  | 'inactive_holder'
  | 'unassigned_or_generic_holder'
  | 'inactive_no_reason';

export interface AccountOwnershipIssueItem {
  account: AccountItem;
  matchedEmployee?: KaryawanItem;
  suggestedReplacement?: KaryawanItem;
  issueType: AccountOwnershipIssueType;
  severity: 'critical' | 'warning';
  description: string;
}

export interface SdmWorkloadAuditDigest {
  referenceDateIso: string;
  targetYear: number;
  cutiAuditItems: CutiApprovalAuditItem[];
  pendingCutiCount: number;
  safePendingCutiCount: number;
  conflictPendingCutiCount: number;
  durationMismatchCutiCount: number;
  overlapCutiCount: number;

  absensiAuditItems: EmployeeAbsensiAuditItem[];
  absensiDeficitCount: number;
  absensiActiveOrUpcomingLeaveCount: number;

  todoWorkloadIssues: TodoWorkloadIssueItem[];
  inactiveAssigneeTodoCount: number;
  unassignedTodoCount: number;
  leaveConflictTodoCount: number;
  overdueTodoCount: number;

  employeeWorkloads: EmployeeWorkloadSummary[];
  divisionImbalances: DivisionImbalanceItem[];

  employeeHealthIssues: EmployeeHealthIssueItem[];
  multiActiveSessionRecords: LoginActivityRecord[];

  accountOwnershipIssues: AccountOwnershipIssueItem[];
  inactiveAccountHolderCount: number;

  totalActionableCount: number;
}

export function isEmployeeActive(emp?: KaryawanItem | null): boolean {
  if (!emp) return false;
  return emp.aktif !== false && !emp.tanggalBerhenti;
}

function normalizeText(raw?: string): string {
  return (raw || '').trim().toLowerCase();
}

function parseAssignedCodes(idKaryawanAssignJob?: string): string[] {
  if (!idKaryawanAssignJob) return [];
  return idKaryawanAssignJob
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== '-');
}

function findEmployeeByCodeOrId(
  codeOrId: string,
  karyawanList: KaryawanItem[]
): KaryawanItem | undefined {
  const key = codeOrId.trim().toLowerCase();
  if (!key) return undefined;
  return karyawanList.find(
    (k) =>
      k.kodeKaryawan.trim().toLowerCase() === key ||
      k.id.trim().toLowerCase() === key
  );
}

function matchEmployeeFromPemegang(
  pemegang: string,
  karyawanList: KaryawanItem[]
): KaryawanItem | undefined {
  const p = normalizeText(pemegang);
  if (!p) return undefined;
  return karyawanList.find((k) => {
    const full = normalizeText(k.namaLengkap);
    const nick = normalizeText(k.namaPanggilan);
    const code = normalizeText(k.kodeKaryawan);
    return (
      (full && p.includes(full)) ||
      (nick && nick.length >= 3 && p.includes(nick)) ||
      (code && p.includes(code))
    );
  });
}

function resolveTaskStatus(
  item: { completed?: boolean; status?: string; statusPengerjaan?: string }
): 'not_started' | 'ongoing' | 'completed' {
  if (
    item.completed ||
    item.status === 'completed' ||
    item.statusPengerjaan === 'selesai'
  ) {
    return 'completed';
  }
  if (item.status === 'ongoing' || item.statusPengerjaan === 'ongoing') {
    return 'ongoing';
  }
  return 'not_started';
}

function isQuotaDeductingLeave(jenisCuti: string): boolean {
  return (
    jenisCuti === 'Ijin Cuti Full' || jenisCuti === 'Ijin Cuti Setengah Hari'
  );
}

export function getNextWorkingDayIso(
  afterIso: string,
  hariKhususList: HariKhususItem[]
): string {
  const parts = afterIso.split('-').map(Number);
  const base =
    parts.length === 3 && !parts.some(isNaN)
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
  const cursor = new Date(base);
  cursor.setDate(cursor.getDate() + 1);

  for (let i = 0; i < 30; i++) {
    const day = cursor.getDay();
    const iso = toDateStr(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
    const hol = isDateNationalHoliday(iso, hariKhususList);
    if (day !== 0 && day !== 6 && !hol.isHoliday) {
      return iso;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return toDateStr(cursor.getFullYear(), cursor.getMonth(), cursor.getDate());
}

interface FlattenedOpenTodo {
  rowId: string;
  projectId: string;
  projectName: string;
  taskId: string;
  subTaskId: string | null;
  title: string;
  divisi: string;
  deadlineIso: string | null;
  rawDeadline: string;
  assignedCodes: string[];
  status: 'not_started' | 'ongoing' | 'completed';
}

function flattenAllTodos(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>
): FlattenedOpenTodo[] {
  const projectMap = new Map<string, ProjectItem>();
  projects.forEach((p) => projectMap.set(p.id, p));

  const allProjectIds = Array.from(
    new Set([...projects.map((p) => p.id), ...Object.keys(projectTodos || {})])
  );

  const rows: FlattenedOpenTodo[] = [];
  allProjectIds.forEach((projId) => {
    const proj = projectMap.get(projId);
    const tasks = projectTodos[projId] || [];
    const projName = proj?.namaKegiatan || (projId.startsWith('non-proj') ? 'Non Proyek' : projId);
    const projDiv = (proj?.divisi || '').toUpperCase();

    tasks.forEach((t) => {
      if (t.subTasks && t.subTasks.length > 0) {
        t.subTasks.forEach((st: TodoSubTaskItem) => {
          const status = resolveTaskStatus(st);
          const rawDeadline = st.deadline || t.deadline || '';
          const deadlineIso = parseFinancialDateToIso(rawDeadline);
          const codes = parseAssignedCodes(
            st.idKaryawanAssignJob || t.idKaryawanAssignJob
          );
          rows.push({
            rowId: `${projId}__${t.id}__${st.id}`,
            projectId: projId,
            projectName: st.jenisNonProyekNama || t.jenisNonProyekNama || projName,
            taskId: t.id,
            subTaskId: st.id,
            title: st.title || t.task || 'Sub-Tugas',
            divisi: (st.divisi || t.divisi || projDiv || 'UMM').toUpperCase(),
            deadlineIso,
            rawDeadline,
            assignedCodes: codes,
            status,
          });
        });
      } else {
        const status = resolveTaskStatus(t);
        const rawDeadline = t.deadline || '';
        const deadlineIso = parseFinancialDateToIso(rawDeadline);
        const codes = parseAssignedCodes(t.idKaryawanAssignJob);
        rows.push({
          rowId: `${projId}__${t.id}`,
          projectId: projId,
          projectName: t.jenisNonProyekNama || projName,
          taskId: t.id,
          subTaskId: null,
          title: t.task || 'Tugas Utama',
          divisi: (t.divisi || projDiv || 'UMM').toUpperCase(),
          deadlineIso,
          rawDeadline,
          assignedCodes: codes,
          status,
        });
      }
    });
  });

  return rows;
}

function chooseReplacementEmployee(
  divisi: string,
  karyawanList: KaryawanItem[],
  openCountByEmpId: Map<string, number>,
  excludeEmpIds: Set<string> = new Set()
): KaryawanItem | undefined {
  const active = karyawanList.filter(
    (k) => isEmployeeActive(k) && !excludeEmpIds.has(k.id)
  );
  if (active.length === 0) return undefined;

  const normalizedDiv = (divisi || '').trim().toUpperCase();
  const sameDiv = active.filter(
    (k) => (k.divisi || '').trim().toUpperCase() === normalizedDiv
  );
  const pool = sameDiv.length > 0 ? sameDiv : active;

  return [...pool].sort((a, b) => {
    const aLoad = openCountByEmpId.get(a.id) ?? 0;
    const bLoad = openCountByEmpId.get(b.id) ?? 0;
    if (aLoad !== bLoad) return aLoad - bLoad;
    const aRoleScore = a.role === 'kepala_divisi' ? 0 : a.role === 'super_admin' ? 1 : 2;
    const bRoleScore = b.role === 'kepala_divisi' ? 0 : b.role === 'super_admin' ? 1 : 2;
    return aRoleScore - bRoleScore;
  })[0];
}

export function buildSdmWorkloadAuditDigest(params: {
  karyawanList: KaryawanItem[];
  cutiList: CutiKaryawanItem[];
  hariKhususList?: HariKhususItem[];
  projects?: ProjectItem[];
  projectTodos?: Record<string, TodoTaskItem[]>;
  accountList?: AccountItem[];
  loginActivityLogs?: LoginActivityRecord[];
  targetYear?: number;
  referenceDateIso?: string;
}): SdmWorkloadAuditDigest {
  const {
    karyawanList = [],
    cutiList = [],
    hariKhususList = loadHariKhususList(),
    projects = [],
    projectTodos = {},
    accountList = [],
    loginActivityLogs = [],
    targetYear,
    referenceDateIso,
  } = params;

  const todayIso = toLocalIsoDate(new Date());
  const effectiveRefIso = referenceDateIso || todayIso;

  // Pick year automatically from selected targetYear or cuti dataset dominant year
  const resolvedYear =
    targetYear ||
    (() => {
      const counts = new Map<number, number>();
      cutiList.forEach((c) => {
        const y = parseInt((c.tanggalMulai || '').slice(0, 4), 10);
        if (!isNaN(y)) counts.set(y, (counts.get(y) || 0) + 1);
      });
      let bestYear = 2021;
      let bestCount = -1;
      counts.forEach((cnt, yr) => {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestYear = yr;
        }
      });
      return bestYear;
    })();

  const prevLeaveMap = loadPreviousLeaveBalances();
  const flatTodos = flattenAllTodos(projects, projectTodos);
  const openTodos = flatTodos.filter((t) => t.status !== 'completed');

  // Map open tasks count per active employee
  const openCountByEmpId = new Map<string, number>();
  const overdueCountByEmpId = new Map<string, number>();
  const notStartedCountByEmpId = new Map<string, number>();
  const ongoingCountByEmpId = new Map<string, number>();
  const openTodosByEmpId = new Map<string, FlattenedOpenTodo[]>();

  openTodos.forEach((todo) => {
    todo.assignedCodes.forEach((code) => {
      const emp = findEmployeeByCodeOrId(code, karyawanList);
      if (!emp) return;
      openCountByEmpId.set(emp.id, (openCountByEmpId.get(emp.id) || 0) + 1);
      if (todo.deadlineIso && todo.deadlineIso < effectiveRefIso) {
        overdueCountByEmpId.set(emp.id, (overdueCountByEmpId.get(emp.id) || 0) + 1);
      }
      if (todo.status === 'not_started') {
        notStartedCountByEmpId.set(emp.id, (notStartedCountByEmpId.get(emp.id) || 0) + 1);
      } else if (todo.status === 'ongoing') {
        ongoingCountByEmpId.set(emp.id, (ongoingCountByEmpId.get(emp.id) || 0) + 1);
      }
      const arr = openTodosByEmpId.get(emp.id) || [];
      arr.push(todo);
      openTodosByEmpId.set(emp.id, arr);
    });
  });

  // Compute raw yearly quota per employee (without clamping at 0 so deficit is visible)
  const yearlyStatsByEmpId = new Map<
    string,
    { cutiTahun: number; approvedQuotaUsed: number; sisaTahunLalu: number }
  >();
  karyawanList.forEach((emp) => {
    const sisaTahunLalu = prevLeaveMap[emp.id] ?? 0;
    const cutiTahun = 12 + sisaTahunLalu;
    let approvedQuotaUsed = 0;

    cutiList.forEach((c) => {
      if (c.karyawanId !== emp.id && c.kodeKaryawan !== emp.kodeKaryawan) return;
      if (c.status !== 'Disetujui') return;
      if (!isQuotaDeductingLeave(c.jenisCuti)) return;
      approvedQuotaUsed += calculateEligibleLeaveDays(c, hariKhususList, resolvedYear);
    });

    yearlyStatsByEmpId.set(emp.id, {
      cutiTahun,
      approvedQuotaUsed,
      sisaTahunLalu,
    });
  });

  // 1. Audit Cuti Approvals & Duration Consistency
  const cutiAuditItems: CutiApprovalAuditItem[] = cutiList.map((cuti) => {
    const employee =
      karyawanList.find(
        (k) => k.id === cuti.karyawanId || k.kodeKaryawan === cuti.kodeKaryawan
      ) || undefined;
    const cutiYear =
      parseInt((cuti.tanggalMulai || '').slice(0, 4), 10) || resolvedYear;
    const eligibleWorkingDays = calculateEligibleLeaveDays(
      cuti,
      hariKhususList,
      cutiYear
    );
    const durationMismatch =
      cuti.status !== 'Ditolak' &&
      Math.abs((cuti.durasiHari ?? 0) - eligibleWorkingDays) > 0.01;

    const stats = employee
      ? yearlyStatsByEmpId.get(employee.id) || {
          cutiTahun: 12,
          approvedQuotaUsed: 0,
          sisaTahunLalu: 0,
        }
      : { cutiTahun: 12, approvedQuotaUsed: 0, sisaTahunLalu: 0 };

    const yearlyRemainingBefore = stats.cutiTahun - stats.approvedQuotaUsed;
    const quotaImpact = isQuotaDeductingLeave(cuti.jenisCuti)
      ? eligibleWorkingDays
      : 0;
    const yearlyRemainingAfter =
      cuti.status === 'Menunggu Acc'
        ? yearlyRemainingBefore - quotaImpact
        : yearlyRemainingBefore;

    const exceedsQuota =
      cuti.status === 'Menunggu Acc' &&
      isQuotaDeductingLeave(cuti.jenisCuti) &&
      eligibleWorkingDays > yearlyRemainingBefore;

    const empOpenTodos = employee ? openTodosByEmpId.get(employee.id) || [] : [];
    const conflictingTodos: TodoConflictSummary[] = [];
    if (cuti.status !== 'Ditolak' && cuti.tanggalMulai && cuti.tanggalSelesai) {
      empOpenTodos.forEach((todo) => {
        if (
          todo.deadlineIso &&
          todo.deadlineIso >= cuti.tanggalMulai &&
          todo.deadlineIso <= cuti.tanggalSelesai
        ) {
          conflictingTodos.push({
            projectId: todo.projectId,
            projectName: todo.projectName,
            taskId: todo.taskId,
            subTaskId: todo.subTaskId,
            title: todo.title,
            deadlineIso: todo.deadlineIso,
            divisi: todo.divisi,
          });
        }
      });
    }

    const overlappingCutis = cutiList.filter((other) => {
      if (other.id === cuti.id || other.status === 'Ditolak' || cuti.status === 'Ditolak') {
        return false;
      }
      const sameEmp =
        other.karyawanId === cuti.karyawanId ||
        (other.kodeKaryawan && other.kodeKaryawan === cuti.kodeKaryawan);
      if (!sameEmp) return false;
      if (!other.tanggalMulai || !other.tanggalSelesai || !cuti.tanggalMulai || !cuti.tanggalSelesai) {
        return false;
      }
      return (
        cuti.tanggalMulai <= other.tanggalSelesai &&
        cuti.tanggalSelesai >= other.tanggalMulai
      );
    });

    const reasons: string[] = [];
    if (exceedsQuota) {
      reasons.push(
        `Melebihi sisa kuota cuti (${yearlyRemainingBefore} hari tersisa, butuh ${eligibleWorkingDays} hari)`
      );
    }
    if (conflictingTodos.length > 0) {
      reasons.push(
        `${conflictingTodos.length} To-Do aktif jatuh pada rentang cuti`
      );
    }
    if (overlappingCutis.length > 0) {
      reasons.push(
        `Tanggal tumpang tindih dengan pengajuan ${overlappingCutis.map((o) => o.nomorPengajuan).join(', ')}`
      );
    }
    if (durationMismatch) {
      reasons.push(
        `Durasi tercatat ${cuti.durasiHari} hr, hari kerja efektif ${eligibleWorkingDays} hr`
      );
    }

    const isSafeToApprove =
      cuti.status === 'Menunggu Acc' &&
      !exceedsQuota &&
      conflictingTodos.length === 0 &&
      overlappingCutis.length === 0;

    let riskSeverity: 'ok' | 'warning' | 'critical' = 'ok';
    if (exceedsQuota || overlappingCutis.length > 0 || conflictingTodos.length > 0) {
      riskSeverity = exceedsQuota || conflictingTodos.length > 0 ? 'critical' : 'warning';
    } else if (durationMismatch) {
      riskSeverity = 'warning';
    }

    return {
      cuti,
      employee,
      eligibleWorkingDays,
      durationMismatch,
      yearlyRemainingBefore,
      yearlyRemainingAfter,
      exceedsQuota,
      conflictingTodos,
      overlappingCutis,
      isSafeToApprove,
      riskSeverity,
      reasons,
    };
  });

  const pendingItems = cutiAuditItems.filter((c) => c.cuti.status === 'Menunggu Acc');
  const pendingCutiCount = pendingItems.length;
  const safePendingCutiCount = pendingItems.filter((c) => c.isSafeToApprove).length;
  const conflictPendingCutiCount = pendingItems.filter((c) => !c.isSafeToApprove).length;
  const durationMismatchCutiCount = cutiAuditItems.filter((c) => c.durationMismatch).length;
  const overlapCutiCount = cutiAuditItems.filter((c) => c.overlappingCutis.length > 0).length;

  // 2. Audit Rekap Absensi per Active Employee
  // Check leave window around reference date (or seed reference 2021-11-15 if seed data dominates)
  const leaveCheckAnchorIso = cutiList.some((c) => (c.tanggalMulai || '').startsWith(todayIso.slice(0, 4)))
    ? todayIso
    : SEED_REFERENCE_DATE_ISO;

  const absensiAuditItems: EmployeeAbsensiAuditItem[] = karyawanList
    .filter((k) => isEmployeeActive(k))
    .map((emp) => {
      const stats = yearlyStatsByEmpId.get(emp.id) || {
        cutiTahun: 12,
        approvedQuotaUsed: 0,
        sisaTahunLalu: 0,
      };
      const rawRemaining = stats.cutiTahun - stats.approvedQuotaUsed;
      const cutiTersisa = Math.max(0, rawRemaining);

      const empCutis = cutiAuditItems.filter(
        (ca) =>
          ca.cuti.karyawanId === emp.id || ca.cuti.kodeKaryawan === emp.kodeKaryawan
      );
      const durationMismatchCutis = empCutis
        .filter((ca) => ca.durationMismatch)
        .map((ca) => ca.cuti);

      const activeOrUpcomingLeaves = empCutis
        .filter((ca) => {
          if (ca.cuti.status === 'Ditolak') return false;
          if (!ca.cuti.tanggalMulai || !ca.cuti.tanggalSelesai) return false;
          const daysUntilEnd = diffDaysBetweenIso(ca.cuti.tanggalSelesai, leaveCheckAnchorIso);
          const daysUntilStart = diffDaysBetweenIso(ca.cuti.tanggalMulai, leaveCheckAnchorIso);
          return daysUntilEnd >= 0 && daysUntilStart <= 14;
        })
        .map((ca) => ca.cuti);

      const isDeficit = rawRemaining < 0;
      const hasZeroPrevLeaveConfigured = prevLeaveMap[emp.id] === undefined;

      const labels: string[] = [];
      if (isDeficit) labels.push(`Defisit kuota ${Math.abs(rawRemaining)} hari`);
      if (durationMismatchCutis.length > 0)
        labels.push(`${durationMismatchCutis.length} cuti durasi belum sinkron hari libur`);
      if (activeOrUpcomingLeaves.length > 0)
        labels.push(`${activeOrUpcomingLeaves.length} jadwal cuti aktif/dekat`);

      return {
        employee: emp,
        year: resolvedYear,
        cutiTahun: stats.cutiTahun,
        cutiDigunakan: stats.approvedQuotaUsed,
        rawRemaining,
        cutiTersisa,
        sisaTahunLalu: stats.sisaTahunLalu,
        durationMismatchCutis,
        activeOrUpcomingLeaves,
        hasZeroPrevLeaveConfigured,
        isDeficit,
        issueLabel: labels.join(' · ') || 'Kuota & absensi normal',
      };
    });

  const absensiDeficitCount = absensiAuditItems.filter((a) => a.isDeficit).length;
  const absensiActiveOrUpcomingLeaveCount = absensiAuditItems.filter(
    (a) => a.activeOrUpcomingLeaves.length > 0
  ).length;

  // 3. Audit To-Do Workload Issues (Inactive assignee, Unassigned, Leave conflict, Overdue)
  const todoWorkloadIssues: TodoWorkloadIssueItem[] = [];
  const activeLeaveRanges = cutiList.filter((c) => c.status !== 'Ditolak');

  openTodos.forEach((todo) => {
    // 3a. Unassigned
    if (todo.assignedCodes.length === 0) {
      todoWorkloadIssues.push({
        rowId: `${todo.rowId}__unassigned`,
        issueType: 'unassigned',
        projectId: todo.projectId,
        projectName: todo.projectName,
        taskId: todo.taskId,
        subTaskId: todo.subTaskId,
        title: todo.title,
        divisi: todo.divisi,
        deadlineIso: todo.deadlineIso,
        rawDeadline: todo.rawDeadline,
        assignedCodes: [],
        inactiveEmployeeNames: [],
        daysOverdue:
          todo.deadlineIso && todo.deadlineIso < effectiveRefIso
            ? diffDaysBetweenIso(effectiveRefIso, todo.deadlineIso)
            : 0,
        status: todo.status,
        severity: 'warning',
        description: `Tugas "${todo.title}" belum memiliki PIC di divisi ${todo.divisi}`,
      });
    } else {
      // 3b. Assigned to inactive employee
      const inactiveNames: string[] = [];
      todo.assignedCodes.forEach((code) => {
        const emp = findEmployeeByCodeOrId(code, karyawanList);
        if (emp && !isEmployeeActive(emp)) {
          inactiveNames.push(emp.namaLengkap);
        }
      });

      if (inactiveNames.length > 0) {
        todoWorkloadIssues.push({
          rowId: `${todo.rowId}__inactive`,
          issueType: 'inactive_assignee',
          projectId: todo.projectId,
          projectName: todo.projectName,
          taskId: todo.taskId,
          subTaskId: todo.subTaskId,
          title: todo.title,
          divisi: todo.divisi,
          deadlineIso: todo.deadlineIso,
          rawDeadline: todo.rawDeadline,
          assignedCodes: todo.assignedCodes,
          inactiveEmployeeNames: inactiveNames,
          daysOverdue: 0,
          status: todo.status,
          severity: 'critical',
          description: `Masih ditugaskan ke karyawan tidak aktif: ${inactiveNames.join(', ')}`,
        });
      }

      // 3c. Leave conflict
      if (todo.deadlineIso) {
        for (const code of todo.assignedCodes) {
          const emp = findEmployeeByCodeOrId(code, karyawanList);
          if (!emp) continue;
          const clashingLeave = activeLeaveRanges.find(
            (c) =>
              (c.karyawanId === emp.id || c.kodeKaryawan === emp.kodeKaryawan) &&
              c.tanggalMulai &&
              c.tanggalSelesai &&
              todo.deadlineIso! >= c.tanggalMulai &&
              todo.deadlineIso! <= c.tanggalSelesai
          );
          if (clashingLeave) {
            todoWorkloadIssues.push({
              rowId: `${todo.rowId}__leave`,
              issueType: 'leave_conflict',
              projectId: todo.projectId,
              projectName: todo.projectName,
              taskId: todo.taskId,
              subTaskId: todo.subTaskId,
              title: todo.title,
              divisi: todo.divisi,
              deadlineIso: todo.deadlineIso,
              rawDeadline: todo.rawDeadline,
              assignedCodes: todo.assignedCodes,
              inactiveEmployeeNames: [],
              conflictingLeaveNomor: clashingLeave.nomorPengajuan,
              daysOverdue: 0,
              status: todo.status,
              severity: 'critical',
              description: `Deadline ${formatIsoDateIndo(todo.deadlineIso)} bentrok dengan cuti ${emp.namaLengkap} (${clashingLeave.nomorPengajuan})`,
            });
            break;
          }
        }
      }
    }

    // 3d. Overdue (against today ISO)
    if (todo.deadlineIso && todo.deadlineIso < effectiveRefIso) {
      const daysOverdue = diffDaysBetweenIso(effectiveRefIso, todo.deadlineIso);
      todoWorkloadIssues.push({
        rowId: `${todo.rowId}__overdue`,
        issueType: 'overdue',
        projectId: todo.projectId,
        projectName: todo.projectName,
        taskId: todo.taskId,
        subTaskId: todo.subTaskId,
        title: todo.title,
        divisi: todo.divisi,
        deadlineIso: todo.deadlineIso,
        rawDeadline: todo.rawDeadline,
        assignedCodes: todo.assignedCodes,
        inactiveEmployeeNames: [],
        daysOverdue,
        status: todo.status,
        severity: daysOverdue > 30 ? 'critical' : 'warning',
        description: `Lewat batas waktu (${formatIsoDateIndo(todo.deadlineIso)})`,
      });
    }
  });

  const inactiveAssigneeTodoCount = todoWorkloadIssues.filter(
    (i) => i.issueType === 'inactive_assignee'
  ).length;
  const unassignedTodoCount = todoWorkloadIssues.filter(
    (i) => i.issueType === 'unassigned'
  ).length;
  const leaveConflictTodoCount = todoWorkloadIssues.filter(
    (i) => i.issueType === 'leave_conflict'
  ).length;
  const overdueTodoCount = todoWorkloadIssues.filter(
    (i) => i.issueType === 'overdue'
  ).length;

  // 4. Employee Workload & Division Imbalances
  const activeEmployees = karyawanList.filter((k) => isEmployeeActive(k));
  const absensiByEmpId = new Map<string, EmployeeAbsensiAuditItem>();
  absensiAuditItems.forEach((a) => absensiByEmpId.set(a.employee.id, a));

  const employeeWorkloads: EmployeeWorkloadSummary[] = activeEmployees
    .map((emp) => {
      const abs = absensiByEmpId.get(emp.id);
      const openTasksCount = openCountByEmpId.get(emp.id) || 0;
      const overdueTasksCount = overdueCountByEmpId.get(emp.id) || 0;
      const notStartedTasksCount = notStartedCountByEmpId.get(emp.id) || 0;
      const ongoingTasksCount = ongoingCountByEmpId.get(emp.id) || 0;
      const upcomingLeave = abs?.activeOrUpcomingLeaves[0];
      return {
        employee: emp,
        openTasksCount,
        overdueTasksCount,
        notStartedTasksCount,
        ongoingTasksCount,
        onLeaveTodayOrUpcoming: (abs?.activeOrUpcomingLeaves.length || 0) > 0,
        upcomingLeaveLabel: upcomingLeave
          ? `${upcomingLeave.jenisCuti} (${upcomingLeave.tanggalMulai})`
          : undefined,
        cutiTahun: abs?.cutiTahun ?? 12,
        cutiDigunakan: abs?.cutiDigunakan ?? 0,
        rawCutiTersisa: abs?.rawRemaining ?? 12,
        cutiTersisa: abs?.cutiTersisa ?? 12,
        isOverloaded: openTasksCount >= 5,
      };
    })
    .sort((a, b) => b.openTasksCount - a.openTasksCount);

  const divisionImbalances: DivisionImbalanceItem[] = [];
  const divGroups = new Map<string, EmployeeWorkloadSummary[]>();
  employeeWorkloads.forEach((ew) => {
    const div = (ew.employee.divisi || 'UMM').toUpperCase();
    const arr = divGroups.get(div) || [];
    arr.push(ew);
    divGroups.set(div, arr);
  });

  divGroups.forEach((members, div) => {
    if (members.length < 2) return;
    const sorted = [...members].sort((a, b) => b.openTasksCount - a.openTasksCount);
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    if (
      highest.openTasksCount - lowest.openTasksCount >= 3 &&
      highest.notStartedTasksCount > 0
    ) {
      divisionImbalances.push({
        divisi: div,
        overloadedEmployee: highest.employee,
        overloadedOpenCount: highest.openTasksCount,
        lightestPeer: lowest.employee,
        lightestOpenCount: lowest.openTasksCount,
        movableTaskCount: Math.min(
          highest.notStartedTasksCount,
          Math.floor((highest.openTasksCount - lowest.openTasksCount) / 2)
        ),
      });
    }
  });

  // 5. Account Ownership Audit (List Account vs Karyawan)
  const accountOwnershipIssues: AccountOwnershipIssueItem[] = [];
  const activeAccountsCountByEmpId = new Map<string, number>();

  accountList.forEach((acc) => {
    const matchedEmp = matchEmployeeFromPemegang(acc.pemegang, karyawanList);
    if (matchedEmp && acc.aktif) {
      activeAccountsCountByEmpId.set(
        matchedEmp.id,
        (activeAccountsCountByEmpId.get(matchedEmp.id) || 0) + 1
      );
    }

    if (acc.aktif && matchedEmp && !isEmployeeActive(matchedEmp)) {
      const replacement = chooseReplacementEmployee(
        acc.divisi,
        karyawanList,
        openCountByEmpId,
        new Set([matchedEmp.id])
      );
      accountOwnershipIssues.push({
        account: acc,
        matchedEmployee: matchedEmp,
        suggestedReplacement: replacement,
        issueType: 'inactive_holder',
        severity: 'critical',
        description: `Akun aktif "${acc.namaAccount}" masih dipegang ${matchedEmp.namaLengkap} (status Tidak Aktif).`,
      });
    } else if (acc.aktif && !matchedEmp && (!acc.pemegang || acc.pemegang.trim().length < 3)) {
      const replacement = chooseReplacementEmployee(
        acc.divisi,
        karyawanList,
        openCountByEmpId
      );
      accountOwnershipIssues.push({
        account: acc,
        suggestedReplacement: replacement,
        issueType: 'unassigned_or_generic_holder',
        severity: 'warning',
        description: `Akun aktif "${acc.namaAccount}" belum memiliki PIC karyawan yang jelas.`,
      });
    } else if (!acc.aktif && !acc.alasanTidakAktif?.trim()) {
      accountOwnershipIssues.push({
        account: acc,
        matchedEmployee: matchedEmp,
        issueType: 'inactive_no_reason',
        severity: 'warning',
        description: `Akun nonaktif "${acc.namaAccount}" belum mencantumkan alasan penonaktifan.`,
      });
    }
  });

  const inactiveAccountHolderCount = accountOwnershipIssues.filter(
    (a) => a.issueType === 'inactive_holder'
  ).length;

  // 6. Employee Profile Health, RBAC & Multi-Session Audit (KaryawanView)
  const employeeHealthIssues: EmployeeHealthIssueItem[] = [];
  const codeCount = new Map<string, number>();
  karyawanList.forEach((k) => {
    const c = (k.kodeKaryawan || '').trim();
    if (c) codeCount.set(c, (codeCount.get(c) || 0) + 1);
  });

  const activeSessionsByUserId = new Map<string, LoginActivityRecord[]>();
  loginActivityLogs
    .filter((log) => log.status === 'active')
    .forEach((log) => {
      const arr = activeSessionsByUserId.get(log.userId) || [];
      arr.push(log);
      activeSessionsByUserId.set(log.userId, arr);
    });

  const multiActiveSessionRecords: LoginActivityRecord[] = [];

  karyawanList.forEach((emp) => {
    const isAct = isEmployeeActive(emp);
    const openCnt = openCountByEmpId.get(emp.id) || 0;
    const accCnt = activeAccountsCountByEmpId.get(emp.id) || 0;
    const sessions = activeSessionsByUserId.get(emp.id) || [];

    if (isAct && !emp.role) {
      employeeHealthIssues.push({
        id: `health-role-${emp.id}`,
        employee: emp,
        issueType: 'missing_role',
        severity: 'warning',
        openTodosCount: openCnt,
        activeAccountsCount: accCnt,
        activeSessionsCount: sessions.length,
        description: `${emp.namaLengkap} belum memiliki Role RBAC yang ditetapkan.`,
      });
    }

    if (isAct && !emp.emailLogin?.trim()) {
      employeeHealthIssues.push({
        id: `health-email-${emp.id}`,
        employee: emp,
        issueType: 'missing_email',
        severity: 'critical',
        openTodosCount: openCnt,
        activeAccountsCount: accCnt,
        activeSessionsCount: sessions.length,
        description: `${emp.namaLengkap} belum memiliki Email Login.`,
      });
    }

    if (!isAct && (openCnt > 0 || accCnt > 0)) {
      employeeHealthIssues.push({
        id: `health-inactive-work-${emp.id}`,
        employee: emp,
        issueType: 'inactive_still_holding_work',
        severity: 'critical',
        openTodosCount: openCnt,
        activeAccountsCount: accCnt,
        activeSessionsCount: sessions.length,
        description: `${emp.namaLengkap} berstatus Tidak Aktif namun masih memegang ${openCnt} To-Do & ${accCnt} akun divisi.`,
      });
    }

    if ((codeCount.get((emp.kodeKaryawan || '').trim()) || 0) > 1) {
      employeeHealthIssues.push({
        id: `health-dupcode-${emp.id}`,
        employee: emp,
        issueType: 'duplicate_code',
        severity: 'warning',
        openTodosCount: openCnt,
        activeAccountsCount: accCnt,
        activeSessionsCount: sessions.length,
        description: `Kode Karyawan ${emp.kodeKaryawan} duplikat dengan karyawan lain.`,
      });
    }

    if (sessions.length >= 2) {
      sessions.forEach((s) => multiActiveSessionRecords.push(s));
      employeeHealthIssues.push({
        id: `health-sessions-${emp.id}`,
        employee: emp,
        issueType: 'multi_active_sessions',
        severity: 'warning',
        openTodosCount: openCnt,
        activeAccountsCount: accCnt,
        activeSessionsCount: sessions.length,
        description: `${emp.namaLengkap} memiliki ${sessions.length} sesi perangkat aktif secara bersamaan.`,
      });
    }
  });

  const totalActionableCount =
    pendingCutiCount +
    durationMismatchCutiCount +
    absensiDeficitCount +
    inactiveAssigneeTodoCount +
    unassignedTodoCount +
    leaveConflictTodoCount +
    divisionImbalances.length +
    employeeHealthIssues.length +
    accountOwnershipIssues.length;

  return {
    referenceDateIso: effectiveRefIso,
    targetYear: resolvedYear,
    cutiAuditItems,
    pendingCutiCount,
    safePendingCutiCount,
    conflictPendingCutiCount,
    durationMismatchCutiCount,
    overlapCutiCount,
    absensiAuditItems,
    absensiDeficitCount,
    absensiActiveOrUpcomingLeaveCount,
    todoWorkloadIssues,
    inactiveAssigneeTodoCount,
    unassignedTodoCount,
    leaveConflictTodoCount,
    overdueTodoCount,
    employeeWorkloads,
    divisionImbalances,
    employeeHealthIssues,
    multiActiveSessionRecords,
    accountOwnershipIssues,
    inactiveAccountHolderCount,
    totalActionableCount,
  };
}

// ============================================================================
// 1-CLICK REMEDIATION EXECUTORS
// ============================================================================

export function executeOneClickApproveSafeCuti(
  cutiList: CutiKaryawanItem[],
  cutiAuditItems: CutiApprovalAuditItem[],
  actorName: string,
  onBulkUpdateCutis?: (updated: CutiKaryawanItem[]) => void
): { approvedCount: number } {
  const safeIds = new Set(
    cutiAuditItems.filter((item) => item.isSafeToApprove).map((item) => item.cuti.id)
  );
  if (safeIds.size === 0) return { approvedCount: 0 };

  const updated = cutiList.map((c) =>
    safeIds.has(c.id)
      ? { ...c, status: 'Disetujui' as const, disetujuiOleh: actorName }
      : c
  );

  onBulkUpdateCutis?.(updated);
  dispatchAuditEvent({
    module: 'IDENTITAS',
    recordId: `cuti-batch-acc-${Date.now()}`,
    recordTitle: `Acc Cuti Aman (${safeIds.size} pengajuan)`,
    actionType: 'Ubah',
    field: 'Status Pengajuan Cuti',
    oldValue: 'Menunggu Acc',
    newValue: `Disetujui (${safeIds.size} item)`,
    alasan: `Persetujuan 1-klik cuti bebas bentrok tugas oleh ${actorName}`,
    author: actorName,
  });
  notifySdmWorkloadAuditUpdated();
  return { approvedCount: safeIds.size };
}

export function executeOneClickApproveSingleCuti(
  cutiList: CutiKaryawanItem[],
  cutiId: string,
  actorName: string,
  onBulkUpdateCutis?: (updated: CutiKaryawanItem[]) => void
): boolean {
  const target = cutiList.find((c) => c.id === cutiId);
  if (!target || target.status === 'Disetujui') return false;

  const updated = cutiList.map((c) =>
    c.id === cutiId
      ? { ...c, status: 'Disetujui' as const, disetujuiOleh: actorName }
      : c
  );
  onBulkUpdateCutis?.(updated);
  dispatchAuditEvent({
    module: 'IDENTITAS',
    recordId: target.nomorPengajuan || target.id,
    recordTitle: `Cuti ${target.namaKaryawan} (${target.kodeKaryawan})`,
    actionType: 'Ubah',
    field: 'Status Pengajuan Cuti',
    oldValue: target.status,
    newValue: 'Disetujui',
    alasan: `Persetujuan 1-klik dari Kendali SDM oleh ${actorName}`,
    author: actorName,
  });
  notifySdmWorkloadAuditUpdated();
  return true;
}

export function executeOneClickSyncCutiEffectiveDuration(
  cutiList: CutiKaryawanItem[],
  hariKhususList: HariKhususItem[],
  actorName: string,
  onBulkUpdateCutis?: (updated: CutiKaryawanItem[]) => void
): { syncedCount: number } {
  let syncedCount = 0;
  const updated = cutiList.map((c) => {
    if (c.status === 'Ditolak') return c;
    const yr = parseInt((c.tanggalMulai || '').slice(0, 4), 10) || undefined;
    const eligible = calculateEligibleLeaveDays(c, hariKhususList, yr);
    if (Math.abs((c.durasiHari ?? 0) - eligible) > 0.01) {
      syncedCount += 1;
      return { ...c, durasiHari: eligible };
    }
    return c;
  });

  if (syncedCount > 0) {
    onBulkUpdateCutis?.(updated);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `cuti-sync-durasi-${Date.now()}`,
      recordTitle: `Sinkron Durasi Cuti Efektif (${syncedCount} item)`,
      actionType: 'Ubah',
      field: 'Durasi Hari Cuti',
      oldValue: 'Durasi Kalender',
      newValue: 'Hari Kerja Efektif (non-weekend/libur)',
      alasan: `Sinkronisasi durasi cuti terhadap kalender hari libur oleh ${actorName}`,
      author: actorName,
    });
    notifySdmWorkloadAuditUpdated();
  }

  return { syncedCount };
}

export function executeOneClickShiftTodoDeadlinesFromLeave(
  projectTodos: Record<string, TodoTaskItem[]>,
  cutiAuditItems: CutiApprovalAuditItem[],
  hariKhususList: HariKhususItem[],
  actorName: string,
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void
): { shiftedCount: number } {
  const shiftTargets = new Map<string, string>(); // `${projId}__${taskId}__${subTaskId || ''}` -> newDeadlineIso
  cutiAuditItems.forEach((ca) => {
    if (ca.cuti.status === 'Ditolak' || ca.conflictingTodos.length === 0) return;
    const nextIso = getNextWorkingDayIso(ca.cuti.tanggalSelesai, hariKhususList);
    ca.conflictingTodos.forEach((ct) => {
      shiftTargets.set(`${ct.projectId}__${ct.taskId}__${ct.subTaskId || ''}`, nextIso);
    });
  });

  if (shiftTargets.size === 0) return { shiftedCount: 0 };

  let shiftedCount = 0;
  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };

  Object.entries(projectTodos).forEach(([projId, tasks]) => {
    let changed = false;
    const nextTasks = tasks.map((t) => {
      const taskKey = `${projId}__${t.id}__`;
      let nextTaskDeadline = t.deadline;
      if (shiftTargets.has(taskKey)) {
        nextTaskDeadline = shiftTargets.get(taskKey)!;
        shiftedCount += 1;
        changed = true;
      }
      const nextSubs = (t.subTasks || []).map((st) => {
        const subKey = `${projId}__${t.id}__${st.id}`;
        if (shiftTargets.has(subKey)) {
          shiftedCount += 1;
          changed = true;
          return { ...st, deadline: shiftTargets.get(subKey)! };
        }
        return st;
      });
      return { ...t, deadline: nextTaskDeadline, subTasks: nextSubs };
    });

    if (changed) {
      nextMap[projId] = nextTasks;
      saveTodosForProject(projId, nextTasks);
    }
  });

  if (shiftedCount > 0) {
    onUpdateAllProjectTodos?.(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `todo-shift-cuti-${Date.now()}`,
      recordTitle: `Geser Deadline Bentrok Cuti (${shiftedCount} tugas)`,
      actionType: 'Ubah',
      field: 'Deadline To-Do',
      oldValue: 'Bentrok Jadwal Cuti',
      newValue: 'Hari Kerja Berikutnya Setelah Cuti',
      alasan: `Penyesuaian deadline otomatis 1-klik oleh ${actorName}`,
      author: actorName,
    });
    notifySdmWorkloadAuditUpdated();
  }

  return { shiftedCount };
}

export function executeOneClickHandoverInactiveTodos(
  projectTodos: Record<string, TodoTaskItem[]>,
  karyawanList: KaryawanItem[],
  actorName: string,
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void
): { reassignedCount: number } {
  const inactiveSet = new Set(
    karyawanList.filter((k) => !isEmployeeActive(k)).map((k) => k.id)
  );
  if (inactiveSet.size === 0) return { reassignedCount: 0 };

  const openLoad = new Map<string, number>();
  Object.values(projectTodos).forEach((tasks) => {
    tasks.forEach((t) => {
      if (resolveTaskStatus(t) !== 'completed') {
        parseAssignedCodes(t.idKaryawanAssignJob).forEach((code) => {
          const emp = findEmployeeByCodeOrId(code, karyawanList);
          if (emp && isEmployeeActive(emp)) {
            openLoad.set(emp.id, (openLoad.get(emp.id) || 0) + 1);
          }
        });
      }
      (t.subTasks || []).forEach((st) => {
        if (resolveTaskStatus(st) !== 'completed') {
          parseAssignedCodes(st.idKaryawanAssignJob).forEach((code) => {
            const emp = findEmployeeByCodeOrId(code, karyawanList);
            if (emp && isEmployeeActive(emp)) {
              openLoad.set(emp.id, (openLoad.get(emp.id) || 0) + 1);
            }
          });
        }
      });
    });
  });

  const replaceInactiveCodes = (
    rawCodes: string | undefined,
    divisi: string
  ): { nextRaw: string; didChange: boolean } => {
    const codes = parseAssignedCodes(rawCodes);
    if (codes.length === 0) return { nextRaw: rawCodes || '', didChange: false };

    let didChange = false;
    const nextCodes = codes.map((code) => {
      const emp = findEmployeeByCodeOrId(code, karyawanList);
      if (emp && inactiveSet.has(emp.id)) {
        const rep = chooseReplacementEmployee(
          divisi || emp.divisi,
          karyawanList,
          openLoad
        );
        if (rep) {
          didChange = true;
          openLoad.set(rep.id, (openLoad.get(rep.id) || 0) + 1);
          return rep.kodeKaryawan;
        }
      }
      return code;
    });

    const unique = Array.from(new Set(nextCodes));
    return { nextRaw: unique.join(', '), didChange };
  };

  let reassignedCount = 0;
  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };

  Object.entries(projectTodos).forEach(([projId, tasks]) => {
    let changed = false;
    const nextTasks = tasks.map((t) => {
      let nextTaskAssign = t.idKaryawanAssignJob;
      if (resolveTaskStatus(t) !== 'completed') {
        const res = replaceInactiveCodes(t.idKaryawanAssignJob, t.divisi || 'UMM');
        if (res.didChange) {
          nextTaskAssign = res.nextRaw;
          reassignedCount += 1;
          changed = true;
        }
      }

      const nextSubs = (t.subTasks || []).map((st) => {
        if (resolveTaskStatus(st) === 'completed') return st;
        const res = replaceInactiveCodes(
          st.idKaryawanAssignJob,
          st.divisi || t.divisi || 'UMM'
        );
        if (res.didChange) {
          reassignedCount += 1;
          changed = true;
          return { ...st, idKaryawanAssignJob: res.nextRaw };
        }
        return st;
      });

      return { ...t, idKaryawanAssignJob: nextTaskAssign, subTasks: nextSubs };
    });

    if (changed) {
      nextMap[projId] = nextTasks;
      saveTodosForProject(projId, nextTasks);
    }
  });

  if (reassignedCount > 0) {
    onUpdateAllProjectTodos?.(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `todo-handover-nonaktif-${Date.now()}`,
      recordTitle: `Handover Tugas Karyawan Nonaktif (${reassignedCount} item)`,
      actionType: 'Ubah',
      field: 'PIC To-Do List',
      oldValue: 'Karyawan Tidak Aktif',
      newValue: 'Rekan Aktif Sedivisi',
      alasan: `Handover otomatis 1-klik oleh ${actorName}`,
      author: actorName,
    });
    notifySdmWorkloadAuditUpdated();
  }

  return { reassignedCount };
}

export function executeOneClickAssignUnassignedTodos(
  projectTodos: Record<string, TodoTaskItem[]>,
  karyawanList: KaryawanItem[],
  projects: ProjectItem[],
  actorName: string,
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void
): { assignedCount: number } {
  const projectMap = new Map<string, ProjectItem>();
  projects.forEach((p) => projectMap.set(p.id, p));

  const openLoad = new Map<string, number>();
  Object.values(projectTodos).forEach((tasks) => {
    tasks.forEach((t) => {
      parseAssignedCodes(t.idKaryawanAssignJob).forEach((c) => {
        const emp = findEmployeeByCodeOrId(c, karyawanList);
        if (emp) openLoad.set(emp.id, (openLoad.get(emp.id) || 0) + 1);
      });
    });
  });

  let assignedCount = 0;
  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };

  Object.entries(projectTodos).forEach(([projId, tasks]) => {
    let changed = false;
    const projDiv = projectMap.get(projId)?.divisi || 'UMM';
    const nextTasks = tasks.map((t) => {
      const taskDiv = t.divisi || projDiv;
      let nextTaskAssign = t.idKaryawanAssignJob;
      if (resolveTaskStatus(t) !== 'completed' && parseAssignedCodes(t.idKaryawanAssignJob).length === 0) {
        const rep = chooseReplacementEmployee(taskDiv, karyawanList, openLoad);
        if (rep) {
          nextTaskAssign = rep.kodeKaryawan;
          openLoad.set(rep.id, (openLoad.get(rep.id) || 0) + 1);
          assignedCount += 1;
          changed = true;
        }
      }

      const nextSubs = (t.subTasks || []).map((st) => {
        if (resolveTaskStatus(st) === 'completed') return st;
        const effectiveAssign = st.idKaryawanAssignJob || nextTaskAssign;
        if (parseAssignedCodes(effectiveAssign).length === 0) {
          const rep = chooseReplacementEmployee(
            st.divisi || taskDiv,
            karyawanList,
            openLoad
          );
          if (rep) {
            openLoad.set(rep.id, (openLoad.get(rep.id) || 0) + 1);
            assignedCount += 1;
            changed = true;
            return { ...st, idKaryawanAssignJob: rep.kodeKaryawan };
          }
        }
        return st;
      });

      return { ...t, idKaryawanAssignJob: nextTaskAssign, subTasks: nextSubs };
    });

    if (changed) {
      nextMap[projId] = nextTasks;
      saveTodosForProject(projId, nextTasks);
    }
  });

  if (assignedCount > 0) {
    onUpdateAllProjectTodos?.(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `todo-assign-pic-${Date.now()}`,
      recordTitle: `Penetapan PIC Default (${assignedCount} tugas)`,
      actionType: 'Ubah',
      field: 'PIC To-Do List',
      oldValue: 'Kosong',
      newValue: 'PIC Aktif Divisi',
      alasan: `Penetapan PIC otomatis 1-klik oleh ${actorName}`,
      author: actorName,
    });
    notifySdmWorkloadAuditUpdated();
  }

  return { assignedCount };
}

export function executeOneClickRebalanceDivisionWorkload(
  projectTodos: Record<string, TodoTaskItem[]>,
  divisionImbalances: DivisionImbalanceItem[],
  actorName: string,
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void
): { movedCount: number } {
  if (divisionImbalances.length === 0) return { movedCount: 0 };

  const quotaBySourceCode = new Map<
    string,
    { targetCode: string; remaining: number }
  >();
  divisionImbalances.forEach((imb) => {
    if (imb.movableTaskCount > 0) {
      quotaBySourceCode.set(imb.overloadedEmployee.kodeKaryawan, {
        targetCode: imb.lightestPeer.kodeKaryawan,
        remaining: imb.movableTaskCount,
      });
    }
  });

  let movedCount = 0;
  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };

  Object.entries(projectTodos).forEach(([projId, tasks]) => {
    let changed = false;
    const nextTasks = tasks.map((t) => {
      let nextTaskAssign = t.idKaryawanAssignJob;
      if (resolveTaskStatus(t) === 'not_started') {
        const codes = parseAssignedCodes(t.idKaryawanAssignJob);
        if (codes.length === 1 && quotaBySourceCode.has(codes[0])) {
          const info = quotaBySourceCode.get(codes[0])!;
          if (info.remaining > 0) {
            nextTaskAssign = info.targetCode;
            info.remaining -= 1;
            movedCount += 1;
            changed = true;
          }
        }
      }

      const nextSubs = (t.subTasks || []).map((st) => {
        if (resolveTaskStatus(st) === 'not_started') {
          const codes = parseAssignedCodes(st.idKaryawanAssignJob);
          if (codes.length === 1 && quotaBySourceCode.has(codes[0])) {
            const info = quotaBySourceCode.get(codes[0])!;
            if (info.remaining > 0) {
              info.remaining -= 1;
              movedCount += 1;
              changed = true;
              return { ...st, idKaryawanAssignJob: info.targetCode };
            }
          }
        }
        return st;
      });

      return { ...t, idKaryawanAssignJob: nextTaskAssign, subTasks: nextSubs };
    });

    if (changed) {
      nextMap[projId] = nextTasks;
      saveTodosForProject(projId, nextTasks);
    }
  });

  if (movedCount > 0) {
    onUpdateAllProjectTodos?.(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `todo-rebalance-${Date.now()}`,
      recordTitle: `Seimbangkan Beban Kerja Divisi (${movedCount} tugas)`,
      actionType: 'Ubah',
      field: 'Distribusi Beban To-Do',
      oldValue: 'Menumpuk di 1 Karyawan',
      newValue: `Dialihkan ke Rekan Sedivisi (${movedCount} tugas)`,
      alasan: `Penyeimbangan beban divisi 1-klik oleh ${actorName}`,
      author: actorName,
    });
    notifySdmWorkloadAuditUpdated();
  }

  return { movedCount };
}

export function executeOneClickRescheduleOverdueTodos(
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  actorName: string,
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void
): { rescheduledCount: number } {
  const todayIso = toLocalIsoDate(new Date());
  const nextWorkIso = getNextWorkingDayIso(todayIso, hariKhususList);
  let rescheduledCount = 0;
  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };

  Object.entries(projectTodos).forEach(([projId, tasks]) => {
    let changed = false;
    const nextTasks = tasks.map((t) => {
      let nextDeadline = t.deadline;
      const tIso = parseFinancialDateToIso(t.deadline);
      if (resolveTaskStatus(t) !== 'completed' && tIso && tIso < todayIso) {
        nextDeadline = nextWorkIso;
        rescheduledCount += 1;
        changed = true;
      }

      const nextSubs = (t.subTasks || []).map((st) => {
        const sIso = parseFinancialDateToIso(st.deadline);
        if (resolveTaskStatus(st) !== 'completed' && sIso && sIso < todayIso) {
          rescheduledCount += 1;
          changed = true;
          return { ...st, deadline: nextWorkIso };
        }
        return st;
      });

      return { ...t, deadline: nextDeadline, subTasks: nextSubs };
    });

    if (changed) {
      nextMap[projId] = nextTasks;
      saveTodosForProject(projId, nextTasks);
    }
  });

  if (rescheduledCount > 0) {
    onUpdateAllProjectTodos?.(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `todo-reschedule-${Date.now()}`,
      recordTitle: `Jadwalkan Ulang To-Do Overdue (${rescheduledCount} item)`,
      actionType: 'Ubah',
      field: 'Deadline To-Do',
      oldValue: 'Overdue',
      newValue: nextWorkIso,
      alasan: `Penjadwalan ulang massal 1-klik oleh ${actorName}`,
      author: actorName,
    });
    notifySdmWorkloadAuditUpdated();
  }

  return { rescheduledCount };
}

export function executeOneClickReassignInactiveAccounts(
  accountList: AccountItem[],
  karyawanList: KaryawanItem[],
  accountIssues: AccountOwnershipIssueItem[],
  actorName: string,
  onBulkSaveAccounts?: (updated: AccountItem[]) => void
): { updatedCount: number } {
  const fixMap = new Map<string, KaryawanItem>();
  accountIssues.forEach((issue) => {
    if (
      (issue.issueType === 'inactive_holder' ||
        issue.issueType === 'unassigned_or_generic_holder') &&
      issue.suggestedReplacement
    ) {
      fixMap.set(issue.account.id, issue.suggestedReplacement);
    }
  });

  if (fixMap.size === 0) return { updatedCount: 0 };

  let updatedCount = 0;
  const updated = accountList.map((acc) => {
    const rep = fixMap.get(acc.id);
    if (!rep) return acc;
    updatedCount += 1;
    const holderLabel = rep.namaPanggilan
      ? `${rep.namaLengkap} (${rep.namaPanggilan})`
      : rep.namaLengkap;
    return { ...acc, pemegang: holderLabel };
  });

  if (updatedCount > 0) {
    onBulkSaveAccounts?.(updated);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `account-handover-${Date.now()}`,
      recordTitle: `Serah Terima Pemegang Akun Divisi (${updatedCount} akun)`,
      actionType: 'Ubah',
      field: 'Pemegang Akun Divisi',
      oldValue: 'Karyawan Tidak Aktif',
      newValue: 'PIC Aktif Divisi',
      alasan: `Alih pemegang akun 1-klik oleh ${actorName}`,
      author: actorName,
    });
    notifySdmWorkloadAuditUpdated();
  }

  return { updatedCount };
}

export function executeOneClickFillMissingEmployeeDefaults(
  karyawanList: KaryawanItem[],
  actorName: string,
  onBulkSaveKaryawan?: (updated: KaryawanItem[]) => void
): { updatedCount: number } {
  let updatedCount = 0;
  const updated = karyawanList.map((emp) => {
    if (!isEmployeeActive(emp)) return emp;
    if (emp.role) return emp;
    updatedCount += 1;
    const defaultRole: UserRole =
      emp.divisi?.toUpperCase() === 'UMM' ? 'finance_audit' : 'admin_operasional';
    return { ...emp, role: defaultRole };
  });

  if (updatedCount > 0) {
    onBulkSaveKaryawan?.(updated);
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `karyawan-default-role-${Date.now()}`,
      recordTitle: `Lengkapi Role Default Karyawan (${updatedCount} orang)`,
      actionType: 'Ubah',
      field: 'Role RBAC Karyawan',
      oldValue: 'Kosong',
      newValue: 'Role Default Divisi',
      alasan: `Pelengkapan role RBAC 1-klik oleh ${actorName}`,
      author: actorName,
    });
    notifySdmWorkloadAuditUpdated();
  }

  return { updatedCount };
}
