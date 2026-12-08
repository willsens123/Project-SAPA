import { CoaAccount } from '../accountingData';
import { autoCreateCoaForJenisProyek } from '../jenisProyekCoaHelper';
import { SapaTimelineTask } from '../timelineProyekSapaData';
import {
  JenisProyekItem,
  JenisProyekTemplateTask,
  ProjectItem,
  TodoTaskItem,
} from '../types';
import { dispatchAuditEvent } from './auditEventBus';
import { formatIsoDateIndo, parseFinancialDateToIso } from './financialDateFilter';
import {
  areAllProjectSubTasksCompleted,
  getProjectSubTaskProgress,
  isNonProjectTodoId,
} from './projectCompletionHelper';
import {
  SEED_REFERENCE_DATE_ISO,
  diffDaysBetweenIso,
  resolveProjectDeadlineIso,
  toLocalIsoDate,
} from './projectDeadlineUtils';

export const PROJECT_GOVERNANCE_UPDATED_EVENT =
  'yppln-project-governance-updated';

export function emitProjectGovernanceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PROJECT_GOVERNANCE_UPDATED_EVENT));
  }
}

const MONTH_NAME_REGEX_SOURCE =
  '(?:jan(?:uari|uary)?|feb(?:ruari|ruary)?|mar(?:et|ch)?|apr(?:il)?|mei|may|jun(?:i|e)?|jul(?:i|y)?|agu(?:stus)?|agt|aug(?:ust)?|sep(?:tember)?|okt(?:ober)?|oct(?:ober)?|nov(?:ember)?|des(?:ember)?|dec(?:ember)?)';

export interface ParsedProjectRange {
  startIso: string | null;
  endIso: string | null;
}

/**
 * Mengurai string rentang tanggal proyek SAPA (mis. "12 - 13 Nov 2021",
 * "21 Okt - 12 Nov 2021", "26 Okt 2021 - 1 Jan 2022", atau tanggal tunggal "15 Nov 2021").
 */
export function parseProjectDateRangeString(raw?: string): ParsedProjectRange {
  if (!raw) return { startIso: null, endIso: null };
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '-') return { startIso: null, endIso: null };

  // Single ISO date
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) {
    const iso = parseFinancialDateToIso(trimmed);
    return { startIso: iso, endIso: iso };
  }

  // Split by " - ", " s/d ", " – ", " — "
  const parts = trimmed
    .split(/\s+[-–—]\s+|\s+s\/d\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length >= 2) {
    const startRaw = parts[0];
    const endRaw = parts[parts.length - 1];
    const endIso = parseFinancialDateToIso(endRaw);

    let startIso = parseFinancialDateToIso(startRaw);

    // Handle "12 - 13 Nov 2021" (startRaw is only day number)
    if (!startIso && /^\d{1,2}$/.test(startRaw) && endIso) {
      const [ey, em] = endIso.split('-');
      const dayNum = Math.max(1, Math.min(31, parseInt(startRaw, 10)));
      startIso = `${ey}-${em}-${String(dayNum).padStart(2, '0')}`;
    }

    // Handle "21 Okt - 12 Nov 2021" (startRaw has day+month but no year)
    if (startIso && endIso && !/\d{4}/.test(startRaw)) {
      const endYear = parseInt(endIso.slice(0, 4), 10);
      const startMonth = parseInt(startIso.slice(5, 7), 10);
      const endMonth = parseInt(endIso.slice(5, 7), 10);
      const inferredYear = startMonth > endMonth ? endYear - 1 : endYear;
      startIso = `${inferredYear}${startIso.slice(4)}`;
    }

    return {
      startIso: startIso || endIso,
      endIso: endIso || startIso,
    };
  }

  // Compact hyphen range: "12-13 Nov 2021"
  const compactMatch = trimmed.match(
    new RegExp(
      `^(\\d{1,2})\\s*[-–]\\s*(\\d{1,2}\\s+${MONTH_NAME_REGEX_SOURCE}(?:\\s+(?:19|20)\\d{2})?)$`,
      'i'
    )
  );
  if (compactMatch) {
    const endIso = parseFinancialDateToIso(compactMatch[2]);
    if (endIso) {
      const dayNum = Math.max(1, Math.min(31, parseInt(compactMatch[1], 10)));
      return {
        startIso: `${endIso.slice(0, 8)}${String(dayNum).padStart(2, '0')}`,
        endIso,
      };
    }
  }

  const singleIso = parseFinancialDateToIso(trimmed);
  return { startIso: singleIso, endIso: singleIso };
}

function normalizeStatus(status?: string): string {
  return (status || '').trim().toLowerCase();
}

export function isProjectStatusDone(status?: string): boolean {
  const s = normalizeStatus(status);
  return s === 'done' || s === 'completed' || s.includes('selesai');
}

export function isProjectStatusWaiting(status?: string): boolean {
  const s = normalizeStatus(status);
  return s.includes('waiting') || s.includes('pending');
}

export function isProjectStatusOngoing(status?: string): boolean {
  return !isProjectStatusDone(status) && !isProjectStatusWaiting(status);
}

function isTaskCompleted(task: TodoTaskItem): boolean {
  if (task.completed === true) return true;
  if (task.status === 'completed' || task.statusPengerjaan === 'selesai') return true;
  if (Array.isArray(task.subTasks) && task.subTasks.length > 0) {
    return areAllProjectSubTasksCompleted([task]);
  }
  return false;
}

export function resolveGovernanceAnchorIso(projects: ProjectItem[]): string {
  const todayIso = toLocalIsoDate(new Date());
  const currentYear = todayIso.slice(0, 4);
  const allDates: string[] = [];

  projects.forEach((p) => {
    const d = resolveProjectDeadlineIso(p);
    if (d) allDates.push(d);
  });

  if (allDates.some((d) => d.startsWith(currentYear))) {
    return todayIso;
  }
  if (allDates.some((d) => d.startsWith('2021-'))) {
    return SEED_REFERENCE_DATE_ISO;
  }
  return todayIso;
}

function getReferenceIsoForDate(dateIso: string, defaultAnchor: string): string {
  if (dateIso.startsWith('2021-') || dateIso.startsWith('2022-') || dateIso.startsWith('2020-')) {
    return SEED_REFERENCE_DATE_ISO;
  }
  return defaultAnchor;
}

export function isDonationRelatedJenis(item: JenisProyekItem): boolean {
  const hay = `${item.jenisKegiatan || ''} ${item.keterangan || ''}`.toLowerCase();
  return (
    hay.includes('donasi') ||
    hay.includes('patron') ||
    hay.includes('dana') ||
    hay.includes('beasiswa')
  );
}

function getDefaultTemplatesForJenisName(name: string): JenisProyekTemplateTask[] {
  const lower = name.trim().toLowerCase();
  const basePrefix = `tpl-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 5)}`;

  if (lower.includes('retreat')) {
    return [
      {
        id: `${basePrefix}-1`,
        task: 'Survei & Konfirmasi Lokasi Retreat',
        deskripsi: 'Pengecekan akomodasi, ruang meditasi, dan konsumsi peserta',
      },
      {
        id: `${basePrefix}-2`,
        task: 'Pembukaan Pendaftaran & Seleksi Peserta',
        deskripsi: 'Verifikasi formulir peserta, kamar, dan kebutuhan khusus',
      },
      {
        id: `${basePrefix}-3`,
        task: 'Koordinasi Guru Pembimbing & Jadwal Sesi',
        deskripsi: 'Finalisasi rundown sesi praktik dan materi ajar',
      },
      {
        id: `${basePrefix}-4`,
        task: 'Pelaksanaan Retreat, Dokumentasi & Laporan Akhir',
        deskripsi: 'Monitoring jalannya retreat hingga rekap evaluasi peserta',
      },
    ];
  }

  if (lower.includes('festival') || lower.includes('pameran')) {
    return [
      {
        id: `${basePrefix}-1`,
        task: 'Kurasi Katalog Buku & Penataan Booth Festival',
        deskripsi: 'Penentuan tema pameran, daftar buku unggulan, dan layout',
      },
      {
        id: `${basePrefix}-2`,
        task: 'Koordinasi Venue, Perizinan & Logistik Pengiriman',
        deskripsi: 'Pengiriman stok buku, rak display, dan materi cetak',
      },
      {
        id: `${basePrefix}-3`,
        task: 'Jadwal Piket Tim, Kasir & Aktivitas Pengunjung',
        deskripsi: 'Pembagian shift CS, relawan, dan program promo lokasi',
      },
      {
        id: `${basePrefix}-4`,
        task: 'Rekap Penjualan, Stok Retur & Evaluasi Festival',
        deskripsi: 'Audit transaksi S-SALUR, sisa stok buku, dan dokumentasi',
      },
    ];
  }

  if (lower.includes('webinar') || lower.includes('dialog') || lower.includes('event')) {
    return [
      {
        id: `${basePrefix}-1`,
        task: 'Penetapan Konsep Acara & Konfirmasi Narasumber',
        deskripsi: 'Koordinasi tema, TOR acara, dan jadwal pembicara',
      },
      {
        id: `${basePrefix}-2`,
        task: 'Desain Materi Publikasi & Kanal Pendaftaran',
        deskripsi: 'Poster publikasi, link registrasi peserta, dan broadcast',
      },
      {
        id: `${basePrefix}-3`,
        task: 'Gladi Bersih & Kesiapan Teknis Siaran',
        deskripsi: 'Uji audio-visual, Zoom/YouTube Live, dan materi presentasi',
      },
      {
        id: `${basePrefix}-4`,
        task: 'Pelaksanaan Acara, Survei Peserta & Arsip Laporan',
        deskripsi: 'Dokumentasi rekaman, rangkuman tanya jawab, dan laporan akhir',
      },
    ];
  }

  return [
    {
      id: `${basePrefix}-1`,
      task: `Persiapan & Koordinasi Tim (${name})`,
      deskripsi: 'Pembagian peran panitia, target kegiatan, dan anggaran awal',
    },
    {
      id: `${basePrefix}-2`,
      task: `Penyiapan Materi, Sarana & Publikasi (${name})`,
      deskripsi: 'Kelengkapan bahan ajar/buku, lokasi, dan informasi peserta',
    },
    {
      id: `${basePrefix}-3`,
      task: `Pelaksanaan Kegiatan Utama (${name})`,
      deskripsi: 'Eksekusi acara sesuai jadwal SAPA serta pencatatan kehadiran',
    },
    {
      id: `${basePrefix}-4`,
      task: `Evaluasi, Dokumentasi & Pelaporan (${name})`,
      deskripsi: 'Penyusunan laporan kegiatan, foto dokumentasi, dan penutupan kas',
    },
  ];
}

export interface TimelineConflictPair {
  id: string;
  picName: string;
  year: number;
  taskA: SapaTimelineTask;
  taskB: SapaTimelineTask;
  overlapWeeks: number;
}

export interface ProjectAuditEntry {
  project: ProjectItem;
  deadlineIso: string | null;
  deadlineDisplay: string;
  daysRemaining: number | null;
  todoTotal: number;
  todoCompleted: number;
  todoPct: number;
  hasMissingTodos: boolean;
  hasMissingStructuredDates: boolean;
  isReadyToComplete: boolean;
  isOverdueOngoing: boolean;
  isWaitingReadyToStart: boolean;
  isMissingReportDocs: boolean;
}

export interface ProjectReportReadinessDigest {
  project: ProjectItem;
  todoTotal: number;
  todoCompleted: number;
  todoPct: number;
  timelineTotal: number;
  timelineCompleted: number;
  timelineDivisionMismatchCount: number;
  hasStructuredDates: boolean;
  hasJenisRegistered: boolean;
  hasLinkLaporan: boolean;
  hasLinkFoto: boolean;
  hasCatatanEvaluasi: boolean;
  readinessScorePct: number;
  blockers: string[];
  canOneClickCloseToDone: boolean;
  canOneClickSyncTimeline: boolean;
  canOneClickSeedTodos: boolean;
  canOneClickRegisterJenis: boolean;
}

export interface ProjectGovernanceAuditDigest {
  anchorIso: string;
  // Project SAPA metrics
  totalProjects: number;
  ongoingCount: number;
  waitingCount: number;
  doneCount: number;
  readyToCompleteProjects: ProjectAuditEntry[];
  overdueOngoingProjects: ProjectAuditEntry[];
  waitingReadyProjects: ProjectAuditEntry[];
  projectsMissingTodos: ProjectAuditEntry[];
  projectsMissingStructuredDates: ProjectAuditEntry[];
  doneProjectsMissingReportDocs: ProjectAuditEntry[];
  // Timeline metrics
  totalTimelineTasks: number;
  unscheduledTimelineTasks: SapaTimelineTask[];
  autoSchedulableTasks: SapaTimelineTask[];
  staleTasksForDoneProjects: SapaTimelineTask[];
  divisionMismatchTasks: Array<{
    task: SapaTimelineTask;
    expectedDivisi: string;
  }>;
  delayedTimelineTasks: SapaTimelineTask[];
  picConflictPairs: TimelineConflictPair[];
  ongoingProjectsWithoutTimeline: ProjectItem[];
  // Jenis Proyek metrics
  totalJenisProyek: number;
  unregisteredJenisProyekNames: string[];
  jenisProyekMissingTemplates: JenisProyekItem[];
  donationJenisMissingCoa: JenisProyekItem[];
  // Aggregate summary
  projectIssueCount: number;
  timelineIssueCount: number;
  jenisProyekIssueCount: number;
  totalIssueCount: number;
  criticalCount: number;
  attentionCount: number;
  healthScorePct: number;
}

function getTaskWeekRange(task: SapaTimelineTask): { start: number; end: number } {
  const start = task.startMonth * 4 + (task.startWeek - 1);
  const end = start + Math.max(1, task.durationWeeks) - 1;
  return { start, end };
}

export function buildProjectGovernanceAuditDigest(input: {
  projects: ProjectItem[];
  todoTasks: Record<string, TodoTaskItem[]>;
  timelineTasks: SapaTimelineTask[];
  jenisProyekList: JenisProyekItem[];
}): ProjectGovernanceAuditDigest {
  const { projects, todoTasks, timelineTasks, jenisProyekList } = input;
  const anchorIso = resolveGovernanceAnchorIso(projects);

  const projectById = new Map<string, ProjectItem>();
  projects.forEach((p) => projectById.set(p.id, p));

  const jenisMap = new Map<string, JenisProyekItem>();
  jenisProyekList.forEach((jp) => {
    jenisMap.set(jp.jenisKegiatan.trim().toLowerCase(), jp);
  });

  let ongoingCount = 0;
  let waitingCount = 0;
  let doneCount = 0;

  const readyToCompleteProjects: ProjectAuditEntry[] = [];
  const overdueOngoingProjects: ProjectAuditEntry[] = [];
  const waitingReadyProjects: ProjectAuditEntry[] = [];
  const projectsMissingTodos: ProjectAuditEntry[] = [];
  const projectsMissingStructuredDates: ProjectAuditEntry[] = [];
  const doneProjectsMissingReportDocs: ProjectAuditEntry[] = [];

  projects.forEach((proj) => {
    const isDone = isProjectStatusDone(proj.status);
    const isWaiting = isProjectStatusWaiting(proj.status);
    const isOngoing = !isDone && !isWaiting;

    if (isDone) doneCount += 1;
    else if (isWaiting) waitingCount += 1;
    else ongoingCount += 1;

    const tasks = Array.isArray(todoTasks[proj.id]) ? todoTasks[proj.id] : [];
    const todoTotal = tasks.length;
    const todoCompleted = tasks.filter(isTaskCompleted).length;
    const todoPct = todoTotal > 0 ? Math.round((todoCompleted / todoTotal) * 100) : 0;

    const deadlineIso = resolveProjectDeadlineIso(proj);
    const refIso = deadlineIso
      ? getReferenceIsoForDate(deadlineIso, anchorIso)
      : anchorIso;
    const daysRemaining = deadlineIso ? diffDaysBetweenIso(deadlineIso, refIso) : null;

    const parsedExec = parseProjectDateRangeString(proj.tanggal);
    const parsedPrep = parseProjectDateRangeString(proj.dateRangePersiapan);

    const hasMissingStructuredDates =
      (!proj.tanggalStart || !proj.tanggalEnd) &&
      Boolean(parsedExec.startIso && parsedExec.endIso);

    const hasMissingTodos = !isDone && todoTotal === 0;

    const allTodosDone = todoTotal > 0 && todoCompleted === todoTotal;
    const isPastEnd = daysRemaining !== null && daysRemaining < 0;

    const isReadyToComplete =
      isOngoing && (allTodosDone || (isPastEnd && todoTotal === 0));
    const isOverdueOngoing =
      isOngoing && isPastEnd && !allTodosDone;

    let isWaitingReadyToStart = false;
    if (isWaiting) {
      const prepStartIso =
        parseFinancialDateToIso(proj.persiapanStart) ||
        parsedPrep.startIso ||
        parseFinancialDateToIso(proj.tanggalStart) ||
        parsedExec.startIso;
      if (prepStartIso) {
        const startRef = getReferenceIsoForDate(prepStartIso, anchorIso);
        const daysToStart = diffDaysBetweenIso(prepStartIso, startRef);
        if (daysToStart <= 14) {
          isWaitingReadyToStart = true;
        }
      } else {
        isWaitingReadyToStart = true;
      }
    }

    const isMissingReportDocs =
      isDone &&
      !proj.linkLaporan?.trim() &&
      (!proj.catatan || proj.catatan.trim() === '-' || !proj.catatan.trim());

    const entry: ProjectAuditEntry = {
      project: proj,
      deadlineIso,
      deadlineDisplay: deadlineIso ? formatIsoDateIndo(deadlineIso) : proj.tanggal || '-',
      daysRemaining,
      todoTotal,
      todoCompleted,
      todoPct,
      hasMissingTodos,
      hasMissingStructuredDates,
      isReadyToComplete,
      isOverdueOngoing,
      isWaitingReadyToStart,
      isMissingReportDocs,
    };

    if (isReadyToComplete) readyToCompleteProjects.push(entry);
    if (isOverdueOngoing) overdueOngoingProjects.push(entry);
    if (isWaitingReadyToStart) waitingReadyProjects.push(entry);
    if (hasMissingTodos) projectsMissingTodos.push(entry);
    if (hasMissingStructuredDates) projectsMissingStructuredDates.push(entry);
    if (isMissingReportDocs) doneProjectsMissingReportDocs.push(entry);
  });

  // 2. Audit Timeline Proyek SAPA
  const unscheduledTimelineTasks: SapaTimelineTask[] = [];
  const autoSchedulableTasks: SapaTimelineTask[] = [];
  const staleTasksForDoneProjects: SapaTimelineTask[] = [];
  const divisionMismatchTasks: Array<{
    task: SapaTimelineTask;
    expectedDivisi: string;
  }> = [];
  const delayedTimelineTasks: SapaTimelineTask[] = [];
  const projectIdsWithTimeline = new Set<string>();

  timelineTasks.forEach((task) => {
    if (task.projectId) {
      projectIdsWithTimeline.add(task.projectId);
    }

    const parent = projectById.get(task.projectId);
    if (!task.isScheduled) {
      unscheduledTimelineTasks.push(task);
      if (parent && !isProjectStatusDone(parent.status)) {
        const parsed = parseProjectDateRangeString(parent.tanggal);
        if (parsed.startIso || parent.tanggalStart) {
          autoSchedulableTasks.push(task);
        }
      }
    }

    if (parent && isProjectStatusDone(parent.status) && !task.completed) {
      staleTasksForDoneProjects.push(task);
    }

    if (parent && parent.divisi) {
      const parentDiv = parent.divisi.trim().toUpperCase();
      const taskDiv = (task.divisi || '').trim().toUpperCase();
      if (parentDiv && taskDiv && parentDiv !== taskDiv) {
        divisionMismatchTasks.push({ task, expectedDivisi: parent.divisi });
      }
    }

    if (
      task.isScheduled &&
      task.realDurationWeeks !== undefined &&
      task.realDurationWeeks > task.durationWeeks
    ) {
      delayedTimelineTasks.push(task);
    }
  });

  // Check PIC overlaps on scheduled tasks within the same year
  const picConflictPairs: TimelineConflictPair[] = [];
  const scheduled = timelineTasks.filter((t) => t.isScheduled && !t.completed);
  for (let i = 0; i < scheduled.length; i += 1) {
    const a = scheduled[i];
    const picA = (a.picName || a.idKaryawanAssignJob || '').trim().toLowerCase();
    if (!picA) continue;
    const rangeA = getTaskWeekRange(a);

    for (let j = i + 1; j < scheduled.length; j += 1) {
      const b = scheduled[j];
      if (a.year !== b.year) continue;
      if (a.projectId === b.projectId) continue;
      const picB = (b.picName || b.idKaryawanAssignJob || '').trim().toLowerCase();
      if (!picB || picA !== picB) continue;

      const rangeB = getTaskWeekRange(b);
      const overlapStart = Math.max(rangeA.start, rangeB.start);
      const overlapEnd = Math.min(rangeA.end, rangeB.end);
      if (overlapStart <= overlapEnd) {
        picConflictPairs.push({
          id: `${a.id}-${b.id}`,
          picName: a.picName || b.picName || 'PIC',
          year: a.year,
          taskA: a,
          taskB: b,
          overlapWeeks: overlapEnd - overlapStart + 1,
        });
      }
    }
  }

  const ongoingProjectsWithoutTimeline = projects.filter(
    (p) => isProjectStatusOngoing(p.status) && !projectIdsWithTimeline.has(p.id)
  );

  // 3. Audit Master Jenis Proyek
  const unregisteredSeen = new Set<string>();
  const unregisteredJenisProyekNames: string[] = [];
  projects.forEach((p) => {
    const rawName = (p.jenisProyek || '').trim();
    if (!rawName || rawName === '-') return;
    const key = rawName.toLowerCase();
    if (!jenisMap.has(key) && !unregisteredSeen.has(key)) {
      unregisteredSeen.add(key);
      unregisteredJenisProyekNames.push(rawName);
    }
  });

  const jenisProyekMissingTemplates = jenisProyekList.filter(
    (jp) => !jp.templateTodoList || jp.templateTodoList.length === 0
  );

  const donationJenisMissingCoa = jenisProyekList.filter(
    (jp) => isDonationRelatedJenis(jp) && (!jp.isCoa || !jp.coaCode)
  );

  const projectIssueCount =
    readyToCompleteProjects.length +
    overdueOngoingProjects.length +
    waitingReadyProjects.length +
    projectsMissingTodos.length +
    projectsMissingStructuredDates.length +
    doneProjectsMissingReportDocs.length;

  const timelineIssueCount =
    autoSchedulableTasks.length +
    staleTasksForDoneProjects.length +
    divisionMismatchTasks.length +
    ongoingProjectsWithoutTimeline.length +
    delayedTimelineTasks.length +
    picConflictPairs.length;

  const jenisProyekIssueCount =
    unregisteredJenisProyekNames.length +
    jenisProyekMissingTemplates.length +
    donationJenisMissingCoa.length;

  const totalIssueCount =
    projectIssueCount + timelineIssueCount + jenisProyekIssueCount;

  const criticalCount =
    overdueOngoingProjects.length +
    staleTasksForDoneProjects.length +
    unregisteredJenisProyekNames.length +
    picConflictPairs.length;

  const attentionCount = Math.max(0, totalIssueCount - criticalCount);

  const denominator = Math.max(1, projects.length * 3 + jenisProyekList.length + timelineTasks.length);
  const rawPenalty = criticalCount * 3 + attentionCount;
  const healthScorePct = Math.max(
    35,
    Math.min(100, Math.round(100 - (rawPenalty / denominator) * 100))
  );

  return {
    anchorIso,
    totalProjects: projects.length,
    ongoingCount,
    waitingCount,
    doneCount,
    readyToCompleteProjects,
    overdueOngoingProjects,
    waitingReadyProjects,
    projectsMissingTodos,
    projectsMissingStructuredDates,
    doneProjectsMissingReportDocs,
    totalTimelineTasks: timelineTasks.length,
    unscheduledTimelineTasks,
    autoSchedulableTasks,
    staleTasksForDoneProjects,
    divisionMismatchTasks,
    delayedTimelineTasks,
    picConflictPairs,
    ongoingProjectsWithoutTimeline,
    totalJenisProyek: jenisProyekList.length,
    unregisteredJenisProyekNames,
    jenisProyekMissingTemplates,
    donationJenisMissingCoa,
    projectIssueCount,
    timelineIssueCount,
    jenisProyekIssueCount,
    totalIssueCount,
    criticalCount,
    attentionCount,
    healthScorePct,
  };
}

export function evaluateProjectReportReadiness(input: {
  project: ProjectItem;
  todoTasks: Record<string, TodoTaskItem[]>;
  timelineTasks: SapaTimelineTask[];
  jenisProyekList: JenisProyekItem[];
}): ProjectReportReadinessDigest {
  const { project, todoTasks, timelineTasks, jenisProyekList } = input;
  const tasks = Array.isArray(todoTasks[project.id]) ? todoTasks[project.id] : [];
  const todoTotal = tasks.length;
  const todoCompleted = tasks.filter(isTaskCompleted).length;
  const todoPct = todoTotal > 0 ? Math.round((todoCompleted / todoTotal) * 100) : 0;

  const projTimeline = timelineTasks.filter((t) => t.projectId === project.id);
  const timelineTotal = projTimeline.length;
  const timelineCompleted = projTimeline.filter((t) => Boolean(t.completed)).length;
  const timelineDivisionMismatchCount = projTimeline.filter(
    (t) =>
      project.divisi &&
      t.divisi &&
      t.divisi.trim().toUpperCase() !== project.divisi.trim().toUpperCase()
  ).length;

  const hasStructuredDates = Boolean(project.tanggalStart && project.tanggalEnd);
  const hasJenisRegistered =
    !project.jenisProyek ||
    project.jenisProyek === '-' ||
    jenisProyekList.some(
      (jp) =>
        jp.jenisKegiatan.trim().toLowerCase() ===
        project.jenisProyek.trim().toLowerCase()
    );
  const hasLinkLaporan = Boolean(project.linkLaporan && project.linkLaporan.trim());
  const hasLinkFoto = Boolean(project.linkFoto && project.linkFoto.length > 0);
  const hasCatatanEvaluasi = Boolean(
    project.catatan && project.catatan.trim() && project.catatan.trim() !== '-'
  );

  const blockers: string[] = [];
  if (todoTotal === 0) {
    blockers.push('Belum ada daftar tugas To-Do proyek');
  } else if (todoCompleted < todoTotal) {
    blockers.push(`${todoTotal - todoCompleted} tugas To-Do belum selesai`);
  }
  if (!hasStructuredDates) {
    blockers.push('Tanggal mulai & akhir terstruktur belum dinormalisasi');
  }
  if (!hasJenisRegistered) {
    blockers.push(`Jenis proyek "${project.jenisProyek}" belum terdaftar di Master`);
  }
  if (timelineDivisionMismatchCount > 0) {
    blockers.push(`${timelineDivisionMismatchCount} tugas Timeline beda divisi`);
  }
  if (isProjectStatusDone(project.status) && projTimeline.some((t) => !t.completed)) {
    blockers.push('Masih ada tugas Timeline belum ditutup selesai');
  }
  if (!hasLinkLaporan && !hasCatatanEvaluasi) {
    blockers.push('Catatan evaluasi akhir / link laporan belum dilengkapi');
  }

  let score = 0;
  if (todoTotal > 0 && todoCompleted === todoTotal) score += 25;
  else if (todoTotal > 0) score += Math.round((todoCompleted / todoTotal) * 20);
  if (hasStructuredDates) score += 20;
  if (hasJenisRegistered) score += 20;
  if (timelineDivisionMismatchCount === 0 && (timelineTotal === 0 || !isProjectStatusDone(project.status) || timelineCompleted === timelineTotal)) {
    score += 20;
  }
  if (hasLinkLaporan || hasCatatanEvaluasi || hasLinkFoto) score += 15;

  return {
    project,
    todoTotal,
    todoCompleted,
    todoPct,
    timelineTotal,
    timelineCompleted,
    timelineDivisionMismatchCount,
    hasStructuredDates,
    hasJenisRegistered,
    hasLinkLaporan,
    hasLinkFoto,
    hasCatatanEvaluasi,
    readinessScorePct: Math.min(100, score),
    blockers,
    canOneClickCloseToDone: !isProjectStatusDone(project.status),
    canOneClickSyncTimeline:
      timelineDivisionMismatchCount > 0 ||
      (isProjectStatusDone(project.status) && projTimeline.some((t) => !t.completed)) ||
      (isProjectStatusOngoing(project.status) && timelineTotal === 0),
    canOneClickSeedTodos: todoTotal === 0,
    canOneClickRegisterJenis: !hasJenisRegistered,
  };
}

// ============================================================================
// 1-CLICK EXECUTION ACTIONS
// ============================================================================

export function executeOneClickApproveReadyWaitingProjects(
  projects: ProjectItem[],
  todoTasks: Record<string, TodoTaskItem[]>,
  jenisProyekList: JenisProyekItem[],
  actorName: string,
  onSaveProjects: (updated: ProjectItem[]) => void,
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void,
  targetProjectIds?: string[]
): { approvedCount: number; seededTodosCount: number } {
  const digest = buildProjectGovernanceAuditDigest({
    projects,
    todoTasks,
    timelineTasks: [],
    jenisProyekList,
  });

  const targetIds = new Set(
    targetProjectIds && targetProjectIds.length > 0
      ? targetProjectIds
      : digest.waitingReadyProjects.map((e) => e.project.id)
  );
  if (targetIds.size === 0) return { approvedCount: 0, seededTodosCount: 0 };

  let approvedCount = 0;
  let seededTodosCount = 0;
  const nextTodosMap: Record<string, TodoTaskItem[]> = { ...todoTasks };

  const updatedProjects = projects.map((p) => {
    if (!targetIds.has(p.id) || !isProjectStatusWaiting(p.status)) return p;
    approvedCount += 1;

    if (!nextTodosMap[p.id] || nextTodosMap[p.id].length === 0) {
      const matchedJenis = jenisProyekList.find(
        (jp) =>
          jp.jenisKegiatan.trim().toLowerCase() ===
          (p.jenisProyek || '').trim().toLowerCase()
      );
      const templates =
        matchedJenis?.templateTodoList && matchedJenis.templateTodoList.length > 0
          ? matchedJenis.templateTodoList
          : getDefaultTemplatesForJenisName(p.jenisProyek || p.namaKegiatan);
      const deadlineIso = resolveProjectDeadlineIso(p) || '';
      nextTodosMap[p.id] = templates.map((tpl, idx) => ({
        id: `todo-${p.id}-${Date.now()}-${idx}`,
        task: tpl.task,
        deskripsi: tpl.deskripsi || '-',
        deadline: deadlineIso,
        completed: false,
        status: 'not_started',
        statusPengerjaan: 'belum_mulai',
        divisi: p.divisi,
        subTasks: [],
      }));
      seededTodosCount += 1;
    }

    return {
      ...p,
      status: 'Ongoing',
      catatan:
        p.catatan && p.catatan.trim() && p.catatan !== '-'
          ? p.catatan
          : `Disetujui aktif oleh ${actorName}`,
    };
  });

  if (approvedCount > 0) {
    onSaveProjects(updatedProjects);
    if (seededTodosCount > 0 && onUpdateAllProjectTodos) {
      onUpdateAllProjectTodos(nextTodosMap);
    }
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `batch-approve-${Date.now()}`,
      recordTitle: `Aktivasi ${approvedCount} Proyek Waiting Acc`,
      actionType: 'Ubah',
      field: 'Status Proyek SAPA',
      oldValue: 'Waiting Acc',
      newValue: `Ongoing (${approvedCount} proyek)`,
      alasan: `Persetujuan cepat 1-klik proyek siap jalan oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { approvedCount, seededTodosCount };
}

export function executeOneClickFinalizeReadyProjects(
  projects: ProjectItem[],
  todoTasks: Record<string, TodoTaskItem[]>,
  actorName: string,
  onSaveProjects: (updated: ProjectItem[]) => void,
  targetProjectIds?: string[]
): { finalizedCount: number } {
  const digest = buildProjectGovernanceAuditDigest({
    projects,
    todoTasks,
    timelineTasks: [],
    jenisProyekList: [],
  });

  const targetIds = new Set(
    targetProjectIds && targetProjectIds.length > 0
      ? targetProjectIds
      : digest.readyToCompleteProjects.map((e) => e.project.id)
  );
  if (targetIds.size === 0) return { finalizedCount: 0 };

  let finalizedCount = 0;
  const updatedProjects = projects.map((p) => {
    if (!targetIds.has(p.id) || isProjectStatusDone(p.status)) return p;
    finalizedCount += 1;
    return {
      ...p,
      status: 'Done',
      progress: 100,
      catatan:
        p.catatan && p.catatan.trim() && p.catatan !== '-'
          ? p.catatan
          : `Ditutup selesai (100% tuntas) oleh ${actorName}`,
    };
  });

  if (finalizedCount > 0) {
    onSaveProjects(updatedProjects);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `batch-done-${Date.now()}`,
      recordTitle: `Finalisasi ${finalizedCount} Proyek Siap Done`,
      actionType: 'Ubah',
      field: 'Status Proyek SAPA',
      oldValue: 'Ongoing',
      newValue: `Done (${finalizedCount} proyek)`,
      alasan: `Penutupan 1-klik proyek yang tugasnya telah selesai oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { finalizedCount };
}

export function executeOneClickSeedProjectTodosFromTemplates(
  projects: ProjectItem[],
  todoTasks: Record<string, TodoTaskItem[]>,
  jenisProyekList: JenisProyekItem[],
  actorName: string,
  onUpdateAllProjectTodos: (nextMap: Record<string, TodoTaskItem[]>) => void,
  targetProjectIds?: string[]
): { seededProjectsCount: number; createdTasksCount: number } {
  const jenisMap = new Map<string, JenisProyekItem>();
  jenisProyekList.forEach((jp) =>
    jenisMap.set(jp.jenisKegiatan.trim().toLowerCase(), jp)
  );

  const targetSet = targetProjectIds ? new Set(targetProjectIds) : null;
  const nextMap: Record<string, TodoTaskItem[]> = { ...todoTasks };

  let seededProjectsCount = 0;
  let createdTasksCount = 0;

  projects.forEach((proj) => {
    if (isNonProjectTodoId(proj.id) || isProjectStatusDone(proj.status)) return;
    if (targetSet && !targetSet.has(proj.id)) return;

    const existing = nextMap[proj.id] || [];
    if (existing.length > 0) return;

    const matchedJenis = jenisMap.get((proj.jenisProyek || '').trim().toLowerCase());
    const templates =
      matchedJenis?.templateTodoList && matchedJenis.templateTodoList.length > 0
        ? matchedJenis.templateTodoList
        : getDefaultTemplatesForJenisName(proj.jenisProyek || proj.namaKegiatan);

    const deadlineIso = resolveProjectDeadlineIso(proj) || '';

    nextMap[proj.id] = templates.map((tpl, idx) => ({
      id: `todo-${proj.id}-${Date.now()}-${idx}`,
      task: tpl.task,
      deskripsi: tpl.deskripsi || '-',
      deadline: deadlineIso,
      completed: false,
      status: 'not_started',
      statusPengerjaan: 'belum_mulai',
      divisi: proj.divisi,
      subTasks: [],
    }));

    seededProjectsCount += 1;
    createdTasksCount += templates.length;
  });

  if (seededProjectsCount > 0) {
    onUpdateAllProjectTodos(nextMap);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `seed-todo-${Date.now()}`,
      recordTitle: `Isi Template To-Do ${seededProjectsCount} Proyek`,
      actionType: 'Tambah',
      field: 'Daftar Tugas Proyek',
      oldValue: '0 tugas',
      newValue: `${createdTasksCount} tugas pada ${seededProjectsCount} proyek`,
      alasan: `Sinkronisasi 1-klik template To-Do dari Jenis Proyek oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { seededProjectsCount, createdTasksCount };
}

export function executeOneClickNormalizeProjectDates(
  projects: ProjectItem[],
  actorName: string,
  onSaveProjects: (updated: ProjectItem[]) => void,
  targetProjectIds?: string[]
): { normalizedCount: number } {
  const targetSet = targetProjectIds ? new Set(targetProjectIds) : null;
  let normalizedCount = 0;

  const updated = projects.map((p) => {
    if (targetSet && !targetSet.has(p.id)) return p;
    const parsedExec = parseProjectDateRangeString(p.tanggal);
    const parsedPrep = parseProjectDateRangeString(p.dateRangePersiapan);

    const nextTanggalStart = p.tanggalStart || parsedExec.startIso || undefined;
    const nextTanggalEnd = p.tanggalEnd || parsedExec.endIso || undefined;
    const nextPrepStart = p.persiapanStart || parsedPrep.startIso || undefined;
    const nextPrepEnd = p.persiapanEnd || parsedPrep.endIso || undefined;

    if (
      nextTanggalStart !== p.tanggalStart ||
      nextTanggalEnd !== p.tanggalEnd ||
      nextPrepStart !== p.persiapanStart ||
      nextPrepEnd !== p.persiapanEnd
    ) {
      normalizedCount += 1;
      return {
        ...p,
        tanggalStart: nextTanggalStart,
        tanggalEnd: nextTanggalEnd,
        persiapanStart: nextPrepStart,
        persiapanEnd: nextPrepEnd,
      };
    }
    return p;
  });

  if (normalizedCount > 0) {
    onSaveProjects(updated);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `normalize-dates-${Date.now()}`,
      recordTitle: `Normalisasi Jadwal ${normalizedCount} Proyek`,
      actionType: 'Ubah',
      field: 'Tanggal Mulai & Akhir Terstruktur',
      oldValue: 'Teks bebas tanpa ISO',
      newValue: `${normalizedCount} proyek dinormalisasi`,
      alasan: `Normalisasi 1-klik tanggal proyek SAPA oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { normalizedCount };
}

export function executeOneClickCompleteDoneProjectNotes(
  projects: ProjectItem[],
  actorName: string,
  onSaveProjects: (updated: ProjectItem[]) => void
): { updatedCount: number } {
  let updatedCount = 0;
  const updated = projects.map((p) => {
    if (!isProjectStatusDone(p.status)) return p;
    const missingNote = !p.catatan || !p.catatan.trim() || p.catatan.trim() === '-';
    if (!p.linkLaporan?.trim() && missingNote) {
      updatedCount += 1;
      return {
        ...p,
        progress: 100,
        catatan: `Evaluasi kegiatan selesai diverifikasi (${actorName})`,
      };
    }
    return p;
  });

  if (updatedCount > 0) {
    onSaveProjects(updated);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `verify-done-notes-${Date.now()}`,
      recordTitle: `Verifikasi Arsip ${updatedCount} Proyek Done`,
      actionType: 'Ubah',
      field: 'Catatan Evaluasi Laporan',
      oldValue: 'Kosong',
      newValue: `${updatedCount} catatan verifikasi diisi`,
      alasan: `Kelengkapan 1-klik arsip laporan proyek selesai oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { updatedCount };
}

export function executeOneClickSyncTimelineWithDoneProjects(
  timelineTasks: SapaTimelineTask[],
  projects: ProjectItem[],
  actorName: string,
  onSaveTimelineTasks: (updated: SapaTimelineTask[]) => void
): { completedCount: number } {
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  let completedCount = 0;

  const updated = timelineTasks.map((t) => {
    const parent = projectMap.get(t.projectId);
    if (parent && isProjectStatusDone(parent.status) && !t.completed) {
      completedCount += 1;
      return {
        ...t,
        completed: true,
        isScheduled: true,
        divisi: parent.divisi || t.divisi,
        projectName: parent.namaKegiatan || t.projectName,
      };
    }
    return t;
  });

  if (completedCount > 0) {
    onSaveTimelineTasks(updated);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `timeline-sync-done-${Date.now()}`,
      recordTitle: `Tutup ${completedCount} Tugas Timeline Proyek Done`,
      actionType: 'Ubah',
      field: 'Status Timeline Proyek SAPA',
      oldValue: 'Belum selesai',
      newValue: `${completedCount} tugas ditandai selesai`,
      alasan: `Sinkronisasi 1-klik timeline terhadap proyek Done oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { completedCount };
}

export function executeOneClickAlignTimelineDivisions(
  timelineTasks: SapaTimelineTask[],
  projects: ProjectItem[],
  actorName: string,
  onSaveTimelineTasks: (updated: SapaTimelineTask[]) => void
): { alignedCount: number } {
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  let alignedCount = 0;

  const updated = timelineTasks.map((t) => {
    const parent = projectMap.get(t.projectId);
    if (!parent || !parent.divisi) return t;
    const parentDiv = parent.divisi.trim().toUpperCase();
    const taskDiv = (t.divisi || '').trim().toUpperCase();
    if (parentDiv !== taskDiv) {
      alignedCount += 1;
      return {
        ...t,
        divisi: parent.divisi,
        projectName: parent.namaKegiatan || t.projectName,
      };
    }
    return t;
  });

  if (alignedCount > 0) {
    onSaveTimelineTasks(updated);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `timeline-align-div-${Date.now()}`,
      recordTitle: `Selaraskan Divisi ${alignedCount} Tugas Timeline`,
      actionType: 'Ubah',
      field: 'Divisi Timeline SAPA',
      oldValue: 'Tidak selaras dengan Proyek',
      newValue: `${alignedCount} tugas diselaraskan`,
      alasan: `Penyelarasan 1-klik divisi Timeline ke Master Proyek oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { alignedCount };
}

function deriveWeekScheduleFromProject(proj: ProjectItem): {
  year: number;
  startMonth: number;
  startWeek: number;
  durationWeeks: number;
  deadlineDate?: string;
} {
  const parsedExec = parseProjectDateRangeString(proj.tanggal);
  const startIso = proj.tanggalStart || parsedExec.startIso || '2021-11-01';
  const endIso = proj.tanggalEnd || parsedExec.endIso || startIso;

  const [sy, sm, sd] = startIso.split('-').map(Number);
  const year = sy || 2021;
  const startMonth = Math.max(0, Math.min(11, (sm || 1) - 1));
  const startWeek = Math.max(1, Math.min(4, Math.ceil((sd || 1) / 7)));
  const diffDays = Math.max(7, diffDaysBetweenIso(endIso, startIso) + 1);
  const durationWeeks = Math.max(1, Math.min(24, Math.ceil(diffDays / 7)));

  return {
    year,
    startMonth,
    startWeek,
    durationWeeks,
    deadlineDate: formatIsoDateIndo(endIso),
  };
}

export function executeOneClickAutoScheduleTimelineTasks(
  timelineTasks: SapaTimelineTask[],
  projects: ProjectItem[],
  actorName: string,
  onSaveTimelineTasks: (updated: SapaTimelineTask[]) => void
): { scheduledExistingCount: number; createdFromProjectsCount: number } {
  const projectMap = new Map(projects.map((p) => [p.id, p]));
  let scheduledExistingCount = 0;
  let createdFromProjectsCount = 0;

  const existingProjectIds = new Set<string>();
  const nextTasks = timelineTasks.map((t) => {
    if (t.projectId) existingProjectIds.add(t.projectId);
    const parent = projectMap.get(t.projectId);
    if (!t.isScheduled && parent && !isProjectStatusDone(parent.status)) {
      const slot = deriveWeekScheduleFromProject(parent);
      scheduledExistingCount += 1;
      return {
        ...t,
        divisi: parent.divisi || t.divisi,
        year: slot.year,
        startMonth: slot.startMonth,
        startWeek: slot.startWeek,
        durationWeeks: slot.durationWeeks,
        realStartMonth: slot.startMonth,
        realStartWeek: slot.startWeek,
        realDurationWeeks: slot.durationWeeks,
        deadlineDate: slot.deadlineDate || t.deadlineDate,
        isScheduled: true,
      };
    }
    return t;
  });

  projects.forEach((p) => {
    if (!isProjectStatusOngoing(p.status)) return;
    if (existingProjectIds.has(p.id)) return;
    const slot = deriveWeekScheduleFromProject(p);
    createdFromProjectsCount += 1;
    nextTasks.push({
      id: `timeline-auto-${p.id}-${Date.now().toString(36)}`,
      projectId: p.id,
      projectName: p.namaKegiatan,
      divisi: p.divisi || 'PNB',
      taskTitle: `Eksekusi & Monitoring ${p.namaKegiatan}`,
      year: slot.year,
      startMonth: slot.startMonth,
      startWeek: slot.startWeek,
      durationWeeks: slot.durationWeeks,
      realStartMonth: slot.startMonth,
      realStartWeek: slot.startWeek,
      realDurationWeeks: slot.durationWeeks,
      deadlineDate: slot.deadlineDate,
      isScheduled: true,
      completed: false,
      picName: `Tim ${p.divisi || 'SAPA'}`,
    });
  });

  if (scheduledExistingCount > 0 || createdFromProjectsCount > 0) {
    onSaveTimelineTasks(nextTasks);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `timeline-autosched-${Date.now()}`,
      recordTitle: `Jadwalkan ${scheduledExistingCount + createdFromProjectsCount} Item Timeline`,
      actionType: 'Ubah',
      field: 'Penjadwalan Timeline SAPA',
      oldValue: 'Belum terjadwal',
      newValue: `${scheduledExistingCount} dijadwalkan, ${createdFromProjectsCount} dibuat dari proyek Ongoing`,
      alasan: `Penjadwalan otomatis 1-klik Timeline Proyek SAPA oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { scheduledExistingCount, createdFromProjectsCount };
}

export function executeOneClickRegisterMissingJenisProyek(
  jenisProyekList: JenisProyekItem[],
  projects: ProjectItem[],
  actorName: string,
  onSaveJenisProyekList: (updated: JenisProyekItem[]) => void
): { addedCount: number } {
  const existingKeys = new Set(
    jenisProyekList.map((jp) => jp.jenisKegiatan.trim().toLowerCase())
  );

  const missingNames: string[] = [];
  projects.forEach((p) => {
    const raw = (p.jenisProyek || '').trim();
    if (!raw || raw === '-') return;
    const key = raw.toLowerCase();
    if (!existingKeys.has(key)) {
      existingKeys.add(key);
      missingNames.push(raw);
    }
  });

  if (missingNames.length === 0) return { addedCount: 0 };

  const additions: JenisProyekItem[] = missingNames.map((name, idx) => ({
    id: `jp-auto-${Date.now()}-${idx}`,
    jenisKegiatan: name,
    keterangan: 'Terdaftar otomatis dari sinkronisasi proyek SAPA aktif',
    isCoa: false,
    templateTodoList: getDefaultTemplatesForJenisName(name),
  }));

  onSaveJenisProyekList([...jenisProyekList, ...additions]);
  dispatchAuditEvent({
    module: 'PROYEK',
    recordId: `register-jenis-${Date.now()}`,
    recordTitle: `Daftarkan ${additions.length} Jenis Proyek Baru`,
    actionType: 'Tambah',
    field: 'Master Jenis Proyek',
    oldValue: 'Tidak terdaftar di Master',
    newValue: additions.map((a) => a.jenisKegiatan).join(', '),
    alasan: `Sinkronisasi 1-klik kategori jenis proyek terpakai oleh ${actorName}`,
    author: actorName,
  });
  emitProjectGovernanceUpdated();

  return { addedCount: additions.length };
}

export function executeOneClickSeedEmptyJenisProyekTemplates(
  jenisProyekList: JenisProyekItem[],
  actorName: string,
  onSaveJenisProyekList: (updated: JenisProyekItem[]) => void
): { updatedCount: number } {
  let updatedCount = 0;
  const updated = jenisProyekList.map((jp) => {
    if (!jp.templateTodoList || jp.templateTodoList.length === 0) {
      updatedCount += 1;
      return {
        ...jp,
        templateTodoList: getDefaultTemplatesForJenisName(jp.jenisKegiatan),
      };
    }
    return jp;
  });

  if (updatedCount > 0) {
    onSaveJenisProyekList(updated);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `seed-jenis-tpl-${Date.now()}`,
      recordTitle: `Lengkapi Template To-Do ${updatedCount} Jenis Proyek`,
      actionType: 'Ubah',
      field: 'Template Rekomendasi To-Do List',
      oldValue: 'Kosong',
      newValue: `${updatedCount} jenis proyek dilengkapi template`,
      alasan: `Pengisian 1-klik template To-Do standar oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { updatedCount };
}

export function executeOneClickLinkDonationJenisToCoa(
  jenisProyekList: JenisProyekItem[],
  coaList: CoaAccount[],
  actorName: string,
  onSaveJenisProyekList: (updated: JenisProyekItem[]) => void,
  onUpdateCoaList?: (updated: CoaAccount[]) => void
): { linkedCount: number } {
  let linkedCount = 0;
  let runningCoaList = [...coaList];
  const nextJenisList = jenisProyekList.map((jp) => {
    if (!isDonationRelatedJenis(jp) || (jp.isCoa && jp.coaCode)) {
      return jp;
    }
    linkedCount += 1;
    const candidate: JenisProyekItem = {
      ...jp,
      isCoa: true,
      coaName: jp.coaName || jp.jenisKegiatan,
    };
    const { updatedItem, updatedCoaList } = autoCreateCoaForJenisProyek(
      candidate,
      runningCoaList,
      jenisProyekList
    );
    runningCoaList = updatedCoaList;
    return updatedItem;
  });

  if (linkedCount > 0) {
    onSaveJenisProyekList(nextJenisList);
    if (onUpdateCoaList) {
      onUpdateCoaList(runningCoaList);
    }
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: `link-jenis-coa-${Date.now()}`,
      recordTitle: `Tautkan ${linkedCount} Jenis Proyek Donasi ke COA`,
      actionType: 'Ubah',
      field: 'Pemetaan COA Jenis Proyek',
      oldValue: 'Belum tertaut COA',
      newValue: `${linkedCount} jenis proyek tertaut COA Aktiva`,
      alasan: `Penautan otomatis 1-klik Jenis Proyek ke COA oleh ${actorName}`,
      author: actorName,
    });
    emitProjectGovernanceUpdated();
  }

  return { linkedCount };
}

export { getProjectSubTaskProgress };
