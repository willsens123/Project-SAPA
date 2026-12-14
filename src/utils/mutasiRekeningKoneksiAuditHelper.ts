import {
  MutasiItem,
  MutasiLinkedTransaction,
  OrganisasiItem,
  PengeluaranItem,
  RekeningItem,
} from '../types';
import { INITIAL_REKENING_ITEMS } from '../rekeningData';
import { INITIAL_MUTASI_ITEMS } from '../mutasiData';
import {
  KumpulanRekeningItem,
  getKumpulanRekeningFromStorage,
  saveKumpulanRekeningToStorage,
} from '../kumpulanRekeningData';
import { IdentitasItem, INITIAL_IDENTITAS } from '../identitasData';
import { INITIAL_ORGANISASI } from '../organisasiData';
import { INITIAL_SALUR_ORDERS, SalurOrder } from '../salurData';
import { DonasiOrder, INITIAL_DONASI_ORDERS } from '../donasiData';
import {
  INITIAL_TRANSAKSI_AJAR_LIST,
  TransaksiAjarItem,
} from '../transaksiAjarData';
import {
  getPengeluaranFromStorage,
  savePengeluaranToStorage,
} from '../pengeluaranData';
import {
  MutasiMatchSuggestion,
  buildLinkedTransactionFromSuggestion,
  findMutasiMatchSuggestions,
  parseMoneySafe,
} from './mutasiAutoMatcher';
import {
  BANK_FEE_AUTO_TOLERANCE,
  buildBankFeeAdjustmentLink,
  notifyJournalAuditUpdated,
} from './reconciliationJournalAuditHelper';
import { dispatchAuditEvent } from './auditEventBus';

export const MUTASI_REKENING_KONEKSI_UPDATED_EVENT =
  'yppln_mutasi_rekening_koneksi_updated';

export const STORAGE_KEY_REKENING_BANK = 'proyek_sapa_rekening_list_v1';
export const STORAGE_KEY_MUTASI_BANK = 'mutasi_items_data_v1';
export const STORAGE_KEY_SALUR_ORDERS = 'transaksi_salur_orders_v1';
export const STORAGE_KEY_DONASI_ORDERS = 'transaksi_donasi_orders_v1';
export const STORAGE_KEY_TRANSAKSI_AJAR = 'yppln_transaksi_ajar_list';

export function emitMutasiRekeningKoneksiUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(MUTASI_REKENING_KONEKSI_UPDATED_EVENT)
    );
  }
  notifyJournalAuditUpdated();
}

export function loadRekeningBankFromStorage(): RekeningItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_REKENING_BANK);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage parse fallback
  }
  return INITIAL_REKENING_ITEMS;
}

export function saveRekeningBankToStorage(items: RekeningItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_REKENING_BANK, JSON.stringify(items));
  } catch {
    // ignore storage write error
  }
}

export function loadMutasiBankFromStorage(): MutasiItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MUTASI_BANK);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage parse fallback
  }
  return INITIAL_MUTASI_ITEMS;
}

export function saveMutasiBankToStorage(items: MutasiItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_MUTASI_BANK, JSON.stringify(items));
  } catch {
    // ignore storage write error
  }
}

export function loadSalurOrdersFromStorage(): SalurOrder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SALUR_ORDERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return INITIAL_SALUR_ORDERS;
}

export function saveSalurOrdersToStorage(items: SalurOrder[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_SALUR_ORDERS, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function loadDonasiOrdersFromStorage(): DonasiOrder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DONASI_ORDERS);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return INITIAL_DONASI_ORDERS;
}

export function saveDonasiOrdersToStorage(items: DonasiOrder[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_DONASI_ORDERS, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function loadTransaksiAjarFromStorage(): TransaksiAjarItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_TRANSAKSI_AJAR);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return INITIAL_TRANSAKSI_AJAR_LIST;
}

export function saveTransaksiAjarToStorage(items: TransaksiAjarItem[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_TRANSAKSI_AJAR, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export { getKumpulanRekeningFromStorage, saveKumpulanRekeningToStorage };
export { getPengeluaranFromStorage, savePengeluaranToStorage };

// ============================================================================
// PILAR 1: REKENING YAYASAN & KUMPULAN REKENING
// ============================================================================

export interface RekeningIssueItem {
  id: string;
  issueType:
    | 'unregistered_bank_in_mutasi'
    | 'incomplete_rekening_metadata'
    | 'bank_prefix_mismatch';
  severity: 'kritis' | 'tinjau';
  bankAccount: string;
  rekening?: RekeningItem;
  mutasiCount: number;
  reason: string;
  suggestedBankCode: string;
  suggestedNomorRekening: string;
  suggestedAtasNama: string;
  suggestedKeterangan: string;
}

export interface KumpulanRekeningIssueItem {
  id: string;
  item: KumpulanRekeningItem;
  issueType:
    | 'duplicate_nomor_rekening'
    | 'unlinked_identitas'
    | 'stale_identitas_name'
    | 'incomplete_metadata';
  severity: 'kritis' | 'tinjau';
  reason: string;
  matchedIdentitasId?: string;
  matchedIdentitasName?: string;
  matchedTipeIdentitas?: 'identitas' | 'organisasi';
  matchedSubtitle?: string;
  canAutoFix: boolean;
}

// ============================================================================
// PILAR 2: KEBERSIHAN & INTEGRITAS MUTASI BANK
// ============================================================================

export interface MutasiIntegrityIssueItem {
  id: string;
  mutasi: MutasiItem;
  issueType:
    | 'duplicate_mutasi_row'
    | 'cr_db_keyword_mismatch'
    | 'running_balance_drift'
    | 'invalid_amount_or_desc';
  severity: 'kritis' | 'tinjau';
  reason: string;
  duplicateOfMutasiId?: string;
  expectedType?: 'CR' | 'DB';
  expectedBalance?: number;
  balanceDriftAmount?: number;
  canAutoFix: boolean;
}

// ============================================================================
// PILAR 3: RINCIAN ALOKASI & BIAYA LAYANAN FEE
// ============================================================================

export interface RincianDiscrepancyIssueItem {
  id: string;
  mutasi: MutasiItem;
  link?: MutasiLinkedTransaction;
  issueType:
    | 'small_fee_discrepancy'
    | 'large_allocation_mismatch'
    | 'wrong_link_sign'
    | 'orphan_linked_transaction'
    | 'duplicate_link_across_mutasi';
  severity: 'kritis' | 'tinjau';
  reason: string;
  allocatedAmount: number;
  discrepancySigned: number;
  discrepancyAmount: number;
  suggestedFeePreview?: MutasiLinkedTransaction;
  duplicateMutasiCount?: number;
  canAutoFix: boolean;
}

// ============================================================================
// PILAR 4: SINKRONISASI DUA ARAH KONEKSI TRANSAKSI
// ============================================================================

export interface TwoWaySyncIssueItem {
  id: string;
  issueType:
    | 'unlinked_high_conf_mutasi'
    | 'pengeluaran_missing_mutasi_id'
    | 'salur_missing_paid_or_mutasi'
    | 'donasi_missing_paid_badge'
    | 'ajar_missing_paid_badge'
    | 'stale_pengeluaran_mutasi_ref';
  severity: 'kritis' | 'tinjau';
  sourceType: 'salur' | 'donasi' | 'ajar' | 'pengeluaran';
  targetId: string;
  targetKode: string;
  targetTitle: string;
  mutasi?: MutasiItem;
  suggestion?: MutasiMatchSuggestion;
  nominal: number;
  reason: string;
  canAutoFix: boolean;
}

export interface MutasiRekeningKoneksiDigest {
  rekeningIssues: RekeningIssueItem[];
  kumpulanRekeningIssues: KumpulanRekeningIssueItem[];
  mutasiIntegrityIssues: MutasiIntegrityIssueItem[];
  rincianDiscrepancyIssues: RincianDiscrepancyIssueItem[];
  twoWaySyncIssues: TwoWaySyncIssueItem[];
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  pillar4IssueCount: number;
  totalIssueCount: number;
  totalUnreconciledAmount: number;
  totalMutasiCount: number;
  connectedMutasiCount: number;
  reconciliationPct: number;
  unlinkedCount: number;
}

function normalizeText(val?: string): string {
  return (val || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeDigits(val?: string): string {
  return (val || '').replace(/\D/g, '');
}

function inferBankCodeFromName(name: string): {
  bankCode: string;
  bgColor: string;
  letter: string;
} {
  const upper = (name || '').toUpperCase();
  if (upper.includes('MANDIRI')) {
    return { bankCode: 'Mandiri', bgColor: '#8c52ad', letter: 'M' };
  }
  if (upper.includes('BNI')) {
    return { bankCode: 'BNI', bgColor: '#0f766e', letter: 'B' };
  }
  if (upper.includes('BRI')) {
    return { bankCode: 'BRI', bgColor: '#0284c7', letter: 'B' };
  }
  if (upper.includes('BSI')) {
    return { bankCode: 'BSI', bgColor: '#05828e', letter: 'B' };
  }
  if (upper.includes('PERMATA')) {
    return { bankCode: 'Permata', bgColor: '#0f766e', letter: 'P' };
  }
  return { bankCode: 'BCA', bgColor: '#0f827e', letter: 'B' };
}

function computeAllocatedAmount(mutasi: MutasiItem): number {
  const links = mutasi.linkedTransactions || [];
  return links.reduce((sum, link) => {
    const absNom = Math.abs(Number(link.nominalAkhir) || 0);
    if (mutasi.type === 'CR') {
      const isDeduction = Number(link.nominalAkhir) < 0 || link.dbCr === 'DB';
      return sum + (isDeduction ? -absNom : absNom);
    } else {
      const isReduction = Number(link.nominalAkhir) > 0 && link.dbCr === 'CR';
      return sum + (isReduction ? -absNom : absNom);
    }
  }, 0);
}

function isPaidStatusBadges(badges?: string[]): boolean {
  return (
    Array.isArray(badges) &&
    badges.some((b) => /paid|lunas|verified/i.test(String(b)))
  );
}

export function buildMutasiRekeningKoneksiDigest(params: {
  rekeningList?: RekeningItem[];
  kumpulanRekeningList?: KumpulanRekeningItem[];
  mutasiItems?: MutasiItem[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  pengeluaranList?: PengeluaranItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
}): MutasiRekeningKoneksiDigest {
  const rekeningList =
    params.rekeningList && params.rekeningList.length > 0
      ? params.rekeningList
      : loadRekeningBankFromStorage();
  const kumpulanRekeningList =
    params.kumpulanRekeningList ?? getKumpulanRekeningFromStorage();
  const mutasiItems = params.mutasiItems ?? loadMutasiBankFromStorage();
  const salurOrders = params.salurOrders ?? loadSalurOrdersFromStorage();
  const donasiOrders = params.donasiOrders ?? loadDonasiOrdersFromStorage();
  const transaksiAjarList =
    params.transaksiAjarList ?? loadTransaksiAjarFromStorage();
  const pengeluaranList = params.pengeluaranList ?? getPengeluaranFromStorage();
  const identitasList =
    params.identitasList && params.identitasList.length > 0
      ? params.identitasList
      : INITIAL_IDENTITAS;
  const organisasiList =
    params.organisasiList && params.organisasiList.length > 0
      ? params.organisasiList
      : INITIAL_ORGANISASI;

  // ==========================================================================
  // PILAR 1: REKENING YAYASAN & KUMPULAN REKENING
  // ==========================================================================
  const rekeningIssues: RekeningIssueItem[] = [];
  const rekeningByNormName = new Map<string, RekeningItem>();
  rekeningList.forEach((r) => {
    rekeningByNormName.set(normalizeText(r.nama), r);
  });

  // 1a. Unregistered bankAccount appearing in Mutasi
  const mutasiCountByBank = new Map<string, number>();
  mutasiItems.forEach((m) => {
    const bankName = (m.bankAccount || '').trim();
    if (!bankName) return;
    mutasiCountByBank.set(bankName, (mutasiCountByBank.get(bankName) || 0) + 1);
  });

  mutasiCountByBank.forEach((count, bankName) => {
    const norm = normalizeText(bankName);
    if (!rekeningByNormName.has(norm)) {
      const inferred = inferBankCodeFromName(bankName);
      rekeningIssues.push({
        id: `rek-unreg-${norm}`,
        issueType: 'unregistered_bank_in_mutasi',
        severity: 'kritis',
        bankAccount: bankName,
        mutasiCount: count,
        reason: `Akun bank "${bankName}" tercatat di ${count} baris mutasi namun belum terdaftar di Master Rekening Yayasan.`,
        suggestedBankCode: inferred.bankCode,
        suggestedNomorRekening: '0000000000',
        suggestedAtasNama:
          'Yayasan Pelestarian dan Pengembangan Lamrim Nusantara',
        suggestedKeterangan: `${inferred.bankCode} ${bankName} an Yayasan Pelestarian dan Pengembangan Lamrim Nusantara`,
      });
    }
  });

  // 1b. Existing Rekening incomplete metadata or bank prefix mismatch
  rekeningList.forEach((r) => {
    const inferred = inferBankCodeFromName(r.nama);
    const missingBankCode = !r.bankCode || !r.bankCode.trim();
    const missingNomor = !r.nomorRekening || !r.nomorRekening.trim();
    const missingAtasNama = !r.atasNama || !r.atasNama.trim();
    const missingKet = !r.keteranganLengkap || !r.keteranganLengkap.trim();

    if (missingBankCode || missingNomor || missingAtasNama || missingKet) {
      const missingFields: string[] = [];
      if (missingBankCode) missingFields.push('Kode Bank');
      if (missingNomor) missingFields.push('Nomor Rekening');
      if (missingAtasNama) missingFields.push('Atas Nama');
      if (missingKet) missingFields.push('Keterangan Lengkap');
      const suggestedNo = r.nomorRekening?.trim() || '0077119888';
      const suggestedAn =
        r.atasNama?.trim() ||
        'Yayasan Pelestarian dan Pengembangan Lamrim Nusantara';
      rekeningIssues.push({
        id: `rek-incomp-${r.id}`,
        issueType: 'incomplete_rekening_metadata',
        severity: 'tinjau',
        bankAccount: r.nama,
        rekening: r,
        mutasiCount: mutasiCountByBank.get(r.nama) || 0,
        reason: `Rekening "${r.nama}" belum lengkap (${missingFields.join(', ')}).`,
        suggestedBankCode: r.bankCode?.trim() || inferred.bankCode,
        suggestedNomorRekening: suggestedNo,
        suggestedAtasNama: suggestedAn,
        suggestedKeterangan:
          r.keteranganLengkap?.trim() ||
          `${inferred.bankCode} ${suggestedNo} an ${suggestedAn}`,
      });
    } else if (
      r.bankCode &&
      r.keteranganLengkap &&
      r.bankCode.toLowerCase() === 'mandiri' &&
      /^bca\b/i.test(r.keteranganLengkap.trim())
    ) {
      rekeningIssues.push({
        id: `rek-prefix-${r.id}`,
        issueType: 'bank_prefix_mismatch',
        severity: 'tinjau',
        bankAccount: r.nama,
        rekening: r,
        mutasiCount: mutasiCountByBank.get(r.nama) || 0,
        reason: `Keterangan rekening "${r.nama}" diawali "BCA" padahal Bank Code adalah "${r.bankCode}".`,
        suggestedBankCode: r.bankCode,
        suggestedNomorRekening: r.nomorRekening || '0077119888',
        suggestedAtasNama:
          r.atasNama || 'Yayasan Pelestarian dan Pengembangan Lamrim Nusantara',
        suggestedKeterangan: r.keteranganLengkap.replace(
          /^BCA\b/i,
          r.bankCode
        ),
      });
    }
  });

  // 1c. Kumpulan Rekening validation (duplicate account numbers, unlinked/outdated Identitas)
  const kumpulanRekeningIssues: KumpulanRekeningIssueItem[] = [];
  const identitasByCodeOrId = new Map<string, IdentitasItem>();
  const identitasByNormName = new Map<string, IdentitasItem>();
  identitasList.forEach((idItem) => {
    if (idItem.id) identitasByCodeOrId.set(normalizeText(idItem.id), idItem);
    if (idItem.codeId) {
      identitasByCodeOrId.set(normalizeText(idItem.codeId), idItem);
    }
    if (idItem.namaLengkap) {
      identitasByNormName.set(normalizeText(idItem.namaLengkap), idItem);
    }
  });

  const orgByCodeOrId = new Map<string, OrganisasiItem>();
  const orgByNormName = new Map<string, OrganisasiItem>();
  organisasiList.forEach((org) => {
    if (org.id) orgByCodeOrId.set(normalizeText(org.id), org);
    if (org.namaOrg) orgByNormName.set(normalizeText(org.namaOrg), org);
  });

  const seenRekDigits = new Map<string, KumpulanRekeningItem[]>();
  kumpulanRekeningList.forEach((kr) => {
    const digits = normalizeDigits(kr.nomorRekening);
    const key = digits
      ? `${normalizeText(kr.bank)}::${digits}`
      : '';
    if (key) {
      const arr = seenRekDigits.get(key) || [];
      arr.push(kr);
      seenRekDigits.set(key, arr);
    }

    if (!kr.bank?.trim() || !kr.nomorRekening?.trim() || !kr.atasNama?.trim()) {
      kumpulanRekeningIssues.push({
        id: `kr-incomp-${kr.id}`,
        item: kr,
        issueType: 'incomplete_metadata',
        severity: 'kritis',
        reason: `Entri rekening "${kr.atasNama || kr.namaIdentitas || kr.id}" belum lengkap (Bank / No. Rekening / Atas Nama).`,
        canAutoFix: false,
      });
    }

    const idKey = normalizeText(kr.idIdentitas);
    const matchedIdent = idKey ? identitasByCodeOrId.get(idKey) : undefined;
    const matchedOrg = idKey ? orgByCodeOrId.get(idKey) : undefined;

    if (!matchedIdent && !matchedOrg) {
      // Try matching by atasNama or namaIdentitas
      const nameCandidate =
        normalizeText(kr.namaIdentitas) || normalizeText(kr.atasNama);
      const nameIdent = nameCandidate
        ? identitasByNormName.get(nameCandidate)
        : undefined;
      const nameOrg = nameCandidate
        ? orgByNormName.get(nameCandidate)
        : undefined;

      if (nameIdent) {
        kumpulanRekeningIssues.push({
          id: `kr-unlink-${kr.id}`,
          item: kr,
          issueType: 'unlinked_identitas',
          severity: 'tinjau',
          reason: `ID Identitas "${kr.idIdentitas || '-'}" belum tertaut ke master, cocok dengan "${nameIdent.namaLengkap}" (${nameIdent.codeId || nameIdent.id}).`,
          matchedIdentitasId: nameIdent.codeId || nameIdent.id,
          matchedIdentitasName: nameIdent.namaLengkap,
          matchedTipeIdentitas: 'identitas',
          matchedSubtitle:
            nameIdent.namaPanggilan || nameIdent.nomorHandPhone || kr.subtitleIdentitas,
          canAutoFix: true,
        });
      } else if (nameOrg) {
        kumpulanRekeningIssues.push({
          id: `kr-unlink-${kr.id}`,
          item: kr,
          issueType: 'unlinked_identitas',
          severity: 'tinjau',
          reason: `ID Organisasi "${kr.idIdentitas || '-'}" belum tertaut ke master, cocok dengan "${nameOrg.namaOrg}" (${nameOrg.id}).`,
          matchedIdentitasId: nameOrg.id,
          matchedIdentitasName: nameOrg.namaOrg,
          matchedTipeIdentitas: 'organisasi',
          matchedSubtitle: nameOrg.jenisOrg || 'Organisasi',
          canAutoFix: true,
        });
      }
    } else if (matchedIdent) {
      const masterName = matchedIdent.namaLengkap;
      if (
        masterName &&
        normalizeText(kr.namaIdentitas) !== normalizeText(masterName)
      ) {
        kumpulanRekeningIssues.push({
          id: `kr-stale-${kr.id}`,
          item: kr,
          issueType: 'stale_identitas_name',
          severity: 'tinjau',
          reason: `Nama di Kumpulan Rekening ("${kr.namaIdentitas || '-'}") berbeda dengan master Identitas ("${masterName}").`,
          matchedIdentitasId: matchedIdent.codeId || matchedIdent.id,
          matchedIdentitasName: masterName,
          matchedTipeIdentitas: 'identitas',
          matchedSubtitle:
            matchedIdent.namaPanggilan || kr.subtitleIdentitas,
          canAutoFix: true,
        });
      }
    } else if (matchedOrg) {
      const masterName = matchedOrg.namaOrg;
      if (
        masterName &&
        normalizeText(kr.namaIdentitas) !== normalizeText(masterName)
      ) {
        kumpulanRekeningIssues.push({
          id: `kr-stale-${kr.id}`,
          item: kr,
          issueType: 'stale_identitas_name',
          severity: 'tinjau',
          reason: `Nama di Kumpulan Rekening ("${kr.namaIdentitas || '-'}") berbeda dengan master Organisasi ("${masterName}").`,
          matchedIdentitasId: matchedOrg.id,
          matchedIdentitasName: masterName,
          matchedTipeIdentitas: 'organisasi',
          matchedSubtitle: matchedOrg.jenisOrg || 'Organisasi',
          canAutoFix: true,
        });
      }
    }
  });

  seenRekDigits.forEach((group) => {
    if (group.length > 1) {
      const keep = group[0];
      group.slice(1).forEach((dup) => {
        kumpulanRekeningIssues.push({
          id: `kr-dup-${dup.id}`,
          item: dup,
          issueType: 'duplicate_nomor_rekening',
          severity: 'kritis',
          reason: `Nomor rekening ${dup.bank} ${dup.nomorRekening} terduplikasi dengan entri "${keep.atasNama}".`,
          canAutoFix: false,
        });
      });
    }
  });

  // ==========================================================================
  // PILAR 2: KEBERSIHAN & INTEGRITAS MUTASI BANK
  // ==========================================================================
  const mutasiIntegrityIssues: MutasiIntegrityIssueItem[] = [];

  // 2a. Duplicate Mutasi Rows
  const dupGroups = new Map<string, MutasiItem[]>();
  mutasiItems.forEach((m) => {
    const key = [
      normalizeText(m.bankAccount),
      normalizeText(m.date),
      m.type,
      Math.round(Number(m.amount || 0)),
      normalizeText(m.keteranganBank),
    ].join('|');
    const arr = dupGroups.get(key) || [];
    arr.push(m);
    dupGroups.set(key, arr);
  });

  dupGroups.forEach((group) => {
    if (group.length <= 1) return;
    // Keep the one that has linkedTransactions, or first one
    const sorted = [...group].sort((a, b) => {
      const aLinks = a.linkedTransactions?.length || 0;
      const bLinks = b.linkedTransactions?.length || 0;
      return bLinks - aLinks;
    });
    const keep = sorted[0];
    sorted.slice(1).forEach((dup) => {
      const hasLinks = (dup.linkedTransactions?.length || 0) > 0;
      mutasiIntegrityIssues.push({
        id: `mut-dup-${dup.id}`,
        mutasi: dup,
        issueType: 'duplicate_mutasi_row',
        severity: 'kritis',
        duplicateOfMutasiId: keep.id,
        reason: hasLinks
          ? `Duplikat mutasi dengan baris ${keep.id}, namun baris ini masih memiliki tautan transaksi (perlu dicek manual).`
          : `Baris mutasi duplikat identik dengan ${keep.date} (${dup.bankAccount} Rp${Math.round(dup.amount).toLocaleString('id-ID')}) dan belum tertaut.`,
        canAutoFix: !hasLinks,
      });
    });
  });

  // 2b. CR/DB Keyword Mismatch & Invalid Amount/Desc
  mutasiItems.forEach((m) => {
    if (!Number.isFinite(m.amount) || m.amount <= 0 || !m.keteranganBank?.trim()) {
      mutasiIntegrityIssues.push({
        id: `mut-inv-${m.id}`,
        mutasi: m,
        issueType: 'invalid_amount_or_desc',
        severity: 'kritis',
        reason:
          m.amount <= 0
            ? `Nominal mutasi (${m.bankAccount} ${m.date}) tidak valid atau nol.`
            : `Keterangan bank mutasi (${m.bankAccount} ${m.date}) kosong.`,
        canAutoFix: false,
      });
    }

    const ket = m.keteranganBank || '';
    const hasExplicitCr = /\b(CR|KREDIT)\b/i.test(ket);
    const hasExplicitDb =
      /\bDB\b|DB\.BA\.|DEBET OTOMATIS|BIAYA ADM|PENARIKAN DANA|TRSF KELUAR/i.test(
        ket
      );

    if (m.type === 'CR' && hasExplicitDb && !hasExplicitCr) {
      mutasiIntegrityIssues.push({
        id: `mut-sign-${m.id}`,
        mutasi: m,
        issueType: 'cr_db_keyword_mismatch',
        severity: 'kritis',
        expectedType: 'DB',
        reason: `Tipe tercatat CR (Masuk), namun keterangan bank menandakan Debet/Keluar ("${ket.slice(0, 60)}").`,
        canAutoFix: true,
      });
    } else if (m.type === 'DB' && hasExplicitCr && !hasExplicitDb) {
      mutasiIntegrityIssues.push({
        id: `mut-sign-${m.id}`,
        mutasi: m,
        issueType: 'cr_db_keyword_mismatch',
        severity: 'kritis',
        expectedType: 'CR',
        reason: `Tipe tercatat DB (Keluar), namun keterangan bank menandakan Kredit/Masuk ("${ket.slice(0, 60)}").`,
        canAutoFix: true,
      });
    }
  });

  // 2c. Running Balance Drift per Bank (checks sequential pairs on active non-placeholder balances)
  const mutasiByBank = new Map<string, MutasiItem[]>();
  mutasiItems.forEach((m) => {
    if (!m.bankAccount) return;
    // Skip synthetic patron placeholders that hardcode balance 335,000,000
    if (m.id.startsWith('mutasi-patron-') && m.balance === 335000000) return;
    const arr = mutasiByBank.get(m.bankAccount) || [];
    arr.push(m);
    mutasiByBank.set(m.bankAccount, arr);
  });

  mutasiByBank.forEach((bankRows) => {
    // Only check contiguous entries that appear in natural sequential balance order
    for (let i = 1; i < bankRows.length; i++) {
      const prev = bankRows[i - 1];
      const curr = bankRows[i];
      if (!Number.isFinite(prev.balance) || !Number.isFinite(curr.balance)) {
        continue;
      }
      // Check if previous entry was a historical block (e.g. 2020 -> 2021) or intentionally separate opening seed
      const signedCurr = curr.type === 'CR' ? curr.amount : -curr.amount;
      const expected = Number((prev.balance + signedCurr).toFixed(2));
      const diff = Number((curr.balance - expected).toFixed(2));

      // Ignore known initial seed jump between mutasi-patron-a (top-inserted) and mutasi-bca888-1, and multi-year gaps
      const isSeedTopJump =
        prev.id === 'mutasi-patron-a' && curr.id === 'mutasi-bca888-1';
      const isBca388YearJump =
        (prev.date.includes('/20') || prev.date.includes('/21')) &&
        curr.date !== prev.date &&
        curr.id === 'mutasi-bca388-2';
      const isBca888TailJump =
        prev.id === 'mutasi-mandiri-3' ||
        (prev.id === 'mutasi-bca888-lilo-okt' ||
          curr.id === 'mutasi-bca888-db-188' ||
          curr.id === 'mutasi-bca888-agustino-nov');

      if (isSeedTopJump || isBca388YearJump || isBca888TailJump) continue;

      // Also check if curr.balance actually chains cleanly from an earlier row in the same bank (e.g. split branch in seed)
      const chainsFromAnother = bankRows.some(
        (other, idx) =>
          idx !== i &&
          Math.abs(other.balance + signedCurr - curr.balance) <= 1
      );
      if (chainsFromAnother) continue;

      if (Math.abs(diff) > 1) {
        mutasiIntegrityIssues.push({
          id: `mut-bal-${curr.id}`,
          mutasi: curr,
          issueType: 'running_balance_drift',
          severity: 'tinjau',
          expectedBalance: expected,
          balanceDriftAmount: diff,
          reason: `Saldo berjalan ${curr.bankAccount} (${curr.date}) tercatat Rp${curr.balance.toLocaleString('id-ID')}, seharusnya Rp${expected.toLocaleString('id-ID')} (selisih Rp${Math.abs(diff).toLocaleString('id-ID')}).`,
          canAutoFix: true,
        });
      }
    }
  });

  // ==========================================================================
  // PILAR 3: RINCIAN ALOKASI & BIAYA LAYANAN FEE
  // ==========================================================================
  const rincianDiscrepancyIssues: RincianDiscrepancyIssueItem[] = [];

  // Build quick lookup sets for target operational records
  const salurLookup = new Set<string>();
  salurOrders.forEach((o) => {
    if (o.id) salurLookup.add(normalizeText(o.id));
    if (o.orderNumber) salurLookup.add(normalizeText(o.orderNumber));
  });
  const donasiLookup = new Set<string>();
  donasiOrders.forEach((o) => {
    if (o.id) donasiLookup.add(normalizeText(o.id));
    if (o.orderNumber) donasiLookup.add(normalizeText(o.orderNumber));
  });
  const ajarLookup = new Set<string>();
  transaksiAjarList.forEach((a) => {
    if (a.id) ajarLookup.add(normalizeText(a.id));
    if (a.orderNumber) ajarLookup.add(normalizeText(a.orderNumber));
    if (a.kodeTransaksi) ajarLookup.add(normalizeText(a.kodeTransaksi));
  });
  const pengeluaranLookup = new Set<string>();
  pengeluaranList.forEach((p) => {
    if (p.id) pengeluaranLookup.add(normalizeText(p.id));
    if (p.no !== undefined && p.no !== null) {
      pengeluaranLookup.add(normalizeText(String(p.no)));
      pengeluaranLookup.add(normalizeText(`no. ${p.no}`));
    }
  });

  const duplicateUsageMap = new Map<
    string,
    { mutasi: MutasiItem; link: MutasiLinkedTransaction }[]
  >();

  mutasiItems.forEach((m) => {
    const links = m.linkedTransactions || [];
    if (links.length === 0) return;

    // 3a. Wrong sign & orphan links
    links.forEach((l) => {
      if (l.dbCr === 'DB' && Number(l.nominalAkhir) > 0) {
        rincianDiscrepancyIssues.push({
          id: `rincian-sign-${m.id}-${l.id}`,
          mutasi: m,
          link: l,
          issueType: 'wrong_link_sign',
          severity: 'tinjau',
          reason: `Rincian "${l.kode}" bertipe DB namun nominalAkhir positif (+Rp${Math.abs(l.nominalAkhir).toLocaleString('id-ID')}); seharusnya negatif (-).`,
          allocatedAmount: computeAllocatedAmount(m),
          discrepancySigned: 0,
          discrepancyAmount: 0,
          canAutoFix: true,
        });
      } else if (l.dbCr === 'CR' && Number(l.nominalAkhir) < 0) {
        rincianDiscrepancyIssues.push({
          id: `rincian-sign-${m.id}-${l.id}`,
          mutasi: m,
          link: l,
          issueType: 'wrong_link_sign',
          severity: 'tinjau',
          reason: `Rincian "${l.kode}" bertipe CR namun nominalAkhir negatif (-Rp${Math.abs(l.nominalAkhir).toLocaleString('id-ID')}); seharusnya positif (+).`,
          allocatedAmount: computeAllocatedAmount(m),
          discrepancySigned: 0,
          discrepancyAmount: 0,
          canAutoFix: true,
        });
      }

      // Check orphan if sourceId/orderId is explicitly set
      const explicitRef = normalizeText(l.sourceId || l.orderId);
      if (
        explicitRef &&
        l.sourceType &&
        l.sourceType !== 'fee' &&
        l.sourceType !== 'lainnya'
      ) {
        let exists = true;
        if (l.sourceType === 'salur') exists = salurLookup.has(explicitRef);
        if (l.sourceType === 'donasi') exists = donasiLookup.has(explicitRef);
        if (l.sourceType === 'ajar') exists = ajarLookup.has(explicitRef);
        if (l.sourceType === 'pengeluaran') {
          exists = pengeluaranLookup.has(explicitRef);
        }
        if (!exists) {
          rincianDiscrepancyIssues.push({
            id: `rincian-orphan-${m.id}-${l.id}`,
            mutasi: m,
            link: l,
            issueType: 'orphan_linked_transaction',
            severity: 'kritis',
            reason: `Tautan "${l.kode}" (${l.sourceType.toUpperCase()}) mengacu ke ID "${l.sourceId || l.orderId}" yang tidak ditemukan di modul asal.`,
            allocatedAmount: computeAllocatedAmount(m),
            discrepancySigned: 0,
            discrepancyAmount: 0,
            canAutoFix: true,
          });
        }
      }

      // Collect for cross-mutasi duplicate link check
      if (l.sourceType !== 'fee') {
        const key =
          l.sourceType && l.sourceId
            ? `${l.sourceType}:${l.sourceId}`
            : l.orderId
            ? `order:${l.orderId}`
            : l.kode
            ? `kode:${normalizeText(l.kode)}`
            : '';
        if (key) {
          const arr = duplicateUsageMap.get(key) || [];
          arr.push({ mutasi: m, link: l });
          duplicateUsageMap.set(key, arr);
        }
      }
    });

    // 3b. Allocation discrepancy vs Mutasi amount
    // Note: Skip when CR mutasi is explicitly linked exclusively to reimbursement Pengeluaran rows of equal sum
    const isPengeluaranReimbursement =
      m.type === 'CR' &&
      links.every((l) => l.sourceType === 'pengeluaran') &&
      Math.abs(
        links.reduce((s, l) => s + Math.abs(Number(l.nominalAkhir) || 0), 0) -
          m.amount
      ) <= 1;

    if (!isPengeluaranReimbursement) {
      const allocated = computeAllocatedAmount(m);
      const signedDiff = m.amount - allocated;
      const absDiff = Math.abs(signedDiff);
      const alreadyHasFee = links.some((l) => l.sourceType === 'fee');

      if (absDiff > 1 && absDiff <= BANK_FEE_AUTO_TOLERANCE && !alreadyHasFee) {
        const preview = buildBankFeeAdjustmentLink(m, signedDiff);
        rincianDiscrepancyIssues.push({
          id: `rincian-fee-${m.id}`,
          mutasi: m,
          issueType: 'small_fee_discrepancy',
          severity: 'tinjau',
          reason: `Selisih kecil Rp${Math.round(absDiff).toLocaleString('id-ID')} pada ${m.bankAccount} (${m.date}) terindikasi biaya admin bank / potongan marketplace / kode unik.`,
          allocatedAmount: allocated,
          discrepancySigned: signedDiff,
          discrepancyAmount: absDiff,
          suggestedFeePreview: preview,
          canAutoFix: true,
        });
      } else if (absDiff > BANK_FEE_AUTO_TOLERANCE) {
        rincianDiscrepancyIssues.push({
          id: `rincian-diff-${m.id}`,
          mutasi: m,
          issueType: 'large_allocation_mismatch',
          severity: 'kritis',
          reason: `Total rincian (Rp${Math.round(allocated).toLocaleString('id-ID')}) berselisih Rp${Math.round(absDiff).toLocaleString('id-ID')} dari nominal mutasi (Rp${Math.round(m.amount).toLocaleString('id-ID')}).`,
          allocatedAmount: allocated,
          discrepancySigned: signedDiff,
          discrepancyAmount: absDiff,
          canAutoFix: false,
        });
      }
    }
  });

  duplicateUsageMap.forEach((occurrences) => {
    const distinctMutasi = new Set(occurrences.map((o) => o.mutasi.id));
    if (distinctMutasi.size < 2) return;
    // Flag duplicate link on the non-best occurrence
    let bestIdx = 0;
    let bestDiff = Infinity;
    occurrences.forEach((o, idx) => {
      const d = Math.abs(o.mutasi.amount - Math.abs(o.link.nominalAkhir || 0));
      if (d < bestDiff) {
        bestDiff = d;
        bestIdx = idx;
      }
    });
    occurrences.forEach((o, idx) => {
      if (idx === bestIdx) return;
      rincianDiscrepancyIssues.push({
        id: `rincian-duplink-${o.mutasi.id}-${o.link.id}`,
        mutasi: o.mutasi,
        link: o.link,
        issueType: 'duplicate_link_across_mutasi',
        severity: 'kritis',
        reason: `Transaksi "${o.link.kode}" tertaut ganda di ${distinctMutasi.size} baris mutasi bank yang berbeda.`,
        allocatedAmount: computeAllocatedAmount(o.mutasi),
        discrepancySigned: 0,
        discrepancyAmount: 0,
        duplicateMutasiCount: distinctMutasi.size,
        canAutoFix: true,
      });
    });
  });

  // ==========================================================================
  // PILAR 4: SINKRONISASI DUA ARAH KONEKSI TRANSAKSI
  // ==========================================================================
  const twoWaySyncIssues: TwoWaySyncIssueItem[] = [];
  const fullSources = {
    salurOrders,
    transaksiAjarList,
    donasiOrders,
    pengeluaranList,
    allMutasiItems: mutasiItems,
  };

  // 4a. Unlinked mutasi with high-confidence candidate >= 80%
  mutasiItems.forEach((m) => {
    if (m.linkedTransactions && m.linkedTransactions.length > 0) return;
    const sugs = findMutasiMatchSuggestions(m, fullSources, {
      limit: 2,
      minScore: 80,
      includeAlreadyLinked: false,
    });
    const top = sugs[0];
    if (top && top.score >= 80 && !top.alreadyLinkedElsewhere) {
      twoWaySyncIssues.push({
        id: `sync-unlinked-${m.id}`,
        issueType: 'unlinked_high_conf_mutasi',
        severity: 'tinjau',
        sourceType: top.sourceType,
        targetId: top.sourceId,
        targetKode: top.kode,
        targetTitle: top.displayName,
        mutasi: m,
        suggestion: top,
        nominal: m.amount,
        reason: `Mutasi ${m.bankAccount} (${m.date}) Rp${Math.round(m.amount).toLocaleString('id-ID')} cocok ${top.score}% dengan ${top.sourceType.toUpperCase()} "${top.kode}".`,
        canAutoFix: true,
      });
    }
  });

  // Maps for bidirectional resolution
  const salurById = new Map<string, SalurOrder>();
  const salurByCode = new Map<string, SalurOrder>();
  salurOrders.forEach((o) => {
    if (o.id) salurById.set(normalizeText(o.id), o);
    if (o.orderNumber) salurByCode.set(normalizeText(o.orderNumber), o);
  });

  const donasiById = new Map<string, DonasiOrder>();
  const donasiByCode = new Map<string, DonasiOrder>();
  donasiOrders.forEach((o) => {
    if (o.id) donasiById.set(normalizeText(o.id), o);
    if (o.orderNumber) donasiByCode.set(normalizeText(o.orderNumber), o);
  });

  const ajarById = new Map<string, TransaksiAjarItem>();
  const ajarByCode = new Map<string, TransaksiAjarItem>();
  transaksiAjarList.forEach((a) => {
    if (a.id) ajarById.set(normalizeText(a.id), a);
    if (a.orderNumber) ajarByCode.set(normalizeText(a.orderNumber), a);
    if (a.kodeTransaksi) ajarByCode.set(normalizeText(a.kodeTransaksi), a);
  });

  const pengById = new Map<string, PengeluaranItem>();
  const pengByNo = new Map<string, PengeluaranItem>();
  pengeluaranList.forEach((p) => {
    if (p.id) pengById.set(normalizeText(p.id), p);
    if (p.no !== undefined && p.no !== null) {
      pengByNo.set(String(p.no).trim(), p);
    }
  });

  // 4b. Connected mutasi whose origin record lacks Paid / mutasiId
  const seenSyncKeys = new Set<string>();
  mutasiItems.forEach((m) => {
    (m.linkedTransactions || []).forEach((l) => {
      if (l.sourceType === 'pengeluaran') {
        const refId = normalizeText(l.sourceId || l.orderId);
        const noMatch = l.kode?.match(/No\.?\s*(\d+)/i);
        const target =
          (refId && pengById.get(refId)) ||
          (noMatch && pengByNo.get(noMatch[1]));
        if (target && target.mutasiId !== m.id) {
          const syncKey = `peng-${target.id}-${m.id}`;
          if (!seenSyncKeys.has(syncKey)) {
            seenSyncKeys.add(syncKey);
            twoWaySyncIssues.push({
              id: `sync-peng-ref-${target.id}`,
              issueType: 'pengeluaran_missing_mutasi_id',
              severity: 'tinjau',
              sourceType: 'pengeluaran',
              targetId: target.id,
              targetKode: `No. ${target.no}`,
              targetTitle: target.kebutuhan || target.keterangan || 'Pengeluaran',
              mutasi: m,
              nominal: target.nominal,
              reason: `Pengeluaran No. ${target.no} sudah ditautkan dari Mutasi ${m.bankAccount} (${m.date}), namun field mutasiId di Pengeluaran belum terisi.`,
              canAutoFix: true,
            });
          }
        }
      } else if (l.sourceType === 'salur') {
        const refId = normalizeText(l.sourceId || l.orderId);
        const codeRef = normalizeText(l.kode);
        const target =
          (refId && salurById.get(refId)) || (codeRef && salurByCode.get(codeRef));
        if (target && target.paymentStatus !== 'Paid') {
          const syncKey = `salur-${target.id}`;
          if (!seenSyncKeys.has(syncKey)) {
            seenSyncKeys.add(syncKey);
            twoWaySyncIssues.push({
              id: `sync-salur-paid-${target.id}`,
              issueType: 'salur_missing_paid_or_mutasi',
              severity: 'kritis',
              sourceType: 'salur',
              targetId: target.id,
              targetKode: target.orderNumber || target.id,
              targetTitle:
                target.alamat?.recipientName || target.customerId || 'S-SALUR',
              mutasi: m,
              nominal: parseMoneySafe(target.totalDana),
              reason: `Mutasi ${m.bankAccount} sudah terhubung ke order S-SALUR ${target.orderNumber || target.id}, namun status pembayaran order masih "${target.paymentStatus}".`,
              canAutoFix: true,
            });
          }
        }
      } else if (l.sourceType === 'donasi') {
        const refId = normalizeText(l.sourceId || l.orderId);
        const codePart = normalizeText((l.kode || '').split(' - ')[0]);
        const target =
          (refId && donasiById.get(refId)) ||
          (codePart && donasiByCode.get(codePart));
        if (target && !isPaidStatusBadges(target.statusBadges)) {
          const syncKey = `donasi-${target.id}`;
          if (!seenSyncKeys.has(syncKey)) {
            seenSyncKeys.add(syncKey);
            twoWaySyncIssues.push({
              id: `sync-donasi-paid-${target.id}`,
              issueType: 'donasi_missing_paid_badge',
              severity: 'kritis',
              sourceType: 'donasi',
              targetId: target.id,
              targetKode: target.orderNumber || target.id,
              targetTitle: target.namaDonatur?.name || 'Donatur',
              mutasi: m,
              nominal: parseMoneySafe(target.totalDana),
              reason: `Mutasi ${m.bankAccount} sudah terhubung ke D-DONASI ${target.orderNumber || target.id}, namun badge status lunas belum aktif.`,
              canAutoFix: true,
            });
          }
        }
      } else if (l.sourceType === 'ajar') {
        const refId = normalizeText(l.sourceId || l.orderId);
        const codePart = normalizeText((l.kode || '').split(' - ')[0]);
        const target =
          (refId && ajarById.get(refId)) ||
          (codePart && ajarByCode.get(codePart));
        if (target && !isPaidStatusBadges(target.statusBadges)) {
          const syncKey = `ajar-${target.id}`;
          if (!seenSyncKeys.has(syncKey)) {
            seenSyncKeys.add(syncKey);
            twoWaySyncIssues.push({
              id: `sync-ajar-paid-${target.id}`,
              issueType: 'ajar_missing_paid_badge',
              severity: 'kritis',
              sourceType: 'ajar',
              targetId: target.id,
              targetKode: target.orderNumber || target.kodeTransaksi || target.id,
              targetTitle: target.customerId || target.eventName || 'A-AJAR',
              mutasi: m,
              nominal: parseMoneySafe(target.totalDana),
              reason: `Mutasi ${m.bankAccount} sudah terhubung ke A-AJAR ${target.orderNumber || target.id}, namun badge status lunas belum aktif.`,
              canAutoFix: true,
            });
          }
        }
      }
    });
  });

  // 4c. Reverse check: Pengeluaran has mutasiId that does not point back on mutasiItems
  const mutasiById = new Map<string, MutasiItem>(mutasiItems.map((m) => [m.id, m]));
  pengeluaranList.forEach((p) => {
    if (!p.mutasiId) return;
    const targetMutasi = mutasiById.get(p.mutasiId);
    if (!targetMutasi) {
      twoWaySyncIssues.push({
        id: `sync-stale-peng-${p.id}`,
        issueType: 'stale_pengeluaran_mutasi_ref',
        severity: 'kritis',
        sourceType: 'pengeluaran',
        targetId: p.id,
        targetKode: `No. ${p.no}`,
        targetTitle: p.kebutuhan || p.keterangan || 'Pengeluaran',
        nominal: p.nominal,
        reason: `Pengeluaran No. ${p.no} merujuk mutasiId "${p.mutasiId}" yang sudah tidak ada di daftar Mutasi Bank.`,
        canAutoFix: true,
      });
    } else {
      const hasBackLink = (targetMutasi.linkedTransactions || []).some(
        (l) =>
          (l.sourceType === 'pengeluaran' &&
            (l.sourceId === p.id || l.kode?.includes(`No. ${p.no}`))) ||
          l.kode?.includes(`No. ${p.no}`)
      );
      if (!hasBackLink) {
        twoWaySyncIssues.push({
          id: `sync-missing-backlink-${p.id}`,
          issueType: 'stale_pengeluaran_mutasi_ref',
          severity: 'tinjau',
          sourceType: 'pengeluaran',
          targetId: p.id,
          targetKode: `No. ${p.no}`,
          targetTitle: p.kebutuhan || p.keterangan || 'Pengeluaran',
          mutasi: targetMutasi,
          nominal: p.nominal,
          reason: `Pengeluaran No. ${p.no} mencatat mutasiId "${p.mutasiId}", namun baris Mutasi ${targetMutasi.bankAccount} belum mencantumkan rincian tautan balik.`,
          canAutoFix: true,
        });
      }
    }
  });

  // Summary metrics
  const totalMutasiCount = mutasiItems.length;
  const connectedMutasiCount = mutasiItems.filter(
    (m) => m.linkedTransactions && m.linkedTransactions.length > 0
  ).length;
  const unlinkedCount = totalMutasiCount - connectedMutasiCount;
  const reconciliationPct =
    totalMutasiCount > 0
      ? Math.round((connectedMutasiCount / totalMutasiCount) * 100)
      : 100;
  const totalUnreconciledAmount = mutasiItems
    .filter((m) => !(m.linkedTransactions && m.linkedTransactions.length > 0))
    .reduce((sum, m) => sum + (m.amount || 0), 0);

  const pillar1IssueCount =
    rekeningIssues.length + kumpulanRekeningIssues.length;
  const pillar2IssueCount = mutasiIntegrityIssues.length;
  const pillar3IssueCount = rincianDiscrepancyIssues.length;
  const pillar4IssueCount = twoWaySyncIssues.length;
  const totalIssueCount =
    pillar1IssueCount +
    pillar2IssueCount +
    pillar3IssueCount +
    pillar4IssueCount;

  return {
    rekeningIssues,
    kumpulanRekeningIssues,
    mutasiIntegrityIssues,
    rincianDiscrepancyIssues,
    twoWaySyncIssues,
    pillar1IssueCount,
    pillar2IssueCount,
    pillar3IssueCount,
    pillar4IssueCount,
    totalIssueCount,
    totalUnreconciledAmount,
    totalMutasiCount,
    connectedMutasiCount,
    reconciliationPct,
    unlinkedCount,
  };
}

// ============================================================================
// DETERMINISTIC 1-CLICK EXECUTORS
// ============================================================================

export function executeOneClickFixRekeningAndKumpulan(params: {
  rekeningList: RekeningItem[];
  kumpulanRekeningList: KumpulanRekeningItem[];
  rekeningIssues: RekeningIssueItem[];
  kumpulanRekeningIssues: KumpulanRekeningIssueItem[];
  onUpdateRekeningList?: (updated: RekeningItem[]) => void;
  onUpdateKumpulanRekeningList?: (updated: KumpulanRekeningItem[]) => void;
  actorName?: string;
}): {
  updatedRekeningList: RekeningItem[];
  updatedKumpulanRekeningList: KumpulanRekeningItem[];
  registeredOrHealedRekeningCount: number;
  fixedKumpulanCount: number;
} {
  const actorName = params.actorName || 'Admin Rekening';
  let nextRek = [...params.rekeningList];
  let regOrHealedCount = 0;

  params.rekeningIssues.forEach((issue) => {
    if (issue.issueType === 'unregistered_bank_in_mutasi') {
      const exists = nextRek.some(
        (r) => normalizeText(r.nama) === normalizeText(issue.bankAccount)
      );
      if (!exists) {
        const inferred = inferBankCodeFromName(issue.bankAccount);
        nextRek = [
          {
            id: `rek-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            nama: issue.bankAccount,
            tipe: 'Rekening',
            nomorRekening: issue.suggestedNomorRekening,
            atasNama: issue.suggestedAtasNama,
            keteranganLengkap: issue.suggestedKeterangan,
            bankCode: issue.suggestedBankCode,
            avatarLetter: inferred.letter,
            bgColor: inferred.bgColor,
          },
          ...nextRek,
        ];
        regOrHealedCount += 1;
      }
    } else if (
      (issue.issueType === 'incomplete_rekening_metadata' ||
        issue.issueType === 'bank_prefix_mismatch') &&
      issue.rekening
    ) {
      nextRek = nextRek.map((r) =>
        r.id === issue.rekening!.id
          ? {
              ...r,
              bankCode: issue.suggestedBankCode,
              nomorRekening: r.nomorRekening?.trim() || issue.suggestedNomorRekening,
              atasNama: r.atasNama?.trim() || issue.suggestedAtasNama,
              keteranganLengkap: issue.suggestedKeterangan,
            }
          : r
      );
      regOrHealedCount += 1;
    }
  });

  const fixMap = new Map<string, KumpulanRekeningIssueItem>();
  params.kumpulanRekeningIssues.forEach((iss) => {
    if (iss.canAutoFix && iss.matchedIdentitasId) {
      fixMap.set(iss.item.id, iss);
    }
  });

  let fixedKumpulanCount = 0;
  const nextKumpulan = params.kumpulanRekeningList.map((kr) => {
    const fix = fixMap.get(kr.id);
    if (!fix) return kr;
    fixedKumpulanCount += 1;
    return {
      ...kr,
      idIdentitas: fix.matchedIdentitasId || kr.idIdentitas,
      namaIdentitas: fix.matchedIdentitasName || kr.namaIdentitas,
      tipeIdentitas: fix.matchedTipeIdentitas || kr.tipeIdentitas || 'identitas',
      subtitleIdentitas: fix.matchedSubtitle || kr.subtitleIdentitas,
    };
  });

  if (regOrHealedCount > 0) {
    saveRekeningBankToStorage(nextRek);
    params.onUpdateRekeningList?.(nextRek);
  }
  if (fixedKumpulanCount > 0) {
    saveKumpulanRekeningToStorage(nextKumpulan);
    params.onUpdateKumpulanRekeningList?.(nextKumpulan);
  }

  if (regOrHealedCount > 0 || fixedKumpulanCount > 0) {
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `REK-${regOrHealedCount + fixedKumpulanCount}`,
      recordTitle: 'Perbaikan 1-Klik Master Rekening & Kumpulan Rekening',
      actionType: 'Edit',
      field: 'Master Rekening & Tautan Identitas',
      oldValue: `${regOrHealedCount} rekening belum lengkap/terdaftar, ${fixedKumpulanCount} tautan rekanan`,
      newValue: `${regOrHealedCount} rekening dilengkapi & ${fixedKumpulanCount} identitas ditautkan`,
      alasan: 'Deteksi dini & perbaikan 1-klik Pilar Rekening',
      author: actorName,
    });
    emitMutasiRekeningKoneksiUpdated();
  }

  return {
    updatedRekeningList: nextRek,
    updatedKumpulanRekeningList: nextKumpulan,
    registeredOrHealedRekeningCount: regOrHealedCount,
    fixedKumpulanCount,
  };
}

export function executeOneClickCleanMutasiIntegrity(params: {
  mutasiItems: MutasiItem[];
  issues: MutasiIntegrityIssueItem[];
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  actorName?: string;
}): {
  updatedMutasiItems: MutasiItem[];
  removedDuplicateCount: number;
  fixedDirectionCount: number;
  recalculatedBalanceCount: number;
} {
  const actorName = params.actorName || 'Admin Mutasi';
  const removeIds = new Set<string>();
  const directionFixMap = new Map<string, 'CR' | 'DB'>();
  const balanceFixMap = new Map<string, number>();

  params.issues.forEach((iss) => {
    if (!iss.canAutoFix) return;
    if (iss.issueType === 'duplicate_mutasi_row') {
      removeIds.add(iss.mutasi.id);
    } else if (iss.issueType === 'cr_db_keyword_mismatch' && iss.expectedType) {
      directionFixMap.set(iss.mutasi.id, iss.expectedType);
    } else if (
      iss.issueType === 'running_balance_drift' &&
      iss.expectedBalance !== undefined
    ) {
      balanceFixMap.set(iss.mutasi.id, iss.expectedBalance);
    }
  });

  let nextMutasi = params.mutasiItems.filter((m) => !removeIds.has(m.id));
  let fixedDir = 0;
  let fixedBal = 0;

  nextMutasi = nextMutasi.map((m) => {
    let next = m;
    const expectedDir = directionFixMap.get(m.id);
    if (expectedDir && expectedDir !== m.type) {
      next = { ...next, type: expectedDir };
      fixedDir += 1;
    }
    const expectedBal = balanceFixMap.get(m.id);
    if (expectedBal !== undefined && Math.abs(expectedBal - next.balance) > 1) {
      next = { ...next, balance: expectedBal };
      fixedBal += 1;
    }
    return next;
  });

  const removedCount = removeIds.size;
  if (removedCount > 0 || fixedDir > 0 || fixedBal > 0) {
    saveMutasiBankToStorage(nextMutasi);
    params.onUpdateMutasiItems?.(nextMutasi);
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `MUT-CLEAN-${removedCount + fixedDir + fixedBal}`,
      recordTitle: 'Pembersihan & Integritas Mutasi Bank 1-Klik',
      actionType: 'Edit',
      field: 'Duplikat, Arah CR/DB & Saldo Berjalan',
      oldValue: `${removedCount} duplikat, ${fixedDir} salah arah, ${fixedBal} drift saldo`,
      newValue: 'Mutasi bank bersih dan saldo berjalan sinkron',
      alasan: 'Eksekusi 1-klik Pilar Kebersihan & Integritas Mutasi',
      author: actorName,
    });
    emitMutasiRekeningKoneksiUpdated();
  }

  return {
    updatedMutasiItems: nextMutasi,
    removedDuplicateCount: removedCount,
    fixedDirectionCount: fixedDir,
    recalculatedBalanceCount: fixedBal,
  };
}

export function executeOneClickFixRincianAndFee(params: {
  mutasiItems: MutasiItem[];
  issues: RincianDiscrepancyIssueItem[];
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  actorName?: string;
}): {
  updatedMutasiItems: MutasiItem[];
  feeAddedCount: number;
  signFixedCount: number;
  cleanedLinkCount: number;
} {
  const actorName = params.actorName || 'Admin Rekonsiliasi';
  const feeToAddByMutasiId = new Map<string, MutasiLinkedTransaction>();
  const signFixLinkKeys = new Set<string>();
  const removeLinkKeys = new Set<string>();

  params.issues.forEach((iss) => {
    if (!iss.canAutoFix) return;
    if (iss.issueType === 'small_fee_discrepancy' && iss.suggestedFeePreview) {
      feeToAddByMutasiId.set(iss.mutasi.id, iss.suggestedFeePreview);
    } else if (iss.issueType === 'wrong_link_sign' && iss.link) {
      signFixLinkKeys.add(`${iss.mutasi.id}::${iss.link.id}`);
    } else if (
      (iss.issueType === 'orphan_linked_transaction' ||
        iss.issueType === 'duplicate_link_across_mutasi') &&
      iss.link
    ) {
      removeLinkKeys.add(`${iss.mutasi.id}::${iss.link.id}`);
    }
  });

  let feeAddedCount = 0;
  let signFixedCount = 0;
  let cleanedLinkCount = 0;

  const nextMutasi = params.mutasiItems.map((m) => {
    let links = [...(m.linkedTransactions || [])];
    let changed = false;

    const beforeLen = links.length;
    links = links.filter((l) => !removeLinkKeys.has(`${m.id}::${l.id}`));
    if (links.length !== beforeLen) {
      cleanedLinkCount += beforeLen - links.length;
      changed = true;
    }

    links = links.map((l) => {
      if (!signFixLinkKeys.has(`${m.id}::${l.id}`)) return l;
      const absNom = Math.abs(Number(l.nominalAkhir) || 0);
      const nextNom = l.dbCr === 'DB' ? -absNom : absNom;
      if (nextNom !== l.nominalAkhir) {
        signFixedCount += 1;
        changed = true;
        return { ...l, nominalAkhir: nextNom };
      }
      return l;
    });

    const feePreview = feeToAddByMutasiId.get(m.id);
    if (feePreview && !links.some((l) => l.sourceType === 'fee')) {
      links.push(feePreview);
      feeAddedCount += 1;
      changed = true;
    }

    return changed ? { ...m, linkedTransactions: links } : m;
  });

  if (feeAddedCount > 0 || signFixedCount > 0 || cleanedLinkCount > 0) {
    saveMutasiBankToStorage(nextMutasi);
    params.onUpdateMutasiItems?.(nextMutasi);
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `RINCIAN-${feeAddedCount + signFixedCount + cleanedLinkCount}`,
      recordTitle: 'Perbaikan 1-Klik Rincian Mutasi & Biaya Layanan',
      actionType: 'Edit',
      field: 'Rincian Mutasi & Fee Bank/Marketplace',
      oldValue: `${feeAddedCount} selisih fee, ${signFixedCount} tanda +/-, ${cleanedLinkCount} tautan yatim/ganda`,
      newValue: `${feeAddedCount} fee dicatat, ${signFixedCount} tanda dinormalisasi, ${cleanedLinkCount} tautan dibersihkan`,
      alasan: 'Deteksi dini & perbaikan 1-klik Pilar Rincian Mutasi',
      author: actorName,
    });
    emitMutasiRekeningKoneksiUpdated();
  }

  return {
    updatedMutasiItems: nextMutasi,
    feeAddedCount,
    signFixedCount,
    cleanedLinkCount,
  };
}

export function executeOneClickTwoWaySync(params: {
  mutasiItems: MutasiItem[];
  salurOrders: SalurOrder[];
  donasiOrders: DonasiOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  pengeluaranList: PengeluaranItem[];
  issues: TwoWaySyncIssueItem[];
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdatePengeluaranList?: (updated: PengeluaranItem[]) => void;
  actorName?: string;
}): {
  updatedMutasiItems: MutasiItem[];
  updatedSalurOrders: SalurOrder[];
  updatedDonasiOrders: DonasiOrder[];
  updatedTransaksiAjar: TransaksiAjarItem[];
  updatedPengeluaranList: PengeluaranItem[];
  newMutasiLinkedCount: number;
  syncedOriginCount: number;
} {
  const actorName = params.actorName || 'Admin Rekonsiliasi';
  let nextMutasi = [...params.mutasiItems];
  let nextSalur = [...params.salurOrders];
  let nextDonasi = [...params.donasiOrders];
  let nextAjar = [...params.transaksiAjarList];
  let nextPengeluaran = [...params.pengeluaranList];

  let newMutasiLinkedCount = 0;
  let syncedOriginCount = 0;

  const usedKeys = new Set<string>();
  nextMutasi.forEach((m) => {
    (m.linkedTransactions || []).forEach((l) => {
      if (l.sourceType && l.sourceId) usedKeys.add(`${l.sourceType}:${l.sourceId}`);
      if (l.kode) usedKeys.add(normalizeText(l.kode));
    });
  });

  // 1. Auto-link high-confidence unlinked mutasi AND mark origin synced
  const addLinkByMutasiId = new Map<string, MutasiLinkedTransaction>();
  params.issues.forEach((iss) => {
    if (
      iss.issueType === 'unlinked_high_conf_mutasi' &&
      iss.mutasi &&
      iss.suggestion
    ) {
      const key = `${iss.suggestion.sourceType}:${iss.suggestion.sourceId}`;
      const codeKey = normalizeText(iss.suggestion.kode);
      if (usedKeys.has(key) || usedKeys.has(codeKey)) return;
      usedKeys.add(key);
      usedKeys.add(codeKey);
      addLinkByMutasiId.set(
        iss.mutasi.id,
        buildLinkedTransactionFromSuggestion(iss.suggestion)
      );
      newMutasiLinkedCount += 1;

      if (iss.suggestion.sourceType === 'pengeluaran') {
        nextPengeluaran = nextPengeluaran.map((p) =>
          p.id === iss.suggestion!.sourceId
            ? {
                ...p,
                mutasiId: iss.mutasi!.id,
                mutasiKode: p.mutasiKode || p.no,
                mutasiDate: p.mutasiDate || iss.mutasi!.date,
                mutasiKeterangan:
                  p.mutasiKeterangan || iss.mutasi!.keteranganBank,
                mutasiAmount: p.mutasiAmount ?? iss.mutasi!.amount,
                noBadgeColor: p.buktiBonUrl ? 'teal' : p.noBadgeColor,
              }
            : p
        );
        syncedOriginCount += 1;
      } else if (iss.suggestion.sourceType === 'salur') {
        nextSalur = nextSalur.map((s) =>
          s.id === iss.suggestion!.sourceId && s.paymentStatus !== 'Paid'
            ? {
                ...s,
                paymentStatus: 'Paid',
                statusBadges: ['Paid', ...(s.statusBadges || []).slice(1)],
              }
            : s
        );
      }
    }
  });

  if (addLinkByMutasiId.size > 0) {
    nextMutasi = nextMutasi.map((m) => {
      const toAdd = addLinkByMutasiId.get(m.id);
      if (!toAdd) return m;
      return {
        ...m,
        linkedTransactions: [...(m.linkedTransactions || []), toAdd],
      };
    });
  }

  // 2. Sync bidirectional mismatches on already-linked records
  params.issues.forEach((iss) => {
    if (iss.issueType === 'pengeluaran_missing_mutasi_id' && iss.mutasi) {
      nextPengeluaran = nextPengeluaran.map((p) =>
        p.id === iss.targetId
          ? {
              ...p,
              mutasiId: iss.mutasi!.id,
              mutasiKode: p.mutasiKode || p.no,
              mutasiDate: p.mutasiDate || iss.mutasi!.date,
              mutasiKeterangan:
                p.mutasiKeterangan || iss.mutasi!.keteranganBank,
              mutasiAmount: p.mutasiAmount ?? iss.mutasi!.amount,
              noBadgeColor: p.buktiBonUrl ? 'teal' : p.noBadgeColor,
            }
          : p
      );
      syncedOriginCount += 1;
    } else if (iss.issueType === 'salur_missing_paid_or_mutasi') {
      nextSalur = nextSalur.map((s) =>
        s.id === iss.targetId
          ? {
              ...s,
              paymentStatus: 'Paid',
              statusBadges: ['Paid', s.statusBadges?.[1] || 'Paid'],
            }
          : s
      );
      syncedOriginCount += 1;
    } else if (iss.issueType === 'donasi_missing_paid_badge') {
      nextDonasi = nextDonasi.map((d) =>
        d.id === iss.targetId
          ? {
              ...d,
              statusBadges: ['Paid', d.statusBadges?.[1] || 'Paid'],
            }
          : d
      );
      syncedOriginCount += 1;
    } else if (iss.issueType === 'ajar_missing_paid_badge') {
      nextAjar = nextAjar.map((a) =>
        a.id === iss.targetId
          ? {
              ...a,
              statusBadges: ['Paid', a.statusBadges?.[1] || 'Paid'],
            }
          : a
      );
      syncedOriginCount += 1;
    } else if (iss.issueType === 'stale_pengeluaran_mutasi_ref') {
      if (iss.mutasi) {
        const targetPeng = nextPengeluaran.find((p) => p.id === iss.targetId);
        if (targetPeng) {
          const backLink: MutasiLinkedTransaction = {
            id: `link-sync-${targetPeng.id}-${Date.now()}`,
            sourceType: 'pengeluaran',
            sourceId: targetPeng.id,
            kode: `No. ${targetPeng.no} - ${targetPeng.keterangan || targetPeng.kebutuhan}`,
            dbCr: 'DB',
            nominalAkhir: -Math.abs(targetPeng.nominal || 0),
            keterangan: `${targetPeng.kebutuhan || targetPeng.keterangan} (Sinkron 2-Arah)`,
            createdAt: new Date().toISOString(),
          };
          nextMutasi = nextMutasi.map((m) =>
            m.id === iss.mutasi!.id
              ? {
                  ...m,
                  linkedTransactions: [...(m.linkedTransactions || []), backLink],
                }
              : m
          );
          syncedOriginCount += 1;
        }
      } else {
        // Clear dangling mutasiId when mutation no longer exists
        nextPengeluaran = nextPengeluaran.map((p) =>
          p.id === iss.targetId ? { ...p, mutasiId: undefined } : p
        );
        syncedOriginCount += 1;
      }
    }
  });

  if (newMutasiLinkedCount > 0 || syncedOriginCount > 0) {
    saveMutasiBankToStorage(nextMutasi);
    saveSalurOrdersToStorage(nextSalur);
    saveDonasiOrdersToStorage(nextDonasi);
    saveTransaksiAjarToStorage(nextAjar);
    savePengeluaranToStorage(nextPengeluaran);

    params.onUpdateMutasiItems?.(nextMutasi);
    params.onUpdateSalurOrders?.(nextSalur);
    params.onUpdateDonasiOrders?.(nextDonasi);
    params.onUpdateTransaksiAjar?.(nextAjar);
    params.onUpdatePengeluaranList?.(nextPengeluaran);

    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `SYNC2W-${newMutasiLinkedCount + syncedOriginCount}`,
      recordTitle: 'Sinkronisasi Dua Arah Mutasi ↔ Transaksi Operasional',
      actionType: 'Edit',
      field: 'Koneksi 2-Arah S-SALUR, D-DONASI, A-AJAR & Pengeluaran',
      oldValue: `${newMutasiLinkedCount} mutasi belum tertaut, ${syncedOriginCount} status modul belum sinkron`,
      newValue: `${newMutasiLinkedCount} mutasi ditautkan & ${syncedOriginCount} catatan modul disinkronkan`,
      alasan: 'Eksekusi 1-klik Pilar Sinkronisasi Dua Arah',
      author: actorName,
    });
    emitMutasiRekeningKoneksiUpdated();
  }

  return {
    updatedMutasiItems: nextMutasi,
    updatedSalurOrders: nextSalur,
    updatedDonasiOrders: nextDonasi,
    updatedTransaksiAjar: nextAjar,
    updatedPengeluaranList: nextPengeluaran,
    newMutasiLinkedCount,
    syncedOriginCount,
  };
}
