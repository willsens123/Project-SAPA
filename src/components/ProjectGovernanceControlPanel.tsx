import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FolderCheck,
  GitCompareArrows,
  Layers,
  ListTodo,
  Search,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import { CoaAccount } from '../accountingData';
import { SapaTimelineTask, loadTimelineTasks, saveTimelineTasks } from '../timelineProyekSapaData';
import {
  AppView,
  JenisProyekItem,
  ProjectItem,
  TodoTaskItem,
} from '../types';
import {
  PROJECT_GOVERNANCE_UPDATED_EVENT,
  ProjectGovernanceAuditDigest,
  buildProjectGovernanceAuditDigest,
  evaluateProjectReportReadiness,
  executeOneClickAlignTimelineDivisions,
  executeOneClickApproveReadyWaitingProjects,
  executeOneClickAutoScheduleTimelineTasks,
  executeOneClickCompleteDoneProjectNotes,
  executeOneClickFinalizeReadyProjects,
  executeOneClickLinkDonationJenisToCoa,
  executeOneClickNormalizeProjectDates,
  executeOneClickRegisterMissingJenisProyek,
  executeOneClickSeedEmptyJenisProyekTemplates,
  executeOneClickSeedProjectTodosFromTemplates,
  executeOneClickSyncTimelineWithDoneProjects,
} from '../utils/projectGovernanceAuditHelper';

export type ProjectGovernancePanelMode =
  | 'project_table'
  | 'timeline'
  | 'jenis_proyek'
  | 'report_proyek'
  | 'portal_pimpinan';

interface ProjectGovernanceControlPanelProps {
  mode: ProjectGovernancePanelMode;
  projects: ProjectItem[];
  todoTasks: Record<string, TodoTaskItem[]>;
  jenisProyekList: JenisProyekItem[];
  coaList?: CoaAccount[];
  timelineTasksOverride?: SapaTimelineTask[];
  activeReportProject?: ProjectItem | null;
  currentActorName?: string;
  onBulkSaveProjects?: (updated: ProjectItem[]) => void;
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void;
  onBulkSaveJenisProyek?: (updated: JenisProyekItem[]) => void;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  onSaveTimelineTasks?: (updated: SapaTimelineTask[]) => void;
  onFocusTimelineTask?: (task: SapaTimelineTask) => void;
  onOpenProjectDetail?: (project: ProjectItem) => void;
  onOpenProjectTodos?: (project: ProjectItem) => void;
  onOpenProjectReport?: (project: ProjectItem) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

export const ProjectGovernanceControlPanel: React.FC<
  ProjectGovernanceControlPanelProps
> = ({
  mode,
  projects,
  todoTasks,
  jenisProyekList,
  coaList = [],
  timelineTasksOverride,
  activeReportProject,
  currentActorName = 'Admin Proyek',
  onBulkSaveProjects,
  onUpdateAllProjectTodos,
  onBulkSaveJenisProyek,
  onUpdateCoaList,
  onSaveTimelineTasks,
  onFocusTimelineTask,
  onOpenProjectDetail,
  onOpenProjectTodos,
  onOpenProjectReport,
  onNavigateView,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(mode === 'report_proyek');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const onExternalUpdate = () => setSyncTick((t) => t + 1);
    window.addEventListener(PROJECT_GOVERNANCE_UPDATED_EVENT, onExternalUpdate);
    return () =>
      window.removeEventListener(
        PROJECT_GOVERNANCE_UPDATED_EVENT,
        onExternalUpdate
      );
  }, []);

  const effectiveTimelineTasks = useMemo(() => {
    if (timelineTasksOverride) return timelineTasksOverride;
    return loadTimelineTasks();
  }, [timelineTasksOverride, syncTick]);

  const handleSaveTimeline = (nextTasks: SapaTimelineTask[]) => {
    saveTimelineTasks(nextTasks);
    if (onSaveTimelineTasks) {
      onSaveTimelineTasks(nextTasks);
    }
    setSyncTick((t) => t + 1);
  };

  const digest: ProjectGovernanceAuditDigest = useMemo(
    () =>
      buildProjectGovernanceAuditDigest({
        projects,
        todoTasks,
        timelineTasks: effectiveTimelineTasks,
        jenisProyekList,
      }),
    [projects, todoTasks, effectiveTimelineTasks, jenisProyekList]
  );

  const reportReadiness = useMemo(() => {
    if (mode !== 'report_proyek' || !activeReportProject) return null;
    return evaluateProjectReportReadiness({
      project: activeReportProject,
      todoTasks,
      timelineTasks: effectiveTimelineTasks,
      jenisProyekList,
    });
  }, [mode, activeReportProject, todoTasks, effectiveTimelineTasks, jenisProyekList]);

  const modeSummary = useMemo(() => {
    switch (mode) {
      case 'project_table': {
        const issues = digest.projectIssueCount;
        return {
          title: 'Kendali Proyek SAPA & Kesiapan Eksekusi',
          subtitle:
            issues > 0
              ? `${digest.readyToCompleteProjects.length} siap Done · ${digest.overdueOngoingProjects.length} lewat tenggat · ${digest.waitingReadyProjects.length} Waiting Acc siap jalan · ${digest.projectsMissingTodos.length} tanpa To-Do · ${digest.projectsMissingStructuredDates.length} tanggal belum terstruktur`
              : 'Seluruh status proyek, tenggat terstruktur, dan daftar To-Do proyek sudah sinkron',
          issueCount: issues,
          isCritical:
            digest.overdueOngoingProjects.length > 0 ||
            digest.readyToCompleteProjects.length > 0,
        };
      }
      case 'timeline': {
        const issues = digest.timelineIssueCount;
        return {
          title: 'Audit Sinkronisasi Timeline Proyek SAPA',
          subtitle:
            issues > 0
              ? `${digest.staleTasksForDoneProjects.length} tugas proyek Done terbuka · ${digest.autoSchedulableTasks.length + digest.ongoingProjectsWithoutTimeline.length} belum terjadwal · ${digest.divisionMismatchTasks.length} beda divisi · ${digest.picConflictPairs.length} bentrok PIC`
              : 'Seluruh jadwal Timeline selaras dengan status proyek, divisi induk, dan kapasitas PIC',
          issueCount: issues,
          isCritical:
            digest.staleTasksForDoneProjects.length > 0 ||
            digest.picConflictPairs.length > 0,
        };
      }
      case 'jenis_proyek': {
        const issues = digest.jenisProyekIssueCount;
        return {
          title: 'Audit Kelengkapan Master Jenis Proyek & COA',
          subtitle:
            issues > 0
              ? `${digest.unregisteredJenisProyekNames.length} jenis terpakai belum terdaftar · ${digest.jenisProyekMissingTemplates.length} tanpa template To-Do · ${digest.donationJenisMissingCoa.length} donasi belum tertaut COA`
              : 'Seluruh kategori proyek aktif terdaftar lengkap dengan template To-Do & pemetaan COA',
          issueCount: issues,
          isCritical: digest.unregisteredJenisProyekNames.length > 0,
        };
      }
      case 'report_proyek': {
        const blockersCount = reportReadiness?.blockers.length || 0;
        return {
          title: `Audit Kesiapan Evaluasi & Penutupan Laporan (${reportReadiness?.readinessScorePct || 100}%)`,
          subtitle:
            blockersCount > 0
              ? `${blockersCount} catatan kesiapan perlu diselaraskan (${reportReadiness?.todoCompleted || 0}/${reportReadiness?.todoTotal || 0} To-Do selesai)`
              : 'Data proyek, To-Do, timeline, dan dokumentasi evaluasi siap dilaporkan',
          issueCount: blockersCount,
          isCritical: blockersCount >= 3,
        };
      }
      case 'portal_pimpinan':
      default: {
        const issues = digest.totalIssueCount;
        return {
          title: `Kendali Eksekutif Proyek SAPA, Timeline & Master (${digest.healthScorePct}% Sehat)`,
          subtitle:
            issues > 0
              ? `${digest.waitingReadyProjects.length} Waiting Acc siap setujui · ${digest.readyToCompleteProjects.length} proyek siap Done · ${digest.timelineIssueCount} temuan Timeline · ${digest.jenisProyekIssueCount} gap Jenis Proyek`
              : 'Seluruh portofolio Proyek SAPA, Timeline, dan Master Jenis Proyek terpantau optimal',
          issueCount: issues,
          isCritical: digest.criticalCount > 0,
        };
      }
    }
  }, [mode, digest, reportReadiness]);

  const queryLower = searchQuery.trim().toLowerCase();

  // Filtered detailed items for expanded drawer
  const projectDetailRows = useMemo(() => {
    const items: Array<{
      id: string;
      severity: 'kritis' | 'perhatian';
      tag: string;
      title: string;
      meta: string;
      project?: ProjectItem;
      actionLabel?: string;
      onAction?: () => void;
    }> = [];

    digest.readyToCompleteProjects.forEach((e) => {
      items.push({
        id: `ready-done-${e.project.id}`,
        severity: 'perhatian',
        tag: 'Siap Done',
        title: e.project.namaKegiatan,
        meta: `Divisi ${e.project.divisi} · ${e.todoCompleted}/${e.todoTotal} To-Do · Tenggat ${e.deadlineDisplay}`,
        project: e.project,
        actionLabel: onBulkSaveProjects ? 'Tutup Done' : undefined,
        onAction: onBulkSaveProjects
          ? () => {
              const res = executeOneClickFinalizeReadyProjects(
                projects,
                todoTasks,
                currentActorName,
                onBulkSaveProjects,
                [e.project.id]
              );
              onShowToast?.(
                res.finalizedCount > 0
                  ? `"${e.project.namaKegiatan}" diubah ke status Done.`
                  : 'Tidak ada perubahan status.'
              );
            }
          : undefined,
      });
    });

    digest.overdueOngoingProjects.forEach((e) => {
      items.push({
        id: `overdue-${e.project.id}`,
        severity: 'kritis',
        tag: `Terlambat ${Math.abs(e.daysRemaining || 0)} hr`,
        title: e.project.namaKegiatan,
        meta: `Divisi ${e.project.divisi} · ${e.todoCompleted}/${e.todoTotal} To-Do · Tenggat ${e.deadlineDisplay}`,
        project: e.project,
        actionLabel: onOpenProjectTodos ? 'Cek To-Do' : undefined,
        onAction: onOpenProjectTodos
          ? () => onOpenProjectTodos(e.project)
          : undefined,
      });
    });

    digest.waitingReadyProjects.forEach((e) => {
      items.push({
        id: `wait-${e.project.id}`,
        severity: 'perhatian',
        tag: 'Waiting Acc',
        title: e.project.namaKegiatan,
        meta: `Divisi ${e.project.divisi} · Persiapan ${e.project.dateRangePersiapan || '-'} · Pelaksanaan ${e.project.tanggal}`,
        project: e.project,
        actionLabel: onBulkSaveProjects ? 'Setujui Ongoing' : undefined,
        onAction: onBulkSaveProjects
          ? () => {
              const res = executeOneClickApproveReadyWaitingProjects(
                projects,
                todoTasks,
                jenisProyekList,
                currentActorName,
                onBulkSaveProjects,
                onUpdateAllProjectTodos,
                [e.project.id]
              );
              onShowToast?.(
                `"${e.project.namaKegiatan}" disetujui menjadi Ongoing${res.seededTodosCount > 0 ? ' beserta To-Do template' : ''}.`
              );
            }
          : undefined,
      });
    });

    digest.projectsMissingTodos.forEach((e) => {
      items.push({
        id: `notodo-${e.project.id}`,
        severity: 'perhatian',
        tag: 'To-Do Kosong',
        title: e.project.namaKegiatan,
        meta: `Divisi ${e.project.divisi} · Jenis ${e.project.jenisProyek || '-'} · Status ${e.project.status}`,
        project: e.project,
        actionLabel: onUpdateAllProjectTodos ? 'Isi Template' : undefined,
        onAction: onUpdateAllProjectTodos
          ? () => {
              const res = executeOneClickSeedProjectTodosFromTemplates(
                projects,
                todoTasks,
                jenisProyekList,
                currentActorName,
                onUpdateAllProjectTodos,
                [e.project.id]
              );
              onShowToast?.(
                `${res.createdTasksCount} tugas To-Do dibuat untuk "${e.project.namaKegiatan}".`
              );
            }
          : undefined,
      });
    });

    if (!queryLower) return items;
    return items.filter(
      (r) =>
        r.title.toLowerCase().includes(queryLower) ||
        r.meta.toLowerCase().includes(queryLower) ||
        r.tag.toLowerCase().includes(queryLower)
    );
  }, [
    digest,
    projects,
    todoTasks,
    jenisProyekList,
    currentActorName,
    onBulkSaveProjects,
    onUpdateAllProjectTodos,
    onOpenProjectTodos,
    onShowToast,
    queryLower,
  ]);

  const timelineDetailRows = useMemo(() => {
    const rows: Array<{
      id: string;
      severity: 'kritis' | 'perhatian';
      tag: string;
      title: string;
      meta: string;
      task?: SapaTimelineTask;
      project?: ProjectItem;
    }> = [];

    digest.staleTasksForDoneProjects.forEach((t) => {
      rows.push({
        id: `tl-stale-${t.id}`,
        severity: 'kritis',
        tag: 'Proyek Sudah Done',
        title: `${t.projectName} — ${t.taskTitle}`,
        meta: `Divisi ${t.divisi} · Tahun ${t.year} · PIC ${t.picName || '-'}`,
        task: t,
      });
    });

    digest.divisionMismatchTasks.forEach(({ task, expectedDivisi }) => {
      rows.push({
        id: `tl-div-${task.id}`,
        severity: 'perhatian',
        tag: `Divisi ${task.divisi} ≠ ${expectedDivisi}`,
        title: `${task.projectName} — ${task.taskTitle}`,
        meta: `Timeline tercatat ${task.divisi}, master proyek ${expectedDivisi} · Tahun ${task.year}`,
        task,
      });
    });

    digest.autoSchedulableTasks.forEach((t) => {
      rows.push({
        id: `tl-unsched-${t.id}`,
        severity: 'perhatian',
        tag: 'Belum Terjadwal',
        title: `${t.projectName} — ${t.taskTitle}`,
        meta: `Divisi ${t.divisi} · Tenggat ${t.deadlineDate || '-'}`,
        task: t,
      });
    });

    digest.ongoingProjectsWithoutTimeline.forEach((p) => {
      rows.push({
        id: `tl-missing-${p.id}`,
        severity: 'perhatian',
        tag: 'Belum di Timeline',
        title: p.namaKegiatan,
        meta: `Divisi ${p.divisi} · ${p.tanggal} · Status ${p.status}`,
        project: p,
      });
    });

    digest.picConflictPairs.forEach((c) => {
      rows.push({
        id: `tl-conflict-${c.id}`,
        severity: 'kritis',
        tag: `Bentrok ${c.overlapWeeks} mgg`,
        title: `PIC ${c.picName}: ${c.taskA.projectName} & ${c.taskB.projectName}`,
        meta: `Tahun ${c.year} · "${c.taskA.taskTitle}" bertumpuk dengan "${c.taskB.taskTitle}"`,
        task: c.taskA,
      });
    });

    digest.delayedTimelineTasks.forEach((t) => {
      rows.push({
        id: `tl-delay-${t.id}`,
        severity: 'perhatian',
        tag: `Deviasi +${(t.realDurationWeeks || 0) - t.durationWeeks} mgg`,
        title: `${t.projectName} — ${t.taskTitle}`,
        meta: `Rencana ${t.durationWeeks} minggu · Realisasi ${t.realDurationWeeks} minggu`,
        task: t,
      });
    });

    if (!queryLower) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(queryLower) ||
        r.meta.toLowerCase().includes(queryLower) ||
        r.tag.toLowerCase().includes(queryLower)
    );
  }, [digest, queryLower]);

  return (
    <div className="w-full bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      {/* Header Strip */}
      <div className="px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              modeSummary.issueCount === 0
                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
                : modeSummary.isCritical
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
            }`}
          >
            {modeSummary.issueCount === 0 ? (
              <CheckCircle2 className="w-4.5 h-4.5" />
            ) : modeSummary.isCritical ? (
              <ShieldAlert className="w-4.5 h-4.5" />
            ) : (
              <AlertTriangle className="w-4.5 h-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {modeSummary.title}
              </h3>
              <span className="text-xs font-mono tabular-nums font-semibold text-slate-500 dark:text-slate-400">
                · {modeSummary.issueCount === 0 ? 'Aman' : `${modeSummary.issueCount} temuan`}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {modeSummary.subtitle}
            </p>
          </div>
        </div>

        {/* Contextual 1-Click Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {(mode === 'project_table' || mode === 'portal_pimpinan') &&
            digest.waitingReadyProjects.length > 0 &&
            onBulkSaveProjects && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickApproveReadyWaitingProjects(
                    projects,
                    todoTasks,
                    jenisProyekList,
                    currentActorName,
                    onBulkSaveProjects,
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.approvedCount} proyek Waiting Acc disetujui aktif (${res.seededTodosCount} To-Do template dibuat).`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Zap className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Setujui Waiting ({digest.waitingReadyProjects.length})
                </span>
              </button>
            )}

          {(mode === 'project_table' || mode === 'portal_pimpinan') &&
            digest.readyToCompleteProjects.length > 0 &&
            onBulkSaveProjects && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickFinalizeReadyProjects(
                    projects,
                    todoTasks,
                    currentActorName,
                    onBulkSaveProjects
                  );
                  onShowToast?.(
                    `${res.finalizedCount} proyek tuntas ditutup ke status Done.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <FolderCheck className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Tutup Siap Done ({digest.readyToCompleteProjects.length})
                </span>
              </button>
            )}

          {(mode === 'project_table' || mode === 'portal_pimpinan') &&
            digest.projectsMissingTodos.length > 0 &&
            onUpdateAllProjectTodos && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickSeedProjectTodosFromTemplates(
                    projects,
                    todoTasks,
                    jenisProyekList,
                    currentActorName,
                    onUpdateAllProjectTodos
                  );
                  onShowToast?.(
                    `${res.createdTasksCount} tugas To-Do otomatis dibuat pada ${res.seededProjectsCount} proyek.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ListTodo className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Isi To-Do ({digest.projectsMissingTodos.length})
                </span>
              </button>
            )}

          {mode === 'project_table' &&
            digest.projectsMissingStructuredDates.length > 0 &&
            onBulkSaveProjects && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickNormalizeProjectDates(
                    projects,
                    currentActorName,
                    onBulkSaveProjects
                  );
                  onShowToast?.(
                    `${res.normalizedCount} proyek dilengkapi tanggal terstruktur.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#05828e] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Normalisasi Tanggal ({digest.projectsMissingStructuredDates.length})
                </span>
              </button>
            )}

          {mode === 'project_table' &&
            digest.doneProjectsMissingReportDocs.length > 0 &&
            onBulkSaveProjects && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickCompleteDoneProjectNotes(
                    projects,
                    currentActorName,
                    onBulkSaveProjects
                  );
                  onShowToast?.(
                    `${res.updatedCount} catatan evaluasi proyek Done diverifikasi.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="font-mono tabular-nums">
                  Verifikasi Arsip Done ({digest.doneProjectsMissingReportDocs.length})
                </span>
              </button>
            )}

          {(mode === 'timeline' || mode === 'portal_pimpinan') &&
            digest.staleTasksForDoneProjects.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickSyncTimelineWithDoneProjects(
                    effectiveTimelineTasks,
                    projects,
                    currentActorName,
                    handleSaveTimeline
                  );
                  onShowToast?.(
                    `${res.completedCount} tugas Timeline proyek Done ditandai selesai.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Tutup Tugas Done ({digest.staleTasksForDoneProjects.length})
                </span>
              </button>
            )}

          {(mode === 'timeline' || mode === 'portal_pimpinan') &&
            digest.divisionMismatchTasks.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickAlignTimelineDivisions(
                    effectiveTimelineTasks,
                    projects,
                    currentActorName,
                    handleSaveTimeline
                  );
                  onShowToast?.(
                    `${res.alignedCount} tugas Timeline diselaraskan divisinya ke master proyek.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <GitCompareArrows className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Selaraskan Divisi ({digest.divisionMismatchTasks.length})
                </span>
              </button>
            )}

          {(mode === 'timeline' || mode === 'portal_pimpinan') &&
            digest.autoSchedulableTasks.length +
              digest.ongoingProjectsWithoutTimeline.length >
              0 && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickAutoScheduleTimelineTasks(
                    effectiveTimelineTasks,
                    projects,
                    currentActorName,
                    handleSaveTimeline
                  );
                  onShowToast?.(
                    `${res.scheduledExistingCount} tugas dijadwalkan & ${res.createdFromProjectsCount} item proyek Ongoing ditambahkan ke Timeline.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Jadwalkan Otomatis (
                  {digest.autoSchedulableTasks.length +
                    digest.ongoingProjectsWithoutTimeline.length}
                  )
                </span>
              </button>
            )}

          {(mode === 'jenis_proyek' || mode === 'portal_pimpinan') &&
            digest.unregisteredJenisProyekNames.length > 0 &&
            onBulkSaveJenisProyek && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickRegisterMissingJenisProyek(
                    jenisProyekList,
                    projects,
                    currentActorName,
                    onBulkSaveJenisProyek
                  );
                  onShowToast?.(
                    `${res.addedCount} jenis proyek terpakai didaftarkan ke Master lengkap dengan template To-Do.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Daftarkan Jenis Proyek ({digest.unregisteredJenisProyekNames.length})
                </span>
              </button>
            )}

          {mode === 'jenis_proyek' &&
            digest.jenisProyekMissingTemplates.length > 0 &&
            onBulkSaveJenisProyek && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickSeedEmptyJenisProyekTemplates(
                    jenisProyekList,
                    currentActorName,
                    onBulkSaveJenisProyek
                  );
                  onShowToast?.(
                    `${res.updatedCount} jenis proyek dilengkapi template To-Do standar.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="font-mono tabular-nums">
                  Isi Template Kosong ({digest.jenisProyekMissingTemplates.length})
                </span>
              </button>
            )}

          {mode === 'jenis_proyek' &&
            digest.donationJenisMissingCoa.length > 0 &&
            onBulkSaveJenisProyek && (
              <button
                type="button"
                onClick={() => {
                  const res = executeOneClickLinkDonationJenisToCoa(
                    jenisProyekList,
                    coaList,
                    currentActorName,
                    onBulkSaveJenisProyek,
                    onUpdateCoaList
                  );
                  onShowToast?.(
                    `${res.linkedCount} jenis proyek kategori donasi ditautkan ke Akun COA.`
                  );
                }}
                className="px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span className="font-mono tabular-nums">
                  Tautkan COA Donasi ({digest.donationJenisMissingCoa.length})
                </span>
              </button>
            )}

          {mode === 'report_proyek' && reportReadiness && (
            <>
              {reportReadiness.canOneClickSeedTodos && onUpdateAllProjectTodos && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickSeedProjectTodosFromTemplates(
                      projects,
                      todoTasks,
                      jenisProyekList,
                      currentActorName,
                      onUpdateAllProjectTodos,
                      [reportReadiness.project.id]
                    );
                    onShowToast?.(
                      `${res.createdTasksCount} tugas To-Do ditambahkan untuk proyek ini.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Isi To-Do Template
                </button>
              )}
              {reportReadiness.canOneClickRegisterJenis && onBulkSaveJenisProyek && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickRegisterMissingJenisProyek(
                      jenisProyekList,
                      [reportReadiness.project],
                      currentActorName,
                      onBulkSaveJenisProyek
                    );
                    onShowToast?.(
                      `${res.addedCount} jenis proyek didaftarkan ke Master.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg border border-amber-400 dark:border-amber-700 text-amber-700 dark:text-amber-300 hover:bg-amber-600 hover:text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Daftarkan Jenis Proyek
                </button>
              )}
              {reportReadiness.canOneClickSyncTimeline && (
                <button
                  type="button"
                  onClick={() => {
                    executeOneClickAlignTimelineDivisions(
                      effectiveTimelineTasks,
                      projects,
                      currentActorName,
                      handleSaveTimeline
                    );
                    executeOneClickSyncTimelineWithDoneProjects(
                      effectiveTimelineTasks,
                      projects,
                      currentActorName,
                      handleSaveTimeline
                    );
                    onShowToast?.('Timeline proyek ini diselaraskan.');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#05828e] text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Selaraskan Timeline
                </button>
              )}
              {reportReadiness.canOneClickCloseToDone && onBulkSaveProjects && (
                <button
                  type="button"
                  onClick={() => {
                    executeOneClickFinalizeReadyProjects(
                      projects,
                      todoTasks,
                      currentActorName,
                      onBulkSaveProjects,
                      [reportReadiness.project.id]
                    );
                    executeOneClickSyncTimelineWithDoneProjects(
                      effectiveTimelineTasks,
                      projects.map((p) =>
                        p.id === reportReadiness.project.id
                          ? { ...p, status: 'Done' }
                          : p
                      ),
                      currentActorName,
                      handleSaveTimeline
                    );
                    onShowToast?.(
                      `Proyek "${reportReadiness.project.namaKegiatan}" ditutup ke status Done.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FolderCheck className="w-3.5 h-3.5" />
                  <span>Tutup Proyek ke Done</span>
                </button>
              )}
            </>
          )}

          {modeSummary.issueCount > 0 && mode !== 'report_proyek' && (
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>{isExpanded ? 'Tutup Rincian' : 'Rincian'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}

          {mode === 'report_proyek' && reportReadiness && (
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>{isExpanded ? 'Ringkas' : 'Ceklist'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Expanded Section: Report Proyek Checklist */}
      {isExpanded && mode === 'report_proyek' && reportReadiness && (
        <div className="border-t border-slate-100 dark:border-slate-800 px-4 sm:px-5 py-3.5 bg-slate-50/50 dark:bg-slate-900/50">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-slate-500 dark:text-slate-400">Progres To-Do</div>
              <div className="mt-1 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                {reportReadiness.todoCompleted}/{reportReadiness.todoTotal} tugas ({reportReadiness.todoPct}%)
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-slate-500 dark:text-slate-400">Timeline Proyek</div>
              <div className="mt-1 font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                {reportReadiness.timelineCompleted}/{reportReadiness.timelineTotal} selesai
                {reportReadiness.timelineDivisionMismatchCount > 0
                  ? ` · ${reportReadiness.timelineDivisionMismatchCount} beda divisi`
                  : ''}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-slate-500 dark:text-slate-400">Master &amp; Tanggal</div>
              <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                {reportReadiness.hasJenisRegistered ? 'Jenis terdaftar' : 'Jenis belum di Master'}
                {' · '}
                {reportReadiness.hasStructuredDates ? 'Tanggal terstruktur' : 'Tanggal teks'}
              </div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="text-slate-500 dark:text-slate-400">Dokumentasi Laporan</div>
              <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                {reportReadiness.hasLinkLaporan || reportReadiness.hasCatatanEvaluasi
                  ? 'Catatan / Link tersedia'
                  : 'Perlu catatan evaluasi'}
              </div>
            </div>
          </div>

          {reportReadiness.blockers.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <div>
                <span className="font-semibold text-amber-700 dark:text-amber-400">
                  Catatan Kesiapan:
                </span>{' '}
                {reportReadiness.blockers.join(' · ')}
              </div>
              {onOpenProjectDetail && (
                <button
                  type="button"
                  onClick={() => onOpenProjectDetail(reportReadiness.project)}
                  className="text-xs font-semibold text-[#05828e] dark:text-teal-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Lengkapi Data Proyek</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Expanded Section: Detailed Items for Project Table, Timeline, Jenis Proyek, Portal Pimpinan */}
      {isExpanded && mode !== 'report_proyek' && modeSummary.issueCount > 0 && (
        <div className="border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/30">
          {/* Quick filter bar */}
          <div className="px-4 sm:px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Saring temuan proyek / divisi..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#05828e]"
              />
            </div>
            {onNavigateView && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {mode !== 'portal_pimpinan' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('portalPimpinan')}
                    className="font-semibold text-[#05828e] dark:text-teal-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Portal Pimpinan</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {mode !== 'timeline' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('timelineProyekSapa')}
                    className="font-semibold text-slate-600 dark:text-slate-300 hover:text-[#05828e] cursor-pointer"
                  >
                    Buka Timeline
                  </button>
                )}
                {mode !== 'jenis_proyek' && (
                  <button
                    type="button"
                    onClick={() => onNavigateView('jenisProyek')}
                    className="font-semibold text-slate-600 dark:text-slate-300 hover:text-[#05828e] cursor-pointer"
                  >
                    Master Jenis Proyek
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
            {(mode === 'project_table' || mode === 'portal_pimpinan') &&
              projectDetailRows.slice(0, 10).map((row) => (
                <div
                  key={row.id}
                  className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-white/70 dark:hover:bg-slate-900/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span
                        className={`font-bold font-mono tabular-nums ${
                          row.severity === 'kritis'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {row.tag}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {row.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {row.meta}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {row.project && onOpenProjectReport && (
                      <button
                        type="button"
                        onClick={() => onOpenProjectReport(row.project!)}
                        className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#05828e] cursor-pointer"
                      >
                        Laporan
                      </button>
                    )}
                    {row.onAction && row.actionLabel && (
                      <button
                        type="button"
                        onClick={row.onAction}
                        className="px-2.5 py-1 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                      >
                        {row.actionLabel}
                      </button>
                    )}
                  </div>
                </div>
              ))}

            {(mode === 'timeline' || mode === 'portal_pimpinan') &&
              timelineDetailRows.slice(0, 10).map((row) => (
                <div
                  key={row.id}
                  className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-white/70 dark:hover:bg-slate-900/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs">
                      <span
                        className={`font-bold font-mono tabular-nums ${
                          row.severity === 'kritis'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {row.tag}
                      </span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {row.title}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {row.meta}
                    </div>
                  </div>
                  {row.task && onFocusTimelineTask && (
                    <button
                      type="button"
                      onClick={() => onFocusTimelineTask(row.task!)}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-[#05828e] dark:text-teal-400 cursor-pointer shrink-0"
                    >
                      Lihat di Timeline
                    </button>
                  )}
                </div>
              ))}

            {mode === 'jenis_proyek' && (
              <>
                {digest.unregisteredJenisProyekNames
                  .filter((n) => !queryLower || n.toLowerCase().includes(queryLower))
                  .map((name) => (
                    <div
                      key={`unreg-${name}`}
                      className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="text-xs">
                        <span className="font-bold text-rose-600 dark:text-rose-400">
                          Belum di Master
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {name}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {' '}
                          · Dipakai di Proyek SAPA aktif
                        </span>
                      </div>
                    </div>
                  ))}
                {digest.jenisProyekMissingTemplates
                  .filter(
                    (jp) =>
                      !queryLower ||
                      jp.jenisKegiatan.toLowerCase().includes(queryLower)
                  )
                  .map((jp) => (
                    <div
                      key={`notpl-${jp.id}`}
                      className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="text-xs">
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                          Tanpa Template To-Do
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {jp.jenisKegiatan}
                        </span>
                      </div>
                    </div>
                  ))}
                {digest.donationJenisMissingCoa
                  .filter(
                    (jp) =>
                      !queryLower ||
                      jp.jenisKegiatan.toLowerCase().includes(queryLower)
                  )
                  .map((jp) => (
                    <div
                      key={`nocoa-${jp.id}`}
                      className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="text-xs">
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                          Belum Tertaut COA
                        </span>
                        <span className="text-slate-400"> · </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {jp.jenisKegiatan}
                        </span>
                      </div>
                    </div>
                  ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
