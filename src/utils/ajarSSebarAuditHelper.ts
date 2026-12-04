import {
  IdentitasItem,
  INITIAL_IDENTITAS,
} from '../identitasData';
import {
  INITIAL_ITEM_AJAR_EVENTS,
  ItemAjarEvent,
} from '../itemAjarData';
import {
  PanitiaNode,
  loadStrukturKepanitiaan,
  saveStrukturKepanitiaan,
} from '../kepanitiaanAjarData';
import {
  AAjakHelperRow,
  AAjakItemSalurRecord,
  INITIAL_AAJAK_ITEM_SALUR_RECORDS,
  isHelperActive,
} from '../aajakItemSalurData';
import {
  SalurProduct,
  INITIAL_BOOKS,
  CROSS_SELLING_BOOKS,
} from '../salurData';
import {
  StokSalurItem,
  getRealtimeStockForSalurProduct,
  getStoredStokSalurItems,
} from '../stokSalurData';
import {
  TransaksiAjarItem,
} from '../transaksiAjarData';
import {
  MutasiItem,
  MutasiLinkedTransaction,
  ProjectItem,
  SayPaidRecord,
  VolunteerAJarItem,
  VolunteerSSebarItem,
} from '../types';
import { parseFinancialDateToIso } from './financialDateFilter';
import {
  SEED_REFERENCE_DATE_ISO,
  diffDaysBetweenIso,
} from './projectDeadlineUtils';
import { parseMoneySafe } from './mutasiAutoMatcher';
import { dispatchAuditEvent } from './auditEventBus';

export const AJAR_SSEBAR_AUDIT_UPDATED_EVENT = 'yppln_ajar_ssebar_audit_updated';
export const ITEM_AJAR_EVENTS_STORAGE_KEY = 'yppln_item_ajar_events';
export const AAJAK_ITEM_SALUR_STORAGE_KEY = 'sapa_aajak_item_salur_records_v2';

export function notifyAjarSSebarAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AJAR_SSEBAR_AUDIT_UPDATED_EVENT));
  }
}

const SHORT_MONTHS_ID = [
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

export function formatShortIndoDate(date: Date = new Date()): string {
  const d = date.getDate();
  const m = SHORT_MONTHS_ID[date.getMonth()] || 'Jan';
  const y = date.getFullYear();
  return `${d} ${m} ${y}`;
}

export function normalizeEventStatusLabel(
  rawStatus?: string
): 'Ongoing' | 'Coming Soon' | 'Selesai' {
  const s = (rawStatus || '').toLowerCase().trim();
  if (s === 'waiting acc' || s === 'coming soon' || s.includes('waiting')) {
    return 'Coming Soon';
  }
  if (s === 'done' || s === 'berakhir' || s === 'selesai' || s.includes('done')) {
    return 'Selesai';
  }
  return 'Ongoing';
}

export function resolveExpectedEventStatus(
  evt: ItemAjarEvent,
  projects: ProjectItem[]
): {
  expectedStatus: 'Ongoing' | 'Coming Soon' | 'Selesai';
  sourceReason: string;
  matchedProject?: ProjectItem;
} {
  const sapaKey = (evt.proyekSapa || '').toLowerCase().trim();
  const evtSubtitle = (evt.subtitle || '').toLowerCase().trim();
  const evtName = (evt.name || '').toLowerCase().trim();

  const matched = projects.find((p) => {
    const pName = (p.namaKegiatan || '').toLowerCase().trim();
    if (!pName) return false;
    if (sapaKey && (pName === sapaKey || pName.includes(sapaKey) || sapaKey.includes(pName))) return true;
    if (evtSubtitle && (pName === evtSubtitle || pName.includes(evtSubtitle) || evtSubtitle.includes(pName))) return true;
    if (evtName && (pName === evtName || pName.includes(evtName) || evtName.includes(pName))) return true;
    return false;
  });

  if (matched) {
    const expected = normalizeEventStatusLabel(matched.status);
    return {
      expectedStatus: expected,
      sourceReason: `Mengikuti status Proyek SAPA "${matched.namaKegiatan}" (${matched.status})`,
      matchedProject: matched,
    };
  }

  // Fallback: inspect end date in tanggalRange (e.g., "20 Okt 2019 - 1 Jan 2020")
  const parts = (evt.tanggalRange || '').split('-').map((s) => s.trim());
  const endStr = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  const endIso = parseFinancialDateToIso(endStr);
  if (endIso && endIso < SEED_REFERENCE_DATE_ISO) {
    return {
      expectedStatus: 'Selesai',
      sourceReason: `Rentang tanggal event (${evt.tanggalRange}) telah berakhir`,
    };
  }

  return {
    expectedStatus: normalizeEventStatusLabel(evt.status),
    sourceReason: 'Sesuai status event',
  };
}

export function loadItemAjarEventsMerged(): ItemAjarEvent[] {
  try {
    const saved = localStorage.getItem(ITEM_AJAR_EVENTS_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const merged: ItemAjarEvent[] = parsed.map((p: ItemAjarEvent) => {
          const init = INITIAL_ITEM_AJAR_EVENTS.find(
            (i) => i.id === p.id || i.name === p.name
          );
          if (!init) return p;
          return {
            ...init,
            ...p,
            keteranganVariable: p.keteranganVariable || init.keteranganVariable,
            children: p.children && p.children.length > 0 ? p.children : init.children,
            variables: p.variables && p.variables.length > 0 ? p.variables : init.variables,
          };
        });
        const existingIds = new Set(merged.map((p) => p.id || p.name));
        const missing = INITIAL_ITEM_AJAR_EVENTS.filter(
          (init) => !existingIds.has(init.id) && !existingIds.has(init.name)
        );
        return missing.length > 0 ? [...missing, ...merged] : merged;
      }
    }
  } catch (e) {
    console.error('Failed loading item ajar events:', e);
  }
  return INITIAL_ITEM_AJAR_EVENTS;
}

export function saveItemAjarEventsMerged(events: ItemAjarEvent[]): void {
  try {
    localStorage.setItem(ITEM_AJAR_EVENTS_STORAGE_KEY, JSON.stringify(events));
  } catch (e) {
    console.error('Failed saving item ajar events:', e);
  }
  notifyAjarSSebarAuditUpdated();
}

export function loadAllAAjakItemSalurRecordsMap(
  salurItems: SalurProduct[] = [...INITIAL_BOOKS, ...CROSS_SELLING_BOOKS]
): Record<string, AAjakItemSalurRecord> {
  const base: Record<string, AAjakItemSalurRecord> = {
    ...INITIAL_AAJAK_ITEM_SALUR_RECORDS,
  };
  try {
    const raw = localStorage.getItem(AAJAK_ITEM_SALUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, AAjakItemSalurRecord>;
      Object.entries(parsed).forEach(([k, v]) => {
        if (v && Array.isArray(v.helpers)) {
          base[k] = v;
        }
      });
    }
  } catch (e) {
    console.error('Failed loading AAjak Item Salur records:', e);
  }

  // Ensure titles are populated from salurItems if missing
  const titleMap = new Map(salurItems.map((it) => [it.id, it.title]));
  Object.keys(base).forEach((key) => {
    if (!base[key].itemTitle && titleMap.has(key)) {
      base[key] = { ...base[key], itemTitle: titleMap.get(key) || key };
    }
  });

  return base;
}

export function saveAllAAjakItemSalurRecordsMap(
  map: Record<string, AAjakItemSalurRecord>
): void {
  try {
    localStorage.setItem(AAJAK_ITEM_SALUR_STORAGE_KEY, JSON.stringify(map));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sapa_aajak_updated'));
    }
  } catch (e) {
    console.error('Failed saving AAjak Item Salur records:', e);
  }
  notifyAjarSSebarAuditUpdated();
}

// ---------- AUDIT INTERFACES ----------

export interface EventStatusDriftItem {
  event: ItemAjarEvent;
  currentStatus: 'Ongoing' | 'Coming Soon' | 'Selesai';
  expectedStatus: 'Ongoing' | 'Coming Soon' | 'Selesai';
  reason: string;
}

export interface KepanitiaanIssueItem {
  event: ItemAjarEvent;
  nodes: PanitiaNode[];
  duplicateIdsInNodeCount: number;
  unassignedNodeCount: number;
  overloadedPersonName?: string;
  overloadedRoleCount: number;
  severity: 'kritis' | 'tinjau';
  summary: string;
}

export interface AjarTransactionIssueItem {
  tx: TransaksiAjarItem;
  issueType:
    | 'unlinked_mutasi'
    | 'paid_mismatch_no_saypaid'
    | 'unpaid_overdue'
    | 'incomplete_participant_contact';
  severity: 'kritis' | 'tinjau';
  targetAmount: number;
  connectedAmount: number;
  bestMutasiCandidate?: MutasiItem | null;
  candidateScore: number;
  reason: string;
}

export interface JobAdvanceIssueItem {
  itemId: string;
  itemTitle: string;
  salurProduct?: SalurProduct;
  helper: AAjakHelperRow;
  helperDisplayName: string;
  matchedVolunteer?: VolunteerSSebarItem;
  issueType: 'hanging_assignment' | 'inactive_volunteer_active_job' | 'incomplete_helper';
  severity: 'kritis' | 'tinjau';
  daysElapsed: number;
  hasWarehouseStock: boolean;
  reason: string;
}

export interface VolunteerHealthIssueItem {
  scope: 'ajar' | 'ssebar';
  volunteer: VolunteerSSebarItem;
  missingCv: boolean;
  missingPhone: boolean;
  missingSkill: boolean;
  unlinkedIdentitas: boolean;
  matchedIdentitas?: IdentitasItem;
  inactiveWhileHoldingJob: boolean;
  activeJobCount: number;
  severity: 'kritis' | 'tinjau';
  summary: string;
}

export interface AjarSSebarAuditDigest {
  events: ItemAjarEvent[];
  eventStatusDrifts: EventStatusDriftItem[];
  kepanitiaanIssues: KepanitiaanIssueItem[];
  kepanitiaanDuplicateCleanableCount: number;
  ajarTxIssues: AjarTransactionIssueItem[];
  ajarUnlinkedWithCandidateCount: number;
  ajarPaidReadyToSyncFromMutasiCount: number;
  ajarUnpaidCount: number;
  ajarIncompleteContactCount: number;
  jobAdvanceIssues: JobAdvanceIssueItem[];
  hangingJobAdvanceCount: number;
  inactiveHelperActiveJobCount: number;
  incompleteHelperCount: number;
  volunteerAjarIssues: VolunteerHealthIssueItem[];
  volunteerSSebarIssues: VolunteerHealthIssueItem[];
  volunteerSyncableIdentitasCount: number;
  totalAjarIssues: number;
  totalVolunteerAndJobIssues: number;
  totalAllIssues: number;
}

function getAjarMutasiConnection(
  tx: TransaksiAjarItem,
  mutasiItems: MutasiItem[]
): { connectedAmount: number; connectedCount: number } {
  let connectedAmount = 0;
  let connectedCount = 0;
  mutasiItems.forEach((m) => {
    (m.linkedTransactions || []).forEach((l) => {
      const isMatch = l.orderId
        ? l.orderId === tx.id
        : Boolean(tx.orderNumber && l.kode === tx.orderNumber);
      if (isMatch) {
        connectedCount++;
        if (l.dbCr === 'CR') connectedAmount += Math.abs(l.nominalAkhir);
        else if (l.dbCr === 'DB') connectedAmount -= Math.abs(l.nominalAkhir);
        else connectedAmount += l.nominalAkhir;
      }
    });
  });
  return { connectedAmount, connectedCount };
}

function getMutasiRemainingBalance(mutasi: MutasiItem): number {
  const base = Math.abs(mutasi.nominal || 0);
  const used = (mutasi.linkedTransactions || []).reduce(
    (sum, l) => sum + Math.abs(l.nominalAkhir || 0),
    0
  );
  return Math.max(0, base - used);
}

function findBestMutasiCandidateForAjar(
  tx: TransaksiAjarItem,
  targetAmount: number,
  mutasiItems: MutasiItem[]
): { mutasi: MutasiItem | null; score: number } {
  if (targetAmount <= 0) return { mutasi: null, score: 0 };
  const txIso = parseFinancialDateToIso(tx.date);
  const customerNorm = (tx.customerId || '').toLowerCase();
  const orderCodeNorm = (tx.orderNumber || '').toLowerCase();

  let bestMutasi: MutasiItem | null = null;
  let bestScore = 0;

  for (const m of mutasiItems) {
    if (m.dbCr !== 'CR') continue;
    const remaining = getMutasiRemainingBalance(m);
    if (remaining < targetAmount - 1000) continue;

    let score = 0;
    const mutAmount = Math.abs(m.nominal || 0);
    if (Math.abs(mutAmount - targetAmount) < 1) {
      score += 65;
    } else if (Math.abs(remaining - targetAmount) < 1) {
      score += 58;
    } else if (Math.abs(mutAmount - targetAmount) <= 10000) {
      score += 40;
    } else {
      continue;
    }

    const mIso = parseFinancialDateToIso(m.tanggal);
    if (txIso && mIso) {
      const dayDiff = Math.abs(diffDaysBetweenIso(mIso, txIso));
      if (dayDiff === 0) score += 25;
      else if (dayDiff <= 3) score += 18;
      else if (dayDiff <= 7) score += 10;
    }

    const desc = `${m.keterangan || ''} ${m.catatan || ''}`.toLowerCase();
    if (orderCodeNorm && desc.includes(orderCodeNorm)) score += 20;
    const nameTokens = customerNorm
      .replace(/^\d+\s*/, '')
      .split(/\s+/)
      .filter((t) => t.length >= 3);
    if (nameTokens.some((tok) => desc.includes(tok))) score += 15;

    if (score > bestScore) {
      bestScore = score;
      bestMutasi = m;
    }
  }

  return { mutasi: bestScore >= 70 ? bestMutasi : null, score: bestScore };
}

function matchVolunteerToIdentitas(
  vol: VolunteerSSebarItem,
  identitasList: IdentitasItem[]
): IdentitasItem | undefined {
  if (vol.identitasId) {
    const byId = identitasList.find((id) => id.id === vol.identitasId);
    if (byId) return byId;
  }
  const kode = (vol.kode || '').trim();
  if (kode && kode !== '-') {
    const byKode = identitasList.find((id) => (id.codeId || '').trim() === kode);
    if (byKode) return byKode;
  }
  const namaNorm = (vol.nama || '').toLowerCase().trim();
  if (namaNorm) {
    return identitasList.find(
      (id) => (id.namaLengkap || '').toLowerCase().trim() === namaNorm
    );
  }
  return undefined;
}

function countVolunteerActiveSkills(vol: VolunteerSSebarItem): number {
  const skills = vol.skills || {};
  return Object.values(skills).filter((val) => {
    const s = (val || '').trim();
    return s !== '' && s !== '-';
  }).length;
}

export function buildAjarSSebarAuditDigest(params: {
  events?: ItemAjarEvent[];
  projects?: ProjectItem[];
  transaksiAjarList?: TransaksiAjarItem[];
  mutasiItems?: MutasiItem[];
  identitasList?: IdentitasItem[];
  salurItems?: SalurProduct[];
  stokSalurItems?: StokSalurItem[];
  volunteerAJarList?: VolunteerAJarItem[];
  volunteerSSebarList?: VolunteerSSebarItem[];
}): AjarSSebarAuditDigest {
  const events = params.events || loadItemAjarEventsMerged();
  const projects = params.projects || [];
  const transaksiAjarList = params.transaksiAjarList || [];
  const mutasiItems = params.mutasiItems || [];
  const identitasList =
    params.identitasList && params.identitasList.length > 0
      ? params.identitasList
      : INITIAL_IDENTITAS;
  const salurItems =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : [...INITIAL_BOOKS, ...CROSS_SELLING_BOOKS];
  const stokSalurItems = params.stokSalurItems || getStoredStokSalurItems();
  const volunteerAJarList = params.volunteerAJarList || [];
  const volunteerSSebarList = params.volunteerSSebarList || [];

  // 1. Event Status Drift
  const eventStatusDrifts: EventStatusDriftItem[] = [];
  events.forEach((evt) => {
    const currentStatus = normalizeEventStatusLabel(evt.status);
    const resolved = resolveExpectedEventStatus(evt, projects);
    if (currentStatus !== resolved.expectedStatus) {
      eventStatusDrifts.push({
        event: evt,
        currentStatus,
        expectedStatus: resolved.expectedStatus,
        reason: resolved.sourceReason,
      });
    }
  });

  // 2. Kepanitiaan Audit
  const kepanitiaanIssues: KepanitiaanIssueItem[] = [];
  let kepanitiaanDuplicateCleanableCount = 0;

  events.forEach((evt) => {
    const nodes = loadStrukturKepanitiaan(evt.id, evt.name);
    let duplicateIdsInNodeCount = 0;
    let unassignedNodeCount = 0;
    const personRoleCount = new Map<string, number>();

    nodes.forEach((node) => {
      const rawIds =
        node.identitasIds && node.identitasIds.length > 0
          ? node.identitasIds
          : node.identitasId
          ? [node.identitasId]
          : [];
      const cleaned = rawIds.filter((x) => Boolean(x && x.trim()));
      if (cleaned.length === 0) {
        unassignedNodeCount++;
      } else {
        const uniqueSet = new Set(cleaned);
        if (uniqueSet.size < cleaned.length) {
          duplicateIdsInNodeCount += cleaned.length - uniqueSet.size;
        }
        uniqueSet.forEach((pid) => {
          personRoleCount.set(pid, (personRoleCount.get(pid) || 0) + 1);
        });
      }
    });

    let overloadedId = '';
    let overloadedRoleCount = 0;
    personRoleCount.forEach((count, pid) => {
      if (count > overloadedRoleCount) {
        overloadedRoleCount = count;
        overloadedId = pid;
      }
    });

    if (
      duplicateIdsInNodeCount > 0 ||
      unassignedNodeCount > 0 ||
      overloadedRoleCount >= 3
    ) {
      const overloadedIdentity = identitasList.find((id) => id.id === overloadedId);
      const overloadedPersonName = overloadedIdentity?.namaLengkap || overloadedId || undefined;
      const parts: string[] = [];
      if (duplicateIdsInNodeCount > 0) {
        kepanitiaanDuplicateCleanableCount += duplicateIdsInNodeCount;
        parts.push(`${duplicateIdsInNodeCount} duplikat ID di slot panitia`);
      }
      if (unassignedNodeCount > 0) {
        parts.push(`${unassignedNodeCount} posisi belum terisi`);
      }
      if (overloadedRoleCount >= 3 && overloadedPersonName) {
        parts.push(`${overloadedPersonName} merangkap ${overloadedRoleCount} jabatan`);
      }

      kepanitiaanIssues.push({
        event: evt,
        nodes,
        duplicateIdsInNodeCount,
        unassignedNodeCount,
        overloadedPersonName,
        overloadedRoleCount,
        severity: duplicateIdsInNodeCount > 0 || unassignedNodeCount > 0 ? 'kritis' : 'tinjau',
        summary: parts.join(' · '),
      });
    }
  });

  // 3. Transaksi A-AJAR Audit
  const ajarTxIssues: AjarTransactionIssueItem[] = [];
  let ajarUnlinkedWithCandidateCount = 0;
  let ajarPaidReadyToSyncFromMutasiCount = 0;
  let ajarUnpaidCount = 0;
  let ajarIncompleteContactCount = 0;

  transaksiAjarList.forEach((tx) => {
    const targetAmount = parseMoneySafe(tx.totalDana);
    const { connectedAmount, connectedCount } = getAjarMutasiConnection(tx, mutasiItems);
    const isPaidBadge = tx.statusBadges.some((b) => b.toLowerCase() === 'paid');
    const hasSayPaid =
      targetAmount === 0 ||
      Boolean(
        tx.sayPaidData &&
          tx.sayPaidData.length > 0 &&
          tx.sayPaidData.some(
            (r) =>
              (r.nominal !== '' && r.nominal !== 0 && r.nominal !== undefined) ||
              Boolean(r.rekening && r.rekening.trim()) ||
              Boolean(r.tanggalPembayaran && r.tanggalPembayaran.trim())
          )
      );

    // 3a. Connected to mutasi but missing Paid / Say Paid
    if (connectedCount > 0 && targetAmount > 0 && connectedAmount >= targetAmount && (!isPaidBadge || !hasSayPaid)) {
      ajarPaidReadyToSyncFromMutasiCount++;
      ajarTxIssues.push({
        tx,
        issueType: 'paid_mismatch_no_saypaid',
        severity: 'kritis',
        targetAmount,
        connectedAmount,
        candidateScore: 100,
        reason: `Mutasi bank sudah masuk Rp${Math.round(connectedAmount).toLocaleString('id-ID')}, tetapi status Paid / Say Paid belum lengkap`,
      });
      return;
    }

    // 3b. Paid / Say Paid without bank mutasi link
    if (targetAmount > 0 && connectedCount === 0 && (isPaidBadge || hasSayPaid)) {
      const candidate = findBestMutasiCandidateForAjar(tx, targetAmount, mutasiItems);
      if (candidate.mutasi) ajarUnlinkedWithCandidateCount++;
      ajarTxIssues.push({
        tx,
        issueType: 'unlinked_mutasi',
        severity: candidate.mutasi ? 'kritis' : 'tinjau',
        targetAmount,
        connectedAmount,
        bestMutasiCandidate: candidate.mutasi,
        candidateScore: candidate.score,
        reason: candidate.mutasi
          ? `Transaksi Paid tanpa kode mutasi · kandidat mutasi Rp${Math.round(Math.abs(candidate.mutasi.nominal || 0)).toLocaleString('id-ID')} (${candidate.mutasi.tanggal}) siap dicocokkan`
          : `Transaksi Paid (Rp${Math.round(targetAmount).toLocaleString('id-ID')}) belum terhubung ke mutasi bank`,
      });
    } else if (!isPaidBadge && targetAmount > 0) {
      ajarUnpaidCount++;
      const txIso = parseFinancialDateToIso(tx.date);
      const ageDays = txIso ? diffDaysBetweenIso(SEED_REFERENCE_DATE_ISO, txIso) : 0;
      ajarTxIssues.push({
        tx,
        issueType: 'unpaid_overdue',
        severity: ageDays > 7 ? 'kritis' : 'tinjau',
        targetAmount,
        connectedAmount,
        candidateScore: 0,
        reason:
          ageDays > 7
            ? `Belum bayar selama ${ageDays} hari (${tx.date}) · perlu follow-up atau tandai Say Paid`
            : `Status pembayaran masih Belum Bayar (${tx.date})`,
      });
    }

    // 3c. Participant identity / HP check for invoice & e-certificate delivery
    const customerTokens = (tx.customerId || '').trim().split(/\s+/);
    const codeGuess = /^\d+$/.test(customerTokens[0] || '') ? customerTokens[0] : '';
    const nameGuess = (codeGuess ? customerTokens.slice(1).join(' ') : tx.customerId || '').toLowerCase().trim();
    const matchedId = identitasList.find(
      (id) =>
        (codeGuess && id.codeId === codeGuess) ||
        (nameGuess && id.namaLengkap.toLowerCase().trim() === nameGuess)
    );
    if (!matchedId || !matchedId.nomorHp || matchedId.nomorHp.trim() === '' || matchedId.nomorHp.trim() === '-') {
      ajarIncompleteContactCount++;
      ajarTxIssues.push({
        tx,
        issueType: 'incomplete_participant_contact',
        severity: 'tinjau',
        targetAmount,
        connectedAmount,
        candidateScore: 0,
        reason: `Peserta "${tx.customerId || tx.recipients?.[0] || '-'}" belum memiliki nomor HP di Identitas untuk kirim Invoice / E-Sertifikat`,
      });
    }
  });

  // 4. Job Advance S-SEBAR Audit across AAjakItemSalurRecord
  const recordsMap = loadAllAAjakItemSalurRecordsMap(salurItems);
  const jobAdvanceIssues: JobAdvanceIssueItem[] = [];
  const activeJobCountByVolunteerId = new Map<string, number>();

  let hangingJobAdvanceCount = 0;
  let inactiveHelperActiveJobCount = 0;
  let incompleteHelperCount = 0;

  const findVolunteerForHelper = (helper: AAjakHelperRow): { vol?: VolunteerSSebarItem; idObj?: IdentitasItem } => {
    const idObj = identitasList.find((id) => id.id === helper.identitasId);
    const vol = volunteerSSebarList.find((v) => {
      if (v.identitasId && helper.identitasId && v.identitasId === helper.identitasId) return true;
      if (idObj?.codeId && v.kode === idObj.codeId) return true;
      if (
        idObj?.namaLengkap &&
        v.nama.toLowerCase().trim() === idObj.namaLengkap.toLowerCase().trim()
      ) {
        return true;
      }
      return false;
    });
    return { vol, idObj };
  };

  Object.values(recordsMap).forEach((rec) => {
    const product = salurItems.find((s) => s.id === rec.itemId);
    const stock = product ? getRealtimeStockForSalurProduct(product, stokSalurItems) : 0;
    const hasWarehouseStock = stock > 0;

    (rec.helpers || []).forEach((helper) => {
      const isRowEmpty = !helper.identitasId && !helper.jobAdvance;
      if (isRowEmpty) return;

      const { vol, idObj } = findVolunteerForHelper(helper);
      const helperDisplayName =
        idObj?.namaLengkap || vol?.nama || helper.identitasId || 'Personil belum dipilih';
      const active = isHelperActive(helper);

      if (active && vol) {
        activeJobCountByVolunteerId.set(
          vol.id,
          (activeJobCountByVolunteerId.get(vol.id) || 0) + 1
        );
      }

      if (active && vol && !vol.isAktif) {
        inactiveHelperActiveJobCount++;
        jobAdvanceIssues.push({
          itemId: rec.itemId,
          itemTitle: rec.itemTitle || product?.title || rec.itemId,
          salurProduct: product,
          helper,
          helperDisplayName,
          matchedVolunteer: vol,
          issueType: 'inactive_volunteer_active_job',
          severity: 'kritis',
          daysElapsed: 0,
          hasWarehouseStock,
          reason: `${helperDisplayName} berstatus Nonaktif di Database Relawan, namun masih aktif memegang "${helper.jobAdvance || 'Tugas'}"`,
        });
      }

      const startIso = parseFinancialDateToIso(helper.tanggalMulai);
      const daysElapsed = startIso
        ? Math.max(0, diffDaysBetweenIso(SEED_REFERENCE_DATE_ISO, startIso))
        : 0;

      if (active && (hasWarehouseStock || daysElapsed >= 45)) {
        hangingJobAdvanceCount++;
        jobAdvanceIssues.push({
          itemId: rec.itemId,
          itemTitle: rec.itemTitle || product?.title || rec.itemId,
          salurProduct: product,
          helper,
          helperDisplayName,
          matchedVolunteer: vol,
          issueType: 'hanging_assignment',
          severity: hasWarehouseStock || daysElapsed >= 90 ? 'kritis' : 'tinjau',
          daysElapsed,
          hasWarehouseStock,
          reason: hasWarehouseStock
            ? `Stok buku sudah tersedia (${stock} eks), namun tugas "${helper.jobAdvance || '-'}" (${helperDisplayName}) belum ditutup Tanggal Selesai`
            : `Tugas "${helper.jobAdvance || '-'}" (${helperDisplayName}) menggantung ${daysElapsed} hari sejak ${helper.tanggalMulai || '-'} tanpa Tanggal Selesai`,
        });
      }

      if (!helper.identitasId || !helper.jobAdvance) {
        incompleteHelperCount++;
        jobAdvanceIssues.push({
          itemId: rec.itemId,
          itemTitle: rec.itemTitle || product?.title || rec.itemId,
          salurProduct: product,
          helper,
          helperDisplayName,
          matchedVolunteer: vol,
          issueType: 'incomplete_helper',
          severity: 'tinjau',
          daysElapsed,
          hasWarehouseStock,
          reason: !helper.identitasId
            ? `Baris penugasan "${helper.jobAdvance || '-'}" belum memiliki nama personil Identitas`
            : `Penugasan untuk ${helperDisplayName} belum memilih peran Job Advance`,
        });
      }
    });
  });

  // 5. Volunteer Health Audit (A-JAR & S-SEBAR)
  let volunteerSyncableIdentitasCount = 0;

  const evaluateVolunteers = (
    list: VolunteerSSebarItem[],
    scope: 'ajar' | 'ssebar'
  ): VolunteerHealthIssueItem[] => {
    const out: VolunteerHealthIssueItem[] = [];
    list.forEach((vol) => {
      const missingCv = !vol.cvUrl || !vol.cvUrl.trim();
      const missingPhone = !vol.noHp || !vol.noHp.trim() || vol.noHp.trim() === '-';
      const skillCount = countVolunteerActiveSkills(vol);
      const missingSkill = skillCount === 0;
      const matchedIdentitas = matchVolunteerToIdentitas(vol, identitasList);
      const unlinkedIdentitas = !vol.identitasId;
      const activeJobCount =
        scope === 'ssebar' ? activeJobCountByVolunteerId.get(vol.id) || 0 : 0;
      const inactiveWhileHoldingJob = !vol.isAktif && activeJobCount > 0;

      if (unlinkedIdentitas && matchedIdentitas) {
        volunteerSyncableIdentitasCount++;
      }

      if (
        missingCv ||
        missingPhone ||
        missingSkill ||
        unlinkedIdentitas ||
        inactiveWhileHoldingJob
      ) {
        const parts: string[] = [];
        if (inactiveWhileHoldingJob) parts.push(`Nonaktif padahal pegang ${activeJobCount} Job Advance aktif`);
        if (missingCv) parts.push('CV belum diisi');
        if (missingPhone) parts.push('No. HP kosong');
        if (missingSkill) parts.push('Belum ada skill Job Advance');
        if (unlinkedIdentitas) {
          parts.push(
            matchedIdentitas
              ? `Belum tertaut ke Identitas (${matchedIdentitas.codeId})`
              : 'Belum tertaut ke master Identitas'
          );
        }
        out.push({
          scope,
          volunteer: vol,
          missingCv,
          missingPhone,
          missingSkill,
          unlinkedIdentitas,
          matchedIdentitas,
          inactiveWhileHoldingJob,
          activeJobCount,
          severity: inactiveWhileHoldingJob || missingCv ? 'kritis' : 'tinjau',
          summary: parts.join(' · '),
        });
      }
    });
    return out;
  };

  const volunteerAjarIssues = evaluateVolunteers(volunteerAJarList, 'ajar');
  const volunteerSSebarIssues = evaluateVolunteers(volunteerSSebarList, 'ssebar');

  const totalAjarIssues =
    eventStatusDrifts.length +
    kepanitiaanIssues.length +
    ajarTxIssues.length;

  const totalVolunteerAndJobIssues =
    jobAdvanceIssues.length +
    volunteerAjarIssues.length +
    volunteerSSebarIssues.length;

  return {
    events,
    eventStatusDrifts,
    kepanitiaanIssues,
    kepanitiaanDuplicateCleanableCount,
    ajarTxIssues,
    ajarUnlinkedWithCandidateCount,
    ajarPaidReadyToSyncFromMutasiCount,
    ajarUnpaidCount,
    ajarIncompleteContactCount,
    jobAdvanceIssues,
    hangingJobAdvanceCount,
    inactiveHelperActiveJobCount,
    incompleteHelperCount,
    volunteerAjarIssues,
    volunteerSSebarIssues,
    volunteerSyncableIdentitasCount,
    totalAjarIssues,
    totalVolunteerAndJobIssues,
    totalAllIssues: totalAjarIssues + totalVolunteerAndJobIssues,
  };
}

// ---------- 1-CLICK ACTION EXECUTORS ----------

export function executeOneClickSyncEventStatuses(
  events: ItemAjarEvent[],
  projects: ProjectItem[],
  onSaveEvents?: (updated: ItemAjarEvent[]) => void,
  actorName: string = 'Admin A-AJAR'
): { updatedEvents: ItemAjarEvent[]; syncedCount: number } {
  let syncedCount = 0;
  const updatedEvents = events.map((evt) => {
    const currentStatus = normalizeEventStatusLabel(evt.status);
    const resolved = resolveExpectedEventStatus(evt, projects);
    if (currentStatus !== resolved.expectedStatus) {
      syncedCount++;
      return { ...evt, status: resolved.expectedStatus };
    }
    return evt;
  });

  if (syncedCount > 0) {
    saveItemAjarEventsMerged(updatedEvents);
    onSaveEvents?.(updatedEvents);
    dispatchAuditEvent({
      module: 'AJAR',
      recordId: `sync-event-status-${Date.now()}`,
      recordTitle: `Sinkron Status ${syncedCount} Event A-AJAR`,
      actionType: 'Ubah',
      field: 'Status Event A-AJAR vs Proyek SAPA',
      oldValue: `${syncedCount} status tidak selaras`,
      newValue: `${syncedCount} event disinkronkan`,
      alasan: 'Sinkronisasi otomatis 1-klik status Event A-AJAR terhadap Proyek SAPA & rentang tanggal',
      author: actorName,
    });
  }

  return { updatedEvents, syncedCount };
}

export function executeOneClickCleanKepanitiaanDuplicates(
  events: ItemAjarEvent[],
  actorName: string = 'Admin A-AJAR'
): { cleanedEventsCount: number; removedDuplicateSlots: number } {
  let cleanedEventsCount = 0;
  let removedDuplicateSlots = 0;

  events.forEach((evt) => {
    const nodes = loadStrukturKepanitiaan(evt.id, evt.name);
    let eventModified = false;

    const updatedNodes = nodes.map((node) => {
      if (!node.identitasIds || node.identitasIds.length === 0) return node;
      const seen = new Set<string>();
      const deduped: string[] = [];
      node.identitasIds.forEach((id) => {
        const clean = (id || '').trim();
        if (!clean || seen.has(clean)) {
          if (clean) removedDuplicateSlots++;
          eventModified = true;
          return;
        }
        seen.add(clean);
        deduped.push(clean);
      });
      if (deduped.length !== node.identitasIds.length) {
        return {
          ...node,
          identitasId: deduped[0] || '',
          identitasIds: deduped,
        };
      }
      return node;
    });

    if (eventModified) {
      cleanedEventsCount++;
      saveStrukturKepanitiaan(evt.id, updatedNodes);
    }
  });

  if (cleanedEventsCount > 0) {
    notifyAjarSSebarAuditUpdated();
    dispatchAuditEvent({
      module: 'AJAR',
      recordId: `clean-kepanitiaan-${Date.now()}`,
      recordTitle: `Bersihkan Duplikat Kepanitiaan (${cleanedEventsCount} event)`,
      actionType: 'Ubah',
      field: 'Struktur Kepanitiaan Event A-AJAR',
      oldValue: `${removedDuplicateSlots} duplikat ID personil di node panitia`,
      newValue: 'Slot personil unik dan rapi',
      alasan: 'Pembersihan 1-klik duplikasi personil pada node kepanitiaan A-AJAR',
      author: actorName,
    });
  }

  return { cleanedEventsCount, removedDuplicateSlots };
}

export function executeOneClickAutoConnectAjarMutasi(
  transaksiAjarList: TransaksiAjarItem[],
  mutasiItems: MutasiItem[],
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void,
  actorName: string = 'Finance & Admin A-AJAR'
): { updatedMutasiItems: MutasiItem[]; matchedCount: number; matchedNominal: number } {
  const usedMutasiIds = new Set<string>();
  const additionsByMutasiId = new Map<string, MutasiLinkedTransaction>();
  let matchedNominal = 0;

  transaksiAjarList.forEach((tx) => {
    const targetAmount = parseMoneySafe(tx.totalDana);
    if (targetAmount <= 0) return;
    const { connectedCount } = getAjarMutasiConnection(tx, mutasiItems);
    if (connectedCount > 0) return;

    const candidate = findBestMutasiCandidateForAjar(
      tx,
      targetAmount,
      mutasiItems.filter((m) => !usedMutasiIds.has(m.id))
    );
    if (!candidate.mutasi) return;

    usedMutasiIds.add(candidate.mutasi.id);
    matchedNominal += targetAmount;

    additionsByMutasiId.set(candidate.mutasi.id, {
      id: `link-ajar-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      orderId: tx.id,
      kode: tx.orderNumber || tx.kodeTransaksi || tx.id,
      dbCr: 'CR',
      nominalAkhir: Math.abs(targetAmount),
      sourceType: 'ajar',
      sourceId: tx.id,
      label: `A-AJAR · ${tx.customerId || tx.eventName}`,
      createdAt: new Date().toISOString(),
    });
  });

  if (additionsByMutasiId.size === 0) {
    return { updatedMutasiItems: mutasiItems, matchedCount: 0, matchedNominal: 0 };
  }

  const updatedMutasiItems = mutasiItems.map((m) => {
    const link = additionsByMutasiId.get(m.id);
    if (!link) return m;
    return {
      ...m,
      linkedTransactions: [...(m.linkedTransactions || []), link],
    };
  });

  try {
    localStorage.setItem('mutasi_items_data_v1', JSON.stringify(updatedMutasiItems));
  } catch (e) {
    console.error('Failed persisting mutasi items:', e);
  }
  onUpdateMutasiItems?.(updatedMutasiItems);
  notifyAjarSSebarAuditUpdated();

  dispatchAuditEvent({
    module: 'AJAR',
    recordId: `auto-mutasi-ajar-${Date.now()}`,
    recordTitle: `Auto-Konek ${additionsByMutasiId.size} Mutasi A-AJAR`,
    actionType: 'Status Bayar',
    field: 'Koneksi Mutasi Bank Transaksi A-AJAR',
    oldValue: 'Paid tanpa kode mutasi',
    newValue: `${additionsByMutasiId.size} transaksi terhubung (Rp${Math.round(matchedNominal).toLocaleString('id-ID')})`,
    alasan: 'Pencocokan otomatis 1-klik transaksi A-AJAR terhadap mutasi kredit bank',
    author: actorName,
  });

  return {
    updatedMutasiItems,
    matchedCount: additionsByMutasiId.size,
    matchedNominal,
  };
}

export function executeOneClickSyncAjarPaidFromMutasi(
  transaksiAjarList: TransaksiAjarItem[],
  mutasiItems: MutasiItem[],
  onUpdateItems?: (updated: TransaksiAjarItem[]) => void,
  actorName: string = 'Admin A-AJAR'
): { updatedItems: TransaksiAjarItem[]; syncedCount: number } {
  let syncedCount = 0;

  const updatedItems = transaksiAjarList.map((tx) => {
    const targetAmount = parseMoneySafe(tx.totalDana);
    if (targetAmount <= 0) return tx;
    const { connectedAmount, connectedCount } = getAjarMutasiConnection(tx, mutasiItems);
    if (connectedCount === 0 || connectedAmount < targetAmount) return tx;

    const isPaidBadge = tx.statusBadges.some((b) => b.toLowerCase() === 'paid');
    const hasSayPaid = Boolean(tx.sayPaidData && tx.sayPaidData.length > 0);
    if (isPaidBadge && hasSayPaid) return tx;

    syncedCount++;
    const matchedMutasi = mutasiItems.find((m) =>
      (m.linkedTransactions || []).some((l) =>
        l.orderId ? l.orderId === tx.id : l.kode === tx.orderNumber
      )
    );
    const defaultSayPaid: SayPaidRecord[] = hasSayPaid
      ? tx.sayPaidData!
      : [
          {
            id: `sp-ajar-${Date.now()}`,
            nominal: targetAmount,
            rekening: matchedMutasi?.rekeningBank || 'Mutasi Bank Terverifikasi',
            tanggalPembayaran: matchedMutasi?.tanggal || tx.date,
            catatan: `Sinkron otomatis dari Mutasi Bank (${matchedMutasi?.kode || 'CR'})`,
          },
        ];

    const badges = isPaidBadge
      ? tx.statusBadges
      : ['Paid', ...tx.statusBadges.filter((b) => !b.toLowerCase().includes('belum'))];

    return {
      ...tx,
      statusBadges: badges,
      sayPaidData: defaultSayPaid,
    };
  });

  if (syncedCount > 0) {
    onUpdateItems?.(updatedItems);
    notifyAjarSSebarAuditUpdated();
    dispatchAuditEvent({
      module: 'AJAR',
      recordId: `sync-paid-ajar-${Date.now()}`,
      recordTitle: `Sinkron Status Paid ${syncedCount} Transaksi A-AJAR`,
      actionType: 'Status Bayar',
      field: 'Status Bayar & Say Paid A-AJAR',
      oldValue: 'Belum Paid / Say Paid kosong',
      newValue: `${syncedCount} transaksi ditandai Paid`,
      alasan: 'Mutasi bank sudah terhubung penuh untuk transaksi A-AJAR terkait',
      author: actorName,
    });
  }

  return { updatedItems, syncedCount };
}

export function executeOneClickCompleteHangingJobAdvances(
  hangingIssues: JobAdvanceIssueItem[],
  salurItems: SalurProduct[] = [...INITIAL_BOOKS, ...CROSS_SELLING_BOOKS],
  actorName: string = 'Admin S-SEBAR'
): { completedCount: number } {
  const hangingOnly = hangingIssues.filter((i) => i.issueType === 'hanging_assignment');
  if (hangingOnly.length === 0) return { completedCount: 0 };

  const recordsMap = loadAllAAjakItemSalurRecordsMap(salurItems);
  const todayFormatted = formatShortIndoDate(new Date());
  const targetByItem = new Map<string, Set<string>>();

  hangingOnly.forEach((issue) => {
    const set = targetByItem.get(issue.itemId) || new Set<string>();
    set.add(issue.helper.id);
    targetByItem.set(issue.itemId, set);
  });

  let completedCount = 0;
  targetByItem.forEach((helperIds, itemId) => {
    const rec = recordsMap[itemId];
    if (!rec) return;
    const updatedHelpers = rec.helpers.map((h) => {
      if (!helperIds.has(h.id)) return h;
      completedCount++;
      return {
        ...h,
        tanggalSelesai: todayFormatted,
      };
    });
    recordsMap[itemId] = {
      ...rec,
      helpers: updatedHelpers,
      updatedAt: new Date().toISOString(),
    };
  });

  if (completedCount > 0) {
    saveAllAAjakItemSalurRecordsMap(recordsMap);
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `complete-job-advance-${Date.now()}`,
      recordTitle: `Tandai Selesai ${completedCount} Job Advance S-SEBAR`,
      actionType: 'Ubah',
      field: 'Tanggal Selesai Penugasan A-AJAK Item S-SEBAR',
      oldValue: 'Tanggal Selesai kosong (menggantung)',
      newValue: `${completedCount} tugas ditutup (${todayFormatted})`,
      alasan: 'Penyelesaian 1-klik penugasan Job Advance S-SEBAR yang sudah rampung / melewati SLA',
      author: actorName,
    });
  }

  return { completedCount };
}

export function executeOneClickResolveInactiveJobConflicts(
  mode: 'reactivate_volunteers' | 'close_job_rows',
  inactiveIssues: JobAdvanceIssueItem[],
  volunteerSSebarList: VolunteerSSebarItem[],
  onBulkSaveVolunteers?: (updated: VolunteerSSebarItem[]) => void,
  salurItems: SalurProduct[] = [...INITIAL_BOOKS, ...CROSS_SELLING_BOOKS],
  actorName: string = 'Admin S-SEBAR'
): { resolvedCount: number } {
  const conflicts = inactiveIssues.filter(
    (i) => i.issueType === 'inactive_volunteer_active_job'
  );
  if (conflicts.length === 0) return { resolvedCount: 0 };

  if (mode === 'reactivate_volunteers') {
    const targetIds = new Set(
      conflicts
        .map((c) => c.matchedVolunteer?.id)
        .filter((x): x is string => Boolean(x))
    );
    if (targetIds.size === 0) return { resolvedCount: 0 };

    const updatedVolunteers = volunteerSSebarList.map((v) => {
      if (!targetIds.has(v.id)) return v;
      return {
        ...v,
        isAktif: true,
        periodeAktif: `${v.periodeAktif || 'Aktif'} · Diaktifkan ulang ${formatShortIndoDate(new Date())}`,
      };
    });

    onBulkSaveVolunteers?.(updatedVolunteers);
    notifyAjarSSebarAuditUpdated();
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `reactivate-vol-${Date.now()}`,
      recordTitle: `Aktifkan Ulang ${targetIds.size} Relawan Pemegang Job Advance`,
      actionType: 'Ubah',
      field: 'Status Aktif Relawan S-SEBAR',
      oldValue: 'Nonaktif',
      newValue: 'Aktif',
      alasan: 'Penyelarasan status relawan yang masih memegang tugas Job Advance aktif',
      author: actorName,
    });
    return { resolvedCount: targetIds.size };
  }

  const recordsMap = loadAllAAjakItemSalurRecordsMap(salurItems);
  const todayFormatted = formatShortIndoDate(new Date());
  let resolvedCount = 0;

  conflicts.forEach((c) => {
    const rec = recordsMap[c.itemId];
    if (!rec) return;
    rec.helpers = rec.helpers.map((h) => {
      if (h.id !== c.helper.id) return h;
      resolvedCount++;
      return { ...h, tanggalSelesai: todayFormatted };
    });
    rec.updatedAt = new Date().toISOString();
  });

  if (resolvedCount > 0) {
    saveAllAAjakItemSalurRecordsMap(recordsMap);
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `close-inactive-jobs-${Date.now()}`,
      recordTitle: `Tutup ${resolvedCount} Job Advance Personil Nonaktif`,
      actionType: 'Ubah',
      field: 'Penugasan Job Advance Item S-SEBAR',
      oldValue: 'Dipegang relawan nonaktif',
      newValue: `Ditutup (${todayFormatted})`,
      alasan: 'Melepas tugas aktif dari relawan yang berstatus Nonaktif',
      author: actorName,
    });
  }
  return { resolvedCount };
}

export function executeOneClickSyncVolunteersWithIdentitas(
  volunteers: VolunteerSSebarItem[],
  identitasList: IdentitasItem[],
  scope: 'ajar' | 'ssebar',
  onBulkSave?: (updated: VolunteerSSebarItem[]) => void,
  actorName: string = 'Admin A-AJAK'
): { updatedList: VolunteerSSebarItem[]; syncedCount: number } {
  let syncedCount = 0;
  const updatedList = volunteers.map((vol) => {
    const matched = matchVolunteerToIdentitas(vol, identitasList);
    if (!matched) return vol;

    const nextIdentitasId = vol.identitasId || matched.id;
    const nextNoHp =
      !vol.noHp || vol.noHp.trim() === '' || vol.noHp.trim() === '-'
        ? matched.nomorHp && matched.nomorHp !== '-'
          ? matched.nomorHp
          : vol.noHp
        : vol.noHp;
    const nextEmail =
      !vol.email || vol.email.trim() === ''
        ? matched.email && matched.email !== '-'
          ? matched.email
          : vol.email
        : vol.email;

    const changed =
      nextIdentitasId !== vol.identitasId ||
      nextNoHp !== vol.noHp ||
      nextEmail !== vol.email;

    if (!changed) return vol;
    syncedCount++;
    return {
      ...vol,
      identitasId: nextIdentitasId,
      noHp: nextNoHp,
      email: nextEmail,
    };
  });

  if (syncedCount > 0) {
    onBulkSave?.(updatedList);
    notifyAjarSSebarAuditUpdated();
    dispatchAuditEvent({
      module: 'IDENTITAS',
      recordId: `sync-vol-${scope}-${Date.now()}`,
      recordTitle: `Sinkron ${syncedCount} Profil Relawan ${scope === 'ajar' ? 'A-JAR' : 'S-SEBAR'}`,
      actionType: 'Ubah',
      field: 'Tautan Identitas & Kontak Relawan',
      oldValue: 'Belum tertaut Identitas / kontak kosong',
      newValue: `${syncedCount} relawan diperbarui dari Identitas`,
      alasan: 'Sinkronisasi otomatis 1-klik tautan Identitas, nomor HP, dan email relawan A-AJAK',
      author: actorName,
    });
  }

  return { updatedList, syncedCount };
}
