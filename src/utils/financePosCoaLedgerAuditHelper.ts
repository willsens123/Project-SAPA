import {
  JenisProyekItem,
  MutasiItem,
  MutasiLinkedTransaction,
  PengeluaranItem,
  ProjectItem,
} from '../types';
import {
  PosKeuanganItem,
  savePosKeuanganToStorage,
} from '../posKeuanganData';
import {
  PosPemasukanGroup,
  savePosPemasukanToStorage,
} from '../posPemasukanData';
import {
  PosPengeluaranGroup,
  savePosPengeluaranToStorage,
} from '../posPengeluaranData';
import {
  KebutuhanPengeluaranItem,
  saveKebutuhanPengeluaranToStorage,
} from '../kebutuhanPengeluaranData';
import {
  CoaAccount,
  JournalCoaOverride,
  JournalEntry,
  generateJournalsFromMutasi,
  loadReversalJournals,
  saveBatchJournalCoaOverrides,
  saveCoaList,
} from '../accountingData';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { dispatchAuditEvent } from './auditEventBus';
import {
  notifyJournalAuditUpdated,
  suggestBetterCoaForJournal,
} from './reconciliationJournalAuditHelper';

export const FINANCE_POS_COA_LEDGER_UPDATED_EVENT =
  'yppln_finance_pos_coa_ledger_updated';

export function emitFinancePosCoaLedgerUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(FINANCE_POS_COA_LEDGER_UPDATED_EVENT));
  }
  notifyJournalAuditUpdated();
}

export interface PosAllocationIssueItem {
  id: string;
  kind: 'pemasukan' | 'pengeluaran';
  groupId: string;
  groupName: string;
  totalPercent: number;
  allocationCount: number;
  issueType: 'not_100_percent' | 'empty_allocations' | 'broken_pos_ref';
  reason: string;
  suggestedSummary: string;
}

export interface PosKeuanganCoaGapItem {
  id: string;
  posItem: PosKeuanganItem;
  issueType: 'missing_coa' | 'orphan_coa';
  reason: string;
  suggestedCoaNo: string;
  suggestedCoaName: string;
}

export interface CoaMasterIssueItem {
  id: string;
  issueType:
    | 'missing_coa'
    | 'wrong_pos_normal'
    | 'duplicate_coa'
    | 'opening_balance_imbalance';
  severity: 'kritis' | 'tinjau';
  noAkun: string;
  namaAkun: string;
  sourceHint: string;
  reason: string;
  suggestedPos: 'D' | 'K';
  suggestedKelompok: CoaAccount['kelompok'];
  suggestedNamaAkun: string;
  imbalanceAmount?: number;
}

export interface KebutuhanMappingIssueItem {
  id: string;
  item: KebutuhanPengeluaranItem;
  issueType:
    | 'missing_coa'
    | 'orphan_coa'
    | 'missing_pos_ref'
    | 'out_of_range_coa';
  reason: string;
  suggestedCoaNo?: string;
  suggestedCoaName?: string;
  suggestedPosPengeluaran?: string;
  suggestedPosPengeluaranId?: string;
}

export interface PengeluaranComplianceIssueItem {
  id: string;
  item: PengeluaranItem;
  issueType:
    | 'unlinked_mutasi'
    | 'missing_bon'
    | 'missing_pos_or_divisi'
    | 'invalid_nominal';
  severity: 'kritis' | 'tinjau';
  reason: string;
  matchedMutasi?: MutasiItem;
  matchScore: number;
  suggestedPosKeluar?: string;
  suggestedDivisi?: string;
  canAutoFix: boolean;
}

export interface BukuBesarAnomalyItem {
  id: string;
  issueType:
    | 'contra_balance'
    | 'fallback_coa_posting'
    | 'pos_kas_drift'
    | 'trial_balance_diff';
  severity: 'kritis' | 'tinjau';
  noAkun: string;
  namaAkun: string;
  kelompok: string;
  posNormal: 'D' | 'K';
  saldoAkhir: number;
  reason: string;
  entry?: JournalEntry;
  lineId?: string;
  fallbackCode?: string;
  suggestedCoaCode?: string;
  suggestedCoaName?: string;
  driftAmount?: number;
}

export interface FinancePosCoaLedgerDigest {
  posAllocationIssues: PosAllocationIssueItem[];
  posKeuanganCoaGaps: PosKeuanganCoaGapItem[];
  coaMasterIssues: CoaMasterIssueItem[];
  kebutuhanMappingIssues: KebutuhanMappingIssueItem[];
  pengeluaranComplianceIssues: PengeluaranComplianceIssueItem[];
  unlinkedPengeluaranWithCandidateCount: number;
  missingBonCount: number;
  missingPosOrDivisiPengeluaranCount: number;
  bukuBesarAnomalies: BukuBesarAnomalyItem[];
  fallbackPostingCount: number;
  contraBalanceCount: number;
  openingTrialBalanceDebet: number;
  openingTrialBalanceKredit: number;
  openingBalanceDiff: number;
  journalCount: number;
  ledgerDebetTotal: number;
  ledgerKreditTotal: number;
  ledgerDiff: number;
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  pillar4IssueCount: number;
  totalAllIssues: number;
}

function normalizeText(v?: string | null): string {
  return (v || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expectedNormalPosForKelompok(
  kelompok: CoaAccount['kelompok']
): 'D' | 'K' {
  if (
    kelompok === 'KEWAJIBAN' ||
    kelompok === 'EKUITAS' ||
    kelompok === 'PENDAPATAN'
  ) {
    return 'K';
  }
  return 'D';
}

function inferKelompokFromCode(code: string): CoaAccount['kelompok'] {
  const c = (code || '').trim();
  if (c.startsWith('2')) return 'KEWAJIBAN';
  if (c.startsWith('3')) return 'EKUITAS';
  if (c.startsWith('4')) return 'PENDAPATAN';
  if (c.startsWith('5')) return 'BIAYA PROGRAM';
  if (c.startsWith('6')) return 'BIAYA OPERASIONAL';
  return 'AKTIVA';
}

function parseRangeBounds(rangeStr?: string): [number, number] | null {
  if (!rangeStr) return null;
  const match = rangeStr.match(/(\d{4,6})\s*[-–]\s*(\d{4,6})/);
  if (!match) return null;
  const min = parseInt(match[1], 10);
  const max = parseInt(match[2], 10);
  if (isNaN(min) || isNaN(max)) return null;
  return [Math.min(min, max), Math.max(min, max)];
}

function parseDateTokens(raw?: string): { day: number; month: number; year: number } | null {
  if (!raw) return null;
  const clean = raw.trim();
  const iso = clean.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return {
      year: parseInt(iso[1], 10),
      month: parseInt(iso[2], 10),
      day: parseInt(iso[3], 10),
    };
  }
  const slash = clean.match(/^(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?/);
  if (slash) {
    const yr = slash[3]
      ? slash[3].length === 2
        ? 2000 + parseInt(slash[3], 10)
        : parseInt(slash[3], 10)
      : 2021;
    return {
      day: parseInt(slash[1], 10),
      month: parseInt(slash[2], 10),
      year: yr,
    };
  }
  const monthNames: Record<string, number> = {
    jan: 1,
    feb: 2,
    mar: 3,
    apr: 4,
    mei: 5,
    may: 5,
    jun: 6,
    jul: 7,
    agu: 8,
    aug: 8,
    sep: 9,
    okt: 10,
    oct: 10,
    nov: 11,
    des: 12,
    dec: 12,
  };
  const named = clean.toLowerCase().match(/(\d{1,2})\s+([a-z]{3,})\s+(\d{4})?/);
  if (named) {
    const m = monthNames[named[2].slice(0, 3)];
    if (m) {
      return {
        day: parseInt(named[1], 10),
        month: m,
        year: named[3] ? parseInt(named[3], 10) : 2021,
      };
    }
  }
  return null;
}

function dayDistance(d1?: string, d2?: string): number {
  const a = parseDateTokens(d1);
  const b = parseDateTokens(d2);
  if (!a || !b) return 999;
  const t1 = new Date(a.year, a.month - 1, a.day).getTime();
  const t2 = new Date(b.year, b.month - 1, b.day).getTime();
  return Math.abs(Math.round((t1 - t2) / (1000 * 60 * 60 * 24)));
}

function findBestDebitMutasiForPengeluaran(
  item: PengeluaranItem,
  mutasiItems: MutasiItem[]
): { mutasi: MutasiItem | null; score: number } {
  const nominal = Math.abs(Number(item.nominal) || 0);
  if (nominal <= 0) return { mutasi: null, score: 0 };

  const ketNorm = normalizeText(`${item.keterangan} ${item.kebutuhan} ${item.dikeluarkan}`);
  const ketWords = ketNorm.split(' ').filter((w) => w.length >= 3);

  let best: MutasiItem | null = null;
  let bestScore = 0;

  mutasiItems.forEach((m) => {
    if (m.type !== 'DB') return;
    // Skip mutasi already fully linked to another pengeluaran with same/larger amount
    const existingAllocated = (m.linkedTransactions || []).reduce(
      (sum, l) => sum + Math.abs(l.nominalAkhir || 0),
      0
    );
    const alreadyContainsItem = (m.linkedTransactions || []).some(
      (l) => l.orderId === item.id || (item.no && l.kode === item.no)
    );
    if (alreadyContainsItem) return;
    if (existingAllocated >= m.amount - 500 && existingAllocated > 0) return;

    const amtDiff = Math.abs(m.amount - nominal);
    const remainingAmtDiff = Math.abs(m.amount - existingAllocated - nominal);
    const minDiff = Math.min(amtDiff, remainingAmtDiff);

    let score = 0;
    if (minDiff === 0) {
      score += 60;
    } else if (minDiff <= 6500 && minDiff <= nominal * 0.05) {
      // Bank transfer fee tolerance (e.g. BI-FAST 2500 / LLG 6500)
      score += 46;
    } else {
      return;
    }

    const dist = dayDistance(item.tanggal, m.date);
    if (dist === 0) score += 25;
    else if (dist <= 2) score += 18;
    else if (dist <= 7) score += 10;

    const bankText = normalizeText(`${m.keteranganBank} ${m.catatan || ''}`);
    let wordHits = 0;
    ketWords.forEach((w) => {
      if (bankText.includes(w)) wordHits += 1;
    });
    if (wordHits >= 2) score += 15;
    else if (wordHits === 1) score += 8;

    if (score > bestScore && score >= 60) {
      bestScore = Math.min(100, score);
      best = m;
    }
  });

  return { mutasi: best, score: bestScore };
}

function suggestCoaForPosKeuangan(
  posItem: PosKeuanganItem,
  coaList: CoaAccount[]
): { noAkun: string; namaAkun: string } {
  const aktivaAccounts = coaList.filter(
    (c) => !c.isHeader && c.kelompok === 'AKTIVA' && c.noAkun.startsWith('10')
  );
  const nameNorm = normalizeText(posItem.namaPos);
  const directMatch = aktivaAccounts.find((c) => {
    const cNorm = normalizeText(c.namaAkun);
    return (
      (nameNorm.includes('penerbit') && cNorm.includes('penerbit')) ||
      (nameNorm.includes('retret') && cNorm.includes('retret')) ||
      (nameNorm.includes('non') && cNorm.includes('non')) ||
      (nameNorm.includes('dharma') && !nameNorm.includes('non') && cNorm.includes('dharma') && !cNorm.includes('non')) ||
      cNorm.includes(nameNorm)
    );
  });
  if (directMatch) {
    return { noAkun: directMatch.noAkun, namaAkun: directMatch.namaAkun };
  }

  const maxKasNum = aktivaAccounts
    .map((c) => parseInt(c.noAkun, 10))
    .filter((n) => !isNaN(n) && n >= 10001 && n < 10100);
  const nextNo =
    maxKasNum.length > 0 ? String(Math.max(...maxKasNum) + 1) : '10005';
  return {
    noAkun: nextNo,
    namaAkun: `Kas ${posItem.namaPos}`,
  };
}

function suggestCoaForKebutuhan(
  keb: KebutuhanPengeluaranItem,
  coaList: CoaAccount[]
): { noAkun: string; namaAkun: string } {
  const nonHeader = coaList.filter((c) => !c.isHeader);
  const existingCode = keb.noAkunCoa?.trim();
  if (existingCode) {
    const exact = nonHeader.find((c) => c.noAkun === existingCode);
    if (exact) return { noAkun: exact.noAkun, namaAkun: exact.namaAkun };
  }

  const kebNorm = normalizeText(keb.kebutuhan);
  const nameMatch = nonHeader.find((c) => {
    const cNorm = normalizeText(c.namaAkun);
    return cNorm === kebNorm || (kebNorm.length >= 4 && cNorm.includes(kebNorm));
  });
  if (nameMatch) {
    return { noAkun: nameMatch.noAkun, namaAkun: nameMatch.namaAkun };
  }

  const bounds = parseRangeBounds(keb.rangeCoa);
  if (bounds) {
    const inRange = nonHeader.find((c) => {
      const n = parseInt(c.noAkun, 10);
      return !isNaN(n) && n >= bounds[0] && n <= bounds[1];
    });
    if (inRange) return { noAkun: inRange.noAkun, namaAkun: inRange.namaAkun };
    return {
      noAkun: String(bounds[0]),
      namaAkun: keb.namaAkunCoa || keb.kebutuhan,
    };
  }

  const isProgram = normalizeText(keb.kelompokBiaya).includes('program');
  const prefix = isProgram ? '50' : '60';
  const samePrefix = nonHeader
    .map((c) => parseInt(c.noAkun, 10))
    .filter((n) => !isNaN(n) && String(n).startsWith(prefix));
  const nextNo =
    samePrefix.length > 0
      ? String(Math.max(...samePrefix) + 1)
      : isProgram
      ? '50400'
      : '60800';
  return {
    noAkun: keb.noAkunCoa?.trim() || nextNo,
    namaAkun: keb.namaAkunCoa?.trim() || keb.kebutuhan,
  };
}

function suggestFallbackExpenseOrIncomeCoa(
  entry: JournalEntry,
  fallbackCode: string,
  coaList: CoaAccount[],
  kebutuhanList: KebutuhanPengeluaranItem[]
): { code: string; name: string } | null {
  const better = suggestBetterCoaForJournal(entry, coaList);
  if (better) return { code: better.code, name: better.name };

  const text = normalizeText(
    `${entry.keteranganTransaksi} ${entry.programKegiatan}`
  );
  if (fallbackCode === '69999') {
    const kebMatch = kebutuhanList.find((k) => {
      const kNorm = normalizeText(k.kebutuhan);
      return kNorm.length >= 4 && text.includes(kNorm) && k.noAkunCoa;
    });
    if (kebMatch && kebMatch.noAkunCoa) {
      return {
        code: kebMatch.noAkunCoa,
        name: kebMatch.namaAkunCoa || kebMatch.kebutuhan,
      };
    }
    const operational = coaList.find((c) => c.noAkun === '60101');
    if (text.includes('kantor') || text.includes('atk') || text.includes('operasional')) {
      return {
        code: operational?.noAkun || '60101',
        name: operational?.namaAkun || 'Operasional Kantor',
      };
    }
  }
  return null;
}

export interface BuildFinanceAuditParams {
  posKeuanganList: PosKeuanganItem[];
  posPemasukanList: PosPemasukanGroup[];
  posPengeluaranList: PosPengeluaranGroup[];
  kebutuhanPengeluaranList: KebutuhanPengeluaranItem[];
  coaList: CoaAccount[];
  pengeluaranList: PengeluaranItem[];
  mutasiItems: MutasiItem[];
  projects?: ProjectItem[];
  jenisProyekList?: JenisProyekItem[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  journalEntriesOverride?: JournalEntry[];
}

export function buildFinancePosCoaLedgerDigest(
  params: BuildFinanceAuditParams
): FinancePosCoaLedgerDigest {
  const {
    posKeuanganList = [],
    posPemasukanList = [],
    posPengeluaranList = [],
    kebutuhanPengeluaranList = [],
    coaList = [],
    pengeluaranList = [],
    mutasiItems = [],
    projects = [],
    jenisProyekList = [],
    salurOrders = [],
    donasiOrders = [],
    transaksiAjarList = [],
    journalEntriesOverride,
  } = params;

  const coaByCode = new Map<string, CoaAccount>();
  const coaCounts = new Map<string, number>();
  coaList.forEach((c) => {
    coaCounts.set(c.noAkun, (coaCounts.get(c.noAkun) || 0) + 1);
    if (!coaByCode.has(c.noAkun)) {
      coaByCode.set(c.noAkun, c);
    }
  });

  const posById = new Map<string, PosKeuanganItem>();
  const posByName = new Map<string, PosKeuanganItem>();
  posKeuanganList.forEach((p) => {
    posById.set(p.id, p);
    posByName.set(normalizeText(p.namaPos), p);
  });

  // =========================================================================
  // PILLAR 1: Pos Keuangan, Pos Pemasukan & Pos Pengeluaran Allocation Audit
  // =========================================================================
  const posAllocationIssues: PosAllocationIssueItem[] = [];

  posPemasukanList.forEach((group) => {
    const allocs = group.allocations || [];
    const totalPct = allocs.reduce((s, a) => s + (Number(a.persentase) || 0), 0);
    const hasBrokenRef = allocs.some(
      (a) =>
        !posById.has(a.posKeuanganId) &&
        !posByName.has(normalizeText(a.namaPosKeuangan))
    );

    if (allocs.length === 0) {
      posAllocationIssues.push({
        id: `pos-in-empty-${group.id}`,
        kind: 'pemasukan',
        groupId: group.id,
        groupName: group.namaPosPemasukan,
        totalPercent: 0,
        allocationCount: 0,
        issueType: 'empty_allocations',
        reason: 'Grup Pos Pemasukan belum memiliki alokasi tujuan Pos Keuangan.',
        suggestedSummary: 'Tambahkan alokasi 100% ke Pos Keuangan utama',
      });
    } else if (Math.abs(totalPct - 100) > 0.01) {
      posAllocationIssues.push({
        id: `pos-in-pct-${group.id}`,
        kind: 'pemasukan',
        groupId: group.id,
        groupName: group.namaPosPemasukan,
        totalPercent: Number(totalPct.toFixed(2)),
        allocationCount: allocs.length,
        issueType: 'not_100_percent',
        reason: `Total persentase alokasi ${totalPct}% (wajib tepat 100%).`,
        suggestedSummary: 'Normalisasi proporsional ke 100%',
      });
    } else if (hasBrokenRef) {
      posAllocationIssues.push({
        id: `pos-in-ref-${group.id}`,
        kind: 'pemasukan',
        groupId: group.id,
        groupName: group.namaPosPemasukan,
        totalPercent: totalPct,
        allocationCount: allocs.length,
        issueType: 'broken_pos_ref',
        reason: 'Terdapat ID/nama Pos Keuangan tujuan yang tidak sinkron dengan master Pos.',
        suggestedSummary: 'Sinkronkan ID & nama Pos Keuangan tujuan',
      });
    }
  });

  posPengeluaranList.forEach((group) => {
    const allocs = group.allocations || [];
    const totalPct = allocs.reduce((s, a) => s + (Number(a.persentase) || 0), 0);
    const hasBrokenRef = allocs.some(
      (a) =>
        !posById.has(a.posKeuanganId) &&
        !posByName.has(normalizeText(a.namaPosKeuangan))
    );

    if (allocs.length === 0) {
      posAllocationIssues.push({
        id: `pos-out-empty-${group.id}`,
        kind: 'pengeluaran',
        groupId: group.id,
        groupName: group.namaPosPengeluaran,
        totalPercent: 0,
        allocationCount: 0,
        issueType: 'empty_allocations',
        reason: 'Grup Pos Pengeluaran belum memiliki alokasi sumber Pos Keuangan.',
        suggestedSummary: 'Tambahkan alokasi 100% ke Pos Keuangan utama',
      });
    } else if (Math.abs(totalPct - 100) > 0.01) {
      posAllocationIssues.push({
        id: `pos-out-pct-${group.id}`,
        kind: 'pengeluaran',
        groupId: group.id,
        groupName: group.namaPosPengeluaran,
        totalPercent: Number(totalPct.toFixed(2)),
        allocationCount: allocs.length,
        issueType: 'not_100_percent',
        reason: `Total persentase alokasi ${totalPct}% (wajib tepat 100%).`,
        suggestedSummary: 'Normalisasi proporsional ke 100%',
      });
    } else if (hasBrokenRef) {
      posAllocationIssues.push({
        id: `pos-out-ref-${group.id}`,
        kind: 'pengeluaran',
        groupId: group.id,
        groupName: group.namaPosPengeluaran,
        totalPercent: totalPct,
        allocationCount: allocs.length,
        issueType: 'broken_pos_ref',
        reason: 'Terdapat referensi Pos Keuangan pada alokasi pengeluaran yang belum sinkron.',
        suggestedSummary: 'Sinkronkan ID & nama Pos Keuangan',
      });
    }
  });

  const posKeuanganCoaGaps: PosKeuanganCoaGapItem[] = [];
  posKeuanganList.forEach((posItem) => {
    const coaCode = posItem.coaNoAkun?.trim() || '';
    const suggested = suggestCoaForPosKeuangan(posItem, coaList);
    if (!coaCode) {
      posKeuanganCoaGaps.push({
        id: `pos-coa-missing-${posItem.id}`,
        posItem,
        issueType: 'missing_coa',
        reason: `Pos "${posItem.namaPos}" belum ditautkan ke nomor akun COA Aktiva.`,
        suggestedCoaNo: suggested.noAkun,
        suggestedCoaName: suggested.namaAkun,
      });
    } else if (!coaByCode.has(coaCode)) {
      posKeuanganCoaGaps.push({
        id: `pos-coa-orphan-${posItem.id}`,
        posItem,
        issueType: 'orphan_coa',
        reason: `Pos "${posItem.namaPos}" menunjuk COA ${coaCode} yang belum ada di daftar COA.`,
        suggestedCoaNo: suggested.noAkun,
        suggestedCoaName: suggested.namaAkun,
      });
    }
  });

  const pillar1IssueCount =
    posAllocationIssues.length + posKeuanganCoaGaps.length;

  // =========================================================================
  // Compute active journals once for Pillars 2 & 4
  // =========================================================================
  const reversalJournals = loadReversalJournals();
  const journalEntries =
    journalEntriesOverride ||
    generateJournalsFromMutasi(
      mutasiItems,
      pengeluaranList,
      reversalJournals,
      coaList,
      salurOrders,
      donasiOrders,
      kebutuhanPengeluaranList,
      posPengeluaranList,
      projects,
      jenisProyekList,
      transaksiAjarList
    );

  // =========================================================================
  // PILLAR 2: Master COA Health & Kebutuhan Pengeluaran Mapping
  // =========================================================================
  const coaMasterIssues: CoaMasterIssueItem[] = [];
  const seenMissingCoa = new Set<string>();

  // Check duplicate COA numbers
  coaCounts.forEach((cnt, code) => {
    if (cnt > 1) {
      const acc = coaByCode.get(code);
      coaMasterIssues.push({
        id: `coa-dup-${code}`,
        issueType: 'duplicate_coa',
        severity: 'kritis',
        noAkun: code,
        namaAkun: acc?.namaAkun || code,
        sourceHint: 'Master COA',
        reason: `Nomor akun ${code} muncul ${cnt} kali di daftar COA.`,
        suggestedPos: acc?.pos || 'D',
        suggestedKelompok: acc?.kelompok || inferKelompokFromCode(code),
        suggestedNamaAkun: acc?.namaAkun || code,
      });
    }
  });

  // Check normal balance pos vs kelompok
  coaList.forEach((acc) => {
    if (acc.isHeader) return;
    const expectedPos = expectedNormalPosForKelompok(acc.kelompok);
    if (acc.pos !== expectedPos) {
      coaMasterIssues.push({
        id: `coa-pos-${acc.noAkun}`,
        issueType: 'wrong_pos_normal',
        severity: 'tinjau',
        noAkun: acc.noAkun,
        namaAkun: acc.namaAkun,
        sourceHint: `Kelompok ${acc.kelompok}`,
        reason: `Saldo normal akun "${acc.pos}" tidak sesuai dengan kelompok ${acc.kelompok} (seharusnya ${expectedPos}).`,
        suggestedPos: expectedPos,
        suggestedKelompok: acc.kelompok,
        suggestedNamaAkun: acc.namaAkun,
      });
    }
  });

  // Check missing/orphan COA codes referenced in PosKeuangan, KebutuhanPengeluaran, JenisProyek, Journals
  const registerMissingCoaCandidate = (
    codeRaw: string | undefined,
    fallbackName: string,
    sourceHint: string
  ) => {
    const code = (codeRaw || '').trim();
    if (!code || coaByCode.has(code) || seenMissingCoa.has(code)) return;
    seenMissingCoa.add(code);
    const kelompok = inferKelompokFromCode(code);
    coaMasterIssues.push({
      id: `coa-missing-${code}`,
      issueType: 'missing_coa',
      severity: 'kritis',
      noAkun: code,
      namaAkun: fallbackName || `Akun ${code}`,
      sourceHint,
      reason: `Akun COA ${code} dipakai oleh ${sourceHint} namun belum terdaftar di Master COA.`,
      suggestedPos: expectedNormalPosForKelompok(kelompok),
      suggestedKelompok: kelompok,
      suggestedNamaAkun: fallbackName || `Akun ${code}`,
    });
  };

  posKeuanganList.forEach((p) => {
    if (p.coaNoAkun) {
      registerMissingCoaCandidate(
        p.coaNoAkun,
        p.coaNamaAkun || `Kas ${p.namaPos}`,
        `Pos Keuangan (${p.namaPos})`
      );
    }
  });

  kebutuhanPengeluaranList.forEach((k) => {
    if (k.noAkunCoa) {
      registerMissingCoaCandidate(
        k.noAkunCoa,
        k.namaAkunCoa || k.kebutuhan,
        `Kebutuhan Pengeluaran (${k.kebutuhan})`
      );
    }
  });

  jenisProyekList.forEach((jp) => {
    if (jp.isCoa && jp.coaCode) {
      registerMissingCoaCandidate(
        jp.coaCode,
        jp.coaName || jp.jenisKegiatan,
        `Jenis Proyek (${jp.jenisKegiatan})`
      );
    }
  });

  journalEntries.forEach((j) => {
    (j.lines || []).forEach((l) => {
      if (l.kodeAkunDb) {
        registerMissingCoaCandidate(
          l.kodeAkunDb,
          l.namaAkun || l.keterangan,
          `Jurnal ${j.nomorJurnal}`
        );
      }
      if (l.kodeAkunKr) {
        registerMissingCoaCandidate(
          l.kodeAkunKr,
          l.namaAkun || l.keterangan,
          `Jurnal ${j.nomorJurnal}`
        );
      }
    });
  });

  // Check Opening Trial Balance equality across COA
  const openingTrialBalanceDebet = coaList.reduce(
    (sum, c) => sum + (Number(c.saldoAwalDebet) || 0),
    0
  );
  const openingTrialBalanceKredit = coaList.reduce(
    (sum, c) => sum + (Number(c.saldoAwalKredit) || 0),
    0
  );
  const openingBalanceDiff =
    openingTrialBalanceDebet - openingTrialBalanceKredit;

  if (Math.abs(openingBalanceDiff) >= 1) {
    coaMasterIssues.push({
      id: 'coa-opening-imbalance',
      issueType: 'opening_balance_imbalance',
      severity: 'kritis',
      noAkun: '30300',
      namaAkun: 'Neraca Saldo Awal COA',
      sourceHint: 'Saldo Awal Master COA',
      reason: `Selisih Saldo Awal Debet vs Kredit sebesar Rp ${Math.abs(
        Math.round(openingBalanceDiff)
      ).toLocaleString('id-ID')}.`,
      suggestedPos: 'K',
      suggestedKelompok: 'EKUITAS',
      suggestedNamaAkun: 'Saldo Dana Tidak Terikat',
      imbalanceAmount: openingBalanceDiff,
    });
  }

  // Kebutuhan Pengeluaran mapping audit
  const posOutById = new Map<string, PosPengeluaranGroup>();
  const posOutByName = new Map<string, PosPengeluaranGroup>();
  posPengeluaranList.forEach((g) => {
    posOutById.set(g.id, g);
    posOutByName.set(normalizeText(g.namaPosPengeluaran), g);
  });
  const defaultPosOut = posPengeluaranList[0];

  const kebutuhanMappingIssues: KebutuhanMappingIssueItem[] = [];
  kebutuhanPengeluaranList.forEach((keb) => {
    const code = keb.noAkunCoa?.trim() || '';
    const suggestedCoa = suggestCoaForKebutuhan(keb, coaList);
    const matchedPos =
      (keb.posPengeluaranId && posOutById.get(keb.posPengeluaranId)) ||
      posOutByName.get(normalizeText(keb.posPengeluaran)) ||
      defaultPosOut;

    if (!code) {
      kebutuhanMappingIssues.push({
        id: `keb-missing-coa-${keb.id}`,
        item: keb,
        issueType: 'missing_coa',
        reason: `Kebutuhan "${keb.kebutuhan}" belum dipetakan ke nomor akun COA.`,
        suggestedCoaNo: suggestedCoa.noAkun,
        suggestedCoaName: suggestedCoa.namaAkun,
        suggestedPosPengeluaran: matchedPos?.namaPosPengeluaran,
        suggestedPosPengeluaranId: matchedPos?.id,
      });
    } else if (!coaByCode.has(code)) {
      kebutuhanMappingIssues.push({
        id: `keb-orphan-coa-${keb.id}`,
        item: keb,
        issueType: 'orphan_coa',
        reason: `Kebutuhan "${keb.kebutuhan}" menunjuk akun COA ${code} yang tidak terdaftar di Master COA.`,
        suggestedCoaNo: code,
        suggestedCoaName: keb.namaAkunCoa || keb.kebutuhan,
        suggestedPosPengeluaran: matchedPos?.namaPosPengeluaran,
        suggestedPosPengeluaranId: matchedPos?.id,
      });
    } else {
      const bounds = parseRangeBounds(keb.rangeCoa);
      const numCode = parseInt(code, 10);
      if (bounds && !isNaN(numCode) && (numCode < bounds[0] || numCode > bounds[1])) {
        kebutuhanMappingIssues.push({
          id: `keb-range-${keb.id}`,
          item: keb,
          issueType: 'out_of_range_coa',
          reason: `Kode COA ${code} berada di luar rentang ${keb.rangeCoa}.`,
          suggestedCoaNo: suggestedCoa.noAkun,
          suggestedCoaName: suggestedCoa.namaAkun,
        });
      } else if (
        !keb.posPengeluaranId ||
        (!posOutById.has(keb.posPengeluaranId) &&
          !posOutByName.has(normalizeText(keb.posPengeluaran)))
      ) {
        kebutuhanMappingIssues.push({
          id: `keb-pos-ref-${keb.id}`,
          item: keb,
          issueType: 'missing_pos_ref',
          reason: `Pos Pengeluaran "${keb.posPengeluaran || '-'}" belum tertaut ke grup Pos Pengeluaran valid.`,
          suggestedPosPengeluaran: matchedPos?.namaPosPengeluaran,
          suggestedPosPengeluaranId: matchedPos?.id,
        });
      }
    }
  });

  const pillar2IssueCount =
    coaMasterIssues.length + kebutuhanMappingIssues.length;

  // =========================================================================
  // PILLAR 3: Pengeluaran Compliance, Bukti Bon & Mutasi Debit Linking
  // =========================================================================
  const pengeluaranComplianceIssues: PengeluaranComplianceIssueItem[] = [];
  const projectByName = new Map<string, ProjectItem>();
  projects.forEach((p) => {
    projectByName.set(normalizeText(p.namaKegiatan), p);
  });
  const kebByName = new Map<string, KebutuhanPengeluaranItem>();
  kebutuhanPengeluaranList.forEach((k) => {
    kebByName.set(normalizeText(k.kebutuhan), k);
  });

  const linkedOrderIdsInMutasi = new Set<string>();
  mutasiItems.forEach((m) => {
    (m.linkedTransactions || []).forEach((l) => {
      if (l.sourceType === 'pengeluaran' && l.orderId) {
        linkedOrderIdsInMutasi.add(l.orderId);
      }
    });
  });

  pengeluaranList.forEach((item) => {
    if (!item.nominal || Number(item.nominal) <= 0) {
      pengeluaranComplianceIssues.push({
        id: `out-nominal-${item.id}`,
        item,
        issueType: 'invalid_nominal',
        severity: 'kritis',
        reason: `Pengeluaran No. ${item.no || '-'} memiliki nominal tidak valid (Rp 0 atau negatif).`,
        matchScore: 0,
        canAutoFix: false,
      });
    }

    const hasPosKeluar = Boolean(item.posKeluar && item.posKeluar.trim());
    const hasDivisi = Boolean(item.divisi && item.divisi.trim());
    if (!hasPosKeluar || !hasDivisi) {
      const keb = kebByName.get(normalizeText(item.kebutuhan));
      const proj = projectByName.get(normalizeText(item.proyekSapa));
      const suggestedPosKeluar =
        item.posKeluar?.trim() ||
        keb?.posPengeluaran ||
        posPengeluaranList[0]?.namaPosPengeluaran ||
        'Pengeluaran YPPLN';
      const suggestedDivisi =
        item.divisi?.trim() || proj?.divisi || 'UMM';
      pengeluaranComplianceIssues.push({
        id: `out-pos-${item.id}`,
        item,
        issueType: 'missing_pos_or_divisi',
        severity: 'tinjau',
        reason: !hasPosKeluar
          ? `Pos Keluar kosong — disarankan "${suggestedPosKeluar}".`
          : `Divisi belum diisi — disarankan "${suggestedDivisi}".`,
        matchScore: 0,
        suggestedPosKeluar,
        suggestedDivisi,
        canAutoFix: true,
      });
    }

    const isLinkedToMutasi =
      Boolean(item.mutasiId) || linkedOrderIdsInMutasi.has(item.id);
    if (!isLinkedToMutasi) {
      const { mutasi: candidate, score } = findBestDebitMutasiForPengeluaran(
        item,
        mutasiItems
      );
      if (candidate) {
        pengeluaranComplianceIssues.push({
          id: `out-mutasi-${item.id}`,
          item,
          issueType: 'unlinked_mutasi',
          severity: 'tinjau',
          reason: `Belum ditautkan ke Mutasi DB · cocok ${score}% dengan ${candidate.bankAccount} (${candidate.date})`,
          matchedMutasi: candidate,
          matchScore: score,
          canAutoFix: true,
        });
      }
    }

    const hasBon = Boolean(
      (item.buktiBonUrl && item.buktiBonUrl.trim()) ||
        (item.buktiBonFileName && item.buktiBonFileName.trim())
    );
    if (!hasBon) {
      pengeluaranComplianceIssues.push({
        id: `out-bon-${item.id}`,
        item,
        issueType: 'missing_bon',
        severity: 'tinjau',
        reason: `Bukti bon/nota fisik belum diunggah (status badge polos).`,
        matchScore: 0,
        canAutoFix: false,
      });
    }
  });

  const unlinkedPengeluaranWithCandidateCount =
    pengeluaranComplianceIssues.filter(
      (i) => i.issueType === 'unlinked_mutasi' && Boolean(i.matchedMutasi)
    ).length;
  const missingBonCount = pengeluaranComplianceIssues.filter(
    (i) => i.issueType === 'missing_bon'
  ).length;
  const missingPosOrDivisiPengeluaranCount =
    pengeluaranComplianceIssues.filter(
      (i) => i.issueType === 'missing_pos_or_divisi'
    ).length;

  const pillar3IssueCount = pengeluaranComplianceIssues.length;

  // =========================================================================
  // PILLAR 4: Buku Besar (General Ledger) Balances, Fallback COA & Drift
  // =========================================================================
  const bukuBesarAnomalies: BukuBesarAnomalyItem[] = [];
  const runningByCoa = new Map<
    string,
    { account: CoaAccount; debet: number; kredit: number; saldoAkhir: number }
  >();

  coaList.forEach((acc) => {
    const startDb = Number(acc.saldoAwalDebet) || 0;
    const startKr = Number(acc.saldoAwalKredit) || 0;
    const initial = acc.pos === 'D' ? startDb - startKr : startKr - startDb;
    runningByCoa.set(acc.noAkun, {
      account: acc,
      debet: 0,
      kredit: 0,
      saldoAkhir: initial,
    });
  });

  let ledgerDebetTotal = 0;
  let ledgerKreditTotal = 0;
  const fallbackCodes = new Set(['40999', '49999', '69999', '40201']);

  journalEntries.forEach((entry) => {
    (entry.lines || []).forEach((line) => {
      const db = Number(line.nominalDebet) || 0;
      const kr = Number(line.nominalKredit) || 0;
      ledgerDebetTotal += db;
      ledgerKreditTotal += kr;

      if (db > 0 && line.kodeAkunDb) {
        const bucket = runningByCoa.get(line.kodeAkunDb);
        if (bucket) {
          bucket.debet += db;
          bucket.saldoAkhir += bucket.account.pos === 'D' ? db : -db;
        }
      }
      if (kr > 0 && line.kodeAkunKr) {
        const bucket = runningByCoa.get(line.kodeAkunKr);
        if (bucket) {
          bucket.kredit += kr;
          bucket.saldoAkhir += bucket.account.pos === 'K' ? kr : -kr;
        }
      }

      if (!entry.isReversed && !entry.isReversalEntry) {
        const usedFallback =
          (line.kodeAkunDb && fallbackCodes.has(line.kodeAkunDb)
            ? line.kodeAkunDb
            : undefined) ||
          (line.kodeAkunKr && fallbackCodes.has(line.kodeAkunKr)
            ? line.kodeAkunKr
            : undefined);

        if (usedFallback) {
          const suggestion = suggestFallbackExpenseOrIncomeCoa(
            entry,
            usedFallback,
            coaList,
            kebutuhanPengeluaranList
          );
          if (suggestion && suggestion.code !== usedFallback) {
            bukuBesarAnomalies.push({
              id: `gl-fallback-${entry.id}-${line.id}`,
              issueType: 'fallback_coa_posting',
              severity: 'tinjau',
              noAkun: usedFallback,
              namaAkun: line.namaAkun || usedFallback,
              kelompok: inferKelompokFromCode(usedFallback),
              posNormal: usedFallback.startsWith('4') ? 'K' : 'D',
              saldoAkhir: Math.max(db, kr),
              reason: `Posting ${entry.nomorJurnal} (${entry.keteranganTransaksi}) memakai akun sementara ${usedFallback} · disarankan ke ${suggestion.code} (${suggestion.name}).`,
              entry,
              lineId: line.id,
              fallbackCode: usedFallback,
              suggestedCoaCode: suggestion.code,
              suggestedCoaName: suggestion.name,
            });
          }
        }
      }
    });
  });

  // Check contra balances (abnormal negative running balance on asset/expense/revenue)
  // Skip intentional contra-asset accounts like Akumulasi Penyusutan (108xx)
  runningByCoa.forEach((bucket) => {
    if (bucket.account.isHeader) return;
    if (bucket.account.noAkun.startsWith('108')) return;
    if (bucket.saldoAkhir < -1) {
      bukuBesarAnomalies.push({
        id: `gl-contra-${bucket.account.noAkun}`,
        issueType: 'contra_balance',
        severity: 'kritis',
        noAkun: bucket.account.noAkun,
        namaAkun: bucket.account.namaAkun,
        kelompok: bucket.account.kelompok,
        posNormal: bucket.account.pos,
        saldoAkhir: bucket.saldoAkhir,
        reason: `Akun ${bucket.account.noAkun} (${bucket.account.namaAkun}) bersaldo terbalik Rp ${Math.abs(
          Math.round(bucket.saldoAkhir)
        ).toLocaleString('id-ID')} berlawanan dengan posisi normal "${bucket.account.pos}".`,
        driftAmount: Math.abs(bucket.saldoAkhir),
      });
    }
  });

  const ledgerDiff = ledgerDebetTotal - ledgerKreditTotal;
  if (Math.abs(ledgerDiff) >= 1) {
    bukuBesarAnomalies.push({
      id: 'gl-trial-balance-diff',
      issueType: 'trial_balance_diff',
      severity: 'kritis',
      noAkun: 'TOTAL',
      namaAkun: 'Neraca Saldo Buku Besar',
      kelompok: 'ALL',
      posNormal: 'D',
      saldoAkhir: ledgerDiff,
      reason: `Total Debet (Rp ${Math.round(ledgerDebetTotal).toLocaleString(
        'id-ID'
      )}) dan Total Kredit (Rp ${Math.round(ledgerKreditTotal).toLocaleString(
        'id-ID'
      )}) buku besar berselisih Rp ${Math.abs(
        Math.round(ledgerDiff)
      ).toLocaleString('id-ID')}.`,
      driftAmount: Math.abs(ledgerDiff),
    });
  }

  // Check Kas/Bank Ledger total vs Pos Keuangan total when Pos has COA linked
  const linkedPosItems = posKeuanganList.filter(
    (p) => p.coaNoAkun && runningByCoa.has(p.coaNoAkun)
  );
  if (linkedPosItems.length > 0) {
    const seenCoaPos = new Set<string>();
    let totalLedgerKas = 0;
    let totalPosSaldo = 0;
    linkedPosItems.forEach((p) => {
      totalPosSaldo += Number(p.saldo) || 0;
      if (p.coaNoAkun && !seenCoaPos.has(p.coaNoAkun)) {
        seenCoaPos.add(p.coaNoAkun);
        totalLedgerKas += runningByCoa.get(p.coaNoAkun)?.saldoAkhir || 0;
      }
    });
    const kasDrift = totalLedgerKas - totalPosSaldo;
    if (Math.abs(kasDrift) >= 1000 && totalPosSaldo > 0) {
      bukuBesarAnomalies.push({
        id: 'gl-pos-kas-drift',
        issueType: 'pos_kas_drift',
        severity: 'tinjau',
        noAkun: '1000x',
        namaAkun: 'Kas/Bank Buku Besar vs Pos Keuangan',
        kelompok: 'AKTIVA',
        posNormal: 'D',
        saldoAkhir: kasDrift,
        reason: `Saldo Kas COA Buku Besar (Rp ${Math.round(
          totalLedgerKas
        ).toLocaleString('id-ID')}) berbeda Rp ${Math.abs(
          Math.round(kasDrift)
        ).toLocaleString('id-ID')} dari akumulasi Pos Keuangan (Rp ${Math.round(
          totalPosSaldo
        ).toLocaleString('id-ID')}).`,
        driftAmount: Math.abs(kasDrift),
      });
    }
  }

  const fallbackPostingCount = bukuBesarAnomalies.filter(
    (a) => a.issueType === 'fallback_coa_posting'
  ).length;
  const contraBalanceCount = bukuBesarAnomalies.filter(
    (a) => a.issueType === 'contra_balance'
  ).length;

  const pillar4IssueCount = bukuBesarAnomalies.length;
  const totalAllIssues =
    pillar1IssueCount +
    pillar2IssueCount +
    pillar3IssueCount +
    pillar4IssueCount;

  return {
    posAllocationIssues,
    posKeuanganCoaGaps,
    coaMasterIssues,
    kebutuhanMappingIssues,
    pengeluaranComplianceIssues,
    unlinkedPengeluaranWithCandidateCount,
    missingBonCount,
    missingPosOrDivisiPengeluaranCount,
    bukuBesarAnomalies,
    fallbackPostingCount,
    contraBalanceCount,
    openingTrialBalanceDebet,
    openingTrialBalanceKredit,
    openingBalanceDiff,
    journalCount: journalEntries.length,
    ledgerDebetTotal,
    ledgerKreditTotal,
    ledgerDiff,
    pillar1IssueCount,
    pillar2IssueCount,
    pillar3IssueCount,
    pillar4IssueCount,
    totalAllIssues,
  };
}

// =========================================================================
// DETERMINISTIC 1-CLICK EXECUTORS
// =========================================================================

function normalizeAllocationsTo100<
  T extends {
    id: string;
    posKeuanganId: string;
    namaPosKeuangan: string;
    persentase: number;
  }
>(allocs: T[], posKeuanganList: PosKeuanganItem[]): T[] {
  const posById = new Map(posKeuanganList.map((p) => [p.id, p]));
  const posByName = new Map(
    posKeuanganList.map((p) => [normalizeText(p.namaPos), p])
  );

  if (allocs.length === 0 && posKeuanganList.length > 0) {
    const first = posKeuanganList[0];
    return [
      {
        id: `alloc-auto-${Date.now()}`,
        posKeuanganId: first.id,
        namaPosKeuangan: first.namaPos,
        persentase: 100,
      } as T,
    ];
  }

  const synced = allocs.map((a) => {
    const matchedPos =
      posById.get(a.posKeuanganId) || posByName.get(normalizeText(a.namaPosKeuangan));
    return {
      ...a,
      posKeuanganId: matchedPos ? matchedPos.id : a.posKeuanganId,
      namaPosKeuangan: matchedPos ? matchedPos.namaPos : a.namaPosKeuangan,
    };
  });

  const sum = synced.reduce((s, a) => s + Math.max(0, Number(a.persentase) || 0), 0);
  if (Math.abs(sum - 100) <= 0.01) return synced;

  if (sum <= 0) {
    const even = Math.floor(100 / synced.length);
    const rem = 100 - even * synced.length;
    return synced.map((a, idx) => ({
      ...a,
      persentase: idx === 0 ? even + rem : even,
    }));
  }

  let running = 0;
  return synced.map((a, idx) => {
    if (idx === synced.length - 1) {
      return { ...a, persentase: Math.max(0, Number((100 - running).toFixed(2))) };
    }
    const scaled = Math.round(((Math.max(0, Number(a.persentase) || 0) / sum) * 100));
    running += scaled;
    return { ...a, persentase: scaled };
  });
}

export function executeOneClickNormalizePosAndLinkCoa(
  posKeuanganList: PosKeuanganItem[],
  posPemasukanList: PosPemasukanGroup[],
  posPengeluaranList: PosPengeluaranGroup[],
  coaList: CoaAccount[],
  onUpdatePosKeuangan?: (updated: PosKeuanganItem[]) => void,
  onUpdatePosPemasukan?: (updated: PosPemasukanGroup[]) => void,
  onUpdatePosPengeluaran?: (updated: PosPengeluaranGroup[]) => void,
  onUpdateCoaList?: (updated: CoaAccount[]) => void,
  actorName: string = 'Admin Keuangan'
): { normalizedGroupsCount: number; linkedPosCoaCount: number } {
  let normalizedGroupsCount = 0;
  let linkedPosCoaCount = 0;

  let nextCoaList = [...coaList];
  const nextCoaSet = new Set(nextCoaList.map((c) => c.noAkun));

  const nextPosKeuangan = posKeuanganList.map((pos) => {
    const currentCode = pos.coaNoAkun?.trim() || '';
    if (currentCode && nextCoaSet.has(currentCode)) return pos;

    const suggested = suggestCoaForPosKeuangan(pos, nextCoaList);
    const targetCode = currentCode || suggested.noAkun;
    const targetName = pos.coaNamaAkun?.trim() || suggested.namaAkun;

    if (!nextCoaSet.has(targetCode)) {
      nextCoaSet.add(targetCode);
      nextCoaList.push({
        noAkun: targetCode,
        namaAkun: targetName,
        pos: 'D',
        kelompok: 'AKTIVA',
        saldoAwalDebet: 0,
        saldoAwalKredit: 0,
      });
    }
    linkedPosCoaCount += 1;
    return {
      ...pos,
      coaNoAkun: targetCode,
      coaNamaAkun: targetName,
    };
  });

  const nextPosPemasukan = posPemasukanList.map((g) => {
    const nextAllocs = normalizeAllocationsTo100(g.allocations || [], nextPosKeuangan);
    const changed = JSON.stringify(nextAllocs) !== JSON.stringify(g.allocations || []);
    if (changed) normalizedGroupsCount += 1;
    return changed ? { ...g, allocations: nextAllocs } : g;
  });

  const nextPosPengeluaran = posPengeluaranList.map((g) => {
    const nextAllocs = normalizeAllocationsTo100(g.allocations || [], nextPosKeuangan);
    const changed = JSON.stringify(nextAllocs) !== JSON.stringify(g.allocations || []);
    if (changed) normalizedGroupsCount += 1;
    return changed ? { ...g, allocations: nextAllocs } : g;
  });

  if (nextCoaList.length !== coaList.length) {
    saveCoaList(nextCoaList);
    onUpdateCoaList?.(nextCoaList);
  }
  if (linkedPosCoaCount > 0) {
    savePosKeuanganToStorage(nextPosKeuangan);
    onUpdatePosKeuangan?.(nextPosKeuangan);
  }
  if (normalizedGroupsCount > 0) {
    savePosPemasukanToStorage(nextPosPemasukan);
    onUpdatePosPemasukan?.(nextPosPemasukan);
    savePosPengeluaranToStorage(nextPosPengeluaran);
    onUpdatePosPengeluaran?.(nextPosPengeluaran);
  }

  if (normalizedGroupsCount > 0 || linkedPosCoaCount > 0) {
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `pos-heal-${Date.now()}`,
      recordTitle: 'Normalisasi Alokasi Pos & Tautan COA',
      actionType: 'Ubah',
      field: 'Pos Keuangan & Alokasi 100%',
      oldValue: `${normalizedGroupsCount} grup tidak 100% · ${linkedPosCoaCount} Pos tanpa COA`,
      newValue: 'Alokasi 100% & seluruh Pos Keuangan tertaut COA Aktiva',
      alasan: 'Eksekusi perbaikan 1-klik Pos Keuangan, Pemasukan & Pengeluaran',
      author: actorName,
    });
    emitFinancePosCoaLedgerUpdated();
  }

  return { normalizedGroupsCount, linkedPosCoaCount };
}

export function executeOneClickHealCoaMasterAndKebutuhan(
  coaList: CoaAccount[],
  coaIssues: CoaMasterIssueItem[],
  kebutuhanList: KebutuhanPengeluaranItem[],
  posPengeluaranList: PosPengeluaranGroup[],
  onUpdateCoaList?: (updated: CoaAccount[]) => void,
  onUpdateKebutuhanList?: (updated: KebutuhanPengeluaranItem[]) => void,
  actorName: string = 'Admin Keuangan'
): { addedOrFixedCoaCount: number; fixedKebutuhanCount: number } {
  let addedOrFixedCoaCount = 0;
  let fixedKebutuhanCount = 0;

  // 1. Deduplicate and fix wrong normal balance pos
  const seenCodes = new Set<string>();
  const nextCoaList: CoaAccount[] = [];
  coaList.forEach((acc) => {
    if (seenCodes.has(acc.noAkun)) {
      addedOrFixedCoaCount += 1;
      return;
    }
    seenCodes.add(acc.noAkun);
    const expectedPos = expectedNormalPosForKelompok(acc.kelompok);
    if (!acc.isHeader && acc.pos !== expectedPos) {
      addedOrFixedCoaCount += 1;
      nextCoaList.push({ ...acc, pos: expectedPos });
    } else {
      nextCoaList.push(acc);
    }
  });

  // 2. Register missing COA accounts detected in references
  coaIssues
    .filter((i) => i.issueType === 'missing_coa')
    .forEach((miss) => {
      if (!seenCodes.has(miss.noAkun)) {
        seenCodes.add(miss.noAkun);
        nextCoaList.push({
          noAkun: miss.noAkun,
          namaAkun: miss.suggestedNamaAkun,
          pos: miss.suggestedPos,
          kelompok: miss.suggestedKelompok,
          saldoAwalDebet: 0,
          saldoAwalKredit: 0,
        });
        addedOrFixedCoaCount += 1;
      }
    });

  // 3. Heal Kebutuhan Pengeluaran COA & Pos Pengeluaran mappings
  const posOutById = new Map(posPengeluaranList.map((g) => [g.id, g]));
  const posOutByName = new Map(
    posPengeluaranList.map((g) => [normalizeText(g.namaPosPengeluaran), g])
  );
  const fallbackPosOut = posPengeluaranList[0];

  const nextKebutuhan = kebutuhanList.map((keb) => {
    let changed = false;
    let nextCode = keb.noAkunCoa?.trim() || '';
    let nextName = keb.namaAkunCoa?.trim() || '';

    if (!nextCode || !seenCodes.has(nextCode)) {
      const suggestion = suggestCoaForKebutuhan(keb, nextCoaList);
      nextCode = suggestion.noAkun;
      nextName = suggestion.namaAkun;
      if (!seenCodes.has(nextCode)) {
        seenCodes.add(nextCode);
        const kel = inferKelompokFromCode(nextCode);
        nextCoaList.push({
          noAkun: nextCode,
          namaAkun: nextName,
          pos: expectedNormalPosForKelompok(kel),
          kelompok: kel,
          saldoAwalDebet: 0,
          saldoAwalKredit: 0,
        });
        addedOrFixedCoaCount += 1;
      }
      changed = true;
    }

    const matchedPos =
      (keb.posPengeluaranId && posOutById.get(keb.posPengeluaranId)) ||
      posOutByName.get(normalizeText(keb.posPengeluaran)) ||
      fallbackPosOut;

    let nextPosId = keb.posPengeluaranId;
    let nextPosName = keb.posPengeluaran;
    if (
      matchedPos &&
      (keb.posPengeluaranId !== matchedPos.id ||
        keb.posPengeluaran !== matchedPos.namaPosPengeluaran)
    ) {
      nextPosId = matchedPos.id;
      nextPosName = matchedPos.namaPosPengeluaran;
      changed = true;
    }

    if (changed) {
      fixedKebutuhanCount += 1;
      return {
        ...keb,
        noAkunCoa: nextCode,
        namaAkunCoa: nextName || keb.kebutuhan,
        posPengeluaranId: nextPosId,
        posPengeluaran: nextPosName,
      };
    }
    return keb;
  });

  nextCoaList.sort((a, b) => a.noAkun.localeCompare(b.noAkun));

  if (addedOrFixedCoaCount > 0) {
    saveCoaList(nextCoaList);
    onUpdateCoaList?.(nextCoaList);
  }
  if (fixedKebutuhanCount > 0) {
    saveKebutuhanPengeluaranToStorage(nextKebutuhan);
    onUpdateKebutuhanList?.(nextKebutuhan);
  }

  if (addedOrFixedCoaCount > 0 || fixedKebutuhanCount > 0) {
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `coa-heal-${Date.now()}`,
      recordTitle: 'Perbaikan Master COA & Kebutuhan Pengeluaran',
      actionType: 'Ubah',
      field: 'Master COA & Pemetaan Kebutuhan',
      oldValue: `${addedOrFixedCoaCount} isu COA · ${fixedKebutuhanCount} pemetaan kebutuhan`,
      newValue: 'Master COA tervalidasi & Kebutuhan Pengeluaran lengkap',
      alasan: 'Eksekusi perbaikan 1-klik Master COA dan Kebutuhan Pengeluaran',
      author: actorName,
    });
    emitFinancePosCoaLedgerUpdated();
  }

  return { addedOrFixedCoaCount, fixedKebutuhanCount };
}

export function executeOneClickAutoLinkAndHealPengeluaran(
  pengeluaranList: PengeluaranItem[],
  mutasiItems: MutasiItem[],
  complianceIssues: PengeluaranComplianceIssueItem[],
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void,
  onUpdateMutasi?: (updated: MutasiItem[]) => void,
  actorName: string = 'Admin Pengeluaran'
): { linkedMutasiCount: number; healedMetadataCount: number } {
  let linkedMutasiCount = 0;
  let healedMetadataCount = 0;

  const issueByPengeluaranId = new Map<string, PengeluaranComplianceIssueItem[]>();
  complianceIssues.forEach((iss) => {
    const arr = issueByPengeluaranId.get(iss.item.id) || [];
    arr.push(iss);
    issueByPengeluaranId.set(iss.item.id, arr);
  });

  let nextMutasiItems = [...mutasiItems];
  const mutasiById = new Map<string, MutasiItem>();
  nextMutasiItems.forEach((m) => mutasiById.set(m.id, m));

  const nextPengeluaran = pengeluaranList.map((item) => {
    const itemIssues = issueByPengeluaranId.get(item.id) || [];
    let updated = { ...item };
    let changed = false;

    const metaIssue = itemIssues.find(
      (i) => i.issueType === 'missing_pos_or_divisi'
    );
    if (metaIssue) {
      updated.posKeluar = updated.posKeluar?.trim() || metaIssue.suggestedPosKeluar || 'Pengeluaran YPPLN';
      updated.divisi = updated.divisi?.trim() || metaIssue.suggestedDivisi || 'UMM';
      healedMetadataCount += 1;
      changed = true;
    }

    const linkIssue = itemIssues.find(
      (i) => i.issueType === 'unlinked_mutasi' && i.matchedMutasi
    );
    if (linkIssue && linkIssue.matchedMutasi && !updated.mutasiId) {
      const m = linkIssue.matchedMutasi;
      const hasBon = Boolean(updated.buktiBonUrl || updated.buktiBonFileName);
      updated = {
        ...updated,
        mutasiId: m.id,
        mutasiKode: `${m.bankAccount} - ${m.date}`,
        mutasiKeterangan: m.keteranganBank,
        mutasiDate: m.date,
        mutasiAmount: Math.abs(updated.nominal),
        noBadgeColor: hasBon ? 'teal' : updated.noBadgeColor || 'plain',
      };
      linkedMutasiCount += 1;
      changed = true;

      const targetMutasi = mutasiById.get(m.id);
      if (targetMutasi) {
        const existingLinks = targetMutasi.linkedTransactions || [];
        const exists = existingLinks.some(
          (l) => l.orderId === updated.id || (updated.no && l.kode === updated.no)
        );
        if (!exists) {
          const newLink: MutasiLinkedTransaction = {
            id: `link-out-${updated.id}-${Date.now()}`,
            sourceType: 'pengeluaran',
            sourceId: updated.id,
            orderId: updated.id,
            kode: updated.no || updated.id,
            dbCr: 'DB',
            nominalAkhir: -Math.abs(updated.nominal),
            keterangan: `${updated.kebutuhan || updated.posKeluar} · ${updated.keterangan}`,
            createdAt: new Date().toISOString(),
          };
          const updatedM: MutasiItem = {
            ...targetMutasi,
            linkedTransactions: [...existingLinks, newLink],
          };
          mutasiById.set(m.id, updatedM);
        }
      }
    }

    return changed ? updated : item;
  });

  nextMutasiItems = nextMutasiItems.map((m) => mutasiById.get(m.id) || m);

  if (linkedMutasiCount > 0 || healedMetadataCount > 0) {
    try {
      localStorage.setItem('yppln_pengeluaran_items_v1', JSON.stringify(nextPengeluaran));
    } catch {
      // ignore quota
    }
    onUpdatePengeluaran?.(nextPengeluaran);
    if (linkedMutasiCount > 0) {
      onUpdateMutasi?.(nextMutasiItems);
    }

    dispatchAuditEvent({
      module: 'PENGELUARAN',
      recordId: `pengeluaran-heal-${Date.now()}`,
      recordTitle: 'Tautan Mutasi & Kelengkapan Pos Pengeluaran',
      actionType: 'Ubah',
      field: 'Tautan Mutasi DB & Pos Keluar',
      oldValue: `${linkedMutasiCount} belum tertaut mutasi · ${healedMetadataCount} metadata kosong`,
      newValue: 'Tertaut otomatis ke Mutasi DB & Pos/Divisi dilengkapi',
      alasan: 'Eksekusi perbaikan 1-klik Pengeluaran & Bukti Bon',
      author: actorName,
    });
    emitFinancePosCoaLedgerUpdated();
  }

  return { linkedMutasiCount, healedMetadataCount };
}

export function executeOneClickSinglePengeluaranLink(
  issue: PengeluaranComplianceIssueItem,
  pengeluaranList: PengeluaranItem[],
  mutasiItems: MutasiItem[],
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void,
  onUpdateMutasi?: (updated: MutasiItem[]) => void,
  actorName: string = 'Admin Pengeluaran'
): boolean {
  const res = executeOneClickAutoLinkAndHealPengeluaran(
    pengeluaranList,
    mutasiItems,
    [issue],
    onUpdatePengeluaran,
    onUpdateMutasi,
    actorName
  );
  return res.linkedMutasiCount > 0 || res.healedMetadataCount > 0;
}

export function executeOneClickReclassifyFallbackLedgerAndSync(
  anomalies: BukuBesarAnomalyItem[],
  actorName: string = 'Admin Keuangan'
): { reclassifiedCount: number } {
  const overrides: JournalCoaOverride[] = [];
  const nowIso = new Date().toISOString();

  anomalies.forEach((anom) => {
    if (
      anom.issueType === 'fallback_coa_posting' &&
      anom.entry &&
      anom.suggestedCoaCode &&
      anom.suggestedCoaName
    ) {
      overrides.push({
        nomorJurnal: anom.entry.nomorJurnal,
        targetCoaCode: anom.suggestedCoaCode,
        targetCoaName: anom.suggestedCoaName,
        updatedBy: actorName,
        updatedAt: nowIso,
      });
    }
  });

  if (overrides.length > 0) {
    saveBatchJournalCoaOverrides(overrides);
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `gl-reclass-${Date.now()}`,
      recordTitle: `Reklasifikasi COA Buku Besar (${overrides.length} baris)`,
      actionType: 'Ubah',
      field: 'Pemetaan COA Buku Besar',
      oldValue: `${overrides.length} baris menggunakan COA fallback`,
      newValue: 'Direklasifikasi ke akun COA spesifik',
      alasan: 'Eksekusi reklasifikasi 1-klik dari Kendali Buku Besar',
      author: actorName,
    });
    emitFinancePosCoaLedgerUpdated();
  }

  return { reclassifiedCount: overrides.length };
}
