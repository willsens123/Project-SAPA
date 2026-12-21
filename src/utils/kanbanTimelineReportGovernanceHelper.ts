import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import {
  PapanTrelloCard,
  PAPAN_TRELLO_UPDATED_EVENT,
  formatCardDeadline,
  getPapanTrelloCardsFromStorage,
  savePapanTrelloCardsToStorage,
} from '../papanTrelloData';
import {
  SapaTimelineTask,
  TIMELINE_TASKS_UPDATED_EVENT,
  loadTimelineTasks,
  saveTimelineTasks,
} from '../timelineProyekSapaData';
import {
  PROJECT_TODOS_UPDATED_EVENT,
  getAllProjectTodos,
  replaceAllProjectTodos,
} from '../todoListData';
import { KaryawanItem, ProjectItem, TodoSubTaskItem, TodoTaskItem } from '../types';
import { dispatchAuditEvent } from './auditEventBus';

export const KANBAN_TIMELINE_REPORT_UPDATED_EVENT =
  'yppln-kanban-timeline-report-updated';

export function emitKanbanTimelineReportUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(KANBAN_TIMELINE_REPORT_UPDATED_EVENT));
  }
}

export function subscribeKanbanTimelineReportEvents(
  handler: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const events = [
    PAPAN_TRELLO_UPDATED_EVENT,
    TIMELINE_TASKS_UPDATED_EVENT,
    PROJECT_TODOS_UPDATED_EVENT,
    KANBAN_TIMELINE_REPORT_UPDATED_EVENT,
    'storage',
  ];
  events.forEach((ev) => window.addEventListener(ev, handler));
  return () => {
    events.forEach((ev) => window.removeEventListener(ev, handler));
  };
}

export type KanbanTimelineReportPillar =
  | 'kanban_cards'
  | 'timeline_reconciliation'
  | 'report_accuracy'
  | 'cross_module_sync';

export type GovernanceSeverity = 'critical' | 'warning' | 'info';

export type KanbanTimelineIssueKind =
  | 'kanban_orphan'
  | 'kanban_duplicate'
  | 'kanban_stage_drift'
  | 'kanban_empty_kendala'
  | 'kanban_missing_pic'
  | 'kanban_invalid_deadline'
  | 'timeline_missing_real'
  | 'timeline_status_drift'
  | 'timeline_pic_divisi_drift'
  | 'timeline_invalid_bounds'
  | 'report_missing_or_unknown_pic'
  | 'report_duplicate_cross_source'
  | 'report_overdue_active'
  | 'report_missing_timeline_deadline'
  | 'sync_pipeline_pending';

export interface KanbanTimelineReportIssue {
  id: string;
  pillar: KanbanTimelineReportPillar;
  kind: KanbanTimelineIssueKind;
  severity: GovernanceSeverity;
  title: string;
  detail: string;
  recommendation: string;
  sourceLabel: string;
  canAutoFix: boolean;
  targetRef?: {
    cardId?: string;
    duplicateCardIds?: string[];
    timelineTaskId?: string;
    projectId?: string;
    taskId?: string;
    subTaskId?: string;
  };
}

export interface KanbanTimelineReportDigest {
  kanbanIssues: KanbanTimelineReportIssue[];
  timelineIssues: KanbanTimelineReportIssue[];
  reportIssues: KanbanTimelineReportIssue[];
  syncIssues: KanbanTimelineReportIssue[];
  allIssues: KanbanTimelineReportIssue[];
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  pillar4IssueCount: number;
  totalIssueCount: number;
  criticalCount: number;
  warningCount: number;
  autoFixableCount: number;
  healthScorePct: number;
  summaryMetrics: {
    totalCards: number;
    orphanCardCount: number;
    duplicateGroupCount: number;
    driftCardCount: number;
    totalTimelineTasks: number;
    reconciliationDriftCount: number;
    reportTotalRows: number;
    reportMissingPicCount: number;
    reportOverdueCount: number;
    lastEvaluatedAt: string;
  };
}

const MONTH_NAMES_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

function norm(val?: string): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isNonProjectId(projectId?: string): boolean {
  if (!projectId) return false;
  return (
    projectId.startsWith('non-proj') ||
    projectId === 'proj-non-proyek'
  );
}

export function deriveIsoDeadlineFromTimelineTask(
  task: SapaTimelineTask
): string | null {
  if (!task) return null;
  const year = Number.isFinite(task.year) && task.year >= 2000 ? task.year : new Date().getFullYear();
  const startMonth = Math.max(0, Math.min(11, task.startMonth ?? 0));
  const startWeek = Math.max(1, Math.min(4, task.startWeek ?? 1));
  const durationWeeks = Math.max(1, task.durationWeeks ?? 1);
  const totalWeeksFromJan = startMonth * 4 + (startWeek - 1) + durationWeeks - 1;
  const endMonth = Math.min(11, Math.floor(totalWeeksFromJan / 4));
  const endWeek = (totalWeeksFromJan % 4) + 1;
  const day = Math.min(28, endWeek * 7);
  return `${year}-${String(endMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function formatDisplayDeadlineFromTimelineTask(
  task: SapaTimelineTask
): string {
  if (task.deadlineDate && task.deadlineDate.trim() && task.deadlineDate.trim() !== '-') {
    return task.deadlineDate.trim();
  }
  const iso = deriveIsoDeadlineFromTimelineTask(task);
  if (!iso) return '-';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  return `${d} ${MONTH_NAMES_ID[m] || parts[1]} ${y}`;
}

export function parseAnyDateToIso(raw?: string): string | null {
  if (!raw || !raw.trim() || raw.trim() === '-' || raw.trim() === 'DD/MM') {
    return null;
  }
  const str = raw.trim();
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const idMonths: Record<string, string> = {
    jan: '01', januari: '01',
    feb: '02', februari: '02',
    mar: '03', maret: '03',
    apr: '04', april: '04',
    mei: '05', may: '05',
    jun: '06', juni: '06',
    jul: '07', juli: '07',
    agu: '08', agustus: '08', aug: '08',
    sep: '09', september: '09',
    okt: '10', oktober: '10', oct: '10',
    nov: '11', november: '11',
    des: '12', desember: '12', dec: '12',
  };
  const indoMatch = str.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (indoMatch) {
    const d = indoMatch[1].padStart(2, '0');
    const m = idMonths[indoMatch[2].toLowerCase()];
    const y = indoMatch[3];
    if (m) return `${y}-${m}-${d}`;
  }
  const dmMatch = str.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (dmMatch) {
    const d = dmMatch[1].padStart(2, '0');
    const m = dmMatch[2].padStart(2, '0');
    const y = dmMatch[3]
      ? dmMatch[3].length === 2
        ? `20${dmMatch[3]}`
        : dmMatch[3]
      : String(new Date().getFullYear());
    const dn = parseInt(d, 10);
    const mn = parseInt(m, 10);
    if (dn >= 1 && dn <= 31 && mn >= 1 && mn <= 12) {
      return `${y}-${m}-${d}`;
    }
  }
  return null;
}

function parseCardDayMonth(raw?: string): { month: number; week: number; score: number } | null {
  if (!raw || !raw.trim()) return null;
  const iso = parseAnyDateToIso(raw);
  if (!iso) return null;
  const parts = iso.split('-');
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (m < 0 || m > 11 || d < 1 || d > 31) return null;
  const week = Math.min(4, Math.max(1, Math.ceil(d / 7)));
  return { month: m, week, score: m * 4 + (week - 1) };
}

function isValidShortDeadline(raw?: string): boolean {
  if (!raw || !raw.trim() || raw.trim() === '-' || raw.trim() === 'DD/MM') {
    return false;
  }
  return parseAnyDateToIso(raw) !== null;
}

function isTodoCompleted(item: {
  completed?: boolean;
  status?: string;
  statusPengerjaan?: string;
}): boolean {
  if (item.completed === true) return true;
  if (norm(item.status) === 'completed') return true;
  if (norm(item.statusPengerjaan) === 'selesai') return true;
  return false;
}

function isTodoOngoing(item: {
  completed?: boolean;
  status?: string;
  statusPengerjaan?: string;
}): boolean {
  if (isTodoCompleted(item)) return false;
  return norm(item.status) === 'ongoing' || norm(item.statusPengerjaan) === 'ongoing';
}

function isCardCompleted(card: PapanTrelloCard): boolean {
  return (
    card.stage === 'selesai_pending' &&
    card.statusPengerjaan === 'selesai'
  );
}

function isCardPending(card: PapanTrelloCard): boolean {
  return (
    card.stage === 'selesai_pending' &&
    card.statusPengerjaan === 'pending'
  );
}

function isCardOngoing(card: PapanTrelloCard): boolean {
  return (
    card.stage === 'ongoing' ||
    card.statusPengerjaan === 'ongoing'
  );
}

function getCardRichnessScore(card: PapanTrelloCard): number {
  let score = 0;
  if (card.stage === 'selesai_pending') score += 4;
  else if (card.stage === 'ongoing') score += 3;
  if (card.tanggalMulai) score += 2;
  if (card.tanggalSelesai) score += 2;
  if (card.riwayatTanggalPengerjaan) score += 3;
  if (card.kendalaKeterangan && card.kendalaKeterangan.trim()) score += 2;
  if (card.idKaryawan && card.idKaryawan.trim()) score += 1;
  if (isValidShortDeadline(card.deadline)) score += 1;
  return score;
}

function findMatchedTrelloCard(
  task: SapaTimelineTask,
  cards: PapanTrelloCard[]
): PapanTrelloCard | undefined {
  const targetTitle = norm(task.taskTitle);
  return cards.find((c) => {
    if (c.projectId && task.projectId && c.projectId !== task.projectId) {
      return false;
    }
    if (c.id === task.id || c.taskId === task.id || c.subTaskId === task.id) {
      return true;
    }
    const cSub = norm(c.subTaskName);
    const cTask = norm(c.taskName);
    return targetTitle.length > 0 && (cSub === targetTitle || cTask === targetTitle);
  });
}

function buildKaryawanLookup(karyawanList: KaryawanItem[]) {
  const byId = new Map<string, KaryawanItem>();
  const byCode = new Map<string, KaryawanItem>();
  const byName = new Map<string, KaryawanItem>();
  karyawanList.forEach((k) => {
    byId.set(k.id, k);
    if (k.kodeKaryawan) byCode.set(norm(k.kodeKaryawan), k);
    if (k.namaLengkap) byName.set(norm(k.namaLengkap), k);
    if (k.namaPanggilan) byName.set(norm(k.namaPanggilan), k);
  });
  const resolve = (raw?: string): KaryawanItem | undefined => {
    if (!raw || !raw.trim() || raw.trim() === '-') return undefined;
    const first = raw.split(',')[0].trim();
    return (
      byId.get(first) ||
      byCode.get(norm(first)) ||
      byName.get(norm(first))
    );
  };
  return { byId, byCode, byName, resolve };
}

function pickFallbackKaryawan(
  karyawanList: KaryawanItem[],
  divisi?: string
): KaryawanItem | undefined {
  if (karyawanList.length === 0) return undefined;
  const active = karyawanList.filter((k) => k.aktif !== false);
  const pool = active.length > 0 ? active : karyawanList;
  if (divisi) {
    const match = pool.find(
      (k) => norm(k.divisi) === norm(divisi)
    );
    if (match) return match;
  }
  return pool[0];
}

function checkIsOverdueIso(isoDate: string | null, completed: boolean): boolean {
  if (completed || !isoDate) return false;
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const due = new Date(
    parseInt(m[1], 10),
    parseInt(m[2], 10) - 1,
    parseInt(m[3], 10),
    23,
    59,
    59,
    999
  );
  return due.getTime() < Date.now();
}

function resolveTodoRefForCard(
  card: PapanTrelloCard,
  projectTodos: Record<string, TodoTaskItem[]>
): { projectId: string; task: TodoTaskItem; subTask?: TodoSubTaskItem } | null {
  if (card.projectId && projectTodos[card.projectId]) {
    const tasks = projectTodos[card.projectId];
    for (const t of tasks) {
      if (card.subTaskId && Array.isArray(t.subTasks)) {
        const st = t.subTasks.find((s) => s.id === card.subTaskId);
        if (st) return { projectId: card.projectId, task: t, subTask: st };
      }
      if (card.taskId && t.id === card.taskId) {
        if (!card.subTaskId) return { projectId: card.projectId, task: t };
      }
    }
  }
  // Fallback match by exact normalized title in same project
  if (card.projectId && projectTodos[card.projectId]) {
    const tasks = projectTodos[card.projectId];
    const cTask = norm(card.taskName);
    const cSub = norm(card.subTaskName);
    for (const t of tasks) {
      if (Array.isArray(t.subTasks)) {
        const st = t.subTasks.find(
          (s) => norm(s.title) === cSub && (cTask === '' || norm(t.task) === cTask)
        );
        if (st) return { projectId: card.projectId, task: t, subTask: st };
      }
      if (norm(t.task) === cTask && (cSub === '' || cSub === cTask)) {
        return { projectId: card.projectId, task: t };
      }
    }
  }
  return null;
}

export interface BuildDigestInput {
  cards?: PapanTrelloCard[];
  timelineTasks?: SapaTimelineTask[];
  projectTodos?: Record<string, TodoTaskItem[]>;
  projects?: ProjectItem[];
  karyawanList?: KaryawanItem[];
}

export function buildKanbanTimelineReportGovernanceDigest(
  input: BuildDigestInput = {}
): KanbanTimelineReportDigest {
  const cards = input.cards ?? getPapanTrelloCardsFromStorage();
  const timelineTasks = input.timelineTasks ?? loadTimelineTasks();
  const projectTodos = input.projectTodos ?? getAllProjectTodos();
  const projects = input.projects ?? [];
  const karyawanList = input.karyawanList ?? [];

  const projectMap = new Map<string, ProjectItem>(projects.map((p) => [p.id, p]));
  const karyawanLookup = buildKaryawanLookup(karyawanList);

  const kanbanIssues: KanbanTimelineReportIssue[] = [];
  const timelineIssues: KanbanTimelineReportIssue[] = [];
  const reportIssues: KanbanTimelineReportIssue[] = [];
  const syncIssues: KanbanTimelineReportIssue[] = [];

  let orphanCardCount = 0;
  let duplicateGroupCount = 0;
  let driftCardCount = 0;

  // --- PILAR 1: Sinkronisasi & Kebersihan Kartu Papan Kanban ---
  const duplicateBuckets = new Map<string, PapanTrelloCard[]>();
  const hasKnownProjectScope = projects.length > 0 || Object.keys(projectTodos).length > 0;

  cards.forEach((card) => {
    const isDemoPlaceholder =
      norm(card.taskName) === 'task' && norm(card.subTaskName) === 'sub-task';

    // Duplicate grouping key
    const dupKey =
      card.projectId && card.taskId
        ? `ref:${card.projectId}:${card.taskId}:${card.subTaskId || 'root'}`
        : `txt:${card.divisi || 'ALL'}:${card.projectId || '-'}:${norm(card.taskName)}:${norm(card.subTaskName)}`;
    const bucket = duplicateBuckets.get(dupKey) || [];
    bucket.push(card);
    duplicateBuckets.set(dupKey, bucket);

    // 1a. Orphan check
    if (hasKnownProjectScope && !isDemoPlaceholder && card.projectId) {
      const projExists =
        projectMap.has(card.projectId) ||
        Boolean(projectTodos[card.projectId]) ||
        isNonProjectId(card.projectId);
      const todoRef = resolveTodoRefForCard(card, projectTodos);
      const projectHasTodos = Boolean(
        projectTodos[card.projectId] && projectTodos[card.projectId].length > 0
      );
      const missingReferencedTask =
        projectHasTodos && (Boolean(card.taskId) || Boolean(card.subTaskId)) && !todoRef;

      if (!projExists || missingReferencedTask) {
        orphanCardCount += 1;
        kanbanIssues.push({
          id: `kb-orphan-${card.id}`,
          pillar: 'kanban_cards',
          kind: 'kanban_orphan',
          severity: 'warning',
          title: `Kartu yatim: ${card.subTaskName || card.taskName}`,
          detail: !projExists
            ? `Referensi proyek "${card.projectId}" tidak ditemukan di daftar Proyek maupun To-Do.`
            : `ID tugas/sub-tugas pada "${card.proyekSapaOrJenisName}" sudah tidak ada di To-Do List.`,
          recommendation: 'Bersihkan kartu yatim dari papan agar metrik eksekusi tetap akurat.',
          sourceLabel: 'Papan Kanban',
          canAutoFix: true,
          targetRef: { cardId: card.id, projectId: card.projectId },
        });
      }
    }

    // 1b. Stage / status drift vs card internal & projectTodos
    const todoRef = resolveTodoRefForCard(card, projectTodos);
    const todoDone = todoRef
      ? isTodoCompleted(todoRef.subTask || todoRef.task)
      : false;
    const todoOngoing = todoRef
      ? isTodoOngoing(todoRef.subTask || todoRef.task)
      : false;

    const internalDrift =
      (card.stage === 'ongoing' && card.statusPengerjaan !== 'ongoing') ||
      (card.stage === 'selesai_pending' &&
        card.statusPengerjaan !== 'selesai' &&
        card.statusPengerjaan !== 'pending') ||
      ((card.stage === 'not_started_non_proyek' ||
        card.stage === 'not_started_proyek_sapa') &&
        (card.statusPengerjaan === 'selesai' || card.statusPengerjaan === 'ongoing'));

    const crossTodoDrift = Boolean(
      todoRef &&
        ((todoDone && !isCardCompleted(card) && !isCardPending(card)) ||
          (!todoDone && isCardCompleted(card)) ||
          (todoOngoing &&
            (card.stage === 'not_started_non_proyek' ||
              card.stage === 'not_started_proyek_sapa')))
    );

    if (internalDrift || crossTodoDrift) {
      driftCardCount += 1;
      kanbanIssues.push({
        id: `kb-drift-${card.id}`,
        pillar: 'kanban_cards',
        kind: 'kanban_stage_drift',
        severity: crossTodoDrift ? 'critical' : 'warning',
        title: `Drift tahap/status: ${card.subTaskName || card.taskName}`,
        detail: crossTodoDrift
          ? `Kolom Kanban "${card.stage}" (${card.statusPengerjaan || '-'}) berbeda dengan status To-Do (${todoDone ? 'Selesai' : todoOngoing ? 'Ongoing' : 'Belum Mulai'}).`
          : `Kolom Kanban "${card.stage}" tidak selaras dengan status pengerjaan "${card.statusPengerjaan || 'kosong'}".`,
        recommendation: 'Selaraskan kolom Kanban dan status pengerjaan dengan sumber To-Do List.',
        sourceLabel: 'Papan Kanban',
        canAutoFix: true,
        targetRef: { cardId: card.id, projectId: card.projectId },
      });
    }

    // 1c. Kendala active without notes
    if (card.hasKendala && (!card.kendalaKeterangan || !card.kendalaKeterangan.trim())) {
      kanbanIssues.push({
        id: `kb-kendala-${card.id}`,
        pillar: 'kanban_cards',
        kind: 'kanban_empty_kendala',
        severity: 'warning',
        title: `Kendala tanpa keterangan: ${card.subTaskName || card.taskName}`,
        detail: 'Kartu ditandai memiliki kendala aktif namun kolom penjelasan masih kosong.',
        recommendation: 'Tambahkan catatan tindak lanjut standar atau verifikasi kendala dengan PIC.',
        sourceLabel: 'Papan Kanban',
        canAutoFix: true,
        targetRef: { cardId: card.id },
      });
    }

    // 1d. Missing PIC
    if (!card.idKaryawan || !card.idKaryawan.trim()) {
      kanbanIssues.push({
        id: `kb-pic-${card.id}`,
        pillar: 'kanban_cards',
        kind: 'kanban_missing_pic',
        severity: 'warning',
        title: `Kartu tanpa PIC: ${card.subTaskName || card.taskName}`,
        detail: `Kartu divisi ${card.divisi || '-'} belum memiliki penanggung jawab.`,
        recommendation: 'Tarik PIC dari To-Do terkait atau tetapkan PIC aktif divisi.',
        sourceLabel: 'Papan Kanban',
        canAutoFix: true,
        targetRef: { cardId: card.id },
      });
    }

    // 1e. Invalid deadline
    if (!isValidShortDeadline(card.deadline)) {
      kanbanIssues.push({
        id: `kb-deadline-${card.id}`,
        pillar: 'kanban_cards',
        kind: 'kanban_invalid_deadline',
        severity: 'info',
        title: `Format tenggat kosong/tidak valid: ${card.subTaskName || card.taskName}`,
        detail: `Tenggat tercatat "${card.deadline || '-'}" sehingga sulit dipantau pada papan.`,
        recommendation: 'Ambil tenggat dari To-Do/Proyek terkait dan normalisasi ke format DD/MM.',
        sourceLabel: 'Papan Kanban',
        canAutoFix: true,
        targetRef: { cardId: card.id },
      });
    }
  });

  // 1f. Duplicate card groups
  duplicateBuckets.forEach((group, key) => {
    if (group.length > 1) {
      duplicateGroupCount += 1;
      const sorted = [...group].sort(
        (a, b) => getCardRichnessScore(b) - getCardRichnessScore(a)
      );
      const keeper = sorted[0];
      kanbanIssues.push({
        id: `kb-dup-${key}`,
        pillar: 'kanban_cards',
        kind: 'kanban_duplicate',
        severity: 'critical',
        title: `Duplikat kartu (${group.length}x): ${keeper.subTaskName || keeper.taskName}`,
        detail: `Ditemukan ${group.length} kartu Kanban yang merujuk item pekerjaan yang sama pada divisi ${keeper.divisi || '-'}.`,
        recommendation: 'Gabungkan menjadi 1 kartu utama dengan riwayat dan catatan kendala paling lengkap.',
        sourceLabel: 'Papan Kanban',
        canAutoFix: true,
        targetRef: {
          cardId: keeper.id,
          duplicateCardIds: sorted.slice(1).map((c) => c.id),
        },
      });
    }
  });

  // --- PILAR 2: Rekonsiliasi Kegiatan Aktual vs Timeline SAPA ---
  let reconciliationDriftCount = 0;

  timelineTasks.forEach((tt) => {
    // 2a. Invalid real timeline bounds
    const hasInvalidBounds =
      (tt.realStartMonth !== undefined && (tt.realStartMonth < 0 || tt.realStartMonth > 11)) ||
      (tt.realStartWeek !== undefined && (tt.realStartWeek < 1 || tt.realStartWeek > 4)) ||
      (tt.realDurationWeeks !== undefined && tt.realDurationWeeks <= 0);

    if (hasInvalidBounds) {
      reconciliationDriftCount += 1;
      timelineIssues.push({
        id: `tl-bounds-${tt.id}`,
        pillar: 'timeline_reconciliation',
        kind: 'timeline_invalid_bounds',
        severity: 'critical',
        title: `Rentang realisasi tidak valid: ${tt.taskTitle}`,
        detail: `Nilai realisasi (bln: ${tt.realStartMonth ?? '-'}, mgg: ${tt.realStartWeek ?? '-'}, durasi: ${tt.realDurationWeeks ?? '-'} mgg) di luar batas.`,
        recommendation: 'Normalisasi rentang realisasi ke bulan 0–11, minggu 1–4, dan durasi minimal 1 minggu.',
        sourceLabel: 'Kegiatan vs Timeline',
        canAutoFix: true,
        targetRef: { timelineTaskId: tt.id, projectId: tt.projectId },
      });
    }

    const matchedCard = findMatchedTrelloCard(tt, cards);
    if (!matchedCard) return;

    // 2b. Kanban date inversion check + missing real timeline
    const startInfo = parseCardDayMonth(matchedCard.tanggalMulai);
    const endInfo = parseCardDayMonth(matchedCard.tanggalSelesai);
    const dateInverted = Boolean(startInfo && endInfo && endInfo.score < startInfo.score);

    const missingReal =
      (isCardOngoing(matchedCard) || isCardCompleted(matchedCard)) &&
      (tt.realStartMonth === undefined ||
        tt.realStartWeek === undefined ||
        tt.realDurationWeeks === undefined ||
        dateInverted);

    if (missingReal) {
      reconciliationDriftCount += 1;
      timelineIssues.push({
        id: `tl-real-${tt.id}`,
        pillar: 'timeline_reconciliation',
        kind: 'timeline_missing_real',
        severity: dateInverted ? 'critical' : 'warning',
        title: dateInverted
          ? `Urutan tanggal realisasi terbalik: ${tt.taskTitle}`
          : `Real timeline belum terekam: ${tt.taskTitle}`,
        detail: dateInverted
          ? `Tanggal mulai Kanban (${matchedCard.tanggalMulai}) melewati tanggal selesai (${matchedCard.tanggalSelesai}).`
          : `Kartu Kanban berstatus "${matchedCard.statusPengerjaan || matchedCard.stage}" namun real timeline pada Kegiatan vs Timeline belum lengkap.`,
        recommendation: 'Sinkronkan real timeline dari tanggal mulai/selesai kartu Kanban yang cocok.',
        sourceLabel: 'Kegiatan vs Timeline',
        canAutoFix: true,
        targetRef: { timelineTaskId: tt.id, cardId: matchedCard.id },
      });
    }

    // 2c. Status drift between Timeline SAPA & Kanban card
    const cardDone = isCardCompleted(matchedCard);
    const statusMismatch =
      (Boolean(tt.completed) && !cardDone && !isCardPending(matchedCard)) ||
      (!tt.completed && cardDone);

    if (statusMismatch) {
      reconciliationDriftCount += 1;
      timelineIssues.push({
        id: `tl-status-${tt.id}`,
        pillar: 'timeline_reconciliation',
        kind: 'timeline_status_drift',
        severity: 'critical',
        title: `Beda status selesai: ${tt.taskTitle}`,
        detail: `Timeline SAPA tercatat "${tt.completed ? 'Selesai' : 'Aktif'}" sementara Kanban berada di tahap "${matchedCard.stage}" (${matchedCard.statusPengerjaan || '-'}).`,
        recommendation: 'Selaraskan status selesai Timeline mengikuti status aktual papan Kanban.',
        sourceLabel: 'Kegiatan vs Timeline',
        canAutoFix: true,
        targetRef: { timelineTaskId: tt.id, cardId: matchedCard.id },
      });
    }

    // 2d. PIC / Divisi mismatch between Timeline & Kanban
    const tlPic = karyawanLookup.resolve(tt.idKaryawanAssignJob || tt.picName);
    const kbPic = karyawanLookup.resolve(matchedCard.idKaryawan || matchedCard.karyawanNama);
    const picMismatch = Boolean(tlPic && kbPic && tlPic.id !== kbPic.id);
    const divMismatch = Boolean(
      tt.divisi && matchedCard.divisi && norm(tt.divisi) !== norm(matchedCard.divisi)
    );

    if (picMismatch || divMismatch) {
      reconciliationDriftCount += 1;
      timelineIssues.push({
        id: `tl-picdiv-${tt.id}`,
        pillar: 'timeline_reconciliation',
        kind: 'timeline_pic_divisi_drift',
        severity: 'warning',
        title: `Beda ${picMismatch ? 'PIC' : ''}${picMismatch && divMismatch ? ' & ' : ''}${divMismatch ? 'Divisi' : ''}: ${tt.taskTitle}`,
        detail: `Timeline (${tt.picName || '-'} · ${tt.divisi || '-'}) berbeda dengan Kanban (${matchedCard.karyawanNama || matchedCard.idKaryawan || '-'} · ${matchedCard.divisi || '-'}).`,
        recommendation: 'Perbarui PIC & divisi Timeline agar mengikuti pelaksana aktual di papan Kanban.',
        sourceLabel: 'Kegiatan vs Timeline',
        canAutoFix: true,
        targetRef: { timelineTaskId: tt.id, cardId: matchedCard.id },
      });
    }
  });

  // --- PILAR 3: Akurasi Pemetaan & Kelengkapan Laporan To-Do ---
  let reportTotalRows = 0;
  let reportMissingPicCount = 0;
  let reportOverdueCount = 0;
  const todoTitleSet = new Set<string>();

  Object.entries(projectTodos).forEach(([projectId, rawTasks]) => {
    const tasks = Array.isArray(rawTasks) ? rawTasks : [];
    const proj = projectMap.get(projectId);
    const projLabel = proj?.namaKegiatan || (isNonProjectId(projectId) ? 'Non-Proyek' : projectId);

    tasks.forEach((task) => {
      todoTitleSet.add(`${projectId}::${norm(task.task)}`);
      const subTasks = Array.isArray(task.subTasks) ? task.subTasks : [];

      if (subTasks.length > 0) {
        subTasks.forEach((st) => {
          reportTotalRows += 1;
          todoTitleSet.add(`${projectId}::${norm(st.title)}`);
          const picRaw = st.idKaryawanAssignJob || task.idKaryawanAssignJob || '';
          const resolvedPic = karyawanLookup.resolve(picRaw);
          const isUnknownPic = Boolean(
            picRaw.trim() && karyawanList.length > 0 && !resolvedPic
          );
          if (!picRaw.trim() || isUnknownPic) {
            reportMissingPicCount += 1;
            reportIssues.push({
              id: `rp-pic-${projectId}-${task.id}-${st.id}`,
              pillar: 'report_accuracy',
              kind: 'report_missing_or_unknown_pic',
              severity: 'warning',
              title: `${isUnknownPic ? 'PIC tak dikenal' : 'Tanpa PIC'}: ${st.title}`,
              detail: isUnknownPic
                ? `Kode PIC "${picRaw}" pada "${projLabel}" tidak ditemukan di master karyawan.`
                : `Sub-tugas pada "${projLabel}" belum memiliki penanggung jawab untuk laporan.`,
              recommendation: 'Tetapkan PIC aktif yang sesuai divisi proyek.',
              sourceLabel: 'Laporan To-Do',
              canAutoFix: karyawanList.length > 0,
              targetRef: { projectId, taskId: task.id, subTaskId: st.id },
            });
          }

          const deadlineIso = parseAnyDateToIso(st.deadline || task.deadline);
          if (checkIsOverdueIso(deadlineIso, isTodoCompleted(st))) {
            reportOverdueCount += 1;
            reportIssues.push({
              id: `rp-od-${projectId}-${task.id}-${st.id}`,
              pillar: 'report_accuracy',
              kind: 'report_overdue_active',
              severity: 'critical',
              title: `Melewati tenggat: ${st.title}`,
              detail: `Proyek "${projLabel}" · tenggat ${st.deadline || task.deadline} masih aktif.`,
              recommendation: 'Tinjau ulang status penyelesaian di Laporan To-Do atau Papan Kanban.',
              sourceLabel: 'Laporan To-Do',
              canAutoFix: false,
              targetRef: { projectId, taskId: task.id, subTaskId: st.id },
            });
          }
        });
      } else {
        reportTotalRows += 1;
        const picRaw = task.idKaryawanAssignJob || '';
        const resolvedPic = karyawanLookup.resolve(picRaw);
        const isUnknownPic = Boolean(
          picRaw.trim() && karyawanList.length > 0 && !resolvedPic
        );
        if (!picRaw.trim() || isUnknownPic) {
          reportMissingPicCount += 1;
          reportIssues.push({
            id: `rp-pic-${projectId}-${task.id}`,
            pillar: 'report_accuracy',
            kind: 'report_missing_or_unknown_pic',
            severity: 'warning',
            title: `${isUnknownPic ? 'PIC tak dikenal' : 'Tanpa PIC'}: ${task.task}`,
            detail: isUnknownPic
              ? `Kode PIC "${picRaw}" pada "${projLabel}" tidak ditemukan di master karyawan.`
              : `Tugas pada "${projLabel}" belum memiliki penanggung jawab untuk laporan.`,
            recommendation: 'Tetapkan PIC aktif yang sesuai divisi proyek.',
            sourceLabel: 'Laporan To-Do',
            canAutoFix: karyawanList.length > 0,
            targetRef: { projectId, taskId: task.id },
          });
        }

        const deadlineIso = parseAnyDateToIso(task.deadline);
        if (checkIsOverdueIso(deadlineIso, isTodoCompleted(task))) {
          reportOverdueCount += 1;
          reportIssues.push({
            id: `rp-od-${projectId}-${task.id}`,
            pillar: 'report_accuracy',
            kind: 'report_overdue_active',
            severity: 'critical',
            title: `Melewati tenggat: ${task.task}`,
            detail: `Proyek "${projLabel}" · tenggat ${task.deadline} masih aktif.`,
            recommendation: 'Tinjau ulang status penyelesaian di Laporan To-Do.',
            sourceLabel: 'Laporan To-Do',
            canAutoFix: false,
            targetRef: { projectId, taskId: task.id },
          });
        }
      }
    });
  });

  // Timeline tasks appearing in ReportTodoListView
  timelineTasks.forEach((tt) => {
    reportTotalRows += 1;
    const isCrossDup = todoTitleSet.has(`${tt.projectId}::${norm(tt.taskTitle)}`);
    if (isCrossDup) {
      reportIssues.push({
        id: `rp-dup-${tt.id}`,
        pillar: 'report_accuracy',
        kind: 'report_duplicate_cross_source',
        severity: 'info',
        title: `Judul ganda To-Do & Timeline: ${tt.taskTitle}`,
        detail: `Item muncul pada daftar To-Do proyek "${tt.projectName}" sekaligus milestone Timeline.`,
        recommendation: 'Tampilan Laporan To-Do menandai sumber data agar tidak terhitung ganda saat rekap.',
        sourceLabel: 'Laporan To-Do',
        canAutoFix: false,
        targetRef: { timelineTaskId: tt.id, projectId: tt.projectId },
      });
    }

    const hasExplicitDeadline =
      Boolean(tt.deadlineDate && tt.deadlineDate.trim() && tt.deadlineDate.trim() !== '-');
    if (!hasExplicitDeadline) {
      reportIssues.push({
        id: `rp-tldl-${tt.id}`,
        pillar: 'report_accuracy',
        kind: 'report_missing_timeline_deadline',
        severity: 'warning',
        title: `Tenggat eksplisit Timeline kosong: ${tt.taskTitle}`,
        detail: `Milestone "${tt.projectName}" belum memiliki teks deadlineDate eksplisit.`,
        recommendation: `Isi otomatis dari jadwal (${formatDisplayDeadlineFromTimelineTask(tt)}).`,
        sourceLabel: 'Laporan To-Do',
        canAutoFix: true,
        targetRef: { timelineTaskId: tt.id, projectId: tt.projectId },
      });
    }

    const resolvedPic = karyawanLookup.resolve(tt.idKaryawanAssignJob || tt.picName);
    if ((!tt.idKaryawanAssignJob && !tt.picName) || (karyawanList.length > 0 && !resolvedPic)) {
      reportMissingPicCount += 1;
      reportIssues.push({
        id: `rp-tlpic-${tt.id}`,
        pillar: 'report_accuracy',
        kind: 'report_missing_or_unknown_pic',
        severity: 'warning',
        title: `PIC Timeline perlu dilengkapi: ${tt.taskTitle}`,
        detail: `Milestone "${tt.projectName}" (${tt.divisi}) tidak merujuk PIC valid di master karyawan.`,
        recommendation: 'Tetapkan PIC aktif sesuai divisi milestone.',
        sourceLabel: 'Laporan To-Do',
        canAutoFix: karyawanList.length > 0,
        targetRef: { timelineTaskId: tt.id, projectId: tt.projectId },
      });
    }

    const tlDeadlineIso =
      parseAnyDateToIso(tt.deadlineDate) || deriveIsoDeadlineFromTimelineTask(tt);
    if (checkIsOverdueIso(tlDeadlineIso, Boolean(tt.completed))) {
      reportOverdueCount += 1;
    }
  });

  // --- PILAR 4: Kesinambungan Sinyal Lintas Modul ---
  const fixableInP123 =
    kanbanIssues.filter((i) => i.canAutoFix).length +
    timelineIssues.filter((i) => i.canAutoFix).length +
    reportIssues.filter((i) => i.canAutoFix).length;

  if (fixableInP123 > 0) {
    syncIssues.push({
      id: 'sync-pipeline-all',
      pillar: 'cross_module_sync',
      kind: 'sync_pipeline_pending',
      severity: fixableInP123 >= 5 ? 'critical' : 'warning',
      title: `${fixableInP123} perbaikan lintas modul siap dijalankan`,
      detail: `Orkestrasi 1-klik akan merapikan Kartu Kanban → merekonsiliasi Real Timeline → melengkapi Laporan To-Do & memancarkan event pembaruan ke Beranda.`,
      recommendation: 'Jalankan "Sinkron & Pulihkan Semua" untuk menjaga ketiga modul tetap konsisten.',
      sourceLabel: 'Bus Event Lintas Modul',
      canAutoFix: true,
    });
  }

  const allIssues = [
    ...kanbanIssues,
    ...timelineIssues,
    ...reportIssues,
    ...syncIssues,
  ];
  const criticalCount = allIssues.filter((i) => i.severity === 'critical').length;
  const warningCount = allIssues.filter((i) => i.severity === 'warning').length;
  const autoFixableCount = allIssues.filter((i) => i.canAutoFix).length;

  const totalBaseIssues =
    kanbanIssues.length + timelineIssues.length + reportIssues.length;
  const weightedPenalty = criticalCount * 6 + warningCount * 2.5 + Math.max(0, totalBaseIssues - criticalCount - warningCount) * 0.5;
  const healthScorePct = Math.max(
    0,
    Math.min(100, Math.round(100 - Math.min(85, weightedPenalty)))
  );

  return {
    kanbanIssues,
    timelineIssues,
    reportIssues,
    syncIssues,
    allIssues,
    pillar1IssueCount: kanbanIssues.length,
    pillar2IssueCount: timelineIssues.length,
    pillar3IssueCount: reportIssues.length,
    pillar4IssueCount: syncIssues.length,
    totalIssueCount: totalBaseIssues,
    criticalCount,
    warningCount,
    autoFixableCount,
    healthScorePct,
    summaryMetrics: {
      totalCards: cards.length,
      orphanCardCount,
      duplicateGroupCount,
      driftCardCount,
      totalTimelineTasks: timelineTasks.length,
      reconciliationDriftCount,
      reportTotalRows,
      reportMissingPicCount,
      reportOverdueCount,
      lastEvaluatedAt: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    },
  };
}

// --- 1-CLICK HEALERS ---

export function executeOneClickHealKanbanCards(params: {
  cards?: PapanTrelloCard[];
  projectTodos?: Record<string, TodoTaskItem[]>;
  projects?: ProjectItem[];
  karyawanList?: KaryawanItem[];
  targetIssueId?: string;
  onUpdateCards?: (next: PapanTrelloCard[]) => void;
  actorName?: string;
}): {
  updatedCards: PapanTrelloCard[];
  orphansRemoved: number;
  duplicatesMerged: number;
  driftsAligned: number;
  kendalaFilled: number;
  picsFilled: number;
  deadlinesFixed: number;
} {
  const cards = params.cards ?? getPapanTrelloCardsFromStorage();
  const projectTodos = params.projectTodos ?? getAllProjectTodos();
  const projects = params.projects ?? [];
  const karyawanList = params.karyawanList ?? [];
  const projectMap = new Map<string, ProjectItem>(projects.map((p) => [p.id, p]));
  const karyawanLookup = buildKaryawanLookup(karyawanList);

  const digest = buildKanbanTimelineReportGovernanceDigest({
    cards,
    projectTodos,
    projects,
    karyawanList,
  });

  const issuesToFix = params.targetIssueId
    ? digest.kanbanIssues.filter((i) => i.id === params.targetIssueId)
    : digest.kanbanIssues;

  const removeIds = new Set<string>();
  const patchMap = new Map<string, PapanTrelloCard>();
  const cardById = new Map<string, PapanTrelloCard>(cards.map((c) => [c.id, c]));

  let orphansRemoved = 0;
  let duplicatesMerged = 0;
  let driftsAligned = 0;
  let kendalaFilled = 0;
  let picsFilled = 0;
  let deadlinesFixed = 0;

  issuesToFix.forEach((issue) => {
    const ref = issue.targetRef;
    if (!ref?.cardId) return;

    if (issue.kind === 'kanban_orphan') {
      removeIds.add(ref.cardId);
      orphansRemoved += 1;
      return;
    }

    if (issue.kind === 'kanban_duplicate' && ref.duplicateCardIds) {
      const keeper = patchMap.get(ref.cardId) || cardById.get(ref.cardId);
      if (keeper) {
        let mergedNote = keeper.kendalaKeterangan || '';
        let mergedHistory = keeper.riwayatTanggalPengerjaan || '';
        let mergedStart = keeper.tanggalMulai;
        let mergedEnd = keeper.tanggalSelesai;
        let hasKendala = keeper.hasKendala;

        ref.duplicateCardIds.forEach((dupId) => {
          const dup = cardById.get(dupId);
          if (dup) {
            if (!mergedNote && dup.kendalaKeterangan) mergedNote = dup.kendalaKeterangan;
            if (!mergedHistory && dup.riwayatTanggalPengerjaan) mergedHistory = dup.riwayatTanggalPengerjaan;
            if (!mergedStart && dup.tanggalMulai) mergedStart = dup.tanggalMulai;
            if (!mergedEnd && dup.tanggalSelesai) mergedEnd = dup.tanggalSelesai;
            if (dup.hasKendala) hasKendala = true;
          }
          removeIds.add(dupId);
          duplicatesMerged += 1;
        });

        patchMap.set(
          keeper.id,
          stripUndefinedForFirestore({
            ...keeper,
            hasKendala,
            kendalaKeterangan: mergedNote || undefined,
            riwayatTanggalPengerjaan: mergedHistory || undefined,
            tanggalMulai: mergedStart,
            tanggalSelesai: mergedEnd,
          })
        );
      }
      return;
    }

    const current = patchMap.get(ref.cardId) || cardById.get(ref.cardId);
    if (!current || removeIds.has(current.id)) return;

    if (issue.kind === 'kanban_stage_drift') {
      const todoRef = resolveTodoRefForCard(current, projectTodos);
      let nextStage = current.stage;
      let nextStatus = current.statusPengerjaan;

      if (todoRef) {
        const target = todoRef.subTask || todoRef.task;
        if (isTodoCompleted(target)) {
          nextStage = 'selesai_pending';
          nextStatus = current.statusPengerjaan === 'pending' ? 'pending' : 'selesai';
        } else if (isTodoOngoing(target)) {
          nextStage = 'ongoing';
          nextStatus = 'ongoing';
        } else {
          nextStage = current.isNonProyek
            ? 'not_started_non_proyek'
            : 'not_started_proyek_sapa';
          nextStatus = 'belum_mulai';
        }
      } else {
        if (current.stage === 'ongoing') nextStatus = 'ongoing';
        else if (current.stage === 'selesai_pending') {
          nextStatus = current.statusPengerjaan === 'pending' ? 'pending' : 'selesai';
        } else {
          nextStatus = 'belum_mulai';
        }
      }

      patchMap.set(
        current.id,
        stripUndefinedForFirestore({
          ...current,
          stage: nextStage,
          statusPengerjaan: nextStatus,
        })
      );
      driftsAligned += 1;
    } else if (issue.kind === 'kanban_empty_kendala') {
      patchMap.set(
        current.id,
        stripUndefinedForFirestore({
          ...current,
          kendalaKeterangan: `Perlu klarifikasi kendala oleh PIC (${current.karyawanNama || current.idKaryawan || 'Tim'})`,
        })
      );
      kendalaFilled += 1;
    } else if (issue.kind === 'kanban_missing_pic') {
      const todoRef = resolveTodoRefForCard(current, projectTodos);
      const todoPicRaw = todoRef?.subTask?.idKaryawanAssignJob || todoRef?.task?.idKaryawanAssignJob;
      const resolved =
        karyawanLookup.resolve(todoPicRaw) ||
        pickFallbackKaryawan(karyawanList, current.divisi);
      patchMap.set(
        current.id,
        stripUndefinedForFirestore({
          ...current,
          idKaryawan: resolved?.kodeKaryawan || resolved?.id || todoPicRaw || '00001',
          karyawanNama: resolved?.namaPanggilan || resolved?.namaLengkap || 'Admin Tim',
          karyawanInitial:
            resolved?.avatarInitial ||
            (resolved?.namaLengkap || 'A').charAt(0).toUpperCase(),
        })
      );
      picsFilled += 1;
    } else if (issue.kind === 'kanban_invalid_deadline') {
      const todoRef = resolveTodoRefForCard(current, projectTodos);
      const proj = current.projectId ? projectMap.get(current.projectId) : undefined;
      const rawDl =
        todoRef?.subTask?.deadline ||
        todoRef?.task?.deadline ||
        proj?.deadline ||
        proj?.tanggalEnd;
      const formatted = rawDl ? formatCardDeadline(rawDl) : formatCardDeadline(new Date().toISOString().slice(0, 10));
      patchMap.set(
        current.id,
        stripUndefinedForFirestore({
          ...current,
          deadline: formatted,
        })
      );
      deadlinesFixed += 1;
    }
  });

  const updatedCards = cards
    .filter((c) => !removeIds.has(c.id))
    .map((c) => patchMap.get(c.id) || c);

  const totalFixed =
    orphansRemoved +
    duplicatesMerged +
    driftsAligned +
    kendalaFilled +
    picsFilled +
    deadlinesFixed;

  if (totalFixed > 0) {
    if (params.onUpdateCards) {
      params.onUpdateCards(updatedCards);
    }
    savePapanTrelloCardsToStorage(updatedCards);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: params.targetIssueId || 'KANBAN-HEAL-ALL',
      recordTitle: 'Perbaikan 1-Klik Papan Kanban',
      actionType: 'Ubah',
      field: 'Sinkronisasi Kartu Kanban',
      oldValue: `${totalFixed} isu terdeteksi`,
      newValue: `${orphansRemoved} yatim, ${duplicatesMerged} duplikat, ${driftsAligned} drift, ${picsFilled} PIC, ${kendalaFilled} kendala, ${deadlinesFixed} tenggat`,
      alasan: 'Aksi perbaikan otomatis Kendali Terpadu Kanban',
      author: params.actorName || 'Admin YPPLN',
    });
    emitKanbanTimelineReportUpdated();
  }

  return {
    updatedCards,
    orphansRemoved,
    duplicatesMerged,
    driftsAligned,
    kendalaFilled,
    picsFilled,
    deadlinesFixed,
  };
}

export function executeOneClickHealTimelineReconciliation(params: {
  timelineTasks?: SapaTimelineTask[];
  cards?: PapanTrelloCard[];
  karyawanList?: KaryawanItem[];
  targetIssueId?: string;
  onUpdateTimelineTasks?: (next: SapaTimelineTask[]) => void;
  actorName?: string;
}): {
  updatedTimelineTasks: SapaTimelineTask[];
  boundsNormalized: number;
  realTimelinesSynced: number;
  statusesAligned: number;
  picDivisiAligned: number;
} {
  const timelineTasks = params.timelineTasks ?? loadTimelineTasks();
  const cards = params.cards ?? getPapanTrelloCardsFromStorage();
  const karyawanList = params.karyawanList ?? [];
  const karyawanLookup = buildKaryawanLookup(karyawanList);

  const digest = buildKanbanTimelineReportGovernanceDigest({
    cards,
    timelineTasks,
    karyawanList,
  });

  const issuesToFix = params.targetIssueId
    ? digest.timelineIssues.filter((i) => i.id === params.targetIssueId)
    : digest.timelineIssues;

  const taskPatchMap = new Map<string, SapaTimelineTask>(
    timelineTasks.map((t) => [t.id, t])
  );

  let boundsNormalized = 0;
  let realTimelinesSynced = 0;
  let statusesAligned = 0;
  let picDivisiAligned = 0;

  issuesToFix.forEach((issue) => {
    const tId = issue.targetRef?.timelineTaskId;
    if (!tId) return;
    const current = taskPatchMap.get(tId);
    if (!current) return;
    const matchedCard = findMatchedTrelloCard(current, cards);

    if (issue.kind === 'timeline_invalid_bounds') {
      taskPatchMap.set(
        tId,
        stripUndefinedForFirestore({
          ...current,
          realStartMonth: Math.max(0, Math.min(11, current.realStartMonth ?? current.startMonth ?? 0)),
          realStartWeek: Math.max(1, Math.min(4, current.realStartWeek ?? current.startWeek ?? 1)),
          realDurationWeeks: Math.max(1, current.realDurationWeeks ?? current.durationWeeks ?? 1),
        })
      );
      boundsNormalized += 1;
    } else if (issue.kind === 'timeline_missing_real') {
      const startInfo = parseCardDayMonth(matchedCard?.tanggalMulai);
      const endInfo = parseCardDayMonth(matchedCard?.tanggalSelesai);
      const realStartMonth = startInfo?.month ?? current.startMonth ?? 0;
      const realStartWeek = startInfo?.week ?? current.startWeek ?? 1;
      const realDurationWeeks =
        startInfo && endInfo && endInfo.score >= startInfo.score
          ? Math.max(1, endInfo.score - startInfo.score + 1)
          : Math.max(1, current.durationWeeks || 2);

      taskPatchMap.set(
        tId,
        stripUndefinedForFirestore({
          ...current,
          realStartMonth,
          realStartWeek,
          realDurationWeeks,
        })
      );
      realTimelinesSynced += 1;
    } else if (issue.kind === 'timeline_status_drift' && matchedCard) {
      taskPatchMap.set(
        tId,
        stripUndefinedForFirestore({
          ...current,
          completed: isCardCompleted(matchedCard),
        })
      );
      statusesAligned += 1;
    } else if (issue.kind === 'timeline_pic_divisi_drift' && matchedCard) {
      const kbPic = karyawanLookup.resolve(matchedCard.idKaryawan || matchedCard.karyawanNama);
      taskPatchMap.set(
        tId,
        stripUndefinedForFirestore({
          ...current,
          idKaryawanAssignJob: kbPic?.id || current.idKaryawanAssignJob,
          picName:
            kbPic?.namaLengkap ||
            matchedCard.karyawanNama ||
            current.picName,
          divisi: matchedCard.divisi || current.divisi,
        })
      );
      picDivisiAligned += 1;
    }
  });

  const updatedTimelineTasks = timelineTasks.map(
    (t) => taskPatchMap.get(t.id) || t
  );
  const totalFixed =
    boundsNormalized + realTimelinesSynced + statusesAligned + picDivisiAligned;

  if (totalFixed > 0) {
    saveTimelineTasks(updatedTimelineTasks);
    if (params.onUpdateTimelineTasks) {
      params.onUpdateTimelineTasks(updatedTimelineTasks);
    }
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: params.targetIssueId || 'TIMELINE-RECONCILE-ALL',
      recordTitle: 'Rekonsiliasi 1-Klik Kegiatan vs Timeline',
      actionType: 'Ubah',
      field: 'Real Timeline & Status',
      oldValue: `${totalFixed} deviasi terdeteksi`,
      newValue: `${realTimelinesSynced} real timeline, ${statusesAligned} status, ${picDivisiAligned} PIC/divisi, ${boundsNormalized} rentang`,
      alasan: 'Aksi rekonsiliasi otomatis Kendali Terpadu Timeline',
      author: params.actorName || 'Admin YPPLN',
    });
    emitKanbanTimelineReportUpdated();
  }

  return {
    updatedTimelineTasks,
    boundsNormalized,
    realTimelinesSynced,
    statusesAligned,
    picDivisiAligned,
  };
}

export function executeOneClickHealReportAccuracy(params: {
  projectTodos?: Record<string, TodoTaskItem[]>;
  timelineTasks?: SapaTimelineTask[];
  projects?: ProjectItem[];
  karyawanList?: KaryawanItem[];
  targetIssueId?: string;
  onUpdateAllProjectTodos?: (next: Record<string, TodoTaskItem[]>) => void;
  onUpdateTimelineTasks?: (next: SapaTimelineTask[]) => void;
  actorName?: string;
}): {
  updatedProjectTodos: Record<string, TodoTaskItem[]>;
  updatedTimelineTasks: SapaTimelineTask[];
  picsFilled: number;
  deadlinesDerived: number;
} {
  const projectTodos = params.projectTodos ?? getAllProjectTodos();
  const timelineTasks = params.timelineTasks ?? loadTimelineTasks();
  const projects = params.projects ?? [];
  const karyawanList = params.karyawanList ?? [];
  const projectMap = new Map<string, ProjectItem>(projects.map((p) => [p.id, p]));

  const digest = buildKanbanTimelineReportGovernanceDigest({
    projectTodos,
    timelineTasks,
    projects,
    karyawanList,
  });

  const issuesToFix = (
    params.targetIssueId
      ? digest.reportIssues.filter((i) => i.id === params.targetIssueId)
      : digest.reportIssues
  ).filter((i) => i.canAutoFix);

  const nextTodos: Record<string, TodoTaskItem[]> = { ...projectTodos };
  const tlMap = new Map<string, SapaTimelineTask>(timelineTasks.map((t) => [t.id, t]));

  let picsFilled = 0;
  let deadlinesDerived = 0;
  let todosChanged = false;
  let timelineChanged = false;

  issuesToFix.forEach((issue) => {
    const ref = issue.targetRef;
    if (!ref) return;

    if (issue.kind === 'report_missing_timeline_deadline' && ref.timelineTaskId) {
      const tt = tlMap.get(ref.timelineTaskId);
      if (tt) {
        tlMap.set(
          ref.timelineTaskId,
          stripUndefinedForFirestore({
            ...tt,
            deadlineDate: formatDisplayDeadlineFromTimelineTask(tt),
          })
        );
        deadlinesDerived += 1;
        timelineChanged = true;
      }
      return;
    }

    if (issue.kind === 'report_missing_or_unknown_pic') {
      if (ref.timelineTaskId) {
        const tt = tlMap.get(ref.timelineTaskId);
        if (tt) {
          const fallback = pickFallbackKaryawan(karyawanList, tt.divisi);
          if (fallback) {
            tlMap.set(
              ref.timelineTaskId,
              stripUndefinedForFirestore({
                ...tt,
                idKaryawanAssignJob: fallback.id,
                picName: fallback.namaLengkap,
              })
            );
            picsFilled += 1;
            timelineChanged = true;
          }
        }
      } else if (ref.projectId && ref.taskId && nextTodos[ref.projectId]) {
        const proj = projectMap.get(ref.projectId);
        const list = nextTodos[ref.projectId].map((task) => {
          if (task.id !== ref.taskId) return task;
          const fallback = pickFallbackKaryawan(
            karyawanList,
            task.divisi || proj?.divisi
          );
          if (!fallback) return task;
          const assignedCode = fallback.kodeKaryawan || fallback.id;
          if (ref.subTaskId && Array.isArray(task.subTasks)) {
            picsFilled += 1;
            todosChanged = true;
            return stripUndefinedForFirestore({
              ...task,
              subTasks: task.subTasks.map((st) =>
                st.id === ref.subTaskId
                  ? stripUndefinedForFirestore({
                      ...st,
                      idKaryawanAssignJob: assignedCode,
                    })
                  : st
              ),
            });
          }
          picsFilled += 1;
          todosChanged = true;
          return stripUndefinedForFirestore({
            ...task,
            idKaryawanAssignJob: assignedCode,
          });
        });
        nextTodos[ref.projectId] = list;
      }
    }
  });

  const updatedTimelineTasks = timelineTasks.map((t) => tlMap.get(t.id) || t);

  if (todosChanged) {
    replaceAllProjectTodos(nextTodos);
    params.onUpdateAllProjectTodos?.(nextTodos);
  }
  if (timelineChanged) {
    saveTimelineTasks(updatedTimelineTasks);
    params.onUpdateTimelineTasks?.(updatedTimelineTasks);
  }

  if (todosChanged || timelineChanged) {
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: params.targetIssueId || 'REPORT-TODO-HEAL-ALL',
      recordTitle: 'Perbaikan 1-Klik Akurasi Laporan To-Do',
      actionType: 'Ubah',
      field: 'PIC & Tenggat Laporan',
      oldValue: `${picsFilled + deadlinesDerived} celah data`,
      newValue: `${picsFilled} PIC dilengkapi, ${deadlinesDerived} tenggat Timeline diturunkan`,
      alasan: 'Aksi perbaikan otomatis Kendali Terpadu Laporan To-Do',
      author: params.actorName || 'Admin YPPLN',
    });
    emitKanbanTimelineReportUpdated();
  }

  return {
    updatedProjectTodos: nextTodos,
    updatedTimelineTasks,
    picsFilled,
    deadlinesDerived,
  };
}

export function executeOneClickHealAllKanbanTimelineReport(params: {
  cards?: PapanTrelloCard[];
  timelineTasks?: SapaTimelineTask[];
  projectTodos?: Record<string, TodoTaskItem[]>;
  projects?: ProjectItem[];
  karyawanList?: KaryawanItem[];
  onUpdateCards?: (next: PapanTrelloCard[]) => void;
  onUpdateTimelineTasks?: (next: SapaTimelineTask[]) => void;
  onUpdateAllProjectTodos?: (next: Record<string, TodoTaskItem[]>) => void;
  actorName?: string;
}): {
  kanbanFixed: number;
  timelineFixed: number;
  reportFixed: number;
} {
  // Ordered orchestration: 1) Kanban -> 2) Timeline -> 3) Report
  const kbRes = executeOneClickHealKanbanCards({
    cards: params.cards,
    projectTodos: params.projectTodos,
    projects: params.projects,
    karyawanList: params.karyawanList,
    onUpdateCards: params.onUpdateCards,
    actorName: params.actorName,
  });

  const tlRes = executeOneClickHealTimelineReconciliation({
    timelineTasks: params.timelineTasks,
    cards: kbRes.updatedCards,
    karyawanList: params.karyawanList,
    onUpdateTimelineTasks: params.onUpdateTimelineTasks,
    actorName: params.actorName,
  });

  const rpRes = executeOneClickHealReportAccuracy({
    projectTodos: params.projectTodos,
    timelineTasks: tlRes.updatedTimelineTasks,
    projects: params.projects,
    karyawanList: params.karyawanList,
    onUpdateAllProjectTodos: params.onUpdateAllProjectTodos,
    onUpdateTimelineTasks: params.onUpdateTimelineTasks,
    actorName: params.actorName,
  });

  emitKanbanTimelineReportUpdated();

  return {
    kanbanFixed:
      kbRes.orphansRemoved +
      kbRes.duplicatesMerged +
      kbRes.driftsAligned +
      kbRes.kendalaFilled +
      kbRes.picsFilled +
      kbRes.deadlinesFixed,
    timelineFixed:
      tlRes.boundsNormalized +
      tlRes.realTimelinesSynced +
      tlRes.statusesAligned +
      tlRes.picDivisiAligned,
    reportFixed: rpRes.picsFilled + rpRes.deadlinesDerived,
  };
}
