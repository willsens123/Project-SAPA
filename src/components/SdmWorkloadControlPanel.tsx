import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  KeyRound,
  ListTodo,
  RefreshCw,
  Scale,
  Search,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { AccountItem } from '../accountData';
import { CutiKaryawanItem, formatIndoDate } from '../cutiKaryawanData';
import { HariKhususItem, loadHariKhususList } from '../hariKhususData';
import {
  KaryawanItem,
  LoginActivityRecord,
  ProjectItem,
  TodoTaskItem,
} from '../types';
import {
  SDM_WORKLOAD_AUDIT_UPDATED_EVENT,
  SdmWorkloadAuditDigest,
  buildSdmWorkloadAuditDigest,
  executeOneClickApproveSafeCuti,
  executeOneClickApproveSingleCuti,
  executeOneClickAssignUnassignedTodos,
  executeOneClickFillMissingEmployeeDefaults,
  executeOneClickHandoverInactiveTodos,
  executeOneClickReassignInactiveAccounts,
  executeOneClickRebalanceDivisionWorkload,
  executeOneClickRescheduleOverdueTodos,
  executeOneClickShiftTodoDeadlinesFromLeave,
  executeOneClickSyncCutiEffectiveDuration,
} from '../utils/sdmWorkloadAuditHelper';
import { PROJECT_TODOS_UPDATED_EVENT } from '../todoListData';

export type SdmControlMode =
  | 'cuti'
  | 'absensi'
  | 'karyawan'
  | 'todo'
  | 'list_account';

interface SdmWorkloadControlPanelProps {
  mode: SdmControlMode;
  karyawanList: KaryawanItem[];
  cutiList?: CutiKaryawanItem[];
  hariKhususList?: HariKhususItem[];
  projects?: ProjectItem[];
  projectTodos?: Record<string, TodoTaskItem[]>;
  accountList?: AccountItem[];
  loginActivityLogs?: LoginActivityRecord[];
  targetYear?: number;
  currentActorName?: string;
  onBulkUpdateCutis?: (updated: CutiKaryawanItem[]) => void;
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void;
  onBulkSaveKaryawan?: (updated: KaryawanItem[]) => void;
  onBulkSaveAccounts?: (updated: AccountItem[]) => void;
  onToggleAccountStatus?: (item: AccountItem) => void;
  onEditAccount?: (item: AccountItem) => void;
  onRevokeSession?: (record: LoginActivityRecord) => void;
  onOpenAddLeaveModal?: () => void;
  onOpenEditBalanceModal?: (emp: KaryawanItem) => void;
  onNavigateToCuti?: () => void;
  onShowToast?: (msg: string) => void;
}

export const SdmWorkloadControlPanel: React.FC<SdmWorkloadControlPanelProps> = ({
  mode,
  karyawanList,
  cutiList = [],
  hariKhususList,
  projects = [],
  projectTodos = {},
  accountList = [],
  loginActivityLogs = [],
  targetYear,
  currentActorName = 'Admin SDM',
  onBulkUpdateCutis,
  onUpdateAllProjectTodos,
  onBulkSaveKaryawan,
  onBulkSaveAccounts,
  onToggleAccountStatus,
  onEditAccount,
  onRevokeSession,
  onOpenAddLeaveModal,
  onOpenEditBalanceModal,
  onNavigateToCuti,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [cutiTab, setCutiTab] = useState<'pending' | 'duration' | 'conflict'>('pending');
  const [todoTab, setTodoTab] = useState<'issues' | 'workload'>('issues');
  const [karyawanTab, setKaryawanTab] = useState<'health' | 'sessions'>('health');

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(SDM_WORKLOAD_AUDIT_UPDATED_EVENT, bump);
    window.addEventListener(PROJECT_TODOS_UPDATED_EVENT, bump);
    return () => {
      window.removeEventListener(SDM_WORKLOAD_AUDIT_UPDATED_EVENT, bump);
      window.removeEventListener(PROJECT_TODOS_UPDATED_EVENT, bump);
    };
  }, []);

  const effectiveHariKhusus = useMemo(
    () => hariKhususList || loadHariKhususList(),
    [hariKhususList]
  );

  const digest: SdmWorkloadAuditDigest = useMemo(
    () =>
      buildSdmWorkloadAuditDigest({
        karyawanList,
        cutiList,
        hariKhususList: effectiveHariKhusus,
        projects,
        projectTodos,
        accountList,
        loginActivityLogs,
        targetYear,
      }),
    [
      karyawanList,
      cutiList,
      effectiveHariKhusus,
      projects,
      projectTodos,
      accountList,
      loginActivityLogs,
      targetYear,
      syncTick,
    ]
  );

  useEffect(() => {
    if (mode === 'cuti') {
      if (digest.pendingCutiCount > 0) setCutiTab('pending');
      else if (digest.durationMismatchCutiCount > 0) setCutiTab('duration');
      else setCutiTab('conflict');
    } else if (mode === 'todo') {
      if (
        digest.inactiveAssigneeTodoCount +
          digest.unassignedTodoCount +
          digest.leaveConflictTodoCount >
        0
      ) {
        setTodoTab('issues');
      } else if (digest.divisionImbalances.length > 0) {
        setTodoTab('workload');
      }
    } else if (mode === 'karyawan') {
      if (
        digest.employeeHealthIssues.some(
          (i) => i.issueType !== 'multi_active_sessions'
        )
      ) {
        setKaryawanTab('health');
      } else if (digest.multiActiveSessionRecords.length > 0) {
        setKaryawanTab('sessions');
      }
    }
  }, [
    mode,
    digest.pendingCutiCount,
    digest.durationMismatchCutiCount,
    digest.inactiveAssigneeTodoCount,
    digest.unassignedTodoCount,
    digest.leaveConflictTodoCount,
    digest.divisionImbalances.length,
    digest.employeeHealthIssues,
    digest.multiActiveSessionRecords.length,
  ]);

  const activeIssueCount = useMemo(() => {
    if (mode === 'cuti') {
      return (
        digest.pendingCutiCount +
        digest.durationMismatchCutiCount +
        digest.overlapCutiCount
      );
    }
    if (mode === 'absensi') {
      return (
        digest.absensiDeficitCount +
        digest.durationMismatchCutiCount +
        digest.absensiActiveOrUpcomingLeaveCount
      );
    }
    if (mode === 'karyawan') {
      return digest.employeeHealthIssues.length;
    }
    if (mode === 'todo') {
      return (
        digest.inactiveAssigneeTodoCount +
        digest.unassignedTodoCount +
        digest.leaveConflictTodoCount +
        digest.divisionImbalances.length +
        digest.overdueTodoCount
      );
    }
    return digest.accountOwnershipIssues.length;
  }, [mode, digest]);

  const panelMeta = useMemo(() => {
    if (mode === 'cuti') {
      return {
        title: 'Validasi Cuti & Kesiapan Beban Kerja',
        subtitle:
          activeIssueCount > 0
            ? `${digest.safePendingCutiCount} cuti aman di-Acc · ${digest.conflictPendingCutiCount} bentrok tugas/kuota · ${digest.durationMismatchCutiCount} durasi belum sinkron hari libur`
            : 'Semua pengajuan cuti telah disetujui dan selaras dengan kalender tugas',
        icon: CalendarClock,
      };
    }
    if (mode === 'absensi') {
      return {
        title: `Audit Kuota Cuti & Kehadiran (${digest.targetYear})`,
        subtitle:
          activeIssueCount > 0
            ? `${digest.absensiDeficitCount} karyawan defisit kuota · ${digest.durationMismatchCutiCount} catatan cuti selisih hari libur · ${digest.absensiActiveOrUpcomingLeaveCount} cuti aktif/dekat`
            : 'Seluruh kuota cuti & absensi tahunan berada dalam batas normal',
        icon: UserCheck,
      };
    }
    if (mode === 'karyawan') {
      return {
        title: 'Kesehatan Profil SDM, Hak Akses & Sesi Login',
        subtitle:
          digest.employeeHealthIssues.length > 0
            ? `${digest.employeeHealthIssues.length} temuan SDM · ${digest.inactiveAssigneeTodoCount} tugas & ${digest.inactiveAccountHolderCount} akun masih dipegang karyawan nonaktif`
            : 'Profil karyawan, role RBAC, dan keamanan sesi berada dalam kondisi sehat',
        icon: Users,
      };
    }
    if (mode === 'todo') {
      return {
        title: 'Kendali Beban To-Do List & Risiko Jadwal SDM',
        subtitle:
          activeIssueCount > 0
            ? `${digest.inactiveAssigneeTodoCount} tugas karyawan nonaktif · ${digest.unassignedTodoCount} tanpa PIC · ${digest.leaveConflictTodoCount} bentrok cuti · ${digest.divisionImbalances.length} ketimpangan divisi · ${digest.overdueTodoCount} overdue`
            : 'Beban tugas To-Do List merata dan bebas konflik jadwal cuti',
        icon: ListTodo,
      };
    }
    return {
      title: 'Audit Kepemilikan Akun Operasional Divisi',
      subtitle:
        digest.accountOwnershipIssues.length > 0
          ? `${digest.inactiveAccountHolderCount} akun aktif dipegang karyawan nonaktif · ${digest.accountOwnershipIssues.length} total akun perlu pembaruan PIC/status`
          : 'Seluruh akun operasional divisi dipegang oleh karyawan aktif yang sesuai',
      icon: KeyRound,
    };
  }, [mode, activeIssueCount, digest]);

  const HeaderIcon = panelMeta.icon;
  const q = searchQuery.trim().toLowerCase();

  // Filtered lists for expanded panel
  const filteredCutiItems = useMemo(() => {
    const base = digest.cutiAuditItems.filter((item) => {
      if (cutiTab === 'pending') return item.cuti.status === 'Menunggu Acc';
      if (cutiTab === 'duration') return item.durationMismatch;
      return item.conflictingTodos.length > 0 || item.overlappingCutis.length > 0 || item.exceedsQuota;
    });
    if (!q) return base;
    return base.filter(
      (i) =>
        i.cuti.namaKaryawan.toLowerCase().includes(q) ||
        i.cuti.nomorPengajuan.toLowerCase().includes(q) ||
        i.cuti.divisi.toLowerCase().includes(q)
    );
  }, [digest.cutiAuditItems, cutiTab, q]);

  const filteredAbsensiItems = useMemo(() => {
    const base = digest.absensiAuditItems.filter(
      (a) =>
        a.isDeficit ||
        a.durationMismatchCutis.length > 0 ||
        a.activeOrUpcomingLeaves.length > 0
    );
    const list = base.length > 0 ? base : digest.absensiAuditItems;
    if (!q) return list;
    return list.filter(
      (a) =>
        a.employee.namaLengkap.toLowerCase().includes(q) ||
        a.employee.kodeKaryawan.toLowerCase().includes(q) ||
        a.employee.divisi.toLowerCase().includes(q)
    );
  }, [digest.absensiAuditItems, q]);

  const filteredTodoIssues = useMemo(() => {
    const priorityOrder: Record<string, number> = {
      inactive_assignee: 0,
      leave_conflict: 1,
      unassigned: 2,
      overdue: 3,
    };
    const sorted = [...digest.todoWorkloadIssues].sort(
      (a, b) => (priorityOrder[a.issueType] ?? 9) - (priorityOrder[b.issueType] ?? 9)
    );
    if (!q) return sorted;
    return sorted.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.projectName.toLowerCase().includes(q) ||
        i.divisi.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q)
    );
  }, [digest.todoWorkloadIssues, q]);

  const filteredHealthIssues = useMemo(() => {
    if (!q) return digest.employeeHealthIssues;
    return digest.employeeHealthIssues.filter(
      (i) =>
        i.employee.namaLengkap.toLowerCase().includes(q) ||
        i.employee.divisi.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q)
    );
  }, [digest.employeeHealthIssues, q]);

  const filteredAccountIssues = useMemo(() => {
    if (!q) return digest.accountOwnershipIssues;
    return digest.accountOwnershipIssues.filter(
      (i) =>
        i.account.namaAccount.toLowerCase().includes(q) ||
        i.account.pemegang.toLowerCase().includes(q) ||
        i.account.divisi.toLowerCase().includes(q)
    );
  }, [digest.accountOwnershipIssues, q]);

  return (
    <div className="mb-5 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden transition-colors font-['Plus_Jakarta_Sans',sans-serif]">
      {/* Compact Header Strip */}
      <div className="px-4 py-3.5 sm:px-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
              activeIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 border-amber-200/80 dark:border-amber-800/70'
                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-800/70'
            }`}
          >
            <HeaderIcon className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {panelMeta.title}
              </h3>
              <span
                className={`px-2 py-0.5 rounded-md text-[11px] font-bold font-mono tabular-nums border ${
                  activeIssueCount > 0
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                }`}
              >
                {activeIssueCount > 0 ? `${activeIssueCount} temuan` : 'Sehat'}
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {panelMeta.subtitle}
            </p>
          </div>
        </div>

        {/* 1-Click Primary Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'cuti' && (
            <>
              {digest.safePendingCutiCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickApproveSafeCuti(
                      cutiList,
                      digest.cutiAuditItems,
                      currentActorName,
                      onBulkUpdateCutis
                    );
                    onShowToast?.(
                      `${res.approvedCount} pengajuan cuti aman berhasil di-Acc.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Acc Cuti Aman ({digest.safePendingCutiCount})</span>
                </button>
              )}
              {digest.durationMismatchCutiCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickSyncCutiEffectiveDuration(
                      cutiList,
                      effectiveHariKhusus,
                      currentActorName,
                      onBulkUpdateCutis
                    );
                    onShowToast?.(
                      `${res.syncedCount} durasi cuti disesuaikan ke hari kerja efektif.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sinkron Durasi ({digest.durationMismatchCutiCount})</span>
                </button>
              )}
              {digest.leaveConflictTodoCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickShiftTodoDeadlinesFromLeave(
                      projectTodos,
                      digest.cutiAuditItems,
                      effectiveHariKhusus,
                      currentActorName,
                      onUpdateAllProjectTodos
                    );
                    onShowToast?.(
                      `${res.shiftedCount} tenggat tugas digeser ke setelah masa cuti.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Geser Bentrok Tugas ({digest.leaveConflictTodoCount})</span>
                </button>
              )}
            </>
          )}

          {mode === 'absensi' && (
            <>
              {digest.durationMismatchCutiCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickSyncCutiEffectiveDuration(
                      cutiList,
                      effectiveHariKhusus,
                      currentActorName,
                      onBulkUpdateCutis
                    );
                    onShowToast?.(
                      `${res.syncedCount} durasi cuti diselaraskan dengan kalender hari libur.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sinkron Durasi Libur ({digest.durationMismatchCutiCount})</span>
                </button>
              )}
              {onNavigateToCuti && (
                <button
                  type="button"
                  onClick={onNavigateToCuti}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  Form Pengajuan Cuti
                </button>
              )}
            </>
          )}

          {mode === 'karyawan' && (
            <>
              {digest.inactiveAssigneeTodoCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickHandoverInactiveTodos(
                      projectTodos,
                      karyawanList,
                      currentActorName,
                      onUpdateAllProjectTodos
                    );
                    onShowToast?.(
                      `${res.reassignedCount} tugas milik karyawan nonaktif berhasil dialihkan.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <UserMinus className="w-3.5 h-3.5" />
                  <span>Handover Tugas ({digest.inactiveAssigneeTodoCount})</span>
                </button>
              )}
              {digest.inactiveAccountHolderCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickReassignInactiveAccounts(
                      accountList,
                      karyawanList,
                      digest.accountOwnershipIssues,
                      currentActorName,
                      onBulkSaveAccounts
                    );
                    onShowToast?.(
                      `${res.updatedCount} pemegang akun operasional dialihkan ke PIC aktif.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>Alih Akun ({digest.inactiveAccountHolderCount})</span>
                </button>
              )}
              {digest.employeeHealthIssues.some((i) => i.issueType === 'missing_role') && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickFillMissingEmployeeDefaults(
                      karyawanList,
                      currentActorName,
                      onBulkSaveKaryawan
                    );
                    onShowToast?.(
                      `${res.updatedCount} role karyawan dilengkapi dan disimpan ke Firestore.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Lengkapi Role</span>
                </button>
              )}
            </>
          )}

          {mode === 'todo' && (
            <>
              {digest.inactiveAssigneeTodoCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickHandoverInactiveTodos(
                      projectTodos,
                      karyawanList,
                      currentActorName,
                      onUpdateAllProjectTodos
                    );
                    onShowToast?.(
                      `${res.reassignedCount} tugas karyawan nonaktif di-handover ke rekan aktif sedivisi.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <UserMinus className="w-3.5 h-3.5" />
                  <span>Handover Nonaktif ({digest.inactiveAssigneeTodoCount})</span>
                </button>
              )}
              {digest.unassignedTodoCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickAssignUnassignedTodos(
                      projectTodos,
                      karyawanList,
                      projects,
                      currentActorName,
                      onUpdateAllProjectTodos
                    );
                    onShowToast?.(
                      `${res.assignedCount} tugas tanpa PIC otomatis ditetapkan ke tim aktif.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Isi PIC ({digest.unassignedTodoCount})</span>
                </button>
              )}
              {digest.leaveConflictTodoCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickShiftTodoDeadlinesFromLeave(
                      projectTodos,
                      digest.cutiAuditItems,
                      effectiveHariKhusus,
                      currentActorName,
                      onUpdateAllProjectTodos
                    );
                    onShowToast?.(
                      `${res.shiftedCount} tenggat tugas bentrok cuti digeser otomatis.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <CalendarClock className="w-3.5 h-3.5" />
                  <span>Geser Bentrok Cuti ({digest.leaveConflictTodoCount})</span>
                </button>
              )}
              {digest.divisionImbalances.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickRebalanceDivisionWorkload(
                      projectTodos,
                      digest.divisionImbalances,
                      currentActorName,
                      onUpdateAllProjectTodos
                    );
                    onShowToast?.(
                      `${res.movedCount} tugas diseimbangkan ke rekan sedivisi yang lebih luang.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5" />
                  <span>Seimbangkan Divisi</span>
                </button>
              )}
              {digest.overdueTodoCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickRescheduleOverdueTodos(
                      projectTodos,
                      effectiveHariKhusus,
                      currentActorName,
                      onUpdateAllProjectTodos
                    );
                    onShowToast?.(
                      `${res.rescheduledCount} tugas overdue dijadwalkan ulang ke hari kerja berikutnya.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  Jadwal Ulang Overdue ({digest.overdueTodoCount})
                </button>
              )}
            </>
          )}

          {mode === 'list_account' && digest.inactiveAccountHolderCount > 0 && (
            <button
              type="button"
              onClick={() => {
                const res = executeOneClickReassignInactiveAccounts(
                  accountList,
                  karyawanList,
                  digest.accountOwnershipIssues,
                  currentActorName,
                  onBulkSaveAccounts
                );
                onShowToast?.(
                  `${res.updatedCount} akun divisi dialihkan dari karyawan nonaktif ke PIC aktif.`
                );
              }}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Alihkan Semua ({digest.inactiveAccountHolderCount})</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
          >
            <span>{isExpanded ? 'Tutup Rincian' : 'Rincian'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expandable Detail Drawer */}
      {isExpanded && (
        <div className="border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-4 py-4 sm:px-5 space-y-3">
          {/* Search & Sub-tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {mode === 'cuti' && (
                <>
                  {[
                    {
                      key: 'pending' as const,
                      label: `Menunggu Acc (${digest.pendingCutiCount})`,
                    },
                    {
                      key: 'duration' as const,
                      label: `Durasi Selisih Libur (${digest.durationMismatchCutiCount})`,
                    },
                    {
                      key: 'conflict' as const,
                      label: `Bentrok Tugas / Kuota (${digest.conflictPendingCutiCount + digest.overlapCutiCount})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setCutiTab(tab.key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                        cutiTab === tab.key
                          ? 'bg-[#05828e] text-white border-[#05828e]'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </>
              )}

              {mode === 'todo' && (
                <>
                  <button
                    type="button"
                    onClick={() => setTodoTab('issues')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      todoTab === 'issues'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Daftar Hambatan Tugas ({filteredTodoIssues.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setTodoTab('workload')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      todoTab === 'workload'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Beban Kerja Karyawan ({digest.employeeWorkloads.length})
                  </button>
                </>
              )}

              {mode === 'karyawan' && (
                <>
                  <button
                    type="button"
                    onClick={() => setKaryawanTab('health')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      karyawanTab === 'health'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Temuan Profil &amp; Handover ({filteredHealthIssues.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setKaryawanTab('sessions')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                      karyawanTab === 'sessions'
                        ? 'bg-[#05828e] text-white border-[#05828e]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    Sesi Aktif Ganda ({digest.multiActiveSessionRecords.length})
                  </button>
                </>
              )}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Saring nama, divisi, atau item..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 outline-none focus:border-[#05828e]"
              />
            </div>
          </div>

          {/* Drawer Content per Mode */}
          {mode === 'cuti' && (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {filteredCutiItems.length === 0 ? (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada temuan pada kategori ini.
                </div>
              ) : (
                filteredCutiItems.slice(0, 8).map((item) => (
                  <div
                    key={item.cuti.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {item.cuti.namaKaryawan}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {item.cuti.nomorPengajuan} · {item.cuti.divisi} · {item.cuti.jenisCuti}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                            item.isSafeToApprove
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                              : item.riskSeverity === 'critical'
                              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                          }`}
                        >
                          {item.isSafeToApprove
                            ? 'Aman di-Acc'
                            : item.reasons[0] || item.cuti.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {formatIndoDate(item.cuti.tanggalMulai)} – {formatIndoDate(item.cuti.tanggalSelesai)} · Tercatat {item.cuti.durasiHari} hr · Efektif {item.eligibleWorkingDays} hr · Sisa kuota: {item.yearlyRemainingBefore} hr
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {item.cuti.status === 'Menunggu Acc' && (
                        <button
                          type="button"
                          onClick={() => {
                            const ok = executeOneClickApproveSingleCuti(
                              cutiList,
                              item.cuti.id,
                              currentActorName,
                              onBulkUpdateCutis
                            );
                            if (ok) {
                              onShowToast?.(`Cuti ${item.cuti.namaKaryawan} disetujui.`);
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Acc Sekarang
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {mode === 'absensi' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {filteredAbsensiItems.map((abs) => (
                <div
                  key={abs.employee.id}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {abs.employee.namaLengkap}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {abs.employee.kodeKaryawan} · {abs.employee.divisi}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold font-mono tabular-nums border ${
                          abs.isDeficit
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Sisa {abs.rawRemaining} / {abs.cutiTahun} hr
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {abs.issueLabel}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {onOpenEditBalanceModal && (
                      <button
                        type="button"
                        onClick={() => onOpenEditBalanceModal(abs.employee)}
                        className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] cursor-pointer"
                      >
                        Saldo
                      </button>
                    )}
                    {onOpenAddLeaveModal && (
                      <button
                        type="button"
                        onClick={onOpenAddLeaveModal}
                        className="px-2 py-1 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-bold cursor-pointer"
                      >
                        + Cuti
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {mode === 'todo' && todoTab === 'issues' && (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {filteredTodoIssues.length === 0 ? (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada hambatan jadwal atau PIC pada To-Do List.
                </div>
              ) : (
                filteredTodoIssues.slice(0, 10).map((issue) => (
                  <div
                    key={issue.rowId}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                            issue.severity === 'critical'
                              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                          }`}
                        >
                          {issue.issueType === 'inactive_assignee'
                            ? 'PIC Nonaktif'
                            : issue.issueType === 'leave_conflict'
                            ? 'Bentrok Cuti'
                            : issue.issueType === 'unassigned'
                            ? 'Tanpa PIC'
                            : 'Overdue'}
                        </span>
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                          {issue.title}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {issue.divisi} · {issue.projectName}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {issue.description}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {mode === 'todo' && todoTab === 'workload' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-72 overflow-y-auto pr-1">
              {digest.employeeWorkloads.map((ew) => (
                <div
                  key={ew.employee.id}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block truncate">
                        {ew.employee.namaLengkap}
                      </span>
                      <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {ew.employee.kodeKaryawan} · {ew.employee.divisi}
                      </span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold font-mono tabular-nums border ${
                        ew.isOverloaded
                          ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                          : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-300 border-teal-200 dark:border-teal-800'
                      }`}
                    >
                      {ew.openTasksCount} terbuka
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums flex items-center justify-between">
                    <span>
                      {ew.ongoingTasksCount} proses · {ew.notStartedTasksCount} belum mulai · {ew.overdueTasksCount} overdue
                    </span>
                    {ew.onLeaveTodayOrUpcoming && (
                      <span className="text-amber-600 dark:text-amber-400 font-semibold">
                        Ada jadwal cuti
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {mode === 'karyawan' && karyawanTab === 'health' && (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {filteredHealthIssues.length === 0 ? (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  Seluruh profil karyawan aktif &amp; nonaktif bersih dari temuan operasional.
                </div>
              ) : (
                filteredHealthIssues.map((hi) => (
                  <div
                    key={hi.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {hi.employee.namaLengkap}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {hi.employee.kodeKaryawan} · {hi.employee.divisi}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold border ${
                            hi.severity === 'critical'
                              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                          }`}
                        >
                          {hi.issueType === 'inactive_still_holding_work'
                            ? 'Nonaktif Pegang Aset/Tugas'
                            : hi.issueType === 'multi_active_sessions'
                            ? 'Sesi Ganda'
                            : hi.issueType === 'missing_role'
                            ? 'Tanpa Role'
                            : 'Periksa Profil'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {hi.description}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {mode === 'karyawan' && karyawanTab === 'sessions' && (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {digest.multiActiveSessionRecords.length === 0 ? (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada akun karyawan yang memiliki lebih dari 1 sesi aktif bersamaan.
                </div>
              ) : (
                digest.multiActiveSessionRecords.map((sess) => (
                  <div
                    key={sess.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 block">
                        {sess.namaLengkap} · {sess.deviceLabel}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        {sess.divisi} · {sess.authMethod} · Aktif terakhir: {sess.lastActiveAt.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    {onRevokeSession && (
                      <button
                        type="button"
                        onClick={() => onRevokeSession(sess)}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer shrink-0"
                      >
                        Putus Sesi
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {mode === 'list_account' && (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {filteredAccountIssues.length === 0 ? (
                <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                  Seluruh akun operasional divisi memiliki pemegang aktif dan keterangan lengkap.
                </div>
              ) : (
                filteredAccountIssues.map((ai) => (
                  <div
                    key={ai.account.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {ai.account.namaAccount}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {ai.account.divisi} · {ai.account.jenisAccount} · Pemegang: {ai.account.pemegang || '-'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {ai.description}
                        {ai.suggestedReplacement
                          ? ` (Rekomendasi pengganti: ${ai.suggestedReplacement.namaLengkap})`
                          : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {ai.issueType === 'inactive_holder' && onToggleAccountStatus && (
                        <button
                          type="button"
                          onClick={() => onToggleAccountStatus(ai.account)}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-rose-500 cursor-pointer"
                        >
                          Nonaktifkan
                        </button>
                      )}
                      {onEditAccount && (
                        <button
                          type="button"
                          onClick={() => onEditAccount(ai.account)}
                          className="px-2.5 py-1 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Edit Akun
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
