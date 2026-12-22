import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import { dispatchAuditEvent } from './auditEventBus';
import {
  SalurOrder,
  SalurProduct,
  getStoredSalurProducts,
} from '../salurData';
import { PromoSalurItem, loadPromoSalur } from '../promoSalurData';
import {
  INITIAL_VIA_TRANSAKSI_SALUR,
  ViaTransaksiSalurItem,
} from '../viaSalurData';
import {
  GudangLocationData,
  StockInOutSalurRecord,
  StokSalurItem,
  applyStockMovement,
  getStoredGudangSalurData,
  getStoredStockInOutSalur,
  getStoredStokSalurItems,
  isMatchingSalurItem,
} from '../stokSalurData';
import {
  ChatAutoLogItem,
  ChatAutoRule,
  loadChatAutoLogs,
  loadChatAutoRules,
  saveChatAutoLogs,
  saveChatAutoRules,
  syncChatAutoRulesToListPM,
} from '../chatAutoSalurData';
import { ResiItem, loadResiItems } from '../resiData';
import { loadTemplatePM } from '../templatePMData';
import {
  checkTransaksiRealTime,
  getKontenPromosiFromStorage,
  parseIndonesianDate,
  saveKontenPromosiToStorage,
} from '../kontenPromosiData';
import {
  KontenPromosiItem,
  Project,
  TemplatePMItem,
} from '../types';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  POS_KASIR_PRESET_STORAGE_KEY,
  POS_KASIR_PRESET_UPDATED_EVENT,
  PosPresetAuditSnapshot,
} from './salurCommerceAuditHelper';

export const POS_KASIR_SALUR_SESSION_PRESET_KEY =
  'yppln_pos_kasir_salur_session_preset_v1';
export const POS_KASIR_SALUR_SESSION_HISTORY_KEY =
  'yppln_pos_kasir_salur_session_history_v1';

export const POS_CHAT_STOCK_PROMO_UPDATED_EVENT =
  'yppln_pos_chat_stock_promo_governance_updated';
export const CHAT_AUTO_UPDATED_EVENT = 'sapa_chat_auto_salur_updated';
export const KONTEN_PROMOSI_UPDATED_EVENT = 'yppln_konten_promosi_updated';

export type PosChatStockPromoPillar =
  | 'pos_kasir'
  | 'chat_auto'
  | 'stock_form'
  | 'konten_promosi';

export type PosChatStockPromoSeverity = 'critical' | 'warning' | 'info';

export interface PosChatStockPromoIssue {
  id: string;
  pillar: PosChatStockPromoPillar;
  severity: PosChatStockPromoSeverity;
  title: string;
  detail: string;
  recommendation: string;
  entityRef: string;
  canAutoFix: boolean;
  fixActionKey?: string;
}

export interface StockTransferDraftRow {
  id: string;
  sumberContainer: string;
  sumberLokasi: string;
  jumlah: string;
  tujuanContainer: string;
  tujuanLokasi: string;
}

export interface StockCetakDraftRow {
  id: string;
  namaPercetakan: string;
  jumlahPercetakan: string;
  tujuanContainer: string;
  tujuanLokasi: string;
  jumlahTujuan: string;
}

export interface StockFormDraftContext {
  activeTab: 'pindah_container' | 'buku_baru_cetak';
  tanggal: string;
  namaItem: string;
  transferRows: StockTransferDraftRow[];
  cetakRows: StockCetakDraftRow[];
}

export interface PosKasirSessionSnapshot {
  tanggal: string;
  via: string;
  proyekSapa: string;
  promoId: string;
  promoName: string;
  containerName: string;
  gudangName: string;
  ekspedisi: string;
  ongkir: number;
}

export interface PosChatStockPromoDigest {
  posKasirIssues: PosChatStockPromoIssue[];
  chatAutoIssues: PosChatStockPromoIssue[];
  stockFormIssues: PosChatStockPromoIssue[];
  kontenPromosiIssues: PosChatStockPromoIssue[];
  allIssues: PosChatStockPromoIssue[];
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  pillar4IssueCount: number;
  totalIssueCount: number;
  criticalCount: number;
  autoFixableCount: number;
  liveCatalogCounts: {
    bukuBerbayar: number;
    bukuGratis: number;
    kaos: number;
  };
}

export interface BuildPosChatStockPromoDigestParams {
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  kontenPromosiList?: KontenPromosiItem[];
  viaList?: ViaTransaksiSalurItem[];
  promoList?: PromoSalurItem[];
  projects?: Project[];
  gudangList?: GudangLocationData[];
  stokItems?: StokSalurItem[];
  stockIoRecords?: StockInOutSalurRecord[];
  chatAutoRules?: ChatAutoRule[];
  chatAutoLogs?: ChatAutoLogItem[];
  resiList?: ResiItem[];
  templates?: TemplatePMItem[];
  stockFormDraft?: StockFormDraftContext;
}

const MONTH_SHORT_ID = [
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

export function getTodayIndonesianDateLabel(ref: Date = new Date()): string {
  const day = ref.getDate();
  const month = MONTH_SHORT_ID[ref.getMonth()] || 'Jan';
  const year = ref.getFullYear();
  return `${day} ${month} ${year}`;
}

export function getTodayIndonesianShortDate(ref: Date = new Date()): string {
  const day = ref.getDate();
  const month = MONTH_SHORT_ID[ref.getMonth()] || 'Jan';
  const year = String(ref.getFullYear()).slice(-2);
  return `${day} ${month} ${year}`;
}

export function emitPosChatStockPromoUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(POS_CHAT_STOCK_PROMO_UPDATED_EVENT));
}

export function subscribePosChatStockPromoEvents(
  listener: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const events = [
    POS_CHAT_STOCK_PROMO_UPDATED_EVENT,
    POS_KASIR_PRESET_UPDATED_EVENT,
    CHAT_AUTO_UPDATED_EVENT,
    KONTEN_PROMOSI_UPDATED_EVENT,
    'yppln_promo_pm_chat_governance_updated',
    'stok_salur_updated',
    'stock_in_out_updated',
    'sapa_promo_salur_updated',
  ];
  events.forEach((ev) => window.addEventListener(ev, listener));
  return () => {
    events.forEach((ev) => window.removeEventListener(ev, listener));
  };
}

export function computeLiveCatalogSummaryCounts(
  products: SalurProduct[] = getStoredSalurProducts()
): { bukuBerbayar: number; bukuGratis: number; kaos: number } {
  let bukuBerbayar = 0;
  let bukuGratis = 0;
  let kaos = 0;

  products.forEach((p) => {
    const titleLow = (p.title || '').toLowerCase();
    const subLow = (p.subJenis || '').toLowerCase();
    const catLow = (p.category || '').toLowerCase();
    const catsLow = Array.isArray(p.categories)
      ? p.categories.map((c) => String(c).toLowerCase())
      : [];

    const isKaos =
      subLow.includes('kaos') ||
      catLow.includes('kaos') ||
      catsLow.some((c) => c.includes('kaos')) ||
      titleLow.includes('kaos');

    if (isKaos) {
      kaos += 1;
      return;
    }

    const isGratis =
      p.price <= 0 ||
      subLow.includes('tidak berbayar') ||
      subLow.includes('gratis') ||
      catsLow.some((c) => c.includes('tidak berbayar') || c.includes('gratis'));

    if (isGratis) {
      bukuGratis += 1;
    } else {
      bukuBerbayar += 1;
    }
  });

  return { bukuBerbayar, bukuGratis, kaos };
}

export function getAvailableStockInContainer(
  itemName: string,
  containerName: string,
  lokasiGudang: string,
  stokItems: StokSalurItem[] = getStoredStokSalurItems(),
  gudangList: GudangLocationData[] = getStoredGudangSalurData()
): number | null {
  const cleanItem = (itemName || '').trim();
  const cleanCont = (containerName || '').trim().toLowerCase();
  const cleanLok = (lokasiGudang || '').trim().toLowerCase();
  if (!cleanItem || !cleanCont || cleanCont === '-') return null;

  const matchedStok = stokItems.find((si) =>
    isMatchingSalurItem(si.namaItem, cleanItem)
  );
  if (matchedStok && Array.isArray(matchedStok.containers)) {
    const contMatch = matchedStok.containers.find(
      (c) =>
        c.namaContainer.trim().toLowerCase() === cleanCont &&
        (!cleanLok ||
          cleanLok === '-' ||
          c.lokasiGudang.trim().toLowerCase() === cleanLok)
    );
    if (contMatch) return Math.max(0, Number(contMatch.stok) || 0);
  }

  for (const g of gudangList) {
    if (cleanLok && cleanLok !== '-' && g.namaLokasi.trim().toLowerCase() !== cleanLok) {
      continue;
    }
    const c = g.containers.find(
      (ct) => ct.namaContainer.trim().toLowerCase() === cleanCont
    );
    if (c && Array.isArray(c.items)) {
      const it = c.items.find((row) =>
        isMatchingSalurItem(row.namaItem, cleanItem)
      );
      if (it) return Math.max(0, Number(it.stok) || 0);
    }
  }
  return null;
}

export function resolveCanonicalGudangForContainer(
  containerName: string,
  gudangList: GudangLocationData[] = getStoredGudangSalurData()
): string | null {
  const target = (containerName || '').trim().toLowerCase();
  if (!target || target === '-') return null;
  for (const g of gudangList) {
    const found = g.containers.find(
      (c) => c.namaContainer.trim().toLowerCase() === target
    );
    if (found) return g.namaLokasi;
  }
  return null;
}

export function readPosSessionPresetV1(): PosKasirSessionSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(POS_KASIR_SALUR_SESSION_PRESET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as PosKasirSessionSnapshot;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function readPosAuditPresetV2(): PosPresetAuditSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(POS_KASIR_PRESET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as PosPresetAuditSnapshot;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export function writeSyncedPosPresetSnapshots(
  preset: PosKasirSessionSnapshot
): void {
  if (typeof window === 'undefined') return;
  const sanitizedV1 = stripUndefinedForFirestore(preset);
  try {
    localStorage.setItem(
      POS_KASIR_SALUR_SESSION_PRESET_KEY,
      JSON.stringify(sanitizedV1)
    );
    const prevV2 = readPosAuditPresetV2();
    const bridgedV2: PosPresetAuditSnapshot = stripUndefinedForFirestore({
      proyekSapa: preset.proyekSapa,
      stockOutContainer: preset.containerName,
      stockOutLokasi: preset.gudangName,
      promoId: preset.promoId,
      promoName: preset.promoName,
      promoDiscountPercent: prevV2?.promoDiscountPercent ?? 0,
      ekspedisiName: preset.ekspedisi,
      ongkir: preset.ongkir,
      kodeUnikMode: prevV2?.kodeUnikMode ?? 'none',
      currentKodeUnik: prevV2?.currentKodeUnik ?? 0,
      viaName: preset.via,
    });
    localStorage.setItem(
      POS_KASIR_PRESET_STORAGE_KEY,
      JSON.stringify(bridgedV2)
    );
    window.dispatchEvent(new CustomEvent(POS_KASIR_PRESET_UPDATED_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function readPosSessionHistory(): SalurOrder[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(POS_KASIR_SALUR_SESSION_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SalurOrder[]) : [];
  } catch {
    return [];
  }
}

function isLegacySeedDate(raw?: string): boolean {
  const s = (raw || '').trim();
  if (!s) return true;
  const parsed = parseIndonesianDate(s);
  if (!parsed) return true;
  return parsed.getFullYear() <= 2022;
}

function isValidTimeFormat(raw?: string): boolean {
  const s = (raw || '').trim();
  return /^\d{1,2}:\d{2}$/.test(s);
}

export function buildPosChatStockPromoGovernanceDigest(
  params: BuildPosChatStockPromoDigestParams = {}
): PosChatStockPromoDigest {
  const salurItems =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();
  const salurOrders = params.salurOrders ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const kontenList =
    params.kontenPromosiList ?? getKontenPromosiFromStorage();
  const viaList =
    params.viaList && params.viaList.length > 0
      ? params.viaList
      : INITIAL_VIA_TRANSAKSI_SALUR;
  const promoList = params.promoList ?? loadPromoSalur();
  const gudangList =
    params.gudangList && params.gudangList.length > 0
      ? params.gudangList
      : getStoredGudangSalurData();
  const stokItems =
    params.stokItems && params.stokItems.length > 0
      ? params.stokItems
      : getStoredStokSalurItems(salurItems);
  const stockIoRecords =
    params.stockIoRecords && params.stockIoRecords.length > 0
      ? params.stockIoRecords
      : getStoredStockInOutSalur();
  const chatAutoRules = params.chatAutoRules ?? loadChatAutoRules();
  const chatAutoLogs = params.chatAutoLogs ?? loadChatAutoLogs();
  const resiList = params.resiList ?? loadResiItems();
  const templates = params.templates ?? loadTemplatePM();

  const posKasirIssues: PosChatStockPromoIssue[] = [];
  const chatAutoIssues: PosChatStockPromoIssue[] = [];
  const stockFormIssues: PosChatStockPromoIssue[] = [];
  const kontenPromosiIssues: PosChatStockPromoIssue[] = [];

  // =========================================================================
  // PILAR 1: POS KASIR — SPLIT-BRAIN PRESET, KATALOG LIVE & RIWAYAT SESI
  // (Zero overlap with salurCommerceAuditHelper v2 promo/project/catalog ratio)
  // =========================================================================
  const presetV1 = readPosSessionPresetV1();
  const presetV2 = readPosAuditPresetV2();

  if (
    presetV1 &&
    (!presetV2 ||
      presetV2.stockOutContainer !== presetV1.containerName ||
      presetV2.stockOutLokasi !== presetV1.gudangName ||
      presetV2.promoId !== presetV1.promoId ||
      presetV2.proyekSapa !== presetV1.proyekSapa)
  ) {
    posKasirIssues.push({
      id: 'pos-split-brain-preset',
      pillar: 'pos_kasir',
      severity: 'warning',
      title: 'Konfigurasi sesi POS Kasir belum sinkron dengan audit perdagangan',
      detail: `Snapshot preset sesi (${presetV1.containerName} · ${presetV1.gudangName}) berbeda dari snapshot audit lintas modul.`,
      recommendation:
        'Sinkronkan kedua snapshot preset secara otomatis agar audit dan layar kasir membaca konfigurasi yang sama.',
      entityRef: 'Preset POS v1 ↔ v2',
      canAutoFix: true,
      fixActionKey: 'sync_pos_preset',
    });
  }

  if (presetV1) {
    if (isLegacySeedDate(presetV1.tanggal)) {
      posKasirIssues.push({
        id: 'pos-stale-date',
        pillar: 'pos_kasir',
        severity: 'info',
        title: `Tanggal preset POS masih memakai tanggal lama (${presetV1.tanggal})`,
        detail:
          'Transaksi kasir baru berisiko tercatat pada periode tahun lama apabila preset tidak diperbarui.',
        recommendation:
          'Perbarui tanggal default sesi POS ke tanggal hari berjalan.',
        entityRef: presetV1.tanggal || 'Kosong',
        canAutoFix: true,
        fixActionKey: 'update_pos_date',
      });
    }

    const containerExists = gudangList.some(
      (g) =>
        g.namaLokasi.trim().toLowerCase() ===
          presetV1.gudangName.trim().toLowerCase() &&
        g.containers.some(
          (c) =>
            c.namaContainer.trim().toLowerCase() ===
            presetV1.containerName.trim().toLowerCase()
        )
    );
    if (!containerExists && gudangList.length > 0) {
      posKasirIssues.push({
        id: 'pos-ghost-container',
        pillar: 'pos_kasir',
        severity: 'critical',
        title: `Container sesi POS "${presetV1.containerName}" tidak ditemukan di master gudang`,
        detail: `Lokasi "${presetV1.gudangName}" tidak memiliki container tersebut sehingga pemotongan stok saat checkout dapat gagal.`,
        recommendation:
          'Arahkan ulang preset sesi ke container dan gudang aktif yang terdaftar.',
        entityRef: `${presetV1.containerName} · ${presetV1.gudangName}`,
        canAutoFix: true,
        fixActionKey: 'heal_pos_container',
      });
    }

    const viaValid = viaList.some(
      (v) => v.namaVia.trim().toLowerCase() === presetV1.via.trim().toLowerCase()
    );
    if (!viaValid) {
      posKasirIssues.push({
        id: 'pos-invalid-via',
        pillar: 'pos_kasir',
        severity: 'warning',
        title: `Kanal via sesi POS "${presetV1.via}" tidak terdaftar di master Via`,
        detail:
          'Transaksi baru berpotensi memakai nama kanal yang tidak dikenali oleh laporan saluran penjualan.',
        recommendation: 'Reset kanal via sesi POS ke opsi master yang aktif.',
        entityRef: presetV1.via || 'Kosong',
        canAutoFix: true,
        fixActionKey: 'heal_pos_via',
      });
    }

    if (
      presetV1.promoId &&
      presetV1.promoId !== 'none' &&
      !promoList.some((p) => p.id === presetV1.promoId)
    ) {
      posKasirIssues.push({
        id: 'pos-missing-promo',
        pillar: 'pos_kasir',
        severity: 'warning',
        title: `Promo sesi POS "${presetV1.promoName}" sudah tidak ada di daftar promo`,
        detail: 'Referensi promo yatim dapat menyebabkan diskon tidak akurat.',
        recommendation: 'Reset promo sesi POS ke "Tanpa Promo".',
        entityRef: presetV1.promoId,
        canAutoFix: true,
        fixActionKey: 'reset_pos_promo',
      });
    }
  }

  const sessionHistory = readPosSessionHistory();
  if (sessionHistory.length > 0 && salurOrders.length > 0) {
    const orderIdSet = new Set(salurOrders.map((o) => o.id));
    const orphanedHistory = sessionHistory.filter(
      (ho) => !orderIdSet.has(ho.id)
    );
    if (orphanedHistory.length > 0) {
      posKasirIssues.push({
        id: 'pos-orphan-session-history',
        pillar: 'pos_kasir',
        severity: 'info',
        title: `${orphanedHistory.length} riwayat sesi POS tidak lagi ada di buku besar pesanan`,
        detail:
          'Riwayat lokal kasir menyimpan transaksi yang sudah dihapus atau belum tersinkron dengan daftar pesanan utama.',
        recommendation:
          'Rekonsiliasi dan bersihkan riwayat lokal sesi kasir agar akurat.',
        entityRef: `${orphanedHistory.length} entri`,
        canAutoFix: true,
        fixActionKey: 'reconcile_pos_history',
      });
    }

    const stockOrderIdSet = new Set(
      stockIoRecords.map((r) => r.orderId).filter(Boolean)
    );
    const missingStockSessionOrders = sessionHistory.filter(
      (ho) => orderIdSet.has(ho.id) && !stockOrderIdSet.has(ho.id)
    );
    if (missingStockSessionOrders.length > 0) {
      posKasirIssues.push({
        id: 'pos-session-missing-stock-io',
        pillar: 'pos_kasir',
        severity: 'critical',
        title: `${missingStockSessionOrders.length} transaksi sesi POS belum punya log potong stok`,
        detail:
          'Mutasi stok keluar untuk pesanan tersebut tidak ditemukan berdasarkan tautan ID pesanan.',
        recommendation:
          'Buat ulang log mutasi stok keluar secara idempoten dari riwayat sesi POS.',
        entityRef: `${missingStockSessionOrders.length} pesanan`,
        canAutoFix: true,
        fixActionKey: 'backfill_pos_stock_io',
      });
    }
  }

  // =========================================================================
  // PILAR 2: CHAT AUTO — TANGGAL USANG, KANAL MASTER LIVE & LOG/BACKLOG
  // (Zero overlap with promoPmChatGovernanceAuditHelper invalid-via/sync/counter/dup)
  // =========================================================================
  const staleDateRules = chatAutoRules.filter((r) =>
    isLegacySeedDate(r.updatedAt)
  );
  if (staleDateRules.length > 0) {
    chatAutoIssues.push({
      id: 'chat-stale-updated-at',
      pillar: 'chat_auto',
      severity: 'info',
      title: `${staleDateRules.length} aturan Chat Auto masih memakai tanggal pembaruan lama`,
      detail: `Contoh: "${staleDateRules[0].namaAturan}" tercatat diperbarui ${staleDateRules[0].updatedAt || '-'}.`,
      recommendation:
        'Normalkan stempel tanggal pembaruan aturan ke tanggal berjalan saat audit.',
      entityRef: `${staleDateRules.length} aturan`,
      canAutoFix: true,
      fixActionKey: 'normalize_chat_dates',
    });
  }

  const inactiveWithBacklog = chatAutoRules.filter(
    (r) => !r.aktif && (Number(r.totalTertunda) || 0) > 0
  );
  if (inactiveWithBacklog.length > 0) {
    const totalStuck = inactiveWithBacklog.reduce(
      (sum, r) => sum + (Number(r.totalTertunda) || 0),
      0
    );
    chatAutoIssues.push({
      id: 'chat-inactive-backlog',
      pillar: 'chat_auto',
      severity: 'warning',
      title: `${inactiveWithBacklog.length} aturan nonaktif masih menahan ${totalStuck} antrean tertunda`,
      detail: `Aturan seperti "${inactiveWithBacklog[0].namaAturan}" dinonaktifkan namun penghitung antreannya belum di-reset atau dieksekusi.`,
      recommendation:
        'Tandai antrean tertunda aturan nonaktif menjadi 0 agar metrik operasional tetap bersih.',
      entityRef: `${totalStuck} tertunda`,
      canAutoFix: true,
      fixActionKey: 'clear_inactive_backlog',
    });
  }

  const viaIdSet = new Set(viaList.map((v) => v.id));
  const rulesWithStaleViaIds = chatAutoRules.filter(
    (r) =>
      !r.semuaVia &&
      Array.isArray(r.viaIds) &&
      r.viaIds.some((id) => !viaIdSet.has(id))
  );
  if (rulesWithStaleViaIds.length > 0) {
    chatAutoIssues.push({
      id: 'chat-stale-via-ids',
      pillar: 'chat_auto',
      severity: 'warning',
      title: `${rulesWithStaleViaIds.length} aturan Chat Auto menyimpan ID kanal yang sudah tidak aktif`,
      detail:
        'Daftar kanal yang diizinkan mengandung ID yatim di luar master Via Transaksi S-SALUR saat ini.',
      recommendation:
        'Bersihkan ID kanal yang tidak lagi terdaftar secara otomatis.',
      entityRef: `${rulesWithStaleViaIds.length} aturan`,
      canAutoFix: true,
      fixActionKey: 'prune_stale_via_ids',
    });
  }

  const malformedLogs = chatAutoLogs.filter(
    (log) =>
      !String(log.namaPenerima || '').trim() ||
      !String(log.nomorHp || '').trim() ||
      !String(log.isiPesan || '').trim()
  );
  if (malformedLogs.length > 0) {
    chatAutoIssues.push({
      id: 'chat-incomplete-logs',
      pillar: 'chat_auto',
      severity: 'warning',
      title: `${malformedLogs.length} log Chat Auto memiliki nama penerima, nomor HP, atau isi pesan kosong`,
      detail:
        'Catatan riwayat pengiriman tidak lengkap sehingga sulit ditelusuri tim layanan pelanggan.',
      recommendation:
        'Bersihkan entri log kosong atau lengkapi label placeholder yang terverifikasi.',
      entityRef: `${malformedLogs.length} log`,
      canAutoFix: true,
      fixActionKey: 'clean_incomplete_logs',
    });
  }

  const templateIdSet = new Set(templates.map((t) => t.id));
  const unlinkedResiLogs = chatAutoLogs.filter(
    (l) =>
      l.resi &&
      resiList.length > 0 &&
      !resiList.some((r) => r.resi === l.resi) &&
      l.status === 'Terjadwal'
  );
  if (unlinkedResiLogs.length > 0) {
    chatAutoIssues.push({
      id: 'chat-orphan-scheduled-logs',
      pillar: 'chat_auto',
      severity: 'info',
      title: `${unlinkedResiLogs.length} log terjadwal merujuk nomor resi yang sudah tidak ada di daftar resi`,
      detail: 'Pesan terjadwal ini berpotensi gagal atau salah sasaran.',
      recommendation:
        'Ubah status log terjadwal yatim menjadi "Dilewati" agar tidak mengganggu antrean aktif.',
      entityRef: `${unlinkedResiLogs.length} log`,
      canAutoFix: true,
      fixActionKey: 'skip_orphan_scheduled_logs',
    });
  }

  const emptyTemplateSimRefs = chatAutoRules.filter(
    (r) => !r.aktif && r.templatePmId && !templateIdSet.has(r.templatePmId)
  );
  if (emptyTemplateSimRefs.length > 0) {
    chatAutoIssues.push({
      id: 'chat-inactive-missing-tpl',
      pillar: 'chat_auto',
      severity: 'info',
      title: `${emptyTemplateSimRefs.length} aturan nonaktif menunjuk ID template yang belum selaras`,
      detail:
        'Jika aturan ini diaktifkan kembali sewaktu-waktu, simulator pesan dapat menampilkan pratinjau yang keliru.',
      recommendation:
        'Tinjau dan hubungkan aturan ke template aktif pada halaman Template PM.',
      entityRef: `${emptyTemplateSimRefs.length} aturan`,
      canAutoFix: false,
    });
  }

  // =========================================================================
  // PILAR 3: FORM STOCK IN/OUT — VALIDASI PRA-SIMPAN DRAFT & RUTE GUDANG
  // (Zero overlap with stokInOutOngoingGovernanceHelper historical log audit)
  // =========================================================================
  const draft = params.stockFormDraft;
  if (draft) {
    if (isLegacySeedDate(draft.tanggal)) {
      stockFormIssues.push({
        id: 'stock-draft-stale-date',
        pillar: 'stock_form',
        severity: 'info',
        title: `Tanggal form masih memakai tanggal lama (${draft.tanggal || 'kosong'})`,
        detail:
          'Pencatatan mutasi stok baru sebaiknya menggunakan tanggal operasional hari berjalan.',
        recommendation: 'Setel tanggal form ke hari ini dengan 1 klik.',
        entityRef: draft.tanggal || 'Kosong',
        canAutoFix: true,
        fixActionKey: 'set_stock_form_today',
      });
    }

    if (draft.activeTab === 'pindah_container') {
      const combinedUsageBySource = new Map<string, number>();

      draft.transferRows.forEach((row, idx) => {
        const qty = Number(row.jumlah) || 0;
        const srcC = row.sumberContainer.trim();
        const srcL = row.sumberLokasi.trim();
        const dstC = row.tujuanContainer.trim();
        const dstL = row.tujuanLokasi.trim();

        if (
          srcC &&
          dstC &&
          srcC !== '-' &&
          srcC.toLowerCase() === dstC.toLowerCase() &&
          srcL.toLowerCase() === dstL.toLowerCase()
        ) {
          stockFormIssues.push({
            id: `stock-draft-self-transfer:${row.id}`,
            pillar: 'stock_form',
            severity: 'critical',
            title: `Baris #${idx + 1}: Rute sumber dan tujuan identik`,
            detail: `${srcC} (${srcL}) → ${dstC} (${dstL}) tidak menghasilkan perpindahan stok nyata.`,
            recommendation: 'Ubah container tujuan ke rak atau gudang lain.',
            entityRef: `Baris #${idx + 1}`,
            canAutoFix: false,
          });
        }

        const avail = getAvailableStockInContainer(
          draft.namaItem,
          srcC,
          srcL,
          stokItems,
          gudangList
        );
        if (avail !== null && qty > avail) {
          stockFormIssues.push({
            id: `stock-draft-overdraft:${row.id}`,
            pillar: 'stock_form',
            severity: 'critical',
            title: `Baris #${idx + 1}: Jumlah transfer (${qty}) melebihi stok sumber (${avail})`,
            detail: `Stok "${draft.namaItem}" di ${srcC} (${srcL}) hanya tersisa ${avail} unit.`,
            recommendation:
              'Sesuaikan jumlah transfer ke batas stok tersedia aktual.',
            entityRef: `${srcC} (${avail} tersedia)`,
            canAutoFix: true,
            fixActionKey: `clamp_row:${row.id}:${avail}`,
          });
        }

        const srcKey = `${srcC.toLowerCase()}||${srcL.toLowerCase()}`;
        combinedUsageBySource.set(
          srcKey,
          (combinedUsageBySource.get(srcKey) || 0) + qty
        );
      });

      combinedUsageBySource.forEach((totalQty, srcKey) => {
        const [srcC, srcL] = srcKey.split('||');
        const matchingRows = draft.transferRows.filter(
          (r) =>
            `${r.sumberContainer.trim().toLowerCase()}||${r.sumberLokasi
              .trim()
              .toLowerCase()}` === srcKey
        );
        if (matchingRows.length > 1) {
          const avail = getAvailableStockInContainer(
            draft.namaItem,
            srcC,
            srcL,
            stokItems,
            gudangList
          );
          if (avail !== null && totalQty > avail) {
            stockFormIssues.push({
              id: `stock-draft-multi-overdraft:${srcKey}`,
              pillar: 'stock_form',
              severity: 'critical',
              title: `Gabungan ${matchingRows.length} baris dari "${matchingRows[0].sumberContainer}" (${totalQty}) melebihi stok (${avail})`,
              detail:
                'Beberapa baris transfer mengambil stok dari container sumber yang sama secara bersamaan.',
              recommendation:
                'Kurangi total jumlah lintas baris agar tidak menyebabkan saldo minus.',
              entityRef: matchingRows[0].sumberContainer,
              canAutoFix: false,
            });
          }
        }
      });
    } else {
      draft.cetakRows.forEach((row, idx) => {
        const qCetak = Number(row.jumlahPercetakan) || 0;
        const qTujuan = Number(row.jumlahTujuan) || 0;

        if (qCetak > 0 && qTujuan > 0 && qCetak !== qTujuan) {
          stockFormIssues.push({
            id: `stock-draft-cetak-mismatch:${row.id}`,
            pillar: 'stock_form',
            severity: 'warning',
            title: `Baris Cetak #${idx + 1}: Jumlah cetak (${qCetak}) ≠ alokasi tujuan (${qTujuan})`,
            detail:
              'Selisih antara jumlah hasil cetak dan jumlah yang dimasukkan ke gudang dapat menimbulkan selisih buku besar.',
            recommendation: 'Samakan jumlah alokasi tujuan dengan jumlah cetak.',
            entityRef: `Baris #${idx + 1}`,
            canAutoFix: true,
            fixActionKey: `sync_cetak_qty:${row.id}`,
          });
        }

        if (row.tujuanContainer.trim()) {
          const canonicalLok = resolveCanonicalGudangForContainer(
            row.tujuanContainer,
            gudangList
          );
          if (
            canonicalLok &&
            canonicalLok.trim().toLowerCase() !==
              row.tujuanLokasi.trim().toLowerCase()
          ) {
            stockFormIssues.push({
              id: `stock-draft-lokasi-mismatch:${row.id}`,
              pillar: 'stock_form',
              severity: 'warning',
              title: `Baris Cetak #${idx + 1}: Gudang tujuan tidak cocok dengan master container`,
              detail: `Container "${row.tujuanContainer}" terdaftar di "${canonicalLok}", bukan "${row.tujuanLokasi || 'Kosong'}".`,
              recommendation:
                'Perbarui otomatis lokasi gudang sesuai master container aktif.',
              entityRef: row.tujuanContainer,
              canAutoFix: true,
              fixActionKey: `resolve_cetak_lok:${row.id}:${canonicalLok}`,
            });
          }
        }

        if ((qCetak > 0 || qTujuan > 0) && !row.namaPercetakan.trim()) {
          stockFormIssues.push({
            id: `stock-draft-empty-printer:${row.id}`,
            pillar: 'stock_form',
            severity: 'warning',
            title: `Baris Cetak #${idx + 1}: Nama percetakan masih kosong`,
            detail:
              'Catatan cetak baru tanpa nama vendor menyulitkan pelacakan biaya dan riwayat pengadaan.',
            recommendation: 'Pilih nama percetakan terdaftar sebelum menyimpan.',
            entityRef: `Baris #${idx + 1}`,
            canAutoFix: false,
          });
        }
      });
    }
  } else {
    // Summary mode (e.g. Beranda): detect stock records missing container/gudang mapping
    const unmappedContainerLogs = stockIoRecords.filter((rec) => {
      const dstC = (rec.tujuanContainer || '').trim();
      const dstL = (rec.tujuanLokasi || '').trim();
      if (!dstC || dstC === '-' || !dstL || dstL === '-') return false;
      const canonical = resolveCanonicalGudangForContainer(dstC, gudangList);
      return (
        Boolean(canonical) &&
        canonical!.trim().toLowerCase() !== dstL.toLowerCase()
      );
    });
    if (unmappedContainerLogs.length > 0) {
      stockFormIssues.push({
        id: 'stock-summary-lokasi-drift',
        pillar: 'stock_form',
        severity: 'info',
        title: `${unmappedContainerLogs.length} riwayat Stock In/Out memiliki label gudang berbeda dari master container`,
        detail:
          'Buka Form Stock In/Out untuk memastikan pengisian baru tervalidasi otomatis terhadap lokasi master gudang.',
        recommendation:
          'Gunakan validasi pra-simpan di Form Stock In/Out saat mencatat mutasi berikutnya.',
        entityRef: `${unmappedContainerLogs.length} log`,
        canAutoFix: false,
      });
    }
  }

  // =========================================================================
  // PILAR 4: KONTEN PROMOSI — KPI AKTUAL, HARDCODED 100 & KEWAJARAN METRIK
  // (Zero overlap with promoPmChatGovernanceAuditHelper attribution/window/broken target/zero reach)
  // =========================================================================
  const liveCatalogCounts = computeLiveCatalogSummaryCounts(salurItems);

  kontenList.forEach((k) => {
    const hasEmptyTargets = !k.targetItems || k.targetItems.length === 0;
    if (hasEmptyTargets) {
      kontenPromosiIssues.push({
        id: `promo-empty-targets:${k.id}`,
        pillar: 'konten_promosi',
        severity: 'warning',
        title: `Konten "${k.judul}" belum memilih item katalog target`,
        detail:
          'Tanpa item target, pelacakan transaksi promosi tidak dapat mencocokkan penjualan yang relevan.',
        recommendation:
          'Pilih minimal 1 item katalog dari daftar produk live.',
        entityRef: k.judul,
        canAutoFix: false,
      });
    }

    const badTimes: string[] = [];
    if (k.ig && (k.ig.reach > 0 || k.ig.like > 0) && !isValidTimeFormat(k.ig.jam)) {
      badTimes.push('Instagram');
    }
    if (
      k.tiktok &&
      (k.tiktok.reach > 0 || k.tiktok.like > 0) &&
      !isValidTimeFormat(k.tiktok.jam)
    ) {
      badTimes.push('TikTok');
    }
    if (k.jarkom && k.jarkom.reach > 0 && !isValidTimeFormat(k.jarkom.jam)) {
      badTimes.push('Jarkom');
    }
    if (badTimes.length > 0) {
      kontenPromosiIssues.push({
        id: `promo-bad-time:${k.id}`,
        pillar: 'konten_promosi',
        severity: 'info',
        title: `Jam tayang kanal pada "${k.judul}" belum berformat JJ:MM`,
        detail: `Kanal terdampak: ${badTimes.join(', ')}.`,
        recommendation: 'Normalkan format jam tayang kosong menjadi 11:00.',
        entityRef: k.judul,
        canAutoFix: true,
        fixActionKey: `normalize_promo_time:${k.id}`,
      });
    }

    const suspiciousChannels: string[] = [];
    if (k.ig && k.ig.reach > 0) {
      const eng =
        (k.ig.like || 0) +
        (k.ig.comment || 0) +
        (k.ig.share || 0) +
        (k.ig.saved || 0);
      if (eng > k.ig.reach) {
        suspiciousChannels.push(`IG (${eng} interaksi > ${k.ig.reach} reach)`);
      }
    }
    if (k.tiktok && k.tiktok.reach > 0) {
      const eng =
        (k.tiktok.like || 0) +
        (k.tiktok.comment || 0) +
        (k.tiktok.share || 0) +
        (k.tiktok.saved || 0);
      if (eng > k.tiktok.reach) {
        suspiciousChannels.push(
          `TikTok (${eng} interaksi > ${k.tiktok.reach} reach)`
        );
      }
    }
    if (suspiciousChannels.length > 0) {
      kontenPromosiIssues.push({
        id: `promo-metric-ratio:${k.id}`,
        pillar: 'konten_promosi',
        severity: 'warning',
        title: `Rasio interaksi "${k.judul}" melebihi jangkauan (reach)`,
        detail: `Anomali angka terdeteksi: ${suspiciousChannels.join(' · ')}.`,
        recommendation:
          'Periksa kembali input reach & interaksi di modal edit konten promosi.',
        entityRef: k.judul,
        canAutoFix: false,
      });
    }

    if (k.transaksiCount === 100 && salurOrders.length > 0) {
      const liveMatch = checkTransaksiRealTime(
        k,
        salurOrders,
        donasiOrders,
        transaksiAjarList
      );
      if (liveMatch.totalCount !== 100) {
        kontenPromosiIssues.push({
          id: `promo-hardcoded-100:${k.id}`,
          pillar: 'konten_promosi',
          severity: 'warning',
          title: `Jumlah transaksi "${k.judul}" tertahan di angka statis 100`,
          detail: `Perhitungan langsung menemukan ${liveMatch.totalCount} transaksi cocok (sebelumnya selalu tertimpa angka 100 saat menyimpan).`,
          recommendation:
            'Sinkronkan jumlah transaksi ke hasil perhitungan langsung dengan 1 klik.',
          entityRef: `${k.judul} (aktual: ${liveMatch.totalCount})`,
          canAutoFix: true,
          fixActionKey: `sync_promo_tx_count:${k.id}`,
        });
      }
    }
  });

  const allIssues = [
    ...posKasirIssues,
    ...chatAutoIssues,
    ...stockFormIssues,
    ...kontenPromosiIssues,
  ];
  const criticalCount = allIssues.filter((i) => i.severity === 'critical').length;
  const autoFixableCount = allIssues.filter((i) => i.canAutoFix).length;

  return {
    posKasirIssues,
    chatAutoIssues,
    stockFormIssues,
    kontenPromosiIssues,
    allIssues,
    pillar1IssueCount: posKasirIssues.length,
    pillar2IssueCount: chatAutoIssues.length,
    pillar3IssueCount: stockFormIssues.length,
    pillar4IssueCount: kontenPromosiIssues.length,
    totalIssueCount: allIssues.length,
    criticalCount,
    autoFixableCount,
    liveCatalogCounts,
  };
}

// ============================================================================
// 1-CLICK HEALERS (IDEMPOTENT, SANITIZED, EVENT-DRIVEN)
// ============================================================================

export function executeOneClickHealPosKasir(params: {
  salurOrders?: SalurOrder[];
  viaList?: ViaTransaksiSalurItem[];
  promoList?: PromoSalurItem[];
  gudangList?: GudangLocationData[];
  stockIoRecords?: StockInOutSalurRecord[];
  actorName?: string;
}): {
  presetSynced: boolean;
  dateUpdated: boolean;
  containerHealed: boolean;
  viaHealed: boolean;
  promoReset: boolean;
  historyPruned: number;
  stockBackfilled: number;
} {
  const salurOrders = params.salurOrders ?? [];
  const viaList =
    params.viaList && params.viaList.length > 0
      ? params.viaList
      : INITIAL_VIA_TRANSAKSI_SALUR;
  const promoList = params.promoList ?? loadPromoSalur();
  const gudangList =
    params.gudangList && params.gudangList.length > 0
      ? params.gudangList
      : getStoredGudangSalurData();
  const stockIoRecords =
    params.stockIoRecords && params.stockIoRecords.length > 0
      ? params.stockIoRecords
      : getStoredStockInOutSalur();

  let presetSynced = false;
  let dateUpdated = false;
  let containerHealed = false;
  let viaHealed = false;
  let promoReset = false;
  let historyPruned = 0;
  let stockBackfilled = 0;

  const existingV1 = readPosSessionPresetV1();
  if (existingV1) {
    const nextPreset: PosKasirSessionSnapshot = { ...existingV1 };

    if (isLegacySeedDate(nextPreset.tanggal)) {
      nextPreset.tanggal = getTodayIndonesianDateLabel();
      dateUpdated = true;
    }

    const containerExists = gudangList.some(
      (g) =>
        g.namaLokasi.trim().toLowerCase() ===
          nextPreset.gudangName.trim().toLowerCase() &&
        g.containers.some(
          (c) =>
            c.namaContainer.trim().toLowerCase() ===
            nextPreset.containerName.trim().toLowerCase()
        )
    );
    if (!containerExists && gudangList.length > 0) {
      const firstGudangWithContainer = gudangList.find(
        (g) => g.containers && g.containers.length > 0
      );
      if (firstGudangWithContainer) {
        nextPreset.gudangName = firstGudangWithContainer.namaLokasi;
        nextPreset.containerName =
          firstGudangWithContainer.containers[0].namaContainer;
        containerHealed = true;
      }
    }

    if (
      !viaList.some(
        (v) =>
          v.namaVia.trim().toLowerCase() === nextPreset.via.trim().toLowerCase()
      ) &&
      viaList.length > 0
    ) {
      nextPreset.via = viaList[0].namaVia;
      viaHealed = true;
    }

    if (
      nextPreset.promoId &&
      nextPreset.promoId !== 'none' &&
      !promoList.some((p) => p.id === nextPreset.promoId)
    ) {
      nextPreset.promoId = 'none';
      nextPreset.promoName = 'Tanpa Promo';
      promoReset = true;
    }

    writeSyncedPosPresetSnapshots(nextPreset);
    presetSynced = true;
  }

  const sessionHistory = readPosSessionHistory();
  if (sessionHistory.length > 0 && salurOrders.length > 0) {
    const orderIdSet = new Set(salurOrders.map((o) => o.id));
    const filteredHistory = sessionHistory.filter((ho) =>
      orderIdSet.has(ho.id)
    );
    historyPruned = sessionHistory.length - filteredHistory.length;
    if (historyPruned > 0 && typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          POS_KASIR_SALUR_SESSION_HISTORY_KEY,
          JSON.stringify(
            filteredHistory.map((h) => stripUndefinedForFirestore(h))
          )
        );
      } catch {
        // ignore storage errors
      }
    }

    const stockOrderIdSet = new Set(
      stockIoRecords.map((r) => r.orderId).filter(Boolean)
    );
    const activePreset = readPosSessionPresetV1();
    filteredHistory.forEach((ho) => {
      if (!stockOrderIdSet.has(ho.id) && Array.isArray(ho.items)) {
        ho.items.forEach((it, idx) => {
          const rec: StockInOutSalurRecord = stripUndefinedForFirestore({
            id: `stock-io-pos-heal-${ho.id}-${idx}`,
            tanggal: ho.date || getTodayIndonesianDateLabel(),
            sumberContainer: activePreset?.containerName || 'Container Stand - 01',
            sumberLokasi: activePreset?.gudangName || 'Stand Vihara Buddhayana',
            namaItem: it.title,
            jumlah: it.quantity || 1,
            tujuanContainer: '-',
            tujuanLokasi: '-',
            jenisPerubahan: 'Penjualan',
            keterangan: `Rekonsiliasi stok otomatis dari riwayat POS No. ${ho.orderNumber}`,
            orderId: ho.id,
            orderNumber: ho.orderNumber,
            noResi: ho.ekspedisi?.noResi,
          });
          applyStockMovement(rec);
          stockBackfilled += 1;
        });
      }
    });
  }

  emitPosChatStockPromoUpdated();
  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'POS-KASIR-HEAL-ALL',
    recordTitle: 'Perbaikan 1-Klik POS Kasir S-SALUR',
    actionType: 'Ubah',
    field: 'Preset, Riwayat Sesi & Mutasi Stok POS',
    oldValue: 'Anomali sesi/riwayat POS',
    newValue: `preset=${presetSynced ? 'ok' : 'skip'}, tanggal=${dateUpdated}, kontainer=${containerHealed}, via=${viaHealed}, riwayat=${historyPruned}, stok=${stockBackfilled}`,
    alasan: 'Aksi perbaikan otomatis Kendali Terpadu POS Kasir',
    author: params.actorName || 'Admin YPPLN',
  });

  return {
    presetSynced,
    dateUpdated,
    containerHealed,
    viaHealed,
    promoReset,
    historyPruned,
    stockBackfilled,
  };
}

export function executeOneClickHealChatAuto(params: {
  viaList?: ViaTransaksiSalurItem[];
  resiList?: ResiItem[];
  syncToListPm?: boolean;
  actorName?: string;
}): {
  datesNormalized: number;
  backlogsCleared: number;
  viaIdsPruned: number;
  logsCleaned: number;
  orphanLogsSkipped: number;
  syncedToListPm: boolean;
} {
  const viaList =
    params.viaList && params.viaList.length > 0
      ? params.viaList
      : INITIAL_VIA_TRANSAKSI_SALUR;
  const resiList = params.resiList ?? loadResiItems();
  const viaIdSet = new Set(viaList.map((v) => v.id));
  const todayStr = getTodayIndonesianDateLabel();

  let datesNormalized = 0;
  let backlogsCleared = 0;
  let viaIdsPruned = 0;
  let logsCleaned = 0;
  let orphanLogsSkipped = 0;

  const rules = loadChatAutoRules();
  const updatedRules = rules.map((r) => {
    let next = { ...r };
    if (isLegacySeedDate(next.updatedAt)) {
      next.updatedAt = todayStr;
      datesNormalized += 1;
    }
    if (!next.aktif && (Number(next.totalTertunda) || 0) > 0) {
      backlogsCleared += Number(next.totalTertunda) || 0;
      next.totalTertunda = 0;
    }
    if (!next.semuaVia && Array.isArray(next.viaIds)) {
      const validIds = next.viaIds.filter((id) => viaIdSet.has(id));
      if (validIds.length !== next.viaIds.length) {
        viaIdsPruned += next.viaIds.length - validIds.length;
        next.viaIds = validIds;
      }
    }
    return stripUndefinedForFirestore(next);
  });
  saveChatAutoRules(updatedRules);

  const logs = loadChatAutoLogs();
  const updatedLogs = logs.map((l) => {
    let next = { ...l };
    let touched = false;
    if (!String(next.namaPenerima || '').trim()) {
      next.namaPenerima = 'Penerima Tidak Tercatat';
      touched = true;
    }
    if (!String(next.nomorHp || '').trim()) {
      next.nomorHp = '-';
      touched = true;
    }
    if (!String(next.isiPesan || '').trim()) {
      next.isiPesan = '(Isi pesan belum tersedia)';
      touched = true;
    }
    if (touched) logsCleaned += 1;

    if (
      next.status === 'Terjadwal' &&
      next.resi &&
      resiList.length > 0 &&
      !resiList.some((r) => r.resi === next.resi)
    ) {
      next.status = 'Dilewati';
      next.alasanStatus = 'Dilewati otomatis: nomor resi tidak lagi terdaftar.';
      orphanLogsSkipped += 1;
    }
    return stripUndefinedForFirestore(next);
  });
  saveChatAutoLogs(updatedLogs);

  let syncedToListPm = false;
  if (params.syncToListPm) {
    syncChatAutoRulesToListPM(updatedRules, resiList);
    syncedToListPm = true;
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHAT_AUTO_UPDATED_EVENT));
  }
  emitPosChatStockPromoUpdated();
  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'CHAT-AUTO-HEAL-ALL',
    recordTitle: 'Perbaikan 1-Klik Chat Auto Khusus S-SALUR',
    actionType: 'Ubah',
    field: 'Aturan, Kanal Via & Log Pengiriman',
    oldValue: 'Anomali tanggal/backlog/log Chat Auto',
    newValue: `${datesNormalized} tanggal, ${backlogsCleared} antrean, ${viaIdsPruned} via, ${logsCleaned} log, ${orphanLogsSkipped} resi yatim`,
    alasan: 'Aksi perbaikan otomatis Kendali Terpadu Chat Auto',
    author: params.actorName || 'Admin YPPLN',
  });

  return {
    datesNormalized,
    backlogsCleared,
    viaIdsPruned,
    logsCleaned,
    orphanLogsSkipped,
    syncedToListPm,
  };
}

export function executeOneClickHealKontenPromosi(params: {
  items?: KontenPromosiItem[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  onUpdateItems?: (updated: KontenPromosiItem[]) => void;
  actorName?: string;
}): {
  timesNormalized: number;
  txCountsSynced: number;
} {
  const sourceItems = params.items ?? getKontenPromosiFromStorage();
  const salurOrders = params.salurOrders ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];

  let timesNormalized = 0;
  let txCountsSynced = 0;

  const updatedItems = sourceItems.map((item) => {
    const next: KontenPromosiItem = {
      ...item,
      ig: { ...item.ig },
      tiktok: { ...item.tiktok },
      jarkom: { ...item.jarkom },
    };

    if (
      (next.ig.reach > 0 || next.ig.like > 0) &&
      !isValidTimeFormat(next.ig.jam)
    ) {
      next.ig.jam = '11:00';
      timesNormalized += 1;
    }
    if (
      (next.tiktok.reach > 0 || next.tiktok.like > 0) &&
      !isValidTimeFormat(next.tiktok.jam)
    ) {
      next.tiktok.jam = '11:00';
      timesNormalized += 1;
    }
    if (next.jarkom.reach > 0 && !isValidTimeFormat(next.jarkom.jam)) {
      next.jarkom.jam = '11:00';
      timesNormalized += 1;
    }

    if (next.transaksiCount === 100 && salurOrders.length > 0) {
      const liveMatch = checkTransaksiRealTime(
        next,
        salurOrders,
        donasiOrders,
        transaksiAjarList
      );
      if (liveMatch.totalCount !== 100) {
        next.transaksiCount = liveMatch.totalCount;
        txCountsSynced += 1;
      }
    }

    return stripUndefinedForFirestore(next);
  });

  saveKontenPromosiToStorage(updatedItems);
  params.onUpdateItems?.(updatedItems);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(KONTEN_PROMOSI_UPDATED_EVENT));
  }
  emitPosChatStockPromoUpdated();
  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'KONTEN-PROMOSI-HEAL-ALL',
    recordTitle: 'Perbaikan 1-Klik Konten Promosi',
    actionType: 'Ubah',
    field: 'Jam Tayang & Hitungan Transaksi Aktual',
    oldValue: 'Format jam / angka statis 100',
    newValue: `${timesNormalized} jam dinormalkan, ${txCountsSynced} hitungan transaksi disinkronkan`,
    alasan: 'Aksi perbaikan otomatis Kendali Terpadu Konten Promosi',
    author: params.actorName || 'Admin YPPLN',
  });

  return { timesNormalized, txCountsSynced };
}

export function executeOneClickHealAllPosChatStockPromo(params: {
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  kontenPromosiList?: KontenPromosiItem[];
  viaList?: ViaTransaksiSalurItem[];
  promoList?: PromoSalurItem[];
  gudangList?: GudangLocationData[];
  resiList?: ResiItem[];
  onUpdateKontenPromosiList?: (updated: KontenPromosiItem[]) => void;
  actorName?: string;
}): {
  posFixed: number;
  chatFixed: number;
  promoFixed: number;
} {
  const posRes = executeOneClickHealPosKasir({
    salurOrders: params.salurOrders,
    viaList: params.viaList,
    promoList: params.promoList,
    gudangList: params.gudangList,
    actorName: params.actorName,
  });
  const chatRes = executeOneClickHealChatAuto({
    viaList: params.viaList,
    resiList: params.resiList,
    syncToListPm: false,
    actorName: params.actorName,
  });
  const promoRes = executeOneClickHealKontenPromosi({
    items: params.kontenPromosiList,
    salurOrders: params.salurOrders,
    donasiOrders: params.donasiOrders,
    transaksiAjarList: params.transaksiAjarList,
    onUpdateItems: params.onUpdateKontenPromosiList,
    actorName: params.actorName,
  });

  return {
    posFixed:
      (posRes.dateUpdated ? 1 : 0) +
      (posRes.containerHealed ? 1 : 0) +
      (posRes.viaHealed ? 1 : 0) +
      (posRes.promoReset ? 1 : 0) +
      posRes.historyPruned +
      posRes.stockBackfilled,
    chatFixed:
      chatRes.datesNormalized +
      chatRes.backlogsCleared +
      chatRes.viaIdsPruned +
      chatRes.logsCleaned +
      chatRes.orphanLogsSkipped,
    promoFixed: promoRes.timesNormalized + promoRes.txCountsSynced,
  };
}
