import {
  addStockInOutSalur,
  getStoredGudangSalurData,
  getStoredStockInOutSalur,
  getStoredStokSalurItems,
  GudangLocationData,
  isMatchingSalurItem,
  normalizeSalurItemTitle,
  StockInOutSalurRecord,
  StokSalurItem,
} from '../stokSalurData';
import {
  getOngoingItemSalurFromStorage,
  OngoingItemSalurCard,
  OngoingStage,
  saveOngoingItemSalurToStorage,
} from '../ongoingItemSalurData';
import { getStoredPercetakanSalur, PercetakanSalurItem } from '../percetakanSalurData';
import {
  BEP_STORAGE_KEY,
  BepItemSalurRecord,
  INITIAL_BEP_SALUR_RECORDS,
  syncBepWithLiveTransactions,
} from '../reportBepSalurData';
import { INITIAL_MODAL_SALUR_ITEMS, MODAL_SALUR_STORAGE_KEY, ModalSalurItem } from '../modalSalurData';
import {
  getStoredSalurProducts,
  INITIAL_SALUR_ORDERS,
  SalurOrder,
  SalurProduct,
} from '../salurData';
import { parseFinancialDateToIso } from './financialDateFilter';
import {
  diffDaysBetweenIso,
  SEED_REFERENCE_DATE_ISO,
  toLocalIsoDate,
} from './projectDeadlineUtils';

export const PRINT_LEAD_TIME_DAYS = 14;
export const SAFETY_COVERAGE_DAYS = 30;
export const WAREHOUSE_LOW_THRESHOLD = 10;
export const WAREHOUSE_SURPLUS_THRESHOLD = 25;
export const DEFAULT_REPRINT_BATCH_MULTIPLIER = 500;
export const ONGOING_SALUR_UPDATED_EVENT = 'sapa_ongoing_salur_updated';

export type StockRiskStatus = 'habis' | 'kritis' | 'waspada' | 'aman' | 'mengendap';

export interface StockProjectionSignal {
  id: string;
  productId: string;
  title: string;
  subtitle: string;
  subJenis: string;
  isDigital: boolean;
  price: number;
  currentStock: number;
  monthlyDemandUnit: number;
  dailyVelocity: number;
  ordersCount: number;
  daysOfSupply: number;
  riskStatus: StockRiskStatus;
  recommendedPrintQty: number;
  estimatedCapitalNeededRp: number;
  suggestedPercetakan: PercetakanSalurItem | null;
  isBep: boolean;
  bepKnown: boolean;
  selisihBepUnit: number;
  selisihBepRp: number;
  tersalurUnit: number;
  activeOngoingCard: OngoingItemSalurCard | null;
  locationCount: number;
  containerCount: number;
}

export interface WarehouseImbalanceSignal {
  id: string;
  productId: string;
  namaItem: string;
  totalStock: number;
  sourceContainer: string;
  sourceLokasi: string;
  sourceStock: number;
  targetContainer: string;
  targetLokasi: string;
  targetStock: number;
  recommendedTransferQty: number;
  severity: 'high' | 'medium';
  reason: string;
}

export type PrintPipelineAlertCategory =
  | 'unreceived_done'
  | 'open_blocker'
  | 'overdue_or_urgent'
  | 'stalled_tasks';

export interface PrintPipelineAlert {
  id: string;
  card: OngoingItemSalurCard;
  category: PrintPipelineAlertCategory;
  severity: 'high' | 'medium';
  headline: string;
  detail: string;
  targetIso: string | null;
  diffDays: number | null;
  openKendalaCount: number;
  firstOpenKendalaId?: string;
  completedAjakCount: number;
  totalAjakCount: number;
  nextStage: OngoingStage | null;
  expectedPrintQty: number;
}

export interface PrintProcurementDigest {
  stockProjections: StockProjectionSignal[];
  criticalStockItems: StockProjectionSignal[];
  warningStockItems: StockProjectionSignal[];
  reprintRecommendations: StockProjectionSignal[];
  overstockSlowItems: StockProjectionSignal[];
  bepReadyToReprint: StockProjectionSignal[];
  bepHoldSlowMoving: StockProjectionSignal[];
  warehouseImbalances: WarehouseImbalanceSignal[];
  pipelineAlerts: PrintPipelineAlert[];
  unreceivedDoneCards: PrintPipelineAlert[];
  openBlockerCards: PrintPipelineAlert[];
  overdueOrUrgentCards: PrintPipelineAlert[];
  totalUrgentCount: number;
  totalEstimatedReprintCapitalRp: number;
}

function isDigitalSalurItem(subJenis?: string, title?: string, subtitle?: string): boolean {
  const combined = `${subJenis || ''} ${title || ''} ${subtitle || ''}`.toLowerCase();
  return (
    combined.includes('google books') ||
    combined.includes('google play') ||
    combined.includes('e-book') ||
    combined.includes('ebook') ||
    combined.includes('digital')
  );
}

function formatTodayIndo(): string {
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
  const d = new Date();
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function formatFutureIndoDate(daysFromNow: number): string {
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
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

function parseSalurDateIso(dateStr?: string): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed || trimmed === '-') return null;

  // Handle shorthand format like "1/Nov" or "14/Nov" from seed orders
  const shortMatch = trimmed.match(/^(\d{1,2})\/([A-Za-z]+)$/);
  if (shortMatch) {
    const withYear = `${shortMatch[1]} ${shortMatch[2]} 2021`;
    return parseFinancialDateToIso(withYear);
  }

  return parseFinancialDateToIso(trimmed);
}

function getEffectiveReferenceIso(targetIso: string | null, realTodayIso: string): string {
  if (targetIso && (targetIso.startsWith('2021-') || targetIso.startsWith('2022-'))) {
    return SEED_REFERENCE_DATE_ISO;
  }
  return realTodayIso;
}

function roundToBatch(rawQty: number, multiplier = DEFAULT_REPRINT_BATCH_MULTIPLIER): number {
  if (rawQty <= 0) return multiplier;
  return Math.max(multiplier, Math.ceil(rawQty / multiplier) * multiplier);
}

function pickSuggestedPercetakan(
  title: string,
  subJenis: string,
  qty: number,
  list: PercetakanSalurItem[]
): PercetakanSalurItem | null {
  if (!list || list.length === 0) return null;
  const norm = `${title} ${subJenis}`.toLowerCase();

  if (qty >= 1500) {
    const scaleVendor = list.find((p) =>
      `${p.namaPercetakan} ${p.keterangan}`.toLowerCase().includes('skala besar')
    );
    if (scaleVendor) return scaleVendor;
  }
  if (norm.includes('panduan') || norm.includes('saku') || norm.includes('doa')) {
    const sakuVendor = list.find((p) =>
      `${p.namaPercetakan} ${p.keterangan}`.toLowerCase().includes('saku')
    );
    if (sakuVendor) return sakuVendor;
  }
  if (norm.includes('lamrim') || norm.includes('buddha') || norm.includes('leader')) {
    const bandungOrHard = list.find((p) =>
      `${p.namaPercetakan} ${p.alamat} ${p.keterangan}`.toLowerCase().includes('bandung')
    );
    if (bandungOrHard) return bandungOrHard;
  }
  return list[0];
}

function loadFallbackSalurOrders(): SalurOrder[] {
  try {
    const raw = localStorage.getItem('transaksi_salur_orders_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return INITIAL_SALUR_ORDERS;
}

function loadFallbackBepRecords(): BepItemSalurRecord[] {
  try {
    const raw = localStorage.getItem(BEP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return INITIAL_BEP_SALUR_RECORDS;
}

function loadFallbackModalItems(): ModalSalurItem[] {
  try {
    const raw = localStorage.getItem(MODAL_SALUR_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return INITIAL_MODAL_SALUR_ITEMS;
}

export interface BuildPrintProcurementDigestInput {
  salurProducts?: SalurProduct[];
  stokItems?: StokSalurItem[];
  gudangList?: GudangLocationData[];
  stockInOutRecords?: StockInOutSalurRecord[];
  salurOrders?: SalurOrder[];
  ongoingCards?: OngoingItemSalurCard[];
  bepRecords?: BepItemSalurRecord[];
  modalItems?: ModalSalurItem[];
  percetakanList?: PercetakanSalurItem[];
}

export function buildPrintProcurementDigest(
  input: BuildPrintProcurementDigestInput = {}
): PrintProcurementDigest {
  const realTodayIso = toLocalIsoDate(new Date());
  const salurProducts =
    input.salurProducts && input.salurProducts.length > 0
      ? input.salurProducts
      : getStoredSalurProducts();
  const stokItems =
    input.stokItems && input.stokItems.length > 0
      ? input.stokItems
      : getStoredStokSalurItems(salurProducts);
  const gudangList =
    input.gudangList && input.gudangList.length > 0
      ? input.gudangList
      : getStoredGudangSalurData();
  const stockInOutRecords =
    input.stockInOutRecords && input.stockInOutRecords.length > 0
      ? input.stockInOutRecords
      : getStoredStockInOutSalur();
  const salurOrders =
    input.salurOrders && input.salurOrders.length > 0
      ? input.salurOrders
      : loadFallbackSalurOrders();
  const ongoingCards =
    input.ongoingCards && input.ongoingCards.length > 0
      ? input.ongoingCards
      : getOngoingItemSalurFromStorage();
  const modalItems =
    input.modalItems && input.modalItems.length > 0
      ? input.modalItems
      : loadFallbackModalItems();
  const baseBep =
    input.bepRecords && input.bepRecords.length > 0
      ? input.bepRecords
      : loadFallbackBepRecords();
  const syncedBep = syncBepWithLiveTransactions(baseBep, salurOrders, modalItems);
  const percetakanList =
    input.percetakanList && input.percetakanList.length > 0
      ? input.percetakanList
      : getStoredPercetakanSalur();

  // Merge catalog titles from both salurProducts & stokItems so nothing is missed
  const catalogEntries = new Map<
    string,
    {
      productId: string;
      title: string;
      subtitle: string;
      subJenis: string;
      price: number;
      stokItem?: StokSalurItem;
      product?: SalurProduct;
    }
  >();

  salurProducts.forEach((prod) => {
    const key = normalizeSalurItemTitle(prod.title);
    if (!key) return;
    catalogEntries.set(key, {
      productId: prod.id,
      title: prod.title,
      subtitle: prod.subtitle || `${prod.subJenis || prod.category || 'Item S-SALUR'}`,
      subJenis: prod.subJenis || prod.category || 'Buku Berbayar',
      price: Number(prod.price) || 0,
      product: prod,
    });
  });

  stokItems.forEach((si) => {
    const key = normalizeSalurItemTitle(si.namaItem);
    if (!key) return;
    const existing = catalogEntries.get(key);
    if (existing) {
      existing.stokItem = si;
      if (!existing.productId && si.productId) existing.productId = si.productId;
    } else {
      catalogEntries.set(key, {
        productId: si.productId || si.id,
        title: si.namaItem,
        subtitle: si.subtitle || 'Item S-SALUR',
        subJenis: si.subJenis || 'Buku Berbayar',
        price: 89000,
        stokItem: si,
      });
    }
  });

  // Track which orders already have StockInOut entries to avoid double counting
  const recordedOrderIds = new Set(
    stockInOutRecords.map((r) => r.orderId).filter(Boolean) as string[]
  );

  // Build StockProjectionSignal per item
  const stockProjections: StockProjectionSignal[] = [];

  catalogEntries.forEach((entry) => {
    const isDigital = isDigitalSalurItem(entry.subJenis, entry.title, entry.subtitle);

    const containerSum =
      entry.stokItem?.containers && entry.stokItem.containers.length > 0
        ? entry.stokItem.containers.reduce((acc, c) => acc + (Number(c.stok) || 0), 0)
        : undefined;
    const currentStock =
      containerSum !== undefined
        ? containerSum
        : entry.stokItem !== undefined
        ? Number(entry.stokItem.stok) || 0
        : Number(entry.product?.stock) || 0;

    // Aggregate demand from Transaksi S-SALUR + non-order outbound Stock Out
    let totalSoldUnits = 0;
    let ordersCount = 0;

    salurOrders.forEach((order) => {
      let matchedQty = 0;
      (order.items || []).forEach((it) => {
        if (
          (it.productId && it.productId === entry.productId) ||
          isMatchingSalurItem(it.title, entry.title)
        ) {
          matchedQty += Math.max(1, Number(it.quantity) || 1);
        }
      });
      if (matchedQty > 0) {
        totalSoldUnits += matchedQty;
        ordersCount += 1;
      }
    });

    stockInOutRecords.forEach((rec) => {
      const jp = (rec.jenisPerubahan || '').toLowerCase();
      const isOutbound =
        jp.includes('penjualan') ||
        jp.includes('acara stand') ||
        jp.includes('agen purna') ||
        jp.includes('stock out');
      if (!isOutbound) return;
      if (rec.orderId && recordedOrderIds.has(rec.orderId)) {
        // Order already counted from salurOrders if present in salurOrders
        const inOrders = salurOrders.some((o) => o.id === rec.orderId);
        if (inOrders) return;
      }
      if (isMatchingSalurItem(rec.namaItem, entry.title)) {
        totalSoldUnits += Math.max(0, Number(rec.jumlah) || 0);
        ordersCount += 1;
      }
    });

    const bepMatch = syncedBep.find(
      (b) => b.productId === entry.productId || isMatchingSalurItem(b.title, entry.title)
    );

    // Factor in BEP historic sales velocity normalized over ~180 active days when live orders are sparse
    const historicUnits = bepMatch ? Math.max(0, Number(bepMatch.tersalurUnit) || 0) : 0;
    const historicMonthlyBaseline = historicUnits > 0 ? Math.max(4, Math.round(historicUnits / 6)) : 0;
    const liveMonthlyDemand = totalSoldUnits;
    const monthlyDemandUnit = Math.max(liveMonthlyDemand, historicMonthlyBaseline);
    const dailyVelocity = monthlyDemandUnit > 0 ? monthlyDemandUnit / 30 : 0;

    const daysOfSupply = isDigital
      ? 999
      : currentStock <= 0
      ? 0
      : dailyVelocity > 0
      ? Math.round(currentStock / dailyVelocity)
      : 999;

    const activeOngoingCard =
      ongoingCards.find(
        (c) => c.stage !== 'done' && isMatchingSalurItem(c.namaItem, entry.title)
      ) || null;

    const isBep = bepMatch ? bepMatch.isBep : false;
    const selisihBepUnit = bepMatch ? bepMatch.selisihBepUnit : 0;
    const selisihBepRp = bepMatch ? bepMatch.selisihBepRp : 0;
    const tersalurUnit = bepMatch ? bepMatch.tersalurUnit : totalSoldUnits;

    let riskStatus: StockRiskStatus = 'aman';
    if (!isDigital) {
      if (currentStock <= 0) {
        riskStatus = 'habis';
      } else if (
        daysOfSupply <= PRINT_LEAD_TIME_DAYS ||
        (currentStock <= 15 && monthlyDemandUnit >= 3) ||
        currentStock <= 10
      ) {
        riskStatus = 'kritis';
      } else if (
        daysOfSupply <= SAFETY_COVERAGE_DAYS ||
        (currentStock <= 35 && monthlyDemandUnit >= 3) ||
        currentStock <= 30
      ) {
        riskStatus = 'waspada';
      } else if (
        (!isBep && currentStock >= 100 && monthlyDemandUnit <= 8) ||
        (currentStock >= 150 && daysOfSupply > 120)
      ) {
        riskStatus = 'mengendap';
      }
    }

    const rawQuarterNeed = Math.max(300, monthlyDemandUnit * 3 - currentStock);
    const recommendedPrintQty = isDigital
      ? 0
      : roundToBatch(rawQuarterNeed, DEFAULT_REPRINT_BATCH_MULTIPLIER);

    // Estimate print unit cost (~42% of selling price, or Rp28.000 for non-priced books)
    const estUnitPrintCost = entry.price > 0 ? Math.round(entry.price * 0.42) : 28000;
    const estimatedCapitalNeededRp = recommendedPrintQty * estUnitPrintCost;

    const suggestedPercetakan = pickSuggestedPercetakan(
      entry.title,
      entry.subJenis,
      recommendedPrintQty,
      percetakanList
    );

    stockProjections.push({
      id: `proj-${entry.productId}`,
      productId: entry.productId,
      title: entry.title,
      subtitle: entry.subtitle,
      subJenis: entry.subJenis,
      isDigital,
      price: entry.price,
      currentStock,
      monthlyDemandUnit,
      dailyVelocity,
      ordersCount,
      daysOfSupply,
      riskStatus,
      recommendedPrintQty,
      estimatedCapitalNeededRp,
      suggestedPercetakan,
      isBep,
      bepKnown: Boolean(bepMatch),
      selisihBepUnit,
      selisihBepRp,
      tersalurUnit,
      activeOngoingCard,
      locationCount: entry.stokItem?.jumlahLokasi || (currentStock > 0 ? 1 : 0),
      containerCount: entry.stokItem?.containers?.length || 0,
    });
  });

  const riskOrder: Record<StockRiskStatus, number> = {
    habis: 0,
    kritis: 1,
    waspada: 2,
    mengendap: 3,
    aman: 4,
  };

  stockProjections.sort((a, b) => {
    const rDiff = riskOrder[a.riskStatus] - riskOrder[b.riskStatus];
    if (rDiff !== 0) return rDiff;
    if (a.daysOfSupply !== b.daysOfSupply) return a.daysOfSupply - b.daysOfSupply;
    return b.monthlyDemandUnit - a.monthlyDemandUnit;
  });

  const criticalStockItems = stockProjections.filter(
    (s) => !s.isDigital && (s.riskStatus === 'habis' || s.riskStatus === 'kritis')
  );
  const warningStockItems = stockProjections.filter(
    (s) => !s.isDigital && s.riskStatus === 'waspada'
  );
  const reprintRecommendations = stockProjections.filter(
    (s) =>
      !s.isDigital &&
      (s.riskStatus === 'habis' || s.riskStatus === 'kritis' || s.riskStatus === 'waspada')
  );
  const overstockSlowItems = stockProjections.filter(
    (s) => !s.isDigital && s.riskStatus === 'mengendap'
  );

  const bepReadyToReprint = stockProjections.filter(
    (s) =>
      !s.isDigital &&
      s.bepKnown &&
      s.isBep &&
      (s.currentStock <= 120 || s.daysOfSupply <= 45)
  );
  const bepHoldSlowMoving = stockProjections.filter(
    (s) => !s.isDigital && s.bepKnown && !s.isBep && s.currentStock >= 40
  );

  // Build Warehouse Imbalance Signals
  const warehouseImbalances: WarehouseImbalanceSignal[] = [];

  stokItems.forEach((si) => {
    if (isDigitalSalurItem(si.subJenis, si.namaItem, si.subtitle)) return;
    const containers = (si.containers || []).filter((c) => Boolean(c.namaContainer));

    // Also inspect gudangList for container allocations matching this item not listed in si.containers
    const combinedSlots: Array<{
      container: string;
      lokasi: string;
      stok: number;
    }> = containers.map((c) => ({
      container: c.namaContainer,
      lokasi: c.lokasiGudang,
      stok: Number(c.stok) || 0,
    }));

    gudangList.forEach((g) => {
      (g.containers || []).forEach((gc) => {
        (gc.items || []).forEach((gi) => {
          if (!isMatchingSalurItem(gi.namaItem, si.namaItem)) return;
          const exists = combinedSlots.some(
            (s) =>
              s.container.toLowerCase() === gc.namaContainer.toLowerCase() &&
              s.lokasi.toLowerCase() === (gc.lokasiGudang || g.namaLokasi).toLowerCase()
          );
          if (!exists) {
            combinedSlots.push({
              container: gc.namaContainer,
              lokasi: gc.lokasiGudang || g.namaLokasi,
              stok: Number(gi.stok) || 0,
            });
          }
        });
      });
    });

    if (combinedSlots.length < 2) return;

    const sortedDesc = [...combinedSlots].sort((a, b) => b.stok - a.stok);
    const surplus = sortedDesc[0];
    const deficits = combinedSlots.filter(
      (slot) =>
        slot.stok <= WAREHOUSE_LOW_THRESHOLD &&
        surplus.stok >= WAREHOUSE_SURPLUS_THRESHOLD &&
        (slot.container.toLowerCase() !== surplus.container.toLowerCase() ||
          slot.lokasi.toLowerCase() !== surplus.lokasi.toLowerCase())
    );

    if (deficits.length === 0) return;

    // Pick lowest stock deficit (prioritize cross-warehouse imbalance first)
    deficits.sort((a, b) => {
      const aDiffWh = a.lokasi.toLowerCase() !== surplus.lokasi.toLowerCase() ? 0 : 1;
      const bDiffWh = b.lokasi.toLowerCase() !== surplus.lokasi.toLowerCase() ? 0 : 1;
      if (aDiffWh !== bDiffWh) return aDiffWh - bDiffWh;
      return a.stok - b.stok;
    });

    const target = deficits[0];
    const totalStock = combinedSlots.reduce((acc, s) => acc + s.stok, 0);
    const recommendedTransferQty = Math.max(
      5,
      Math.min(
        Math.floor((surplus.stok - target.stok) / 2),
        surplus.stok - 15
      )
    );

    if (recommendedTransferQty < 5) return;

    const isCrossWarehouse =
      surplus.lokasi.toLowerCase() !== target.lokasi.toLowerCase();

    warehouseImbalances.push({
      id: `imb-${si.id}-${target.container}-${surplus.container}`,
      productId: si.productId || si.id,
      namaItem: si.namaItem,
      totalStock,
      sourceContainer: surplus.container,
      sourceLokasi: surplus.lokasi,
      sourceStock: surplus.stok,
      targetContainer: target.container,
      targetLokasi: target.lokasi,
      targetStock: target.stok,
      recommendedTransferQty,
      severity: target.stok <= 5 ? 'high' : 'medium',
      reason: isCrossWarehouse
        ? `${target.lokasi} (${target.container}) hanya tersisa ${target.stok} pcs, sementara ${surplus.lokasi} menyimpan ${surplus.stok} pcs.`
        : `Kontainer ${target.container} di ${target.lokasi} tersisa ${target.stok} pcs, sedangkan ${surplus.container} memiliki ${surplus.stok} pcs.`,
    });
  });

  warehouseImbalances.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    return a.targetStock - b.targetStock;
  });

  // Build Print Pipeline SLA & Bottleneck Alerts
  const pipelineAlerts: PrintPipelineAlert[] = [];

  ongoingCards.forEach((card) => {
    const openKendala = (card.kendala || []).filter((k) => k.status !== 'Selesai');
    const totalAjak = card.pekerjaanAjak?.length || 0;
    const completedAjak = (card.pekerjaanAjak || []).filter(
      (a) => a.status === 'Selesai'
    ).length;

    const targetIso = parseSalurDateIso(card.targetTerbit);
    const refIso = getEffectiveReferenceIso(targetIso, realTodayIso);
    const diffDays = targetIso ? diffDaysBetweenIso(targetIso, refIso) : null;

    const nextStage: OngoingStage | null =
      card.stage === 'backlog'
        ? 'not_started'
        : card.stage === 'not_started'
        ? 'in_progress'
        : card.stage === 'in_progress' || card.stage === 'review' || card.stage === 'pra_cetak'
        ? 'done'
        : null;

    const expectedPrintQty = Math.max(500, Number(card.targetEksemplar) || 500);

    // 1. Done card whose stock hasn't been received into warehouse Stock In/Out ('Cetak Baru' / 'Buku Masuk')
    if (card.stage === 'done') {
      const hasStockReceipt = stockInOutRecords.some((rec) => {
        const jp = (rec.jenisPerubahan || '').toLowerCase();
        const isReceipt = jp.includes('cetak baru') || jp.includes('buku masuk');
        return isReceipt && isMatchingSalurItem(rec.namaItem, card.namaItem);
      });

      // Also skip if there is already substantial stock matching targetEksemplar inside StokSalurItems and it's not a newly completed item without receipt
      const matchingStokItem = stokItems.find((si) =>
        isMatchingSalurItem(si.namaItem, card.namaItem)
      );
      const stokDiGudang = matchingStokItem ? Number(matchingStokItem.stok) || 0 : 0;

      if (!hasStockReceipt && stokDiGudang < expectedPrintQty * 0.5) {
        pipelineAlerts.push({
          id: `pipe-unreceived-${card.id}`,
          card,
          category: 'unreceived_done',
          severity: 'high',
          headline: `Hasil cetak ${expectedPrintQty.toLocaleString('id-ID')} eks belum masuk gudang`,
          detail: `Kartu berstatus Selesai${card.selesaiAt ? ` (${card.selesaiAt})` : ''}, namun penerimaan "Cetak Baru" di Stok Gudang S-SALUR belum dicatat.`,
          targetIso,
          diffDays,
          openKendalaCount: openKendala.length,
          firstOpenKendalaId: openKendala[0]?.id,
          completedAjakCount: completedAjak,
          totalAjakCount: totalAjak,
          nextStage: null,
          expectedPrintQty,
        });
      }
      return;
    }

    // 2. Open blocker (Kendala Open / Sedang Ditangani)
    if (openKendala.length > 0) {
      pipelineAlerts.push({
        id: `pipe-blocker-${card.id}`,
        card,
        category: 'open_blocker',
        severity: 'high',
        headline: `${openKendala.length} kendala aktif menghambat produksi`,
        detail: `${openKendala[0].judul} (${openKendala[0].status})`,
        targetIso,
        diffDays,
        openKendalaCount: openKendala.length,
        firstOpenKendalaId: openKendala[0]?.id,
        completedAjakCount: completedAjak,
        totalAjakCount: totalAjak,
        nextStage,
        expectedPrintQty,
      });
      return;
    }

    // 3. Overdue or urgent publish target (diffDays <= 14 days for print lead time)
    if (diffDays !== null && diffDays <= 14) {
      const isOverdue = diffDays < 0;
      pipelineAlerts.push({
        id: `pipe-deadline-${card.id}`,
        card,
        category: 'overdue_or_urgent',
        severity: isOverdue || diffDays <= 5 ? 'high' : 'medium',
        headline: isOverdue
          ? `Terlambat target terbit ${Math.abs(diffDays)} hari`
          : diffDays === 0
          ? 'Target terbit hari ini'
          : `Target terbit ${diffDays} hari lagi (${card.targetTerbit})`,
        detail: `Progres A-AJAK ${completedAjak}/${totalAjak} selesai · PIC ${card.picUtama}`,
        targetIso,
        diffDays,
        openKendalaCount: 0,
        completedAjakCount: completedAjak,
        totalAjakCount: totalAjak,
        nextStage,
        expectedPrintQty,
      });
      return;
    }

    // 4. Stalled in backlog / not_started with 0% progress
    if (
      (card.stage === 'backlog' || card.stage === 'not_started') &&
      totalAjak > 0 &&
      completedAjak === 0
    ) {
      pipelineAlerts.push({
        id: `pipe-stalled-${card.id}`,
        card,
        category: 'stalled_tasks',
        severity: 'medium',
        headline: `Antrean belum berjalan (${card.stage === 'backlog' ? 'Backlog' : 'Not Started'})`,
        detail: `0/${totalAjak} pekerjaan A-AJAK selesai · Target ${expectedPrintQty.toLocaleString('id-ID')} eks`,
        targetIso,
        diffDays,
        openKendalaCount: 0,
        completedAjakCount: completedAjak,
        totalAjakCount: totalAjak,
        nextStage,
        expectedPrintQty,
      });
    }
  });

  const catWeight: Record<PrintPipelineAlertCategory, number> = {
    unreceived_done: 0,
    open_blocker: 1,
    overdue_or_urgent: 2,
    stalled_tasks: 3,
  };
  pipelineAlerts.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'high' ? -1 : 1;
    const cDiff = catWeight[a.category] - catWeight[b.category];
    if (cDiff !== 0) return cDiff;
    return (a.diffDays ?? 999) - (b.diffDays ?? 999);
  });

  const unreceivedDoneCards = pipelineAlerts.filter(
    (p) => p.category === 'unreceived_done'
  );
  const openBlockerCards = pipelineAlerts.filter(
    (p) => p.category === 'open_blocker'
  );
  const overdueOrUrgentCards = pipelineAlerts.filter(
    (p) => p.category === 'overdue_or_urgent'
  );

  const totalUrgentCount =
    criticalStockItems.length +
    warehouseImbalances.length +
    pipelineAlerts.filter((p) => p.severity === 'high').length;

  const totalEstimatedReprintCapitalRp = reprintRecommendations
    .filter((r) => !r.activeOngoingCard)
    .reduce((sum, r) => sum + r.estimatedCapitalNeededRp, 0);

  return {
    stockProjections,
    criticalStockItems,
    warningStockItems,
    reprintRecommendations,
    overstockSlowItems,
    bepReadyToReprint,
    bepHoldSlowMoving,
    warehouseImbalances,
    pipelineAlerts,
    unreceivedDoneCards,
    openBlockerCards,
    overdueOrUrgentCards,
    totalUrgentCount,
    totalEstimatedReprintCapitalRp,
  };
}

/**
 * 1-Klik: Pindahkan stok antar kontainer/gudang untuk mengatasi ketimpangan
 */
export function executeOneClickWarehouseTransfer(
  signal: WarehouseImbalanceSignal
): StockInOutSalurRecord {
  const rec = addStockInOutSalur(
    {
      tanggal: formatTodayIndo(),
      sumberContainer: signal.sourceContainer,
      sumberLokasi: signal.sourceLokasi,
      namaItem: signal.namaItem,
      jumlah: signal.recommendedTransferQty,
      tujuanContainer: signal.targetContainer,
      tujuanLokasi: signal.targetLokasi,
      jenisPerubahan: 'Pindah Stock',
      keterangan: `Penyeimbangan stok otomatis 1-klik (${signal.sourceContainer} → ${signal.targetContainer})`,
    },
    true
  );

  return rec;
}

/**
 * 1-Klik: Ajukan kartu cetak ulang baru ke papan Ongoing Create Item S-SALUR
 */
export function createOneClickReprintCard(
  signal: StockProjectionSignal,
  options?: {
    divisi?: string;
    proyekName?: string;
    picUtama?: string;
  }
): { card: OngoingItemSalurCard; alreadyExisted: boolean } {
  const existingCards = getOngoingItemSalurFromStorage();
  const alreadyActive = existingCards.find(
    (c) => c.stage !== 'done' && isMatchingSalurItem(c.namaItem, signal.title)
  );

  if (alreadyActive) {
    return { card: alreadyActive, alreadyExisted: true };
  }

  const targetQty = Math.max(500, signal.recommendedPrintQty || 500);
  const vendorName = signal.suggestedPercetakan?.namaPercetakan || 'Percetakan Mitra PNB';
  const vendorNote = signal.suggestedPercetakan
    ? `Rekomendasi vendor: ${signal.suggestedPercetakan.namaPercetakan} (${signal.suggestedPercetakan.telepon})`
    : 'Menunggu konfirmasi vendor percetakan';

  const newCard: OngoingItemSalurCard = {
    id: `ongoing-reprint-${Date.now()}`,
    kodeItem: `CU-${String(existingCards.length + 1).padStart(3, '0')}`,
    namaItem: `${signal.title} (Cetak Ulang)`,
    subNamaItem: `Usulan Cetak Ulang · Ketahanan stok ${signal.daysOfSupply >= 999 ? 'menipis' : `${signal.daysOfSupply} hari`}`,
    jenisItem: signal.subJenis.toLowerCase().includes('t-shirt') ||
      signal.subJenis.toLowerCase().includes('note')
      ? 'Merchandise'
      : 'Buku',
    proyekSapaId: `proj-reprint-${Date.now()}`,
    proyekSapaName: options?.proyekName || 'Pengadaan & Cetak Ulang S-SALUR',
    divisi: options?.divisi || 'PNB',
    stage: 'not_started',
    prioritas:
      signal.riskStatus === 'habis' || signal.riskStatus === 'kritis'
        ? 'Tinggi'
        : 'Sedang',
    picUtama: options?.picUtama || 'Silvia Fukada',
    targetTerbit: formatFutureIndoDate(PRINT_LEAD_TIME_DAYS),
    targetEksemplar: targetQty,
    catatan: `Diajukan otomatis 1-klik dari Proyeksi Stok S-SALUR. Sisa stok saat usulan: ${signal.currentStock} pcs, permintaan ~${signal.monthlyDemandUnit} pcs/bln. ${vendorNote}.`,
    pekerjaanAjak: [
      {
        id: `ajak-cu-${Date.now()}-1`,
        namaPekerjaan: 'Verifikasi File Cetak Terakhir & Revisi Minor',
        kategori: 'Naskah',
        pic: options?.picUtama || 'Silvia Fukada',
        status: 'Sedang Berjalan',
        targetSelesai: formatFutureIndoDate(3),
      },
      {
        id: `ajak-cu-${Date.now()}-2`,
        namaPekerjaan: `PO & Penjadwalan Cetak ${targetQty.toLocaleString('id-ID')} Eks ke ${vendorName}`,
        kategori: 'Produksi',
        pic: vendorName,
        status: 'Belum Mulai',
        targetSelesai: formatFutureIndoDate(7),
      },
      {
        id: `ajak-cu-${Date.now()}-3`,
        namaPekerjaan: 'Quality Control & Penerimaan Stok Gudang S-SALUR',
        kategori: 'Distribusi',
        pic: 'Logistik S-SALUR',
        status: 'Belum Mulai',
        targetSelesai: formatFutureIndoDate(PRINT_LEAD_TIME_DAYS),
      },
    ],
    checklists: [
      {
        id: `chk-cu-${Date.now()}-1`,
        title: `Konfirmasi harga & timeline ${vendorName}`,
        completed: false,
      },
      {
        id: `chk-cu-${Date.now()}-2`,
        title: 'ACC pengajuan modal cetak ulang',
        completed: false,
      },
      {
        id: `chk-cu-${Date.now()}-3`,
        title: 'Serah terima hasil cetak ke Kontainer Gudang Utama',
        completed: false,
      },
    ],
    createdAt: toLocalIsoDate(new Date()),
    updatedAt: toLocalIsoDate(new Date()),
  };

  const updated = [newCard, ...existingCards];
  saveOngoingItemSalurToStorage(updated);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(ONGOING_SALUR_UPDATED_EVENT));
    window.dispatchEvent(new Event('storage'));
  }

  return { card: newCard, alreadyExisted: false };
}

/**
 * 1-Klik: Catat hasil cetak dari kartu Ongoing yang sudah Done ke Stok Masuk Gudang S-SALUR ('Cetak Baru')
 */
export function receiveFinishedPrintToStockOneClick(
  card: OngoingItemSalurCard,
  targetContainer = 'Container BDK - 01',
  targetLokasi = 'Kantor Bandung'
): StockInOutSalurRecord {
  const qty = Math.max(1, Number(card.targetEksemplar) || 500);
  const rec = addStockInOutSalur(
    {
      tanggal: formatTodayIndo(),
      sumberContainer: '-',
      sumberLokasi: 'Percetakan',
      namaItem: card.namaItem.replace(/\s*\(Cetak Ulang\)\s*$/i, '').trim(),
      jumlah: qty,
      tujuanContainer: targetContainer,
      tujuanLokasi: targetLokasi,
      jenisPerubahan: 'Cetak Baru',
      keterangan: `Penerimaan stok hasil cetak 1-klik (${card.kodeItem || card.id})`,
    },
    true
  );

  return rec;
}

/**
 * 1-Klik: Tandai kendala aktif pada kartu Ongoing menjadi 'Selesai'
 */
export function resolveCardKendalaOneClick(
  cardId: string,
  kendalaId?: string
): OngoingItemSalurCard | null {
  const existing = getOngoingItemSalurFromStorage();
  let updatedCard: OngoingItemSalurCard | null = null;

  const next = existing.map((c) => {
    if (c.id !== cardId) return c;
    const nextKendala = (c.kendala || []).map((k) => {
      if (kendalaId && k.id !== kendalaId) return k;
      if (k.status === 'Selesai') return k;
      return {
        ...k,
        status: 'Selesai' as const,
        solusi: k.solusi || 'Diselesaikan langsung melalui Kendali SLA Pengadaan PNB',
      };
    });
    updatedCard = {
      ...c,
      kendala: nextKendala,
      updatedAt: toLocalIsoDate(new Date()),
    };
    return updatedCard;
  });

  if (updatedCard) {
    saveOngoingItemSalurToStorage(next);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(ONGOING_SALUR_UPDATED_EVENT));
      window.dispatchEvent(new Event('storage'));
    }
  }

  return updatedCard;
}
