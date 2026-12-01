import { AgenResiItem } from '../agenResiData';
import { ResiItem } from '../resiData';
import { SalurOrder } from '../salurData';
import { ComplaintItem, MutasiItem } from '../types';
import { formatIsoDateIndo, parseFinancialDateToIso } from './financialDateFilter';
import { calculateOrderBadges } from './orderBadgeHelper';
import {
  diffDaysBetweenIso,
  SEED_REFERENCE_DATE_ISO,
  toLocalIsoDate,
} from './projectDeadlineUtils';

export type ResiSlaStatus = 'breach' | 'warning' | 'ok';

export interface PendingShipmentSlaItem {
  order: SalurOrder;
  orderIsoDate: string | null;
  orderDateDisplay: string;
  ageDays: number;
  slaStatus: ResiSlaStatus;
  isMutasiVerified: boolean;
  isSayPaid: boolean;
  hasPrintedLabel: boolean;
  ongkirRp: number;
  totalDanaRp: number;
  hasOpenComplaint: boolean;
  relatedComplaints: ComplaintItem[];
}

export interface UnlinkedResiCandidateMatch {
  resi: ResiItem;
  candidateOrder: SalurOrder | null;
  confidence: number;
  isHighConfidence: boolean;
  matchReasons: string[];
  orderAlreadyHasResi: boolean;
  alternativeCandidates: Array<{
    order: SalurOrder;
    confidence: number;
    reasons: string[];
  }>;
}

export interface PendingWaResiItem {
  id: string;
  source: 'resi' | 'order';
  resiItem?: ResiItem;
  salurOrder?: SalurOrder;
  recipientName: string;
  noResi: string;
  ekspedisi: string;
  kodeTransaksi: string;
  dateDisplay: string;
  collectedOngkirRp: number;
  actualTarifRp: number;
  ongkirVarianceRp: number;
  hasPhoneOnRecord: boolean;
}

export interface OngkirDiscrepancyItem {
  id: string;
  resi: ResiItem;
  order: SalurOrder;
  collectedOngkirRp: number;
  actualTarifRp: number;
  varianceRp: number; // positive = surplus, negative = courier more expensive
  severity: 'deficit' | 'surplus';
}

export interface ShippingComplaintMatchItem {
  complaint: ComplaintItem;
  matchedOrder?: SalurOrder;
  matchedResi?: ResiItem;
  matchReason: string;
}

export interface CourierPerformanceSummary {
  key: string;
  label: string;
  ekspedisi: string;
  agenPicName?: string;
  paketCount: number;
  totalBeratKg: number;
  totalTarifRp: number;
  avgTarifPerKg: number;
  linkedCount: number;
  unlinkedCount: number;
  pendingWaCount: number;
  linkedRatePercent: number;
  openComplaintCount: number;
  netOngkirVarianceRp: number;
}

export interface ResiLogisticsDigest {
  pendingShipmentOrders: PendingShipmentSlaItem[];
  slaBreachCount: number;
  slaWarningCount: number;
  allUnlinkedResi: UnlinkedResiCandidateMatch[];
  highConfMatches: UnlinkedResiCandidateMatch[];
  pendingWaQueue: PendingWaResiItem[];
  ongkirDiscrepancies: OngkirDiscrepancyItem[];
  openShippingComplaints: ShippingComplaintMatchItem[];
  courierSummaries: CourierPerformanceSummary[];
  totalResiCount: number;
  pendingResiCount: number;
  unlinkedResiCount: number;
  highConfLinkCount: number;
  pendingWaCount: number;
  netOngkirVarianceRp: number;
  deficitOngkirCount: number;
  totalFreightCostRp: number;
}

export function parseRupiahFromText(raw?: string | number | null): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const s = String(raw).trim();
  if (!s) return 0;
  const rpMatch = s.match(/rp\.?\s*([\d.,]+)/i);
  const target = rpMatch ? rpMatch[1] : s;
  const digits = target.replace(/[^\d]/g, '');
  return digits ? parseInt(digits, 10) || 0 : 0;
}

function normalizeTokenText(raw?: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set([
  'jl',
  'jalan',
  'no',
  'rt',
  'rw',
  'kel',
  'kelurahan',
  'kec',
  'kecamatan',
  'kab',
  'kabupaten',
  'kota',
  'desa',
  'dusun',
  'gang',
  'blok',
  'indonesia',
  'jawa',
]);

function extractMeaningfulTokens(raw?: string): string[] {
  return normalizeTokenText(raw)
    .split(' ')
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));
}

function resolveAgeDaysFromDateString(dateStr?: string, realTodayIso?: string): {
  isoDate: string | null;
  dateDisplay: string;
  ageDays: number;
} {
  const iso = parseFinancialDateToIso(dateStr);
  if (!iso) {
    return {
      isoDate: null,
      dateDisplay: dateStr || '-',
      ageDays: 0,
    };
  }
  const today = realTodayIso || toLocalIsoDate(new Date());
  const refIso = iso.startsWith('2021-') || iso.startsWith('2020-') ? SEED_REFERENCE_DATE_ISO : today;
  const diff = diffDaysBetweenIso(refIso, iso);
  return {
    isoDate: iso,
    dateDisplay: formatIsoDateIndo(iso) || dateStr || iso,
    ageDays: Math.max(0, diff),
  };
}

function hasValidResiNumber(noResi?: string): boolean {
  const trimmed = (noResi || '').trim();
  return Boolean(trimmed && trimmed !== '-');
}

function isShippingRelatedComplaint(complaint: ComplaintItem): boolean {
  const text = `${complaint.jenisKomplain || ''} ${complaint.komplain || ''}`.toLowerCase();
  return (
    text.includes('resi') ||
    text.includes('kirim') ||
    text.includes('pengiriman') ||
    text.includes('paket') ||
    text.includes('ekspedisi') ||
    text.includes('kurir') ||
    text.includes('rusak') ||
    text.includes('hilang') ||
    text.includes('terlambat') ||
    text.includes('ongkir') ||
    text.includes('alamat') ||
    text.includes('salur')
  );
}

function calculateResiOrderMatchScore(
  resi: ResiItem,
  order: SalurOrder
): { confidence: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  const resiName = normalizeTokenText(resi.nama);
  const orderRecipient = normalizeTokenText(order.alamat?.recipientName);
  const orderCustomerId = normalizeTokenText(order.customerCode || order.idPenerima || order.customerId);

  // 1. Recipient name match
  if (resiName && orderRecipient) {
    if (resiName === orderRecipient) {
      score += 55;
      reasons.push('Nama penerima cocok persis');
    } else if (
      (resiName.length >= 4 && orderRecipient.includes(resiName)) ||
      (orderRecipient.length >= 4 && resiName.includes(orderRecipient))
    ) {
      score += 42;
      reasons.push('Nama penerima sangat mirip');
    } else {
      const resiTokens = resiName.split(' ').filter((t) => t.length >= 3);
      const orderTokens = new Set(orderRecipient.split(' ').filter((t) => t.length >= 3));
      const shared = resiTokens.filter((t) => orderTokens.has(t));
      if (shared.length > 0) {
        score += Math.min(35, shared.length * 18);
        reasons.push(`Kecocokan nama (${shared.join(', ')})`);
      }
    }
  } else if (resiName && orderCustomerId && orderCustomerId.includes(resiName)) {
    score += 36;
    reasons.push('Nama cocok dengan ID penerima');
  }

  // 2. Destination & postal code match
  const resiAddressNorm = normalizeTokenText(resi.tujuan);
  const orderPostal = (order.alamat?.postalCode || '').replace(/[^\d]/g, '');
  if (orderPostal.length >= 5 && resiAddressNorm.includes(orderPostal)) {
    score += 22;
    reasons.push(`Kode pos ${orderPostal} cocok`);
  }

  const orderAddrTokens = extractMeaningfulTokens(
    `${order.alamat?.street || ''} ${order.alamat?.cityProvince || ''}`
  );
  const resiAddrTokens = new Set(extractMeaningfulTokens(resi.tujuan));
  const sharedAddr = orderAddrTokens.filter((t) => resiAddrTokens.has(t));
  if (sharedAddr.length > 0) {
    const pts = Math.min(22, sharedAddr.length * 7);
    score += pts;
    reasons.push(`Alamat cocok (${sharedAddr.slice(0, 3).join(', ')})`);
  }

  // 3. Expedition match
  const resiExp = normalizeTokenText(resi.ekspedisi);
  const orderExp = normalizeTokenText(order.ekspedisi?.name);
  if (resiExp && orderExp) {
    const resiHead = resiExp.split(' ')[0];
    const orderHead = orderExp.split(' ')[0];
    if (resiHead && orderHead && (resiHead === orderHead || orderExp.includes(resiHead) || resiExp.includes(orderHead))) {
      score += 10;
      reasons.push(`Ekspedisi ${resi.ekspedisi} selaras`);
    }
  }

  // 4. Date proximity
  const resiIso = parseFinancialDateToIso(resi.tanggal);
  const orderIso = parseFinancialDateToIso(order.date);
  if (resiIso && orderIso) {
    const dayDiff = Math.abs(diffDaysBetweenIso(resiIso, orderIso));
    if (dayDiff <= 4) {
      score += 10;
      reasons.push('Tanggal transaksi berdekatan');
    } else if (dayDiff <= 14) {
      score += 5;
    }
  }

  // 5. Ongkir vs Tarif proximity
  const ongkirRp = parseRupiahFromText(order.costBreakdown?.ongkir);
  if (ongkirRp > 0 && resi.tarif > 0) {
    const ratioDiff = Math.abs(ongkirRp - resi.tarif) / Math.max(ongkirRp, resi.tarif);
    if (ratioDiff <= 0.15) {
      score += 8;
      reasons.push('Tarif ongkir sesuai');
    }
  }

  // Penalize orders that already have a linked/confirmed resi
  if (hasValidResiNumber(order.ekspedisi?.noResi)) {
    score = Math.max(0, score - 25);
  }

  return {
    confidence: Math.min(99, Math.max(0, score)),
    reasons,
  };
}

export function buildLinkedResiAndOrderSync(
  resi: ResiItem,
  order: SalurOrder
): {
  updatedResi: ResiItem;
  updatedOrder: SalurOrder;
} {
  const updatedResi: ResiItem = {
    ...resi,
    kode: order.orderNumber,
  };

  const existingEkspName = (order.ekspedisi?.name || '').trim();
  const updatedOrder: SalurOrder = {
    ...order,
    stockOutContainer: order.stockOutContainer || 'AUTO',
    ekspedisi: {
      ...order.ekspedisi,
      name: existingEkspName || resi.ekspedisi || 'LION',
      noResi: resi.resi,
      isShipped: true,
    },
    shippingStatus: 'Sudah Dikirim',
  };

  return { updatedResi, updatedOrder };
}

export interface BuildResiLogisticsDigestParams {
  resiList: ResiItem[];
  salurOrders: SalurOrder[];
  mutasiItems?: MutasiItem[];
  agenResiList?: AgenResiItem[];
  complaints?: ComplaintItem[];
  slaWarningDays?: number;
  slaBreachDays?: number;
}

export function buildResiLogisticsDigest({
  resiList = [],
  salurOrders = [],
  mutasiItems = [],
  agenResiList = [],
  complaints = [],
  slaWarningDays = 2,
  slaBreachDays = 3,
}: BuildResiLogisticsDigestParams): ResiLogisticsDigest {
  const realTodayIso = toLocalIsoDate(new Date());
  const activeComplaints = complaints.filter((c) => c.status !== 'Selesai');

  const orderByNumber = new Map<string, SalurOrder>();
  const orderByResiNo = new Map<string, SalurOrder>();
  salurOrders.forEach((o) => {
    if (o.orderNumber) orderByNumber.set(o.orderNumber.trim().toLowerCase(), o);
    if (hasValidResiNumber(o.ekspedisi?.noResi)) {
      orderByResiNo.set(o.ekspedisi!.noResi!.trim().toLowerCase(), o);
    }
  });

  const resiByKode = new Map<string, ResiItem>();
  const resiByNo = new Map<string, ResiItem>();
  resiList.forEach((r) => {
    if (r.kode && r.kode.trim()) {
      resiByKode.set(r.kode.trim().toLowerCase(), r);
    }
    if (r.resi && r.resi.trim()) {
      resiByNo.set(r.resi.trim().toLowerCase(), r);
    }
  });

  // 1. Open Shipping Complaints
  const openShippingComplaints: ShippingComplaintMatchItem[] = [];
  const complaintIdsMatchedToOrder = new Map<string, ComplaintItem[]>();

  activeComplaints.forEach((c) => {
    const cName = normalizeTokenText(c.nama);
    const cCode = (c.kodeDonatur || '').trim().toLowerCase();
    const isShippingTopic = isShippingRelatedComplaint(c);

    const matchedOrder = salurOrders.find((o) => {
      if (cCode && (o.customerCode || '').toLowerCase().includes(cCode)) return true;
      const rName = normalizeTokenText(o.alamat?.recipientName);
      if (cName && rName && (rName === cName || rName.includes(cName) || cName.includes(rName))) {
        return true;
      }
      return false;
    });

    const matchedResi = resiList.find((r) => {
      const rName = normalizeTokenText(r.nama);
      if (cName && rName && (rName === cName || rName.includes(cName) || cName.includes(rName))) {
        return true;
      }
      return (c.komplain || '').toLowerCase().includes(r.resi.toLowerCase());
    });

    if (isShippingTopic || matchedOrder || matchedResi) {
      openShippingComplaints.push({
        complaint: c,
        matchedOrder,
        matchedResi,
        matchReason: matchedResi
          ? `Terkait resi ${matchedResi.resi}`
          : matchedOrder
          ? `Terkait order ${matchedOrder.orderNumber}`
          : `Topik pengiriman (${c.jenisKomplain})`,
      });

      if (matchedOrder) {
        const list = complaintIdsMatchedToOrder.get(matchedOrder.id) || [];
        list.push(c);
        complaintIdsMatchedToOrder.set(matchedOrder.id, list);
      }
    }
  });

  // 2. Pending Paid Orders Waiting for Resi & SLA Tracking
  const pendingShipmentOrders: PendingShipmentSlaItem[] = [];

  salurOrders.forEach((order) => {
    const hasResiOnOrder = hasValidResiNumber(order.ekspedisi?.noResi);
    const hasManifestResiLinked = Boolean(
      order.orderNumber && resiByKode.has(order.orderNumber.trim().toLowerCase())
    );
    if (hasResiOnOrder || order.shippingStatus === 'Sudah Dikirim' || hasManifestResiLinked) {
      return;
    }

    const badges = calculateOrderBadges(order, mutasiItems);
    const isMutasiVerified = badges.badge2.text === 'Paid';
    const isSayPaid = badges.badge1.text === 'Paid';
    const isPaidStatus = order.paymentStatus === 'Paid' || isMutasiVerified || isSayPaid;

    // Only track paid/ready-to-ship orders in SLA queue
    if (!isPaidStatus) return;

    const { isoDate, dateDisplay, ageDays } = resolveAgeDaysFromDateString(
      order.date,
      realTodayIso
    );
    const slaStatus: ResiSlaStatus =
      ageDays >= slaBreachDays
        ? 'breach'
        : ageDays >= slaWarningDays
        ? 'warning'
        : 'ok';

    const relatedComplaints = complaintIdsMatchedToOrder.get(order.id) || [];
    const hasPrintedLabel = Boolean(
      order.printDate ||
        (order.printStatusBadge?.text &&
          !order.printStatusBadge.text.toLowerCase().includes('belum'))
    );

    pendingShipmentOrders.push({
      order,
      orderIsoDate: isoDate,
      orderDateDisplay: dateDisplay,
      ageDays,
      slaStatus,
      isMutasiVerified,
      isSayPaid,
      hasPrintedLabel,
      ongkirRp: parseRupiahFromText(order.costBreakdown?.ongkir),
      totalDanaRp: parseRupiahFromText(order.totalDana),
      hasOpenComplaint: relatedComplaints.length > 0,
      relatedComplaints,
    });
  });

  pendingShipmentOrders.sort((a, b) => {
    if (a.hasOpenComplaint !== b.hasOpenComplaint) {
      return a.hasOpenComplaint ? -1 : 1;
    }
    if (b.ageDays !== a.ageDays) return b.ageDays - a.ageDays;
    return b.totalDanaRp - a.totalDanaRp;
  });

  const slaBreachCount = pendingShipmentOrders.filter((i) => i.slaStatus === 'breach').length;
  const slaWarningCount = pendingShipmentOrders.filter((i) => i.slaStatus === 'warning').length;

  // 3. Unlinked Resi Auto-Matching
  const unlinkedResiList = resiList.filter((r) => !r.kode || !r.kode.trim());
  const usedOrderIdsInAutoMatch = new Set<string>();

  const allUnlinkedResi: UnlinkedResiCandidateMatch[] = unlinkedResiList.map((resi) => {
    const scored = salurOrders
      .map((order) => {
        const { confidence, reasons } = calculateResiOrderMatchScore(resi, order);
        return { order, confidence, reasons };
      })
      .filter((entry) => entry.confidence >= 25)
      .sort((a, b) => b.confidence - a.confidence);

    const primary = scored.find((s) => !usedOrderIdsInAutoMatch.has(s.order.id)) || scored[0] || null;
    const orderAlreadyHasResi = Boolean(
      primary && hasValidResiNumber(primary.order.ekspedisi?.noResi)
    );
    const isHighConfidence = Boolean(
      primary && primary.confidence >= 78 && !orderAlreadyHasResi
    );

    if (primary && isHighConfidence) {
      usedOrderIdsInAutoMatch.add(primary.order.id);
    }

    return {
      resi,
      candidateOrder: primary ? primary.order : null,
      confidence: primary ? primary.confidence : 0,
      isHighConfidence,
      matchReasons: primary ? primary.reasons : [],
      orderAlreadyHasResi,
      alternativeCandidates: scored.slice(0, 3),
    };
  });

  allUnlinkedResi.sort((a, b) => b.confidence - a.confidence);
  const highConfMatches = allUnlinkedResi.filter((m) => m.isHighConfidence);

  // 4. Pending WA Queue + Ongkir vs Tarif Audit
  const pendingWaQueue: PendingWaResiItem[] = [];
  const ongkirDiscrepancies: OngkirDiscrepancyItem[] = [];
  let netOngkirVarianceRp = 0;

  const seenWaResiKeys = new Set<string>();

  resiList.forEach((resi) => {
    const linkedOrder =
      (resi.kode && orderByNumber.get(resi.kode.trim().toLowerCase())) ||
      orderByResiNo.get(resi.resi.trim().toLowerCase());

    const collectedOngkirRp = linkedOrder
      ? parseRupiahFromText(linkedOrder.costBreakdown?.ongkir)
      : 0;
    const actualTarifRp = Number(resi.tarif || 0);
    const varianceRp = collectedOngkirRp > 0 ? collectedOngkirRp - actualTarifRp : 0;

    if (linkedOrder && collectedOngkirRp > 0 && actualTarifRp > 0 && Math.abs(varianceRp) >= 1000) {
      netOngkirVarianceRp += varianceRp;
      ongkirDiscrepancies.push({
        id: `diff-${resi.id}-${linkedOrder.id}`,
        resi,
        order: linkedOrder,
        collectedOngkirRp,
        actualTarifRp,
        varianceRp,
        severity: varianceRp < 0 ? 'deficit' : 'surplus',
      });
    }

    const alreadySentWa = Boolean(
      resi.lastWhatsappSentAt || linkedOrder?.lastWhatsappResiSentAt
    );

    if (!alreadySentWa) {
      const resiKey = resi.resi.trim().toLowerCase();
      seenWaResiKeys.add(resiKey);
      const phone = (linkedOrder?.alamat?.phone || '').trim();
      pendingWaQueue.push({
        id: `wa-resi-${resi.id}`,
        source: 'resi',
        resiItem: resi,
        salurOrder: linkedOrder,
        recipientName: resi.nama,
        noResi: resi.resi,
        ekspedisi: resi.ekspedisi,
        kodeTransaksi: resi.kode?.trim() || linkedOrder?.orderNumber || '-',
        dateDisplay: resi.tanggal,
        collectedOngkirRp,
        actualTarifRp,
        ongkirVarianceRp: varianceRp,
        hasPhoneOnRecord: Boolean(phone && phone !== '-' && linkedOrder),
      });
    }
  });

  // Also check shipped SalurOrders whose noResi is not in resiList and hasn't had WA sent
  salurOrders.forEach((order) => {
    const noResi = (order.ekspedisi?.noResi || '').trim();
    if (!hasValidResiNumber(noResi)) return;
    if (seenWaResiKeys.has(noResi.toLowerCase())) return;
    if (resiByNo.has(noResi.toLowerCase())) return;
    if (order.lastWhatsappResiSentAt) return;

    const phone = (order.alamat?.phone || '').trim();
    pendingWaQueue.push({
      id: `wa-order-${order.id}`,
      source: 'order',
      salurOrder: order,
      recipientName: order.alamat?.recipientName || order.customerCode,
      noResi,
      ekspedisi: order.ekspedisi?.name || '-',
      kodeTransaksi: order.orderNumber,
      dateDisplay: order.date,
      collectedOngkirRp: parseRupiahFromText(order.costBreakdown?.ongkir),
      actualTarifRp: 0,
      ongkirVarianceRp: 0,
      hasPhoneOnRecord: Boolean(phone && phone !== '-'),
    });
  });

  // Prioritize orders with phone & kode transaksi first
  pendingWaQueue.sort((a, b) => {
    if (a.hasPhoneOnRecord !== b.hasPhoneOnRecord) {
      return a.hasPhoneOnRecord ? -1 : 1;
    }
    const aLinked = a.kodeTransaksi !== '-';
    const bLinked = b.kodeTransaksi !== '-';
    if (aLinked !== bLinked) return aLinked ? -1 : 1;
    return 0;
  });

  ongkirDiscrepancies.sort((a, b) => a.varianceRp - b.varianceRp);

  // 5. Courier / Drop Point Performance Summaries
  const courierMap = new Map<string, CourierPerformanceSummary>();

  resiList.forEach((resi) => {
    const dropLabel = (resi.dropPoint || resi.ekspedisi || 'Ekspedisi Umum').trim();
    const key = dropLabel.toLowerCase();
    const existing = courierMap.get(key) || {
      key,
      label: dropLabel,
      ekspedisi: resi.ekspedisi || '-',
      paketCount: 0,
      totalBeratKg: 0,
      totalTarifRp: 0,
      avgTarifPerKg: 0,
      linkedCount: 0,
      unlinkedCount: 0,
      pendingWaCount: 0,
      linkedRatePercent: 0,
      openComplaintCount: 0,
      netOngkirVarianceRp: 0,
    };

    const linkedOrder =
      (resi.kode && orderByNumber.get(resi.kode.trim().toLowerCase())) ||
      orderByResiNo.get(resi.resi.trim().toLowerCase());
    const hasKode = Boolean(resi.kode && resi.kode.trim());
    const alreadySentWa = Boolean(
      resi.lastWhatsappSentAt || linkedOrder?.lastWhatsappResiSentAt
    );

    existing.paketCount += 1;
    existing.totalBeratKg += Number(resi.berat || 0);
    existing.totalTarifRp += Number(resi.tarif || 0);
    if (hasKode) existing.linkedCount += 1;
    else existing.unlinkedCount += 1;
    if (!alreadySentWa) existing.pendingWaCount += 1;

    if (linkedOrder) {
      const collectedOngkirRp = parseRupiahFromText(linkedOrder.costBreakdown?.ongkir);
      if (collectedOngkirRp > 0 && resi.tarif > 0) {
        existing.netOngkirVarianceRp += collectedOngkirRp - Number(resi.tarif || 0);
      }
    }

    const resiComplaintMatches = openShippingComplaints.filter(
      (sc) => sc.matchedResi?.id === resi.id
    ).length;
    existing.openComplaintCount += resiComplaintMatches;

    courierMap.set(key, existing);
  });

  const courierSummaries = Array.from(courierMap.values())
    .map((summary) => {
      const matchedAgen = agenResiList.find((a) => {
        const aName = a.namaAgen.trim().toLowerCase();
        return aName === summary.key || summary.key.includes(aName) || aName.includes(summary.key);
      });
      return {
        ...summary,
        agenPicName: matchedAgen?.keterangan || matchedAgen?.isiEkspedisi,
        avgTarifPerKg:
          summary.totalBeratKg > 0
            ? Math.round(summary.totalTarifRp / summary.totalBeratKg)
            : 0,
        linkedRatePercent:
          summary.paketCount > 0
            ? Math.round((summary.linkedCount / summary.paketCount) * 100)
            : 0,
      };
    })
    .sort((a, b) => b.paketCount - a.paketCount);

  const totalFreightCostRp = resiList.reduce((acc, r) => acc + Number(r.tarif || 0), 0);

  return {
    pendingShipmentOrders,
    slaBreachCount,
    slaWarningCount,
    allUnlinkedResi,
    highConfMatches,
    pendingWaQueue,
    ongkirDiscrepancies,
    openShippingComplaints,
    courierSummaries,
    totalResiCount: resiList.length,
    pendingResiCount: pendingShipmentOrders.length,
    unlinkedResiCount: unlinkedResiList.length,
    highConfLinkCount: highConfMatches.length,
    pendingWaCount: pendingWaQueue.length,
    netOngkirVarianceRp,
    deficitOngkirCount: ongkirDiscrepancies.filter((d) => d.severity === 'deficit').length,
    totalFreightCostRp,
  };
}
