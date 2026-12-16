import { CoaAccount } from '../accountingData';
import {
  ALL_DEFAULT_SALUR_ITEMS,
  SALUR_ITEMS_STORAGE_KEY,
  SalurOrder,
  SalurProduct,
  getStoredSalurProducts,
} from '../salurData';
import {
  COA_PENDAPATAN_LAIN_LAIN,
  COA_PENDAPATAN_LAIN_LAIN_NAMA,
  SALUR_COA_MAX_NUMBER,
  SALUR_COA_MIN_NUMBER,
  formatSalurCoaAccountName,
  getNextAvailableSalurCoaNumber,
  isBukuBerbayarSalur,
  isBukuTidakBerbayarSalur,
  syncAllSalurItemsWithCoa,
} from '../salurCoaHelper';
import {
  INITIAL_JENIS_ITEM_SALUR,
  INITIAL_JENIS_KATEGORI_ITEM_SALUR,
  INITIAL_KATEGORI_ITEM_SALUR,
  INITIAL_SUB_JENIS_ITEM_SALUR,
  JENIS_ITEM_SALUR_STORAGE_KEY,
  JENIS_KATEGORI_SALUR_STORAGE_KEY,
  KATEGORI_ITEM_SALUR_STORAGE_KEY,
  SUB_JENIS_ITEM_SALUR_STORAGE_KEY,
} from '../salurMasterData';
import {
  PosPemasukanGroup,
  initialPosPemasukanList,
} from '../posPemasukanData';
import {
  PosPemasukanSubJenisMapping,
  getPosPemasukanSubJenisFromStorage,
  savePosPemasukanSubJenisToStorage,
} from '../posPemasukanSubJenisData';
import {
  getStoredStokSalurItems,
  saveStoredStokSalurItems,
} from '../stokSalurData';
import {
  JenisItemSalurItem,
  JenisKategoriItemSalurItem,
  KategoriItemSalurItem,
  SubJenisItemSalurItem,
} from '../types';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import { dispatchAuditEvent } from './auditEventBus';

export const SALUR_MASTER_GOVERNANCE_UPDATED_EVENT =
  'yppln_salur_master_governance_updated';

export function emitSalurMasterGovernanceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SALUR_MASTER_GOVERNANCE_UPDATED_EVENT));
  }
}

export type SalurMasterPillar =
  | 'jenis_subjenis_pos'
  | 'kategori_taksonomi'
  | 'katalog_sku_berat'
  | 'coa_relasi_salur';

export type SalurMasterSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type SalurMasterIssueType =
  | 'subjenis_unmapped_pos'
  | 'subjenis_orphan_parent'
  | 'subjenis_or_jenis_kode_gap'
  | 'jenis_empty_children'
  | 'product_unregistered_subjenis'
  | 'jenis_kategori_punctuation_artifact'
  | 'jenis_kategori_empty_children'
  | 'kategori_orphan_parent'
  | 'kategori_missing_kode'
  | 'product_unregistered_kategori_tag'
  | 'product_duplicate_title_sku'
  | 'product_missing_subjenis_or_code'
  | 'product_missing_berat_or_divisi'
  | 'product_missing_metadata'
  | 'product_coa_collision'
  | 'product_missing_or_invalid_coa'
  | 'pos_mapping_stale_ref';

export interface SalurMasterGovernanceIssue {
  id: string;
  pillar: SalurMasterPillar;
  issueType: SalurMasterIssueType;
  severity: SalurMasterSeverity;
  title: string;
  description: string;
  recommendation: string;
  canAutoFix: boolean;
  targetId: string;
  targetLabel: string;
}

export interface SalurMasterGovernanceDigest {
  jenisSubJenisPosIssues: SalurMasterGovernanceIssue[];
  kategoriTaksonomiIssues: SalurMasterGovernanceIssue[];
  katalogSkuBeratIssues: SalurMasterGovernanceIssue[];
  coaRelasiIssues: SalurMasterGovernanceIssue[];
  allIssues: SalurMasterGovernanceIssue[];
  totalIssueCount: number;
  autoFixableCount: number;
  criticalCount: number;
  healthScorePct: number;
  subJenisCount: number;
  mappedSubJenisPosCount: number;
  registeredCategoryCount: number;
  catalogProductCount: number;
}

export function normalizeSalurTitleKey(title?: string): string {
  return (title || '')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201C\u201D`'"]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeLabelKey(label?: string): string {
  return (label || '')
    .toLowerCase()
    .replace(/[?!.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getJenisItemSalurFromStorage(): JenisItemSalurItem[] {
  try {
    const raw = localStorage.getItem(JENIS_ITEM_SALUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error('Failed to read jenis item salur', e);
  }
  return INITIAL_JENIS_ITEM_SALUR;
}

export function saveJenisItemSalurToStorage(items: JenisItemSalurItem[]): void {
  try {
    localStorage.setItem(
      JENIS_ITEM_SALUR_STORAGE_KEY,
      JSON.stringify(stripUndefinedForFirestore(items))
    );
  } catch (e) {
    console.error('Failed to save jenis item salur', e);
  }
}

export function getSubJenisItemSalurFromStorage(): SubJenisItemSalurItem[] {
  try {
    const raw = localStorage.getItem(SUB_JENIS_ITEM_SALUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error('Failed to read sub-jenis item salur', e);
  }
  return INITIAL_SUB_JENIS_ITEM_SALUR;
}

export function saveSubJenisItemSalurToStorage(
  items: SubJenisItemSalurItem[]
): void {
  try {
    localStorage.setItem(
      SUB_JENIS_ITEM_SALUR_STORAGE_KEY,
      JSON.stringify(stripUndefinedForFirestore(items))
    );
  } catch (e) {
    console.error('Failed to save sub-jenis item salur', e);
  }
}

export function getJenisKategoriSalurFromStorage(): JenisKategoriItemSalurItem[] {
  try {
    const raw = localStorage.getItem(JENIS_KATEGORI_SALUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error('Failed to read jenis kategori salur', e);
  }
  return INITIAL_JENIS_KATEGORI_ITEM_SALUR;
}

export function saveJenisKategoriSalurToStorage(
  items: JenisKategoriItemSalurItem[]
): void {
  try {
    localStorage.setItem(
      JENIS_KATEGORI_SALUR_STORAGE_KEY,
      JSON.stringify(stripUndefinedForFirestore(items))
    );
  } catch (e) {
    console.error('Failed to save jenis kategori salur', e);
  }
}

export function getKategoriItemSalurFromStorage(): KategoriItemSalurItem[] {
  try {
    const raw = localStorage.getItem(KATEGORI_ITEM_SALUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error('Failed to read kategori item salur', e);
  }
  return INITIAL_KATEGORI_ITEM_SALUR;
}

export function saveKategoriItemSalurToStorage(
  items: KategoriItemSalurItem[]
): void {
  try {
    localStorage.setItem(
      KATEGORI_ITEM_SALUR_STORAGE_KEY,
      JSON.stringify(stripUndefinedForFirestore(items))
    );
  } catch (e) {
    console.error('Failed to save kategori item salur', e);
  }
}

function saveSalurProductsToStorage(items: SalurProduct[]): void {
  try {
    localStorage.setItem(
      SALUR_ITEMS_STORAGE_KEY,
      JSON.stringify(stripUndefinedForFirestore(items))
    );
  } catch (e) {
    console.error('Failed to save salur products', e);
  }
}

export function inferSubJenisForSalurProduct(item: SalurProduct): string {
  if (item.subJenis && item.subJenis.trim()) return item.subJenis.trim();
  if (item.subJenisItem && item.subJenisItem.trim()) {
    return item.subJenisItem.trim();
  }
  const sub = (item.subtitle || '').toLowerCase();
  const cat = [item.category || '', ...(item.categories || [])]
    .join(' ')
    .toLowerCase();
  if (sub.includes('google') || cat.includes('digital')) return 'Google Books';
  if (sub.includes('t-shirt') || cat.includes('kaos')) return 'T-Shirt';
  if (sub.includes('note book') || cat.includes('alat tulis')) return 'Note Book';
  if (sub.includes('lain-lain non-yppln') || cat.includes('perlengkapan')) {
    return 'Lain-lain Non-YPPLN';
  }
  if (sub.includes('non-yppln')) return 'Buku Non-YPPLN';
  if (sub.includes('tidak berbayar') || (item.price || 0) <= 0) {
    return 'Buku Tidak Berbayar';
  }
  return 'Buku Berbayar';
}

function inferCodeForSalurProduct(item: SalurProduct): string {
  if (item.code && item.code.trim()) return item.code.trim();
  if (item.subtitle && item.subtitle.includes(',')) {
    const afterComma = item.subtitle.split(',').slice(1).join(',').trim();
    if (afterComma && afterComma.length <= 24) return afterComma;
  }
  const words = (item.title || 'ITEM')
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !['di', 'dan', 'ke', 'the'].includes(w.toLowerCase()));
  const initials = words
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
  const year = item.detailedInfo?.year || '2021';
  const prefix =
    inferSubJenisForSalurProduct(item).toLowerCase().includes('buku') ? 'B' : '';
  return `${prefix}${initials || 'SLR'} - ${year}`;
}

function inferWeightKgForSalurProduct(item: SalurProduct): number {
  const numeric = Number(item.berat);
  if (item.berat !== undefined && item.berat !== '' && !isNaN(numeric)) {
    return numeric;
  }
  const subJenis = inferSubJenisForSalurProduct(item).toLowerCase();
  if (subJenis.includes('google')) return 0;
  if (subJenis.includes('t-shirt')) return 0.25;
  if (subJenis.includes('note book')) return 0.3;
  if (subJenis.includes('lain')) return 0.2;
  return 0.4;
}

function makeShortKode(label: string, usedSet: Set<string>): string {
  const clean = label.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  let base = '';
  if (words.length >= 2) {
    base = words
      .slice(0, 3)
      .map((w) => w.charAt(0).toUpperCase())
      .join('');
  } else {
    base = clean.slice(0, 3).toUpperCase() || 'CAT';
  }
  let candidate = base;
  let counter = 2;
  while (usedSet.has(candidate.toLowerCase())) {
    candidate = `${base}${counter}`;
    counter++;
  }
  usedSet.add(candidate.toLowerCase());
  return candidate;
}

const DEFAULT_POS_FOR_SUBJENIS = (subJenisName: string): string => {
  const lower = subJenisName.toLowerCase();
  if (
    lower.includes('non-yppln') ||
    lower.includes('t-shirt') ||
    lower.includes('note') ||
    lower.includes('lain')
  ) {
    return 'Pemasukan Khusus Operasional';
  }
  return 'Pemasukan YPPLN';
};

export interface SalurMasterGovernanceInput {
  salurItems?: SalurProduct[];
  jenisItemList?: JenisItemSalurItem[];
  subJenisItemList?: SubJenisItemSalurItem[];
  jenisKategoriList?: JenisKategoriItemSalurItem[];
  kategoriItemList?: KategoriItemSalurItem[];
  posPemasukanList?: PosPemasukanGroup[];
  posPemasukanSubJenisList?: PosPemasukanSubJenisMapping[];
  coaList?: CoaAccount[];
}

export function buildSalurMasterGovernanceDigest(
  input: SalurMasterGovernanceInput
): SalurMasterGovernanceDigest {
  const salurItems =
    input.salurItems && input.salurItems.length > 0
      ? input.salurItems
      : getStoredSalurProducts();
  const jenisItemList =
    input.jenisItemList && input.jenisItemList.length > 0
      ? input.jenisItemList
      : getJenisItemSalurFromStorage();
  const subJenisItemList =
    input.subJenisItemList && input.subJenisItemList.length > 0
      ? input.subJenisItemList
      : getSubJenisItemSalurFromStorage();
  const jenisKategoriList =
    input.jenisKategoriList && input.jenisKategoriList.length > 0
      ? input.jenisKategoriList
      : getJenisKategoriSalurFromStorage();
  const kategoriItemList =
    input.kategoriItemList && input.kategoriItemList.length > 0
      ? input.kategoriItemList
      : getKategoriItemSalurFromStorage();
  const posPemasukanList =
    input.posPemasukanList && input.posPemasukanList.length > 0
      ? input.posPemasukanList
      : initialPosPemasukanList;
  const posPemasukanSubJenisList =
    input.posPemasukanSubJenisList && input.posPemasukanSubJenisList.length > 0
      ? input.posPemasukanSubJenisList
      : getPosPemasukanSubJenisFromStorage();
  const coaList = input.coaList || [];

  const jenisSubJenisPosIssues: SalurMasterGovernanceIssue[] = [];
  const kategoriTaksonomiIssues: SalurMasterGovernanceIssue[] = [];
  const katalogSkuBeratIssues: SalurMasterGovernanceIssue[] = [];
  const coaRelasiIssues: SalurMasterGovernanceIssue[] = [];

  // PILAR 1: JENIS, SUB-JENIS & POS PEMASUKAN S-SALUR
  const jenisNameMap = new Map<string, JenisItemSalurItem>();
  jenisItemList.forEach((j) => {
    jenisNameMap.set(j.namaJenis.toLowerCase().trim(), j);
  });

  jenisItemList.forEach((j) => {
    const k = (j.kode || '').trim();
    if (!k || k === '-' || k === '?') {
      jenisSubJenisPosIssues.push({
        id: `jenis-kode-gap-${j.id}`,
        pillar: 'jenis_subjenis_pos',
        issueType: 'subjenis_or_jenis_kode_gap',
        severity: 'MEDIUM',
        title: `Kode Jenis "${j.namaJenis}" belum standar`,
        description: `Kode jenis item saat ini "${k || '-'}" belum lengkap untuk penomoran SKU dan filter.`,
        recommendation: 'Klik perbaikan untuk membentuk kode ringkas standar.',
        canAutoFix: true,
        targetId: j.id,
        targetLabel: j.namaJenis,
      });
    }
    const hasChild = subJenisItemList.some(
      (sj) => sj.namaJenis.toLowerCase().trim() === j.namaJenis.toLowerCase().trim()
    );
    if (!hasChild) {
      jenisSubJenisPosIssues.push({
        id: `jenis-empty-${j.id}`,
        pillar: 'jenis_subjenis_pos',
        issueType: 'jenis_empty_children',
        severity: 'LOW',
        title: `Jenis "${j.namaJenis}" belum punya Sub-Jenis`,
        description: `Belum ada Sub-Jenis Item S-SALUR yang ditautkan ke induk "${j.namaJenis}".`,
        recommendation: 'Tambahkan minimal satu Sub-Jenis atau tautkan item terkait.',
        canAutoFix: false,
        targetId: j.id,
        targetLabel: j.namaJenis,
      });
    }
  });

  const salurPosMappings = posPemasukanSubJenisList.filter(
    (m) => m.sourceModule === 'S-SALUR'
  );
  const subJenisKodeCounts = new Map<string, number>();
  subJenisItemList.forEach((sj) => {
    const k = (sj.kode || '').toLowerCase().trim();
    if (k) subJenisKodeCounts.set(k, (subJenisKodeCounts.get(k) || 0) + 1);
  });

  let mappedSubJenisPosCount = 0;

  subJenisItemList.forEach((sj) => {
    const parentExists = jenisNameMap.has(sj.namaJenis.toLowerCase().trim());
    if (!parentExists) {
      jenisSubJenisPosIssues.push({
        id: `subjenis-orphan-${sj.id}`,
        pillar: 'jenis_subjenis_pos',
        issueType: 'subjenis_orphan_parent',
        severity: 'HIGH',
        title: `Sub-Jenis "${sj.namaSubJenis}" tanpa induk Jenis valid`,
        description: `Referensi jenis "${sj.namaJenis || '-'}" tidak ditemukan pada Master Jenis Item S-SALUR.`,
        recommendation: 'Tautkan ke induk Jenis Item yang valid atau buat induk baru.',
        canAutoFix: true,
        targetId: sj.id,
        targetLabel: sj.namaSubJenis,
      });
    }

    const sjKode = (sj.kode || '').trim();
    if (
      !sjKode ||
      sjKode === '-' ||
      sjKode === '?' ||
      (subJenisKodeCounts.get(sjKode.toLowerCase()) || 0) > 1
    ) {
      jenisSubJenisPosIssues.push({
        id: `subjenis-kode-${sj.id}`,
        pillar: 'jenis_subjenis_pos',
        issueType: 'subjenis_or_jenis_kode_gap',
        severity: 'MEDIUM',
        title: `Kode Sub-Jenis "${sj.namaSubJenis}" kosong/duplikat`,
        description: `Kode "${sjKode || '-'}" perlu unik agar filter sub-jenis dan pelaporan tidak bentrok.`,
        recommendation: 'Klik perbaikan untuk menstandarkan kode sub-jenis unik.',
        canAutoFix: true,
        targetId: sj.id,
        targetLabel: sj.namaSubJenis,
      });
    }

    const posMapping = salurPosMappings.find(
      (m) =>
        m.subJenisId === sj.id ||
        m.namaSubJenis.toLowerCase().trim() === sj.namaSubJenis.toLowerCase().trim()
    );
    if (!posMapping) {
      jenisSubJenisPosIssues.push({
        id: `subjenis-unmapped-pos-${sj.id}`,
        pillar: 'jenis_subjenis_pos',
        issueType: 'subjenis_unmapped_pos',
        severity: 'CRITICAL',
        title: `Sub-Jenis "${sj.namaSubJenis}" (${sj.kode}) belum terpetakan ke Pos Pemasukan`,
        description:
          'Transaksi item di sub-jenis ini berisiko gagal dialokasikan otomatis ke Pos Pemasukan YPPLN / Operasional.',
        recommendation: `Tambahkan pemetaan otomatis ke "${DEFAULT_POS_FOR_SUBJENIS(sj.namaSubJenis)}".`,
        canAutoFix: true,
        targetId: sj.id,
        targetLabel: sj.namaSubJenis,
      });
    } else {
      mappedSubJenisPosCount++;
    }
  });

  const subJenisNameSet = new Set(
    subJenisItemList.map((s) => s.namaSubJenis.toLowerCase().trim())
  );
  salurItems.forEach((item) => {
    if (
      item.subJenis &&
      item.subJenis.trim() &&
      !subJenisNameSet.has(item.subJenis.toLowerCase().trim())
    ) {
      jenisSubJenisPosIssues.push({
        id: `prod-unreg-subjenis-${item.id}`,
        pillar: 'jenis_subjenis_pos',
        issueType: 'product_unregistered_subjenis',
        severity: 'HIGH',
        title: `Sub-Jenis "${item.subJenis}" pada "${item.title}" belum terdaftar`,
        description: `Item katalog memakai sub-jenis "${item.subJenis}" yang tidak ada di Master Sub-Jenis Item S-SALUR.`,
        recommendation: 'Daftarkan otomatis Sub-Jenis ke Master dan petakan Pos Pemasukannya.',
        canAutoFix: true,
        targetId: item.id,
        targetLabel: item.title,
      });
    }
  });

  // PILAR 2: JENIS KATEGORI & KATEGORI ITEM S-SALUR
  const jkNormalizedMap = new Map<string, JenisKategoriItemSalurItem>();
  jenisKategoriList.forEach((jk) => {
    jkNormalizedMap.set(normalizeLabelKey(jk.namaJenisKategori), jk);

    if (/[?!]+$/.test(jk.namaJenisKategori.trim())) {
      kategoriTaksonomiIssues.push({
        id: `jk-punctuation-${jk.id}`,
        pillar: 'kategori_taksonomi',
        issueType: 'jenis_kategori_punctuation_artifact',
        severity: 'MEDIUM',
        title: `Label Jenis Kategori "${jk.namaJenisKategori}" mengandung tanda baca artefak`,
        description: `Penamaan "${jk.namaJenisKategori}" sebaiknya dibersihkan menjadi "${jk.namaJenisKategori.replace(/[?!]+$/g, '').trim()}" beserta seluruh kategori anaknya.`,
        recommendation: 'Bersihkan label secara atomik di Jenis Kategori dan Kategori.',
        canAutoFix: true,
        targetId: jk.id,
        targetLabel: jk.namaJenisKategori,
      });
    }

    const childCount = kategoriItemList.filter(
      (k) =>
        normalizeLabelKey(k.namaJenisKategori) ===
        normalizeLabelKey(jk.namaJenisKategori)
    ).length;

    if (childCount === 0) {
      kategoriTaksonomiIssues.push({
        id: `jk-empty-${jk.id}`,
        pillar: 'kategori_taksonomi',
        issueType: 'jenis_kategori_empty_children',
        severity: 'HIGH',
        title: `Jenis Kategori "${jk.namaJenisKategori}" belum memiliki opsi Kategori`,
        description: `Jenis kategori "${jk.namaJenisKategori}" aktif di master tetapi belum mempunyai satu pun pilihan kategori anak.`,
        recommendation:
          'Isi opsi kategori standar agar dapat dipilih di Form Item & filter katalog.',
        canAutoFix: true,
        targetId: jk.id,
        targetLabel: jk.namaJenisKategori,
      });
    }
  });

  kategoriItemList.forEach((k) => {
    if (!jkNormalizedMap.has(normalizeLabelKey(k.namaJenisKategori))) {
      kategoriTaksonomiIssues.push({
        id: `kat-orphan-${k.id}`,
        pillar: 'kategori_taksonomi',
        issueType: 'kategori_orphan_parent',
        severity: 'HIGH',
        title: `Kategori "${k.namaKategori}" merujuk Jenis Kategori tidak dikenal`,
        description: `Induk "${k.namaJenisKategori || '-'}" belum ada pada Master Jenis Kategori Item.`,
        recommendation: 'Tautkan atau daftarkan induk Jenis Kategori secara otomatis.',
        canAutoFix: true,
        targetId: k.id,
        targetLabel: k.namaKategori,
      });
    }
    if (!k.kode || !k.kode.trim() || k.kode.trim() === '-') {
      kategoriTaksonomiIssues.push({
        id: `kat-missing-kode-${k.id}`,
        pillar: 'kategori_taksonomi',
        issueType: 'kategori_missing_kode',
        severity: 'LOW',
        title: `Kategori "${k.namaKategori}" belum memiliki Kode`,
        description: `Kategori di kelompok "${k.namaJenisKategori}" belum punya kode singkat.`,
        recommendation: 'Generate kode 3-huruf standar otomatis.',
        canAutoFix: true,
        targetId: k.id,
        targetLabel: k.namaKategori,
      });
    }
  });

  const registeredCatNames = new Set(
    kategoriItemList.map((k) => k.namaKategori.toLowerCase().trim())
  );
  const missingTagsMap = new Map<string, string[]>();
  salurItems.forEach((item) => {
    const tags = [
      ...(item.category ? [item.category] : []),
      ...(item.categories || []),
    ]
      .map((t) => t.trim())
      .filter(Boolean);
    tags.forEach((tag) => {
      if (!registeredCatNames.has(tag.toLowerCase())) {
        const list = missingTagsMap.get(tag) || [];
        list.push(item.title);
        missingTagsMap.set(tag, list);
      }
    });
  });

  missingTagsMap.forEach((titles, tag) => {
    kategoriTaksonomiIssues.push({
      id: `prod-unreg-tag-${tag.toLowerCase().replace(/\s+/g, '-')}`,
      pillar: 'kategori_taksonomi',
      issueType: 'product_unregistered_kategori_tag',
      severity: 'HIGH',
      title: `Tag kategori "${tag}" pada produk belum terdaftar di Master Kategori`,
      description: `Dipakai oleh ${titles.length} produk (${titles.slice(0, 2).join(', ')}${titles.length > 2 ? ', ...' : ''}) namun tidak muncul di Master Kategori & filter resmi.`,
      recommendation:
        'Daftarkan ke Master Kategori dan selaraskan sinonim duplikat (mis. Leadership → Kepemimpinan).',
      canAutoFix: true,
      targetId: tag,
      targetLabel: tag,
    });
  });

  // PILAR 3: KATALOG ITEM, DUPLIKASI SKU & BERAT KIRIM
  const titleGroupMap = new Map<string, SalurProduct[]>();
  salurItems.forEach((item) => {
    const key = normalizeSalurTitleKey(item.title);
    if (!key) return;
    const arr = titleGroupMap.get(key) || [];
    arr.push(item);
    titleGroupMap.set(key, arr);
  });

  titleGroupMap.forEach((group, normTitle) => {
    if (group.length > 1) {
      const prices = Array.from(new Set(group.map((g) => g.price))).map(
        (p) => `Rp${p.toLocaleString('id-ID')}`
      );
      katalogSkuBeratIssues.push({
        id: `dup-title-${normTitle.replace(/\s+/g, '-')}`,
        pillar: 'katalog_sku_berat',
        issueType: 'product_duplicate_title_sku',
        severity: 'CRITICAL',
        title: `Duplikasi item katalog "${group[0].title}" (${group.length} entri)`,
        description: `Ditemukan ${group.map((g) => g.id).join(' & ')} dengan variasi tanda baca/harga (${prices.join(' vs ')}).`,
        recommendation:
          'Konsolidasikan metadata ke SKU kanonis dan tautkan histori pesanan/stok secara aman.',
        canAutoFix: true,
        targetId: group.map((g) => g.id).join(','),
        targetLabel: group[0].title,
      });
    }
  });

  salurItems.forEach((item) => {
    const missingSubJenis = !item.subJenis || !item.subJenis.trim();
    const missingCode = !item.code || !item.code.trim();
    if (missingSubJenis || missingCode) {
      const parts = [
        ...(missingSubJenis ? ['Sub-Jenis eksplisit'] : []),
        ...(missingCode ? ['Kode SKU'] : []),
      ];
      katalogSkuBeratIssues.push({
        id: `prod-sku-subjenis-${item.id}`,
        pillar: 'katalog_sku_berat',
        issueType: 'product_missing_subjenis_or_code',
        severity: 'HIGH',
        title: `Atribut ${parts.join(' & ')} kosong pada "${item.title}"`,
        description: `Item "${item.title}" belum memiliki ${parts.join(' dan ')} sehingga rentan salah kelompok saat POS/filter.`,
        recommendation: `Isi otomatis Sub-Jenis "${inferSubJenisForSalurProduct(item)}" & SKU "${inferCodeForSalurProduct(item)}".`,
        canAutoFix: true,
        targetId: item.id,
        targetLabel: item.title,
      });
    }

    const subLower = inferSubJenisForSalurProduct(item).toLowerCase();
    const isDigital = subLower.includes('google');
    const missingBerat =
      !isDigital &&
      (item.berat === undefined ||
        item.berat === '' ||
        Number(item.berat) <= 0);
    const missingDivisi = !item.pemasukanDivisi || !item.pemasukanDivisi.trim();
    if (missingBerat || missingDivisi) {
      const parts = [
        ...(missingBerat ? ['Berat kirim (kg)'] : []),
        ...(missingDivisi ? ['Divisi Pemasukan'] : []),
      ];
      katalogSkuBeratIssues.push({
        id: `prod-berat-divisi-${item.id}`,
        pillar: 'katalog_sku_berat',
        issueType: 'product_missing_berat_or_divisi',
        severity: missingBerat ? 'HIGH' : 'MEDIUM',
        title: `Data ${parts.join(' & ')} belum terisi pada "${item.title}"`,
        description: missingBerat
          ? 'Kalkulasi ongkir otomatis di Form Transaksi & POS Kasir membutuhkan berat produk dalam kilogram.'
          : 'Pemasukan Divisi belum terisi (standar S-SALUR: MAD).',
        recommendation: `Tetapkan berat ${inferWeightKgForSalurProduct(item)} kg dan Divisi MAD.`,
        canAutoFix: true,
        targetId: item.id,
        targetLabel: item.title,
      });
    }

    if (!item.subtitle || !item.publisher || !item.author) {
      katalogSkuBeratIssues.push({
        id: `prod-meta-${item.id}`,
        pillar: 'katalog_sku_berat',
        issueType: 'product_missing_metadata',
        severity: 'LOW',
        title: `Metadata katalog "${item.title}" belum lengkap`,
        description:
          'Subtitle, penulis/kreator, atau penerbit masih kosong sehingga tampilan kartu katalog kurang informatif.',
        recommendation: 'Lengkapi metadata katalog standar YPPLN.',
        canAutoFix: true,
        targetId: item.id,
        targetLabel: item.title,
      });
    }
  });

  // PILAR 4: ALOKASI COA PENDAPATAN & RELASI S-SALUR
  const coaUsageMap = new Map<string, SalurProduct[]>();
  const coaByNo = new Map<string, CoaAccount>();
  coaList.forEach((c) => coaByNo.set(c.noAkun, c));

  salurItems.forEach((item) => {
    const coaNo = (item.coaNoAkun || '').trim();
    if (coaNo && coaNo !== COA_PENDAPATAN_LAIN_LAIN) {
      const list = coaUsageMap.get(coaNo) || [];
      list.push(item);
      coaUsageMap.set(coaNo, list);
    }

    const freeBook = isBukuTidakBerbayarSalur(item);
    if (freeBook && coaNo) {
      coaRelasiIssues.push({
        id: `coa-free-mismatch-${item.id}`,
        pillar: 'coa_relasi_salur',
        issueType: 'product_missing_or_invalid_coa',
        severity: 'MEDIUM',
        title: `Buku Tidak Berbayar "${item.title}" masih terpasang COA ${coaNo}`,
        description:
          'Sesuai aturan akuntansi S-SALUR, buku distribusi gratis tidak memakai akun pendapatan.',
        recommendation: 'Lepas alokasi COA pada item tidak berbayar.',
        canAutoFix: true,
        targetId: item.id,
        targetLabel: item.title,
      });
    } else if (!freeBook) {
      const expectedCoaExists = coaList.length === 0 || (coaNo && coaByNo.has(coaNo));
      if (!coaNo || !expectedCoaExists) {
        coaRelasiIssues.push({
          id: `coa-missing-${item.id}`,
          pillar: 'coa_relasi_salur',
          issueType: 'product_missing_or_invalid_coa',
          severity: 'CRITICAL',
          title: `Item berbayar "${item.title}" belum terhubung ke Akun COA valid`,
          description: coaNo
            ? `Nomor akun COA ${coaNo} tidak terdaftar di Daftar Akun Keuangan.`
            : 'Belum ada nomor akun COA pendapatan untuk pencatatan jurnal penjualan otomatis.',
          recommendation: isBukuBerbayarSalur(item)
            ? 'Alokasikan akun COA khusus pada rentang 40002–49990.'
            : `Hubungkan ke COA ${COA_PENDAPATAN_LAIN_LAIN} (${COA_PENDAPATAN_LAIN_LAIN_NAMA}).`,
          canAutoFix: true,
          targetId: item.id,
          targetLabel: item.title,
        });
      }
    }
  });

  coaUsageMap.forEach((itemsSharing, coaNo) => {
    if (itemsSharing.length > 1) {
      coaRelasiIssues.push({
        id: `coa-collision-${coaNo}`,
        pillar: 'coa_relasi_salur',
        issueType: 'product_coa_collision',
        severity: 'CRITICAL',
        title: `Tabrakan nomor COA ${coaNo} pada ${itemsSharing.length} produk`,
        description: `Produk ${itemsSharing.map((i) => `"${i.title}" (${i.id})`).join(' dan ')} berbagi akun COA yang sama sehingga pendapatan tercampur.`,
        recommendation:
          'Konsolidasikan produk duplikat atau alokasikan nomor COA unik 40002–49990.',
        canAutoFix: true,
        targetId: coaNo,
        targetLabel: `COA ${coaNo}`,
      });
    }
  });

  const posGroupNames = new Set(
    posPemasukanList.map((p) => p.namaPosPemasukan.toLowerCase().trim())
  );
  salurPosMappings.forEach((m) => {
    if (
      m.namaPosPemasukan &&
      !posGroupNames.has(m.namaPosPemasukan.toLowerCase().trim())
    ) {
      coaRelasiIssues.push({
        id: `pos-map-stale-${m.id}`,
        pillar: 'coa_relasi_salur',
        issueType: 'pos_mapping_stale_ref',
        severity: 'HIGH',
        title: `Mapping Pos "${m.namaSubJenis}" merujuk Pos tidak terdaftar`,
        description: `Nama Pos "${m.namaPosPemasukan}" tidak cocok dengan Master Pos Pemasukan aktif.`,
        recommendation: 'Selaraskan ke Pos Pemasukan YPPLN / Operasional yang aktif.',
        canAutoFix: true,
        targetId: m.id,
        targetLabel: m.namaSubJenis,
      });
    }
  });

  const allIssues = [
    ...jenisSubJenisPosIssues,
    ...kategoriTaksonomiIssues,
    ...katalogSkuBeratIssues,
    ...coaRelasiIssues,
  ];
  const criticalCount = allIssues.filter((i) => i.severity === 'CRITICAL').length;
  const highCount = allIssues.filter((i) => i.severity === 'HIGH').length;
  const penalty =
    criticalCount * 8 +
    highCount * 4 +
    (allIssues.length - criticalCount - highCount) * 2;
  const healthScorePct = Math.max(15, Math.min(100, 100 - penalty));

  return {
    jenisSubJenisPosIssues,
    kategoriTaksonomiIssues,
    katalogSkuBeratIssues,
    coaRelasiIssues,
    allIssues,
    totalIssueCount: allIssues.length,
    autoFixableCount: allIssues.filter((i) => i.canAutoFix).length,
    criticalCount,
    healthScorePct,
    subJenisCount: subJenisItemList.length,
    mappedSubJenisPosCount,
    registeredCategoryCount: kategoriItemList.length,
    catalogProductCount: salurItems.length,
  };
}

export function executeOneClickHealJenisSubJenisAndPos(params: {
  jenisItemList?: JenisItemSalurItem[];
  subJenisItemList?: SubJenisItemSalurItem[];
  salurItems?: SalurProduct[];
  posPemasukanList?: PosPemasukanGroup[];
  posPemasukanSubJenisList?: PosPemasukanSubJenisMapping[];
  onUpdateJenisItemList?: (updated: JenisItemSalurItem[]) => void;
  onUpdateSubJenisItemList?: (updated: SubJenisItemSalurItem[]) => void;
  onUpdatePosPemasukanSubJenisList?: (
    updated: PosPemasukanSubJenisMapping[]
  ) => void;
  actorName?: string;
}): {
  jenisFixed: number;
  subJenisFixed: number;
  subJenisRegistered: number;
  posMappingsAdded: number;
} {
  const actorName = params.actorName || 'Admin Master S-SALUR';
  const currentJenis =
    params.jenisItemList && params.jenisItemList.length > 0
      ? params.jenisItemList
      : getJenisItemSalurFromStorage();
  const currentSubJenis =
    params.subJenisItemList && params.subJenisItemList.length > 0
      ? params.subJenisItemList
      : getSubJenisItemSalurFromStorage();
  const currentProducts =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();
  const posList =
    params.posPemasukanList && params.posPemasukanList.length > 0
      ? params.posPemasukanList
      : initialPosPemasukanList;
  const currentMappings =
    params.posPemasukanSubJenisList && params.posPemasukanSubJenisList.length > 0
      ? params.posPemasukanSubJenisList
      : getPosPemasukanSubJenisFromStorage();

  let jenisFixed = 0;
  let subJenisFixed = 0;
  let subJenisRegistered = 0;
  let posMappingsAdded = 0;

  const usedJenisKodes = new Set<string>();
  const nextJenis: JenisItemSalurItem[] = currentJenis.map((j) => {
    let kode = (j.kode || '').trim();
    if (!kode || kode === '-' || kode === '?') {
      kode = makeShortKode(j.namaJenis, usedJenisKodes);
      jenisFixed++;
    } else {
      usedJenisKodes.add(kode.toLowerCase());
    }
    return stripUndefinedForFirestore({
      ...j,
      namaJenis: j.namaJenis.trim(),
      kode,
      iconLetter: j.iconLetter || j.namaJenis.charAt(0).toUpperCase(),
      iconBg: j.iconBg || '#008d91',
    });
  });

  const jenisMap = new Map<string, JenisItemSalurItem>();
  nextJenis.forEach((j) => jenisMap.set(j.namaJenis.toLowerCase().trim(), j));

  const inferParentJenisName = (subName: string): string => {
    const l = subName.toLowerCase();
    if (l.includes('buku') || l.includes('google') || l.includes('e-book')) {
      return 'Buku';
    }
    if (l.includes('t-shirt') || l.includes('kaos') || l.includes('note') || l.includes('merch')) {
      return 'Merchandise';
    }
    return 'Lain-lain';
  };

  const usedSubKodes = new Set<string>();
  const nextSubJenis: SubJenisItemSalurItem[] = currentSubJenis.map((sj) => {
    const rawParent = (sj.namaJenis || '').trim();
    const matchedParent =
      jenisMap.get(rawParent.toLowerCase()) ||
      jenisMap.get(inferParentJenisName(sj.namaSubJenis).toLowerCase()) ||
      nextJenis[0];
    const resolvedParentName = matchedParent ? matchedParent.namaJenis : 'Lain-lain';

    let kode = (sj.kode || '').trim();
    if (
      !kode ||
      kode === '-' ||
      kode === '?' ||
      usedSubKodes.has(kode.toLowerCase())
    ) {
      kode = makeShortKode(sj.namaSubJenis, usedSubKodes);
      subJenisFixed++;
    } else {
      usedSubKodes.add(kode.toLowerCase());
    }

    if (sj.namaJenis !== resolvedParentName) {
      subJenisFixed++;
    }

    const iconType =
      sj.iconType ||
      (sj.namaSubJenis.toLowerCase().includes('google')
        ? 'tablet'
        : sj.namaSubJenis.toLowerCase().includes('tidak berbayar')
          ? 'globe'
          : sj.namaSubJenis.toLowerCase().includes('t-shirt')
            ? 'shirt'
            : sj.namaSubJenis.toLowerCase().includes('note')
              ? 'notebook'
              : 'book');

    return stripUndefinedForFirestore({
      ...sj,
      namaSubJenis: sj.namaSubJenis.trim(),
      namaJenis: resolvedParentName,
      kode,
      iconLetter: sj.iconLetter || sj.namaSubJenis.charAt(0).toUpperCase(),
      iconBg: sj.iconBg || '#008d91',
      iconType,
    });
  });

  const existingSubNames = new Set(
    nextSubJenis.map((s) => s.namaSubJenis.toLowerCase().trim())
  );
  currentProducts.forEach((p) => {
    const sjName = (p.subJenis || '').trim();
    if (sjName && !existingSubNames.has(sjName.toLowerCase())) {
      existingSubNames.add(sjName.toLowerCase());
      const parentName = inferParentJenisName(sjName);
      nextSubJenis.push(
        stripUndefinedForFirestore({
          id: `sjis-auto-${Date.now()}-${nextSubJenis.length + 1}`,
          namaSubJenis: sjName,
          namaJenis: jenisMap.get(parentName.toLowerCase())?.namaJenis || 'Lain-lain',
          kode: makeShortKode(sjName, usedSubKodes),
          iconLetter: sjName.charAt(0).toUpperCase(),
          iconBg: '#008d91',
          iconType: 'package',
          keterangan: `Ditambahkan otomatis dari katalog produk (${p.title})`,
        })
      );
      subJenisRegistered++;
    }
  });

  const nextMappings: PosPemasukanSubJenisMapping[] = currentMappings.map((m) => {
    if (m.sourceModule !== 'S-SALUR') return stripUndefinedForFirestore(m);
    const matchingSj = nextSubJenis.find(
      (s) =>
        s.id === m.subJenisId ||
        s.namaSubJenis.toLowerCase().trim() === m.namaSubJenis.toLowerCase().trim()
    );
    const matchingPos = posList.find(
      (p) =>
        p.namaPosPemasukan.toLowerCase().trim() ===
        (m.namaPosPemasukan || '').toLowerCase().trim()
    );
    return stripUndefinedForFirestore({
      ...m,
      subJenisId: matchingSj?.id || m.subJenisId,
      posPemasukanId: matchingPos?.id || m.posPemasukanId,
      iconLetterSubJenis:
        matchingSj?.iconLetter || m.iconLetterSubJenis || 'B',
      iconBgSubJenis: matchingSj?.iconBg || m.iconBgSubJenis || '#008d91',
    });
  });

  nextSubJenis.forEach((sj) => {
    const alreadyMapped = nextMappings.some(
      (m) =>
        m.sourceModule === 'S-SALUR' &&
        (m.subJenisId === sj.id ||
          m.namaSubJenis.toLowerCase().trim() ===
            sj.namaSubJenis.toLowerCase().trim())
    );
    if (!alreadyMapped) {
      const targetPosName = DEFAULT_POS_FOR_SUBJENIS(sj.namaSubJenis);
      const posObj =
        posList.find(
          (p) =>
            p.namaPosPemasukan.toLowerCase().trim() ===
            targetPosName.toLowerCase()
        ) || posList[0];
      nextMappings.push(
        stripUndefinedForFirestore({
          id: `psj-auto-${sj.id}-${Date.now()}`,
          sourceModule: 'S-SALUR',
          subJenisId: sj.id,
          namaSubJenis: sj.namaSubJenis,
          subTitleSubJenis: 'Sub-Jenis Item',
          iconLetterSubJenis:
            sj.iconLetter || sj.namaSubJenis.charAt(0).toUpperCase(),
          iconBgSubJenis: sj.iconBg || '#008d91',
          posPemasukanId: posObj?.id,
          namaPosPemasukan: posObj?.namaPosPemasukan || targetPosName,
          subTitlePosPemasukan: 'Pos Pemasukan',
          iconLetterPosPemasukan: posObj?.iconLetter || 'P',
          iconBgPosPemasukan: posObj?.iconBg || '#2D3748',
          keterangan: 'Dipetakan otomatis oleh Kendali Master S-SALUR',
        })
      );
      posMappingsAdded++;
    }
  });

  saveJenisItemSalurToStorage(nextJenis);
  saveSubJenisItemSalurToStorage(nextSubJenis);
  savePosPemasukanSubJenisToStorage(nextMappings);
  params.onUpdateJenisItemList?.(nextJenis);
  params.onUpdateSubJenisItemList?.(nextSubJenis);
  params.onUpdatePosPemasukanSubJenisList?.(nextMappings);

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'MASTER-JENIS-SUBJENIS',
    recordTitle: 'Master Jenis, Sub-Jenis & Pos S-SALUR',
    actionType: 'Ubah',
    field: 'Taksonomi Jenis & Pos Pemasukan',
    oldValue: `${currentSubJenis.length} sub-jenis`,
    newValue: `${nextSubJenis.length} sub-jenis · +${posMappingsAdded} Pos mapping`,
    alasan: `Perbaikan 1-klik: ${jenisFixed} jenis, ${subJenisFixed} sub-jenis, +${subJenisRegistered} baru, +${posMappingsAdded} Pos Pemasukan`,
    author: actorName,
  });

  emitSalurMasterGovernanceUpdated();
  return { jenisFixed, subJenisFixed, subJenisRegistered, posMappingsAdded };
}

export function executeOneClickHealKategoriAndJenisKategori(params: {
  jenisKategoriList?: JenisKategoriItemSalurItem[];
  kategoriItemList?: KategoriItemSalurItem[];
  salurItems?: SalurProduct[];
  onUpdateJenisKategoriList?: (updated: JenisKategoriItemSalurItem[]) => void;
  onUpdateKategoriItemList?: (updated: KategoriItemSalurItem[]) => void;
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  actorName?: string;
}): {
  jenisKategoriCleaned: number;
  defaultKategoriesSeeded: number;
  productTagsRegistered: number;
  synonymsAligned: number;
} {
  const actorName = params.actorName || 'Admin Master Kategori S-SALUR';
  const currentJk =
    params.jenisKategoriList && params.jenisKategoriList.length > 0
      ? params.jenisKategoriList
      : getJenisKategoriSalurFromStorage();
  const currentKat =
    params.kategoriItemList && params.kategoriItemList.length > 0
      ? params.kategoriItemList
      : getKategoriItemSalurFromStorage();
  const currentProducts =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();

  let jenisKategoriCleaned = 0;
  let defaultKategoriesSeeded = 0;
  let productTagsRegistered = 0;
  let synonymsAligned = 0;

  const jkRenameMap = new Map<string, string>();
  const nextJk: JenisKategoriItemSalurItem[] = currentJk.map((jk) => {
    const cleaned = jk.namaJenisKategori.replace(/[?!]+$/g, '').trim();
    if (cleaned !== jk.namaJenisKategori) {
      jkRenameMap.set(jk.namaJenisKategori.toLowerCase(), cleaned);
      jenisKategoriCleaned++;
    }
    return stripUndefinedForFirestore({
      ...jk,
      namaJenisKategori: cleaned,
    });
  });

  const jkNameByNorm = new Map<string, string>();
  nextJk.forEach((jk) =>
    jkNameByNorm.set(normalizeLabelKey(jk.namaJenisKategori), jk.namaJenisKategori)
  );

  const usedKatKodes = new Set<string>();
  currentKat.forEach((k) => {
    if (k.kode && k.kode.trim() && k.kode.trim() !== '-') {
      usedKatKodes.add(k.kode.trim().toLowerCase());
    }
  });

  const nextKat: KategoriItemSalurItem[] = currentKat.map((k) => {
    const mappedParent =
      jkRenameMap.get(k.namaJenisKategori.toLowerCase()) ||
      jkNameByNorm.get(normalizeLabelKey(k.namaJenisKategori)) ||
      k.namaJenisKategori.replace(/[?!]+$/g, '').trim();

    let kode = (k.kode || '').trim();
    if (!kode || kode === '-') {
      kode = makeShortKode(k.namaKategori, usedKatKodes);
    }
    return stripUndefinedForFirestore({
      ...k,
      namaKategori: k.namaKategori.trim(),
      namaJenisKategori: mappedParent,
      kode,
    });
  });

  nextKat.forEach((k) => {
    const normP = normalizeLabelKey(k.namaJenisKategori);
    if (!jkNameByNorm.has(normP)) {
      const cleanName = k.namaJenisKategori.trim() || 'Umum';
      nextJk.push(
        stripUndefinedForFirestore({
          id: `jkis-auto-${Date.now()}-${nextJk.length + 1}`,
          namaJenisKategori: cleanName,
          isPrimary: false,
          keterangan: 'Ditambahkan otomatis dari relasi kategori',
        })
      );
      jkNameByNorm.set(normP, cleanName);
    }
  });

  const DEFAULT_CHILDREN_BY_JK: Record<
    string,
    { nama: string; kode: string; isPrimary: boolean; keterangan: string }[]
  > = {
    bahasa: [
      { nama: 'Indonesia', kode: 'IND', isPrimary: true, keterangan: 'Bahasa Indonesia' },
      { nama: 'Inggris', kode: 'ENG', isPrimary: false, keterangan: 'Bahasa Inggris' },
      { nama: 'Tibetan', kode: 'TIB', isPrimary: false, keterangan: 'Bahasa Tibet' },
      { nama: 'Mandarin', kode: 'MAN', isPrimary: false, keterangan: 'Bahasa Mandarin' },
    ],
  };

  nextJk.forEach((jk) => {
    const hasChild = nextKat.some(
      (k) =>
        normalizeLabelKey(k.namaJenisKategori) ===
        normalizeLabelKey(jk.namaJenisKategori)
    );
    if (!hasChild) {
      const seeds =
        DEFAULT_CHILDREN_BY_JK[normalizeLabelKey(jk.namaJenisKategori)] || [
          {
            nama: `${jk.namaJenisKategori} Umum`,
            kode: makeShortKode(jk.namaJenisKategori, usedKatKodes),
            isPrimary: true,
            keterangan: `Opsi standar untuk ${jk.namaJenisKategori}`,
          },
        ];
      seeds.forEach((s, idx) => {
        const finalKode = usedKatKodes.has(s.kode.toLowerCase())
          ? makeShortKode(s.nama, usedKatKodes)
          : s.kode;
        usedKatKodes.add(finalKode.toLowerCase());
        nextKat.push(
          stripUndefinedForFirestore({
            id: `kis-auto-${jk.id}-${idx + 1}`,
            namaKategori: s.nama,
            namaJenisKategori: jk.namaJenisKategori,
            kode: finalKode,
            isPrimary: s.isPrimary,
            keterangan: s.keterangan,
          })
        );
        defaultKategoriesSeeded++;
      });
    }
  });

  const SYNONYM_MAP: Record<string, string> = {
    leadership: 'Kepemimpinan',
  };

  const nextProducts: SalurProduct[] = currentProducts.map((item) => {
    let changed = false;
    let nextCategory = item.category;
    if (nextCategory && SYNONYM_MAP[nextCategory.toLowerCase().trim()]) {
      nextCategory = SYNONYM_MAP[nextCategory.toLowerCase().trim()];
      changed = true;
      synonymsAligned++;
    }
    let nextCategories = item.categories;
    if (Array.isArray(nextCategories)) {
      const updatedTags = Array.from(
        new Set(
          nextCategories.map((t) => {
            const rep = SYNONYM_MAP[t.toLowerCase().trim()];
            if (rep && rep !== t) {
              changed = true;
              synonymsAligned++;
              return rep;
            }
            return t.trim();
          })
        )
      );
      nextCategories = updatedTags;
    }
    return changed
      ? stripUndefinedForFirestore({
          ...item,
          category: nextCategory,
          categories: nextCategories,
        })
      : stripUndefinedForFirestore(item);
  });

  const existingCatNames = new Set(
    nextKat.map((k) => k.namaKategori.toLowerCase().trim())
  );

  const inferJenisKategoriForTag = (tag: string): string => {
    const l = tag.toLowerCase();
    if (['dewasa', 'remaja', 'anak-anak', 'umum'].includes(l)) {
      return jkNameByNorm.get('umur') || 'Umur';
    }
    if (['mahayana', 'theravada', 'vajrayana'].includes(l)) {
      return jkNameByNorm.get('triyana') || 'Triyana';
    }
    if (['indonesia', 'inggris', 'tibetan', 'mandarin'].includes(l)) {
      return jkNameByNorm.get('bahasa') || 'Bahasa';
    }
    if (['merchandise', 'kaos', 'alat tulis', 'lain-lain', 'perlengkapan', 'digital'].includes(l)) {
      if (!jkNameByNorm.has('segmen & format')) {
        nextJk.push(
          stripUndefinedForFirestore({
            id: `jkis-segmen-${Date.now()}`,
            namaJenisKategori: 'Segmen & Format',
            isPrimary: false,
            keterangan: 'Format fisik/digital dan ragam barang non-buku',
          })
        );
        jkNameByNorm.set('segmen & format', 'Segmen & Format');
      }
      return jkNameByNorm.get('segmen & format') || 'Segmen & Format';
    }
    return jkNameByNorm.get('isi') || 'Isi';
  };

  nextProducts.forEach((item) => {
    const tags = [
      ...(item.category ? [item.category] : []),
      ...(item.categories || []),
    ]
      .map((t) => t.trim())
      .filter(Boolean);
    tags.forEach((tag) => {
      if (!existingCatNames.has(tag.toLowerCase())) {
        existingCatNames.add(tag.toLowerCase());
        const parentJk = inferJenisKategoriForTag(tag);
        nextKat.push(
          stripUndefinedForFirestore({
            id: `kis-tag-${Date.now()}-${nextKat.length + 1}`,
            namaKategori: tag,
            namaJenisKategori: parentJk,
            kode: makeShortKode(tag, usedKatKodes),
            isPrimary: false,
            keterangan: `Didaftarkan otomatis dari katalog (${item.title})`,
          })
        );
        productTagsRegistered++;
      }
    });
  });

  saveJenisKategoriSalurToStorage(nextJk);
  saveKategoriItemSalurToStorage(nextKat);
  saveSalurProductsToStorage(nextProducts);
  params.onUpdateJenisKategoriList?.(nextJk);
  params.onUpdateKategoriItemList?.(nextKat);
  params.onUpdateSalurItems?.(nextProducts);

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'MASTER-KATEGORI-SALUR',
    recordTitle: 'Master Jenis Kategori & Kategori S-SALUR',
    actionType: 'Ubah',
    field: 'Taksonomi Kategori',
    oldValue: `${currentKat.length} kategori`,
    newValue: `${nextKat.length} kategori (+${defaultKategoriesSeeded + productTagsRegistered})`,
    alasan: `Standarisasi 1-klik: ${jenisKategoriCleaned} label dibersihkan, ${defaultKategoriesSeeded} opsi bahasa/kosong diisi, ${productTagsRegistered} tag produk didaftarkan`,
    author: actorName,
  });

  emitSalurMasterGovernanceUpdated();
  return {
    jenisKategoriCleaned,
    defaultKategoriesSeeded,
    productTagsRegistered,
    synonymsAligned,
  };
}

export function executeOneClickHealSalurCatalogAndDuplicates(params: {
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  actorName?: string;
}): {
  duplicatesConsolidated: number;
  subJenisAndCodesFilled: number;
  weightsAndDivisionsFilled: number;
  metadataEnriched: number;
} {
  const actorName = params.actorName || 'Admin Katalog S-SALUR';
  const currentProducts =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();

  let duplicatesConsolidated = 0;
  let subJenisAndCodesFilled = 0;
  let weightsAndDivisionsFilled = 0;
  let metadataEnriched = 0;

  const byNormTitle = new Map<string, SalurProduct[]>();
  currentProducts.forEach((p) => {
    const key = normalizeSalurTitleKey(p.title);
    const list = byNormTitle.get(key) || [];
    list.push(p);
    byNormTitle.set(key, list);
  });

  const remapProductIds = new Map<string, string>();
  const consolidatedList: SalurProduct[] = [];
  const defaultMap = new Map(ALL_DEFAULT_SALUR_ITEMS.map((d) => [d.id, d]));

  byNormTitle.forEach((group) => {
    if (group.length === 1) {
      consolidatedList.push(group[0]);
      return;
    }
    const sorted = [...group].sort((a, b) => {
      const scoreA =
        (a.detailedInfo ? 10 : 0) +
        (a.subtitle ? 4 : 0) +
        (!a.id.startsWith('cs-') ? 3 : 0) +
        (a.author ? 2 : 0);
      const scoreB =
        (b.detailedInfo ? 10 : 0) +
        (b.subtitle ? 4 : 0) +
        (!b.id.startsWith('cs-') ? 3 : 0) +
        (b.author ? 2 : 0);
      return scoreB - scoreA;
    });

    const canonical = { ...sorted[0] };
    for (let i = 1; i < sorted.length; i++) {
      const dup = sorted[i];
      remapProductIds.set(dup.id, canonical.id);
      if ((!canonical.berat || canonical.berat === 0) && dup.berat) {
        canonical.berat = dup.berat;
      }
      if (!canonical.coverKey && dup.coverKey) {
        canonical.coverKey = dup.coverKey;
      }
      if (!canonical.category && dup.category) {
        canonical.category = dup.category;
      }
      if (!canonical.categories?.length && dup.categories?.length) {
        canonical.categories = dup.categories;
      }
      duplicatesConsolidated++;
    }
    consolidatedList.push(canonical);
  });

  if (remapProductIds.size > 0) {
    try {
      const currentStok = getStoredStokSalurItems();
      let stokChanged = false;
      const updatedStok = currentStok.map((st) => {
        if (st.productId && remapProductIds.has(st.productId)) {
          stokChanged = true;
          return {
            ...st,
            productId: remapProductIds.get(st.productId)!,
          };
        }
        return st;
      });
      if (stokChanged) {
        saveStoredStokSalurItems(updatedStok);
      }
    } catch (e) {
      console.error('Failed to remap stokSalur productIds', e);
    }

    if (params.salurOrders && params.onUpdateSalurOrders) {
      let ordersChanged = false;
      const updatedOrders = params.salurOrders.map((ord) => {
        const hasTarget = ord.items.some((it) => remapProductIds.has(it.productId));
        if (!hasTarget) return ord;
        ordersChanged = true;
        return stripUndefinedForFirestore({
          ...ord,
          items: ord.items.map((it) =>
            remapProductIds.has(it.productId)
              ? { ...it, productId: remapProductIds.get(it.productId)! }
              : it
          ),
        });
      });
      if (ordersChanged) {
        params.onUpdateSalurOrders(updatedOrders);
      }
    }
  }

  const healedItems: SalurProduct[] = consolidatedList.map((item) => {
    const def = defaultMap.get(item.id);
    const nextSubJenis = inferSubJenisForSalurProduct(item);
    const nextCode = inferCodeForSalurProduct(item);
    const nextBerat = inferWeightKgForSalurProduct(item);
    const nextDivisi = (item.pemasukanDivisi || '').trim() || 'MAD';
    const nextSubtitle =
      (item.subtitle || '').trim() || `${nextSubJenis}, ${nextCode}`;
    const nextAuthor =
      (item.author || '').trim() ||
      def?.author ||
      (nextSubJenis.toLowerCase().includes('buku')
        ? 'Tim Penerjemah & Penulis YPPLN'
        : 'Tim Kreatif S-SALUR YPPLN');
    const nextPublisher =
      (item.publisher || '').trim() ||
      def?.publisher ||
      (nextSubJenis.toLowerCase().includes('buku')
        ? 'Penerbit Kadam Choeling'
        : 'YPPLN S-SALUR');

    if (!item.subJenis || !item.code) subJenisAndCodesFilled++;
    const isDigital = nextSubJenis.toLowerCase().includes('google');
    if (
      (!isDigital && (!item.berat || Number(item.berat) <= 0)) ||
      !item.pemasukanDivisi
    ) {
      weightsAndDivisionsFilled++;
    }
    if (!item.subtitle || !item.author || !item.publisher) {
      metadataEnriched++;
    }

    return stripUndefinedForFirestore({
      ...item,
      subJenis: nextSubJenis,
      subJenisItem: item.subJenisItem || nextSubJenis,
      code: nextCode,
      berat: nextBerat,
      pemasukanDivisi: nextDivisi,
      subtitle: nextSubtitle,
      author: nextAuthor,
      publisher: nextPublisher,
    });
  });

  saveSalurProductsToStorage(healedItems);
  params.onUpdateSalurItems?.(healedItems);

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'MASTER-KATALOG-SALUR',
    recordTitle: 'Katalog Master Item S-SALUR',
    actionType: 'Ubah',
    field: 'Kelengkapan SKU, Berat & Duplikasi',
    oldValue: `${currentProducts.length} item`,
    newValue: `${healedItems.length} item kanonis`,
    alasan: `Perbaikan katalog 1-klik: ${duplicatesConsolidated} duplikat dikonsolidasi, ${subJenisAndCodesFilled} sub-jenis/SKU diisi, ${weightsAndDivisionsFilled} berat/divisi dilengkapi`,
    author: actorName,
  });

  emitSalurMasterGovernanceUpdated();
  return {
    duplicatesConsolidated,
    subJenisAndCodesFilled,
    weightsAndDivisionsFilled,
    metadataEnriched,
  };
}

export function executeOneClickHealSalurCoaAndPosAlignment(params: {
  salurItems?: SalurProduct[];
  coaList?: CoaAccount[];
  posPemasukanList?: PosPemasukanGroup[];
  posPemasukanSubJenisList?: PosPemasukanSubJenisMapping[];
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  onUpdatePosPemasukanSubJenisList?: (
    updated: PosPemasukanSubJenisMapping[]
  ) => void;
  actorName?: string;
}): {
  coaCollisionsResolved: number;
  coaAccountsSynced: number;
  posRefsRepaired: number;
} {
  const actorName = params.actorName || 'Admin Akuntansi S-SALUR';
  const currentProducts =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();
  let workingCoaList = [...(params.coaList || [])];
  const posList =
    params.posPemasukanList && params.posPemasukanList.length > 0
      ? params.posPemasukanList
      : initialPosPemasukanList;
  const currentMappings =
    params.posPemasukanSubJenisList && params.posPemasukanSubJenisList.length > 0
      ? params.posPemasukanSubJenisList
      : getPosPemasukanSubJenisFromStorage();

  let coaCollisionsResolved = 0;

  const seenCoaOwners = new Set<string>();
  const decollidedItems = currentProducts.map((item) => {
    const coaNo = (item.coaNoAkun || '').trim();
    if (
      coaNo &&
      coaNo !== COA_PENDAPATAN_LAIN_LAIN &&
      !isBukuTidakBerbayarSalur(item)
    ) {
      if (seenCoaOwners.has(coaNo)) {
        const freshNo = getNextAvailableSalurCoaNumber(workingCoaList);
        const freshName = formatSalurCoaAccountName(item.title);
        workingCoaList = [
          ...workingCoaList,
          {
            noAkun: freshNo,
            namaAkun: freshName,
            pos: 'K',
            kelompok: 'PENDAPATAN',
            isHeader: false,
            saldoAwalDebet: 0,
            saldoAwalKredit: 0,
          },
        ];
        seenCoaOwners.add(freshNo);
        coaCollisionsResolved++;
        return {
          ...item,
          coaNoAkun: freshNo,
          coaNamaAkun: freshName,
        };
      }
      seenCoaOwners.add(coaNo);
    }
    return item;
  });

  const { syncedItems, syncedCoaList, addedAccountsCount } =
    syncAllSalurItemsWithCoa(decollidedItems, workingCoaList);

  const sanitizedItems = syncedItems.map((it) => stripUndefinedForFirestore(it));
  const sanitizedCoaList = syncedCoaList
    .filter((c) => {
      const n = parseInt(c.noAkun, 10);
      return (
        isNaN(n) ||
        n < SALUR_COA_MIN_NUMBER ||
        n > SALUR_COA_MAX_NUMBER ||
        sanitizedItems.some((it) => it.coaNoAkun === c.noAkun) ||
        c.noAkun === COA_PENDAPATAN_LAIN_LAIN ||
        workingCoaList.some((orig) => orig.noAkun === c.noAkun)
      );
    })
    .map((c) => stripUndefinedForFirestore(c));

  let posRefsRepaired = 0;
  const posByName = new Map(
    posList.map((p) => [p.namaPosPemasukan.toLowerCase().trim(), p])
  );
  const nextMappings = currentMappings.map((m) => {
    if (m.sourceModule !== 'S-SALUR') return stripUndefinedForFirestore(m);
    const existingPos = posByName.get((m.namaPosPemasukan || '').toLowerCase().trim());
    if (existingPos) return stripUndefinedForFirestore(m);
    const fallbackName = DEFAULT_POS_FOR_SUBJENIS(m.namaSubJenis);
    const fallbackPos =
      posByName.get(fallbackName.toLowerCase()) || posList[0];
    if (fallbackPos) {
      posRefsRepaired++;
      return stripUndefinedForFirestore({
        ...m,
        posPemasukanId: fallbackPos.id,
        namaPosPemasukan: fallbackPos.namaPosPemasukan,
        iconLetterPosPemasukan: fallbackPos.iconLetter,
        iconBgPosPemasukan: fallbackPos.iconBg,
      });
    }
    return stripUndefinedForFirestore(m);
  });

  saveSalurProductsToStorage(sanitizedItems);
  savePosPemasukanSubJenisToStorage(nextMappings);
  params.onUpdateSalurItems?.(sanitizedItems);
  params.onUpdateCoaList?.(sanitizedCoaList);
  params.onUpdatePosPemasukanSubJenisList?.(nextMappings);

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'MASTER-COA-SALUR',
    recordTitle: 'Sinkronisasi COA & Pos Master S-SALUR',
    actionType: 'Ubah',
    field: 'COA Pendapatan & Mapping Pos',
    oldValue: `${currentProducts.length} produk`,
    newValue: `${sanitizedItems.length} produk tersinkron COA`,
    alasan: `Sinkronisasi 1-klik: ${coaCollisionsResolved} bentrok COA diurai, ${addedAccountsCount} akun baru dibuat, ${posRefsRepaired} Pos diperbaiki`,
    author: actorName,
  });

  emitSalurMasterGovernanceUpdated();
  return {
    coaCollisionsResolved,
    coaAccountsSynced: addedAccountsCount,
    posRefsRepaired,
  };
}
