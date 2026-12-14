import {
  JenisProyekItem,
  MutasiItem,
  PengeluaranItem,
  ProjectItem,
} from '../types';
import {
  PosPengeluaranGroup,
  savePosPengeluaranToStorage,
} from '../posPengeluaranData';
import {
  PosKeuanganItem,
  getPosKeuanganFromStorage,
} from '../posKeuanganData';
import {
  KebutuhanPengeluaranItem,
  saveKebutuhanPengeluaranToStorage,
} from '../kebutuhanPengeluaranData';
import {
  KelompokBiayaCoaItem,
  saveKelompokBiayaCoaToStorage,
} from '../kelompokBiayaCoaData';
import { CoaAccount, saveCoaList } from '../accountingData';
import { dispatchAuditEvent } from './auditEventBus';
import { parseFinancialDateToIso } from './financialDateFilter';
import { getPresetReceipt } from './receiptGenerator';
import { FINANCE_POS_COA_LEDGER_UPDATED_EVENT } from './financePosCoaLedgerAuditHelper';
import { notifyJournalAuditUpdated } from './reconciliationJournalAuditHelper';

export const EXPENSE_BON_POS_COA_AUDIT_UPDATED_EVENT =
  'yppln_expense_bon_pos_coa_audit_updated_v1';

export function emitExpenseBonPosCoaAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(EXPENSE_BON_POS_COA_AUDIT_UPDATED_EVENT)
    );
    window.dispatchEvent(new CustomEvent(FINANCE_POS_COA_LEDGER_UPDATED_EVENT));
  }
  notifyJournalAuditUpdated();
}

export type ExpenseAuditSeverity = 'kritis' | 'tinjau';

export interface BonMutasiAuditIssue {
  id: string;
  issueType:
    | 'stale_badge_color'
    | 'missing_bon_for_linked_or_high'
    | 'mutasi_nominal_drift'
    | 'duplicate_pengeluaran_suspect';
  severity: ExpenseAuditSeverity;
  pengeluaranId: string;
  no: string;
  title: string;
  reason: string;
  amount: number;
  expectedBadgeColor?: 'teal' | 'red' | 'plain';
  matchedMutasiId?: string;
  canAutoFix: boolean;
}

export interface ExpenseMetadataProjectIssue {
  id: string;
  issueType:
    | 'missing_or_duplicate_no'
    | 'missing_dikeluarkan_or_date'
    | 'unknown_kebutuhan_or_pos'
    | 'unattributed_project_expense';
  severity: ExpenseAuditSeverity;
  pengeluaranId: string;
  no: string;
  title: string;
  reason: string;
  amount: number;
  suggestedNo?: string;
  suggestedDate?: string;
  suggestedDikeluarkan?: string;
  suggestedKebutuhan?: string;
  suggestedPosKeluar?: string;
  suggestedProjectName?: string;
  canAutoFix: boolean;
}

export interface CostCenterRangeAuditIssue {
  id: string;
  issueType:
    | 'invalid_or_overlapping_range'
    | 'kebutuhan_range_or_kelompok_mismatch'
    | 'pos_pengeluaran_allocation_error'
    | 'orphan_expense_coa_uncovered';
  severity: ExpenseAuditSeverity;
  targetKind: 'kelompok' | 'kebutuhan' | 'pos_pengeluaran' | 'coa';
  recordId: string;
  code: string;
  title: string;
  reason: string;
  suggestedRangeCoa?: string;
  suggestedKelompokBiaya?: string;
  suggestedPosPengeluaran?: string;
  suggestedPosPengeluaranId?: string;
  suggestedCoaNo?: string;
  suggestedCoaName?: string;
  canAutoFix: boolean;
}

export interface CoaDebitSyncAuditIssue {
  id: string;
  issueType:
    | 'mutasi_debit_unrecorded_expense'
    | 'pengeluaran_fallback_69999'
    | 'expense_coa_wrong_normal_pos';
  severity: ExpenseAuditSeverity;
  sourceKind: 'mutasi' | 'pengeluaran' | 'coa';
  recordId: string;
  code: string;
  title: string;
  reason: string;
  amount: number;
  matchedPengeluaranId?: string;
  matchedMutasiId?: string;
  suggestedKebutuhan?: string;
  suggestedPosKeluar?: string;
  suggestedCoaNo?: string;
  suggestedCoaName?: string;
  canAutoFix: boolean;
}

export interface ExpenseBonPosCoaAuditDigest {
  generatedAt: string;
  bonIssues: BonMutasiAuditIssue[];
  pillar1IssueCount: number;
  staleBadgeCount: number;
  missingBonCount: number;
  metadataIssues: ExpenseMetadataProjectIssue[];
  pillar2IssueCount: number;
  unattributedProjectCount: number;
  costCenterIssues: CostCenterRangeAuditIssue[];
  pillar3IssueCount: number;
  coaSyncIssues: CoaDebitSyncAuditIssue[];
  pillar4IssueCount: number;
  unrecordedDebitNominal: number;
  fallback69999Count: number;
  totalIssueCount: number;
  totalAutoFixableCount: number;
  totalPengeluaranCount: number;
  totalPengeluaranNominal: number;
  bonVerifiedCount: number;
}

export interface BuildExpenseBonPosCoaAuditInput {
  pengeluaranList: PengeluaranItem[];
  posPengeluaranList: PosPengeluaranGroup[];
  posKeuanganList?: PosKeuanganItem[];
  kebutuhanPengeluaranList: KebutuhanPengeluaranItem[];
  kelompokBiayaCoaList: KelompokBiayaCoaItem[];
  coaList: CoaAccount[];
  mutasiItems: MutasiItem[];
  projects: ProjectItem[];
  jenisProyekList?: JenisProyekItem[];
}

function norm(v?: string | null): string {
  return (v || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(v?: string | null): string[] {
  return norm(v)
    .split(' ')
    .filter((t) => t.length >= 3);
}

function parseCoaRange(rangeStr?: string): { start: number; end: number } | null {
  if (!rangeStr) return null;
  const m = rangeStr.trim().match(/^(\d{4,6})\s*-\s*(\d{4,6})$/);
  if (!m) return null;
  const start = parseInt(m[1], 10);
  const end = parseInt(m[2], 10);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { start, end };
}

function isCoaInRange(noAkun: string, rangeStr?: string): boolean {
  const parsed = parseCoaRange(rangeStr);
  if (!parsed) return false;
  const n = parseInt(noAkun.replace(/[^0-9]/g, ''), 10);
  if (!Number.isFinite(n)) return false;
  return n >= parsed.start && n <= parsed.end;
}

function inferKelompokForCoaNum(
  noAkun: string,
  kelompokList: KelompokBiayaCoaItem[]
): KelompokBiayaCoaItem | undefined {
  const matching = kelompokList.find((k) => isCoaInRange(noAkun, k.rangeCoa));
  if (matching) return matching;
  const n = parseInt(noAkun.replace(/[^0-9]/g, ''), 10);
  if (!Number.isFinite(n)) return undefined;
  const blockStart = Math.floor(n / 100) * 100;
  return kelompokList.find((k) => {
    const r = parseCoaRange(k.rangeCoa);
    return r && r.start === blockStart;
  });
}

function findMatchingProject(
  projects: ProjectItem[],
  hints: Array<string | undefined>
): ProjectItem | undefined {
  const combined = norm(hints.filter(Boolean).join(' '));
  if (!combined) return undefined;

  let best: ProjectItem | undefined;
  let bestScore = 0;

  projects.forEach((p) => {
    const pName = norm(p.namaKegiatan);
    const pDiv = norm(p.divisi);
    if (!pName) return;
    let score = 0;
    if (combined.includes(pName) && pName.length >= 4) {
      score += 100;
    } else {
      const pTokens = tokenize(p.namaKegiatan).filter(
        (t) =>
          ![
            'proyek',
            'project',
            'kegiatan',
            'acara',
            'buku',
            'dharma',
            'yppln',
            'tahun',
            '2020',
            '2021',
            '2022',
            '2023',
            '2024',
            '2025',
            '2026',
          ].includes(t)
      );
      const overlap = pTokens.filter((t) => combined.includes(t));
      if (overlap.length >= 2) {
        score += 70 + overlap.length * 10;
      } else if (overlap.length === 1 && overlap[0].length >= 6) {
        score += 55;
      }
      if (pDiv && combined.includes(pDiv) && overlap.length >= 1) {
        score += 15;
      }
    }
    if (score > bestScore && score >= 65) {
      bestScore = score;
      best = p;
    }
  });

  return best;
}

function inferExpenseCoaCode(
  p: PengeluaranItem,
  kebutuhanList: KebutuhanPengeluaranItem[],
  jenisProyekList: JenisProyekItem[]
): { code: string; name: string; matchedKebutuhan?: KebutuhanPengeluaranItem } {
  if (p.kebutuhan) {
    const pKebClean = norm(p.kebutuhan);
    const matchedKeb = kebutuhanList.find((k) => {
      const kClean = norm(k.kebutuhan);
      return (
        kClean === pKebClean ||
        (pKebClean.length >= 4 && kClean.includes(pKebClean)) ||
        (kClean.length >= 4 && pKebClean.includes(kClean))
      );
    });
    if (matchedKeb && matchedKeb.noAkunCoa) {
      return {
        code: matchedKeb.noAkunCoa,
        name: matchedKeb.namaAkunCoa || matchedKeb.kebutuhan,
        matchedKebutuhan: matchedKeb,
      };
    }
  }

  if (p.posKeluar) {
    const pPosClean = norm(p.posKeluar);
    const matchedKebPos = kebutuhanList.find(
      (k) =>
        k.noAkunCoa &&
        (norm(k.posPengeluaran) === pPosClean ||
          norm(k.kelompokBiaya) === pPosClean)
    );
    if (matchedKebPos && matchedKebPos.noAkunCoa) {
      return {
        code: matchedKebPos.noAkunCoa,
        name: matchedKebPos.namaAkunCoa || matchedKebPos.kebutuhan,
        matchedKebutuhan: matchedKebPos,
      };
    }
  }

  if (p.proyekSapa) {
    const pProjClean = norm(p.proyekSapa);
    const matchedJp = jenisProyekList.find(
      (jp) => jp.isCoa && jp.coaCode && norm(jp.jenisKegiatan) === pProjClean
    );
    if (matchedJp && matchedJp.coaCode) {
      return {
        code: matchedJp.coaCode,
        name: matchedJp.coaName || matchedJp.jenisKegiatan,
      };
    }
  }

  const combined = norm(
    `${p.kebutuhan || ''} ${p.keterangan || ''} ${p.posKeluar || ''} ${p.dikeluarkan || ''}`
  );
  for (const keb of kebutuhanList) {
    const kClean = norm(keb.kebutuhan);
    if (keb.noAkunCoa && kClean.length >= 4 && combined.includes(kClean)) {
      return {
        code: keb.noAkunCoa,
        name: keb.namaAkunCoa || keb.kebutuhan,
        matchedKebutuhan: keb,
      };
    }
  }

  if (
    combined.includes('gaji') ||
    combined.includes('honor') ||
    combined.includes('sdm')
  ) {
    return { code: '60100', name: 'Gaji' };
  }
  if (
    combined.includes('pdam') ||
    combined.includes('internet') ||
    combined.includes('wifi') ||
    combined.includes('listrik') ||
    combined.includes('pln')
  ) {
    return { code: '60200', name: 'Air PDAM & Internet' };
  }
  if (
    combined.includes('iklan') ||
    combined.includes('boost') ||
    combined.includes('promosi') ||
    combined.includes('ads')
  ) {
    return { code: '60500', name: 'Biaya Boost Iklan' };
  }
  if (
    combined.includes('cetak buku') ||
    combined.includes('percetakan') ||
    combined.includes('penerbitan') ||
    combined.includes('cetak')
  ) {
    return { code: '50100', name: 'Cetak Buku Dharma' };
  }
  if (
    combined.includes('event') ||
    combined.includes('retret') ||
    combined.includes('workshop')
  ) {
    return { code: '50300', name: 'Biaya Event & Retret' };
  }
  if (
    combined.includes('ekspedisi') ||
    combined.includes('ongkir') ||
    combined.includes('kurir') ||
    combined.includes('resi') ||
    combined.includes('cargo') ||
    combined.includes('jne') ||
    combined.includes('jnt') ||
    combined.includes('sicepat')
  ) {
    return { code: '60600', name: 'Ekspedisi & Distribusi' };
  }
  if (
    combined.includes('atk') ||
    combined.includes('kardus') ||
    combined.includes('lakban') ||
    combined.includes('packing') ||
    combined.includes('amplop') ||
    combined.includes('perlengkapan')
  ) {
    return { code: '60700', name: 'Perlengkapan Pengiriman Buku Berbayar' };
  }
  if (
    combined.includes('transport') ||
    combined.includes('bensin') ||
    combined.includes('toll') ||
    combined.includes('akomodasi') ||
    combined.includes('parkir')
  ) {
    return { code: '60300', name: 'Transport Antar Paket & Operasional' };
  }

  return { code: '69999', name: 'Biaya Charge Bank & Lainnya' };
}

function suggestKebutuhanAndCoaForExpense(
  p: PengeluaranItem,
  kebutuhanList: KebutuhanPengeluaranItem[],
  coaList: CoaAccount[],
  posPengeluaranList: PosPengeluaranGroup[]
): {
  kebutuhanName: string;
  posKeluar: string;
  coaNo: string;
  coaName: string;
} {
  const txt = norm(`${p.kebutuhan || ''} ${p.keterangan || ''} ${p.posKeluar || ''} ${p.jenis || ''}`);

  // Keyword matching to KebutuhanPengeluaranItem or official COA
  const rules: Array<{
    keywords: string[];
    coaNo: string;
    fallbackKeb: string;
    fallbackPos: string;
  }> = [
    {
      keywords: ['gaji', 'honor', 'tunjangan', 'upah', 'lembur'],
      coaNo: '60100',
      fallbackKeb: 'Gaji',
      fallbackPos: 'Pengeluaran YPPLN',
    },
    {
      keywords: ['internet', 'wifi', 'pdam', 'air', 'listrik', 'pln', 'telepon', 'pulsa'],
      coaNo: '60200',
      fallbackKeb: 'Air PDAM & Internet',
      fallbackPos: 'Pengeluaran YPPLN',
    },
    {
      keywords: ['transport', 'bensin', 'grab', 'gojek', 'parkir', 'tol', 'tiket', 'hotel'],
      coaNo: '60300',
      fallbackKeb: 'Transport Antar Paket & Operasional',
      fallbackPos: 'Pengeluaran YPPLN',
    },
    {
      keywords: ['iklan', 'ads', 'boost', 'promo', 'brosur', 'desain', 'konten', 'spanduk'],
      coaNo: '60500',
      fallbackKeb: 'Biaya Boost Iklan',
      fallbackPos: 'Pengeluaran YPPLN',
    },
    {
      keywords: ['ongkir', 'ekspedisi', 'kurir', 'lion', 'jne', 'jnt', 'tiki', 'pos', 'kirim'],
      coaNo: '60600',
      fallbackKeb: 'Ekspedisi & Distribusi',
      fallbackPos: 'Pengeluaran Khusus Penerbitan',
    },
    {
      keywords: ['atk', 'lakban', 'kardus', 'amplop', 'plastik', 'packing', 'kertas', 'tinta'],
      coaNo: '60700',
      fallbackKeb: 'Perlengkapan Pengiriman Buku Berbayar',
      fallbackPos: 'Pengeluaran Khusus Penerbitan',
    },
    {
      keywords: ['cetak', 'buku', 'jilid', 'percetakan', 'layout', 'isbn'],
      coaNo: '50100',
      fallbackKeb: 'Cetak Buku Dharma',
      fallbackPos: 'Pengeluaran Khusus Penerbitan',
    },
    {
      keywords: ['transkrip', 'naskah', 'terjemah', 'editing', 'dharma'],
      coaNo: '50201',
      fallbackKeb: 'Biaya Transkrip & Teks Dharma',
      fallbackPos: 'Pengeluaran YPPLN',
    },
    {
      keywords: ['event', 'retret', 'ajar', 'konsumsi', 'sewa', 'apresiasi', 'narasumber', 'hadiah'],
      coaNo: '50300',
      fallbackKeb: 'Biaya Event & Retret',
      fallbackPos: 'Pengeluaran YPPLN',
    },
  ];

  for (const r of rules) {
    if (r.keywords.some((kw) => txt.includes(kw))) {
      const keb = kebutuhanList.find((k) => k.noAkunCoa === r.coaNo);
      const coa = coaList.find((c) => c.noAkun === r.coaNo);
      const defaultPos =
        keb?.posPengeluaran ||
        posPengeluaranList.find((pg) =>
          norm(pg.namaPosPengeluaran).includes(
            r.fallbackPos.includes('Penerbitan') ? 'penerbitan' : 'yppln'
          )
        )?.namaPosPengeluaran ||
        posPengeluaranList[0]?.namaPosPengeluaran ||
        r.fallbackPos;

      return {
        kebutuhanName: keb?.kebutuhan || r.fallbackKeb,
        posKeluar: p.posKeluar && p.posKeluar !== '-' ? p.posKeluar : defaultPos,
        coaNo: r.coaNo,
        coaName: coa?.namaAkun || keb?.namaAkunCoa || r.fallbackKeb,
      };
    }
  }

  // Fallback to Operasional Kantor (60101)
  const opsKeb = kebutuhanList.find((k) => k.noAkunCoa === '60101');
  const opsCoa = coaList.find((c) => c.noAkun === '60101');
  return {
    kebutuhanName: opsKeb?.kebutuhan || 'Operasional Kantor',
    posKeluar:
      p.posKeluar && p.posKeluar !== '-'
        ? p.posKeluar
        : opsKeb?.posPengeluaran ||
          posPengeluaranList[0]?.namaPosPengeluaran ||
          'Pengeluaran YPPLN',
    coaNo: '60101',
    coaName: opsCoa?.namaAkun || 'Operasional Kantor',
  };
}

function getLinkedMutasiInfo(
  item: PengeluaranItem,
  mutasiItems: MutasiItem[]
): {
  isConnected: boolean;
  totalConnected: number;
  matchedMutasi?: MutasiItem;
  linkCountOnMutasi: number;
} {
  let matchedMutasi = item.mutasiId
    ? mutasiItems.find((m) => m.id === item.mutasiId)
    : undefined;
  let totalConnected = 0;
  let isConnected = Boolean(item.mutasiId);
  let linkCountOnMutasi = matchedMutasi?.linkedTransactions?.length || (matchedMutasi ? 1 : 0);

  mutasiItems.forEach((m) => {
    const links = m.linkedTransactions || [];
    links.forEach((l) => {
      if (
        l.orderId === item.id ||
        (item.no && l.kode === item.no) ||
        (item.keterangan && l.kode === item.keterangan)
      ) {
        isConnected = true;
        totalConnected += Math.abs(l.nominalAkhir);
        if (!matchedMutasi) {
          matchedMutasi = m;
          linkCountOnMutasi = links.length;
        }
      }
    });
  });

  if (item.mutasiAmount && item.mutasiId) {
    totalConnected = Math.max(totalConnected, Math.abs(item.mutasiAmount));
  } else if (matchedMutasi && totalConnected === 0 && linkCountOnMutasi <= 1) {
    totalConnected = Math.abs(matchedMutasi.amount);
  }

  return {
    isConnected,
    totalConnected,
    matchedMutasi,
    linkCountOnMutasi,
  };
}

function findDebitMutasiCandidate(
  item: PengeluaranItem,
  mutasiItems: MutasiItem[]
): { mutasi?: MutasiItem; score: number } {
  const itemIso = parseFinancialDateToIso(item.tanggal);
  const itemTokens = tokenize(
    `${item.keterangan} ${item.kebutuhan} ${item.dikeluarkan} ${item.no}`
  );

  let best: MutasiItem | undefined;
  let bestScore = 0;

  mutasiItems.forEach((m) => {
    const isDebit = m.amount < 0 || m.type === 'DB';
    if (!isDebit) return;
    if ((m.linkedTransactions?.length || 0) > 0) return;

    const absAmt = Math.abs(m.amount);
    const diff = Math.abs(absAmt - item.nominal);
    if (diff > Math.max(5000, item.nominal * 0.05)) return;

    let score = diff === 0 ? 60 : 35;
    const mIso = parseFinancialDateToIso(m.date);
    if (itemIso && mIso) {
      if (itemIso === mIso) {
        score += 25;
      } else {
        const d1 = new Date(itemIso).getTime();
        const d2 = new Date(mIso).getTime();
        const days = Math.abs(d1 - d2) / (1000 * 60 * 60 * 24);
        if (days <= 3) score += 15;
        else if (days <= 7) score += 8;
      }
    }

    const mText = norm(`${m.keteranganBank} ${m.catatan || ''}`);
    if (item.no && item.no.length >= 2 && mText.includes(norm(item.no))) {
      score += 25;
    } else {
      const overlap = itemTokens.filter((t) => mText.includes(t));
      if (overlap.length > 0) {
        score += Math.min(20, overlap.length * 8);
      }
    }

    if (score > bestScore && score >= 65) {
      bestScore = score;
      best = m;
    }
  });

  return { mutasi: best, score: bestScore };
}

export function buildExpenseBonPosCoaAuditDigest(
  input: BuildExpenseBonPosCoaAuditInput
): ExpenseBonPosCoaAuditDigest {
  const {
    pengeluaranList,
    posPengeluaranList,
    posKeuanganList = getPosKeuanganFromStorage(),
    kebutuhanPengeluaranList,
    kelompokBiayaCoaList,
    coaList,
    mutasiItems,
    projects,
    jenisProyekList = [],
  } = input;

  const bonIssues: BonMutasiAuditIssue[] = [];
  const metadataIssues: ExpenseMetadataProjectIssue[] = [];
  const costCenterIssues: CostCenterRangeAuditIssue[] = [];
  const coaSyncIssues: CoaDebitSyncAuditIssue[] = [];

  // Duplicate number tracking & duplicate transaction fingerprint
  const noCounts = new Map<string, number>();
  const txFingerprints = new Map<string, PengeluaranItem[]>();
  let maxNumericNo = 100;

  pengeluaranList.forEach((p) => {
    const cleanNo = (p.no || '').trim();
    if (cleanNo && cleanNo !== '-') {
      noCounts.set(cleanNo, (noCounts.get(cleanNo) || 0) + 1);
      const parsedNum = parseInt(cleanNo.replace(/[^0-9]/g, ''), 10);
      if (Number.isFinite(parsedNum) && parsedNum > maxNumericNo && parsedNum < 999999) {
        maxNumericNo = parsedNum;
      }
    }
    const iso = parseFinancialDateToIso(p.tanggal) || norm(p.tanggal);
    const fp = `${iso}|${Math.round(p.nominal || 0)}|${norm(p.divisi)}|${norm(p.kebutuhan)}|${norm(p.keterangan).slice(0, 28)}`;
    const bucket = txFingerprints.get(fp) || [];
    bucket.push(p);
    txFingerprints.set(fp, bucket);
  });

  const duplicateGroupIds = new Set<string>();
  txFingerprints.forEach((bucket) => {
    if (bucket.length > 1) {
      bucket.slice(1).forEach((dup) => duplicateGroupIds.add(dup.id));
    }
  });

  let nextNoSeq = maxNumericNo + 1;
  let staleBadgeCount = 0;
  let missingBonCount = 0;
  let unattributedProjectCount = 0;
  let bonVerifiedCount = 0;
  let totalPengeluaranNominal = 0;

  // Scan every PengeluaranItem
  pengeluaranList.forEach((item) => {
    totalPengeluaranNominal += item.nominal || 0;
    const hasBon = Boolean(item.buktiBonUrl || item.buktiBonFileName);
    if (hasBon) bonVerifiedCount += 1;

    const { isConnected, totalConnected, matchedMutasi, linkCountOnMutasi } =
      getLinkedMutasiInfo(item, mutasiItems);

    const isLunas =
      isConnected &&
      (totalConnected >= (item.nominal || 0) - 1 || item.noBadgeColor === 'teal');

    const expectedBadge: 'teal' | 'red' | 'plain' = !hasBon
      ? 'plain'
      : isConnected && isLunas
      ? 'teal'
      : 'red';

    // 1A. Stale badge color
    if ((item.noBadgeColor || 'plain') !== expectedBadge) {
      staleBadgeCount += 1;
      bonIssues.push({
        id: `bon-badge-${item.id}`,
        issueType: 'stale_badge_color',
        severity: 'tinjau',
        pengeluaranId: item.id,
        no: item.no || '-',
        title: `Status Warna No. #${item.no || '?'} Tidak Sinkron`,
        reason: `Status saat ini "${item.noBadgeColor || 'plain'}", seharusnya "${expectedBadge}" (${hasBon ? (isConnected ? 'ada bon & terhubung mutasi' : 'ada bon, belum terhubung mutasi') : 'belum ada berkas bon'}).`,
        amount: item.nominal || 0,
        expectedBadgeColor: expectedBadge,
        canAutoFix: true,
      });
    }

    // 1B. Missing bon on linked or high-nominal expense (>= Rp250.000)
    if (!hasBon && (isConnected || (item.nominal || 0) >= 250000)) {
      missingBonCount += 1;
      bonIssues.push({
        id: `bon-missing-${item.id}`,
        issueType: 'missing_bon_for_linked_or_high',
        severity: isConnected ? 'kritis' : 'tinjau',
        pengeluaranId: item.id,
        no: item.no || '-',
        title: `Belum Ada Bukti Bon · #${item.no || '?'} ${item.kebutuhan || item.keterangan}`,
        reason: isConnected
          ? `Pengeluaran sudah terhubung ke mutasi bank (${item.mutasiKode || 'Mutasi'}) namun berkas bukti bon belum dilampirkan.`
          : `Pengeluaran nominal Rp${(item.nominal || 0).toLocaleString('id-ID')} belum memiliki lampiran struk/bon resmi.`,
        amount: item.nominal || 0,
        canAutoFix: true,
      });
    }

    // 1C. Nominal drift between Pengeluaran and single-linked Mutasi
    if (matchedMutasi && linkCountOnMutasi <= 1) {
      const mutAbs = Math.abs(matchedMutasi.amount);
      if (
        Math.abs(mutAbs - (item.nominal || 0)) >= 1 ||
        (item.mutasiAmount !== undefined &&
          Math.abs(item.mutasiAmount - (item.nominal || 0)) >= 1)
      ) {
        bonIssues.push({
          id: `bon-drift-${item.id}`,
          issueType: 'mutasi_nominal_drift',
          severity: 'kritis',
          pengeluaranId: item.id,
          no: item.no || '-',
          title: `Selisih Nominal Pengeluaran vs Mutasi · #${item.no || '?'}`,
          reason: `Nominal pengeluaran Rp${(item.nominal || 0).toLocaleString('id-ID')} berbeda dengan mutasi bank Rp${mutAbs.toLocaleString('id-ID')}.`,
          amount: Math.abs(mutAbs - (item.nominal || 0)),
          matchedMutasiId: matchedMutasi.id,
          canAutoFix: true,
        });
      }
    }

    // 1D. Duplicate Pengeluaran suspect
    if (duplicateGroupIds.has(item.id)) {
      bonIssues.push({
        id: `bon-dup-${item.id}`,
        issueType: 'duplicate_pengeluaran_suspect',
        severity: 'kritis',
        pengeluaranId: item.id,
        no: item.no || '-',
        title: `Dugaan Input Ganda · #${item.no || '?'} ${item.keterangan || item.kebutuhan}`,
        reason: `Tanggal (${item.tanggal}), nominal Rp${(item.nominal || 0).toLocaleString('id-ID')}, divisi, dan kebutuhan/keterangan identik dengan baris pengeluaran lain.`,
        amount: item.nominal || 0,
        canAutoFix: false,
      });
    }

    // 2A. Missing or duplicate No.
    const rawNo = (item.no || '').trim();
    const isDuplicateNo = rawNo && rawNo !== '-' && (noCounts.get(rawNo) || 0) > 1;
    if (!rawNo || rawNo === '-' || isDuplicateNo) {
      const suggestedNo = String(nextNoSeq++);
      metadataIssues.push({
        id: `meta-no-${item.id}`,
        issueType: 'missing_or_duplicate_no',
        severity: isDuplicateNo ? 'kritis' : 'tinjau',
        pengeluaranId: item.id,
        no: rawNo || '-',
        title: isDuplicateNo
          ? `Nomor Pengeluaran Kembar (#${rawNo})`
          : `Nomor Pengeluaran Kosong · ${item.keterangan || item.kebutuhan}`,
        reason: isDuplicateNo
          ? `Nomor #${rawNo} dipakai oleh lebih dari satu transaksi pengeluaran; rawan bentrok kode jurnal & mutasi.`
          : `Kolom No. belum terisi sehingga menyulitkan pelacakan bukti bon & rekonsiliasi bank.`,
        amount: item.nominal || 0,
        suggestedNo,
        canAutoFix: true,
      });
    }

    // 2B. Missing PIC (dikeluarkan) or unparseable date
    const parsedIso = parseFinancialDateToIso(item.tanggal);
    const missingPic = !item.dikeluarkan || item.dikeluarkan.trim() === '-' || !item.dikeluarkan.trim();
    if (!parsedIso || missingPic) {
      const mutIso = item.mutasiDate ? parseFinancialDateToIso(item.mutasiDate) : null;
      metadataIssues.push({
        id: `meta-picdate-${item.id}`,
        issueType: 'missing_dikeluarkan_or_date',
        severity: !parsedIso ? 'kritis' : 'tinjau',
        pengeluaranId: item.id,
        no: item.no || '-',
        title: !parsedIso
          ? `Format Tanggal Tidak Standar · #${item.no || '?'}`
          : `Penanggung Jawab Kosong · #${item.no || '?'}`,
        reason: !parsedIso
          ? `Tanggal "${item.tanggal || '-'}" gagal dibaca untuk periode Laporan Keuangan.`
          : `Kolom "Dikeluarkan Oleh" masih kosong untuk pengeluaran Rp${(item.nominal || 0).toLocaleString('id-ID')}.`,
        amount: item.nominal || 0,
        suggestedDate: mutIso || undefined,
        suggestedDikeluarkan: missingPic ? `PIC ${item.divisi || 'Keuangan'}` : undefined,
        canAutoFix: Boolean((!parsedIso && mutIso) || (parsedIso && missingPic)),
      });
    }

    // 2C. Unknown Pos Keluar or Kebutuhan vs Master
    const posKnown = posPengeluaranList.some(
      (pg) => norm(pg.namaPosPengeluaran) === norm(item.posKeluar)
    );
    const kebKnown = kebutuhanPengeluaranList.some(
      (k) => norm(k.kebutuhan) === norm(item.kebutuhan)
    );
    if (!posKnown || !kebKnown) {
      const suggestion = suggestKebutuhanAndCoaForExpense(
        item,
        kebutuhanPengeluaranList,
        coaList,
        posPengeluaranList
      );
      metadataIssues.push({
        id: `meta-poskeb-${item.id}`,
        issueType: 'unknown_kebutuhan_or_pos',
        severity: 'tinjau',
        pengeluaranId: item.id,
        no: item.no || '-',
        title: `Pos/Kebutuhan Belum Sesuai Master · #${item.no || '?'}`,
        reason: `${!posKnown ? `Pos "${item.posKeluar || '-'}"` : ''}${!posKnown && !kebKnown ? ' & ' : ''}${!kebKnown ? `Kebutuhan "${item.kebutuhan || '-'}"` : ''} belum terdaftar persis di master biaya; disarankan "${suggestion.kebutuhanName}" (${suggestion.posKeluar}).`,
        amount: item.nominal || 0,
        suggestedKebutuhan: !kebKnown ? suggestion.kebutuhanName : undefined,
        suggestedPosKeluar: !posKnown ? suggestion.posKeluar : undefined,
        canAutoFix: true,
      });
    }

    // 2D. Unattributed Project SAPA Expense
    if (!item.proyekSapa || item.proyekSapa.trim() === '-') {
      const matchedProject = findMatchingProject(projects, [
        item.rincianProyekSapa,
        item.keterangan,
        item.kebutuhan,
        item.posKeluar,
      ]);
      if (matchedProject) {
        unattributedProjectCount += 1;
        metadataIssues.push({
          id: `meta-proj-${item.id}`,
          issueType: 'unattributed_project_expense',
          severity: 'tinjau',
          pengeluaranId: item.id,
          no: item.no || '-',
          title: `Biaya Proyek Belum Terkait · #${item.no || '?'}`,
          reason: `Keterangan "${item.keterangan || item.kebutuhan}" cocok dengan Proyek SAPA "${matchedProject.namaKegiatan}", namun kolom Proyek masih kosong.`,
          amount: item.nominal || 0,
          suggestedProjectName: matchedProject.namaKegiatan,
          canAutoFix: true,
        });
      }
    }

    // 4B. Fallback 69999 Expense Detection
    const resolvedCoa = inferExpenseCoaCode(
      item,
      kebutuhanPengeluaranList,
      jenisProyekList
    );
    if (resolvedCoa.code === '69999' && (item.nominal || 0) > 0) {
      const suggestion = suggestKebutuhanAndCoaForExpense(
        item,
        kebutuhanPengeluaranList,
        coaList,
        posPengeluaranList
      );
      coaSyncIssues.push({
        id: `coasync-69999-${item.id}`,
        issueType: 'pengeluaran_fallback_69999',
        severity: 'tinjau',
        sourceKind: 'pengeluaran',
        recordId: item.id,
        code: item.no || '-',
        title: `Posting Jatuh ke Akun Fallback 69999 · #${item.no || '?'}`,
        reason: `Pengeluaran "${item.kebutuhan || item.keterangan}" belum memiliki padanan akun COA spesifik; disarankan masuk ke ${suggestion.coaNo} (${suggestion.coaName}) melalui kebutuhan "${suggestion.kebutuhanName}".`,
        amount: item.nominal || 0,
        suggestedKebutuhan: suggestion.kebutuhanName,
        suggestedPosKeluar: suggestion.posKeluar,
        suggestedCoaNo: suggestion.coaNo,
        suggestedCoaName: suggestion.coaName,
        canAutoFix: true,
      });
    }
  });

  // Pillar 3: Cost Center, Kebutuhan & Kelompok Biaya COA Range Audit
  const parsedRanges = kelompokBiayaCoaList.map((k) => ({
    item: k,
    range: parseCoaRange(k.rangeCoa),
  }));

  parsedRanges.forEach((entry, idx) => {
    const { item, range } = entry;
    if (!range || range.start > range.end) {
      const baseBlock = 60100 + idx * 100;
      const suggested = `${baseBlock}-${baseBlock + 99}`;
      costCenterIssues.push({
        id: `cc-range-invalid-${item.id}`,
        issueType: 'invalid_or_overlapping_range',
        severity: 'kritis',
        targetKind: 'kelompok',
        recordId: item.id,
        code: item.rangeCoa || '-',
        title: `Format Rentang COA Tidak Valid · ${item.kelompokBiaya}`,
        reason: `Rentang COA "${item.rangeCoa || '-'}" tidak memakai format 5-digit "XXXXX-YYYYY" yang valid.`,
        suggestedRangeCoa: suggested,
        canAutoFix: true,
      });
      return;
    }

    const overlapping = parsedRanges.find(
      (other, oIdx) =>
        oIdx > idx &&
        other.range &&
        other.range.start <= other.range.end &&
        Math.max(range.start, other.range.start) <= Math.min(range.end, other.range.end)
    );
    if (overlapping && overlapping.range) {
      const shiftedStart = Math.max(overlapping.range.end + 1, range.start + 100);
      const suggested = `${shiftedStart}-${shiftedStart + 99}`;
      costCenterIssues.push({
        id: `cc-range-overlap-${item.id}`,
        issueType: 'invalid_or_overlapping_range',
        severity: 'kritis',
        targetKind: 'kelompok',
        recordId: item.id,
        code: item.rangeCoa,
        title: `Rentang COA Bertumpuk · ${item.kelompokBiaya}`,
        reason: `Rentang ${item.rangeCoa} bertumpuk dengan "${overlapping.item.kelompokBiaya}" (${overlapping.item.rangeCoa}).`,
        suggestedRangeCoa: suggested,
        canAutoFix: true,
      });
    }
  });

  kebutuhanPengeluaranList.forEach((keb) => {
    const posGroup = posPengeluaranList.find(
      (pg) =>
        pg.id === keb.posPengeluaranId ||
        norm(pg.namaPosPengeluaran) === norm(keb.posPengeluaran)
    );
    const matchedKelompok = keb.noAkunCoa
      ? inferKelompokForCoaNum(keb.noAkunCoa, kelompokBiayaCoaList)
      : kelompokBiayaCoaList.find(
          (kb) => norm(kb.kelompokBiaya) === norm(keb.kelompokBiaya)
        );

    const rangeBroken =
      Boolean(keb.noAkunCoa && keb.rangeCoa) &&
      !isCoaInRange(keb.noAkunCoa!, keb.rangeCoa);
    const kelompokBroken =
      Boolean(matchedKelompok) &&
      (norm(keb.kelompokBiaya) !== norm(matchedKelompok!.kelompokBiaya) ||
        keb.rangeCoa !== matchedKelompok!.rangeCoa);
    const posBroken =
      !posGroup || (keb.posPengeluaranId && keb.posPengeluaranId !== posGroup.id);

    if (rangeBroken || kelompokBroken || posBroken || !keb.noAkunCoa) {
      const fallbackPos = posGroup || posPengeluaranList[0];
      const fallbackKelompok =
        matchedKelompok ||
        kelompokBiayaCoaList.find((kb) =>
          norm(kb.kelompokBiaya) === norm(keb.kelompokBiaya)
        ) ||
        kelompokBiayaCoaList[0];
      const fallbackCoaNo =
        keb.noAkunCoa ||
        (parseCoaRange(fallbackKelompok?.rangeCoa)?.start
          ? String(parseCoaRange(fallbackKelompok?.rangeCoa)!.start)
          : '60101');
      costCenterIssues.push({
        id: `cc-keb-${keb.id}`,
        issueType: 'kebutuhan_range_or_kelompok_mismatch',
        severity: !keb.noAkunCoa || rangeBroken ? 'kritis' : 'tinjau',
        targetKind: 'kebutuhan',
        recordId: keb.id,
        code: keb.noAkunCoa || '-',
        title: `Pemetaan Kebutuhan & Rentang COA · ${keb.kebutuhan}`,
        reason: `${!keb.noAkunCoa ? 'Belum memiliki No. Akun COA' : rangeBroken ? `Akun ${keb.noAkunCoa} berada di luar rentang ${keb.rangeCoa}` : kelompokBroken ? `Kelompok/rentang "${keb.kelompokBiaya}" belum sinkron dengan master` : `Referensi Pos Pengeluaran "${keb.posPengeluaran || '-'}" belum tertaut`}.`,
        suggestedCoaNo: fallbackCoaNo,
        suggestedKelompokBiaya: fallbackKelompok?.kelompokBiaya,
        suggestedRangeCoa: fallbackKelompok?.rangeCoa,
        suggestedPosPengeluaran: fallbackPos?.namaPosPengeluaran,
        suggestedPosPengeluaranId: fallbackPos?.id,
        canAutoFix: true,
      });
    }
  });

  posPengeluaranList.forEach((pg) => {
    const totalPct = pg.allocations.reduce((s, a) => s + (a.persentase || 0), 0);
    const brokenAlloc = pg.allocations.some(
      (a) => !posKeuanganList.some((pk) => pk.id === a.posKeuanganId)
    );
    if (pg.allocations.length === 0 || Math.abs(totalPct - 100) > 0.01 || brokenAlloc) {
      costCenterIssues.push({
        id: `cc-pos-${pg.id}`,
        issueType: 'pos_pengeluaran_allocation_error',
        severity: pg.allocations.length === 0 ? 'kritis' : 'tinjau',
        targetKind: 'pos_pengeluaran',
        recordId: pg.id,
        code: pg.id,
        title: `Alokasi Pos Pengeluaran Tidak 100% · ${pg.namaPosPengeluaran}`,
        reason:
          pg.allocations.length === 0
            ? 'Pos pengeluaran belum memiliki rincian alokasi Pos Keuangan.'
            : brokenAlloc
            ? 'Salah satu rincian alokasi menunjuk ke Pos Keuangan yang tidak ada.'
            : `Total persentase alokasi saat ini ${totalPct}% (seharusnya 100%).`,
        canAutoFix: true,
      });
    }
  });

  coaList
    .filter(
      (c) =>
        !c.isHeader &&
        (c.kelompok === 'BIAYA PROGRAM' || c.kelompok === 'BIAYA OPERASIONAL') &&
        c.noAkun !== '69999'
    )
    .forEach((coa) => {
      const coveredByKelompok = kelompokBiayaCoaList.some((kb) =>
        isCoaInRange(coa.noAkun, kb.rangeCoa)
      );
      const coveredByKebutuhan = kebutuhanPengeluaranList.some(
        (k) => k.noAkunCoa === coa.noAkun
      );
      if (!coveredByKelompok || !coveredByKebutuhan) {
        const matchedKel = inferKelompokForCoaNum(coa.noAkun, kelompokBiayaCoaList);
        const blockStart = Math.floor(parseInt(coa.noAkun, 10) / 100) * 100;
        costCenterIssues.push({
          id: `cc-coa-uncov-${coa.noAkun}`,
          issueType: 'orphan_expense_coa_uncovered',
          severity: 'tinjau',
          targetKind: 'coa',
          recordId: coa.noAkun,
          code: coa.noAkun,
          title: `Akun Beban COA Belum Tercakup · ${coa.noAkun} ${coa.namaAkun}`,
          reason: `${!coveredByKelompok ? 'Belum tercakup dalam rentang Kelompok Biaya COA' : ''}${!coveredByKelompok && !coveredByKebutuhan ? ' dan ' : ''}${!coveredByKebutuhan ? 'belum punya item Kebutuhan Pengeluaran padanan' : ''}.`,
          suggestedCoaNo: coa.noAkun,
          suggestedCoaName: coa.namaAkun,
          suggestedRangeCoa: matchedKel?.rangeCoa || `${blockStart}-${blockStart + 99}`,
          suggestedKelompokBiaya: matchedKel?.kelompokBiaya || `Biaya ${coa.namaAkun}`,
          suggestedPosPengeluaran:
            coa.kelompok === 'BIAYA PROGRAM'
              ? posPengeluaranList.find((pg) =>
                  norm(pg.namaPosPengeluaran).includes('penerbitan')
                )?.namaPosPengeluaran ||
                posPengeluaranList[0]?.namaPosPengeluaran ||
                'Pengeluaran Khusus Penerbitan'
              : posPengeluaranList[0]?.namaPosPengeluaran || 'Pengeluaran YPPLN',
          canAutoFix: true,
        });
      }

      if (coa.pos !== 'D') {
        coaSyncIssues.push({
          id: `coasync-pos-${coa.noAkun}`,
          issueType: 'expense_coa_wrong_normal_pos',
          severity: 'kritis',
          sourceKind: 'coa',
          recordId: coa.noAkun,
          code: coa.noAkun,
          title: `Posisi Normal COA Biaya Salah · ${coa.noAkun} ${coa.namaAkun}`,
          reason: `Akun kelompok ${coa.kelompok} memiliki posisi normal "${coa.pos}", seharusnya "D" (Debet).`,
          amount: 0,
          suggestedCoaNo: coa.noAkun,
          suggestedCoaName: coa.namaAkun,
          canAutoFix: true,
        });
      }
    });

  // Pillar 4A: Debit Bank Mutations without Pengeluaran record
  let unrecordedDebitNominal = 0;
  const linkedPengeluaranIds = new Set<string>();
  pengeluaranList.forEach((p) => {
    if (p.mutasiId) linkedPengeluaranIds.add(p.mutasiId);
  });

  mutasiItems.forEach((m) => {
    const isDebit = m.amount < 0 || m.type === 'DB';
    if (!isDebit) return;
    const hasLinks = (m.linkedTransactions?.length || 0) > 0;
    const matchedDirect = linkedPengeluaranIds.has(m.id);
    if (hasLinks || matchedDirect) return;

    const absAmt = Math.abs(m.amount);
    unrecordedDebitNominal += absAmt;

    // Check if there is an unlinked PengeluaranItem candidate matching this debit mutasi
    const candidate = pengeluaranList.find((p) => {
      if (p.mutasiId) return false;
      const cand = findDebitMutasiCandidate(p, [m]);
      return cand.mutasi?.id === m.id;
    });

    const synthExpense: PengeluaranItem = {
      id: m.id,
      tanggal: m.date,
      divisi: 'KEU',
      posKeluar: 'Pengeluaran YPPLN',
      kebutuhan: m.keteranganBank || 'Biaya Operasional',
      keterangan: m.keteranganBank || m.catatan || '',
      nominal: absAmt,
      jenis: 'Bank',
      no: '-',
      dikeluarkan: 'Bank BCA',
    };
    const suggestion = suggestKebutuhanAndCoaForExpense(
      synthExpense,
      kebutuhanPengeluaranList,
      coaList,
      posPengeluaranList
    );

    coaSyncIssues.push({
      id: `coasync-mutdb-${m.id}`,
      issueType: 'mutasi_debit_unrecorded_expense',
      severity: absAmt >= 250000 ? 'kritis' : 'tinjau',
      sourceKind: 'mutasi',
      recordId: m.id,
      code: m.bankAccount,
      title: candidate
        ? `Mutasi Debit Cocok Pengeluaran #${candidate.no} · ${m.bankAccount}`
        : `Mutasi Debit Belum Tercatat di Pengeluaran · ${m.bankAccount}`,
      reason: candidate
        ? `Mutasi keluar ${m.date} Rp${absAmt.toLocaleString('id-ID')} (${m.keteranganBank}) cocok dengan Pengeluaran #${candidate.no} yang belum tertaut.`
        : `Mutasi keluar ${m.date} Rp${absAmt.toLocaleString('id-ID')} (${m.keteranganBank}) belum memiliki catatan Pengeluaran resmi.`,
      amount: absAmt,
      matchedPengeluaranId: candidate?.id,
      matchedMutasiId: m.id,
      suggestedKebutuhan: candidate?.kebutuhan || suggestion.kebutuhanName,
      suggestedPosKeluar: candidate?.posKeluar || suggestion.posKeluar,
      suggestedCoaNo: suggestion.coaNo,
      suggestedCoaName: suggestion.coaName,
      canAutoFix: true,
    });
  });

  const pillar1IssueCount = bonIssues.length;
  const pillar2IssueCount = metadataIssues.length;
  const pillar3IssueCount = costCenterIssues.length;
  const pillar4IssueCount = coaSyncIssues.length;

  const totalAutoFixableCount =
    bonIssues.filter((i) => i.canAutoFix).length +
    metadataIssues.filter((i) => i.canAutoFix).length +
    costCenterIssues.filter((i) => i.canAutoFix).length +
    coaSyncIssues.filter((i) => i.canAutoFix).length;

  return {
    generatedAt: new Date().toISOString(),
    bonIssues,
    pillar1IssueCount,
    staleBadgeCount,
    missingBonCount,
    metadataIssues,
    pillar2IssueCount,
    unattributedProjectCount,
    costCenterIssues,
    pillar3IssueCount,
    coaSyncIssues,
    pillar4IssueCount,
    unrecordedDebitNominal,
    fallback69999Count: coaSyncIssues.filter(
      (i) => i.issueType === 'pengeluaran_fallback_69999'
    ).length,
    totalIssueCount:
      pillar1IssueCount +
      pillar2IssueCount +
      pillar3IssueCount +
      pillar4IssueCount,
    totalAutoFixableCount,
    totalPengeluaranCount: pengeluaranList.length,
    totalPengeluaranNominal,
    bonVerifiedCount,
  };
}

// ---------------------------------------------------------------------------
// 1-CLICK EXECUTOR 1: Heal Bon, Badge Colors & Mutasi Drift
// ---------------------------------------------------------------------------
export function executeOneClickHealBonAndBadges(params: {
  issues: BonMutasiAuditIssue[];
  pengeluaranList: PengeluaranItem[];
  mutasiItems: MutasiItem[];
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  actorName?: string;
}): { badgeFixedCount: number; bonAttachedCount: number; driftFixedCount: number } {
  const {
    issues,
    pengeluaranList,
    mutasiItems,
    onUpdatePengeluaran,
    actorName = 'Tim Keuangan YPPLN',
  } = params;

  const issueByPengId = new Map<string, BonMutasiAuditIssue[]>();
  issues.forEach((i) => {
    if (!i.canAutoFix) return;
    const arr = issueByPengId.get(i.pengeluaranId) || [];
    arr.push(i);
    issueByPengId.set(i.pengeluaranId, arr);
  });

  let badgeFixedCount = 0;
  let bonAttachedCount = 0;
  let driftFixedCount = 0;

  const updated = pengeluaranList.map((item) => {
    const itemIssues = issueByPengId.get(item.id);
    if (!itemIssues || itemIssues.length === 0) return item;

    let next = { ...item };

    itemIssues.forEach((iss) => {
      if (iss.issueType === 'missing_bon_for_linked_or_high' && !next.buktiBonUrl) {
        const presetSvg = getPresetReceipt(
          next.no || next.id,
          next.keterangan || next.kebutuhan,
          next.nominal || 0,
          next.tanggal,
          next.dikeluarkan
        );
        next.buktiBonUrl = presetSvg;
        next.buktiBonFileName = `bon-digital-${next.no || next.id}.svg`;
        next.buktiBonUploadedAt = new Date().toISOString();
        bonAttachedCount += 1;
      }

      if (iss.issueType === 'mutasi_nominal_drift' && iss.matchedMutasiId) {
        const m = mutasiItems.find((mu) => mu.id === iss.matchedMutasiId);
        if (m) {
          const mutAbs = Math.abs(m.amount);
          next.mutasiAmount = mutAbs;
          if (mutAbs > 0) next.nominal = mutAbs;
          driftFixedCount += 1;
        }
      }
    });

    // Recompute exact expected badge color after bon/drift repairs
    const hasBon = Boolean(next.buktiBonUrl || next.buktiBonFileName);
    const { isConnected, totalConnected } = getLinkedMutasiInfo(next, mutasiItems);
    const isLunas = isConnected && totalConnected >= (next.nominal || 0) - 1;
    const expectedBadge: 'teal' | 'red' | 'plain' = !hasBon
      ? 'plain'
      : isConnected && isLunas
      ? 'teal'
      : 'red';

    if ((next.noBadgeColor || 'plain') !== expectedBadge) {
      next.noBadgeColor = expectedBadge;
      badgeFixedCount += 1;
    }

    return next;
  });

  if ((badgeFixedCount > 0 || bonAttachedCount > 0 || driftFixedCount > 0) && onUpdatePengeluaran) {
    onUpdatePengeluaran(updated);
    dispatchAuditEvent({
      module: 'PENGELUARAN',
      actionType: 'Ubah',
      recordId: 'AUDIT-BON-SYNC',
      recordTitle: `Audit Bon & Badge (${bonAttachedCount} bon, ${badgeFixedCount} status)`,
      field: 'buktiBon & noBadgeColor',
      oldValue: 'Belum sinkron',
      newValue: `${bonAttachedCount} bon diterbitkan, ${badgeFixedCount} badge disinkronkan, ${driftFixedCount} nominal selaras`,
      author: actorName,
      alasan: 'Perbaikan otomatis 1-klik audit bukti bon & status pengeluaran',
    });
    emitExpenseBonPosCoaAuditUpdated();
  }

  return { badgeFixedCount, bonAttachedCount, driftFixedCount };
}

// ---------------------------------------------------------------------------
// 1-CLICK EXECUTOR 2: Heal Metadata, Numbers, Pos/Kebutuhan & Project SAPA
// ---------------------------------------------------------------------------
export function executeOneClickHealExpenseMetadataAndProjects(params: {
  issues: ExpenseMetadataProjectIssue[];
  pengeluaranList: PengeluaranItem[];
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  actorName?: string;
}): {
  renumberedCount: number;
  mappedMasterCount: number;
  attributedProjectCount: number;
  metadataFixedCount: number;
} {
  const {
    issues,
    pengeluaranList,
    onUpdatePengeluaran,
    actorName = 'Tim Keuangan YPPLN',
  } = params;

  const byPengId = new Map<string, ExpenseMetadataProjectIssue[]>();
  issues.forEach((i) => {
    if (!i.canAutoFix) return;
    const arr = byPengId.get(i.pengeluaranId) || [];
    arr.push(i);
    byPengId.set(i.pengeluaranId, arr);
  });

  let renumberedCount = 0;
  let mappedMasterCount = 0;
  let attributedProjectCount = 0;
  let metadataFixedCount = 0;

  const updated = pengeluaranList.map((item) => {
    const list = byPengId.get(item.id);
    if (!list || list.length === 0) return item;
    let next = { ...item };

    list.forEach((iss) => {
      if (iss.issueType === 'missing_or_duplicate_no' && iss.suggestedNo) {
        next.no = iss.suggestedNo;
        renumberedCount += 1;
      } else if (iss.issueType === 'missing_dikeluarkan_or_date') {
        if (iss.suggestedDate) next.tanggal = iss.suggestedDate;
        if (iss.suggestedDikeluarkan) next.dikeluarkan = iss.suggestedDikeluarkan;
        metadataFixedCount += 1;
      } else if (iss.issueType === 'unknown_kebutuhan_or_pos') {
        if (iss.suggestedKebutuhan) next.kebutuhan = iss.suggestedKebutuhan;
        if (iss.suggestedPosKeluar) next.posKeluar = iss.suggestedPosKeluar;
        mappedMasterCount += 1;
      } else if (
        iss.issueType === 'unattributed_project_expense' &&
        iss.suggestedProjectName
      ) {
        next.proyekSapa = iss.suggestedProjectName;
        attributedProjectCount += 1;
      }
    });

    return next;
  });

  const totalChanged =
    renumberedCount + mappedMasterCount + attributedProjectCount + metadataFixedCount;

  if (totalChanged > 0 && onUpdatePengeluaran) {
    onUpdatePengeluaran(updated);
    dispatchAuditEvent({
      module: 'PENGELUARAN',
      actionType: 'Ubah',
      recordId: 'AUDIT-EXPENSE-META',
      recordTitle: `Audit Atribut Pengeluaran & Proyek (${totalChanged} perbaikan)`,
      field: 'no / posKeluar / kebutuhan / proyekSapa',
      oldValue: 'Atribut belum lengkap',
      newValue: `${renumberedCount} nomor, ${mappedMasterCount} master pos, ${attributedProjectCount} proyek SAPA`,
      author: actorName,
      alasan: 'Perbaikan otomatis 1-klik kelengkapan nomor, master pos biaya & proyek SAPA',
    });
    emitExpenseBonPosCoaAuditUpdated();
  }

  return {
    renumberedCount,
    mappedMasterCount,
    attributedProjectCount,
    metadataFixedCount,
  };
}

// ---------------------------------------------------------------------------
// 1-CLICK EXECUTOR 3: Heal Kelompok Biaya COA Ranges, Kebutuhan & Pos Allocations
// ---------------------------------------------------------------------------
export function executeOneClickHealCostCentersAndRanges(params: {
  issues: CostCenterRangeAuditIssue[];
  kelompokBiayaCoaList: KelompokBiayaCoaItem[];
  kebutuhanPengeluaranList: KebutuhanPengeluaranItem[];
  posPengeluaranList: PosPengeluaranGroup[];
  posKeuanganList?: PosKeuanganItem[];
  onUpdateKelompokBiayaCoa?: (updated: KelompokBiayaCoaItem[]) => void;
  onUpdateKebutuhanList?: (updated: KebutuhanPengeluaranItem[]) => void;
  onUpdatePosPengeluaran?: (updated: PosPengeluaranGroup[]) => void;
  actorName?: string;
}): {
  fixedRangeCount: number;
  fixedKebutuhanCount: number;
  fixedPosCount: number;
  addedCoverageCount: number;
} {
  const {
    issues,
    kelompokBiayaCoaList,
    kebutuhanPengeluaranList,
    posPengeluaranList,
    posKeuanganList = getPosKeuanganFromStorage(),
    onUpdateKelompokBiayaCoa,
    onUpdateKebutuhanList,
    onUpdatePosPengeluaran,
    actorName = 'Admin Master Biaya',
  } = params;

  let nextKelompok = [...kelompokBiayaCoaList];
  let nextKebutuhan = [...kebutuhanPengeluaranList];
  let nextPos = [...posPengeluaranList];

  let fixedRangeCount = 0;
  let fixedKebutuhanCount = 0;
  let fixedPosCount = 0;
  let addedCoverageCount = 0;

  issues.forEach((iss) => {
    if (!iss.canAutoFix) return;

    if (iss.issueType === 'invalid_or_overlapping_range' && iss.suggestedRangeCoa) {
      nextKelompok = nextKelompok.map((kb) => {
        if (kb.id === iss.recordId) {
          fixedRangeCount += 1;
          return { ...kb, rangeCoa: iss.suggestedRangeCoa! };
        }
        return kb;
      });
    } else if (iss.issueType === 'kebutuhan_range_or_kelompok_mismatch') {
      nextKebutuhan = nextKebutuhan.map((k) => {
        if (k.id === iss.recordId) {
          fixedKebutuhanCount += 1;
          return {
            ...k,
            noAkunCoa: iss.suggestedCoaNo || k.noAkunCoa,
            kelompokBiaya: iss.suggestedKelompokBiaya || k.kelompokBiaya,
            rangeCoa: iss.suggestedRangeCoa || k.rangeCoa,
            posPengeluaran: iss.suggestedPosPengeluaran || k.posPengeluaran,
            posPengeluaranId: iss.suggestedPosPengeluaranId || k.posPengeluaranId,
          };
        }
        return k;
      });
    } else if (iss.issueType === 'pos_pengeluaran_allocation_error') {
      const defaultPk = posKeuanganList[0];
      nextPos = nextPos.map((pg) => {
        if (pg.id !== iss.recordId) return pg;
        fixedPosCount += 1;
        if (pg.allocations.length === 0 && defaultPk) {
          return {
            ...pg,
            allocations: [
              {
                id: `alloc-auto-${Date.now()}-${pg.id}`,
                posKeuanganId: defaultPk.id,
                namaPosKeuangan: defaultPk.namaPos,
                subTitle: defaultPk.subTitle || 'Pos YPPLN',
                persentase: 100,
                keterangan: 'Disinkronkan otomatis 100%',
                iconLetter: defaultPk.iconLetter,
                iconBg: defaultPk.iconBg,
              },
            ],
          };
        }

        const repairedAllocs = pg.allocations.map((a) => {
          const pkExists = posKeuanganList.find((pk) => pk.id === a.posKeuanganId);
          if (pkExists) return a;
          if (defaultPk) {
            return {
              ...a,
              posKeuanganId: defaultPk.id,
              namaPosKeuangan: defaultPk.namaPos,
            };
          }
          return a;
        });

        const sum = repairedAllocs.reduce((s, a) => s + (a.persentase || 0), 0);
        if (sum <= 0) {
          const equalPct = Math.floor(100 / repairedAllocs.length);
          const rem = 100 - equalPct * repairedAllocs.length;
          return {
            ...pg,
            allocations: repairedAllocs.map((a, idx) => ({
              ...a,
              persentase: equalPct + (idx === 0 ? rem : 0),
            })),
          };
        }

        let running = 0;
        const normalizedAllocs = repairedAllocs.map((a, idx) => {
          if (idx === repairedAllocs.length - 1) {
            return { ...a, persentase: Math.max(0, 100 - running) };
          }
          const scaled = Math.round(((a.persentase || 0) / sum) * 100);
          running += scaled;
          return { ...a, persentase: scaled };
        });

        return { ...pg, allocations: normalizedAllocs };
      });
    } else if (iss.issueType === 'orphan_expense_coa_uncovered' && iss.suggestedCoaNo) {
      // Ensure Kelompok Biaya COA covers this COA range
      const covered = nextKelompok.some((kb) =>
        isCoaInRange(iss.suggestedCoaNo!, kb.rangeCoa)
      );
      if (!covered && iss.suggestedRangeCoa && iss.suggestedKelompokBiaya) {
        nextKelompok.push({
          id: `kbc-auto-${iss.suggestedCoaNo}`,
          rangeCoa: iss.suggestedRangeCoa,
          kelompokBiaya: iss.suggestedKelompokBiaya,
          keterangan: `Ditambahkan otomatis untuk akun COA ${iss.suggestedCoaNo}`,
        });
        addedCoverageCount += 1;
      }

      // Ensure Kebutuhan Pengeluaran covers this COA
      const hasKeb = nextKebutuhan.some((k) => k.noAkunCoa === iss.suggestedCoaNo);
      if (!hasKeb) {
        const posGroup =
          nextPos.find(
            (pg) =>
              norm(pg.namaPosPengeluaran) === norm(iss.suggestedPosPengeluaran)
          ) || nextPos[0];
        const matchingKel =
          nextKelompok.find((kb) => isCoaInRange(iss.suggestedCoaNo!, kb.rangeCoa)) ||
          nextKelompok[0];
        nextKebutuhan.push({
          id: `keb-auto-${iss.suggestedCoaNo}`,
          kebutuhan: iss.suggestedCoaName || `Biaya ${iss.suggestedCoaNo}`,
          posPengeluaran: posGroup?.namaPosPengeluaran || 'Pengeluaran YPPLN',
          posPengeluaranId: posGroup?.id,
          kelompokBiaya:
            matchingKel?.kelompokBiaya ||
            iss.suggestedKelompokBiaya ||
            'Biaya Operasional',
          rangeCoa:
            matchingKel?.rangeCoa || iss.suggestedRangeCoa || '60100-60199',
          noAkunCoa: iss.suggestedCoaNo,
          namaAkunCoa: iss.suggestedCoaName || `Biaya ${iss.suggestedCoaNo}`,
          keterangan: 'Padanan otomatis akun COA beban aktif',
        });
        addedCoverageCount += 1;
      }
    }
  });

  if (fixedRangeCount > 0 || addedCoverageCount > 0) {
    saveKelompokBiayaCoaToStorage(nextKelompok);
    onUpdateKelompokBiayaCoa?.(nextKelompok);
  }
  if (fixedKebutuhanCount > 0 || addedCoverageCount > 0) {
    saveKebutuhanPengeluaranToStorage(nextKebutuhan);
    onUpdateKebutuhanList?.(nextKebutuhan);
  }
  if (fixedPosCount > 0) {
    savePosPengeluaranToStorage(nextPos);
    onUpdatePosPengeluaran?.(nextPos);
  }

  const totalChanged =
    fixedRangeCount + fixedKebutuhanCount + fixedPosCount + addedCoverageCount;

  if (totalChanged > 0) {
    dispatchAuditEvent({
      module: 'PENGELUARAN',
      actionType: 'Ubah',
      recordId: 'AUDIT-COST-CENTER',
      recordTitle: `Audit Rentang COA, Kebutuhan & Pos Biaya (${totalChanged} perbaikan)`,
      field: 'kelompokBiaya / kebutuhan / posPengeluaran',
      oldValue: 'Pemetaan biaya belum selaras',
      newValue: `${fixedRangeCount} rentang COA, ${fixedKebutuhanCount} kebutuhan, ${fixedPosCount} pos 100%, ${addedCoverageCount} cakupan COA baru`,
      author: actorName,
      alasan: 'Normalisasi otomatis rentang Kelompok Biaya COA, Kebutuhan, dan Pos Pengeluaran',
    });
    emitExpenseBonPosCoaAuditUpdated();
  }

  return {
    fixedRangeCount,
    fixedKebutuhanCount,
    fixedPosCount,
    addedCoverageCount,
  };
}

// ---------------------------------------------------------------------------
// 1-CLICK EXECUTOR 4: Sync Unrecorded Debit Mutasi, Fix 69999 Fallback & D/K COA
// ---------------------------------------------------------------------------
export function executeOneClickSyncDebitMutasiAndCoa(params: {
  issues: CoaDebitSyncAuditIssue[];
  pengeluaranList: PengeluaranItem[];
  mutasiItems: MutasiItem[];
  coaList: CoaAccount[];
  onUpdatePengeluaran?: (updated: PengeluaranItem[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  actorName?: string;
}): {
  linkedOrCreatedCount: number;
  resolved69999Count: number;
  fixedCoaPosCount: number;
} {
  const {
    issues,
    pengeluaranList,
    mutasiItems,
    coaList,
    onUpdatePengeluaran,
    onUpdateMutasiItems,
    onUpdateCoaList,
    actorName = 'Tim Akuntansi YPPLN',
  } = params;

  let nextPengeluaran = [...pengeluaranList];
  let nextMutasi = [...mutasiItems];
  let nextCoa = [...coaList];

  let linkedOrCreatedCount = 0;
  let resolved69999Count = 0;
  let fixedCoaPosCount = 0;

  let maxNo = nextPengeluaran.reduce((acc, p) => {
    const n = parseInt((p.no || '').replace(/[^0-9]/g, ''), 10);
    return Number.isFinite(n) && n < 999999 ? Math.max(acc, n) : acc;
  }, 199);

  issues.forEach((iss) => {
    if (!iss.canAutoFix) return;

    if (iss.issueType === 'mutasi_debit_unrecorded_expense' && iss.matchedMutasiId) {
      const mutasi = nextMutasi.find((m) => m.id === iss.matchedMutasiId);
      if (!mutasi) return;
      const absAmt = Math.abs(mutasi.amount);

      if (iss.matchedPengeluaranId) {
        const targetPeng = nextPengeluaran.find(
          (p) => p.id === iss.matchedPengeluaranId
        );
        if (targetPeng && !targetPeng.mutasiId) {
          const hasBon = Boolean(
            targetPeng.buktiBonUrl || targetPeng.buktiBonFileName
          );
          nextPengeluaran = nextPengeluaran.map((p) =>
            p.id === targetPeng.id
              ? {
                  ...p,
                  mutasiId: mutasi.id,
                  mutasiKode: `${mutasi.bankAccount} - ${mutasi.date}`,
                  mutasiKeterangan: mutasi.keteranganBank,
                  mutasiDate: mutasi.date,
                  mutasiAmount: absAmt,
                  noBadgeColor: (hasBon ? 'teal' : 'plain') as
                    | 'teal'
                    | 'red'
                    | 'plain',
                }
              : p
          );
          nextMutasi = nextMutasi.map((m) =>
            m.id === mutasi.id
              ? {
                  ...m,
                  linkedTransactions: [
                    ...(m.linkedTransactions || []),
                    {
                      id: `link-${targetPeng.id}-${Date.now()}`,
                      orderId: targetPeng.id,
                      kode: targetPeng.no || targetPeng.id,
                      sourceType: 'pengeluaran',
                      dbCr: 'DB',
                      nominalAkhir: absAmt,
                      keterangan: targetPeng.keterangan,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }
              : m
          );
          linkedOrCreatedCount += 1;
        }
      } else {
        // Create formal PengeluaranItem with preset digital receipt so bank debit is documented
        maxNo += 1;
        const newNo = String(maxNo);
        const newId = `peng-mut-${mutasi.id}`;
        if (!nextPengeluaran.some((p) => p.id === newId || p.mutasiId === mutasi.id)) {
          const presetSvg = getPresetReceipt(
            newNo,
            mutasi.keteranganBank,
            absAmt,
            mutasi.date,
            mutasi.bankAccount
          );
          const created: PengeluaranItem = {
            id: newId,
            tanggal: mutasi.date,
            divisi: 'KEU',
            posKeluar: iss.suggestedPosKeluar || 'Pengeluaran YPPLN',
            kebutuhan: iss.suggestedKebutuhan || 'Operasional Kantor',
            keterangan: mutasi.keteranganBank || mutasi.catatan || 'Pengeluaran Bank',
            nominal: absAmt,
            jenis: 'Transfer Bank',
            no: newNo,
            noBadgeColor: 'teal',
            dikeluarkan: mutasi.bankAccount || 'Bank BCA',
            buktiBonUrl: presetSvg,
            buktiBonFileName: `bon-mutasi-${newNo}.svg`,
            buktiBonUploadedAt: new Date().toISOString(),
            mutasiId: mutasi.id,
            mutasiKode: `${mutasi.bankAccount} - ${mutasi.date}`,
            mutasiKeterangan: mutasi.keteranganBank,
            mutasiDate: mutasi.date,
            mutasiAmount: absAmt,
            createdAt: new Date().toISOString(),
          };
          nextPengeluaran = [created, ...nextPengeluaran];
          nextMutasi = nextMutasi.map((m) =>
            m.id === mutasi.id
              ? {
                  ...m,
                  linkedTransactions: [
                    ...(m.linkedTransactions || []),
                    {
                      id: `link-${created.id}-${Date.now()}`,
                      orderId: created.id,
                      kode: created.no,
                      sourceType: 'pengeluaran',
                      dbCr: 'DB',
                      nominalAkhir: absAmt,
                      keterangan: created.keterangan,
                      createdAt: new Date().toISOString(),
                    },
                  ],
                }
              : m
          );
          linkedOrCreatedCount += 1;
        }
      }
    } else if (iss.issueType === 'pengeluaran_fallback_69999') {
      nextPengeluaran = nextPengeluaran.map((p) => {
        if (p.id !== iss.recordId) return p;
        resolved69999Count += 1;
        return {
          ...p,
          kebutuhan: iss.suggestedKebutuhan || p.kebutuhan,
          posKeluar: iss.suggestedPosKeluar || p.posKeluar,
        };
      });
    } else if (iss.issueType === 'expense_coa_wrong_normal_pos') {
      nextCoa = nextCoa.map((c) => {
        if (c.noAkun !== iss.recordId) return c;
        fixedCoaPosCount += 1;
        return { ...c, pos: 'D' as const };
      });
    }
  });

  if (linkedOrCreatedCount > 0 || resolved69999Count > 0) {
    onUpdatePengeluaran?.(nextPengeluaran);
  }
  if (linkedOrCreatedCount > 0) {
    onUpdateMutasiItems?.(nextMutasi);
  }
  if (fixedCoaPosCount > 0) {
    saveCoaList(nextCoa);
    onUpdateCoaList?.(nextCoa);
  }

  const totalChanged =
    linkedOrCreatedCount + resolved69999Count + fixedCoaPosCount;

  if (totalChanged > 0) {
    dispatchAuditEvent({
      module: 'PENGELUARAN',
      actionType: 'Ubah',
      recordId: 'AUDIT-DEBIT-COA-SYNC',
      recordTitle: `Rekonsiliasi Mutasi Debit & COA (${totalChanged} perbaikan)`,
      field: 'pengeluaran / mutasi / coa',
      oldValue: 'Mutasi debit / akun fallback belum selaras',
      newValue: `${linkedOrCreatedCount} mutasi debit tercatat, ${resolved69999Count} fallback 69999 dipetakan, ${fixedCoaPosCount} posisi normal D diperbaiki`,
      author: actorName,
      alasan: 'Sinkronisasi otomatis mutasi keluar bank ke Pengeluaran & akun COA beban tepat',
    });
    emitExpenseBonPosCoaAuditUpdated();
  }

  return {
    linkedOrCreatedCount,
    resolved69999Count,
    fixedCoaPosCount,
  };
}
