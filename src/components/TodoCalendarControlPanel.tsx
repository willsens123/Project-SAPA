import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarCheck,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ListChecks,
  Repeat,
  Search,
  Sparkles,
  Tag,
} from 'lucide-react';
import { HariKhususItem } from '../hariKhususData';
import {
  AppView,
  JenisNonProyekItem,
  ProjectItem,
  TodoTaskItem,
} from '../types';
import { formatIsoDateIndo } from '../utils/financialDateFilter';
import {
  TODO_CALENDAR_AUDIT_UPDATED_EVENT,
  buildTodoCalendarRutinAuditDigest,
  executeOneClickAlignNonProjectCategories,
  executeOneClickCleanOrphanPrerequisites,
  executeOneClickGenerateDueRutinCycles,
  executeOneClickNormalizeHariKhususDuplicatesAndLibur,
  executeOneClickScheduleUnscheduledPosts,
  executeOneClickSeedEmptyNonProjectDrafts,
  executeOneClickSeedMissingYearHariKhusus,
  executeOneClickShiftHolidayTasks,
  executeOneClickSyncParentAndMissingDeadlines,
} from '../utils/todoCalendarRutinAuditHelper';

export type TodoCalendarControlMode =
  | 'todo'
  | 'calendar'
  | 'hari_khusus'
  | 'jenis_non_proyek';

interface TodoCalendarControlPanelProps {
  mode: TodoCalendarControlMode;
  projects: ProjectItem[];
  projectTodos: Record<string, TodoTaskItem[]>;
  hariKhususList: HariKhususItem[];
  jenisNonProyekList: JenisNonProyekItem[];
  currentActorName?: string;
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void;
  onBulkSaveHariKhusus?: (updated: HariKhususItem[]) => void;
  onJumpToCalendarDate?: (dateIso: string) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

interface DetailRow {
  id: string;
  severity: 'kritis' | 'perhatian';
  tag: string;
  title: string;
  meta: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondaryAction?: () => void;
}

export const TodoCalendarControlPanel: React.FC<
  TodoCalendarControlPanelProps
> = ({
  mode,
  projects,
  projectTodos,
  hariKhususList,
  jenisNonProyekList,
  currentActorName = 'Admin Operasional',
  onUpdateAllProjectTodos,
  onBulkSaveHariKhusus,
  onJumpToCalendarDate,
  onNavigateView,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const onUpdate = () => setSyncTick((t) => t + 1);
    window.addEventListener(TODO_CALENDAR_AUDIT_UPDATED_EVENT, onUpdate);
    return () =>
      window.removeEventListener(TODO_CALENDAR_AUDIT_UPDATED_EVENT, onUpdate);
  }, []);

  const digest = useMemo(
    () =>
      buildTodoCalendarRutinAuditDigest({
        projects,
        projectTodos,
        hariKhususList,
        jenisNonProyekList,
      }),
    [projects, projectTodos, hariKhususList, jenisNonProyekList, syncTick]
  );

  const summary = useMemo(() => {
    switch (mode) {
      case 'todo': {
        const count =
          digest.todoRutinIssueCount + digest.nonProjectMetadataDrifts.length;
        return {
          title: 'Kendali Tugas Rutin, Sinkronisasi Induk & Tenggat To-Do',
          subtitle:
            count > 0
              ? `${digest.dueRutinCycles.length} siklus rutin siap terbit · ${digest.parentCompletedSyncCandidates.length} induk siap selesai · ${digest.missingDeadlineTodos.length} tanpa tenggat · ${digest.nonProjectMetadataDrifts.length} label non-proyek belum selaras`
              : `Seluruh ${digest.activeRutinSeriesCount} seri tugas rutin, status induk, dan tenggat To-Do dalam kondisi sinkron`,
          issueCount: count,
          isCritical: digest.dueRutinCycles.length > 0,
        };
      }
      case 'calendar': {
        const count = digest.calendarIssueCount;
        return {
          title: `Deteksi Dini Bentrok Kalender, Prasyarat & Tugas Post (${digest.scheduledWorkdayRatioPct}% Hari Kerja)`,
          subtitle:
            count > 0
              ? `${digest.holidayWeekendScheduledItems.length} jadwal jatuh libur/akhir pekan · ${digest.prerequisiteIssues.length} prasyarat yatim/terbuka · ${digest.unscheduledPostTasks.length} tugas Post belum terjadwal`
              : 'Seluruh jadwal kalender berada pada hari kerja aktif dengan prasyarat dan jadwal Post bersih',
          issueCount: count,
          isCritical: digest.holidayWeekendScheduledItems.some(
            (i) => i.conflictType === 'hari_libur'
          ),
        };
      }
      case 'hari_khusus': {
        const count = digest.hariKhususIssueCount;
        return {
          title: 'Audit Cakupan Tahun & Tanggal Libur Master Hari Khusus',
          subtitle:
            count > 0
              ? `${digest.missingHolidayYears.length} tahun aktif belum punya hari besar · ${digest.unmarkedNationalHolidays.length} hari besar belum berstatus libur · ${digest.duplicateHariKhususGroups.length} tanggal duplikat`
              : 'Seluruh tahun proyek & To-Do aktif memiliki daftar Hari Besar Nasional lengkap tanpa duplikat',
          issueCount: count,
          isCritical:
            digest.unmarkedNationalHolidays.length > 0 ||
            digest.duplicateHariKhususGroups.length > 0,
        };
      }
      case 'jenis_non_proyek':
      default: {
        const count = digest.jenisNonProyekIssueCount;
        return {
          title: 'Kendali Konsistensi Master Jenis Non-Proyek & Kartu Tugas',
          subtitle:
            count > 0
              ? `${digest.nonProjectMetadataDrifts.length} tugas beda nama/warna dari Master · ${digest.emptyJenisNonProyekCategories.length} kategori belum memiliki tugas aktif`
              : 'Seluruh kartu tugas Non-Proyek selaras warna/label Master dan setiap kategori aktif terpakai',
          issueCount: count,
          isCritical: digest.nonProjectMetadataDrifts.length > 0,
        };
      }
    }
  }, [mode, digest]);

  const detailRows = useMemo<DetailRow[]>(() => {
    const rows: DetailRow[] = [];

    if (mode === 'todo') {
      digest.dueRutinCycles.forEach((r) => {
        rows.push({
          id: `rutin-${r.bucketId}-${r.rootId}`,
          severity: 'kritis',
          tag: `Rutin #${r.nextSiklus}`,
          title: `${r.latestTask.task} (${r.bucketLabel})`,
          meta: `${r.reason} Jadwal baru: ${formatIsoDateIndo(r.nextStartDate)} - ${formatIsoDateIndo(r.nextEndDate)}`,
          actionLabel: onUpdateAllProjectTodos ? 'Terbitkan Siklus' : undefined,
          onAction: onUpdateAllProjectTodos
            ? () => {
                const res = executeOneClickGenerateDueRutinCycles(
                  projects,
                  projectTodos,
                  hariKhususList,
                  jenisNonProyekList,
                  currentActorName,
                  onUpdateAllProjectTodos,
                  r.rootId
                );
                onShowToast?.(
                  res.generatedCount > 0
                    ? `Siklus rutin berikutnya untuk "${r.latestTask.task}" berhasil diterbitkan.`
                    : 'Siklus rutin sudah tersedia.'
                );
              }
            : undefined,
        });
      });

      digest.parentCompletedSyncCandidates.forEach((p) => {
        rows.push({
          id: `parent-${p.bucketId}-${p.task.id}`,
          severity: 'perhatian',
          tag: 'Induk Siap Selesai',
          title: `${p.task.task} (${p.bucketLabel})`,
          meta: `Seluruh ${p.subTaskCount} sub-task sudah tuntas namun task induk masih terbuka.`,
          actionLabel: onUpdateAllProjectTodos ? 'Sinkronkan' : undefined,
          onAction: onUpdateAllProjectTodos
            ? () => {
                const res = executeOneClickSyncParentAndMissingDeadlines(
                  projects,
                  projectTodos,
                  hariKhususList,
                  jenisNonProyekList,
                  currentActorName,
                  onUpdateAllProjectTodos
                );
                onShowToast?.(
                  `${res.syncedParents} task induk disinkronkan & ${res.filledDeadlines} tenggat dilengkapi.`
                );
              }
            : undefined,
        });
      });

      digest.missingDeadlineTodos.slice(0, 24).forEach((m) => {
        rows.push({
          id: `deadline-${m.bucketId}-${m.taskId}-${m.subTaskId || 't'}`,
          severity: 'perhatian',
          tag: 'Tanpa Tenggat',
          title: m.parentTaskTitle
            ? `${m.title} (${m.parentTaskTitle})`
            : `${m.title} (${m.bucketLabel})`,
          meta: `${m.sourceHint} · Rekomendasi: ${formatIsoDateIndo(m.suggestedDeadlineIso)}`,
        });
      });

      digest.nonProjectMetadataDrifts.slice(0, 16).forEach((d) => {
        rows.push({
          id: `jnp-drift-${d.bucketId}-${d.taskId}-${d.subTaskId || 't'}`,
          severity: 'perhatian',
          tag: 'Drift Non-Proyek',
          title: d.title,
          meta: `Tercatat "${d.currentNama}" · Seharusnya "${d.masterItem.nama}" (${d.masterItem.warnaKartu})`,
        });
      });
    } else if (mode === 'calendar') {
      digest.holidayWeekendScheduledItems.forEach((c) => {
        rows.push({
          id: `cal-conflict-${c.id}`,
          severity: c.conflictType === 'hari_libur' ? 'kritis' : 'perhatian',
          tag:
            c.conflictType === 'hari_libur'
              ? `Libur: ${c.holidayName || 'Hari Besar'}`
              : `Akhir Pekan (${c.dayName})`,
          title: `${c.title} (${c.bucketLabel})`,
          meta: `Jadwal saat ini ${formatIsoDateIndo(c.currentDateIso)} -> saran hari kerja ${formatIsoDateIndo(c.suggestedWorkdayIso)}`,
          secondaryLabel: onJumpToCalendarDate ? 'Lihat Tanggal' : undefined,
          onSecondaryAction: onJumpToCalendarDate
            ? () => onJumpToCalendarDate(c.currentDateIso)
            : undefined,
          actionLabel: onUpdateAllProjectTodos ? 'Geser 1-Klik' : undefined,
          onAction: onUpdateAllProjectTodos
            ? () => {
                const res = executeOneClickShiftHolidayTasks(
                  projects,
                  projectTodos,
                  hariKhususList,
                  jenisNonProyekList,
                  currentActorName,
                  onUpdateAllProjectTodos,
                  c.id
                );
                onShowToast?.(
                  res.shiftedCount > 0
                    ? `"${c.title}" digeser ke ${formatIsoDateIndo(c.suggestedWorkdayIso)}.`
                    : 'Tidak ada jadwal yang berubah.'
                );
              }
            : undefined,
        });
      });

      digest.prerequisiteIssues.forEach((p) => {
        rows.push({
          id: p.id,
          severity: p.issueType === 'orphan' ? 'kritis' : 'perhatian',
          tag:
            p.issueType === 'orphan' ? 'Prasyarat Yatim' : 'Prasyarat Terpenuhi',
          title: `${p.title} (${p.bucketLabel})`,
          meta: p.detail,
        });
      });

      digest.unscheduledPostTasks.forEach((u) => {
        rows.push({
          id: `post-${u.bucketId}-${u.task.id}`,
          severity: 'perhatian',
          tag: 'Post Belum Terjadwal',
          title: `${u.task.task} (${u.bucketLabel})`,
          meta: `Rekomendasi jadwal hari kerja: ${formatIsoDateIndo(u.suggestedDateIso)}`,
        });
      });
    } else if (mode === 'hari_khusus') {
      digest.missingHolidayYears.forEach((yr) => {
        rows.push({
          id: `hk-yr-${yr.year}`,
          severity: 'perhatian',
          tag: `Tahun ${yr.year} Kosong`,
          title: `Belum ada Hari Khusus terdaftar untuk tahun ${yr.year}`,
          meta: `${yr.sourceCount} proyek/tugas menggunakan tahun ${yr.year} · Siap isi ${yr.sampleHolidaysCount} hari besar nasional standar`,
        });
      });

      digest.unmarkedNationalHolidays.forEach((hk) => {
        rows.push({
          id: `hk-libur-${hk.id}`,
          severity: 'kritis',
          tag: 'Libur Nonaktif',
          title: `${hk.nama} (${formatIsoDateIndo(hk.tanggal)})`,
          meta: `Kategori "${hk.kategori}" belum ditandai Libur / Tanggal Merah pada kalender.`,
        });
      });

      digest.duplicateHariKhususGroups.forEach((dup) => {
        rows.push({
          id: `hk-dup-${dup.tanggal}`,
          severity: 'kritis',
          tag: 'Tanggal Duplikat',
          title: `${formatIsoDateIndo(dup.tanggal)} (${dup.items.length} entri)`,
          meta: dup.items.map((x) => x.nama).join(' · '),
        });
      });
    } else if (mode === 'jenis_non_proyek') {
      digest.nonProjectMetadataDrifts.forEach((d) => {
        rows.push({
          id: `jnp-item-${d.bucketId}-${d.taskId}-${d.subTaskId || 't'}`,
          severity: 'perhatian',
          tag: 'Label/Warna Beda',
          title: d.title,
          meta: `Saat ini "${d.currentNama}" (${d.currentWarna}) · Master "${d.masterItem.nama}" (${d.masterItem.warnaKartu})`,
        });
      });

      digest.emptyJenisNonProyekCategories.forEach((cat) => {
        rows.push({
          id: `jnp-empty-${cat.id}`,
          severity: 'perhatian',
          tag: 'Kategori Kosong',
          title: cat.nama,
          meta: `${cat.keterangan || 'Belum memiliki kartu tugas Non-Proyek aktif'} · Warna ${cat.warnaKartu}`,
        });
      });
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.meta.toLowerCase().includes(q) ||
        r.tag.toLowerCase().includes(q)
    );
  }, [
    mode,
    digest,
    searchQuery,
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
    currentActorName,
    onUpdateAllProjectTodos,
    onJumpToCalendarDate,
    onShowToast,
  ]);

  const ModeIcon =
    mode === 'todo'
      ? ListChecks
      : mode === 'calendar'
      ? CalendarClock
      : mode === 'hari_khusus'
      ? CalendarCheck
      : Tag;

  return (
    <div className="mb-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border ${
              summary.issueCount === 0
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : summary.isCritical
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                : 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800 text-[#05828e] dark:text-teal-300'
            }`}
          >
            {summary.issueCount === 0 ? (
              <CheckCircle2 className="w-4 h-4" />
            ) : (
              <ModeIcon className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {summary.title}
              </h3>
              <span className="font-mono text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                {summary.issueCount > 0
                  ? `${summary.issueCount} temuan`
                  : 'Optimal'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              {summary.subtitle}
            </p>
          </div>
        </div>

        {/* Contextual 1-Click Actions + Quick Links */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'todo' && (
            <>
              {digest.dueRutinCycles.length > 0 && onUpdateAllProjectTodos && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickGenerateDueRutinCycles(
                      projects,
                      projectTodos,
                      hariKhususList,
                      jenisNonProyekList,
                      currentActorName,
                      onUpdateAllProjectTodos
                    );
                    onShowToast?.(
                      `${res.generatedCount} siklus tugas rutin berikutnya diterbitkan ke hari kerja.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  <span>Terbitkan Rutin ({digest.dueRutinCycles.length})</span>
                </button>
              )}

              {(digest.parentCompletedSyncCandidates.length > 0 ||
                digest.missingDeadlineTodos.length > 0) &&
                onUpdateAllProjectTodos && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickSyncParentAndMissingDeadlines(
                        projects,
                        projectTodos,
                        hariKhususList,
                        jenisNonProyekList,
                        currentActorName,
                        onUpdateAllProjectTodos
                      );
                      onShowToast?.(
                        `Sinkronisasi selesai: ${res.syncedParents} induk tuntas, ${res.filledDeadlines} tenggat dilengkapi.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      Sinkronkan Induk & Tenggat (
                      {digest.parentCompletedSyncCandidates.length +
                        digest.missingDeadlineTodos.length}
                      )
                    </span>
                  </button>
                )}

              {digest.nonProjectMetadataDrifts.length > 0 &&
                onUpdateAllProjectTodos && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickAlignNonProjectCategories(
                        projects,
                        projectTodos,
                        hariKhususList,
                        jenisNonProyekList,
                        currentActorName,
                        onUpdateAllProjectTodos
                      );
                      onShowToast?.(
                        `${res.alignedCount} kartu tugas Non-Proyek diselaraskan dengan Master.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-300 hover:bg-[#05828e] hover:text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Selaraskan Non-Proyek ({digest.nonProjectMetadataDrifts.length})
                  </button>
                )}
            </>
          )}

          {mode === 'calendar' && (
            <>
              {digest.holidayWeekendScheduledItems.length > 0 &&
                onUpdateAllProjectTodos && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickShiftHolidayTasks(
                        projects,
                        projectTodos,
                        hariKhususList,
                        jenisNonProyekList,
                        currentActorName,
                        onUpdateAllProjectTodos
                      );
                      onShowToast?.(
                        `${res.shiftedCount} jadwal pada hari libur/akhir pekan digeser ke hari kerja berikutnya.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CalendarClock className="w-3.5 h-3.5" />
                    <span>
                      Geser ke Hari Kerja ({digest.holidayWeekendScheduledItems.length})
                    </span>
                  </button>
                )}

              {digest.prerequisiteIssues.length > 0 &&
                onUpdateAllProjectTodos && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickCleanOrphanPrerequisites(
                        projects,
                        projectTodos,
                        hariKhususList,
                        jenisNonProyekList,
                        currentActorName,
                        onUpdateAllProjectTodos
                      );
                      onShowToast?.(
                        `${res.cleanedCount} ketergantungan prasyarat dirapikan & dibuka blokirnya.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Rapikan Prasyarat ({digest.prerequisiteIssues.length})</span>
                  </button>
                )}

              {digest.unscheduledPostTasks.length > 0 &&
                onUpdateAllProjectTodos && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickScheduleUnscheduledPosts(
                        projects,
                        projectTodos,
                        hariKhususList,
                        jenisNonProyekList,
                        currentActorName,
                        onUpdateAllProjectTodos
                      );
                      onShowToast?.(
                        `${res.scheduledCount} tugas Post dijadwalkan pada hari kerja aktif.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-300 hover:bg-[#05828e] hover:text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Jadwalkan Post ({digest.unscheduledPostTasks.length})
                  </button>
                )}
            </>
          )}

          {mode === 'hari_khusus' && (
            <>
              {digest.missingHolidayYears.length > 0 && onBulkSaveHariKhusus && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickSeedMissingYearHariKhusus(
                      projects,
                      projectTodos,
                      hariKhususList,
                      jenisNonProyekList,
                      currentActorName,
                      onBulkSaveHariKhusus
                    );
                    onShowToast?.(
                      `${res.addedCount} Hari Besar Nasional untuk tahun ${res.yearsAdded.join(', ')} ditambahkan.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    Lengkapi Tahun ({digest.missingHolidayYears.map((y) => y.year).join(', ')})
                  </span>
                </button>
              )}

              {(digest.unmarkedNationalHolidays.length > 0 ||
                digest.duplicateHariKhususGroups.length > 0) &&
                onBulkSaveHariKhusus && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickNormalizeHariKhususDuplicatesAndLibur(
                        hariKhususList,
                        currentActorName,
                        onBulkSaveHariKhusus
                      );
                      onShowToast?.(
                        `${res.fixedLiburCount} status libur diaktifkan, ${res.mergedDuplicatesCount} duplikat digabung.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Aktifkan Libur & Gabung Duplikat</span>
                  </button>
                )}
            </>
          )}

          {mode === 'jenis_non_proyek' && (
            <>
              {digest.nonProjectMetadataDrifts.length > 0 &&
                onUpdateAllProjectTodos && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickAlignNonProjectCategories(
                        projects,
                        projectTodos,
                        hariKhususList,
                        jenisNonProyekList,
                        currentActorName,
                        onUpdateAllProjectTodos
                      );
                      onShowToast?.(
                        `${res.alignedCount} kartu tugas diselaraskan label dan warnanya dengan Master.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      Selaraskan Kartu ({digest.nonProjectMetadataDrifts.length})
                    </span>
                  </button>
                )}

              {digest.emptyJenisNonProyekCategories.length > 0 &&
                onUpdateAllProjectTodos && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickSeedEmptyNonProjectDrafts(
                        projects,
                        projectTodos,
                        hariKhususList,
                        jenisNonProyekList,
                        currentActorName,
                        onUpdateAllProjectTodos
                      );
                      onShowToast?.(
                        `${res.seededCategoriesCount} draf tugas operasional awal dibuat untuk kategori kosong.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-300 hover:bg-[#05828e] hover:text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Isi Draf Kategori Kosong (
                    {digest.emptyJenisNonProyekCategories.length})
                  </button>
                )}
            </>
          )}

          {onNavigateView && mode !== 'calendar' && (
            <button
              type="button"
              onClick={() => onNavigateView('calendarTodoList')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] hover:text-[#05828e] inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>Kalender</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}

          {onNavigateView && mode !== 'todo' && (
            <button
              type="button"
              onClick={() => onNavigateView('todoList')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] hover:text-[#05828e] inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>To-Do List</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}

          {summary.issueCount > 0 && (
            <button
              type="button"
              onClick={() => setIsExpanded((v) => !v)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <span>{isExpanded ? 'Tutup Rincian' : 'Lihat Rincian'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Expandable Detail Drawer */}
      {isExpanded && summary.issueCount > 0 && (
        <div className="mt-3 pt-3 border-t border-slate-200/80 dark:border-slate-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Rincian Temuan ({detailRows.length} item)
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Saring temuan..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-200 focus:outline-none focus:border-[#05828e]"
              />
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200/80 dark:border-slate-800">
            {detailRows.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                Tidak ada temuan sesuai kata kunci.
              </div>
            ) : (
              detailRows.map((row) => (
                <div
                  key={row.id}
                  className="p-2.5 sm:px-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${
                          row.severity === 'kritis'
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                            : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {row.tag}
                      </span>
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {row.title}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {row.meta}
                    </p>
                  </div>

                  {(row.onAction || row.onSecondaryAction) && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {row.onSecondaryAction && row.secondaryLabel && (
                        <button
                          type="button"
                          onClick={row.onSecondaryAction}
                          className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-[#05828e] cursor-pointer"
                        >
                          {row.secondaryLabel}
                        </button>
                      )}
                      {row.onAction && row.actionLabel && (
                        <button
                          type="button"
                          onClick={row.onAction}
                          className="px-2.5 py-1 rounded-md bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-bold cursor-pointer"
                        >
                          {row.actionLabel}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
