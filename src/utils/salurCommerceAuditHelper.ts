import {
  SalurOrder,
  SalurOrderItem,
  SalurProduct,
  getStoredSalurProducts,
} from '../salurData';
import {
  PromoSalurItem,
  loadPromoSalur,
  savePromoSalur,
} from '../promoSalurData';
import {
  MODAL_SALUR_STORAGE_KEY,
  ModalSalurConnectedMutasi,
  ModalSalurItem,
  recalculateModalSalurItem,
} from '../modalSalurData';
import {
  BEP_STORAGE_KEY,
  BepItemSalurRecord,
  INITIAL_BEP_SALUR_RECORDS,
  syncBepWithLiveTransactions,
} from '../reportBepSalurData';
import {
  getRealtimeStockForSalurProductInContainer,
  getStoredStockInOutSalur,
  getStoredStokSalurItems,
  isMatchingSalurItem,
  syncStockInOutOnSalurOrderSaved,
} from '../stokSalurData';
import { AUTO_CONTAINER_VALUE } from './salurStockDeduction';
import {
  SalurItemSalesValuationRow,
  computeSalurSalesAndStockValuation,
  getStoredModalSalurItemsSafe,
} from './salurSalesValuationHelper';
import { MutasiItem, ProjectItem } from '../types';
import { parseFinancialDateToIso } from './financialDateFilter';
import { toLocalIsoDate } from './projectDeadlineUtils';
import { dispatchAuditEvent } from './auditEventBus';

export const SALUR_COMMERCE_AUDIT_UPDATED_EVENT =
  'salur_commerce_audit_updated';
export const POS_KASIR_PRESET_STORAGE_KEY = 'yppln_pos_kasir_preset_v2';
export const POS_KASIR_PRESET_UPDATED_EVENT = 'yppln_pos_kasir_preset_updated';
export const PROMO_SALUR_UPDATED_EVENT = 'sapa_promo_salur_updated';
export const BEP_SALUR_UPDATED_EVENT = 'sapa_bep_salur_updated';

export interface PosPresetAuditSnapshot {
  proyekSapa: string;
  stockOutContainer: string;
  stockOutLokasi: string;
  promoId: string;
  promoName: string;
  promoDiscountPercent: number;
  ekspedisiName?: string;
  ongkir?: number;
  kodeUnikMode?: 'auto_inc' | 'random' | 'none';
  currentKodeUnik?: number;
  viaName?: string;
}

export type SalurCommercePillar = 'transaksi' | 'pos' | 'promo' | 'bep';
export type SalurCommerceSeverity = 'kritis' | 'perhatian';

export interface SalurCommerceAuditFinding {
  id: string;
  pillar: SalurCommercePillar;
  severity: SalurCommerceSeverity;
  category: string;
  title: string;
  description: string;
  recordRef: string;
  fixKey?:
    | 'sync_paid_stock_out'
    | 'verify_paid_orders'
    | 'fill_order_coa'
    | 'normalize_order_promo_price'
    | 'heal_pos_preset'
    | 'close_expired_promos'
    | 'sync_promo_channels'
    | 'sync_missing_bep'
    | 'connect_modal_mutasi'
    | 'init_modal_batches';
  actionLabel?: string;
  targetId?: string;
}

export interface UnverifiedPaidCandidate {
  order: SalurOrder;
  reason: 'say_paid_present' | 'mutasi_cr_match' | 'zero_amount';
  matchedMutasi?: MutasiItem;
  amount: number;
}

export interface ModalMutasiMatchCandidate {
  modalItem: ModalSalurItem;
  yearGroupId: string;
  tahun: string;
  matchedMutasi?: MutasiItem;
  deficitRp: number;
}

export interface PromoQuotaWarningItem {
  promo: PromoSalurItem;
  used: number;
  max: number;
  pct: number;
}

export interface SalurCommerceAuditDigest {
  referenceDateIso: string;
  healthScorePct: number;
  totalIssueCount: number;
  criticalCount: number;
  warningCount: number;

  // Pillar 1: Transaksi S-SALUR
  paidMissingStockOutOrders: SalurOrder[];
  unverifiedPaidCandidates: UnverifiedPaidCandidate[];
  ordersMissingCoa: SalurOrder[];
  ordersMissingPromoOriginalPrice: SalurOrder[];
  transaksiIssueCount: number;

  // Pillar 2: POS Kasir Preset
  posPreset: PosPresetAuditSnapshot | null;
  posExpiredPromo: boolean;
  posDoneProject: boolean;
  posEmptyContainer: boolean;
  posEmptyContainerCatalogRatioPct: number;
  posIssueCount: number;

  // Pillar 3: Promo S-SALUR
  expiredOngoingPromos: PromoSalurItem[];
  channelSyncGapPromos: PromoSalurItem[];
  nearQuotaPromos: PromoQuotaWarningItem[];
  promoIssueCount: number;

  // Pillar 4: BEP Item Salur & Valuasi Stok
  missingBepProducts: SalurProduct[];
  redModalMutasiItems: ModalSalurItem[];
  connectableModalMutasiCandidates: ModalMutasiMatchCandidate[];
  estimatedValuationSkus: SalurItemSalesValuationRow[];
  bepIssueCount: number;

  findings: SalurCommerceAuditFinding[];
}

export function emitSalurCommerceAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SALUR_COMMERCE_AUDIT_UPDATED_EVENT));
  }
}

export function parseOrderTotalAmount(totalDana?: string): number {
  if (!totalDana) return 0;
  const digits = String(totalDana).replace(/[^\d]/g, '');
  return parseFloat(digits) || 0;
}

export function isOrderPaidStatus(order: SalurOrder): boolean {
  const status = (order.paymentStatus || '').trim().toLowerCase();
  if (status === 'paid' || status === 'lunas') return true;
  if (Array.isArray(order.statusBadges)) {
    return order.statusBadges.some(
      (b) => typeof b === 'string' && (b.toLowerCase() === 'paid' || b.toLowerCase() === 'lunas')
    );
  }
  return false;
}

function isDigitalSalurItem(
  item: Pick<SalurOrderItem, 'title' | 'subJenis'> | Pick<SalurProduct, 'title' | 'subJenis' | 'categories'>
): boolean {
  const title = (item.title || '').toLowerCase();
  const sub = (item.subJenis || '').toLowerCase();
  const cats =
    'categories' in item && Array.isArray(item.categories)
      ? item.categories.map((c) => c.toLowerCase())
      : [];
  return (
    sub.includes('google') ||
    sub.includes('e-book') ||
    sub.includes('ebook') ||
    sub.includes('digital') ||
    title.includes('e-book') ||
    title.includes('ebook') ||
    cats.includes('digital')
  );
}

export function loadStoredPosPresetSafe(): PosPresetAuditSnapshot | null {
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

export function loadStoredBepRecordsSafe(): BepItemSalurRecord[] {
  try {
    const raw = localStorage.getItem(BEP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  return INITIAL_BEP_SALUR_RECORDS;
}

function parsePromoQuotaRatio(persentaseKuota?: string): {
  used: number;
  max: number;
  pct: number;
} | null {
  if (!persentaseKuota) return null;
  const match = persentaseKuota.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!match) return null;
  const used = parseInt(match[1], 10);
  const max = parseInt(match[2], 10);
  if (!Number.isFinite(used) || !Number.isFinite(max) || max <= 0) return null;
  return {
    used,
    max,
    pct: Math.round((used / max) * 100),
  };
}

function matchProductForOrderItem(
  item: SalurOrderItem,
  products: SalurProduct[]
): SalurProduct | undefined {
  return products.find(
    (p) =>
      (item.productId && p.id === item.productId) ||
      isMatchingSalurItem(p.title, item.title)
  );
}

export interface BuildSalurCommerceAuditInput {
  salurOrders: SalurOrder[];
  salurProducts?: SalurProduct[];
  mutasiItems?: MutasiItem[];
  projects?: ProjectItem[];
  promoList?: PromoSalurItem[];
  posPresetOverride?: PosPresetAuditSnapshot | null;
  bepRecordsOverride?: BepItemSalurRecord[];
  modalItemsOverride?: ModalSalurItem[];
}

export function buildSalurCommerceAuditDigest({
  salurOrders = [],
  salurProducts,
  mutasiItems = [],
  projects = [],
  promoList,
  posPresetOverride,
  bepRecordsOverride,
  modalItemsOverride,
}: BuildSalurCommerceAuditInput): SalurCommerceAuditDigest {
  const referenceDateIso = toLocalIsoDate(new Date());
  const products =
    salurProducts && salurProducts.length > 0
      ? salurProducts
      : getStoredSalurProducts();
  const promos = promoList && promoList.length > 0 ? promoList : loadPromoSalur();
  const stokItems = getStoredStokSalurItems(products);
  const stockInOutRecords = getStoredStockInOutSalur();
  const bepRecords = bepRecordsOverride || loadStoredBepRecordsSafe();
  const modalItems = modalItemsOverride || getStoredModalSalurItemsSafe();
  const posPreset =
    posPresetOverride !== undefined
      ? posPresetOverride
      : loadStoredPosPresetSafe();

  const findings: SalurCommerceAuditFinding[] = [];

  // ===========================================================================
  // PILLAR 1: TRANSAKSI S-SALUR INTEGRITY
  // ===========================================================================
  const stockOutOrderIds = new Set<string>();
  const stockOutOrderNumbers = new Set<string>();
  stockInOutRecords.forEach((rec) => {
    if (rec.orderId) stockOutOrderIds.add(rec.orderId);
    if (rec.orderNumber) stockOutOrderNumbers.add(rec.orderNumber.toLowerCase());
  });

  const paidMissingStockOutOrders: SalurOrder[] = [];
  const unverifiedPaidCandidates: UnverifiedPaidCandidate[] = [];
  const ordersMissingCoa: SalurOrder[] = [];
  const ordersMissingPromoOriginalPrice: SalurOrder[] = [];

  // Map linked orderIds in mutasiItems
  const linkedMutasiOrderIds = new Set<string>();
  const linkedMutasiOrderNumbers = new Set<string>();
  mutasiItems.forEach((m) => {
    (m.linkedTransactions || []).forEach((lt) => {
      if (lt.orderId) linkedMutasiOrderIds.add(lt.orderId);
      if (lt.kode) linkedMutasiOrderNumbers.add(lt.kode.toLowerCase());
    });
  });

  salurOrders.forEach((order) => {
    const isPaid = isOrderPaidStatus(order);
    const isHistoricalArchive =
      order.id.startsWith('order-hist-') ||
      (order.date && /\b(2017|2018|2019|2020)\b/.test(order.date));

    // 1a. Paid active physical orders lacking a Stock In/Out deduction log
    const hasPhysicalItems = (order.items || []).some(
      (it) => !isDigitalSalurItem(it)
    );
    if (
      isPaid &&
      hasPhysicalItems &&
      !isHistoricalArchive &&
      !stockOutOrderIds.has(order.id) &&
      !(order.orderNumber && stockOutOrderNumbers.has(order.orderNumber.toLowerCase()))
    ) {
      paidMissingStockOutOrders.push(order);
    }

    // 1b. Belum Bayar orders with Say Paid OR matching CR mutasi OR Rp 0
    if (!isPaid) {
      const amount = parseOrderTotalAmount(order.totalDana);
      const hasSayPaid = Boolean(
        order.sayPaidData &&
          order.sayPaidData.some(
            (r) =>
              (r.nominal !== '' && r.nominal !== 0 && r.nominal !== undefined) ||
              Boolean(r.rekening && r.rekening.trim()) ||
              Boolean(r.tanggalPembayaran && r.tanggalPembayaran.trim())
          )
      );

      if (amount === 0) {
        unverifiedPaidCandidates.push({
          order,
          reason: 'zero_amount',
          amount: 0,
        });
      } else if (hasSayPaid) {
        unverifiedPaidCandidates.push({
          order,
          reason: 'say_paid_present',
          amount,
        });
      } else {
        const customerLower = (
          order.idPembeli ||
          order.customerId ||
          order.alamat?.recipientName ||
          ''
        )
          .toLowerCase()
          .replace(/^\d+\s*/, '')
          .trim();

        const candidateMutasi = mutasiItems.find((m) => {
          if (m.type !== 'CR') return false;
          if (Math.abs((m.amount || 0) - amount) > 100) return false;
          const alreadyLinkedToThis = (m.linkedTransactions || []).some(
            (lt) =>
              lt.orderId === order.id ||
              (order.orderNumber &&
                lt.kode?.toLowerCase() === order.orderNumber.toLowerCase())
          );
          if (alreadyLinkedToThis) return true;
          if ((m.linkedTransactions || []).length > 0) return false;
          const ket = `${m.keteranganBank || ''} ${m.catatan || ''}`.toLowerCase();
          return (
            (order.orderNumber && ket.includes(order.orderNumber.toLowerCase())) ||
            (customerLower.length >= 3 && ket.includes(customerLower))
          );
        });

        const isAlreadyMutasiConnected =
          linkedMutasiOrderIds.has(order.id) ||
          (order.orderNumber &&
            linkedMutasiOrderNumbers.has(order.orderNumber.toLowerCase()));

        if (candidateMutasi || isAlreadyMutasiConnected) {
          unverifiedPaidCandidates.push({
            order,
            reason: 'mutasi_cr_match',
            matchedMutasi: candidateMutasi,
            amount,
          });
        }
      }
    }

    // 1c. Missing COA account attribution on order lines where master product HAS COA
    const hasMissingCoa = (order.items || []).some((it) => {
      if (it.coaNoAkun && it.coaNamaAkun) return false;
      const prod = matchProductForOrderItem(it, products);
      return Boolean(prod?.coaNoAkun && prod?.coaNamaAkun);
    });
    if (hasMissingCoa) {
      ordersMissingCoa.push(order);
    }

    // 1d. Promo / Discounted order items missing originalPrice breakdown
    const hasPromoOriginalPriceGap =
      !order.isHadiah &&
      (order.items || []).some((it) => {
        if (it.originalPrice && it.originalPrice > it.price) return false;
        const prod = matchProductForOrderItem(it, products);
        return Boolean(prod && prod.price > 0 && it.price > 0 && it.price < prod.price);
      });
    if (hasPromoOriginalPriceGap) {
      ordersMissingPromoOriginalPrice.push(order);
    }
  });

  if (paidMissingStockOutOrders.length > 0) {
    findings.push({
      id: 'finding-transaksi-stockout',
      pillar: 'transaksi',
      severity: 'kritis',
      category: 'Stock-Out Order Lunas',
      title: `${paidMissingStockOutOrders.length} pesanan Paid belum tercatat potong stok keluar`,
      description: `Order aktif seperti #${paidMissingStockOutOrders[0].orderNumber} sudah berstatus lunas namun belum memiliki log Stock In/Out.`,
      recordRef: paidMissingStockOutOrders
        .slice(0, 2)
        .map((o) => o.orderNumber)
        .join(', '),
      fixKey: 'sync_paid_stock_out',
      actionLabel: `Catat Stock-Out (${paidMissingStockOutOrders.length})`,
    });
  }

  if (unverifiedPaidCandidates.length > 0) {
    findings.push({
      id: 'finding-transaksi-unverified-paid',
      pillar: 'transaksi',
      severity: 'kritis',
      category: 'Verifikasi Pelunasan',
      title: `${unverifiedPaidCandidates.length} pesanan Belum Bayar siap diverifikasi Paid`,
      description: `Terdeteksi bukti Say Paid, nominal Rp0, atau mutasi CR bank yang cocok untuk pelunasan otomatis.`,
      recordRef: unverifiedPaidCandidates[0].order.orderNumber,
      fixKey: 'verify_paid_orders',
      actionLabel: `Verifikasi Paid (${unverifiedPaidCandidates.length})`,
    });
  }

  if (ordersMissingCoa.length > 0) {
    findings.push({
      id: 'finding-transaksi-coa',
      pillar: 'transaksi',
      severity: 'perhatian',
      category: 'Pemetaan Akun COA',
      title: `${ordersMissingCoa.length} pesanan belum membawa nomor & nama akun COA produk`,
      description: `Baris item transaksi belum terisi akun pendapatan COA meski master Item S-SALUR sudah memilikinya.`,
      recordRef: `${ordersMissingCoa.length} transaksi`,
      fixKey: 'fill_order_coa',
      actionLabel: `Lengkapi COA (${ordersMissingCoa.length})`,
    });
  }

  if (ordersMissingPromoOriginalPrice.length > 0) {
    findings.push({
      id: 'finding-transaksi-promo-price',
      pillar: 'transaksi',
      severity: 'perhatian',
      category: 'Histori Harga Promo',
      title: `${ordersMissingPromoOriginalPrice.length} transaksi diskon belum mencatat harga normal`,
      description: `Harga jual lebih rendah dari katalog tanpa nilai originalPrice sehingga selisih promo tidak tampak di laporan.`,
      recordRef: ordersMissingPromoOriginalPrice[0].orderNumber,
      fixKey: 'normalize_order_promo_price',
      actionLabel: `Catat Harga Asal (${ordersMissingPromoOriginalPrice.length})`,
    });
  }

  const transaksiIssueCount =
    paidMissingStockOutOrders.length +
    unverifiedPaidCandidates.length +
    ordersMissingCoa.length +
    ordersMissingPromoOriginalPrice.length;

  // ===========================================================================
  // PILLAR 2: POS KASIR PRESET & CATALOG HYGIENE
  // ===========================================================================
  let posExpiredPromo = false;
  let posDoneProject = false;
  let posEmptyContainer = false;
  let posEmptyContainerCatalogRatioPct = 100;

  if (posPreset) {
    // 2a. Promo preset pointing to expired or Berakhir promo
    if (posPreset.promoId && posPreset.promoId !== 'none') {
      const matchedPromo = promos.find((p) => p.id === posPreset.promoId);
      const endIso = matchedPromo
        ? parseFinancialDateToIso(matchedPromo.tanggalSelesai)
        : null;
      if (
        !matchedPromo ||
        matchedPromo.status === 'Berakhir' ||
        (endIso && endIso < referenceDateIso)
      ) {
        posExpiredPromo = true;
      }
    }

    // 2b. Proyek SAPA pointing to Done/Completed project
    if (posPreset.proyekSapa && projects.length > 0) {
      const matchedProj = projects.find(
        (p) =>
          p.namaKegiatan.trim().toLowerCase() ===
          posPreset.proyekSapa.trim().toLowerCase()
      );
      if (
        matchedProj &&
        (matchedProj.status === 'Done' || matchedProj.status === 'Completed')
      ) {
        posDoneProject = true;
      }
    }

    // 2c. Non-AUTO stock container that hides physical catalog items due to zero stock
    const containerName = (posPreset.stockOutContainer || '').trim();
    if (containerName && containerName.toUpperCase() !== AUTO_CONTAINER_VALUE) {
      const physicalProducts = products.filter(
        (p) => !isDigitalSalurItem(p) && p.price >= 0
      );
      if (physicalProducts.length > 0) {
        const availableCount = physicalProducts.filter(
          (p) =>
            getRealtimeStockForSalurProductInContainer(
              p,
              containerName,
              stokItems
            ) > 0
        ).length;
        posEmptyContainerCatalogRatioPct = Math.round(
          (availableCount / physicalProducts.length) * 100
        );
        if (availableCount === 0 || posEmptyContainerCatalogRatioPct < 35) {
          posEmptyContainer = true;
        }
      }
    }
  }

  const posIssueCount =
    (posExpiredPromo ? 1 : 0) +
    (posDoneProject ? 1 : 0) +
    (posEmptyContainer ? 1 : 0);

  if (posEmptyContainer && posPreset) {
    findings.push({
      id: 'finding-pos-empty-container',
      pillar: 'pos',
      severity: 'kritis',
      category: 'Rak Kasir Kosong',
      title: `Preset POS "${posPreset.stockOutContainer}" hanya memuat ${posEmptyContainerCatalogRatioPct}% katalog fisik`,
      description: `Kontainer spesifik pada preset kasir menyebabkan produk buku/merchandise berstok di gudang lain tidak tampil di POS Kasir.`,
      recordRef: posPreset.stockOutContainer,
      fixKey: 'heal_pos_preset',
      actionLabel: 'Pulihkan Mode AUTO & Preset',
    });
  }

  if (posExpiredPromo && posPreset) {
    findings.push({
      id: 'finding-pos-expired-promo',
      pillar: 'pos',
      severity: 'kritis',
      category: 'Promo Kasir Berakhir',
      title: `Preset POS masih menempel pada promo "${posPreset.promoName}" yang kedaluwarsa`,
      description: `Setiap transaksi baru di POS berisiko menerapkan potongan diskon dari promo yang sudah berakhir.`,
      recordRef: posPreset.promoName,
      fixKey: 'heal_pos_preset',
      actionLabel: 'Lepas Promo Kedaluwarsa',
    });
  }

  if (posDoneProject && posPreset) {
    findings.push({
      id: 'finding-pos-done-project',
      pillar: 'pos',
      severity: 'perhatian',
      category: 'Proyek Kasir Selesai',
      title: `Preset Proyek POS "${posPreset.proyekSapa}" sudah berstatus Done`,
      description: `Arahkan preset proyek ke proyek berstatus Ongoing agar sinkronisasi peserta A-AJAR tetap relevan.`,
      recordRef: posPreset.proyekSapa,
      fixKey: 'heal_pos_preset',
      actionLabel: 'Pindah ke Proyek Ongoing',
    });
  }

  // ===========================================================================
  // PILLAR 3: LIST PROMO S-SALUR LIFECYCLE & CHANNELS
  // ===========================================================================
  const expiredOngoingPromos: PromoSalurItem[] = [];
  const channelSyncGapPromos: PromoSalurItem[] = [];
  const nearQuotaPromos: PromoQuotaWarningItem[] = [];

  promos.forEach((promo) => {
    const endIso = parseFinancialDateToIso(promo.tanggalSelesai);
    if (
      (promo.status === 'Ongoing' || promo.status === 'Coming Soon') &&
      endIso &&
      endIso < referenceDateIso
    ) {
      expiredOngoingPromos.push(promo);
    }

    // Channel / Kode sync checks
    const entries = promo.channelEntries || [];
    const entryViaSet = new Set(
      entries.map((e) => e.viaName.trim().toLowerCase()).filter(Boolean)
    );
    const channelsSet = new Set(
      (promo.channels || []).map((c) => c.trim().toLowerCase()).filter(Boolean)
    );
    const entryCodes = entries
      .map((e) => e.kodePromo.trim())
      .filter(Boolean);
    const topCodes = new Set(
      (promo.kodePromo || []).map((c) => c.trim()).filter(Boolean)
    );

    const hasChannelMismatch =
      entryViaSet.size !== channelsSet.size ||
      Array.from(channelsSet).some((c) => !entryViaSet.has(c)) ||
      entryCodes.some((code) => !topCodes.has(code)) ||
      (promo.channels || []).length === 0 ||
      !(promo.discounts && promo.discounts.length > 0);

    if (hasChannelMismatch) {
      channelSyncGapPromos.push(promo);
    }

    // Quota checks >= 80%
    const quota = parsePromoQuotaRatio(promo.persentaseKuota);
    if (quota && quota.pct >= 80) {
      nearQuotaPromos.push({
        promo,
        used: quota.used,
        max: quota.max,
        pct: quota.pct,
      });
    }
  });

  if (expiredOngoingPromos.length > 0) {
    findings.push({
      id: 'finding-promo-expired',
      pillar: 'promo',
      severity: 'kritis',
      category: 'Promo Kedaluwarsa Aktif',
      title: `${expiredOngoingPromos.length} promo melewati batas tanggal selesai namun masih berstatus ${expiredOngoingPromos[0].status}`,
      description: `Promo seperti "${expiredOngoingPromos[0].namaPromo}" (${expiredOngoingPromos[0].tanggalSelesai}) perlu ditutup agar tidak dipilih di POS/Order.`,
      recordRef: expiredOngoingPromos
        .slice(0, 2)
        .map((p) => p.namaPromo)
        .join(', '),
      fixKey: 'close_expired_promos',
      actionLabel: `Tutup Promo Berakhir (${expiredOngoingPromos.length})`,
    });
  }

  if (channelSyncGapPromos.length > 0) {
    findings.push({
      id: 'finding-promo-channel-sync',
      pillar: 'promo',
      severity: 'perhatian',
      category: 'Sinkronisasi Kanal & Kode',
      title: `${channelSyncGapPromos.length} promo memiliki ketidaksinkronan kanal, kode, atau aturan diskon`,
      description: `Daftar kanal belum sejajar dengan entri kode promo per kanal atau metadata diskon kosong.`,
      recordRef: channelSyncGapPromos[0].namaPromo,
      fixKey: 'sync_promo_channels',
      actionLabel: `Selaraskan Kanal (${channelSyncGapPromos.length})`,
    });
  }

  if (nearQuotaPromos.length > 0) {
    findings.push({
      id: 'finding-promo-quota',
      pillar: 'promo',
      severity: 'perhatian',
      category: 'Kuota Promo Menipis',
      title: `${nearQuotaPromos.length} promo memakai >= 80% kuota pemakaian`,
      description: `Promo "${nearQuotaPromos[0].promo.namaPromo}" mencapai ${nearQuotaPromos[0].used}/${nearQuotaPromos[0].max} (${nearQuotaPromos[0].pct}%).`,
      recordRef: `${nearQuotaPromos[0].used}/${nearQuotaPromos[0].max}`,
    });
  }

  const promoIssueCount =
    expiredOngoingPromos.length +
    channelSyncGapPromos.length +
    nearQuotaPromos.length;

  // ===========================================================================
  // PILLAR 4: BEP ITEM SALUR, MODAL ROYALTI & VALUASI STOK
  // ===========================================================================
  const syncedBep = syncBepWithLiveTransactions(
    bepRecords,
    salurOrders,
    modalItems,
    referenceDateIso
  );
  const existingBepProductIds = new Set(
    syncedBep.map((b) => b.productId).filter(Boolean)
  );
  const existingBepTitles = new Set(
    syncedBep.map((b) => b.title.toLowerCase().trim()).filter(Boolean)
  );

  const soldProductIds = new Set<string>();
  const soldProductTitles = new Set<string>();
  salurOrders.forEach((o) => {
    if (!isOrderPaidStatus(o)) return;
    (o.items || []).forEach((it) => {
      if (it.productId) soldProductIds.add(it.productId);
      if (it.title) soldProductTitles.add(it.title.toLowerCase().trim());
    });
  });

  const missingBepProducts = products.filter((prod) => {
    if (isDigitalSalurItem(prod) || prod.price <= 0) return false;
    const isSoldOrPaidBook =
      soldProductIds.has(prod.id) ||
      soldProductTitles.has(prod.title.toLowerCase().trim()) ||
      (prod.subJenis || '').toLowerCase().includes('berbayar') ||
      (prod.subtitle || '').toLowerCase().includes('buku berbayar');
    if (!isSoldOrPaidBook) return false;

    const alreadyInBep =
      existingBepProductIds.has(prod.id) ||
      existingBepTitles.has(prod.title.toLowerCase().trim());
    return !alreadyInBep;
  });

  const redModalMutasiItems = modalItems.filter(
    (m) => m.mutasiSummaryBadgeColor === 'red'
  );

  // Detect unlinked DB mutasi candidates for red yearGroups
  const usedMutasiIds = new Set<string>();
  modalItems.forEach((m) =>
    m.yearGroups.forEach((yg) =>
      (yg.connectedMutasiList || []).forEach((c) => usedMutasiIds.add(c.mutasiId))
    )
  );

  const connectableModalMutasiCandidates: ModalMutasiMatchCandidate[] = [];
  redModalMutasiItems.forEach((mItem) => {
    mItem.yearGroups.forEach((yg) => {
      if (yg.mutasiBadgeColor !== 'red') return;
      const paid = (yg.connectedMutasiList || []).reduce(
        (s, c) => s + c.nominal,
        0
      );
      const deficit = Math.max(0, yg.yangKitaBayar - paid);
      if (deficit <= 0) return;

      const titleTokens = mItem.title
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 4);

      const matchedMutasi = mutasiItems.find((mu) => {
        if (mu.type !== 'DB' || usedMutasiIds.has(mu.id)) return false;
        const text = `${mu.keteranganBank} ${mu.catatan || ''}`.toLowerCase();
        const codeMatch =
          (yg.mutasiCode && text.includes(yg.mutasiCode.toLowerCase())) ||
          (yg.mutasiCodes || []).some((c) => text.includes(c.toLowerCase()));
        const titleMatch =
          titleTokens.length > 0 &&
          titleTokens.some((tok) => text.includes(tok));
        const amountMatch =
          Math.abs((mu.amount || 0) - deficit) <= 1000 ||
          Math.abs((mu.amount || 0) - yg.yangKitaBayar) <= 1000;
        return codeMatch || (titleMatch && amountMatch);
      });

      connectableModalMutasiCandidates.push({
        modalItem: mItem,
        yearGroupId: yg.id,
        tahun: yg.tahun,
        matchedMutasi,
        deficitRp: deficit,
      });
    });
  });

  // Compute valuation to identify physical paid SKUs stuck on fallback 40% estimation
  const valuationSummary = computeSalurSalesAndStockValuation({
    salurItems: products,
    salurOrders,
    modalItems,
    stokItems,
    fallbackCostRatioPct: 40,
    lowStockThreshold: 35,
  });

  const estimatedValuationSkus = valuationSummary.rows.filter(
    (r) =>
      !r.isDigital &&
      r.hargaJual > 0 &&
      r.costMethod === 'estimated_ratio' &&
      (r.stokUnit > 0 || r.qtyPaid > 0)
  );

  if (missingBepProducts.length > 0) {
    findings.push({
      id: 'finding-bep-missing-items',
      pillar: 'bep',
      severity: 'kritis',
      category: 'Item Belum Masuk BEP',
      title: `${missingBepProducts.length} produk berbayar/terjual belum terdaftar di Report BEP`,
      description: `Produk seperti "${missingBepProducts[0].title}" belum memiliki kartu pengawasan BEP sehingga titik impas tidak terpantau.`,
      recordRef: missingBepProducts
        .slice(0, 2)
        .map((p) => p.title)
        .join(', '),
      fixKey: 'sync_missing_bep',
      actionLabel: `Tambahkan ke BEP (${missingBepProducts.length})`,
    });
  }

  const autoConnectableCount = connectableModalMutasiCandidates.filter(
    (c) => Boolean(c.matchedMutasi)
  ).length;
  if (redModalMutasiItems.length > 0) {
    findings.push({
      id: 'finding-modal-red-mutasi',
      pillar: 'bep',
      severity: autoConnectableCount > 0 ? 'kritis' : 'perhatian',
      category: 'Mutasi Modal & Royalti',
      title: `${redModalMutasiItems.length} item Modal memiliki selisih/belum terhubung mutasi debit`,
      description:
        autoConnectableCount > 0
          ? `${autoConnectableCount} mutasi bank debit cocok siap ditautkan otomatis ke ledger Modal Item.`
          : `Perlu penautan kode mutasi bank pembayaran royalti/cetak pada menu Modal Item.`,
      recordRef: redModalMutasiItems[0].title,
      fixKey: autoConnectableCount > 0 ? 'connect_modal_mutasi' : undefined,
      actionLabel:
        autoConnectableCount > 0
          ? `Tautkan Mutasi (${autoConnectableCount})`
          : undefined,
    });
  }

  if (estimatedValuationSkus.length > 0) {
    findings.push({
      id: 'finding-valuation-estimated',
      pillar: 'bep',
      severity: 'perhatian',
      category: 'HPP Valuasi Masih Estimasi',
      title: `${estimatedValuationSkus.length} SKU fisik pada Valuasi Stok masih memakai estimasi HPP 40%`,
      description: `SKU seperti "${estimatedValuationSkus[0].title}" belum punya batch Modal Item sehingga margin laba kotor bersifat estimasi.`,
      recordRef: estimatedValuationSkus
        .slice(0, 2)
        .map((s) => s.title)
        .join(', '),
      fixKey: 'init_modal_batches',
      actionLabel: `Buat Batch Modal (${estimatedValuationSkus.length})`,
    });
  }

  const bepIssueCount =
    missingBepProducts.length +
    redModalMutasiItems.length +
    estimatedValuationSkus.length;

  const criticalCount = findings.filter((f) => f.severity === 'kritis').length;
  const warningCount = findings.filter((f) => f.severity === 'perhatian').length;
  const totalIssueCount =
    transaksiIssueCount + posIssueCount + promoIssueCount + bepIssueCount;

  const totalChecks = Math.max(
    12,
    salurOrders.length + promos.length + products.length + 4
  );
  const weightedPenalty = criticalCount * 6 + warningCount * 3;
  const healthScorePct = Math.max(
    35,
    Math.min(100, Math.round(100 - (weightedPenalty / Math.max(20, totalChecks)) * 45))
  );

  return {
    referenceDateIso,
    healthScorePct,
    totalIssueCount,
    criticalCount,
    warningCount,
    paidMissingStockOutOrders,
    unverifiedPaidCandidates,
    ordersMissingCoa,
    ordersMissingPromoOriginalPrice,
    transaksiIssueCount,
    posPreset,
    posExpiredPromo,
    posDoneProject,
    posEmptyContainer,
    posEmptyContainerCatalogRatioPct,
    posIssueCount,
    expiredOngoingPromos,
    channelSyncGapPromos,
    nearQuotaPromos,
    promoIssueCount,
    missingBepProducts,
    redModalMutasiItems,
    connectableModalMutasiCandidates,
    estimatedValuationSkus,
    bepIssueCount,
    findings,
  };
}

// =============================================================================
// 1-CLICK EXECUTION HANDLERS
// =============================================================================

export function executeOneClickSyncPaidOrderStockOut(
  salurOrders: SalurOrder[],
  actorName: string = 'Admin S-SALUR'
): { syncedCount: number } {
  const digest = buildSalurCommerceAuditDigest({ salurOrders });
  if (digest.paidMissingStockOutOrders.length === 0) {
    return { syncedCount: 0 };
  }

  let syncedCount = 0;
  digest.paidMissingStockOutOrders.forEach((order) => {
    syncStockInOutOnSalurOrderSaved({
      id: order.id,
      orderNumber: order.orderNumber,
      date: order.date,
      isHadiah: order.isHadiah,
      printStatusBadge: order.printStatusBadge,
      alamat: order.alamat,
      items: order.items,
      ekspedisi: order.ekspedisi,
      stockOutContainer: order.stockOutContainer || AUTO_CONTAINER_VALUE,
      stockOutLokasi: order.stockOutLokasi,
      printDate: order.printDate,
    });
    syncedCount += 1;
  });

  if (syncedCount > 0) {
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: digest.paidMissingStockOutOrders
        .slice(0, 3)
        .map((o) => o.orderNumber)
        .join(', '),
      recordTitle: `Sinkronisasi Stock-Out ${syncedCount} Order Paid`,
      actionType: 'Ubah',
      field: 'Log Stock In/Out Penjualan',
      oldValue: `${syncedCount} order Paid belum potong stok`,
      newValue: `${syncedCount} log Stock-Out tercatat`,
      alasan: 'Eksekusi perbaikan 1-klik kendali niaga S-SALUR',
      author: actorName,
    });
    emitSalurCommerceAuditUpdated();
  }

  return { syncedCount };
}

export function executeOneClickVerifyPaidSalurOrders(
  salurOrders: SalurOrder[],
  mutasiItems: MutasiItem[],
  actorName: string = 'Admin S-SALUR',
  onUpdateOrders?: (updated: SalurOrder[]) => void,
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void
): { verifiedCount: number; mutasiLinkedCount: number } {
  const digest = buildSalurCommerceAuditDigest({ salurOrders, mutasiItems });
  if (digest.unverifiedPaidCandidates.length === 0 || !onUpdateOrders) {
    return { verifiedCount: 0, mutasiLinkedCount: 0 };
  }

  const candidateByOrderId = new Map(
    digest.unverifiedPaidCandidates.map((c) => [c.order.id, c])
  );
  let verifiedCount = 0;

  const updatedOrders = salurOrders.map((order) => {
    const cand = candidateByOrderId.get(order.id);
    if (!cand) return order;
    verifiedCount += 1;
    const nextBadges = order.statusBadges.includes('Paid')
      ? order.statusBadges
      : ['Paid', ...order.statusBadges];
    return {
      ...order,
      paymentStatus: 'Paid' as const,
      statusBadges: nextBadges,
    };
  });

  let mutasiLinkedCount = 0;
  let nextMutasi = mutasiItems;
  digest.unverifiedPaidCandidates.forEach((cand) => {
    if (cand.matchedMutasi && onUpdateMutasiItems) {
      const mTarget = cand.matchedMutasi;
      const already = (mTarget.linkedTransactions || []).some(
        (lt) => lt.orderId === cand.order.id
      );
      if (!already) {
        mutasiLinkedCount += 1;
        nextMutasi = nextMutasi.map((m) =>
          m.id === mTarget.id
            ? {
                ...m,
                linkedTransactions: [
                  ...(m.linkedTransactions || []),
                  {
                    id: `link-${Date.now()}-${cand.order.id}`,
                    kode: cand.order.orderNumber,
                    nominalAkhir: cand.amount,
                    dbCr: 'CR',
                    sumber: 'S-SALUR',
                    orderId: cand.order.id,
                  },
                ],
              }
            : m
        );
      }
    }
  });

  if (verifiedCount > 0) {
    onUpdateOrders(updatedOrders);
    if (mutasiLinkedCount > 0 && onUpdateMutasiItems) {
      onUpdateMutasiItems(nextMutasi);
    }
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: digest.unverifiedPaidCandidates[0].order.orderNumber,
      recordTitle: `Verifikasi Lunas ${verifiedCount} Pesanan`,
      actionType: 'Status Bayar',
      field: 'Status Pembayaran',
      oldValue: 'Belum Bayar',
      newValue: `Paid (${mutasiLinkedCount} mutasi tertaut)`,
      alasan: 'Verifikasi otomatis dari bukti Say Paid / Mutasi CR cocok',
      author: actorName,
    });
    emitSalurCommerceAuditUpdated();
  }

  return { verifiedCount, mutasiLinkedCount };
}

export function executeOneClickFillOrderItemCoa(
  salurOrders: SalurOrder[],
  salurProducts?: SalurProduct[],
  actorName: string = 'Admin S-SALUR',
  onUpdateOrders?: (updated: SalurOrder[]) => void
): { updatedOrderCount: number; updatedLineCount: number } {
  if (!onUpdateOrders) return { updatedOrderCount: 0, updatedLineCount: 0 };
  const products =
    salurProducts && salurProducts.length > 0
      ? salurProducts
      : getStoredSalurProducts();

  let updatedOrderCount = 0;
  let updatedLineCount = 0;

  const updatedOrders = salurOrders.map((order) => {
    let orderChanged = false;
    const nextItems = (order.items || []).map((it) => {
      if (it.coaNoAkun && it.coaNamaAkun) return it;
      const prod = matchProductForOrderItem(it, products);
      if (prod?.coaNoAkun && prod?.coaNamaAkun) {
        orderChanged = true;
        updatedLineCount += 1;
        return {
          ...it,
          coaNoAkun: prod.coaNoAkun,
          coaNamaAkun: prod.coaNamaAkun,
        };
      }
      return it;
    });

    if (orderChanged) {
      updatedOrderCount += 1;
      return { ...order, items: nextItems };
    }
    return order;
  });

  if (updatedOrderCount > 0) {
    onUpdateOrders(updatedOrders);
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${updatedOrderCount} orders`,
      recordTitle: `Pemetaan COA ${updatedLineCount} Baris Pesanan`,
      actionType: 'Ubah',
      field: 'Akun Pendapatan COA',
      oldValue: 'Belum terisi pada baris pesanan',
      newValue: `${updatedLineCount} item dilengkapi dari master Item S-SALUR`,
      alasan: 'Perbaikan 1-klik kelengkapan jurnal COA Transaksi S-SALUR',
      author: actorName,
    });
    emitSalurCommerceAuditUpdated();
  }

  return { updatedOrderCount, updatedLineCount };
}

export function executeOneClickNormalizeOrderPromoBreakdown(
  salurOrders: SalurOrder[],
  salurProducts?: SalurProduct[],
  actorName: string = 'Admin S-SALUR',
  onUpdateOrders?: (updated: SalurOrder[]) => void
): { updatedOrderCount: number } {
  if (!onUpdateOrders) return { updatedOrderCount: 0 };
  const products =
    salurProducts && salurProducts.length > 0
      ? salurProducts
      : getStoredSalurProducts();

  let updatedOrderCount = 0;
  const updatedOrders = salurOrders.map((order) => {
    if (order.isHadiah) return order;
    let changed = false;
    const nextItems = (order.items || []).map((it) => {
      if (it.originalPrice && it.originalPrice > it.price) return it;
      const prod = matchProductForOrderItem(it, products);
      if (prod && prod.price > 0 && it.price > 0 && it.price < prod.price) {
        changed = true;
        const pct = Math.round(((prod.price - it.price) / prod.price) * 100);
        return {
          ...it,
          originalPrice: prod.price,
          promoDiscountText: it.promoDiscountText || `${pct}%`,
        };
      }
      return it;
    });
    if (changed) {
      updatedOrderCount += 1;
      return { ...order, items: nextItems };
    }
    return order;
  });

  if (updatedOrderCount > 0) {
    onUpdateOrders(updatedOrders);
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${updatedOrderCount} orders`,
      recordTitle: `Normalisasi Harga Normal Promo (${updatedOrderCount} Order)`,
      actionType: 'Ubah',
      field: 'Harga Asal & Selisih Promo',
      oldValue: 'originalPrice kosong',
      newValue: 'Terisi sesuai harga katalog resmi',
      alasan: 'Perbaikan 1-klik transparansi histori diskon',
      author: actorName,
    });
    emitSalurCommerceAuditUpdated();
  }

  return { updatedOrderCount };
}

export function executeOneClickHealPosPreset(
  projects: ProjectItem[] = [],
  promoList?: PromoSalurItem[],
  actorName: string = 'Kasir Salur'
): { healedFields: string[]; nextPreset: PosPresetAuditSnapshot | null } {
  const current = loadStoredPosPresetSafe();
  const promos = promoList && promoList.length > 0 ? promoList : loadPromoSalur();
  const referenceDateIso = toLocalIsoDate(new Date());

  const fallbackProject =
    projects.find((p) => p.status === 'Ongoing')?.namaKegiatan ||
    projects[0]?.namaKegiatan ||
    'Indonesia Lamrim Retreat 2021';

  const base: PosPresetAuditSnapshot = current || {
    proyekSapa: fallbackProject,
    stockOutContainer: AUTO_CONTAINER_VALUE,
    stockOutLokasi: '',
    promoId: 'none',
    promoName: 'Tanpa Promo',
    promoDiscountPercent: 0,
    ekspedisiName: 'Ambil di Tempat / Stand',
    ongkir: 0,
    kodeUnikMode: 'auto_inc',
    currentKodeUnik: 1,
    viaName: 'POS Kasir Stand',
  };

  const healedFields: string[] = [];
  const nextPreset: PosPresetAuditSnapshot = { ...base };

  // Fix container to AUTO if non-AUTO and low/zero coverage
  if (
    base.stockOutContainer &&
    base.stockOutContainer.toUpperCase() !== AUTO_CONTAINER_VALUE
  ) {
    nextPreset.stockOutContainer = AUTO_CONTAINER_VALUE;
    nextPreset.stockOutLokasi = '';
    healedFields.push('Mode Kontainer AUTO');
  }

  // Fix expired promo
  if (base.promoId && base.promoId !== 'none') {
    const matchedPromo = promos.find((p) => p.id === base.promoId);
    const endIso = matchedPromo
      ? parseFinancialDateToIso(matchedPromo.tanggalSelesai)
      : null;
    if (
      !matchedPromo ||
      matchedPromo.status === 'Berakhir' ||
      (endIso && endIso < referenceDateIso)
    ) {
      nextPreset.promoId = 'none';
      nextPreset.promoName = 'Tanpa Promo';
      nextPreset.promoDiscountPercent = 0;
      healedFields.push('Lepas Promo Kedaluwarsa');
    }
  }

  // Fix Done project
  if (base.proyekSapa && projects.length > 0) {
    const matchedProj = projects.find(
      (p) =>
        p.namaKegiatan.trim().toLowerCase() ===
        base.proyekSapa.trim().toLowerCase()
    );
    if (
      matchedProj &&
      (matchedProj.status === 'Done' || matchedProj.status === 'Completed')
    ) {
      nextPreset.proyekSapa = fallbackProject;
      healedFields.push('Proyek Ongoing Aktif');
    }
  }

  if (healedFields.length > 0) {
    try {
      localStorage.setItem(
        POS_KASIR_PRESET_STORAGE_KEY,
        JSON.stringify(nextPreset)
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent(POS_KASIR_PRESET_UPDATED_EVENT, { detail: nextPreset })
        );
      }
      dispatchAuditEvent({
        module: 'S-SALUR',
        recordId: 'POS-PRESET',
        recordTitle: 'Pemulihan Preset POS Kasir',
        actionType: 'Ubah',
        field: 'Konfigurasi Sticky Kasir',
        oldValue: `${base.stockOutContainer} · ${base.promoName}`,
        newValue: `${nextPreset.stockOutContainer} · ${nextPreset.promoName}`,
        alasan: `Pemulihan otomatis preset kasir (${healedFields.join(', ')})`,
        author: actorName,
      });
      emitSalurCommerceAuditUpdated();
    } catch {
      // ignore
    }
  }

  return { healedFields, nextPreset };
}

export function executeOneClickCloseExpiredPromos(
  promoList?: PromoSalurItem[],
  actorName: string = 'Admin Promo'
): { closedCount: number; updatedPromos: PromoSalurItem[] } {
  const promos = promoList && promoList.length > 0 ? promoList : loadPromoSalur();
  const referenceDateIso = toLocalIsoDate(new Date());
  let closedCount = 0;

  const updatedPromos = promos.map((p) => {
    const endIso = parseFinancialDateToIso(p.tanggalSelesai);
    if (
      (p.status === 'Ongoing' || p.status === 'Coming Soon') &&
      endIso &&
      endIso < referenceDateIso
    ) {
      closedCount += 1;
      return { ...p, status: 'Berakhir' as const };
    }
    return p;
  });

  if (closedCount > 0) {
    savePromoSalur(updatedPromos);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(PROMO_SALUR_UPDATED_EVENT));
    }
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${closedCount} promo`,
      recordTitle: `Penutupan ${closedCount} Promo Kedaluwarsa`,
      actionType: 'Ubah',
      field: 'Status Promo S-SALUR',
      oldValue: 'Ongoing / Coming Soon',
      newValue: 'Berakhir',
      alasan: 'Tanggal selesai promo telah melewati tanggal berjalan',
      author: actorName,
    });
    emitSalurCommerceAuditUpdated();
  }

  return { closedCount, updatedPromos };
}

export function executeOneClickSyncPromoChannelsAndCodes(
  promoList?: PromoSalurItem[],
  actorName: string = 'Admin Promo'
): { syncedCount: number; updatedPromos: PromoSalurItem[] } {
  const promos = promoList && promoList.length > 0 ? promoList : loadPromoSalur();
  let syncedCount = 0;

  const updatedPromos = promos.map((p) => {
    const entries = [...(p.channelEntries || [])];
    const channels = [...(p.channels || [])];

    // Ensure every channel string has an entry
    channels.forEach((ch, idx) => {
      if (
        !entries.some(
          (e) => e.viaName.trim().toLowerCase() === ch.trim().toLowerCase()
        )
      ) {
        entries.push({
          id: `ch-sync-${Date.now()}-${idx}`,
          viaName: ch.trim(),
          kodePromo: p.kodePromo?.[0] || '',
        });
      }
    });

    // Ensure every entry viaName is in channels
    const syncedChannels = Array.from(
      new Set([
        ...channels.map((c) => c.trim()).filter(Boolean),
        ...entries.map((e) => e.viaName.trim()).filter(Boolean),
      ])
    );

    const syncedCodes = Array.from(
      new Set([
        ...(p.kodePromo || []).map((c) => c.trim()).filter(Boolean),
        ...entries.map((e) => e.kodePromo.trim()).filter(Boolean),
      ])
    );

    // Ensure at least one discount rule if subtitle mentions % or Rp
    let syncedDiscounts = p.discounts ? [...p.discounts] : [];
    if (syncedDiscounts.length === 0) {
      const pctMatch = p.subtitle?.match(/(\d+)\s*%/);
      const rpMatch = p.subtitle?.match(/Rp\s*([\d.]+)/i);
      syncedDiscounts = [
        {
          id: `disc-sync-${Date.now()}`,
          unit: pctMatch ? '%' : 'Rp',
          nominal: pctMatch
            ? pctMatch[1]
            : rpMatch
            ? rpMatch[1].replace(/\./g, '')
            : '10',
          itemSalur: '',
        },
      ];
    }

    const changed =
      syncedChannels.length !== (p.channels || []).length ||
      entries.length !== (p.channelEntries || []).length ||
      syncedCodes.length !== (p.kodePromo || []).length ||
      syncedDiscounts.length !== (p.discounts || []).length;

    if (changed) {
      syncedCount += 1;
      return {
        ...p,
        channels: syncedChannels,
        channelEntries: entries,
        kodePromo: syncedCodes,
        discounts: syncedDiscounts,
      };
    }
    return p;
  });

  if (syncedCount > 0) {
    savePromoSalur(updatedPromos);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(PROMO_SALUR_UPDATED_EVENT));
    }
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${syncedCount} promo`,
      recordTitle: `Sinkronisasi Kanal & Kode ${syncedCount} Promo`,
      actionType: 'Ubah',
      field: 'Kanal, Kode & Diskon Promo',
      oldValue: 'Kanal/kode tidak selaras',
      newValue: 'Tersinkron penuh',
      alasan: 'Perbaikan 1-klik konsistensi channelEntries & kode promo',
      author: actorName,
    });
    emitSalurCommerceAuditUpdated();
  }

  return { syncedCount, updatedPromos };
}

export function executeOneClickSyncMissingBepRecords(
  salurOrders: SalurOrder[],
  salurProducts?: SalurProduct[],
  actorName: string = 'Admin Keuangan'
): { addedCount: number; updatedRecords: BepItemSalurRecord[] } {
  const products =
    salurProducts && salurProducts.length > 0
      ? salurProducts
      : getStoredSalurProducts();
  const currentBep = loadStoredBepRecordsSafe();
  const modalItems = getStoredModalSalurItemsSafe();
  const digest = buildSalurCommerceAuditDigest({
    salurOrders,
    salurProducts: products,
    bepRecordsOverride: currentBep,
    modalItemsOverride: modalItems,
  });

  if (digest.missingBepProducts.length === 0) {
    return { addedCount: 0, updatedRecords: currentBep };
  }

  const newEntries: BepItemSalurRecord[] = digest.missingBepProducts.map(
    (prod, idx) => {
      const cetak = prod.printedCount || Math.max(prod.stock || 0, 100);
      return {
        id: `bep-sync-${prod.id}-${Date.now()}-${idx}`,
        productId: prod.id,
        title: prod.title,
        subtitle:
          prod.subtitle || `${prod.subJenis || 'Buku Berbayar'}, ${prod.code || '2021'}`,
        price: prod.price,
        coverKey: prod.coverKey || 'lakon-hidup',
        cetak,
        stok: prod.stock || 0,
        tersalurUnit: 0,
        tersalurRp: 0,
        bepUnit: 0,
        totalModalRp: 0,
        selisihBepRp: 0,
        isBep: false,
        selisihBepUnit: 0,
        inflows: [],
        outflows: [],
      };
    }
  );

  const mergedRaw = [...currentBep, ...newEntries];
  const synced = syncBepWithLiveTransactions(
    mergedRaw,
    salurOrders,
    modalItems,
    toLocalIsoDate(new Date())
  );

  try {
    localStorage.setItem(BEP_STORAGE_KEY, JSON.stringify(synced));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(BEP_SALUR_UPDATED_EVENT));
    }
  } catch {
    // ignore storage quota errors
  }

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: newEntries.map((e) => e.productId).join(', '),
    recordTitle: `Registrasi ${newEntries.length} Item ke Report BEP`,
    actionType: 'Tambah',
    field: 'Ledger BEP Item Salur',
    oldValue: `${currentBep.length} item tercatat`,
    newValue: `${synced.length} item tercatat`,
    alasan: 'Sinkronisasi otomatis produk berbayar/terjual ke Report BEP',
    author: actorName,
  });
  emitSalurCommerceAuditUpdated();

  return { addedCount: newEntries.length, updatedRecords: synced };
}

export function executeOneClickConnectModalMutasi(
  mutasiItems: MutasiItem[],
  actorName: string = 'Admin Keuangan'
): { linkedCount: number; updatedModalItems: ModalSalurItem[] } {
  const modalItems = getStoredModalSalurItemsSafe();
  const digest = buildSalurCommerceAuditDigest({
    salurOrders: [],
    mutasiItems,
    modalItemsOverride: modalItems,
  });

  const connectable = digest.connectableModalMutasiCandidates.filter(
    (c) => Boolean(c.matchedMutasi)
  );
  if (connectable.length === 0) {
    return { linkedCount: 0, updatedModalItems: modalItems };
  }

  let linkedCount = 0;
  const updatedModalItems = modalItems.map((mItem) => {
    const matchesForItem = connectable.filter(
      (c) => c.modalItem.id === mItem.id && c.matchedMutasi
    );
    if (matchesForItem.length === 0) return mItem;

    const nextYearGroups = mItem.yearGroups.map((yg) => {
      const cand = matchesForItem.find((c) => c.yearGroupId === yg.id);
      if (!cand?.matchedMutasi) return yg;
      const mu = cand.matchedMutasi;
      const already = (yg.connectedMutasiList || []).some(
        (c) => c.mutasiId === mu.id
      );
      if (already) return yg;

      linkedCount += 1;
      const extractedCode =
        mu.keteranganBank.match(/DB\.[A-Z0-9.]+/i)?.[0] ||
        `MUT-${mu.id.slice(-6).toUpperCase()}`;
      const newConn: ModalSalurConnectedMutasi = {
        id: `conn-auto-${Date.now()}-${yg.id}`,
        mutasiId: mu.id,
        mutasiCode: extractedCode,
        bankAccount: mu.bankAccount,
        date: mu.date,
        nominal: mu.amount,
        keterangan: mu.keteranganBank,
      };
      return {
        ...yg,
        connectedMutasiList: [...(yg.connectedMutasiList || []), newConn],
      };
    });

    return recalculateModalSalurItem({ ...mItem, yearGroups: nextYearGroups });
  });

  if (linkedCount > 0) {
    try {
      localStorage.setItem(
        MODAL_SALUR_STORAGE_KEY,
        JSON.stringify(updatedModalItems)
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('stok_salur_updated'));
      }
    } catch {
      // ignore
    }

    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${linkedCount} mutasi modal`,
      recordTitle: `Penautan ${linkedCount} Mutasi Debit ke Modal Item`,
      actionType: 'Ubah',
      field: 'Mutasi Pembayaran Royalti/Cetak',
      oldValue: 'Belum terhubung penuh',
      newValue: `${linkedCount} mutasi DB ditautkan`,
      alasan: 'Auto-match mutasi debit royalti ke Modal Item S-SALUR',
      author: actorName,
    });
    emitSalurCommerceAuditUpdated();
  }

  return { linkedCount, updatedModalItems };
}

export function executeOneClickInitializeModalBatchesForEstimatedSkus(
  salurOrders: SalurOrder[],
  salurProducts?: SalurProduct[],
  actorName: string = 'Admin Keuangan'
): { initializedCount: number; updatedModalItems: ModalSalurItem[] } {
  const products =
    salurProducts && salurProducts.length > 0
      ? salurProducts
      : getStoredSalurProducts();
  const modalItems = getStoredModalSalurItemsSafe();
  const digest = buildSalurCommerceAuditDigest({
    salurOrders,
    salurProducts: products,
    modalItemsOverride: modalItems,
  });

  if (digest.estimatedValuationSkus.length === 0) {
    return { initializedCount: 0, updatedModalItems: modalItems };
  }

  const nextModalItems = [...modalItems];
  let initializedCount = 0;

  digest.estimatedValuationSkus.forEach((sku) => {
    const alreadyExists = nextModalItems.some(
      (m) =>
        m.productId === sku.productId ||
        m.title.toLowerCase().trim() === sku.title.toLowerCase().trim()
    );
    if (alreadyExists) return;

    const batchQty = Math.max(sku.stokUnit + sku.qtyPaid, 50);
    // Conservative 35% production + 6% royalty baseline per unit
    const unitCost = Math.round(sku.hargaJual * 0.4);
    const totalBatchCost = unitCost * batchQty;
    const currentYear = String(new Date().getFullYear());

    initializedCount += 1;
    const newItem: ModalSalurItem = recalculateModalSalurItem({
      id: `modal-init-${sku.productId}-${Date.now()}-${initializedCount}`,
      productId: sku.productId,
      title: sku.title,
      subtitle: sku.subtitle || `${sku.subJenis}, ${sku.code}`,
      stok: sku.stokUnit,
      coverKey: sku.coverKey || 'lakon-hidup',
      tahun: currentYear,
      royalti: '6%',
      jml: batchQty,
      yangKitaBayar: totalBatchCost,
      mutasiSummaryText: 'Belum Ada Mutasi',
      mutasiSummaryBadgeColor: 'red',
      yearGroups: [
        {
          id: `yg-init-${sku.productId}-${currentYear}`,
          tahun: currentYear,
          royalti: '6%',
          jml: batchQty,
          yangKitaBayar: totalBatchCost,
          mutasiBadgeColor: 'red',
          variants: [
            {
              id: `var-init-${sku.productId}`,
              tahun: currentYear,
              royalti: '6%',
              jml: batchQty,
              promo: '-',
              hargaJual: sku.hargaJual,
              yangKitaBayar: totalBatchCost,
            },
          ],
        },
      ],
    });

    nextModalItems.push(newItem);
  });

  if (initializedCount > 0) {
    try {
      localStorage.setItem(
        MODAL_SALUR_STORAGE_KEY,
        JSON.stringify(nextModalItems)
      );
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('stok_salur_updated'));
      }
    } catch {
      // ignore
    }

    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${initializedCount} SKU`,
      recordTitle: `Inisialisasi ${initializedCount} Batch Modal Valuasi`,
      actionType: 'Tambah',
      field: 'Batch HPP Modal Item',
      oldValue: 'Estimasi 40% (tanpa batch)',
      newValue: `${initializedCount} batch modal aktif terdaftar`,
      alasan: 'Mengalihkan SKU fisik dari estimasi ke pelacakan batch modal',
      author: actorName,
    });
    emitSalurCommerceAuditUpdated();
  }

  return { initializedCount, updatedModalItems: nextModalItems };
}
