import {
  HariKhususItem,
  formatIndonesianDateStr,
  getNamaHariIndonesia,
  isHariBesarNasional,
} from '../hariKhususData';
import {
  JenisNonProyekItem,
  ProjectItem,
  TodoSubTaskItem,
  TodoTaskItem,
} from '../types';
import { dispatchAuditEvent } from './auditEventBus';
import { formatIsoDateIndo, parseFinancialDateToIso } from './financialDateFilter';
import {
  isNonProjectTodoId,
  isSubTaskCompleted,
} from './projectCompletionHelper';
import {
  SEED_REFERENCE_DATE_ISO,
  resolveProjectDeadlineIso,
  toLocalIsoDate,
} from './projectDeadlineUtils';
import {
  addDays,
  calculateNextRutinDates,
  formatDateISO,
  generateNextRutinTask,
  parseDateISO,
} from './todoRutinGenerator';

export const TODO_CALENDAR_AUDIT_UPDATED_EVENT =
  'yppln-todo-calendar-audit-updated';

export function emitTodoCalendarAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(TODO_CALENDAR_AUDIT_UPDATED_EVENT));
  }
}

function isTaskCompleted(task: TodoTaskItem): boolean {
  if (task.completed === true) return true;
  const s = (task.status || '').trim().toLowerCase();
  if (s === 'completed') return true;
  const p = (task.statusPengerjaan || '').trim().toLowerCase();
  if (p === 'selesai') return true;
  return false;
}

function normalizeIso(raw?: string): string | null {
  if (!raw || !raw.trim() || raw.trim() === '-') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw.trim();
  return parseFinancialDateToIso(raw);
}

function getEffectiveAnchorIso(taskDeadline?: string): string {
  const todayIso = toLocalIsoDate(new Date());
  if (taskDeadline && /^\d{4}/.test(taskDeadline)) {
    const yr = parseInt(taskDeadline.slice(0, 4), 10);
    if (!isNaN(yr) && yr <= 2022 && todayIso >= '2023-01-01') {
      return SEED_REFERENCE_DATE_ISO;
    }
  }
  return todayIso;
}

function isWeekendIso(dateIso: string): boolean {
  const d = parseDateISO(dateIso);
  const day = d.getDay();
  return day === 0 || day === 6;
}

export function findNextWorkdayIso(
  startIso: string,
  hariKhususList: HariKhususItem[]
): string {
  let cursor = parseDateISO(startIso);
  for (let i = 0; i < 45; i++) {
    const iso = formatDateISO(cursor);
    const { isBesar } = isHariBesarNasional(iso, hariKhususList);
    const day = cursor.getDay();
    if (day !== 0 && day !== 6 && !isBesar) {
      return iso;
    }
    cursor = addDays(cursor, 1);
  }
  return startIso;
}

function buildAllowedBucketKeys(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>
): string[] {
  const projectIdSet = new Set(projects.map((p) => p.id));
  const keys = new Set<string>(projects.map((p) => p.id));
  Object.keys(projectTodos || {}).forEach((k) => {
    if (isNonProjectTodoId(k) || projectIdSet.has(k)) {
      keys.add(k);
    }
  });
  return Array.from(keys);
}

function resolveBucketLabel(
  bucketId: string,
  projectMap: Map<string, ProjectItem>,
  tasks: TodoTaskItem[],
  jenisNonProyekMap: Map<string, JenisNonProyekItem>
): string {
  const proj = projectMap.get(bucketId);
  if (proj) return proj.namaKegiatan;
  if (bucketId.startsWith('non-proj-')) {
    const jnpId = bucketId.replace(/^non-proj-/, '');
    const master = jenisNonProyekMap.get(jnpId);
    if (master) return master.nama;
  }
  const firstNamed = tasks.find((t) => t.jenisNonProyekNama)?.jenisNonProyekNama;
  return firstNamed || (isNonProjectTodoId(bucketId) ? 'Non-Proyek' : 'Proyek SAPA');
}

export interface DueRutinCycleIssue {
  bucketId: string;
  bucketLabel: string;
  rootId: string;
  latestTask: TodoTaskItem;
  currentSiklus: number;
  nextSiklus: number;
  nextStartDate: string;
  nextEndDate: string;
  reason: string;
}

export interface ParentCompletedSyncIssue {
  bucketId: string;
  bucketLabel: string;
  task: TodoTaskItem;
  subTaskCount: number;
}

export interface MissingDeadlineTodoIssue {
  bucketId: string;
  bucketLabel: string;
  taskId: string;
  subTaskId: string | null;
  title: string;
  parentTaskTitle?: string;
  suggestedDeadlineIso: string;
  sourceHint: string;
}

export interface HolidayWeekendScheduleIssue {
  id: string;
  bucketId: string;
  bucketLabel: string;
  taskId: string;
  subTaskId: string | null;
  title: string;
  currentDateIso: string;
  dayName: string;
  conflictType: 'hari_libur' | 'akhir_pekan';
  holidayName?: string;
  suggestedWorkdayIso: string;
}

export interface PrerequisiteIntegrityIssue {
  id: string;
  bucketId: string;
  bucketLabel: string;
  taskId: string;
  subTaskId: string | null;
  title: string;
  issueType: 'orphan' | 'unlocked';
  detail: string;
}

export interface UnscheduledPostIssue {
  bucketId: string;
  bucketLabel: string;
  task: TodoTaskItem;
  suggestedDateIso: string;
}

export interface MissingYearHariKhususIssue {
  year: string;
  sampleHolidaysCount: number;
  sourceCount: number;
}

export interface DuplicateHariKhususGroup {
  tanggal: string;
  items: HariKhususItem[];
}

export interface NonProjectDriftIssue {
  bucketId: string;
  taskId: string;
  subTaskId: string | null;
  title: string;
  masterItem: JenisNonProyekItem;
  currentNama: string;
  currentWarna: string;
}

export interface TodoCalendarRutinAuditDigest {
  dueRutinCycles: DueRutinCycleIssue[];
  parentCompletedSyncCandidates: ParentCompletedSyncIssue[];
  missingDeadlineTodos: MissingDeadlineTodoIssue[];
  holidayWeekendScheduledItems: HolidayWeekendScheduleIssue[];
  prerequisiteIssues: PrerequisiteIntegrityIssue[];
  unscheduledPostTasks: UnscheduledPostIssue[];
  missingHolidayYears: MissingYearHariKhususIssue[];
  unmarkedNationalHolidays: HariKhususItem[];
  duplicateHariKhususGroups: DuplicateHariKhususGroup[];
  nonProjectMetadataDrifts: NonProjectDriftIssue[];
  emptyJenisNonProyekCategories: JenisNonProyekItem[];
  todoRutinIssueCount: number;
  calendarIssueCount: number;
  hariKhususIssueCount: number;
  jenisNonProyekIssueCount: number;
  totalIssueCount: number;
  criticalCount: number;
  healthScorePct: number;
  activeRutinSeriesCount: number;
  scheduledWorkdayRatioPct: number;
}

const STANDARD_HOLIDAYS_BY_YEAR: Record<
  string,
  Array<{
    monthDay: string;
    nama: string;
    kategori: HariKhususItem['kategori'];
    isLibur: boolean;
    keterangan: string;
  }>
> = {
  '2022': [
    { monthDay: '01-01', nama: 'Tahun Baru 2022 Masehi', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Libur Nasional Tahun Baru Masehi' },
    { monthDay: '02-01', nama: 'Tahun Baru Imlek 2573', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Tahun Baru Imlek 2573 Kongzili' },
    { monthDay: '03-03', nama: 'Hari Suci Nyepi 1944', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Tahun Baru Saka 1944' },
    { monthDay: '05-01', nama: 'Hari Buruh Internasional', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'May Day' },
    { monthDay: '05-02', nama: 'Hari Raya Idul Fitri 1443 H', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Idul Fitri Hari Pertama' },
    { monthDay: '05-16', nama: 'Hari Raya Waisak 2566 BE', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Perayaan Trisuci Waisak' },
    { monthDay: '06-01', nama: 'Hari Lahir Pancasila', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Peringatan Hari Lahir Pancasila' },
    { monthDay: '08-17', nama: 'Hari Kemerdekaan RI Ke-77', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'HUT Proklamasi Kemerdekaan RI' },
    { monthDay: '11-10', nama: 'Hari Pahlawan', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Peringatan Hari Pahlawan Nasional' },
    { monthDay: '11-25', nama: 'Hari Guru Nasional', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Hari Guru Nasional & HUT PGRI' },
    { monthDay: '12-25', nama: 'Hari Raya Natal', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Kelahiran Yesus Kristus' },
  ],
  '2026': [
    { monthDay: '01-01', nama: 'Tahun Baru 2026 Masehi', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Libur Nasional Tahun Baru Masehi' },
    { monthDay: '02-17', nama: 'Tahun Baru Imlek 2577', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Tahun Baru Imlek 2577 Kongzili' },
    { monthDay: '03-19', nama: 'Hari Suci Nyepi 1948', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Tahun Baru Saka 1948' },
    { monthDay: '03-21', nama: 'Hari Raya Idul Fitri 1447 H', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Idul Fitri Hari Pertama' },
    { monthDay: '05-01', nama: 'Hari Buruh Internasional', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'May Day' },
    { monthDay: '05-31', nama: 'Hari Raya Waisak 2570 BE', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Perayaan Trisuci Waisak' },
    { monthDay: '06-01', nama: 'Hari Lahir Pancasila', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Peringatan Hari Lahir Pancasila' },
    { monthDay: '08-17', nama: 'Hari Kemerdekaan RI Ke-81', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'HUT Proklamasi Kemerdekaan RI' },
    { monthDay: '11-10', nama: 'Hari Pahlawan', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Peringatan Hari Pahlawan Nasional' },
    { monthDay: '11-25', nama: 'Hari Guru Nasional', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Hari Guru Nasional & HUT PGRI' },
    { monthDay: '12-25', nama: 'Hari Raya Natal', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Kelahiran Yesus Kristus' },
  ],
};

function getStandardHolidaysForYear(year: string): HariKhususItem[] {
  const templates = STANDARD_HOLIDAYS_BY_YEAR[year] || [
    { monthDay: '01-01', nama: `Tahun Baru ${year} Masehi`, kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Libur Nasional Tahun Baru Masehi' },
    { monthDay: '05-01', nama: 'Hari Buruh Internasional', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'May Day' },
    { monthDay: '06-01', nama: 'Hari Lahir Pancasila', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Peringatan Hari Lahir Pancasila' },
    { monthDay: '08-17', nama: 'Hari Kemerdekaan RI', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'HUT Proklamasi Kemerdekaan RI' },
    { monthDay: '11-10', nama: 'Hari Pahlawan', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Peringatan Hari Pahlawan Nasional' },
    { monthDay: '11-25', nama: 'Hari Guru Nasional', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Hari Guru Nasional & HUT PGRI' },
    { monthDay: '12-25', nama: 'Hari Raya Natal', kategori: 'Hari Besar Nasional', isLibur: true, keterangan: 'Kelahiran Yesus Kristus' },
  ];

  return templates.map((tpl) => {
    const tanggal = `${year}-${tpl.monthDay}`;
    return {
      id: `hk-${tanggal}`,
      tanggal,
      nama: tpl.nama,
      kategori: tpl.kategori,
      isLibur: tpl.isLibur,
      keterangan: tpl.keterangan,
      createdAt: formatIndonesianDateStr(tanggal),
    };
  });
}

export function buildTodoCalendarRutinAuditDigest(params: {
  projects: ProjectItem[];
  projectTodos: Record<string, TodoTaskItem[]>;
  hariKhususList: HariKhususItem[];
  jenisNonProyekList: JenisNonProyekItem[];
}): TodoCalendarRutinAuditDigest {
  const { projects, projectTodos, hariKhususList, jenisNonProyekList } = params;

  const projectMap = new Map<string, ProjectItem>();
  projects.forEach((p) => projectMap.set(p.id, p));

  const jenisNonProyekMap = new Map<string, JenisNonProyekItem>();
  jenisNonProyekList.forEach((j) => jenisNonProyekMap.set(j.id, j));

  const allowedKeys = buildAllowedBucketKeys(projects, projectTodos);

  const dueRutinCycles: DueRutinCycleIssue[] = [];
  const parentCompletedSyncCandidates: ParentCompletedSyncIssue[] = [];
  const missingDeadlineTodos: MissingDeadlineTodoIssue[] = [];
  const holidayWeekendScheduledItems: HolidayWeekendScheduleIssue[] = [];
  const prerequisiteIssues: PrerequisiteIntegrityIssue[] = [];
  const unscheduledPostTasks: UnscheduledPostIssue[] = [];
  const nonProjectMetadataDrifts: NonProjectDriftIssue[] = [];

  const yearUsageCount = new Map<string, number>();
  const registerYear = (iso?: string | null) => {
    if (!iso || !/^\d{4}/.test(iso)) return;
    const yr = iso.slice(0, 4);
    if (yr >= '2020' && yr <= '2035') {
      yearUsageCount.set(yr, (yearUsageCount.get(yr) || 0) + 1);
    }
  };
  registerYear(toLocalIsoDate(new Date()));
  projects.forEach((p) => {
    registerYear(resolveProjectDeadlineIso(p));
    registerYear(normalizeIso(p.tanggalStart));
  });

  let activeRutinSeriesCount = 0;
  let totalScheduledActive = 0;
  let totalScheduledWorkday = 0;

  allowedKeys.forEach((bucketId) => {
    const tasks = Array.isArray(projectTodos[bucketId])
      ? projectTodos[bucketId]
      : [];
    const proj = projectMap.get(bucketId);
    const bucketLabel = resolveBucketLabel(
      bucketId,
      projectMap,
      tasks,
      jenisNonProyekMap
    );
    const projectFallbackIso = proj ? resolveProjectDeadlineIso(proj) : null;

    // Index all task & subtask IDs in this bucket for prerequisite validation
    const subTaskById = new Map<string, TodoSubTaskItem>();
    const taskById = new Map<string, TodoTaskItem>();
    tasks.forEach((t) => {
      taskById.set(t.id, t);
      (t.subTasks || []).forEach((s) => subTaskById.set(s.id, s));
    });

    // Routine grouping
    const rutinGroups = new Map<string, TodoTaskItem[]>();

    tasks.forEach((task) => {
      if (!task.task?.trim() && (!task.subTasks || task.subTasks.length === 0)) {
        return;
      }

      const taskDone = isTaskCompleted(task);
      const taskDeadlineIso = normalizeIso(task.deadline);
      const taskScheduledIso = normalizeIso(task.scheduledDate);
      const effectiveTaskDateIso = taskScheduledIso || taskDeadlineIso;

      registerYear(taskDeadlineIso);
      registerYear(taskScheduledIso);

      // Routine tracking
      if (task.isRutin && task.rutinConfig) {
        const rootId = task.rutinConfig.parentRutinTaskId || task.id;
        if (!rutinGroups.has(rootId)) rutinGroups.set(rootId, []);
        rutinGroups.get(rootId)!.push(task);
      }

      // Parent completed vs all subtasks done
      const subTasks = Array.isArray(task.subTasks) ? task.subTasks : [];
      if (
        !taskDone &&
        subTasks.length > 0 &&
        subTasks.every((s) => isSubTaskCompleted(s))
      ) {
        parentCompletedSyncCandidates.push({
          bucketId,
          bucketLabel,
          task,
          subTaskCount: subTasks.length,
        });
      }

      // Missing deadline on active parent task
      if (!taskDone && !taskDeadlineIso) {
        const firstSubIso =
          subTasks
            .map((s) => normalizeIso(s.deadline) || normalizeIso(s.scheduledDate))
            .find((x): x is string => Boolean(x)) || null;
        const suggested = firstSubIso || projectFallbackIso || toLocalIsoDate(new Date());
        missingDeadlineTodos.push({
          bucketId,
          bucketLabel,
          taskId: task.id,
          subTaskId: null,
          title: task.task || 'Task Tanpa Judul',
          suggestedDeadlineIso: suggested,
          sourceHint: firstSubIso
            ? 'Dari sub-task'
            : projectFallbackIso
            ? 'Dari tenggat Proyek'
            : 'Tanggal kerja hari ini',
        });
      }

      // Unscheduled Post task
      if (!taskDone && task.isPost && !taskDeadlineIso && !taskScheduledIso) {
        const rawCandidate = projectFallbackIso || toLocalIsoDate(new Date());
        unscheduledPostTasks.push({
          bucketId,
          bucketLabel,
          task,
          suggestedDateIso: findNextWorkdayIso(rawCandidate, hariKhususList),
        });
      }

      // Holiday / weekend conflict on parent task
      if (!taskDone && effectiveTaskDateIso) {
        totalScheduledActive += 1;
        const holidayCheck = isHariBesarNasional(
          effectiveTaskDateIso,
          hariKhususList
        );
        const weekend = isWeekendIso(effectiveTaskDateIso);
        if (holidayCheck.isBesar || weekend) {
          holidayWeekendScheduledItems.push({
            id: `${bucketId}::${task.id}`,
            bucketId,
            bucketLabel,
            taskId: task.id,
            subTaskId: null,
            title: task.task || 'Task',
            currentDateIso: effectiveTaskDateIso,
            dayName: getNamaHariIndonesia(effectiveTaskDateIso),
            conflictType: holidayCheck.isBesar ? 'hari_libur' : 'akhir_pekan',
            holidayName: holidayCheck.item?.nama,
            suggestedWorkdayIso: findNextWorkdayIso(
              effectiveTaskDateIso,
              hariKhususList
            ),
          });
        } else {
          totalScheduledWorkday += 1;
        }
      }

      // Prerequisite validation on active task
      if (!taskDone && task.dependsOnSubTask) {
        const conds =
          task.prerequisites && task.prerequisites.length > 0
            ? task.prerequisites
            : task.prerequisiteSubTaskId
            ? [
                {
                  subTaskId: task.prerequisiteSubTaskId,
                  subTaskTitle: task.prerequisiteSubTaskTitle || 'Prasyarat',
                  requiredStatus: task.prerequisiteStatus || 'Selesai',
                },
              ]
            : [];

        if (conds.length === 0) {
          prerequisiteIssues.push({
            id: `prereq-${bucketId}-${task.id}`,
            bucketId,
            bucketLabel,
            taskId: task.id,
            subTaskId: null,
            title: task.task,
            issueType: 'orphan',
            detail: 'Penanda ketergantungan aktif namun target prasyarat kosong.',
          });
        } else {
          const hasMissing = conds.some(
            (c) => !subTaskById.has(c.subTaskId) && !taskById.has(c.subTaskId)
          );
          if (hasMissing) {
            prerequisiteIssues.push({
              id: `prereq-${bucketId}-${task.id}`,
              bucketId,
              bucketLabel,
              taskId: task.id,
              subTaskId: null,
              title: task.task,
              issueType: 'orphan',
              detail: 'Target sub-task prasyarat tidak ditemukan (sudah dihapus).',
            });
          } else {
            const allSatisfied = conds.every((c) => {
              const refSub = subTaskById.get(c.subTaskId);
              if (refSub) {
                if (c.requiredStatus === 'Sedang Dikerjakan') {
                  return (
                    isSubTaskCompleted(refSub) ||
                    refSub.status === 'ongoing' ||
                    refSub.statusPengerjaan === 'ongoing'
                  );
                }
                return isSubTaskCompleted(refSub);
              }
              const refTask = taskById.get(c.subTaskId);
              return refTask ? isTaskCompleted(refTask) : false;
            });
            if (allSatisfied) {
              prerequisiteIssues.push({
                id: `prereq-ok-${bucketId}-${task.id}`,
                bucketId,
                bucketLabel,
                taskId: task.id,
                subTaskId: null,
                title: task.task,
                issueType: 'unlocked',
                detail: 'Seluruh prasyarat sudah terpenuhi & siap dibuka blokirnya.',
              });
            }
          }
        }
      }

      // Non-Project Master metadata drift on parent task
      const isNonProjTask = Boolean(
        task.isNonProyek || isNonProjectTodoId(bucketId) || task.jenisNonProyekId
      );
      if (isNonProjTask) {
        const inferredJnpId =
          task.jenisNonProyekId ||
          (bucketId.startsWith('non-proj-')
            ? bucketId.replace(/^non-proj-/, '')
            : '');
        const master = inferredJnpId
          ? jenisNonProyekMap.get(inferredJnpId)
          : undefined;
        if (master) {
          if (
            (task.jenisNonProyekNama || '') !== master.nama ||
            (task.warnaKartu || '').toLowerCase() !==
              master.warnaKartu.toLowerCase() ||
            task.jenisNonProyekId !== master.id
          ) {
            nonProjectMetadataDrifts.push({
              bucketId,
              taskId: task.id,
              subTaskId: null,
              title: task.task,
              masterItem: master,
              currentNama: task.jenisNonProyekNama || '(Kosong)',
              currentWarna: task.warnaKartu || '-',
            });
          }
        }
      }

      // Inspect sub-tasks
      subTasks.forEach((sub) => {
        const subDone = isSubTaskCompleted(sub);
        const subDeadlineIso = normalizeIso(sub.deadline);
        const subScheduledIso = normalizeIso(sub.scheduledDate);
        const effectiveSubDateIso = subScheduledIso || subDeadlineIso;

        registerYear(subDeadlineIso);
        registerYear(subScheduledIso);

        if (!subDone && !subDeadlineIso) {
          const suggested =
            taskDeadlineIso || projectFallbackIso || toLocalIsoDate(new Date());
          missingDeadlineTodos.push({
            bucketId,
            bucketLabel,
            taskId: task.id,
            subTaskId: sub.id,
            title: sub.title,
            parentTaskTitle: task.task,
            suggestedDeadlineIso: suggested,
            sourceHint: taskDeadlineIso
              ? 'Mengikuti task induk'
              : projectFallbackIso
              ? 'Dari tenggat Proyek'
              : 'Tanggal kerja hari ini',
          });
        }

        if (!subDone && effectiveSubDateIso) {
          totalScheduledActive += 1;
          const holidayCheck = isHariBesarNasional(
            effectiveSubDateIso,
            hariKhususList
          );
          const weekend = isWeekendIso(effectiveSubDateIso);
          if (holidayCheck.isBesar || weekend) {
            holidayWeekendScheduledItems.push({
              id: `${bucketId}::${task.id}::${sub.id}`,
              bucketId,
              bucketLabel,
              taskId: task.id,
              subTaskId: sub.id,
              title: `${sub.title} (${task.task})`,
              currentDateIso: effectiveSubDateIso,
              dayName: getNamaHariIndonesia(effectiveSubDateIso),
              conflictType: holidayCheck.isBesar ? 'hari_libur' : 'akhir_pekan',
              holidayName: holidayCheck.item?.nama,
              suggestedWorkdayIso: findNextWorkdayIso(
                effectiveSubDateIso,
                hariKhususList
              ),
            });
          } else {
            totalScheduledWorkday += 1;
          }
        }

        if (!subDone && sub.dependsOnSubTask) {
          const conds =
            sub.prerequisites && sub.prerequisites.length > 0
              ? sub.prerequisites
              : sub.prerequisiteSubTaskId
              ? [
                  {
                    subTaskId: sub.prerequisiteSubTaskId,
                    subTaskTitle: sub.prerequisiteSubTaskTitle || 'Prasyarat',
                    requiredStatus: sub.prerequisiteStatus || 'Selesai',
                  },
                ]
              : [];

          if (conds.length === 0) {
            prerequisiteIssues.push({
              id: `prereq-${bucketId}-${task.id}-${sub.id}`,
              bucketId,
              bucketLabel,
              taskId: task.id,
              subTaskId: sub.id,
              title: sub.title,
              issueType: 'orphan',
              detail: 'Sub-task menandai prasyarat aktif namun target kosong.',
            });
          } else {
            const hasMissing = conds.some(
              (c) => !subTaskById.has(c.subTaskId) && !taskById.has(c.subTaskId)
            );
            if (hasMissing) {
              prerequisiteIssues.push({
                id: `prereq-${bucketId}-${task.id}-${sub.id}`,
                bucketId,
                bucketLabel,
                taskId: task.id,
                subTaskId: sub.id,
                title: sub.title,
                issueType: 'orphan',
                detail: 'Target prasyarat tidak ditemukan pada daftar tugas.',
              });
            } else {
              const allSatisfied = conds.every((c) => {
                const refSub = subTaskById.get(c.subTaskId);
                if (refSub) {
                  if (c.requiredStatus === 'Sedang Dikerjakan') {
                    return (
                      isSubTaskCompleted(refSub) ||
                      refSub.status === 'ongoing' ||
                      refSub.statusPengerjaan === 'ongoing'
                    );
                  }
                  return isSubTaskCompleted(refSub);
                }
                const refTask = taskById.get(c.subTaskId);
                return refTask ? isTaskCompleted(refTask) : false;
              });
              if (allSatisfied) {
                prerequisiteIssues.push({
                  id: `prereq-ok-${bucketId}-${task.id}-${sub.id}`,
                  bucketId,
                  bucketLabel,
                  taskId: task.id,
                  subTaskId: sub.id,
                  title: sub.title,
                  issueType: 'unlocked',
                  detail: 'Prasyarat selesai · status siap dibuka dari pending.',
                });
              }
            }
          }
        }

        if (isNonProjTask || sub.isNonProyek || sub.jenisNonProyekId) {
          const inferredJnpId =
            sub.jenisNonProyekId ||
            task.jenisNonProyekId ||
            (bucketId.startsWith('non-proj-')
              ? bucketId.replace(/^non-proj-/, '')
              : '');
          const master = inferredJnpId
            ? jenisNonProyekMap.get(inferredJnpId)
            : undefined;
          if (master) {
            if (
              (sub.jenisNonProyekNama || '') !== master.nama ||
              (sub.warnaKartu || '').toLowerCase() !==
                master.warnaKartu.toLowerCase() ||
              sub.jenisNonProyekId !== master.id
            ) {
              nonProjectMetadataDrifts.push({
                bucketId,
                taskId: task.id,
                subTaskId: sub.id,
                title: `${sub.title} (${task.task})`,
                masterItem: master,
                currentNama: sub.jenisNonProyekNama || '(Kosong)',
                currentWarna: sub.warnaKartu || '-',
              });
            }
          }
        }
      });
    });

    // Check due routine cycles per series
    rutinGroups.forEach((group, rootId) => {
      activeRutinSeriesCount += 1;
      const sorted = [...group].sort(
        (a, b) => (a.rutinConfig?.siklusKe || 1) - (b.rutinConfig?.siklusKe || 1)
      );
      const latestTask = sorted[sorted.length - 1];
      if (!latestTask?.rutinConfig) return;

      const anchorIso = getEffectiveAnchorIso(latestTask.deadline);
      const completed = isTaskCompleted(latestTask);
      const pastDeadline = Boolean(
        latestTask.deadline && latestTask.deadline <= anchorIso
      );

      if (completed || pastDeadline) {
        const nextDates = calculateNextRutinDates(
          latestTask.rutinConfig,
          latestTask.deadline || anchorIso
        );
        if (nextDates) {
          const currentSiklus = latestTask.rutinConfig.siklusKe || 1;
          dueRutinCycles.push({
            bucketId,
            bucketLabel,
            rootId,
            latestTask,
            currentSiklus,
            nextSiklus: currentSiklus + 1,
            nextStartDate: nextDates.startDate,
            nextEndDate: nextDates.endDate,
            reason: completed
              ? `Siklus #${currentSiklus} sudah selesai, siklus #${currentSiklus + 1} siap terbit.`
              : `Tenggat siklus #${currentSiklus} (${formatIsoDateIndo(latestTask.deadline || anchorIso)}) telah terlewati tanpa siklus lanjutan.`,
          });
        }
      }
    });
  });

  // Hari Khusus Checks
  const holidayYears = new Set<string>();
  const byTanggal = new Map<string, HariKhususItem[]>();
  const unmarkedNationalHolidays: HariKhususItem[] = [];

  hariKhususList.forEach((hk) => {
    const yr = hk.tanggal?.slice(0, 4);
    if (yr) holidayYears.add(yr);
    if (!byTanggal.has(hk.tanggal)) byTanggal.set(hk.tanggal, []);
    byTanggal.get(hk.tanggal)!.push(hk);

    if (
      (hk.kategori === 'Hari Besar Nasional' ||
        hk.nama.toLowerCase().includes('hari besar') ||
        hk.nama.toLowerCase().includes('libur nasional')) &&
      !hk.isLibur
    ) {
      unmarkedNationalHolidays.push(hk);
    }
  });

  const duplicateHariKhususGroups: DuplicateHariKhususGroup[] = [];
  byTanggal.forEach((list, tanggal) => {
    if (list.length > 1) {
      duplicateHariKhususGroups.push({ tanggal, items: list });
    }
  });

  const missingHolidayYears: MissingYearHariKhususIssue[] = [];
  Array.from(yearUsageCount.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([yr, sourceCount]) => {
      if (!holidayYears.has(yr)) {
        missingHolidayYears.push({
          year: yr,
          sampleHolidaysCount: getStandardHolidaysForYear(yr).length,
          sourceCount,
        });
      }
    });

  // Empty Master Jenis Non-Proyek
  const nonProjectCountByJenisId = new Map<string, number>();
  allowedKeys.forEach((bucketId) => {
    const tasks = Array.isArray(projectTodos[bucketId])
      ? projectTodos[bucketId]
      : [];
    tasks.forEach((t) => {
      if (!t.task?.trim()) return;
      const jnpId =
        t.jenisNonProyekId ||
        (bucketId.startsWith('non-proj-')
          ? bucketId.replace(/^non-proj-/, '')
          : '');
      if (jnpId) {
        nonProjectCountByJenisId.set(
          jnpId,
          (nonProjectCountByJenisId.get(jnpId) || 0) + 1
        );
      }
    });
  });

  const emptyJenisNonProyekCategories = jenisNonProyekList.filter(
    (j) => (nonProjectCountByJenisId.get(j.id) || 0) === 0
  );

  const todoRutinIssueCount =
    dueRutinCycles.length +
    parentCompletedSyncCandidates.length +
    missingDeadlineTodos.length;

  const calendarIssueCount =
    holidayWeekendScheduledItems.length +
    prerequisiteIssues.length +
    unscheduledPostTasks.length;

  const hariKhususIssueCount =
    missingHolidayYears.length +
    unmarkedNationalHolidays.length +
    duplicateHariKhususGroups.length;

  const jenisNonProyekIssueCount =
    nonProjectMetadataDrifts.length + emptyJenisNonProyekCategories.length;

  const totalIssueCount =
    todoRutinIssueCount +
    calendarIssueCount +
    hariKhususIssueCount +
    jenisNonProyekIssueCount;

  const criticalCount =
    dueRutinCycles.length +
    holidayWeekendScheduledItems.filter((i) => i.conflictType === 'hari_libur')
      .length +
    unmarkedNationalHolidays.length +
    duplicateHariKhususGroups.length;

  const scheduledWorkdayRatioPct =
    totalScheduledActive === 0
      ? 100
      : Math.round((totalScheduledWorkday / totalScheduledActive) * 100);

  const penalty = Math.min(82, criticalCount * 8 + totalIssueCount * 3);
  const healthScorePct = Math.max(18, 100 - penalty);

  return {
    dueRutinCycles,
    parentCompletedSyncCandidates,
    missingDeadlineTodos,
    holidayWeekendScheduledItems,
    prerequisiteIssues,
    unscheduledPostTasks,
    missingHolidayYears,
    unmarkedNationalHolidays,
    duplicateHariKhususGroups,
    nonProjectMetadataDrifts,
    emptyJenisNonProyekCategories,
    todoRutinIssueCount,
    calendarIssueCount,
    hariKhususIssueCount,
    jenisNonProyekIssueCount,
    totalIssueCount,
    criticalCount,
    healthScorePct,
    activeRutinSeriesCount,
    scheduledWorkdayRatioPct,
  };
}

// ============================================================================
// 1-CLICK EXECUTORS
// ============================================================================

export function executeOneClickGenerateDueRutinCycles(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  jenisNonProyekList: JenisNonProyekItem[],
  actorName: string,
  onUpdateAllProjectTodos: (nextMap: Record<string, TodoTaskItem[]>) => void,
  onlyRootId?: string
): { generatedCount: number } {
  const digest = buildTodoCalendarRutinAuditDigest({
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
  });

  const targets = onlyRootId
    ? digest.dueRutinCycles.filter((d) => d.rootId === onlyRootId)
    : digest.dueRutinCycles;

  if (targets.length === 0) return { generatedCount: 0 };

  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };
  let generatedCount = 0;

  targets.forEach((item) => {
    const currentBucket = Array.isArray(nextMap[item.bucketId])
      ? [...nextMap[item.bucketId]]
      : [];
    const generated = generateNextRutinTask(
      item.latestTask,
      item.latestTask.deadline || getEffectiveAnchorIso(item.latestTask.deadline)
    );
    if (!generated) return;
    const adjustedDeadline = findNextWorkdayIso(
      generated.deadline || item.nextEndDate,
      hariKhususList
    );
    const adjustedStart = findNextWorkdayIso(
      generated.scheduledDate || item.nextStartDate,
      hariKhususList
    );
    const finalTask: TodoTaskItem = {
      ...generated,
      deadline: adjustedDeadline,
      scheduledDate: adjustedStart,
      status: 'not_started',
      statusPengerjaan: 'belum_mulai',
      subTasks: (generated.subTasks || []).map((s) => ({
        ...s,
        deadline: adjustedDeadline,
        scheduledDate: adjustedStart,
        status: 'not_started',
        statusPengerjaan: 'belum_mulai',
      })),
    };
    currentBucket.push(finalTask);
    nextMap[item.bucketId] = currentBucket;
    generatedCount += 1;
  });

  if (generatedCount > 0) {
    onUpdateAllProjectTodos(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `RUTIN-${Date.now()}`,
      recordTitle: `${generatedCount} Siklus Tugas Rutin`,
      actionType: 'Tambah',
      field: 'Siklus To-Do Rutin Berikutnya',
      oldValue: 'Siklus sebelumnya berakhir/tertunda',
      newValue: `${generatedCount} siklus lanjutan diterbitkan ke hari kerja`,
      alasan: 'Aksi perbaikan 1-klik deteksi siklus rutin mandek',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { generatedCount };
}

export function executeOneClickSyncParentAndMissingDeadlines(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  jenisNonProyekList: JenisNonProyekItem[],
  actorName: string,
  onUpdateAllProjectTodos: (nextMap: Record<string, TodoTaskItem[]>) => void
): { syncedParents: number; filledDeadlines: number } {
  const digest = buildTodoCalendarRutinAuditDigest({
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
  });

  const parentSyncSet = new Set(
    digest.parentCompletedSyncCandidates.map(
      (p) => `${p.bucketId}::${p.task.id}`
    )
  );
  const missingSuggestionMap = new Map<string, string>();
  digest.missingDeadlineTodos.forEach((m) => {
    missingSuggestionMap.set(
      `${m.bucketId}::${m.taskId}::${m.subTaskId || 'TASK'}`,
      findNextWorkdayIso(m.suggestedDeadlineIso, hariKhususList)
    );
  });

  if (parentSyncSet.size === 0 && missingSuggestionMap.size === 0) {
    return { syncedParents: 0, filledDeadlines: 0 };
  }

  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };
  let syncedParents = 0;
  let filledDeadlines = 0;

  const touchedBuckets = new Set<string>([
    ...digest.parentCompletedSyncCandidates.map((p) => p.bucketId),
    ...digest.missingDeadlineTodos.map((m) => m.bucketId),
  ]);

  touchedBuckets.forEach((bucketId) => {
    const tasks = Array.isArray(nextMap[bucketId]) ? nextMap[bucketId] : [];
    nextMap[bucketId] = tasks.map((task) => {
      let updatedTask = { ...task };
      const parentKey = `${bucketId}::${task.id}`;
      if (parentSyncSet.has(parentKey)) {
        updatedTask = {
          ...updatedTask,
          completed: true,
          status: 'completed',
          statusPengerjaan: 'selesai',
        };
        syncedParents += 1;
      }

      const taskDeadlineKey = `${bucketId}::${task.id}::TASK`;
      const suggestedTaskDeadline = missingSuggestionMap.get(taskDeadlineKey);
      if (suggestedTaskDeadline && !normalizeIso(updatedTask.deadline)) {
        updatedTask.deadline = suggestedTaskDeadline;
        if (!updatedTask.scheduledDate && updatedTask.isPost) {
          updatedTask.scheduledDate = suggestedTaskDeadline;
        }
        filledDeadlines += 1;
      }

      if (Array.isArray(updatedTask.subTasks) && updatedTask.subTasks.length > 0) {
        updatedTask.subTasks = updatedTask.subTasks.map((sub) => {
          const subKey = `${bucketId}::${task.id}::${sub.id}`;
          const suggestedSubDeadline = missingSuggestionMap.get(subKey);
          if (suggestedSubDeadline && !normalizeIso(sub.deadline)) {
            filledDeadlines += 1;
            return {
              ...sub,
              deadline: suggestedSubDeadline,
            };
          }
          return sub;
        });
      }

      return updatedTask;
    });
  });

  if (syncedParents > 0 || filledDeadlines > 0) {
    onUpdateAllProjectTodos(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `SYNC-TODO-${Date.now()}`,
      recordTitle: `${syncedParents} Induk + ${filledDeadlines} Tenggat`,
      actionType: 'Ubah',
      field: 'Sinkronisasi Status Induk & Deadline Kosong',
      oldValue: 'Induk belum selesai / tenggat kosong',
      newValue: `${syncedParents} induk selesai · ${filledDeadlines} tenggat terisi`,
      alasan: 'Aksi perbaikan 1-klik konsistensi To-Do List',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { syncedParents, filledDeadlines };
}

export function executeOneClickShiftHolidayTasks(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  jenisNonProyekList: JenisNonProyekItem[],
  actorName: string,
  onUpdateAllProjectTodos: (nextMap: Record<string, TodoTaskItem[]>) => void,
  onlyIssueId?: string
): { shiftedCount: number } {
  const digest = buildTodoCalendarRutinAuditDigest({
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
  });

  const targets = onlyIssueId
    ? digest.holidayWeekendScheduledItems.filter((i) => i.id === onlyIssueId)
    : digest.holidayWeekendScheduledItems;

  if (targets.length === 0) return { shiftedCount: 0 };

  const shiftMap = new Map<string, string>();
  const touchedBuckets = new Set<string>();
  targets.forEach((item) => {
    shiftMap.set(
      `${item.bucketId}::${item.taskId}::${item.subTaskId || 'TASK'}`,
      item.suggestedWorkdayIso
    );
    touchedBuckets.add(item.bucketId);
  });

  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };
  let shiftedCount = 0;

  touchedBuckets.forEach((bucketId) => {
    const tasks = Array.isArray(nextMap[bucketId]) ? nextMap[bucketId] : [];
    nextMap[bucketId] = tasks.map((task) => {
      let nextTask = { ...task };
      const taskKey = `${bucketId}::${task.id}::TASK`;
      const newTaskWorkday = shiftMap.get(taskKey);
      if (newTaskWorkday) {
        nextTask = {
          ...nextTask,
          deadline: newTaskWorkday,
          scheduledDate: nextTask.scheduledDate ? newTaskWorkday : nextTask.scheduledDate,
        };
        shiftedCount += 1;
      }

      if (Array.isArray(nextTask.subTasks) && nextTask.subTasks.length > 0) {
        nextTask.subTasks = nextTask.subTasks.map((sub) => {
          const subKey = `${bucketId}::${task.id}::${sub.id}`;
          const newSubWorkday = shiftMap.get(subKey);
          if (!newSubWorkday) return sub;
          shiftedCount += 1;
          return {
            ...sub,
            deadline: newSubWorkday,
            scheduledDate: sub.scheduledDate ? newSubWorkday : sub.scheduledDate,
          };
        });
      }

      return nextTask;
    });
  });

  if (shiftedCount > 0) {
    onUpdateAllProjectTodos(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `SHIFT-LIBUR-${Date.now()}`,
      recordTitle: `${shiftedCount} Jadwal To-Do`,
      actionType: 'Ubah',
      field: 'Penjadwalan Ulang Hari Kerja',
      oldValue: 'Jatuh pada Hari Libur / Akhir Pekan',
      newValue: `${shiftedCount} item digeser ke hari kerja efektif berikutnya`,
      alasan: 'Aksi perbaikan 1-klik bentrok Hari Khusus & akhir pekan',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { shiftedCount };
}

export function executeOneClickCleanOrphanPrerequisites(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  jenisNonProyekList: JenisNonProyekItem[],
  actorName: string,
  onUpdateAllProjectTodos: (nextMap: Record<string, TodoTaskItem[]>) => void
): { cleanedCount: number } {
  const digest = buildTodoCalendarRutinAuditDigest({
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
  });

  if (digest.prerequisiteIssues.length === 0) return { cleanedCount: 0 };

  const targetKeys = new Set(
    digest.prerequisiteIssues.map(
      (i) => `${i.bucketId}::${i.taskId}::${i.subTaskId || 'TASK'}`
    )
  );
  const touchedBuckets = new Set(digest.prerequisiteIssues.map((i) => i.bucketId));

  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };
  let cleanedCount = 0;

  touchedBuckets.forEach((bucketId) => {
    const tasks = Array.isArray(nextMap[bucketId]) ? nextMap[bucketId] : [];
    nextMap[bucketId] = tasks.map((task) => {
      let nextTask = { ...task };
      if (targetKeys.has(`${bucketId}::${task.id}::TASK`)) {
        nextTask = {
          ...nextTask,
          dependsOnSubTask: false,
          prerequisiteSubTaskId: undefined,
          prerequisiteSubTaskTitle: undefined,
          prerequisites: [],
          statusPengerjaan:
            nextTask.statusPengerjaan === 'pending'
              ? 'belum_mulai'
              : nextTask.statusPengerjaan,
        };
        cleanedCount += 1;
      }

      if (Array.isArray(nextTask.subTasks) && nextTask.subTasks.length > 0) {
        nextTask.subTasks = nextTask.subTasks.map((sub) => {
          if (!targetKeys.has(`${bucketId}::${task.id}::${sub.id}`)) return sub;
          cleanedCount += 1;
          return {
            ...sub,
            dependsOnSubTask: false,
            prerequisiteSubTaskId: undefined,
            prerequisiteSubTaskTitle: undefined,
            prerequisites: [],
            statusPengerjaan:
              sub.statusPengerjaan === 'pending'
                ? 'belum_mulai'
                : sub.statusPengerjaan,
          };
        });
      }

      return nextTask;
    });
  });

  if (cleanedCount > 0) {
    onUpdateAllProjectTodos(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `PREREQ-${Date.now()}`,
      recordTitle: `${cleanedCount} Ketergantungan Tugas`,
      actionType: 'Ubah',
      field: 'Pembersihan Prasyarat Yatim & Buka Blokir',
      oldValue: 'Prasyarat yatim / status terpenuhi masih terkunci',
      newValue: `${cleanedCount} item dibuka blokirnya & dirapikan`,
      alasan: 'Aksi perbaikan 1-klik integritas prasyarat Kalender',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { cleanedCount };
}

export function executeOneClickScheduleUnscheduledPosts(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  jenisNonProyekList: JenisNonProyekItem[],
  actorName: string,
  onUpdateAllProjectTodos: (nextMap: Record<string, TodoTaskItem[]>) => void
): { scheduledCount: number } {
  const digest = buildTodoCalendarRutinAuditDigest({
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
  });

  if (digest.unscheduledPostTasks.length === 0) return { scheduledCount: 0 };

  const targetByKey = new Map<string, string>();
  const touchedBuckets = new Set<string>();
  digest.unscheduledPostTasks.forEach((p) => {
    targetByKey.set(`${p.bucketId}::${p.task.id}`, p.suggestedDateIso);
    touchedBuckets.add(p.bucketId);
  });

  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };
  let scheduledCount = 0;

  touchedBuckets.forEach((bucketId) => {
    const tasks = Array.isArray(nextMap[bucketId]) ? nextMap[bucketId] : [];
    nextMap[bucketId] = tasks.map((task) => {
      const targetDate = targetByKey.get(`${bucketId}::${task.id}`);
      if (!targetDate) return task;
      scheduledCount += 1;
      return {
        ...task,
        deadline: targetDate,
        scheduledDate: targetDate,
        subTasks: (task.subTasks || []).map((s) =>
          normalizeIso(s.deadline) || normalizeIso(s.scheduledDate)
            ? s
            : { ...s, deadline: targetDate, scheduledDate: targetDate }
        ),
      };
    });
  });

  if (scheduledCount > 0) {
    onUpdateAllProjectTodos(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `POST-SCHED-${Date.now()}`,
      recordTitle: `${scheduledCount} Tugas Post Media`,
      actionType: 'Ubah',
      field: 'Penjadwalan Tugas Post',
      oldValue: 'Belum memiliki tanggal posting',
      newValue: `${scheduledCount} tugas post dijadwalkan di hari kerja`,
      alasan: 'Aksi perbaikan 1-klik tugas Post belum terjadwal',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { scheduledCount };
}

export function executeOneClickSeedMissingYearHariKhusus(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  jenisNonProyekList: JenisNonProyekItem[],
  actorName: string,
  onBulkSaveHariKhusus: (updated: HariKhususItem[]) => void
): { addedCount: number; yearsAdded: string[] } {
  const digest = buildTodoCalendarRutinAuditDigest({
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
  });

  if (digest.missingHolidayYears.length === 0) {
    return { addedCount: 0, yearsAdded: [] };
  }

  const existingDates = new Set(hariKhususList.map((h) => h.tanggal));
  const additions: HariKhususItem[] = [];
  const yearsAdded: string[] = [];

  digest.missingHolidayYears.forEach((yrInfo) => {
    const seeded = getStandardHolidaysForYear(yrInfo.year).filter(
      (item) => !existingDates.has(item.tanggal)
    );
    if (seeded.length > 0) {
      seeded.forEach((s) => {
        existingDates.add(s.tanggal);
        additions.push(s);
      });
      yearsAdded.push(yrInfo.year);
    }
  });

  if (additions.length > 0) {
    const nextList = [...hariKhususList, ...additions].sort((a, b) =>
      a.tanggal.localeCompare(b.tanggal)
    );
    onBulkSaveHariKhusus(nextList);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `HK-YEAR-${Date.now()}`,
      recordTitle: `${additions.length} Hari Besar (${yearsAdded.join(', ')})`,
      actionType: 'Tambah',
      field: 'Master Hari Khusus Tahunan',
      oldValue: `Tahun ${yearsAdded.join(', ')} kosong`,
      newValue: `${additions.length} hari besar nasional ditambahkan`,
      alasan: 'Aksi perbaikan 1-klik kelengkapan tahun Hari Khusus',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { addedCount: additions.length, yearsAdded };
}

export function executeOneClickNormalizeHariKhususDuplicatesAndLibur(
  hariKhususList: HariKhususItem[],
  actorName: string,
  onBulkSaveHariKhusus: (updated: HariKhususItem[]) => void
): { fixedLiburCount: number; mergedDuplicatesCount: number } {
  let fixedLiburCount = 0;
  let mergedDuplicatesCount = 0;

  const byDate = new Map<string, HariKhususItem>();
  hariKhususList.forEach((item) => {
    const shouldLibur =
      item.isLibur ||
      item.kategori === 'Hari Besar Nasional' ||
      item.nama.toLowerCase().includes('hari besar') ||
      item.nama.toLowerCase().includes('libur nasional');

    if (shouldLibur && !item.isLibur) {
      fixedLiburCount += 1;
    }

    const normalizedItem: HariKhususItem = {
      ...item,
      isLibur: shouldLibur,
    };

    const existing = byDate.get(normalizedItem.tanggal);
    if (!existing) {
      byDate.set(normalizedItem.tanggal, normalizedItem);
    } else {
      mergedDuplicatesCount += 1;
      const mergedName = existing.nama.includes(normalizedItem.nama)
        ? existing.nama
        : `${existing.nama} / ${normalizedItem.nama}`;
      byDate.set(normalizedItem.tanggal, {
        ...existing,
        nama: mergedName,
        isLibur: existing.isLibur || normalizedItem.isLibur,
        keterangan: [existing.keterangan, normalizedItem.keterangan]
          .filter(Boolean)
          .join(' · '),
      });
    }
  });

  if (fixedLiburCount > 0 || mergedDuplicatesCount > 0) {
    const nextList = Array.from(byDate.values()).sort((a, b) =>
      a.tanggal.localeCompare(b.tanggal)
    );
    onBulkSaveHariKhusus(nextList);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `HK-NORM-${Date.now()}`,
      recordTitle: `${fixedLiburCount} Status Libur · ${mergedDuplicatesCount} Duplikat`,
      actionType: 'Ubah',
      field: 'Normalisasi Hari Khusus & Tanggal Merah',
      oldValue: 'Hari Besar non-libur / tanggal duplikat',
      newValue: `${fixedLiburCount} libur aktif, ${mergedDuplicatesCount} tanggal digabung`,
      alasan: 'Aksi perbaikan 1-klik konsistensi Master Hari Khusus',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { fixedLiburCount, mergedDuplicatesCount };
}

export function executeOneClickAlignNonProjectCategories(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  jenisNonProyekList: JenisNonProyekItem[],
  actorName: string,
  onUpdateAllProjectTodos: (nextMap: Record<string, TodoTaskItem[]>) => void
): { alignedCount: number } {
  const digest = buildTodoCalendarRutinAuditDigest({
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
  });

  if (digest.nonProjectMetadataDrifts.length === 0) return { alignedCount: 0 };

  const driftByKey = new Map<string, JenisNonProyekItem>();
  const touchedBuckets = new Set<string>();
  digest.nonProjectMetadataDrifts.forEach((d) => {
    driftByKey.set(
      `${d.bucketId}::${d.taskId}::${d.subTaskId || 'TASK'}`,
      d.masterItem
    );
    touchedBuckets.add(d.bucketId);
  });

  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };
  let alignedCount = 0;

  touchedBuckets.forEach((bucketId) => {
    const tasks = Array.isArray(nextMap[bucketId]) ? nextMap[bucketId] : [];
    nextMap[bucketId] = tasks.map((task) => {
      let nextTask = { ...task };
      const masterTask = driftByKey.get(`${bucketId}::${task.id}::TASK`);
      if (masterTask) {
        nextTask = {
          ...nextTask,
          isNonProyek: true,
          jenisNonProyekId: masterTask.id,
          jenisNonProyekNama: masterTask.nama,
          warnaKartu: masterTask.warnaKartu,
        };
        alignedCount += 1;
      }

      if (Array.isArray(nextTask.subTasks) && nextTask.subTasks.length > 0) {
        nextTask.subTasks = nextTask.subTasks.map((sub) => {
          const masterSub = driftByKey.get(`${bucketId}::${task.id}::${sub.id}`);
          if (!masterSub) return sub;
          alignedCount += 1;
          return {
            ...sub,
            isNonProyek: true,
            jenisNonProyekId: masterSub.id,
            jenisNonProyekNama: masterSub.nama,
            warnaKartu: masterSub.warnaKartu,
          };
        });
      }

      return nextTask;
    });
  });

  if (alignedCount > 0) {
    onUpdateAllProjectTodos(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `JNP-ALIGN-${Date.now()}`,
      recordTitle: `${alignedCount} Kartu Tugas Non-Proyek`,
      actionType: 'Ubah',
      field: 'Penyelarasan Label & Warna Jenis Non-Proyek',
      oldValue: 'Label / warna kartu tidak sinkron dengan Master',
      newValue: `${alignedCount} tugas & sub-task selaras Master`,
      alasan: 'Aksi perbaikan 1-klik keselarasan Master Jenis Non-Proyek',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { alignedCount };
}

export function executeOneClickSeedEmptyNonProjectDrafts(
  projects: ProjectItem[],
  projectTodos: Record<string, TodoTaskItem[]>,
  hariKhususList: HariKhususItem[],
  jenisNonProyekList: JenisNonProyekItem[],
  actorName: string,
  onUpdateAllProjectTodos: (nextMap: Record<string, TodoTaskItem[]>) => void
): { seededCategoriesCount: number } {
  const digest = buildTodoCalendarRutinAuditDigest({
    projects,
    projectTodos,
    hariKhususList,
    jenisNonProyekList,
  });

  if (digest.emptyJenisNonProyekCategories.length === 0) {
    return { seededCategoriesCount: 0 };
  }

  const nextMap: Record<string, TodoTaskItem[]> = { ...projectTodos };
  const targetIso = findNextWorkdayIso(
    toLocalIsoDate(new Date()),
    hariKhususList
  );
  let seededCategoriesCount = 0;

  digest.emptyJenisNonProyekCategories.forEach((cat, idx) => {
    const bucketId = `non-proj-${cat.id}`;
    const existing = Array.isArray(nextMap[bucketId]) ? nextMap[bucketId] : [];
    const newTask: TodoTaskItem = {
      id: `task-np-seed-${cat.id}-${Date.now()}-${idx}`,
      task: `Koordinasi & Pelaksanaan ${cat.nama}`,
      deadline: targetIso,
      scheduledDate: targetIso,
      deskripsi:
        cat.keterangan || `Tugas operasional awal kategori ${cat.nama}.`,
      completed: false,
      status: 'not_started',
      statusPengerjaan: 'belum_mulai',
      isNonProyek: true,
      jenisNonProyekId: cat.id,
      jenisNonProyekNama: cat.nama,
      warnaKartu: cat.warnaKartu,
      divisi: 'ALL',
      subTasks: [
        {
          id: `sub-np-seed-${cat.id}-${Date.now()}-${idx}`,
          title: `Persiapan daftar kerja ${cat.nama}`,
          deadline: targetIso,
          scheduledDate: targetIso,
          completed: false,
          status: 'not_started',
          statusPengerjaan: 'belum_mulai',
          isNonProyek: true,
          jenisNonProyekId: cat.id,
          jenisNonProyekNama: cat.nama,
          warnaKartu: cat.warnaKartu,
          divisi: 'ALL',
        },
      ],
    };
    nextMap[bucketId] = [...existing, newTask];
    seededCategoriesCount += 1;
  });

  if (seededCategoriesCount > 0) {
    onUpdateAllProjectTodos(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `JNP-SEED-${Date.now()}`,
      recordTitle: `${seededCategoriesCount} Kategori Jenis Non-Proyek`,
      actionType: 'Tambah',
      field: 'Draf Tugas Non-Proyek Awal',
      oldValue: 'Kategori tanpa kartu tugas aktif',
      newValue: `${seededCategoriesCount} draf tugas operasional awal dibuat`,
      alasan: 'Aksi perbaikan 1-klik pengisian kategori Non-Proyek kosong',
      author: actorName,
    });
    emitTodoCalendarAuditUpdated();
  }

  return { seededCategoriesCount };
}
