import {
  ContainerItemAllocation,
  GudangLocationData,
  LokasiStokItemSalur,
  StockInOutSalurRecord,
  StokSalurItem,
  addLokasiStokSalur,
  getRealtimeStockForSalurProduct,
  getStoredGudangSalurData,
  getStoredLokasiStokSalur,
  getStoredStockInOutSalur,
  getStoredStokSalurItems,
  isMatchingSalurItem,
  normalizeSalurItemTitle,
  saveStoredGudangSalurData,
  saveStoredStockInOutSalur,
  saveStoredStokSalurItems,
} from '../stokSalurData';
import {
  INITIAL_MODAL_SALUR_ITEMS,
  MODAL_SALUR_STORAGE_KEY,
  ModalSalurConnectedMutasi,
  ModalSalurItem,
  ModalSalurYearGroup,
  recalculateModalSalurItem,
  syncModalSalurWithOrders,
} from '../modalSalurData';
import {
  OngoingItemSalurCard,
  getOngoingItemSalurFromStorage,
} from '../ongoingItemSalurData';
import {
  PercetakanSalurItem,
  getStoredPercetakanSalur,
  saveStoredPercetakanSalur,
} from '../percetakanSalurData';
import {
  INITIAL_SALUR_ORDERS,
  SalurOrder,
  SalurProduct,
  getStoredSalurProducts,
} from '../salurData';
import { MutasiItem, MutasiLinkedTransaction } from '../types';
import {
  ONGOING_SALUR_UPDATED_EVENT,
  PrintProcurementDigest,
  buildPrintProcurementDigest,
} from './printProcurementProjectionHelper';
import { dispatchAuditEvent } from './auditEventBus';

export const INVENTORY_MODAL_AUDIT_UPDATED_EVENT =
  'sapa_inventory_modal_audit_updated';
export const MODAL_SALUR_UPDATED_EVENT = 'sapa_modal_salur_updated';

export function emitInventoryModalAuditUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(INVENTORY_MODAL_AUDIT_UPDATED_EVENT));
  window.dispatchEvent(new Event(MODAL_SALUR_UPDATED_EVENT));
  window.dispatchEvent(new Event('stok_salur_updated'));
  window.dispatchEvent(new Event('stock_in_out_updated'));
  window.dispatchEvent(new Event(ONGOING_SALUR_UPDATED_EVENT));
}

export interface DuplicateStokItemGroup {
  id: string;
  normalizedTitle: string;
  displayTitle: string;
  primaryItem: StokSalurItem;
  duplicateItems: StokSalurItem[];
  totalRowsCount: number;
  mergedStockTotal: number;
  mergedLocationCount: number;
  mergedContainerCount: number;
  severity: 'kritis';
  reason: string;
}

export interface StokHeaderContainerDrift {
  id: string;
  stokItem: StokSalurItem;
  headerStok: number;
  containerSum: number;
  gudangSum: number | null;
  headerLokasiCount: number;
  actualLokasiCount: number;
  headerContainerCount: number;
  actualContainerCount: number;
  severity: 'kritis' | 'tinjau';
  reason: string;
}

export interface LokasiAnomalyItem {
  id: string;
  rawLocationName: string;
  canonicalLocationName?: string;
  anomalyType: 'casing_drift' | 'unregistered_location' | 'empty_warehouse';
  occurrencesCount: number;
  sources: string[];
  severity: 'kritis' | 'tinjau';
  reason: string;
}

export interface StockIoLogAnomalyItem {
  id: string;
  record: StockInOutSalurRecord;
  anomalyType:
    | 'item_title_drift'
    | 'location_casing_drift'
    | 'missing_order_ref'
    | 'invalid_qty_or_container';
  suggestedItemTitle?: string;
  suggestedSumberLokasi?: string;
  suggestedTujuanLokasi?: string;
  severity: 'kritis' | 'tinjau';
  reason: string;
}

export interface ModalStockDriftItem {
  id: string;
  modalItem: ModalSalurItem;
  modalStok: number;
  liveGudangStok: number;
  severity: 'kritis' | 'tinjau';
  reason: string;
}

export interface ModalVariantTotalDriftItem {
  id: string;
  modalItem: ModalSalurItem;
  currentYangKitaBayar: number;
  recalculatedYangKitaBayar: number;
  currentJml: number;
  recalculatedJml: number;
  severity: 'kritis' | 'tinjau';
  reason: string;
}

export interface ModalMutasiMatchCandidate {
  id: string;
  modalItem: ModalSalurItem;
  yearGroup: ModalSalurYearGroup;
  mutasi: MutasiItem;
  targetAmount: number;
  matchScore: number;
  reason: string;
}

export interface ModalUnlinkedPendingItem {
  id: string;
  modalItem: ModalSalurItem;
  yearGroup: ModalSalurYearGroup;
  unpaidAmount: number;
  hasSchedule: boolean;
  severity: 'kritis' | 'tinjau';
  reason: string;
}

export interface DoneOngoingMissingModalItem {
  id: string;
  card: OngoingItemSalurCard;
  targetYear: string;
  estimatedQty: number;
  estimatedPrintCostRp: number;
  existingModalItem: ModalSalurItem | null;
  severity: 'kritis' | 'tinjau';
  reason: string;
}

export interface PercetakanProfileGapItem {
  id: string;
  percetakan: PercetakanSalurItem;
  missingFields: string[];
  hasUnformattedPhone: boolean;
  normalizedPhone?: string;
  severity: 'kritis' | 'tinjau';
  reason: string;
}

export interface InventoryModalPrintAuditDigest {
  stokItems: StokSalurItem[];
  gudangList: GudangLocationData[];
  lokasiList: LokasiStokItemSalur[];
  stockIoRecords: StockInOutSalurRecord[];
  modalItems: ModalSalurItem[];
  ongoingCards: OngoingItemSalurCard[];
  percetakanList: PercetakanSalurItem[];
  printDigest: PrintProcurementDigest;

  // Pillar 1: Stok Gudang & Lokasi
  duplicateStokGroups: DuplicateStokItemGroup[];
  headerContainerDrifts: StokHeaderContainerDrift[];
  locationAnomalies: LokasiAnomalyItem[];
  normalizeableLocationCount: number;
  unregisteredLocationCount: number;

  // Pillar 2: Stock In/Out Logs
  stockIoAnomalies: StockIoLogAnomalyItem[];
  fixableStockIoCount: number;

  // Pillar 3: Modal & Mutasi Biaya
  modalStockDrifts: ModalStockDriftItem[];
  modalVariantDrifts: ModalVariantTotalDriftItem[];
  modalMutasiCandidates: ModalMutasiMatchCandidate[];
  modalUnlinkedPendings: ModalUnlinkedPendingItem[];
  modalMissingScheduleCount: number;

  // Pillar 4: Cetak Ulang & Master Percetakan
  doneMissingModals: DoneOngoingMissingModalItem[];
  percetakanProfileGaps: PercetakanProfileGapItem[];
  normalizablePercetakanPhoneCount: number;

  // Totals
  totalPillar1Count: number;
  totalPillar2Count: number;
  totalPillar3Count: number;
  totalPillar4Count: number;
  totalAllIssues: number;
}

const NON_WAREHOUSE_LOCATION_NAMES = new Set([
  '-',
  '',
  'percetakan',
  'customer',
  'warehouse',
  'donasi',
  'penjualan',
  'rusak',
  'hilang',
  'pembeli',
]);

function isExcludedExternalLocation(loc?: string): boolean {
  const clean = (loc || '').trim().toLowerCase();
  return NON_WAREHOUSE_LOCATION_NAMES.has(clean);
}

export function loadStoredModalSalurItems(): ModalSalurItem[] {
  try {
    const raw = localStorage.getItem(MODAL_SALUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed loading modal salur items:', e);
  }
  return INITIAL_MODAL_SALUR_ITEMS;
}

export function saveStoredModalSalurItems(items: ModalSalurItem[]): void {
  try {
    localStorage.setItem(MODAL_SALUR_STORAGE_KEY, JSON.stringify(items));
    emitInventoryModalAuditUpdated();
  } catch (e) {
    console.error('Failed saving modal salur items:', e);
  }
}

function loadFallbackMutasiItems(): MutasiItem[] {
  try {
    const raw = localStorage.getItem('mutasi_items_data_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function extractYearFromCard(card: OngoingItemSalurCard): string {
  const candidates = [card.selesaiAt, card.targetTerbit, card.createdAt];
  for (const text of candidates) {
    if (!text) continue;
    const match = text.match(/(20\d{2})/);
    if (match) return match[1];
  }
  return String(new Date().getFullYear());
}

function normalizePhoneDisplay(raw: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed || trimmed === '-') return trimmed;
  let digits = trimmed.replace(/[^\d+]/g, '');
  if (digits.startsWith('+62')) digits = '0' + digits.slice(3);
  else if (digits.startsWith('62') && digits.length >= 10) digits = '0' + digits.slice(2);
  if (digits.startsWith('08') && digits.length >= 10 && digits.length <= 13) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  return trimmed.replace(/\s+/g, ' ');
}

function mergeContainerAllocations(
  rows: StokSalurItem[]
): ContainerItemAllocation[] {
  const map = new Map<string, ContainerItemAllocation>();
  rows.forEach((row) => {
    (row.containers || []).forEach((c) => {
      const key = `${(c.namaContainer || '').trim().toLowerCase()}__${(
        c.lokasiGudang || ''
      )
        .trim()
        .toLowerCase()}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, { ...c });
      } else if ((Number(c.stok) || 0) > (Number(existing.stok) || 0)) {
        map.set(key, {
          ...existing,
          stok: Number(c.stok) || 0,
        });
      }
    });
  });
  return Array.from(map.values());
}

export function buildInventoryModalPrintAuditDigest(params?: {
  salurProducts?: SalurProduct[];
  salurOrders?: SalurOrder[];
  stokItems?: StokSalurItem[];
  gudangList?: GudangLocationData[];
  lokasiList?: LokasiStokItemSalur[];
  stockIoRecords?: StockInOutSalurRecord[];
  modalItems?: ModalSalurItem[];
  ongoingCards?: OngoingItemSalurCard[];
  percetakanList?: PercetakanSalurItem[];
  mutasiItems?: MutasiItem[];
}): InventoryModalPrintAuditDigest {
  const salurProducts = params?.salurProducts?.length
    ? params.salurProducts
    : getStoredSalurProducts();
  const salurOrders = params?.salurOrders?.length
    ? params.salurOrders
    : INITIAL_SALUR_ORDERS;
  const stokItems = params?.stokItems?.length
    ? params.stokItems
    : getStoredStokSalurItems(salurProducts);
  const gudangList = params?.gudangList?.length
    ? params.gudangList
    : getStoredGudangSalurData();
  const lokasiList = params?.lokasiList?.length
    ? params.lokasiList
    : getStoredLokasiStokSalur();
  const stockIoRecords = params?.stockIoRecords?.length
    ? params.stockIoRecords
    : getStoredStockInOutSalur();
  const rawModalItems = params?.modalItems?.length
    ? params.modalItems
    : loadStoredModalSalurItems();
  const mutasiItems = params?.mutasiItems?.length
    ? params.mutasiItems
    : loadFallbackMutasiItems();
  const modalItems = syncModalSalurWithOrders(
    rawModalItems,
    salurOrders,
    mutasiItems
  );
  const ongoingCards = params?.ongoingCards?.length
    ? params.ongoingCards
    : getOngoingItemSalurFromStorage();
  const percetakanList = params?.percetakanList?.length
    ? params.percetakanList
    : getStoredPercetakanSalur();

  const printDigest = buildPrintProcurementDigest({
    salurProducts,
    salurOrders,
    stokItems,
    gudangList,
    ongoingCards,
    percetakanList,
  });

  // ---------------------------------------------------------------------------
  // PILLAR 1: DUPLIKAT STOK, DRIFT HEADER VS KONTAINER, & ANOMALI LOKASI
  // ---------------------------------------------------------------------------
  const duplicateStokGroups: DuplicateStokItemGroup[] = [];
  const stokGroupsByTitle = new Map<string, StokSalurItem[]>();
  stokItems.forEach((si) => {
    const key = normalizeSalurItemTitle(si.namaItem || '');
    if (!key) return;
    const arr = stokGroupsByTitle.get(key) || [];
    arr.push(si);
    stokGroupsByTitle.set(key, arr);
  });

  stokGroupsByTitle.forEach((group, normTitle) => {
    if (group.length <= 1) return;
    const sorted = [...group].sort((a, b) => {
      const aHasDup = a.id.includes('dup') || a.productId.includes('dup') ? 1 : 0;
      const bHasDup = b.id.includes('dup') || b.productId.includes('dup') ? 1 : 0;
      if (aHasDup !== bHasDup) return aHasDup - bHasDup;
      return (b.containers?.length || 0) - (a.containers?.length || 0);
    });
    const primaryItem = sorted[0];
    const duplicateItems = sorted.slice(1);
    const mergedContainers = mergeContainerAllocations(sorted);
    const mergedStockTotal = mergedContainers.reduce(
      (s, c) => s + (Number(c.stok) || 0),
      0
    );
    const mergedLocSet = new Set(
      mergedContainers
        .map((c) => (c.lokasiGudang || '').trim().toLowerCase())
        .filter(Boolean)
    );
    duplicateStokGroups.push({
      id: `dup-stok-${normTitle}`,
      normalizedTitle: normTitle,
      displayTitle: primaryItem.namaItem,
      primaryItem,
      duplicateItems,
      totalRowsCount: group.length,
      mergedStockTotal,
      mergedLocationCount: mergedLocSet.size,
      mergedContainerCount: mergedContainers.length,
      severity: 'kritis',
      reason: `Terdapat ${group.length} baris stok duplikat untuk "${primaryItem.namaItem}" (${duplicateItems
        .map((d) => d.productId || d.id)
        .join(', ')}) yang berisiko menggandakan hitungan stok.`,
    });
  });

  const gudangItemSumByTitle = new Map<string, number>();
  gudangList.forEach((g) => {
    g.containers.forEach((c) => {
      c.items.forEach((it) => {
        const key = normalizeSalurItemTitle(it.namaItem || '');
        if (!key) return;
        gudangItemSumByTitle.set(
          key,
          (gudangItemSumByTitle.get(key) || 0) + (Number(it.stok) || 0)
        );
      });
    });
  });

  const headerContainerDrifts: StokHeaderContainerDrift[] = [];
  stokItems.forEach((si) => {
    const containers = si.containers || [];
    const containerSum = containers.reduce(
      (sum, c) => sum + (Number(c.stok) || 0),
      0
    );
    const uniqueLocs = new Set(
      containers
        .map((c) => (c.lokasiGudang || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const actualLokasiCount = uniqueLocs.size;
    const actualContainerCount = containers.length;
    const normTitle = normalizeSalurItemTitle(si.namaItem || '');
    const gudangSum = gudangItemSumByTitle.has(normTitle)
      ? gudangItemSumByTitle.get(normTitle)!
      : null;

    const headerMismatch =
      si.stok !== containerSum ||
      si.jumlahLokasi !== actualLokasiCount ||
      si.jumlahContainer !== actualContainerCount;
    const gudangMismatch =
      gudangSum !== null &&
      !duplicateStokGroups.some((d) => d.normalizedTitle === normTitle) &&
      gudangSum !== containerSum;

    if (headerMismatch || gudangMismatch) {
      const reasons: string[] = [];
      if (si.stok !== containerSum) {
        reasons.push(`Total header (${si.stok}) ≠ kontainer (${containerSum})`);
      }
      if (si.jumlahLokasi !== actualLokasiCount || si.jumlahContainer !== actualContainerCount) {
        reasons.push(
          `Metadata ${si.jumlahLokasi} lok/${si.jumlahContainer} cont ≠ aktual ${actualLokasiCount} lok/${actualContainerCount} cont`
        );
      }
      if (gudangMismatch && gudangSum !== null) {
        reasons.push(`Stok gudang (${gudangSum}) ≠ kontainer item (${containerSum})`);
      }
      headerContainerDrifts.push({
        id: `hdr-drift-${si.id}`,
        stokItem: si,
        headerStok: si.stok,
        containerSum,
        gudangSum,
        headerLokasiCount: si.jumlahLokasi,
        actualLokasiCount,
        headerContainerCount: si.jumlahContainer,
        actualContainerCount,
        severity: si.stok !== containerSum || gudangMismatch ? 'kritis' : 'tinjau',
        reason: reasons.join(' · '),
      });
    }
  });

  // Location anomalies across StokSalurItem, GudangLocationData, and StockInOutSalurRecord
  const canonicalLokasiMap = new Map<string, string>();
  lokasiList.forEach((l) => {
    const clean = (l.lokasi || '').trim();
    if (clean) canonicalLokasiMap.set(clean.toLowerCase(), clean);
  });

  const locVariantTracker = new Map<
    string,
    { rawVariants: Set<string>; sources: Set<string>; count: number }
  >();
  const registerSeenLoc = (rawLoc: string | undefined, sourceLabel: string) => {
    const trimmed = (rawLoc || '').trim();
    if (!trimmed || isExcludedExternalLocation(trimmed)) return;
    const lower = trimmed.toLowerCase();
    const existing = locVariantTracker.get(lower) || {
      rawVariants: new Set<string>(),
      sources: new Set<string>(),
      count: 0,
    };
    existing.rawVariants.add(trimmed);
    existing.sources.add(sourceLabel);
    existing.count += 1;
    locVariantTracker.set(lower, existing);
  };

  stokItems.forEach((si) => {
    (si.containers || []).forEach((c) =>
      registerSeenLoc(c.lokasiGudang, 'Stok Item')
    );
  });
  gudangList.forEach((g) => registerSeenLoc(g.namaLokasi, 'Gudang'));
  stockIoRecords.forEach((r) => {
    registerSeenLoc(r.sumberLokasi, 'Stock In/Out');
    registerSeenLoc(r.tujuanLokasi, 'Stock In/Out');
  });

  const locationAnomalies: LokasiAnomalyItem[] = [];
  let normalizeableLocationCount = 0;
  let unregisteredLocationCount = 0;

  locVariantTracker.forEach((info, lowerKey) => {
    const canonical = canonicalLokasiMap.get(lowerKey);
    const variants = Array.from(info.rawVariants);
    if (!canonical) {
      unregisteredLocationCount += 1;
      locationAnomalies.push({
        id: `loc-unreg-${lowerKey}`,
        rawLocationName: variants[0],
        anomalyType: 'unregistered_location',
        occurrencesCount: info.count,
        sources: Array.from(info.sources),
        severity: 'kritis',
        reason: `Lokasi "${variants[0]}" dipakai pada ${info.count} catatan (${Array.from(
          info.sources
        ).join(', ')}) namun belum terdaftar di Master Lokasi Stok.`,
      });
    } else {
      const nonCanonicalVariants = variants.filter((v) => v !== canonical);
      if (nonCanonicalVariants.length > 0) {
        normalizeableLocationCount += 1;
        locationAnomalies.push({
          id: `loc-case-${lowerKey}`,
          rawLocationName: nonCanonicalVariants[0],
          canonicalLocationName: canonical,
          anomalyType: 'casing_drift',
          occurrencesCount: info.count,
          sources: Array.from(info.sources),
          severity: 'tinjau',
          reason: `Penulisan lokasi "${nonCanonicalVariants.join(
            '", "'
          )}" berbeda kapitalisasi/spasi dari master "${canonical}" (${Array.from(
            info.sources
          ).join(', ')}).`,
        });
      }
    }
  });

  // Also check registered locations that have 0 containers in GudangLocationData
  lokasiList.forEach((lok) => {
    const matchingGudang = gudangList.find(
      (g) => g.namaLokasi.toLowerCase() === lok.lokasi.toLowerCase()
    );
    if (!matchingGudang || matchingGudang.containers.length === 0) {
      locationAnomalies.push({
        id: `loc-empty-${lok.id}`,
        rawLocationName: lok.lokasi,
        canonicalLocationName: lok.lokasi,
        anomalyType: 'empty_warehouse',
        occurrencesCount: 0,
        sources: ['Master Lokasi'],
        severity: 'tinjau',
        reason: `Lokasi gudang "${lok.lokasi}" belum memiliki kontainer atau alokasi stok aktif.`,
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PILLAR 2: AUDIT LOG STOCK IN/OUT
  // ---------------------------------------------------------------------------
  const canonicalTitleMap = new Map<string, string>();
  salurProducts.forEach((p) => {
    canonicalTitleMap.set(normalizeSalurItemTitle(p.title), p.title);
  });
  stokItems.forEach((si) => {
    const key = normalizeSalurItemTitle(si.namaItem);
    if (key && !canonicalTitleMap.has(key)) {
      canonicalTitleMap.set(key, si.namaItem);
    }
  });

  const stockIoAnomalies: StockIoLogAnomalyItem[] = [];
  let fixableStockIoCount = 0;

  stockIoRecords.forEach((rec) => {
    const rawItem = (rec.namaItem || '').trim();
    const normItem = normalizeSalurItemTitle(rawItem);
    const canonicalTitle = canonicalTitleMap.get(normItem);
    const titleMismatch =
      Boolean(canonicalTitle) &&
      rawItem.toLowerCase() !== canonicalTitle!.toLowerCase();

    const sLoc = (rec.sumberLokasi || '').trim();
    const tLoc = (rec.tujuanLokasi || '').trim();
    const canonicalS = !isExcludedExternalLocation(sLoc)
      ? canonicalLokasiMap.get(sLoc.toLowerCase())
      : undefined;
    const canonicalT = !isExcludedExternalLocation(tLoc)
      ? canonicalLokasiMap.get(tLoc.toLowerCase())
      : undefined;
    const locCasingMismatch =
      (Boolean(canonicalS) && canonicalS !== sLoc) ||
      (Boolean(canonicalT) && canonicalT !== tLoc);

    if (titleMismatch || locCasingMismatch) {
      fixableStockIoCount += 1;
      const parts: string[] = [];
      if (titleMismatch && canonicalTitle) {
        parts.push(`Judul "${rawItem}" → "${canonicalTitle}"`);
      }
      if (canonicalS && canonicalS !== sLoc) {
        parts.push(`Sumber "${sLoc}" → "${canonicalS}"`);
      }
      if (canonicalT && canonicalT !== tLoc) {
        parts.push(`Tujuan "${tLoc}" → "${canonicalT}"`);
      }
      stockIoAnomalies.push({
        id: `sio-ref-${rec.id}`,
        record: rec,
        anomalyType: titleMismatch ? 'item_title_drift' : 'location_casing_drift',
        suggestedItemTitle: titleMismatch ? canonicalTitle : undefined,
        suggestedSumberLokasi:
          canonicalS && canonicalS !== sLoc ? canonicalS : undefined,
        suggestedTujuanLokasi:
          canonicalT && canonicalT !== tLoc ? canonicalT : undefined,
        severity: titleMismatch ? 'kritis' : 'tinjau',
        reason: `Referensi log tidak seragam: ${parts.join(' · ')}`,
      });
      return;
    }

    if ((Number(rec.jumlah) || 0) <= 0 || ((rec.sumberContainer === '-' || !rec.sumberContainer) && (rec.tujuanContainer === '-' || !rec.tujuanContainer))) {
      stockIoAnomalies.push({
        id: `sio-invalid-${rec.id}`,
        record: rec,
        anomalyType: 'invalid_qty_or_container',
        severity: 'kritis',
        reason: `Log pergerakan "${rec.namaItem}" (${rec.tanggal}) memiliki kuantitas ${rec.jumlah} atau sumber/tujuan kontainer kosong.`,
      });
      return;
    }

    if (
      rec.jenisPerubahan.toLowerCase().includes('penjualan') &&
      !rec.orderNumber &&
      !rec.orderId
    ) {
      stockIoAnomalies.push({
        id: `sio-order-${rec.id}`,
        record: rec,
        anomalyType: 'missing_order_ref',
        severity: 'tinjau',
        reason: `Log penjualan "${rec.namaItem}" (${rec.jumlah} pcs · ${rec.tanggal}) belum tertaut nomor Order S-SALUR.`,
      });
    }
  });

  // ---------------------------------------------------------------------------
  // PILLAR 3: MODAL ITEM, VARIAN ROYALTI & REKONSILIASI MUTASI DEBIT
  // ---------------------------------------------------------------------------
  const modalStockDrifts: ModalStockDriftItem[] = [];
  const modalVariantDrifts: ModalVariantTotalDriftItem[] = [];
  const modalMutasiCandidates: ModalMutasiMatchCandidate[] = [];
  const modalUnlinkedPendings: ModalUnlinkedPendingItem[] = [];
  let modalMissingScheduleCount = 0;

  const alreadyLinkedMutasiIds = new Set<string>();
  modalItems.forEach((m) => {
    (m.yearGroups || []).forEach((yg) => {
      (yg.connectedMutasiList || []).forEach((c) => {
        if (c.mutasiId) alreadyLinkedMutasiIds.add(c.mutasiId);
      });
    });
  });

  modalItems.forEach((mItem) => {
    const matchedProduct =
      salurProducts.find((p) => p.id === mItem.productId) ||
      salurProducts.find((p) => isMatchingSalurItem(p.title, mItem.title));

    const liveStock = getRealtimeStockForSalurProduct(
      {
        id: matchedProduct?.id || mItem.productId,
        title: mItem.title,
        code: matchedProduct?.code,
      },
      stokItems
    );

    if (liveStock !== (Number(mItem.stok) || 0)) {
      modalStockDrifts.push({
        id: `mod-stok-${mItem.id}`,
        modalItem: mItem,
        modalStok: Number(mItem.stok) || 0,
        liveGudangStok: liveStock,
        severity: Math.abs(liveStock - (Number(mItem.stok) || 0)) >= 20 ? 'kritis' : 'tinjau',
        reason: `Stok di Modal Item (${mItem.stok} pcs) tidak sinkron dengan stok gudang aktual (${liveStock} pcs).`,
      });
    }

    const recalced = recalculateModalSalurItem(mItem);
    if (
      recalced.yangKitaBayar !== mItem.yangKitaBayar ||
      recalced.jml !== mItem.jml ||
      recalced.mutasiSummaryBadgeColor !== mItem.mutasiSummaryBadgeColor
    ) {
      modalVariantDrifts.push({
        id: `mod-var-${mItem.id}`,
        modalItem: mItem,
        currentYangKitaBayar: mItem.yangKitaBayar,
        recalculatedYangKitaBayar: recalced.yangKitaBayar,
        currentJml: mItem.jml,
        recalculatedJml: recalced.jml,
        severity: 'kritis',
        reason: `Total modal/royalti (${mItem.yangKitaBayar.toLocaleString('id-ID')}) atau jumlah (${mItem.jml}) tidak sesuai rincian tahun/varian (${recalced.yangKitaBayar.toLocaleString('id-ID')} · ${recalced.jml} pcs).`,
      });
    }

    const titleTokens = normalizeSalurItemTitle(mItem.title)
      .split(/\s+/)
      .filter((t) => t.length >= 4);

    (mItem.yearGroups || []).forEach((yg) => {
      if (yg.mutasiBadgeColor !== 'red') return;
      const connectedPaid = (yg.connectedMutasiList || []).reduce(
        (s, c) => s + (Number(c.nominal) || 0),
        0
      );
      const unpaid = Math.max(0, (Number(yg.yangKitaBayar) || 0) - connectedPaid);
      const targetAmount = unpaid > 0 ? unpaid : Number(yg.yangKitaBayar) || 0;
      if (targetAmount <= 0) return;

      const hasSchedule = Boolean(
        (yg.jadwalPembayaranRoyalti && yg.jadwalPembayaranRoyalti.trim() && yg.jadwalPembayaranRoyalti.trim() !== '-') ||
          (mItem.jadwalPembayaranRoyalti && mItem.jadwalPembayaranRoyalti.trim() && mItem.jadwalPembayaranRoyalti.trim() !== '-')
      );
      if (!hasSchedule) modalMissingScheduleCount += 1;

      let bestMutasi: MutasiItem | null = null;
      let bestScore = 0;

      mutasiItems.forEach((mut) => {
        if (mut.type !== 'DB') return;
        if (alreadyLinkedMutasiIds.has(mut.id)) return;
        const usedDb = (mut.linkedTransactions || []).reduce(
          (s, l) => s + Math.abs(l.nominalAkhir || 0),
          0
        );
        const remainingDb = Math.max(0, Math.abs(mut.amount || 0) - usedDb);
        if (remainingDb < targetAmount * 0.8) return;

        let score = 0;
        const mutAbs = Math.abs(mut.amount || 0);
        if (Math.abs(mutAbs - targetAmount) < 1 || Math.abs(remainingDb - targetAmount) < 1) {
          score += 65;
        } else if (Math.abs(mutAbs - targetAmount) <= 5000) {
          score += 45;
        } else {
          return;
        }

        const desc = `${mut.keteranganBank || ''} ${mut.catatan || ''}`.toLowerCase();
        if (
          desc.includes('royalti') ||
          desc.includes('cetak') ||
          desc.includes('percetakan') ||
          desc.includes('penerbit')
        ) {
          score += 15;
        }
        if (titleTokens.some((tok) => desc.includes(tok))) {
          score += 20;
        }
        if (yg.tahun && desc.includes(yg.tahun)) {
          score += 10;
        }

        if (score > bestScore) {
          bestScore = score;
          bestMutasi = mut;
        }
      });

      if (bestMutasi && bestScore >= 65) {
        const chosen = bestMutasi as MutasiItem;
        modalMutasiCandidates.push({
          id: `mod-match-${mItem.id}-${yg.id}`,
          modalItem: mItem,
          yearGroup: yg,
          mutasi: chosen,
          targetAmount,
          matchScore: Math.min(100, bestScore),
          reason: `Kandidat Mutasi Debit ${chosen.bankAccount} (${chosen.date}) Rp${Math.abs(
            chosen.amount
          ).toLocaleString('id-ID')} siap ditautkan (${Math.min(100, bestScore)}%).`,
        });
      } else {
        modalUnlinkedPendings.push({
          id: `mod-unlinked-${mItem.id}-${yg.id}`,
          modalItem: mItem,
          yearGroup: yg,
          unpaidAmount: targetAmount,
          hasSchedule,
          severity: targetAmount >= 1000000 || !hasSchedule ? 'kritis' : 'tinjau',
          reason: hasSchedule
            ? `Sisa kewajiban Modal/Royalti ${yg.tahun} sebesar Rp${targetAmount.toLocaleString(
                'id-ID'
              )} belum terhubung mutasi debit (Jadwal: ${
                yg.jadwalPembayaranRoyalti || mItem.jadwalPembayaranRoyalti
              }).`
            : `Kewajiban Modal/Royalti ${yg.tahun} Rp${targetAmount.toLocaleString(
                'id-ID'
              )} belum terhubung mutasi debit & belum memiliki jadwal bayar.`,
        });
      }
    });
  });

  // ---------------------------------------------------------------------------
  // PILLAR 4: CETAK ULANG, JEMBATAN ONGOING DONE -> MODAL & PERCETAKAN
  // ---------------------------------------------------------------------------
  const doneMissingModals: DoneOngoingMissingModalItem[] = [];
  ongoingCards
    .filter((c) => c.stage === 'done')
    .forEach((card) => {
      const targetYear = extractYearFromCard(card);
      const existingModal =
        modalItems.find((m) => isMatchingSalurItem(m.title, card.namaItem)) || null;
      const alreadyHasYear = existingModal
        ? existingModal.yearGroups.some((yg) => yg.tahun === targetYear)
        : false;

      if (!existingModal || !alreadyHasYear) {
        const qty = Number(card.targetEksemplar) || 500;
        const matchedProd = salurProducts.find((p) =>
          isMatchingSalurItem(p.title, card.namaItem)
        );
        const unitSell = matchedProd?.price || 65000;
        const estCost = Math.round(qty * unitSell * 0.25);
        doneMissingModals.push({
          id: `done-modal-${card.id}`,
          card,
          targetYear,
          estimatedQty: qty,
          estimatedPrintCostRp: estCost,
          existingModalItem: existingModal,
          severity: 'kritis',
          reason: existingModal
            ? `Cetak ulang "${card.namaItem}" (${qty.toLocaleString(
                'id-ID'
              )} eks · ${targetYear}) berstatus Selesai, namun tahun ${targetYear} belum tercatat di Modal Item.`
            : `Cetak baru "${card.namaItem}" (${qty.toLocaleString(
                'id-ID'
              )} eks) sudah Selesai di papan Ongoing, namun kartu Modal Item belum dibuat.`,
        });
      }
    });

  const percetakanProfileGaps: PercetakanProfileGapItem[] = [];
  let normalizablePercetakanPhoneCount = 0;

  percetakanList.forEach((p) => {
    const missingFields: string[] = [];
    if (!p.kontak || !p.kontak.trim() || p.kontak.trim() === '-') {
      missingFields.push('Nama PIC/Kontak');
    }
    if (!p.telepon || !p.telepon.trim() || p.telepon.trim() === '-') {
      missingFields.push('No. Telepon');
    }
    if (!p.alamat || !p.alamat.trim() || p.alamat.trim() === '-') {
      missingFields.push('Alamat Lengkap');
    }
    const normalizedPhone = normalizePhoneDisplay(p.telepon || '');
    const hasUnformattedPhone = Boolean(
      p.telepon && p.telepon.trim() !== '-' && normalizedPhone !== p.telepon
    );
    if (hasUnformattedPhone) normalizablePercetakanPhoneCount += 1;

    if (missingFields.length > 0 || hasUnformattedPhone) {
      percetakanProfileGaps.push({
        id: `vendor-gap-${p.id}`,
        percetakan: p,
        missingFields,
        hasUnformattedPhone,
        normalizedPhone: hasUnformattedPhone ? normalizedPhone : undefined,
        severity: missingFields.length > 0 ? 'kritis' : 'tinjau',
        reason:
          missingFields.length > 0
            ? `Vendor "${p.namaPercetakan}" belum melengkapi: ${missingFields.join(', ')}.`
            : `Format nomor telepon vendor "${p.namaPercetakan}" (${p.telepon}) dapat dirapikan ke ${normalizedPhone}.`,
      });
    }
  });

  const totalPillar1Count =
    duplicateStokGroups.length +
    headerContainerDrifts.length +
    locationAnomalies.length;
  const totalPillar2Count = stockIoAnomalies.length;
  const totalPillar3Count =
    modalStockDrifts.length +
    modalVariantDrifts.length +
    modalMutasiCandidates.length +
    modalUnlinkedPendings.length;
  const totalPillar4Count =
    printDigest.reprintRecommendations.length +
    printDigest.unreceivedDoneCards.length +
    doneMissingModals.length +
    percetakanProfileGaps.length;

  return {
    stokItems,
    gudangList,
    lokasiList,
    stockIoRecords,
    modalItems,
    ongoingCards,
    percetakanList,
    printDigest,
    duplicateStokGroups,
    headerContainerDrifts,
    locationAnomalies,
    normalizeableLocationCount,
    unregisteredLocationCount,
    stockIoAnomalies,
    fixableStockIoCount,
    modalStockDrifts,
    modalVariantDrifts,
    modalMutasiCandidates,
    modalUnlinkedPendings,
    modalMissingScheduleCount,
    doneMissingModals,
    percetakanProfileGaps,
    normalizablePercetakanPhoneCount,
    totalPillar1Count,
    totalPillar2Count,
    totalPillar3Count,
    totalPillar4Count,
    totalAllIssues:
      totalPillar1Count +
      totalPillar2Count +
      totalPillar3Count +
      totalPillar4Count,
  };
}

// -----------------------------------------------------------------------------
// 1-CLICK CORRECTIVE ACTION EXECUTORS
// -----------------------------------------------------------------------------

export function executeOneClickMergeDuplicateStokItems(
  salurProducts?: SalurProduct[],
  actorName: string = 'Admin Gudang S-SALUR'
): { mergedGroupsCount: number; removedDuplicateRows: number } {
  const currentStok = getStoredStokSalurItems(salurProducts);
  const byTitle = new Map<string, StokSalurItem[]>();
  currentStok.forEach((si) => {
    const key = normalizeSalurItemTitle(si.namaItem || '');
    const arr = byTitle.get(key) || [];
    arr.push(si);
    byTitle.set(key, arr);
  });

  let mergedGroupsCount = 0;
  let removedDuplicateRows = 0;
  const nextStok: StokSalurItem[] = [];

  byTitle.forEach((group) => {
    if (group.length <= 1) {
      nextStok.push(group[0]);
      return;
    }
    mergedGroupsCount += 1;
    removedDuplicateRows += group.length - 1;
    const sorted = [...group].sort((a, b) => {
      const aDup = a.id.includes('dup') || a.productId.includes('dup') ? 1 : 0;
      const bDup = b.id.includes('dup') || b.productId.includes('dup') ? 1 : 0;
      if (aDup !== bDup) return aDup - bDup;
      return (b.containers?.length || 0) - (a.containers?.length || 0);
    });
    const primary = sorted[0];
    const mergedContainers = mergeContainerAllocations(sorted);
    const totalStok = mergedContainers.reduce(
      (s, c) => s + (Number(c.stok) || 0),
      0
    );
    const uniqueLocs = new Set(
      mergedContainers
        .map((c) => (c.lokasiGudang || '').trim().toLowerCase())
        .filter(Boolean)
    );
    nextStok.push({
      ...primary,
      containers: mergedContainers,
      stok: totalStok,
      jumlahLokasi: uniqueLocs.size,
      jumlahContainer: mergedContainers.length,
    });
  });

  if (removedDuplicateRows > 0) {
    saveStoredStokSalurItems(nextStok);
    emitInventoryModalAuditUpdated();
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `MERGE-STOK-${Date.now()}`,
      recordTitle: `Gabung ${removedDuplicateRows} Baris Duplikat Stok Item`,
      actionType: 'Merge',
      field: 'Master Stok Item S-SALUR',
      oldValue: `${removedDuplicateRows} entri stok duplikat`,
      newValue: `${mergedGroupsCount} item digabung rapi dengan kontainer unik`,
      alasan:
        'Pembersihan otomatis 1-klik duplikasi item pada daftar Stok S-SALUR',
      author: actorName,
    });
  }

  return { mergedGroupsCount, removedDuplicateRows };
}

export function executeOneClickSyncStokHeaderAndGudang(
  salurProducts?: SalurProduct[],
  actorName: string = 'Admin Gudang S-SALUR'
): { syncedStokItemsCount: number; syncedGudangCount: number } {
  const currentStok = getStoredStokSalurItems(salurProducts);
  let syncedStokItemsCount = 0;

  const updatedStok = currentStok.map((si) => {
    const containers = si.containers || [];
    const containerSum = containers.reduce(
      (s, c) => s + (Number(c.stok) || 0),
      0
    );
    const uniqueLocs = new Set(
      containers
        .map((c) => (c.lokasiGudang || '').trim().toLowerCase())
        .filter(Boolean)
    );
    if (
      si.stok !== containerSum ||
      si.jumlahLokasi !== uniqueLocs.size ||
      si.jumlahContainer !== containers.length
    ) {
      syncedStokItemsCount += 1;
      return {
        ...si,
        stok: containerSum,
        jumlahLokasi: uniqueLocs.size,
        jumlahContainer: containers.length,
      };
    }
    return si;
  });

  const currentGudangs = getStoredGudangSalurData();
  let syncedGudangCount = 0;
  const updatedGudangs = currentGudangs.map((g) => {
    let totalGudangStok = 0;
    const distinctTitles = new Set<string>();
    const nextContainers = (g.containers || []).map((c) => {
      const nextItems = (c.items || []).map((it) => {
        const matchedSi = updatedStok.find(
          (si) =>
            isMatchingSalurItem(si.namaItem, it.namaItem) ||
            (it.itemId && si.productId === it.itemId)
        );
        const matchedCont = matchedSi?.containers.find(
          (sc) =>
            sc.lokasiGudang.toLowerCase() === g.namaLokasi.toLowerCase() &&
            sc.namaContainer.toLowerCase() === c.namaContainer.toLowerCase()
        );
        const nextStokVal =
          matchedCont !== undefined
            ? Number(matchedCont.stok) || 0
            : Number(it.stok) || 0;
        totalGudangStok += nextStokVal;
        if (it.namaItem) distinctTitles.add(it.namaItem.toLowerCase());
        return { ...it, stok: nextStokVal };
      });
      const contSum = nextItems.reduce((s, it) => s + (Number(it.stok) || 0), 0);
      return {
        ...c,
        items: nextItems,
        stokNumber: contSum,
        stokDisplay: contSum.toLocaleString('id-ID'),
      };
    });

    const nextJudulCount = distinctTitles.size;
    const nextContCount = nextContainers.length;
    if (
      g.stokNumber !== totalGudangStok ||
      g.judulItem !== nextJudulCount ||
      g.jumlahContainer !== nextContCount
    ) {
      syncedGudangCount += 1;
    }

    return {
      ...g,
      containers: nextContainers,
      stokNumber: totalGudangStok,
      stokDisplay: totalGudangStok.toLocaleString('id-ID'),
      judulItem: nextJudulCount,
      jumlahContainer: nextContCount,
    };
  });

  if (syncedStokItemsCount > 0 || syncedGudangCount > 0) {
    saveStoredStokSalurItems(updatedStok);
    saveStoredGudangSalurData(updatedGudangs);
    emitInventoryModalAuditUpdated();
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `SYNC-STOK-HDR-${Date.now()}`,
      recordTitle: `Sinkron ${syncedStokItemsCount} Header Item & ${syncedGudangCount} Gudang`,
      actionType: 'Ubah',
      field: 'Sinkronisasi Total Stok Item vs Kontainer & Gudang',
      oldValue: 'Selisih header/kontainer gudang',
      newValue: `${syncedStokItemsCount} item & ${syncedGudangCount} gudang diselaraskan`,
      alasan:
        'Rekalkulasi otomatis 1-klik agar angka stok item, kontainer, dan gudang 100% identik',
      author: actorName,
    });
  }

  return { syncedStokItemsCount, syncedGudangCount };
}

export function executeOneClickNormalizeLocationsAndLogs(
  salurProducts?: SalurProduct[],
  actorName: string = 'Admin Gudang S-SALUR'
): { normalizedCount: number; registeredLocationsCount: number } {
  const lokasiList = getStoredLokasiStokSalur();
  const canonicalLokasiMap = new Map<string, { nama: string; jenis: string }>();
  lokasiList.forEach((l) => {
    const clean = (l.lokasi || '').trim();
    if (clean) {
      canonicalLokasiMap.set(clean.toLowerCase(), {
        nama: clean,
        jenis: l.jenisLokasi || 'Gudang YPPLN',
      });
    }
  });

  const stokItems = getStoredStokSalurItems(salurProducts);
  const gudangs = getStoredGudangSalurData();
  const stockIo = getStoredStockInOutSalur();

  // Register missing warehouse locations first if needed
  let registeredLocationsCount = 0;
  const seenMissing = new Map<string, string>();
  stokItems.forEach((si) => {
    (si.containers || []).forEach((c) => {
      const raw = (c.lokasiGudang || '').trim();
      if (
        raw &&
        !isExcludedExternalLocation(raw) &&
        !canonicalLokasiMap.has(raw.toLowerCase()) &&
        !seenMissing.has(raw.toLowerCase())
      ) {
        seenMissing.set(raw.toLowerCase(), raw);
      }
    });
  });

  seenMissing.forEach((rawName) => {
    const created = addLokasiStokSalur({
      lokasi: rawName,
      jenisLokasi: 'Gudang YPPLN',
      keterangan: 'Didaftarkan otomatis 1-klik dari alokasi kontainer aktif',
    });
    canonicalLokasiMap.set(created.lokasi.toLowerCase(), {
      nama: created.lokasi,
      jenis: created.jenisLokasi,
    });
    registeredLocationsCount += 1;
  });

  let normalizedCount = 0;

  // Normalize StokSalurItem container locations
  const nextStok = stokItems.map((si) => {
    let changed = false;
    const nextContainers = (si.containers || []).map((c) => {
      const canon = canonicalLokasiMap.get(
        (c.lokasiGudang || '').trim().toLowerCase()
      );
      if (canon && canon.nama !== c.lokasiGudang) {
        changed = true;
        normalizedCount += 1;
        return { ...c, lokasiGudang: canon.nama, jenisLokasi: canon.jenis };
      }
      return c;
    });
    return changed ? { ...si, containers: nextContainers } : si;
  });

  // Normalize GudangLocationData locations
  const nextGudangs = gudangs.map((g) => {
    const canon = canonicalLokasiMap.get(
      (g.namaLokasi || '').trim().toLowerCase()
    );
    if (canon && canon.nama !== g.namaLokasi) {
      normalizedCount += 1;
      return {
        ...g,
        namaLokasi: canon.nama,
        jenisLokasi: canon.jenis,
        containers: g.containers.map((c) => ({
          ...c,
          lokasiGudang: canon.nama,
          jenisLokasi: canon.jenis,
        })),
      };
    }
    return g;
  });

  // Normalize StockInOutSalurRecord item titles + location casing
  const products = salurProducts?.length
    ? salurProducts
    : getStoredSalurProducts();
  const titleMap = new Map<string, string>();
  products.forEach((p) => titleMap.set(normalizeSalurItemTitle(p.title), p.title));
  nextStok.forEach((si) => {
    const key = normalizeSalurItemTitle(si.namaItem);
    if (key && !titleMap.has(key)) titleMap.set(key, si.namaItem);
  });

  const nextStockIo = stockIo.map((rec) => {
    let next = { ...rec };
    let changed = false;
    const normTitle = normalizeSalurItemTitle(rec.namaItem || '');
    const canonTitle = titleMap.get(normTitle);
    if (canonTitle && rec.namaItem.toLowerCase() !== canonTitle.toLowerCase()) {
      next.namaItem = canonTitle;
      changed = true;
    }
    const canonS = !isExcludedExternalLocation(rec.sumberLokasi)
      ? canonicalLokasiMap.get((rec.sumberLokasi || '').trim().toLowerCase())
      : undefined;
    if (canonS && canonS.nama !== rec.sumberLokasi) {
      next.sumberLokasi = canonS.nama;
      changed = true;
    }
    const canonT = !isExcludedExternalLocation(rec.tujuanLokasi)
      ? canonicalLokasiMap.get((rec.tujuanLokasi || '').trim().toLowerCase())
      : undefined;
    if (canonT && canonT.nama !== rec.tujuanLokasi) {
      next.tujuanLokasi = canonT.nama;
      changed = true;
    }
    if (changed) normalizedCount += 1;
    return next;
  });

  if (normalizedCount > 0 || registeredLocationsCount > 0) {
    saveStoredStokSalurItems(nextStok);
    saveStoredGudangSalurData(nextGudangs);
    saveStoredStockInOutSalur(nextStockIo);
    emitInventoryModalAuditUpdated();
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `NORM-LOKASI-LOG-${Date.now()}`,
      recordTitle: `Normalkan ${normalizedCount} Lokasi/Log · ${registeredLocationsCount} Master Baru`,
      actionType: 'Ubah',
      field: 'Master Lokasi Stok & Log Stock In/Out',
      oldValue: 'Variasi kapitalisasi / lokasi belum terdaftar',
      newValue: `${normalizedCount} referensi diselaraskan, ${registeredLocationsCount} lokasi terdaftar`,
      alasan:
        'Penyelarasan otomatis 1-klik Master Lokasi Stok, Gudang, dan log Stock In/Out',
      author: actorName,
    });
  }

  return { normalizedCount, registeredLocationsCount };
}

export function executeOneClickSyncModalStockAndTotals(
  salurProducts?: SalurProduct[],
  salurOrders?: SalurOrder[],
  mutasiItems?: MutasiItem[],
  actorName: string = 'Admin Modal & Finance S-SALUR'
): { syncedStockCount: number; recalculatedCount: number } {
  const products = salurProducts?.length
    ? salurProducts
    : getStoredSalurProducts();
  const orders = salurOrders?.length ? salurOrders : INITIAL_SALUR_ORDERS;
  const mutasi = mutasiItems?.length ? mutasiItems : loadFallbackMutasiItems();
  const stokItems = getStoredStokSalurItems(products);
  const currentModal = syncModalSalurWithOrders(
    loadStoredModalSalurItems(),
    orders,
    mutasi
  );

  let syncedStockCount = 0;
  let recalculatedCount = 0;

  const updated = currentModal.map((mItem) => {
    const matchedProd =
      products.find((p) => p.id === mItem.productId) ||
      products.find((p) => isMatchingSalurItem(p.title, mItem.title));
    const liveStock = getRealtimeStockForSalurProduct(
      {
        id: matchedProd?.id || mItem.productId,
        title: mItem.title,
        code: matchedProd?.code,
      },
      stokItems
    );

    const nextItemBase = { ...mItem };
    if (liveStock !== (Number(mItem.stok) || 0)) {
      syncedStockCount += 1;
      nextItemBase.stok = liveStock;
    }

    const recalced = recalculateModalSalurItem(nextItemBase);
    if (
      recalced.yangKitaBayar !== mItem.yangKitaBayar ||
      recalced.jml !== mItem.jml ||
      recalced.mutasiSummaryBadgeColor !== mItem.mutasiSummaryBadgeColor
    ) {
      recalculatedCount += 1;
    }
    return recalced;
  });

  if (syncedStockCount > 0 || recalculatedCount > 0) {
    saveStoredModalSalurItems(updated);
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `SYNC-MODAL-STOK-${Date.now()}`,
      recordTitle: `Sinkron ${syncedStockCount} Stok Modal · ${recalculatedCount} Hitung Varian`,
      actionType: 'Ubah',
      field: 'Modal Item S-SALUR (Stok & Sub-Varian)',
      oldValue: 'Stok / subtotal modal belum sinkron',
      newValue: `${syncedStockCount} stok disamakan ke gudang, ${recalculatedCount} total direkalkulasi`,
      alasan:
        'Penyelarasan otomatis 1-klik stok Modal Item terhadap Gudang serta rekalkulasi varian royalti',
      author: actorName,
    });
  }

  return { syncedStockCount, recalculatedCount };
}

export function executeOneClickAutoLinkModalMutasi(
  candidates: ModalMutasiMatchCandidate[],
  mutasiItems: MutasiItem[],
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void,
  actorName: string = 'Finance & Admin S-SALUR'
): { linkedCount: number; linkedNominalRp: number } {
  if (candidates.length === 0) {
    return { linkedCount: 0, linkedNominalRp: 0 };
  }

  const modalList = loadStoredModalSalurItems();
  const usedMutasiIds = new Set<string>();
  const mutasiLinksToAdd = new Map<string, MutasiLinkedTransaction>();
  const modalPatches = new Map<
    string,
    { itemId: string; yearGroupId: string; conn: ModalSalurConnectedMutasi }
  >();

  let linkedNominalRp = 0;

  candidates.forEach((cand) => {
    if (usedMutasiIds.has(cand.mutasi.id)) return;
    usedMutasiIds.add(cand.mutasi.id);
    linkedNominalRp += cand.targetAmount;

    const mutCodeMatch = (cand.mutasi.keteranganBank || '').match(
      /[A-Z]{2}\.[A-Z0-9]+\.[A-Z0-9]+\.\d+\.\d+\.\d+/
    );
    const derivedCode =
      mutCodeMatch?.[0] || `DB.MODAL.${cand.mutasi.bankAccount.replace(/\s+/g, '')}.${cand.mutasi.id.slice(-4).toUpperCase()}`;

    const conn: ModalSalurConnectedMutasi = {
      id: `conn-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      mutasiId: cand.mutasi.id,
      mutasiCode: derivedCode,
      bankAccount: cand.mutasi.bankAccount,
      date: cand.mutasi.date,
      nominal: cand.targetAmount,
      keterangan: cand.mutasi.keteranganBank,
    };

    modalPatches.set(`${cand.modalItem.id}::${cand.yearGroup.id}`, {
      itemId: cand.modalItem.id,
      yearGroupId: cand.yearGroup.id,
      conn,
    });

    mutasiLinksToAdd.set(cand.mutasi.id, {
      id: `link-modal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sourceType: 'lainnya',
      sourceId: cand.modalItem.id,
      kode: derivedCode,
      dbCr: 'DB',
      nominalAkhir: Math.abs(cand.targetAmount),
      keterangan: `Modal/Royalti ${cand.modalItem.title} (${cand.yearGroup.tahun})`,
      createdAt: new Date().toISOString(),
    });
  });

  if (modalPatches.size === 0) {
    return { linkedCount: 0, linkedNominalRp: 0 };
  }

  const nextModalList = modalList.map((mItem) => {
    let touched = false;
    const nextYearGroups = (mItem.yearGroups || []).map((yg) => {
      const patch = modalPatches.get(`${mItem.id}::${yg.id}`);
      if (!patch) return yg;
      touched = true;
      const existingConns = yg.connectedMutasiList || [];
      const nextConns = [...existingConns, patch.conn];
      const nextCodes = Array.from(
        new Set([
          ...(yg.mutasiCodes || []),
          ...(yg.mutasiCode ? [yg.mutasiCode] : []),
          patch.conn.mutasiCode,
        ])
      );
      const totalPaid = nextConns.reduce((s, c) => s + (Number(c.nominal) || 0), 0);
      const isFullyPaid = totalPaid >= (Number(yg.yangKitaBayar) || 0);
      const diff = Math.max(0, (Number(yg.yangKitaBayar) || 0) - totalPaid);
      return {
        ...yg,
        connectedMutasiList: nextConns,
        mutasiCodes: nextCodes,
        mutasiCode: nextCodes[0],
        mutasiBadgeColor: (isFullyPaid ? 'teal' : 'red') as 'teal' | 'red',
        yangKitaBayarSubtext:
          !isFullyPaid && diff > 0
            ? `(+${diff.toLocaleString('id-ID')})`
            : undefined,
      };
    });
    return touched
      ? recalculateModalSalurItem({ ...mItem, yearGroups: nextYearGroups })
      : mItem;
  });

  const baseMutasi =
    mutasiItems.length > 0 ? mutasiItems : loadFallbackMutasiItems();
  const nextMutasi = baseMutasi.map((m) => {
    const link = mutasiLinksToAdd.get(m.id);
    if (!link) return m;
    return {
      ...m,
      linkedTransactions: [...(m.linkedTransactions || []), link],
    };
  });

  try {
    localStorage.setItem('mutasi_items_data_v1', JSON.stringify(nextMutasi));
  } catch (e) {
    console.error('Failed saving mutasi items:', e);
  }
  onUpdateMutasiItems?.(nextMutasi);
  saveStoredModalSalurItems(nextModalList);

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: `AUTO-MODAL-MUTASI-${Date.now()}`,
    recordTitle: `Auto-Konek ${modalPatches.size} Mutasi Debit Modal Item`,
    actionType: 'Status Bayar',
    field: 'Koneksi Mutasi Bank Biaya Cetak & Royalti',
    oldValue: 'Badge merah (belum terhubung mutasi debit)',
    newValue: `${modalPatches.size} grup modal ditautkan (Rp${Math.round(
      linkedNominalRp
    ).toLocaleString('id-ID')})`,
    alasan:
      'Pencocokan otomatis 1-klik antara kewajiban Modal Item S-SALUR dan Mutasi Bank Debit',
    author: actorName,
  });

  return { linkedCount: modalPatches.size, linkedNominalRp };
}

export function executeOneClickSchedulePendingRoyalties(
  actorName: string = 'Admin Modal & Finance S-SALUR'
): { scheduledCount: number; targetDateLabel: string } {
  const modalList = loadStoredModalSalurItems();
  const futureDate = new Date();
  futureDate.setDate(futureDate.getDate() + 14);
  const months = [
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
  const targetDateLabel = `${String(futureDate.getDate()).padStart(2, '0')} ${
    months[futureDate.getMonth()]
  } ${futureDate.getFullYear()}`;

  let scheduledCount = 0;
  const nextList = modalList.map((mItem) => {
    let itemChanged = false;
    const nextYgs = (mItem.yearGroups || []).map((yg) => {
      if (
        yg.mutasiBadgeColor === 'red' &&
        (!yg.jadwalPembayaranRoyalti ||
          yg.jadwalPembayaranRoyalti.trim() === '' ||
          yg.jadwalPembayaranRoyalti.trim() === '-')
      ) {
        scheduledCount += 1;
        itemChanged = true;
        return { ...yg, jadwalPembayaranRoyalti: targetDateLabel };
      }
      return yg;
    });
    if (
      itemChanged ||
      (mItem.mutasiSummaryBadgeColor === 'red' &&
        (!mItem.jadwalPembayaranRoyalti ||
          mItem.jadwalPembayaranRoyalti.trim() === '' ||
          mItem.jadwalPembayaranRoyalti.trim() === '-'))
    ) {
      return {
        ...mItem,
        jadwalPembayaranRoyalti:
          mItem.jadwalPembayaranRoyalti &&
          mItem.jadwalPembayaranRoyalti.trim() !== '-'
            ? mItem.jadwalPembayaranRoyalti
            : targetDateLabel,
        yearGroups: nextYgs,
      };
    }
    return mItem;
  });

  if (scheduledCount > 0) {
    saveStoredModalSalurItems(nextList);
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `SCHED-ROYALTI-${Date.now()}`,
      recordTitle: `Jadwalkan ${scheduledCount} Pembayaran Royalti (${targetDateLabel})`,
      actionType: 'Ubah',
      field: 'Jadwal Pembayaran Royalti Modal S-SALUR',
      oldValue: 'Jadwal pembayaran kosong',
      newValue: `${scheduledCount} pos dijadwalkan (${targetDateLabel})`,
      alasan:
        'Penetapan SLA jadwal pembayaran 1-klik untuk pos Modal/Royalti yang belum lunas',
      author: actorName,
    });
  }

  return { scheduledCount, targetDateLabel };
}

export function executeOneClickRecordDonePrintToModal(
  missingItems: DoneOngoingMissingModalItem[],
  salurProducts?: SalurProduct[],
  actorName: string = 'Admin PNB & Finance S-SALUR'
): { recordedCount: number } {
  if (missingItems.length === 0) return { recordedCount: 0 };
  const products = salurProducts?.length
    ? salurProducts
    : getStoredSalurProducts();
  const modalList = [...loadStoredModalSalurItems()];
  let recordedCount = 0;

  missingItems.forEach((miss) => {
    const matchedProd = products.find((p) =>
      isMatchingSalurItem(p.title, miss.card.namaItem)
    );
    const liveStock = getRealtimeStockForSalurProduct({
      id: matchedProd?.id || miss.card.id,
      title: miss.card.namaItem,
      code: matchedProd?.code,
    });

    const newVariantId = `var-cetak-${miss.card.id}-${Date.now()}`;
    const newYearGroup: ModalSalurYearGroup = {
      id: `yg-cetak-${miss.card.id}-${miss.targetYear}`,
      tahun: miss.targetYear,
      royalti: 'Biaya Cetak',
      jml: miss.estimatedQty,
      yangKitaBayar: miss.estimatedPrintCostRp,
      yangKitaBayarSubtext: `(+${miss.estimatedPrintCostRp.toLocaleString('id-ID')})`,
      mutasiBadgeColor: 'red',
      variants: [
        {
          id: newVariantId,
          tahun: miss.targetYear,
          royalti: 'Biaya Cetak',
          jml: miss.estimatedQty,
          promo: '-',
          hargaJual: matchedProd?.price || 65000,
          yangKitaBayar: miss.estimatedPrintCostRp,
          mutasiBadgeColor: 'red',
        },
      ],
    };

    const existingIndex = modalList.findIndex((m) =>
      isMatchingSalurItem(m.title, miss.card.namaItem)
    );

    if (existingIndex >= 0) {
      const target = modalList[existingIndex];
      if (target.yearGroups.some((yg) => yg.tahun === miss.targetYear)) return;
      const nextItem = recalculateModalSalurItem({
        ...target,
        stok: liveStock || target.stok,
        yearGroups: [...target.yearGroups, newYearGroup],
      });
      modalList[existingIndex] = nextItem;
      recordedCount += 1;
    } else {
      const created = recalculateModalSalurItem({
        id: `modal-cetak-${miss.card.id}`,
        productId: matchedProd?.id || miss.card.kodeItem || miss.card.id,
        title: miss.card.namaItem,
        subtitle: matchedProd?.subtitle || `${miss.card.jenisItem}, ${miss.card.divisi} - ${miss.targetYear}`,
        stok: liveStock || miss.estimatedQty,
        coverKey: matchedProd?.coverKey || 'lakon-hidup',
        tahun: miss.targetYear,
        royalti: 'Biaya Cetak',
        jml: miss.estimatedQty,
        yangKitaBayar: miss.estimatedPrintCostRp,
        mutasiSummaryText: 'Belum Ada Mutasi',
        mutasiSummaryBadgeColor: 'red',
        yearGroups: [newYearGroup],
      });
      modalList.unshift(created);
      recordedCount += 1;
    }
  });

  if (recordedCount > 0) {
    saveStoredModalSalurItems(modalList);
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `DONE-TO-MODAL-${Date.now()}`,
      recordTitle: `Catat ${recordedCount} Hasil Cetak Selesai ke Modal Item`,
      actionType: 'Tambah',
      field: 'Modal Item S-SALUR dari Ongoing Create Item',
      oldValue: 'Belum ada entri Modal untuk cetak selesai',
      newValue: `${recordedCount} catatan modal cetak ditambahkan`,
      alasan:
        'Jembatan otomatis 1-klik antara kartu Ongoing Cetak Selesai dengan pencatatan Modal S-SALUR',
      author: actorName,
    });
  }

  return { recordedCount };
}

export function executeOneClickNormalizePercetakanContacts(
  actorName: string = 'Admin Pengadaan Cetak'
): { updatedCount: number } {
  const list = getStoredPercetakanSalur();
  let updatedCount = 0;

  const nextList = list.map((p) => {
    const cleanPhone = normalizePhoneDisplay(p.telepon || '');
    const cleanKontak = (p.kontak || '').trim();
    const cleanAlamat = (p.alamat || '').trim();
    if (
      cleanPhone !== p.telepon ||
      cleanKontak !== p.kontak ||
      cleanAlamat !== p.alamat
    ) {
      updatedCount += 1;
      return {
        ...p,
        telepon: cleanPhone,
        kontak: cleanKontak,
        alamat: cleanAlamat,
      };
    }
    return p;
  });

  if (updatedCount > 0) {
    saveStoredPercetakanSalur(nextList);
    emitInventoryModalAuditUpdated();
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `NORM-VENDOR-${Date.now()}`,
      recordTitle: `Rapikan ${updatedCount} Kontak Master Percetakan`,
      actionType: 'Ubah',
      field: 'Master Percetakan Stok S-SALUR',
      oldValue: 'Format nomor telepon / spasi tidak seragam',
      newValue: `${updatedCount} profil percetakan dinormalisasi`,
      alasan:
        'Normalisasi otomatis 1-klik format kontak vendor percetakan S-SALUR',
      author: actorName,
    });
  }

  return { updatedCount };
}
