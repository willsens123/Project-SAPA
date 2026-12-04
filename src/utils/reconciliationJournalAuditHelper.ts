import {
  MutasiItem,
  MutasiLinkedTransaction,
  PengeluaranItem,
  RekeningItem,
} from '../types';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { PosKeuanganItem } from '../posKeuanganData';
import {
  CoaAccount,
  JournalEntry,
  JournalApprovalOverride,
  JournalCoaOverride,
  generateJournalsFromMutasi,
  loadCoaList,
  loadReversalJournals,
  saveBatchJournalApprovals,
  saveBatchJournalCoaOverrides,
  saveJournalCoaOverride,
  verifyAllJournalsBalanced,
} from '../accountingData';
import {
  MutasiMatchSuggestion,
  buildLinkedTransactionFromSuggestion,
  findMutasiMatchSuggestions,
  parseMoneySafe,
} from './mutasiAutoMatcher';
import {
  ReconciliationAnalyzedRow,
  ReconciliationWorkspaceDigest,
  buildReconciliationWorkspaceDigest,
} from './mutasiReconciliationReportHelper';

export const JOURNAL_AUDIT_UPDATED_EVENT = 'yppln_journal_audit_updated';
export const BANK_FEE_AUTO_TOLERANCE = 25000;

export function notifyJournalAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(JOURNAL_AUDIT_UPDATED_EVENT));
  }
}

export interface PartialDiscrepancyAuditItem {
  mutasi: MutasiItem;
  allocatedAmount: number;
  discrepancySigned: number;
  discrepancyAmount: number;
  isLikelyBankFee: boolean;
  alreadyHasFeeLink: boolean;
  recommendedActionLabel: string;
  adjustmentLinkPreview: MutasiLinkedTransaction;
}

export interface DuplicateLinkAuditItem {
  key: string;
  sourceType: string;
  kode: string;
  displayLabel: string;
  occurrences: {
    mutasi: MutasiItem;
    link: MutasiLinkedTransaction;
    isRecommendedKeep: boolean;
  }[];
}

export interface UnlinkedOperationalTxnItem {
  id: string;
  sourceType: 'salur' | 'donasi' | 'ajar' | 'pengeluaran';
  sourceId: string;
  orderId?: string;
  kode: string;
  dbCr: 'CR' | 'DB';
  nominal: number;
  dateStr: string;
  title: string;
  subtitle: string;
  bestMutasiCandidate: MutasiItem | null;
  candidateScore: number;
  candidateReasons: string[];
}

export interface JournalIntegrityIssueItem {
  entry: JournalEntry;
  issueType: 'unbalanced' | 'pending_approval' | 'fallback_coa';
  severity: 'kritis' | 'tinjau';
  fallbackCode?: string;
  fallbackLineName?: string;
  reason: string;
  suggestedCoaCode?: string;
  suggestedCoaName?: string;
  suggestionReason?: string;
}

export interface PosDriftSummary {
  totalMutasiCr: number;
  totalMutasiDb: number;
  netMutasi: number;
  totalPosMasuk: number;
  totalPosKeluar: number;
  netPos: number;
  crDriftAmount: number;
  dbDriftAmount: number;
  hasDrift: boolean;
}

export interface CrossLayerAuditDigest {
  reconciliationDigest: ReconciliationWorkspaceDigest;
  autoMatchReadyRows: ReconciliationAnalyzedRow[];
  partialDiscrepancyItems: PartialDiscrepancyAuditItem[];
  likelyBankFeeCount: number;
  duplicateLinkItems: DuplicateLinkAuditItem[];
  unlinkedOperationalTxns: UnlinkedOperationalTxnItem[];
  unlinkedWithCandidateCount: number;
  journalEntries: JournalEntry[];
  balanceStats: ReturnType<typeof verifyAllJournalsBalanced>;
  journalIssues: JournalIntegrityIssueItem[];
  unbalancedCount: number;
  pendingApprovalCount: number;
  fallbackCoaCount: number;
  posDrift: PosDriftSummary;
  totalActionableIssues: number;
}

export function buildBankFeeAdjustmentLink(
  mutasi: MutasiItem,
  discrepancySigned: number
): MutasiLinkedTransaction {
  const absDiff = Math.abs(Math.round(discrepancySigned));
  if (mutasi.type === 'CR') {
    if (discrepancySigned < 0) {
      // Bank received less than linked order (merchant/admin fee deducted)
      return {
        id: `link-fee-${mutasi.id}-${Date.now()}`,
        sourceType: 'fee',
        kode: `FEE-BANK-${mutasi.id.slice(-6).toUpperCase()}`,
        dbCr: 'DB',
        nominalAkhir: -absDiff,
        keterangan: `Potongan Biaya Admin Bank / Merchant (Auto-Selisih Rp ${absDiff.toLocaleString('id-ID')})`,
        createdAt: new Date().toISOString(),
      };
    } else {
      // Bank received slightly more than order (kode unik / pembulatan)
      return {
        id: `link-adj-${mutasi.id}-${Date.now()}`,
        sourceType: 'fee',
        kode: `ADJ-UNIK-${mutasi.id.slice(-6).toUpperCase()}`,
        dbCr: 'CR',
        nominalAkhir: absDiff,
        keterangan: `Selisih Kode Unik / Pembulatan Transfer (Rp ${absDiff.toLocaleString('id-ID')})`,
        createdAt: new Date().toISOString(),
      };
    }
  } else {
    if (discrepancySigned > 0) {
      // Bank debited more than Pengeluaran nominal (transfer admin fee)
      return {
        id: `link-fee-${mutasi.id}-${Date.now()}`,
        sourceType: 'fee',
        kode: `FEE-TRF-${mutasi.id.slice(-6).toUpperCase()}`,
        dbCr: 'DB',
        nominalAkhir: -absDiff,
        keterangan: `Biaya Admin Transfer Bank (Auto-Selisih Rp ${absDiff.toLocaleString('id-ID')})`,
        createdAt: new Date().toISOString(),
      };
    } else {
      // Bank debited less than Pengeluaran (cashback/diskon bank)
      return {
        id: `link-adj-${mutasi.id}-${Date.now()}`,
        sourceType: 'fee',
        kode: `ADJ-DISC-${mutasi.id.slice(-6).toUpperCase()}`,
        dbCr: 'CR',
        nominalAkhir: absDiff,
        keterangan: `Potongan / Cashback Biaya Bank (Rp ${absDiff.toLocaleString('id-ID')})`,
        createdAt: new Date().toISOString(),
      };
    }
  }
}

export function executeUnlinkDuplicateMutasi(
  mutasiItems: MutasiItem[],
  duplicate: DuplicateLinkAuditItem
): MutasiItem[] {
  const removeIds = new Set<string>();
  duplicate.occurrences.forEach((occ) => {
    if (!occ.isRecommendedKeep) {
      removeIds.add(`${occ.mutasi.id}::${occ.link.id}`);
    }
  });

  if (removeIds.size === 0) return mutasiItems;

  return mutasiItems.map((m) => {
    const links = m.linkedTransactions || [];
    const filtered = links.filter((l) => !removeIds.has(`${m.id}::${l.id}`));
    if (filtered.length === links.length) return m;
    return { ...m, linkedTransactions: filtered };
  });
}

export function buildLinkFromUnlinkedTxn(
  txn: UnlinkedOperationalTxnItem
): MutasiLinkedTransaction {
  const absNominal = Math.abs(txn.nominal);
  return {
    id: `link-rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceType: txn.sourceType,
    sourceId: txn.sourceId,
    orderId: txn.orderId,
    kode: txn.kode,
    dbCr: txn.dbCr,
    nominalAkhir: txn.dbCr === 'DB' ? -absNominal : absNominal,
    keterangan: `${txn.title} · ${txn.subtitle} (Tautan Balik ${txn.candidateScore}%)`,
    createdAt: new Date().toISOString(),
  };
}

export function suggestBetterCoaForJournal(
  entry: JournalEntry,
  coaList: CoaAccount[]
): { code: string; name: string; reason: string } | null {
  const coaMap = new Map<string, string>();
  coaList.forEach((c) => {
    if (!c.isHeader) coaMap.set(c.noAkun, c.namaAkun);
  });
  const resolveName = (code: string, fallback: string) => coaMap.get(code) || fallback;

  const text = `${entry.keteranganTransaksi} ${entry.programKegiatan} ${entry.rekeningBank}`.toLowerCase();

  // Check if any line has fallback COA
  const hasFallbackKr = entry.lines.some((l) =>
    ['40999', '49999', '40201'].includes(l.kodeAkunKr || '')
  );
  const hasFallbackDb = entry.lines.some((l) => l.kodeAkunDb === '69999');

  if (hasFallbackKr) {
    if (text.includes('patron')) {
      return {
        code: '49997',
        name: resolveName('49997', 'Pendapatan Dana Dharma Patron'),
        reason: 'Terdeteksi kata kunci Patron pada keterangan transaksi',
      };
    }
    if (text.includes('teks') || text.includes('terbit') || text.includes('penerbitan')) {
      return {
        code: '40101',
        name: resolveName('40101', 'Pendapatan Donasi Teks Dharma'),
        reason: 'Terdeteksi program Teks/Penerbitan Dharma',
      };
    }
    if (text.includes('donasi') || text.includes('dana') || text.includes('sumbang')) {
      return {
        code: '40102',
        name: resolveName('40102', 'Pendapatan Donasi Operasional'),
        reason: 'Terdeteksi penerimaan donasi operasional',
      };
    }
    if (text.includes('retret') || text.includes('ajar') || text.includes('kelas') || text.includes('seminar')) {
      return {
        code: '40301',
        name: resolveName('40301', 'Pendapatan Kegiatan / Ajar'),
        reason: 'Terdeteksi kegiatan Retret / Ajar',
      };
    }
    if (text.includes('kemahatahuan')) {
      return {
        code: '40002',
        name: resolveName('40002', 'Pendapatan Salur - Jalan Menuju Kemahatahuan'),
        reason: 'Terdeteksi judul buku Salur Kemahatahuan',
      };
    }
    if (text.includes('makhluk')) {
      return {
        code: '40003',
        name: resolveName('40003', 'Pendapatan Salur - Demi Kepentingan Semua Makhluk'),
        reason: 'Terdeteksi judul buku Demi Kepentingan Semua Makhluk',
      };
    }
    if (text.includes('buku') || text.includes('salur') || text.includes('tokopedia') || text.includes('shopee')) {
      return {
        code: '40201',
        name: resolveName('40201', 'Pendapatan Penjualan Buku / Salur (Umum)'),
        reason: 'Terdeteksi penjualan / settlement buku S-SALUR',
      };
    }
    if (text.includes('bunga') || text.includes('jasa giro')) {
      return {
        code: '40999',
        name: resolveName('40999', 'Pendapatan Jasa & Bunga Bank'),
        reason: 'Terdeteksi bunga / jasa giro rekening bank',
      };
    }
    return {
      code: '40102',
      name: resolveName('40102', 'Pendapatan Donasi Operasional'),
      reason: 'Klasifikasi pendapatan operasional default untuk akun penampungan',
    };
  }

  if (hasFallbackDb) {
    if (text.includes('admin') || text.includes('bi-fast') || text.includes('charge') || text.includes('fee') || text.includes('pajak')) {
      return {
        code: '69999',
        name: resolveName('69999', 'Biaya Charge Bank & Lainnya'),
        reason: 'Terdeteksi biaya administrasi / layanan perbankan',
      };
    }
    if (text.includes('cetak') || text.includes('percetakan')) {
      return {
        code: '50100',
        name: resolveName('50100', 'Cetak Buku Dharma'),
        reason: 'Terdeteksi biaya percetakan buku',
      };
    }
    if (text.includes('ongkir') || text.includes('ekspedisi') || text.includes('lion') || text.includes('jne') || text.includes('kirim')) {
      return {
        code: '60600',
        name: resolveName('60600', 'Ekspedisi & Distribusi'),
        reason: 'Terdeteksi biaya pengiriman / ekspedisi',
      };
    }
    if (text.includes('gaji') || text.includes('honor') || text.includes('payroll')) {
      return {
        code: '60100',
        name: resolveName('60100', 'Gaji'),
        reason: 'Terdeteksi pembayaran gaji / honorarium',
      };
    }
    if (text.includes('listrik') || text.includes('pdam') || text.includes('internet') || text.includes('wifi')) {
      return {
        code: '60200',
        name: resolveName('60200', 'Air PDAM & Internet'),
        reason: 'Terdeteksi tagihan utilitas / internet',
      };
    }
    if (text.includes('iklan') || text.includes('ads') || text.includes('meta') || text.includes('boost')) {
      return {
        code: '60500',
        name: resolveName('60500', 'Biaya Boost Iklan'),
        reason: 'Terdeteksi biaya iklan / promosi digital',
      };
    }
    return {
      code: '60101',
      name: resolveName('60101', 'Operasional Kantor'),
      reason: 'Pindahkan dari beban fallback ke Operasional Kantor',
    };
  }

  return null;
}

export function applyOneClickApprovePendingJournals(
  issues: JournalIntegrityIssueItem[],
  actorName: string
): number {
  const pending = issues.filter((i) => i.issueType === 'pending_approval');
  if (pending.length === 0) return 0;
  const now = new Date().toISOString();
  const payload: JournalApprovalOverride[] = pending.map((p) => ({
    nomorJurnal: p.entry.nomorJurnal,
    approvedBy: actorName,
    approvedAt: now,
  }));
  saveBatchJournalApprovals(payload);
  notifyJournalAuditUpdated();
  return payload.length;
}

export function applyOneClickSingleCoaOverride(
  nomorJurnal: string,
  targetCoaCode: string,
  targetCoaName: string,
  actorName: string
): void {
  const now = new Date().toISOString();
  saveJournalCoaOverride({
    nomorJurnal,
    targetCoaCode,
    targetCoaName,
    updatedBy: actorName,
    updatedAt: now,
  });
  saveBatchJournalApprovals([
    {
      nomorJurnal,
      approvedBy: actorName,
      approvedAt: now,
    },
  ]);
  notifyJournalAuditUpdated();
}

export function applyOneClickBatchFallbackCoaRemap(
  issues: JournalIntegrityIssueItem[],
  actorName: string
): number {
  const mappable = issues.filter(
    (i) =>
      i.issueType === 'fallback_coa' &&
      i.suggestedCoaCode &&
      i.suggestedCoaName &&
      i.suggestedCoaCode !== i.fallbackCode
  );
  if (mappable.length === 0) return 0;

  const now = new Date().toISOString();
  const overrides: JournalCoaOverride[] = mappable.map((item) => ({
    nomorJurnal: item.entry.nomorJurnal,
    targetCoaCode: item.suggestedCoaCode!,
    targetCoaName: item.suggestedCoaName!,
    updatedBy: actorName,
    updatedAt: now,
  }));
  const approvals: JournalApprovalOverride[] = mappable.map((item) => ({
    nomorJurnal: item.entry.nomorJurnal,
    approvedBy: actorName,
    approvedAt: now,
  }));

  saveBatchJournalCoaOverrides(overrides);
  saveBatchJournalApprovals(approvals);
  notifyJournalAuditUpdated();
  return overrides.length;
}

export function buildCrossLayerAuditDigest(params: {
  mutasiItems: MutasiItem[];
  rekeningList?: RekeningItem[];
  salurOrders: SalurOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  donasiOrders: DonasiOrder[];
  pengeluaranList: PengeluaranItem[];
  posKeuanganList?: PosKeuanganItem[];
  coaList?: CoaAccount[];
  journalEntries?: JournalEntry[];
}): CrossLayerAuditDigest {
  const {
    mutasiItems,
    rekeningList = [],
    salurOrders,
    transaksiAjarList,
    donasiOrders,
    pengeluaranList,
    posKeuanganList = [],
    coaList = loadCoaList(),
  } = params;

  const reconciliationDigest = buildReconciliationWorkspaceDigest({
    mutasiItems,
    rekeningList,
    salurOrders,
    transaksiAjarList,
    donasiOrders,
    pengeluaranList,
  });

  // 1. Auto-match ready >= 80% without duplicate warning
  const autoMatchReadyRows = reconciliationDigest.rows.filter(
    (r) =>
      r.status === 'suggested_high' &&
      Boolean(r.topSuggestion) &&
      !r.hasDuplicateWarning
  );

  // 2. Partial discrepancies & likely bank fees
  const partialDiscrepancyItems: PartialDiscrepancyAuditItem[] = reconciliationDigest.rows
    .filter((r) => r.status === 'connected_partial')
    .map((r) => {
      const alreadyHasFeeLink = (r.mutasi.linkedTransactions || []).some(
        (l) => l.sourceType === 'fee'
      );
      const isLikelyBankFee =
        !alreadyHasFeeLink &&
        r.discrepancyAmount > 1 &&
        r.discrepancyAmount <= BANK_FEE_AUTO_TOLERANCE;
      const adjustmentLinkPreview = buildBankFeeAdjustmentLink(
        r.mutasi,
        r.discrepancySigned
      );
      let recommendedActionLabel = 'Sesuaikan Alokasi';
      if (isLikelyBankFee) {
        if (r.mutasi.type === 'CR') {
          recommendedActionLabel =
            r.discrepancySigned < 0
              ? '1-Klik Catat Charge Bank'
              : '1-Klik Catat Kode Unik';
        } else {
          recommendedActionLabel =
            r.discrepancySigned > 0
              ? '1-Klik Catat Biaya Transfer'
              : '1-Klik Catat Potongan Bank';
        }
      }
      return {
        mutasi: r.mutasi,
        allocatedAmount: r.allocatedAmount,
        discrepancySigned: r.discrepancySigned,
        discrepancyAmount: r.discrepancyAmount,
        isLikelyBankFee,
        alreadyHasFeeLink,
        recommendedActionLabel,
        adjustmentLinkPreview,
      };
    });

  const likelyBankFeeCount = partialDiscrepancyItems.filter(
    (p) => p.isLikelyBankFee
  ).length;

  // 3. Duplicate links across distinct mutations
  const linkUsageMap = new Map<
    string,
    {
      sourceType: string;
      kode: string;
      displayLabel: string;
      targetNominal: number;
      occurrences: { mutasi: MutasiItem; link: MutasiLinkedTransaction }[];
    }
  >();

  mutasiItems.forEach((m) => {
    (m.linkedTransactions || []).forEach((l) => {
      if (l.sourceType === 'fee') return;
      const key =
        l.sourceType && l.sourceId
          ? `${l.sourceType}:${l.sourceId}`
          : l.orderId
          ? `order:${l.orderId}`
          : l.kode
          ? `kode:${l.kode.toLowerCase().trim()}`
          : '';
      if (!key) return;
      const existing = linkUsageMap.get(key) || {
        sourceType: (l.sourceType || 'lainnya').toUpperCase(),
        kode: l.kode,
        displayLabel: l.keterangan || l.kode,
        targetNominal: Math.abs(l.nominalAkhir || 0),
        occurrences: [],
      };
      existing.occurrences.push({ mutasi: m, link: l });
      linkUsageMap.set(key, existing);
    });
  });

  const duplicateLinkItems: DuplicateLinkAuditItem[] = [];
  linkUsageMap.forEach((val, key) => {
    const distinctMutasiIds = new Set(val.occurrences.map((o) => o.mutasi.id));
    if (distinctMutasiIds.size < 2) return;

    // Pick best mutation to keep: closest amount match to mutasi.amount
    let bestIndex = 0;
    let bestDiff = Infinity;
    val.occurrences.forEach((o, idx) => {
      const diff = Math.abs(o.mutasi.amount - Math.abs(o.link.nominalAkhir));
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIndex = idx;
      }
    });

    duplicateLinkItems.push({
      key,
      sourceType: val.sourceType,
      kode: val.kode,
      displayLabel: val.displayLabel,
      occurrences: val.occurrences.map((o, idx) => ({
        ...o,
        isRecommendedKeep: idx === bestIndex,
      })),
    });
  });

  // 4. Paid operational transactions & expenses without any bank mutation link
  const linkedRefs = new Set<string>();
  mutasiItems.forEach((m) => {
    (m.linkedTransactions || []).forEach((l) => {
      if (l.sourceType && l.sourceId) linkedRefs.add(`${l.sourceType}:${l.sourceId}`);
      if (l.orderId) {
        linkedRefs.add(`salur:${l.orderId}`);
        linkedRefs.add(`donasi:${l.orderId}`);
        linkedRefs.add(`ajar:${l.orderId}`);
      }
      if (l.kode) linkedRefs.add(l.kode.toLowerCase().trim());
    });
  });

  const openMutasiList = mutasiItems.filter(
    (m) => !(m.linkedTransactions && m.linkedTransactions.length > 0)
  );
  const fullAutoSources = {
    salurOrders,
    transaksiAjarList,
    donasiOrders,
    pengeluaranList,
    allMutasiItems: mutasiItems,
  };

  const findBestOpenMutasiForTxn = (
    sourceType: UnlinkedOperationalTxnItem['sourceType'],
    sourceId: string,
    dbCr: 'CR' | 'DB'
  ): { mutasi: MutasiItem | null; score: number; reasons: string[] } => {
    let bestMutasi: MutasiItem | null = null;
    let bestScore = 0;
    let bestReasons: string[] = [];

    for (const m of openMutasiList) {
      if (m.type !== dbCr) continue;
      const sugs: MutasiMatchSuggestion[] = findMutasiMatchSuggestions(
        m,
        fullAutoSources,
        { limit: 3, minScore: 60, includeAlreadyLinked: false }
      );
      const matched = sugs.find(
        (s) => s.sourceType === sourceType && s.sourceId === sourceId
      );
      if (matched && matched.score > bestScore) {
        bestScore = matched.score;
        bestMutasi = m;
        bestReasons = matched.reasons;
      }
    }
    return { mutasi: bestMutasi, score: bestScore, reasons: bestReasons };
  };

  const unlinkedOperationalTxns: UnlinkedOperationalTxnItem[] = [];

  // 4a. S-SALUR Paid orders
  salurOrders.forEach((order) => {
    if (order.paymentStatus !== 'Paid') return;
    const nominal = parseMoneySafe(order.totalDana);
    if (nominal <= 0) return;
    const orderNum = (order.orderNumber || order.id).toLowerCase().trim();
    if (linkedRefs.has(`salur:${order.id}`) || linkedRefs.has(orderNum)) return;

    const cand = findBestOpenMutasiForTxn('salur', order.id, 'CR');
    unlinkedOperationalTxns.push({
      id: `unlinked-salur-${order.id}`,
      sourceType: 'salur',
      sourceId: order.id,
      orderId: order.id,
      kode: order.orderNumber || order.id,
      dbCr: 'CR',
      nominal,
      dateStr: order.date || '-',
      title: order.alamat?.recipientName || order.customerId || 'Customer S-SALUR',
      subtitle: order.items?.map((i) => i.title).join(', ') || 'Pesanan S-SALUR Lunas',
      bestMutasiCandidate: cand.mutasi,
      candidateScore: cand.score,
      candidateReasons: cand.reasons,
    });
  });

  const isPaidFromBadges = (badges?: string[]) =>
    Array.isArray(badges) && badges.some((b) => /paid|lunas|verified/i.test(b));

  // 4b. D-DONASI Paid orders
  donasiOrders.forEach((order) => {
    if (!isPaidFromBadges(order.statusBadges)) return;
    const nominal = parseMoneySafe(order.totalDana);
    if (nominal <= 0) return;
    const orderNum = (order.orderNumber || order.id).toLowerCase().trim();
    const donorName = order.namaDonatur?.name || order.customerId || 'Donatur';
    const altCode = `${order.orderNumber || order.id} - ${donorName}`.toLowerCase().trim();
    if (
      linkedRefs.has(`donasi:${order.id}`) ||
      linkedRefs.has(orderNum) ||
      linkedRefs.has(altCode)
    ) {
      return;
    }

    const cand = findBestOpenMutasiForTxn('donasi', order.id, 'CR');
    unlinkedOperationalTxns.push({
      id: `unlinked-donasi-${order.id}`,
      sourceType: 'donasi',
      sourceId: order.id,
      orderId: order.id,
      kode: `${order.orderNumber || order.id} - ${donorName}`,
      dbCr: 'CR',
      nominal,
      dateStr: order.date || '-',
      title: donorName,
      subtitle: order.keterangan?.title || 'Donasi D-DONASI Lunas',
      bestMutasiCandidate: cand.mutasi,
      candidateScore: cand.score,
      candidateReasons: cand.reasons,
    });
  });

  // 4c. A-AJAR Paid items
  transaksiAjarList.forEach((item) => {
    if (!isPaidFromBadges(item.statusBadges)) return;
    const nominal = parseMoneySafe(item.totalDana);
    if (nominal <= 0) return;
    const code = (item.orderNumber || item.kodeTransaksi || item.id).toLowerCase().trim();
    const altCode = `${item.orderNumber || item.id} - ${item.customerId}`.toLowerCase().trim();
    if (
      linkedRefs.has(`ajar:${item.id}`) ||
      linkedRefs.has(code) ||
      linkedRefs.has(altCode)
    ) {
      return;
    }

    const cand = findBestOpenMutasiForTxn('ajar', item.id, 'CR');
    unlinkedOperationalTxns.push({
      id: `unlinked-ajar-${item.id}`,
      sourceType: 'ajar',
      sourceId: item.id,
      orderId: item.id,
      kode: `${item.orderNumber || item.id} - ${item.customerId}`,
      dbCr: 'CR',
      nominal,
      dateStr: item.date || '-',
      title: item.customerId || 'Peserta A-AJAR',
      subtitle: `${item.eventName} · ${item.itemName}`,
      bestMutasiCandidate: cand.mutasi,
      candidateScore: cand.score,
      candidateReasons: cand.reasons,
    });
  });

  // 4d. Pengeluaran without mutasi link
  pengeluaranList.forEach((p) => {
    const nominal = Number(p.nominal || 0);
    if (nominal <= 0) return;
    const pCode = `No. ${p.no} - ${p.keterangan || p.kebutuhan}`.toLowerCase().trim();
    if (
      p.mutasiId ||
      linkedRefs.has(`pengeluaran:${p.id}`) ||
      linkedRefs.has(pCode) ||
      (p.no && linkedRefs.has(String(p.no).toLowerCase().trim()))
    ) {
      return;
    }

    const cand = findBestOpenMutasiForTxn('pengeluaran', p.id, 'DB');
    unlinkedOperationalTxns.push({
      id: `unlinked-exp-${p.id}`,
      sourceType: 'pengeluaran',
      sourceId: p.id,
      kode: `No. ${p.no} - ${p.keterangan || p.kebutuhan}`,
      dbCr: 'DB',
      nominal,
      dateStr: p.tanggal || '-',
      title: p.kebutuhan || p.dikeluarkan || 'Pengeluaran',
      subtitle: `${p.divisi} · ${p.posKeluar || p.keterangan || '-'}`,
      bestMutasiCandidate: cand.mutasi,
      candidateScore: cand.score,
      candidateReasons: cand.reasons,
    });
  });

  // Sort unlinked operational txns with candidate matches first
  unlinkedOperationalTxns.sort(
    (a, b) => b.candidateScore - a.candidateScore || b.nominal - a.nominal
  );
  const unlinkedWithCandidateCount = unlinkedOperationalTxns.filter(
    (u) => Boolean(u.bestMutasiCandidate)
  ).length;

  // 5. Journal Integrity Audit
  const journalEntries =
    params.journalEntries ??
    generateJournalsFromMutasi(
      mutasiItems,
      pengeluaranList,
      loadReversalJournals(),
      coaList,
      salurOrders,
      donasiOrders,
      [],
      [],
      [],
      [],
      transaksiAjarList
    );

  const balanceStats = verifyAllJournalsBalanced(journalEntries);
  const journalIssues: JournalIntegrityIssueItem[] = [];

  journalEntries.forEach((entry) => {
    if (entry.isReversed) return;

    const sumD = entry.totalDebet ?? entry.lines.reduce((s, l) => s + (l.nominalDebet || 0), 0);
    const sumK = entry.totalKredit ?? entry.lines.reduce((s, l) => s + (l.nominalKredit || 0), 0);
    if (Math.abs(sumD - sumK) >= 0.01 || entry.isBalanced === false) {
      journalIssues.push({
        entry,
        issueType: 'unbalanced',
        severity: 'kritis',
        reason: `Selisih Debet-Kredit sebesar Rp ${Math.abs(sumD - sumK).toLocaleString('id-ID')}`,
      });
    }

    if (entry.statusPersetujuan === 'Menunggu Persetujuan' || entry.statusPersetujuan === 'Draft') {
      journalIssues.push({
        entry,
        issueType: 'pending_approval',
        severity: 'tinjau',
        reason: `Status masih ${entry.statusPersetujuan} karena mutasi belum tertaut / menggunakan akun sementara`,
      });
    }

    const mutasiForEntry = entry.mutasiId
      ? mutasiItems.find((m) => m.id === entry.mutasiId)
      : undefined;
    const isGenuineBankFee = Boolean(
      mutasiForEntry?.linkedTransactions?.some((l) => l.sourceType === 'fee')
    );

    const fallbackLine = entry.lines.find((l) => {
      const codeKr = l.kodeAkunKr || '';
      const codeDb = l.kodeAkunDb || '';
      if (['40999', '49999'].includes(codeKr)) return true;
      if (codeDb === '69999' && !isGenuineBankFee) return true;
      return false;
    });

    if (fallbackLine) {
      const fallbackCode = fallbackLine.kodeAkunKr || fallbackLine.kodeAkunDb || '';
      const sug = suggestBetterCoaForJournal(entry, coaList);
      journalIssues.push({
        entry,
        issueType: 'fallback_coa',
        severity: 'tinjau',
        fallbackCode,
        fallbackLineName: fallbackLine.namaAkun,
        reason: `Menggunakan akun penampungan/fallback (${fallbackCode} · ${fallbackLine.namaAkun})`,
        suggestedCoaCode: sug?.code,
        suggestedCoaName: sug?.name,
        suggestionReason: sug?.reason,
      });
    }
  });

  const unbalancedCount = journalIssues.filter((i) => i.issueType === 'unbalanced').length;
  const pendingApprovalCount = journalIssues.filter(
    (i) => i.issueType === 'pending_approval'
  ).length;
  const fallbackCoaCount = journalIssues.filter(
    (i) => i.issueType === 'fallback_coa'
  ).length;

  // 6. Pos Keuangan vs Mutasi Drift Check
  const totalMutasiCr = mutasiItems
    .filter((m) => m.type === 'CR')
    .reduce((s, m) => s + (m.amount || 0), 0);
  const totalMutasiDb = mutasiItems
    .filter((m) => m.type === 'DB')
    .reduce((s, m) => s + (m.amount || 0), 0);
  const totalPosMasuk = posKeuanganList.reduce((s, p) => s + (p.totalMasuk || 0), 0);
  const totalPosKeluar = posKeuanganList.reduce((s, p) => s + (p.totalKeluar || 0), 0);
  const crDriftAmount = posKeuanganList.length > 0 ? totalMutasiCr - totalPosMasuk : 0;
  const dbDriftAmount = posKeuanganList.length > 0 ? totalMutasiDb - totalPosKeluar : 0;
  const hasDrift =
    posKeuanganList.length > 0 &&
    (Math.abs(crDriftAmount) > 1000 || Math.abs(dbDriftAmount) > 1000);

  const totalActionableIssues =
    autoMatchReadyRows.length +
    partialDiscrepancyItems.length +
    duplicateLinkItems.length +
    unlinkedOperationalTxns.length +
    unbalancedCount +
    pendingApprovalCount +
    fallbackCoaCount;

  return {
    reconciliationDigest,
    autoMatchReadyRows,
    partialDiscrepancyItems,
    likelyBankFeeCount,
    duplicateLinkItems,
    unlinkedOperationalTxns,
    unlinkedWithCandidateCount,
    journalEntries,
    balanceStats,
    journalIssues,
    unbalancedCount,
    pendingApprovalCount,
    fallbackCoaCount,
    posDrift: {
      totalMutasiCr,
      totalMutasiDb,
      netMutasi: totalMutasiCr - totalMutasiDb,
      totalPosMasuk,
      totalPosKeluar,
      netPos: totalPosMasuk - totalPosKeluar,
      crDriftAmount,
      dbDriftAmount,
      hasDrift,
    },
    totalActionableIssues,
  };
}

export function buildAutoMatchBatchUpdates(
  mutasiItems: MutasiItem[],
  readyRows: ReconciliationAnalyzedRow[]
): { updatedMutasiItems: MutasiItem[]; matchedCount: number } {
  if (readyRows.length === 0) {
    return { updatedMutasiItems: mutasiItems, matchedCount: 0 };
  }

  const usedKeys = new Set<string>();
  mutasiItems.forEach((m) => {
    (m.linkedTransactions || []).forEach((l) => {
      if (l.sourceType && l.sourceId) usedKeys.add(`${l.sourceType}:${l.sourceId}`);
      if (l.kode) usedKeys.add(l.kode.toLowerCase().trim());
    });
  });

  const addByMutasiId = new Map<string, MutasiLinkedTransaction>();
  for (const row of readyRows) {
    const sug = row.topSuggestion;
    if (!sug || sug.score < 80 || sug.alreadyLinkedElsewhere) continue;
    const key = `${sug.sourceType}:${sug.sourceId}`;
    const codeKey = sug.kode.toLowerCase().trim();
    if (usedKeys.has(key) || usedKeys.has(codeKey)) continue;
    usedKeys.add(key);
    usedKeys.add(codeKey);
    addByMutasiId.set(row.mutasi.id, buildLinkedTransactionFromSuggestion(sug));
  }

  if (addByMutasiId.size === 0) {
    return { updatedMutasiItems: mutasiItems, matchedCount: 0 };
  }

  const updatedMutasiItems = mutasiItems.map((m) => {
    const toAdd = addByMutasiId.get(m.id);
    if (!toAdd) return m;
    return {
      ...m,
      linkedTransactions: [...(m.linkedTransactions || []), toAdd],
    };
  });

  return { updatedMutasiItems, matchedCount: addByMutasiId.size };
}
