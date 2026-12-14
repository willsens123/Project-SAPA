import {
  AppView,
  ComplaintItem,
  CutiKaryawanItem,
  DivisiItem,
  JenisProyekItem,
  KaryawanItem,
  ListPMItem,
  MutasiItem,
  MutasiLinkedTransaction,
  PengeluaranItem,
  ProjectItem,
  TodoTaskItem,
} from '../types';
import {
  CoaAccount,
  INITIAL_COA_LIST,
  JournalApprovalOverride,
  JournalEntry,
  generateJournalsFromMutasi,
  loadCoaList,
  loadJournalApprovals,
  loadReversalJournals,
  saveBatchJournalApprovals,
  saveCoaList,
  verifyAllJournalsBalanced,
} from '../accountingData';
import { SalurOrder, SalurProduct, getStoredSalurProducts } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { INITIAL_ITEM_DONASI_EVENTS, ItemDonasiEvent } from '../itemDonasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { INITIAL_ITEM_AJAR_EVENTS, ItemAjarEvent } from '../itemAjarData';
import { KebutuhanPengeluaranItem } from '../kebutuhanPengeluaranData';
import { PosPengeluaranGroup } from '../posPengeluaranData';
import { parseFinancialDateToIso } from './financialDateFilter';
import { parseMoneySafe } from './mutasiAutoMatcher';
import {
  ProjectFinancialSummary,
  computeProjectFinancialReport,
} from './projectFinancialReportHelper';
import {
  DivisionPerformanceRow,
  ExecutivePortalDigest,
  buildExecutivePortalDigest,
} from './executiveAnalyticsHelper';
import { notifyJournalAuditUpdated } from './reconciliationJournalAuditHelper';
import { dispatchAuditEvent } from './auditEventBus';

export const EXECUTIVE_REPORT_AUDIT_UPDATED_EVENT =
  'yppln_executive_report_audit_updated_v1';

export type ExecutiveReportSeverity = 'kritis' | 'tinjau';

export interface ClosingReadinessIssueItem {
  id: string;
  issueType:
    | 'pending_journal_approval'
    | 'unbalanced_journal'
    | 'negative_bank_coa_balance'
    | 'fallback_coa_posting';
  severity: ExecutiveReportSeverity;
  title: string;
  reason: string;
  targetTab: 'jurnal' | 'saldoPerRekening' | 'coa';
  nomorJurnal?: string;
  noAkun?: string;
  amount: number;
  canAutoFix: boolean;
}

export interface ProjectPnlAttributionIssueItem {
  id: string;
  issueType:
    | 'unassigned_project_attribution'
    | 'done_project_uncollected_piutang'
    | 'project_deficit_margin';
  severity: ExecutiveReportSeverity;
  source: 'salur' | 'donasi' | 'ajar' | 'pengeluaran' | 'mutasi' | 'project';
  recordId: string;
  kode: string;
  title: string;
  reason: string;
  amount: number;
  matchedProjectId?: string;
  matchedProjectName?: string;
  canAutoFix: boolean;
}

export interface CrossReportConsistencyIssueItem {
  id: string;
  issueType:
    | 'unparseable_financial_date'
    | 'paid_order_unlinked_mutasi'
    | 'pengeluaran_unlinked_mutasi';
  severity: ExecutiveReportSeverity;
  source: 'salur' | 'donasi' | 'ajar' | 'pengeluaran' | 'mutasi';
  recordId: string;
  kode: string;
  title: string;
  reason: string;
  amount: number;
  suggestedDate?: string;
  suggestedMutasiId?: string;
  suggestedMutasiLabel?: string;
  canAutoFix: boolean;
}

export interface LeadershipKpiIssueItem {
  id: string;
  issueType:
    | 'missing_project_division'
    | 'done_project_unfinished_todos'
    | 'critical_division_health'
    | 'unresolved_open_complaint';
  severity: ExecutiveReportSeverity;
  recordId: string;
  divisionCode: string;
  title: string;
  reason: string;
  suggestedDivision?: string;
  project?: ProjectItem;
  targetView: AppView;
  canAutoFix: boolean;
}

export interface ExecutiveReportAuditDigest {
  generatedAt: string;
  // Pillar 1: Kesiapan Tutup Buku COA & Jurnal
  closingIssues: ClosingReadinessIssueItem[];
  pillar1IssueCount: number;
  pendingApprovalCount: number;
  unbalancedJournalCount: number;
  // Pillar 2: Atribusi Laba Rugi & Arus Kas Proyek
  projectPnlIssues: ProjectPnlAttributionIssueItem[];
  pillar2IssueCount: number;
  unassignedRecoverableCount: number;
  unassignedTotalNominal: number;
  // Pillar 3: Konsistensi Lintas Laporan & Akrual vs Kas
  consistencyIssues: CrossReportConsistencyIssueItem[];
  pillar3IssueCount: number;
  unlinkedPaidOrderNominal: number;
  // Pillar 4: Kesiapan Rapor Divisi & KPI Pimpinan
  leadershipIssues: LeadershipKpiIssueItem[];
  pillar4IssueCount: number;
  criticalDivisionCount: number;
  // Aggregates
  totalIssueCount: number;
  totalAutoFixableCount: number;
  projectReportSummary: {
    totalPendapatan: number;
    totalBiaya: number;
    labaRugiBersih: number;
    arusKasBersih: number;
    unassignedCount: number;
  };
  executivePortalSummary: {
    netCashflow: number;
    projectOnTrackPct: number;
    todoCompletionPct: number;
    mutasiReconciledPct: number;
  };
}

export function emitExecutiveReportAuditUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(EXECUTIVE_REPORT_AUDIT_UPDATED_EVENT));
    notifyJournalAuditUpdated();
  } catch {
    // ignore
  }
}

export function loadItemDonasiEventsFromStorage(): ItemDonasiEvent[] {
  try {
    const raw = localStorage.getItem('yppln_item_donasi_events');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fallback
  }
  return INITIAL_ITEM_DONASI_EVENTS;
}

export function loadItemAjarEventsFromStorage(): ItemAjarEvent[] {
  try {
    const raw = localStorage.getItem('yppln_item_ajar_events');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // fallback
  }
  return INITIAL_ITEM_AJAR_EVENTS;
}

function norm(v?: string): string {
  return (v || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRupiahAny(val?: string | number | null): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  return parseMoneySafe(String(val || ''));
}

function findMatchingProjectDeterministic(
  projects: ProjectItem[],
  textHints: Array<string | undefined>,
  divisiList: DivisiItem[]
): ProjectItem | null {
  const combined = norm(textHints.filter(Boolean).join(' '));
  if (!combined) return null;

  // 1. Explicit full or partial project name match (>= 5 chars)
  const sortedByNameLen = [...projects].sort(
    (a, b) => (b.namaKegiatan || '').length - (a.namaKegiatan || '').length
  );
  for (const p of sortedByNameLen) {
    const pName = norm(p.namaKegiatan);
    if (pName.length >= 5 && combined.includes(pName)) {
      return p;
    }
  }

  // 2. Strong keyword tokens from project name (distinctive words >= 5 chars)
  const stopWords = new Set([
    'proyek',
    'kegiatan',
    'program',
    'divisi',
    'tahap',
    'tahun',
    'indonesia',
    'yayasan',
    'lamrim',
    'yppln',
    'acara',
    'cetak',
    'donasi',
    'buku',
  ]);
  const keywordHits: Array<{ project: ProjectItem; score: number }> = [];
  for (const p of projects) {
    const tokens = norm(p.namaKegiatan)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 5 && !stopWords.has(t));
    if (tokens.length === 0) continue;
    const matchedTokens = tokens.filter((tok) => combined.includes(tok));
    if (matchedTokens.length > 0) {
      keywordHits.push({ project: p, score: matchedTokens.length });
    }
  }
  keywordHits.sort((a, b) => b.score - a.score);
  if (
    keywordHits.length === 1 ||
    (keywordHits.length > 1 && keywordHits[0].score > keywordHits[1].score)
  ) {
    return keywordHits[0].project;
  }

  // 3. Unique jenisProyek match (>= 6 chars) if only 1 project matches that jenis
  for (const p of projects) {
    const jType = norm(p.jenisProyek);
    if (jType.length >= 6 && combined.includes(jType)) {
      const sameType = projects.filter((x) => norm(x.jenisProyek) === jType);
      if (sameType.length === 1) return p;
    }
  }

  // 4. Unique active project within explicitly mentioned division code
  for (const d of divisiList) {
    const code = norm(d.namaDivisi);
    if (code.length >= 2 && new RegExp(`\\b${code}\\b`, 'i').test(combined)) {
      const divProjects = projects.filter((x) => norm(x.divisi) === code);
      if (divProjects.length === 1) return divProjects[0];
    }
  }

  return null;
}

function inferProjectDivision(
  project: ProjectItem,
  divisiList: DivisiItem[]
): string {
  const hay = norm(`${project.namaKegiatan} ${project.jenisProyek} ${project.catatan || ''}`);
  if (
    hay.includes('donasi') ||
    hay.includes('patron') ||
    hay.includes('kathina') ||
    hay.includes('dana') ||
    hay.includes('galang')
  ) {
    return 'FUN';
  }
  if (
    hay.includes('buku') ||
    hay.includes('cetak') ||
    hay.includes('penerbit') ||
    hay.includes('terbit') ||
    hay.includes('naskah') ||
    hay.includes('salur')
  ) {
    return 'PNB';
  }
  if (
    hay.includes('retreat') ||
    hay.includes('ajar') ||
    hay.includes('kelas') ||
    hay.includes('kajian') ||
    hay.includes('seminar') ||
    hay.includes('acara') ||
    hay.includes('waisak')
  ) {
    return 'MAD';
  }
  if (
    hay.includes('keuangan') ||
    hay.includes('audit') ||
    hay.includes('akunt') ||
    hay.includes('pajak') ||
    hay.includes('kas')
  ) {
    return 'KEU';
  }
  const matchedDiv = divisiList.find((d) =>
    hay.includes(norm(d.namaDivisi))
  );
  if (matchedDiv) return matchedDiv.namaDivisi.toUpperCase();
  return divisiList[0]?.namaDivisi?.toUpperCase() || 'UMM';
}

function isOrderPaidSalur(order: SalurOrder): boolean {
  return (
    order.paymentStatus === 'Paid' ||
    (order.statusBadges || []).some((b) => norm(b).includes('paid')) ||
    Boolean(order.sayPaidData && order.sayPaidData.length > 0)
  );
}

function isOrderPaidBadges(badges?: string[], sayPaid?: unknown[]): boolean {
  return (
    (badges || []).some(
      (b) => norm(b).includes('paid') || norm(b).includes('lunas')
    ) || Boolean(sayPaid && sayPaid.length > 0)
  );
}

function isTodoCompleted(t: TodoTaskItem): boolean {
  if (t.completed || t.status === 'completed' || t.statusPengerjaan === 'selesai') {
    return true;
  }
  if (Array.isArray(t.subTasks) && t.subTasks.length > 0) {
    return t.subTasks.every(
      (st) => st.completed || st.status === 'completed' || st.statusPengerjaan === 'selesai'
    );
  }
  return false;
}

export interface BuildExecutiveReportAuditInput {
  projects: ProjectItem[];
  todoTasks: Record<string, TodoTaskItem[]>;
  divisiList: DivisiItem[];
  karyawanList: KaryawanItem[];
  cutiKaryawanList: CutiKaryawanItem[];
  salurOrders: SalurOrder[];
  salurItems: SalurProduct[];
  donasiOrders: DonasiOrder[];
  itemDonasiEvents?: ItemDonasiEvent[];
  transaksiAjarList: TransaksiAjarItem[];
  itemAjarEvents?: ItemAjarEvent[];
  mutasiItems: MutasiItem[];
  pengeluaranList: PengeluaranItem[];
  listPMList: ListPMItem[];
  complaints: ComplaintItem[];
  coaList?: CoaAccount[];
  kebutuhanPengeluaranList?: KebutuhanPengeluaranItem[];
  posPengeluaranList?: PosPengeluaranGroup[];
  jenisProyekList?: JenisProyekItem[];
  journalEntries?: JournalEntry[];
  divisionFilter?: string;
}

export function buildExecutiveReportAuditDigest(
  input: BuildExecutiveReportAuditInput
): ExecutiveReportAuditDigest {
  const coaList = input.coaList && input.coaList.length > 0 ? input.coaList : loadCoaList();
  const reversals = loadReversalJournals();
  const approvals = loadJournalApprovals();
  const itemDonasiEvents = input.itemDonasiEvents || loadItemDonasiEventsFromStorage();
  const itemAjarEvents = input.itemAjarEvents || loadItemAjarEventsFromStorage();

  const journalEntries =
    input.journalEntries ||
    generateJournalsFromMutasi(
      input.mutasiItems,
      input.pengeluaranList,
      reversals,
      coaList,
      input.salurOrders,
      input.donasiOrders,
      input.kebutuhanPengeluaranList || [],
      input.posPengeluaranList || [],
      input.projects,
      input.jenisProyekList || [],
      input.transaksiAjarList
    );

  // ==================== PILLAR 1: TUTUP BUKU COA & JURNAL ====================
  const closingIssues: ClosingReadinessIssueItem[] = [];
  const balanceStats = verifyAllJournalsBalanced(journalEntries);

  journalEntries.forEach((j) => {
    const isApproved =
      j.statusPersetujuan === 'Disetujui' || Boolean(approvals[j.nomorJurnal]);
    const entryNominal =
      j.totalDebet ?? j.lines.reduce((s, l) => s + (l.nominalDebet || 0), 0);

    if (!isApproved && !j.isReversed) {
      closingIssues.push({
        id: `close-approve-${j.id}`,
        issueType: 'pending_journal_approval',
        severity: 'tinjau',
        title: `${j.nomorJurnal} (${j.statusPersetujuan})`,
        reason: `Jurnal "${j.keteranganTransaksi || j.sumberTransaksi}" belum berstatus Disetujui sebelum tutup buku periode.`,
        targetTab: 'jurnal',
        nomorJurnal: j.nomorJurnal,
        amount: entryNominal,
        canAutoFix: true,
      });
    }

    const totalD = j.lines.reduce((s, l) => s + (l.nominalDebet || 0), 0);
    const totalK = j.lines.reduce((s, l) => s + (l.nominalKredit || 0), 0);
    if (Math.abs(totalD - totalK) > 0 || j.isBalanced === false) {
      closingIssues.push({
        id: `close-unbal-${j.id}`,
        issueType: 'unbalanced_journal',
        severity: 'kritis',
        title: `Selisih Jurnal ${j.nomorJurnal}`,
        reason: `Debet (Rp${totalD.toLocaleString('id-ID')}) tidak sama dengan Kredit (Rp${totalK.toLocaleString('id-ID')}).`,
        targetTab: 'jurnal',
        nomorJurnal: j.nomorJurnal,
        amount: Math.abs(totalD - totalK),
        canAutoFix: false,
      });
    }

    if (!j.isReversed && !j.isReversalEntry) {
      const hasFallback = j.lines.some((l) => {
        const code = l.kodeAkunDb || l.kodeAkunKr || '';
        return code === '49999' || code === '69999';
      });
      if (hasFallback && entryNominal > 0) {
        closingIssues.push({
          id: `close-fallback-${j.id}`,
          issueType: 'fallback_coa_posting',
          severity: 'tinjau',
          title: `Akun Penampung Umum (${j.nomorJurnal})`,
          reason: `Jurnal "${j.keteranganTransaksi}" masih memakai akun penampung 49999/69999; tinjau klasifikasi akun manajemen.`,
          targetTab: 'jurnal',
          nomorJurnal: j.nomorJurnal,
          amount: entryNominal,
          canAutoFix: false,
        });
      }
    }
  });

  // Check bank COA balances matching LaporanKeuanganView
  const bankAccCodes = [
    { code: '10001', name: 'Kas BCA Penerbitan', fallbackInitial: 641221612 },
    { code: '10003', name: 'Kas BCA Operasional Dharma', fallbackInitial: -1739794709 },
    { code: '10002', name: 'Kas BCA Kegiatan Retret', fallbackInitial: 2104168288 },
    { code: '10004', name: 'Kas BCA Operasional Non-Dharma', fallbackInitial: -48552203 },
    { code: '10101', name: 'Kas Tunai Penerbitan', fallbackInitial: 2000000 },
    { code: '10103', name: 'Kas Tunai Operasional', fallbackInitial: 10000000 },
  ];
  bankAccCodes.forEach((b) => {
    const coaAcc = coaList.find((c) => c.noAkun === b.code);
    const initial = coaAcc ? coaAcc.saldoAwalDebet : b.fallbackInitial;
    let d = 0;
    let k = 0;
    journalEntries.forEach((e) => {
      e.lines.forEach((l) => {
        if (l.kodeAkunDb === b.code) d += l.nominalDebet || 0;
        if (l.kodeAkunKr === b.code) k += l.nominalKredit || 0;
      });
    });
    const ending = initial + d - k;
    if (ending < 0) {
      closingIssues.push({
        id: `close-negbank-${b.code}`,
        issueType: 'negative_bank_coa_balance',
        severity: 'tinjau',
        title: `Saldo Negatif ${b.code} · ${b.name}`,
        reason: `Saldo akhir buku akun ${b.name} tercatat negatif (Rp${ending.toLocaleString('id-ID')}); perlu pemindahbukuan / penyesuaian saldo awal.`,
        targetTab: 'saldoPerRekening',
        noAkun: b.code,
        amount: Math.abs(ending),
        canAutoFix: false,
      });
    }
  });

  // ==================== PILLAR 2: ATRIBUSI LABA RUGI & ARUS KAS PROYEK ====================
  const projectReport = computeProjectFinancialReport({
    projects: input.projects,
    salurOrders: input.salurOrders,
    salurItems: input.salurItems,
    donasiOrders: input.donasiOrders,
    itemDonasiEvents,
    transaksiAjarList: input.transaksiAjarList,
    itemAjarEvents,
    mutasiItems: input.mutasiItems,
    pengeluaranList: input.pengeluaranList,
    includeUnassignedInTotals: false,
  });

  const projectPnlIssues: ProjectPnlAttributionIssueItem[] = [];
  let unassignedRecoverableCount = 0;
  let unassignedTotalNominal = 0;

  // Map raw records by financial entry id so we can inspect & auto-attribute deterministically
  const salurMap = new Map(input.salurOrders.map((o) => [`salur-${o.id}`, o]));
  const donasiMap = new Map(input.donasiOrders.map((o) => [`donasi-${o.id}`, o]));
  const ajarMap = new Map(input.transaksiAjarList.map((o) => [`ajar-${o.id}`, o]));
  const pengMap = new Map(input.pengeluaranList.map((o) => [`peng-${o.id}`, o]));
  const mutasiMap = new Map(input.mutasiItems.map((o) => [`mut-${o.id}`, o]));

  projectReport.unassignedSummary.entries.forEach((entry) => {
    unassignedTotalNominal += entry.amount;
    let hints: Array<string | undefined> = [entry.keterangan, entry.kode];

    if (entry.source === 'salur') {
      const o = salurMap.get(entry.id);
      if (o) {
        hints.push(
          o.proyekSapa,
          o.keterangan,
          ...(o.items || []).map((it) => it.title)
        );
      }
    } else if (entry.source === 'donasi') {
      const o = donasiMap.get(entry.id);
      if (o) {
        hints.push(
          o.keterangan?.title,
          o.keterangan?.subtitle,
          o.notesText,
          ...(o.items || []).map((i) => `${i.name} ${i.category}`),
          ...(o.extraItems || []).map((i) => `${i.name} ${i.category}`)
        );
      }
    } else if (entry.source === 'ajar') {
      const o = ajarMap.get(entry.id);
      if (o) {
        hints.push(o.eventName, o.itemName, o.keterangan, o.notes);
      }
    } else if (entry.source === 'pengeluaran') {
      const o = pengMap.get(entry.id);
      if (o) {
        hints.push(o.proyekSapa, o.rincianProyekSapa, o.keterangan, o.kebutuhan, o.divisi);
      }
    } else if (entry.source === 'mutasi') {
      const o = mutasiMap.get(entry.id);
      if (o) {
        hints.push(o.keteranganBank, o.catatan);
      }
    }

    const matched = findMatchingProjectDeterministic(
      input.projects,
      hints,
      input.divisiList
    );

    if (matched) {
      unassignedRecoverableCount += 1;
      projectPnlIssues.push({
        id: `pnl-attr-${entry.id}`,
        issueType: 'unassigned_project_attribution',
        severity: 'tinjau',
        source: entry.source,
        recordId: entry.id.replace(/^(salur-|donasi-|ajar-|peng-|mut-)/, ''),
        kode: entry.kode,
        title: `Belum Masuk Proyek · ${entry.kode}`,
        reason: `${entry.keterangan} (Rp${entry.amount.toLocaleString('id-ID')}) mengendap di pos Non-Proyek, cocok dengan "${matched.namaKegiatan}".`,
        amount: entry.amount,
        matchedProjectId: matched.id,
        matchedProjectName: matched.namaKegiatan,
        canAutoFix: true,
      });
    }
  });

  projectReport.projectSummaries.forEach((ps: ProjectFinancialSummary) => {
    const isDone = norm(ps.status).includes('done') || norm(ps.status).includes('complete');
    if (isDone && ps.piutangBelumBayar > 0) {
      projectPnlIssues.push({
        id: `pnl-piutang-${ps.projectId}`,
        issueType: 'done_project_uncollected_piutang',
        severity: 'kritis',
        source: 'project',
        recordId: ps.projectId,
        kode: ps.divisi || 'PRJ',
        title: `Proyek Selesai Masih Ada Piutang · ${ps.projectName}`,
        reason: `Proyek berstatus "${ps.status}" namun masih memiliki piutang belum tertagih Rp${ps.piutangBelumBayar.toLocaleString('id-ID')}.`,
        amount: ps.piutangBelumBayar,
        matchedProjectId: ps.projectId,
        matchedProjectName: ps.projectName,
        canAutoFix: false,
      });
    }
    if (ps.totalBiaya > 0 && ps.labaRugiBersih < 0) {
      projectPnlIssues.push({
        id: `pnl-deficit-${ps.projectId}`,
        issueType: 'project_deficit_margin',
        severity: 'tinjau',
        source: 'project',
        recordId: ps.projectId,
        kode: ps.divisi || 'PRJ',
        title: `Defisit Laba Rugi · ${ps.projectName}`,
        reason: `Total biaya (Rp${ps.totalBiaya.toLocaleString('id-ID')}) melampaui pendapatan (Rp${ps.totalPendapatan.toLocaleString('id-ID')}) dengan margin ${ps.marginPersen}%.`,
        amount: Math.abs(ps.labaRugiBersih),
        matchedProjectId: ps.projectId,
        matchedProjectName: ps.projectName,
        canAutoFix: false,
      });
    }
  });

  // ==================== PILLAR 3: KONSISTENSI LINTAS LAPORAN & AKRUAL VS KAS ====================
  const consistencyIssues: CrossReportConsistencyIssueItem[] = [];
  const linkedMutasiKeys = new Set<string>();
  const linkedMutasiPengeluaranIds = new Set<string>();

  input.mutasiItems.forEach((m) => {
    (m.linkedTransactions || []).forEach((lt) => {
      if (lt.sourceId) linkedMutasiKeys.add(`${lt.sourceType}:${lt.sourceId}`);
      if (lt.kode) linkedMutasiKeys.add(`kode:${norm(lt.kode)}`);
      if (lt.sourceType === 'pengeluaran' && lt.sourceId) {
        linkedMutasiPengeluaranIds.add(lt.sourceId);
      }
    });
  });

  // Build available unlinked mutasi index by date+amount for deterministic pairing
  const unlinkedCrMutasi = input.mutasiItems.filter(
    (m) => m.type === 'CR' && (!m.linkedTransactions || m.linkedTransactions.length === 0)
  );
  const unlinkedDbMutasi = input.mutasiItems.filter(
    (m) => m.type === 'DB' && (!m.linkedTransactions || m.linkedTransactions.length === 0)
  );

  // Check invalid dates across financial sources
  const defaultSafeDate = '14 Nov 2021';
  input.salurOrders.forEach((o) => {
    if (!parseFinancialDateToIso(o.date)) {
      const amt = parseRupiahAny(o.totalDana);
      consistencyIssues.push({
        id: `cons-date-salur-${o.id}`,
        issueType: 'unparseable_financial_date',
        severity: 'tinjau',
        source: 'salur',
        recordId: o.id,
        kode: o.orderNumber || o.id,
        title: `Tanggal Tidak Valid (S-SALUR ${o.orderNumber})`,
        reason: `Format tanggal "${o.date || '-'}" tidak terbaca filter periode sehingga grafik bulanan bergeser.`,
        amount: amt,
        suggestedDate: defaultSafeDate,
        canAutoFix: true,
      });
    }
  });

  input.donasiOrders.forEach((o) => {
    if (!parseFinancialDateToIso(o.date)) {
      const amt = parseRupiahAny(o.totalDana);
      consistencyIssues.push({
        id: `cons-date-donasi-${o.id}`,
        issueType: 'unparseable_financial_date',
        severity: 'tinjau',
        source: 'donasi',
        recordId: o.id,
        kode: o.orderNumber || o.id,
        title: `Tanggal Tidak Valid (D-DONASI ${o.orderNumber})`,
        reason: `Format tanggal "${o.date || '-'}" gagal diparsing filter laporan keuangan & proyek.`,
        amount: amt,
        suggestedDate: defaultSafeDate,
        canAutoFix: true,
      });
    }
  });

  input.transaksiAjarList.forEach((tx) => {
    if (!parseFinancialDateToIso(tx.date)) {
      const amt = parseRupiahAny(tx.totalDana);
      consistencyIssues.push({
        id: `cons-date-ajar-${tx.id}`,
        issueType: 'unparseable_financial_date',
        severity: 'tinjau',
        source: 'ajar',
        recordId: tx.id,
        kode: tx.orderNumber || tx.id,
        title: `Tanggal Tidak Valid (A-AJAR ${tx.orderNumber})`,
        reason: `Format tanggal "${tx.date || '-'}" gagal diparsing filter laporan keuangan & proyek.`,
        amount: amt,
        suggestedDate: defaultSafeDate,
        canAutoFix: true,
      });
    }
  });

  input.pengeluaranList.forEach((p) => {
    if (!parseFinancialDateToIso(p.tanggal)) {
      consistencyIssues.push({
        id: `cons-date-peng-${p.id}`,
        issueType: 'unparseable_financial_date',
        severity: 'tinjau',
        source: 'pengeluaran',
        recordId: p.id,
        kode: p.no || p.id,
        title: `Tanggal Tidak Valid (Pengeluaran ${p.no || p.id})`,
        reason: `Tanggal "${p.tanggal || '-'}" tidak sesuai format kalender laporan.`,
        amount: p.nominal || 0,
        suggestedDate: defaultSafeDate,
        canAutoFix: true,
      });
    }
  });

  // Check Paid Orders missing link in Mutasi Bank (Akrual vs Realisasi Kas)
  let unlinkedPaidOrderNominal = 0;
  const usedSuggestedMutasiIds = new Set<string>();

  input.salurOrders.forEach((o) => {
    if (o.isHadiah || !isOrderPaidSalur(o)) return;
    const isLinked =
      linkedMutasiKeys.has(`salur:${o.id}`) ||
      linkedMutasiKeys.has(`kode:${norm(o.orderNumber)}`);
    if (isLinked) return;

    const amt = parseRupiahAny(o.totalDana);
    if (amt <= 0) return;
    unlinkedPaidOrderNominal += amt;

    const candidate = unlinkedCrMutasi.find(
      (m) =>
        !usedSuggestedMutasiIds.has(m.id) &&
        Math.abs((m.amount || 0) - amt) <= 1000
    );
    if (candidate) usedSuggestedMutasiIds.add(candidate.id);

    consistencyIssues.push({
      id: `cons-paid-salur-${o.id}`,
      issueType: 'paid_order_unlinked_mutasi',
      severity: candidate ? 'tinjau' : 'kritis',
      source: 'salur',
      recordId: o.id,
      kode: o.orderNumber || o.id,
      title: `S-SALUR Paid Belum Tertaut Mutasi · ${o.orderNumber}`,
      reason: candidate
        ? `Order Paid Rp${amt.toLocaleString('id-ID')} cocok dengan mutasi ${candidate.bankAccount} (${candidate.date}) sebesar Rp${candidate.amount.toLocaleString('id-ID')}.`
        : `Order Paid Rp${amt.toLocaleString('id-ID')} tercatat di Laba Rugi Proyek tetapi belum memiliki tautan kas bank masuk.`,
      amount: amt,
      suggestedMutasiId: candidate?.id,
      suggestedMutasiLabel: candidate
        ? `${candidate.bankAccount} · ${candidate.date} (Rp${candidate.amount.toLocaleString('id-ID')})`
        : undefined,
      canAutoFix: Boolean(candidate),
    });
  });

  input.donasiOrders.forEach((o) => {
    if (!isOrderPaidBadges(o.statusBadges, o.sayPaidData)) return;
    const isLinked =
      linkedMutasiKeys.has(`donasi:${o.id}`) ||
      linkedMutasiKeys.has(`kode:${norm(o.orderNumber)}`);
    if (isLinked) return;

    const amt = parseRupiahAny(o.totalDana);
    if (amt <= 0) return;
    unlinkedPaidOrderNominal += amt;

    const candidate = unlinkedCrMutasi.find(
      (m) =>
        !usedSuggestedMutasiIds.has(m.id) &&
        Math.abs((m.amount || 0) - amt) <= 1000
    );
    if (candidate) usedSuggestedMutasiIds.add(candidate.id);

    consistencyIssues.push({
      id: `cons-paid-donasi-${o.id}`,
      issueType: 'paid_order_unlinked_mutasi',
      severity: candidate ? 'tinjau' : 'kritis',
      source: 'donasi',
      recordId: o.id,
      kode: o.orderNumber || o.id,
      title: `D-DONASI Paid Belum Tertaut Mutasi · ${o.orderNumber}`,
      reason: candidate
        ? `Donasi Paid Rp${amt.toLocaleString('id-ID')} cocok dengan mutasi ${candidate.bankAccount} (${candidate.date}).`
        : `Donasi Paid Rp${amt.toLocaleString('id-ID')} belum tertaut ke mutasi bank sehingga jurnal & laporan kas berpotensi selisih.`,
      amount: amt,
      suggestedMutasiId: candidate?.id,
      suggestedMutasiLabel: candidate
        ? `${candidate.bankAccount} · ${candidate.date} (Rp${candidate.amount.toLocaleString('id-ID')})`
        : undefined,
      canAutoFix: Boolean(candidate),
    });
  });

  input.pengeluaranList.forEach((p) => {
    if (p.mutasiId || linkedMutasiPengeluaranIds.has(p.id)) return;
    const amt = p.nominal || 0;
    if (amt <= 0) return;

    const candidate = unlinkedDbMutasi.find(
      (m) =>
        !usedSuggestedMutasiIds.has(m.id) &&
        Math.abs((m.amount || 0) - amt) <= 1000
    );
    if (candidate) usedSuggestedMutasiIds.add(candidate.id);

    consistencyIssues.push({
      id: `cons-peng-${p.id}`,
      issueType: 'pengeluaran_unlinked_mutasi',
      severity: 'tinjau',
      source: 'pengeluaran',
      recordId: p.id,
      kode: p.no || p.id,
      title: `Pengeluaran Belum Taut Mutasi · ${p.no || p.kebutuhan}`,
      reason: candidate
        ? `Pengeluaran Rp${amt.toLocaleString('id-ID')} cocok dengan mutasi debit ${candidate.bankAccount} (${candidate.date}).`
        : `Pengeluaran Rp${amt.toLocaleString('id-ID')} belum terhubung ke baris mutasi debit bank.`,
      amount: amt,
      suggestedMutasiId: candidate?.id,
      suggestedMutasiLabel: candidate
        ? `${candidate.bankAccount} · ${candidate.date}`
        : undefined,
      canAutoFix: Boolean(candidate),
    });
  });

  // ==================== PILLAR 4: KESIAPAN RAPOR DIVISI & KPI PIMPINAN ====================
  const executiveDigest: ExecutivePortalDigest = buildExecutivePortalDigest({
    period: 'all',
    divisionFilter: input.divisionFilter || 'ALL',
    projects: input.projects,
    todoTasks: input.todoTasks,
    divisiList: input.divisiList,
    karyawanList: input.karyawanList,
    cutiKaryawanList: input.cutiKaryawanList,
    salurOrders: input.salurOrders,
    donasiOrders: input.donasiOrders,
    transaksiAjarList: input.transaksiAjarList,
    pengeluaranList: input.pengeluaranList,
    mutasiItems: input.mutasiItems,
    listPMList: input.listPMList,
    complaints: input.complaints,
    salurItems: input.salurItems,
  });

  const leadershipIssues: LeadershipKpiIssueItem[] = [];

  input.projects.forEach((p) => {
    if (!p.divisi || !p.divisi.trim()) {
      const suggestedDiv = inferProjectDivision(p, input.divisiList);
      leadershipIssues.push({
        id: `lead-div-${p.id}`,
        issueType: 'missing_project_division',
        severity: 'tinjau',
        recordId: p.id,
        divisionCode: suggestedDiv,
        title: `Proyek Tanpa Kode Divisi · ${p.namaKegiatan}`,
        reason: `Proyek masuk kategori "UMM" di Portal Pimpinan karena kolom divisi kosong; disarankan dipetakan ke Divisi ${suggestedDiv}.`,
        suggestedDivision: suggestedDiv,
        project: p,
        targetView: 'table',
        canAutoFix: true,
      });
    }

    const isDone =
      norm(p.status).includes('done') ||
      norm(p.status).includes('complete') ||
      norm(p.status).includes('selesai');
    if (isDone) {
      const tasks = input.todoTasks[p.id] || [];
      const openTasks = tasks.filter((t) => !isTodoCompleted(t));
      if (openTasks.length > 0) {
        leadershipIssues.push({
          id: `lead-todo-${p.id}`,
          issueType: 'done_project_unfinished_todos',
          severity: 'tinjau',
          recordId: p.id,
          divisionCode: (p.divisi || 'UMM').toUpperCase(),
          title: `${openTasks.length} To-Do Belum Ditutup · ${p.namaKegiatan}`,
          reason: `Proyek sudah berstatus "${p.status}", tetapi ${openTasks.length} tugas masih terbuka dan menurunkan SLA To-Do Portal Pimpinan.`,
          project: p,
          targetView: 'todoList',
          canAutoFix: true,
        });
      }
    }
  });

  let criticalDivisionCount = 0;
  executiveDigest.divisionRows.forEach((row: DivisionPerformanceRow) => {
    if (row.healthStatus === 'critical') {
      criticalDivisionCount += 1;
      leadershipIssues.push({
        id: `lead-crit-div-${row.kodeDivisi}`,
        issueType: 'critical_division_health',
        severity: 'kritis',
        recordId: row.kodeDivisi,
        divisionCode: row.kodeDivisi,
        title: `Rapor Divisi ${row.kodeDivisi} Berstatus Kritis`,
        reason:
          row.healthReasons.join(' · ') ||
          `${row.projectOverdue} proyek melewati tenggat dan penyelesaian To-Do ${row.todoCompletionPct}%.`,
        targetView: 'portalPimpinan',
        canAutoFix: false,
      });
    }
  });

  input.complaints.forEach((c) => {
    if (!c.status || c.status === 'Open') {
      leadershipIssues.push({
        id: `lead-comp-${c.id}`,
        issueType: 'unresolved_open_complaint',
        severity: 'tinjau',
        recordId: c.id,
        divisionCode: 'CS',
        title: `Komplain Terbuka · ${c.nama}`,
        reason: `Komplain "${c.jenisKomplain}" masih berstatus Open dan menahan tingkat penyelesaian layanan di Portal Pimpinan.`,
        targetView: 'complaint',
        canAutoFix: true,
      });
    }
  });

  const pillar1IssueCount = closingIssues.length;
  const pillar2IssueCount = projectPnlIssues.length;
  const pillar3IssueCount = consistencyIssues.length;
  const pillar4IssueCount = leadershipIssues.length;

  const allFixable =
    closingIssues.filter((i) => i.canAutoFix).length +
    projectPnlIssues.filter((i) => i.canAutoFix).length +
    consistencyIssues.filter((i) => i.canAutoFix).length +
    leadershipIssues.filter((i) => i.canAutoFix).length;

  return {
    generatedAt: new Date().toISOString(),
    closingIssues,
    pillar1IssueCount,
    pendingApprovalCount: closingIssues.filter(
      (i) => i.issueType === 'pending_journal_approval'
    ).length,
    unbalancedJournalCount: Math.max(
      0,
      balanceStats.totalCount - balanceStats.balancedCount
    ),
    projectPnlIssues,
    pillar2IssueCount,
    unassignedRecoverableCount,
    unassignedTotalNominal,
    consistencyIssues,
    pillar3IssueCount,
    unlinkedPaidOrderNominal,
    leadershipIssues,
    pillar4IssueCount,
    criticalDivisionCount,
    totalIssueCount:
      pillar1IssueCount +
      pillar2IssueCount +
      pillar3IssueCount +
      pillar4IssueCount,
    totalAutoFixableCount: allFixable,
    projectReportSummary: {
      totalPendapatan: projectReport.totals.totalPendapatan,
      totalBiaya: projectReport.totals.totalBiaya,
      labaRugiBersih: projectReport.totals.labaRugiBersih,
      arusKasBersih: projectReport.totals.arusKasBersih,
      unassignedCount: projectReport.unassignedSummary.transactionCount,
    },
    executivePortalSummary: {
      netCashflow: executiveDigest.netCashflow,
      projectOnTrackPct: executiveDigest.projectOnTrackPct,
      todoCompletionPct: executiveDigest.todoCompletionPct,
      mutasiReconciledPct: executiveDigest.mutasiReconciledPct,
    },
  };
}

// ==================== 1-CLICK EXECUTORS ====================

export function executeOneClickApproveClosingJournals(params: {
  issues: ClosingReadinessIssueItem[];
  coaList: CoaAccount[];
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  actorName?: string;
}): { approvedCount: number; healedCoaCount: number } {
  const actor = params.actorName || 'Admin Keuangan';
  const nowIso = new Date().toISOString();

  const toApprove: JournalApprovalOverride[] = [];
  params.issues.forEach((iss) => {
    if (iss.issueType === 'pending_journal_approval' && iss.nomorJurnal) {
      toApprove.push({
        nomorJurnal: iss.nomorJurnal,
        approvedBy: actor,
        approvedAt: nowIso,
      });
    }
  });

  if (toApprove.length > 0) {
    saveBatchJournalApprovals(toApprove);
  }

  // Ensure essential bank COA accounts exist in coaList
  const existingCodes = new Set(params.coaList.map((c) => c.noAkun));
  const missingCore = INITIAL_COA_LIST.filter(
    (c) => !existingCodes.has(c.noAkun)
  );
  if (missingCore.length > 0) {
    const nextCoa = [...params.coaList, ...missingCore].sort((a, b) =>
      a.noAkun.localeCompare(b.noAkun)
    );
    if (params.onUpdateCoaList) {
      params.onUpdateCoaList(nextCoa);
    } else {
      saveCoaList(nextCoa);
    }
  }

  if (toApprove.length > 0 || missingCore.length > 0) {
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: 'TUTUP-BUKU-COA',
      recordTitle: 'Validasi Tutup Buku & Persetujuan Jurnal',
      actionType: 'Ubah',
      field: 'Persetujuan Jurnal Tutup Buku',
      oldValue: `${toApprove.length} jurnal menunggu`,
      newValue: `${toApprove.length} disetujui, ${missingCore.length} akun COA dilengkapi`,
      alasan: 'Aksi 1-klik validasi kesiapan tutup buku Laporan Keuangan',
      author: actor,
    });
    emitExecutiveReportAuditUpdated();
  }

  return {
    approvedCount: toApprove.length,
    healedCoaCount: missingCore.length,
  };
}

export function executeOneClickAttributeProjectTransactions(params: {
  issues: ProjectPnlAttributionIssueItem[];
  salurOrders: SalurOrder[];
  donasiOrders: DonasiOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  pengeluaranList: PengeluaranItem[];
  mutasiItems: MutasiItem[];
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  actorName?: string;
}): { attributedCount: number } {
  const actor = params.actorName || 'Admin Proyek';
  const matchBySourceRecord = new Map<string, string>();

  params.issues.forEach((iss) => {
    if (
      iss.issueType === 'unassigned_project_attribution' &&
      iss.matchedProjectName
    ) {
      matchBySourceRecord.set(
        `${iss.source}:${iss.recordId}`,
        iss.matchedProjectName
      );
    }
  });

  if (matchBySourceRecord.size === 0) {
    return { attributedCount: 0 };
  }

  let attributedCount = 0;

  // 1. Salur Orders -> proyekSapa
  let salurChanged = false;
  const nextSalur = params.salurOrders.map((o) => {
    const pName = matchBySourceRecord.get(`salur:${o.id}`);
    if (!pName || o.proyekSapa === pName) return o;
    salurChanged = true;
    attributedCount += 1;
    return { ...o, proyekSapa: pName };
  });
  if (salurChanged) {
    if (params.onUpdateSalurOrders) {
      params.onUpdateSalurOrders(nextSalur);
    } else {
      try {
        localStorage.setItem('transaksi_salur_orders_v1', JSON.stringify(nextSalur));
      } catch {
        // ignore
      }
    }
  }

  // 2. Donasi Orders -> notesText / keterangan.subtitle enrichment
  let donasiChanged = false;
  const nextDonasi = params.donasiOrders.map((o) => {
    const pName = matchBySourceRecord.get(`donasi:${o.id}`);
    if (!pName) return o;
    const curNote = o.notesText || '';
    if (norm(curNote).includes(norm(pName))) return o;
    donasiChanged = true;
    attributedCount += 1;
    return {
      ...o,
      notesText: curNote ? `${curNote} | Proyek: ${pName}` : `Proyek: ${pName}`,
    };
  });
  if (donasiChanged) {
    if (params.onUpdateDonasiOrders) {
      params.onUpdateDonasiOrders(nextDonasi);
    } else {
      try {
        localStorage.setItem('transaksi_donasi_orders_v1', JSON.stringify(nextDonasi));
      } catch {
        // ignore
      }
    }
  }

  // 3. A-AJAR -> keterangan enrichment
  let ajarChanged = false;
  const nextAjar = params.transaksiAjarList.map((tx) => {
    const pName = matchBySourceRecord.get(`ajar:${tx.id}`);
    if (!pName) return tx;
    const curKet = tx.keterangan || '';
    if (norm(curKet).includes(norm(pName))) return tx;
    ajarChanged = true;
    attributedCount += 1;
    return {
      ...tx,
      keterangan: curKet ? `${curKet} · ${pName}` : pName,
    };
  });
  if (ajarChanged) {
    if (params.onUpdateTransaksiAjar) {
      params.onUpdateTransaksiAjar(nextAjar);
    } else {
      try {
        localStorage.setItem('yppln_transaksi_ajar_list', JSON.stringify(nextAjar));
      } catch {
        // ignore
      }
    }
  }

  // 4. Pengeluaran -> proyekSapa
  let pengChanged = false;
  const nextPeng = params.pengeluaranList.map((p) => {
    const pName = matchBySourceRecord.get(`pengeluaran:${p.id}`);
    if (!pName || p.proyekSapa === pName) return p;
    pengChanged = true;
    attributedCount += 1;
    return { ...p, proyekSapa: pName };
  });
  if (pengChanged) {
    if (params.onUpdatePengeluaran) {
      params.onUpdatePengeluaran(nextPeng);
    } else {
      try {
        localStorage.setItem('yppln_pengeluaran_list_v2', JSON.stringify(nextPeng));
      } catch {
        // ignore
      }
    }
  }

  // 5. Mutasi Bank -> catatan enrichment
  let mutChanged = false;
  const nextMutasi = params.mutasiItems.map((m) => {
    const pName = matchBySourceRecord.get(`mutasi:${m.id}`);
    if (!pName) return m;
    const curCat = m.catatan || '';
    if (norm(curCat).includes(norm(pName))) return m;
    mutChanged = true;
    attributedCount += 1;
    return {
      ...m,
      catatan: curCat ? `${curCat} · Proyek: ${pName}` : `Proyek: ${pName}`,
    };
  });
  if (mutChanged) {
    if (params.onUpdateMutasiItems) {
      params.onUpdateMutasiItems(nextMutasi);
    } else {
      try {
        localStorage.setItem('mutasi_items_data_v1', JSON.stringify(nextMutasi));
      } catch {
        // ignore
      }
    }
  }

  if (attributedCount > 0) {
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: 'ATRIBUSI-LABA-RUGI',
      recordTitle: 'Atribusi Transaksi ke Laba Rugi Proyek SAPA',
      actionType: 'Ubah',
      field: 'Pemetaan Proyek SAPA',
      oldValue: `${attributedCount} transaksi di Non-Proyek`,
      newValue: `${attributedCount} transaksi dipetakan ke Proyek SAPA`,
      alasan: 'Aksi 1-klik atribusi transaksi laporan laba rugi & arus kas proyek',
      author: actor,
    });
    emitExecutiveReportAuditUpdated();
  }

  return { attributedCount };
}

export function executeOneClickHarmonizeCrossReports(params: {
  issues: CrossReportConsistencyIssueItem[];
  salurOrders: SalurOrder[];
  donasiOrders: DonasiOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  pengeluaranList: PengeluaranItem[];
  mutasiItems: MutasiItem[];
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  actorName?: string;
}): { normalizedDateCount: number; linkedMutasiCount: number } {
  const actor = params.actorName || 'Admin Rekonsiliasi';
  let normalizedDateCount = 0;
  let linkedMutasiCount = 0;

  const dateFixMap = new Map<string, string>();
  const linkMutasiById = new Map<string, MutasiLinkedTransaction>();
  const linkPengMutasiMap = new Map<string, MutasiItem>();
  const mutasiById = new Map(params.mutasiItems.map((m) => [m.id, m]));

  params.issues.forEach((iss) => {
    if (iss.issueType === 'unparseable_financial_date' && iss.suggestedDate) {
      dateFixMap.set(`${iss.source}:${iss.recordId}`, iss.suggestedDate);
    } else if (
      iss.issueType === 'paid_order_unlinked_mutasi' &&
      iss.suggestedMutasiId &&
      !linkMutasiById.has(iss.suggestedMutasiId)
    ) {
      linkMutasiById.set(iss.suggestedMutasiId, {
        id: `link-exec-${iss.source}-${iss.recordId}-${Date.now()}`,
        orderId: iss.recordId,
        sourceId: iss.recordId,
        sourceType: iss.source === 'donasi' ? 'donasi' : 'salur',
        kode: iss.kode,
        dbCr: 'CR',
        nominalAkhir: iss.amount,
        keterangan: `Sinkron otomatis lintas laporan (${iss.title})`,
        createdAt: new Date().toISOString(),
      });
    } else if (
      iss.issueType === 'pengeluaran_unlinked_mutasi' &&
      iss.suggestedMutasiId
    ) {
      const targetMut = mutasiById.get(iss.suggestedMutasiId);
      if (targetMut) {
        linkPengMutasiMap.set(iss.recordId, targetMut);
        if (!linkMutasiById.has(targetMut.id)) {
          linkMutasiById.set(targetMut.id, {
            id: `link-exec-peng-${iss.recordId}-${Date.now()}`,
            sourceId: iss.recordId,
            sourceType: 'pengeluaran',
            kode: iss.kode,
            dbCr: 'DB',
            nominalAkhir: -Math.abs(iss.amount),
            keterangan: iss.title,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }
  });

  // Apply date fixes
  let salurChanged = false;
  const nextSalur = params.salurOrders.map((o) => {
    const fixedDate = dateFixMap.get(`salur:${o.id}`);
    if (!fixedDate) return o;
    salurChanged = true;
    normalizedDateCount += 1;
    return { ...o, date: fixedDate };
  });
  if (salurChanged && params.onUpdateSalurOrders) {
    params.onUpdateSalurOrders(nextSalur);
  }

  let donasiChanged = false;
  const nextDonasi = params.donasiOrders.map((o) => {
    const fixedDate = dateFixMap.get(`donasi:${o.id}`);
    if (!fixedDate) return o;
    donasiChanged = true;
    normalizedDateCount += 1;
    return { ...o, date: fixedDate };
  });
  if (donasiChanged && params.onUpdateDonasiOrders) {
    params.onUpdateDonasiOrders(nextDonasi);
  }

  let ajarChanged = false;
  const nextAjar = params.transaksiAjarList.map((tx) => {
    const fixedDate = dateFixMap.get(`ajar:${tx.id}`);
    if (!fixedDate) return tx;
    ajarChanged = true;
    normalizedDateCount += 1;
    return { ...tx, date: fixedDate };
  });
  if (ajarChanged && params.onUpdateTransaksiAjar) {
    params.onUpdateTransaksiAjar(nextAjar);
  }

  // Apply date fixes & mutasi back-links on Pengeluaran
  let pengChanged = false;
  const nextPeng = params.pengeluaranList.map((p) => {
    const fixedDate = dateFixMap.get(`pengeluaran:${p.id}`);
    const matchedMut = linkPengMutasiMap.get(p.id);
    if (!fixedDate && !matchedMut) return p;
    pengChanged = true;
    if (fixedDate) normalizedDateCount += 1;
    if (matchedMut) linkedMutasiCount += 1;
    return {
      ...p,
      tanggal: fixedDate || p.tanggal,
      mutasiId: matchedMut ? matchedMut.id : p.mutasiId,
      mutasiKode: matchedMut ? p.no : p.mutasiKode,
      mutasiDate: matchedMut ? matchedMut.date : p.mutasiDate,
      mutasiKeterangan: matchedMut ? matchedMut.keteranganBank : p.mutasiKeterangan,
      mutasiAmount: matchedMut ? matchedMut.amount : p.mutasiAmount,
      noBadgeColor: matchedMut && p.buktiBonUrl ? ('teal' as const) : p.noBadgeColor,
    };
  });
  if (pengChanged && params.onUpdatePengeluaran) {
    params.onUpdatePengeluaran(nextPeng);
  }

  // Apply new links on Mutasi
  let mutChanged = false;
  const nextMut = params.mutasiItems.map((m) => {
    const toAdd = linkMutasiById.get(m.id);
    if (!toAdd) return m;
    mutChanged = true;
    if (toAdd.sourceType !== 'pengeluaran') {
      linkedMutasiCount += 1;
    }
    return {
      ...m,
      linkedTransactions: [...(m.linkedTransactions || []), toAdd],
    };
  });
  if (mutChanged) {
    if (params.onUpdateMutasiItems) {
      params.onUpdateMutasiItems(nextMut);
    } else {
      try {
        localStorage.setItem('mutasi_items_data_v1', JSON.stringify(nextMut));
      } catch {
        // ignore
      }
    }
  }

  if (normalizedDateCount > 0 || linkedMutasiCount > 0) {
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: 'SELARASKAN-LAPORAN',
      recordTitle: 'Penyelarasan Tanggal & Kas Lintas Laporan',
      actionType: 'Ubah',
      field: 'Konsistensi Laporan Keuangan & Proyek',
      oldValue: `${normalizedDateCount} tanggal non-standar, ${linkedMutasiCount} selisih tautan kas`,
      newValue: `${normalizedDateCount} tanggal dinormalisasi, ${linkedMutasiCount} tautan kas disambungkan`,
      alasan: 'Aksi 1-klik penyelarasan konsistensi laporan akrual vs kas realisasi',
      author: actor,
    });
    emitExecutiveReportAuditUpdated();
  }

  return { normalizedDateCount, linkedMutasiCount };
}

export function executeOneClickResolveLeadershipKpis(params: {
  issues: LeadershipKpiIssueItem[];
  projects: ProjectItem[];
  todoTasks: Record<string, TodoTaskItem[]>;
  complaints: ComplaintItem[];
  onBulkSaveProjects?: (updated: ProjectItem[]) => void;
  onUpdateAllProjectTodos?: (nextMap: Record<string, TodoTaskItem[]>) => void;
  onBulkSaveComplaints?: (updated: ComplaintItem[]) => void;
  actorName?: string;
}): {
  fixedDivisionCount: number;
  closedTodoProjectCount: number;
  escalatedComplaintCount: number;
} {
  const actor = params.actorName || 'Pimpinan YPPLN';
  const divFixMap = new Map<string, string>();
  const todoFixProjectIds = new Set<string>();
  const complaintFixIds = new Set<string>();

  params.issues.forEach((iss) => {
    if (iss.issueType === 'missing_project_division' && iss.suggestedDivision) {
      divFixMap.set(iss.recordId, iss.suggestedDivision);
    } else if (iss.issueType === 'done_project_unfinished_todos') {
      todoFixProjectIds.add(iss.recordId);
    } else if (iss.issueType === 'unresolved_open_complaint') {
      complaintFixIds.add(iss.recordId);
    }
  });

  let fixedDivisionCount = 0;
  if (divFixMap.size > 0 && params.onBulkSaveProjects) {
    const updatedProjects = params.projects.map((p) => {
      const targetDiv = divFixMap.get(p.id);
      if (!targetDiv) return p;
      fixedDivisionCount += 1;
      return { ...p, divisi: targetDiv };
    });
    if (fixedDivisionCount > 0) {
      params.onBulkSaveProjects(updatedProjects);
    }
  }

  let closedTodoProjectCount = 0;
  if (todoFixProjectIds.size > 0 && params.onUpdateAllProjectTodos) {
    const nextTodos: Record<string, TodoTaskItem[]> = { ...params.todoTasks };
    todoFixProjectIds.forEach((projId) => {
      const tasks = nextTodos[projId];
      if (!tasks || tasks.length === 0) return;
      closedTodoProjectCount += 1;
      nextTodos[projId] = tasks.map((t) => ({
        ...t,
        completed: true,
        status: 'completed',
        statusPengerjaan: 'selesai',
        subTasks: (t.subTasks || []).map((st) => ({
          ...st,
          completed: true,
          status: 'completed',
          statusPengerjaan: 'selesai',
        })),
      }));
    });
    if (closedTodoProjectCount > 0) {
      params.onUpdateAllProjectTodos(nextTodos);
    }
  }

  let escalatedComplaintCount = 0;
  if (complaintFixIds.size > 0 && params.onBulkSaveComplaints) {
    const updatedComplaints = params.complaints.map((c) => {
      if (!complaintFixIds.has(c.id)) return c;
      escalatedComplaintCount += 1;
      return { ...c, status: 'Diproses' as const };
    });
    if (escalatedComplaintCount > 0) {
      params.onBulkSaveComplaints(updatedComplaints);
    }
  }

  if (
    fixedDivisionCount > 0 ||
    closedTodoProjectCount > 0 ||
    escalatedComplaintCount > 0
  ) {
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: 'KPI-PORTAL-PIMPINAN',
      recordTitle: 'Tindak Lanjut KPI Divisi & Portal Pimpinan',
      actionType: 'Ubah',
      field: 'Divisi, To-Do Selesai & Komplain',
      oldValue: `${fixedDivisionCount} tanpa divisi, ${closedTodoProjectCount} proyek selesai ber-ToDo terbuka`,
      newValue: `${fixedDivisionCount} divisi dilengkapi, ${closedTodoProjectCount} paket To-Do ditutup, ${escalatedComplaintCount} komplain diproses`,
      alasan: 'Aksi 1-klik penyehatan rapor KPI Divisi Portal Pimpinan',
      author: actor,
    });
    emitExecutiveReportAuditUpdated();
  }

  return {
    fixedDivisionCount,
    closedTodoProjectCount,
    escalatedComplaintCount,
  };
}
