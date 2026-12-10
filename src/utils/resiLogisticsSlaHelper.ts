import {
  AgenResiItem,
  loadAgenResiItems,
  saveAgenResiItems,
} from '../agenResiData';
import {
  AutoInputSalurLog,
  AutoInputSalurRule,
  executeAutoInputSalurRules,
  isViaMatched,
  loadAutoInputSalurLogs,
  loadAutoInputSalurRules,
  saveAutoInputSalurLogs,
  saveAutoInputSalurRules,
} from '../autoInputSalurRulesData';
import { IdentitasItem } from '../identitasData';
import {
  CustomerItemBreakdown,
  CustomerSalurReportItem,
  INITIAL_CUSTOMER_SALUR_REPORT,
} from '../reportCustomerSalurData';
import { ResiItem } from '../resiData';
import { SalurOrder } from '../salurData';
import {
  ComplaintItem,
  ListPMItem,
  MutasiItem,
  OrganisasiItem,
  TemplatePMItem,
} from '../types';
import {
  INITIAL_VIA_TRANSAKSI_SALUR,
  ViaTransaksiSalurItem,
} from '../viaSalurData';
import { dispatchAuditEvent } from './auditEventBus';
import { formatIsoDateIndo, parseFinancialDateToIso } from './financialDateFilter';
import { calculateOrderBadges } from './orderBadgeHelper';
import {
  diffDaysBetweenIso,
  SEED_REFERENCE_DATE_ISO,
  toLocalIsoDate,
} from './projectDeadlineUtils';

export const RESI_LOGISTICS_RETENTION_UPDATED_EVENT =
  'sapa_resi_logistics_retention_updated';
export const CUSTOMER_SALUR_REPORT_STORAGE_KEY =
  'sapa_customer_salur_report_data_v2';
export const CUSTOMER_SALUR_SYNCED_ORDERS_KEY =
  'sapa_customer_salur_synced_orders_v1';

export function emitResiLogisticsRetentionUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(RESI_LOGISTICS_RETENTION_UPDATED_EVENT));
  }
}

export function loadCustomerSalurReportFromStorage(): CustomerSalurReportItem[] {
  try {
    const raw = localStorage.getItem(CUSTOMER_SALUR_REPORT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('Failed loading customer salur report from storage:', e);
  }
  return INITIAL_CUSTOMER_SALUR_REPORT;
}

export function saveCustomerSalurReportToStorage(
  items: CustomerSalurReportItem[]
): void {
  try {
    localStorage.setItem(
      CUSTOMER_SALUR_REPORT_STORAGE_KEY,
      JSON.stringify(items)
    );
    emitResiLogisticsRetentionUpdated();
  } catch (e) {
    console.error('Failed saving customer salur report to storage:', e);
  }
}

export function loadSyncedCustomerOrderNumbers(): string[] {
  try {
    const raw = localStorage.getItem(CUSTOMER_SALUR_SYNCED_ORDERS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [];
}

export function saveSyncedCustomerOrderNumbers(orderNumbers: string[]): void {
  try {
    const unique = Array.from(new Set(orderNumbers.filter(Boolean)));
    localStorage.setItem(
      CUSTOMER_SALUR_SYNCED_ORDERS_KEY,
      JSON.stringify(unique)
    );
  } catch (_) {}
}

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
  varianceRp: number;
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

// Pillar 2: Agen Resi & Drop Point Coverage
export interface UnregisteredDropPointItem {
  id: string;
  dropPointLabel: string;
  ekspedisi: string;
  resiCount: number;
  sampleResi: string;
  suggestedOrgId?: string;
  suggestedOrgName?: string;
  suggestedPicId?: string;
  suggestedPicName?: string;
}

export interface AgenResiLinkIssueItem {
  id: string;
  agen: AgenResiItem;
  missingOrRawOrg: boolean;
  missingOrRawPic: boolean;
  suggestedOrgId?: string;
  suggestedOrgName?: string;
  suggestedPicId?: string;
  suggestedPicName?: string;
}

// Pillar 3: Auto Input List PM Backlog & Rule Integrity
export interface AutoPmBacklogItem {
  id: string;
  order: SalurOrder;
  noResi: string;
  orderViaDisplay: string;
  matchedRules: AutoInputSalurRule[];
  recipientName: string;
  dateDisplay: string;
}

export interface AutoPmRuleIssueItem {
  id: string;
  rule: AutoInputSalurRule;
  issueType: 'broken_template' | 'empty_via';
  reason: string;
  suggestedTemplateId?: string;
  suggestedTemplateName?: string;
}

// Pillar 4: Report Customer S-SALUR Sync & Identitas CRM Link
export interface UnsyncedCustomerOrderItem {
  id: string;
  order: SalurOrder;
  orderYear: number;
  recipientName: string;
  customerCode: string;
  totalItemQty: number;
  totalNominalRp: number;
  matchedIdentitas?: IdentitasItem;
  existingCustomerMatchId?: string;
}

export interface CustomerIdentityLinkGapItem {
  id: string;
  customer: CustomerSalurReportItem;
  suggestedIdentitas: IdentitasItem;
  reason: string;
}

export interface ResiLogisticsDigest {
  // Pillar 1: Resi & SLA Pengiriman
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
  // Pillar 2: Agen Resi & Drop Point
  unregisteredDropPoints: UnregisteredDropPointItem[];
  agenResiLinkIssues: AgenResiLinkIssueItem[];
  totalAgenResiCount: number;
  pillar2IssueCount: number;
  // Pillar 3: Auto Input PM & Aturan
  autoPmBacklogItems: AutoPmBacklogItem[];
  autoPmRuleIssues: AutoPmRuleIssueItem[];
  activeAutoPmRuleCount: number;
  totalAutoPmRuleCount: number;
  autoPmLogCount: number;
  pillar3IssueCount: number;
  // Pillar 4: Report Customer S-SALUR & Identitas
  unsyncedCustomerOrders: UnsyncedCustomerOrderItem[];
  customerIdentityLinkGaps: CustomerIdentityLinkGapItem[];
  totalCustomerReportCount: number;
  pillar4IssueCount: number;
  // Cross-Pillar Aggregate
  totalAllLogisticsIssues: number;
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

function normalizePhoneDigits(raw?: string): string {
  const digits = (raw || '').replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  return digits;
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

function resolveYearFromOrder(order: SalurOrder): number {
  const iso = parseFinancialDateToIso(order.date);
  if (iso && /^\d{4}/.test(iso)) {
    const parsed = parseInt(iso.slice(0, 4), 10);
    if (Number.isFinite(parsed) && parsed >= 2018 && parsed <= 2035) {
      return parsed;
    }
  }
  const numMatch = (order.orderNumber || '').match(/20\d{2}/);
  if (numMatch) {
    const parsed = parseInt(numMatch[0], 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return new Date().getFullYear();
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

  const ongkirRp = parseRupiahFromText(order.costBreakdown?.ongkir);
  if (ongkirRp > 0 && resi.tarif > 0) {
    const ratioDiff = Math.abs(ongkirRp - resi.tarif) / Math.max(ongkirRp, resi.tarif);
    if (ratioDiff <= 0.15) {
      score += 8;
      reasons.push('Tarif ongkir sesuai');
    }
  }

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

function findBestIdentitasForNameOrCode(
  identitasList: IdentitasItem[],
  name?: string,
  code?: string,
  phone?: string
): IdentitasItem | undefined {
  const codeNorm = (code || '').trim().toLowerCase();
  if (codeNorm && codeNorm !== '-') {
    const byCode = identitasList.find(
      (i) =>
        (i.codeId || '').trim().toLowerCase() === codeNorm ||
        i.id.trim().toLowerCase() === codeNorm
    );
    if (byCode) return byCode;
  }

  const phoneNorm = normalizePhoneDigits(phone);
  if (phoneNorm.length >= 8) {
    const byPhone = identitasList.find((i) => {
      const iPhone = normalizePhoneDigits(i.nomorHandPhone);
      return (
        iPhone.length >= 8 &&
        (iPhone === phoneNorm ||
          iPhone.endsWith(phoneNorm.slice(-8)) ||
          phoneNorm.endsWith(iPhone.slice(-8)))
      );
    });
    if (byPhone) return byPhone;
  }

  const nameNorm = normalizeTokenText(name);
  if (nameNorm.length >= 3) {
    const exactName = identitasList.find(
      (i) => normalizeTokenText(i.namaLengkap) === nameNorm
    );
    if (exactName) return exactName;
    const partialName = identitasList.find((i) => {
      const iNorm = normalizeTokenText(i.namaLengkap);
      return (
        iNorm.length >= 4 &&
        (iNorm.includes(nameNorm) || nameNorm.includes(iNorm))
      );
    });
    if (partialName) return partialName;
  }

  return undefined;
}

export interface BuildResiLogisticsDigestParams {
  resiList: ResiItem[];
  salurOrders: SalurOrder[];
  mutasiItems?: MutasiItem[];
  agenResiList?: AgenResiItem[];
  complaints?: ComplaintItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  listPMList?: ListPMItem[];
  templatePMList?: TemplatePMItem[];
  autoInputRules?: AutoInputSalurRule[];
  autoInputLogs?: AutoInputSalurLog[];
  customerReportList?: CustomerSalurReportItem[];
  viaSalurList?: ViaTransaksiSalurItem[];
  slaWarningDays?: number;
  slaBreachDays?: number;
}

export function buildResiLogisticsDigest({
  resiList = [],
  salurOrders = [],
  mutasiItems = [],
  agenResiList = [],
  complaints = [],
  identitasList = [],
  organisasiList = [],
  listPMList = [],
  templatePMList = [],
  autoInputRules,
  autoInputLogs,
  customerReportList,
  slaWarningDays = 2,
  slaBreachDays = 3,
}: BuildResiLogisticsDigestParams): ResiLogisticsDigest {
  const realTodayIso = toLocalIsoDate(new Date());
  const activeComplaints = complaints.filter((c) => c.status !== 'Selesai');

  const resolvedAgens =
    agenResiList.length > 0 ? agenResiList : loadAgenResiItems();
  const resolvedRules = autoInputRules || loadAutoInputSalurRules();
  const resolvedLogs = autoInputLogs || loadAutoInputSalurLogs();
  const resolvedCustomerReports =
    customerReportList && customerReportList.length > 0
      ? customerReportList
      : loadCustomerSalurReportFromStorage();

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
      const matchedAgen = resolvedAgens.find((a) => {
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

  // =========================================================================
  // PILLAR 2: Agen Resi & Mitra Drop Point Canonical Integrity
  // =========================================================================
  const unregisteredDropPoints: UnregisteredDropPointItem[] = [];
  const dropPointGrouped = new Map<
    string,
    { label: string; ekspedisi: string; count: number; sampleResi: string }
  >();

  resiList.forEach((resi) => {
    const label = (resi.dropPoint || '').trim();
    if (!label) return;
    const norm = normalizeTokenText(label);
    const existing = dropPointGrouped.get(norm);
    if (existing) {
      existing.count += 1;
    } else {
      dropPointGrouped.set(norm, {
        label,
        ekspedisi: resi.ekspedisi || label.split(' ')[0] || 'Ekspedisi',
        count: 1,
        sampleResi: resi.resi,
      });
    }
  });

  const defaultSuggestedOrg =
    organisasiList.find((o) =>
      `${o.jenisOrg} ${o.namaOrg}`.toLowerCase().includes('ekspedisi')
    ) ||
    organisasiList.find((o) =>
      `${o.jenisOrg} ${o.namaOrg}`.toLowerCase().includes('mitra')
    ) ||
    organisasiList[0];

  dropPointGrouped.forEach((dp, normKey) => {
    const isRegistered = resolvedAgens.some((a) => {
      const agenNameNorm = normalizeTokenText(a.namaAgen);
      return (
        agenNameNorm === normKey ||
        agenNameNorm.includes(normKey) ||
        normKey.includes(agenNameNorm)
      );
    });
    if (!isRegistered) {
      const matchedOrg =
        organisasiList.find((o) => {
          const orgName = normalizeTokenText(o.namaOrg);
          return orgName.includes(normKey) || normKey.includes(orgName);
        }) || defaultSuggestedOrg;

      const picFromOrgId =
        matchedOrg?.picOrgEntries?.[0]?.identitasId || matchedOrg?.picOrgId;
      const suggestedPic =
        (picFromOrgId &&
          identitasList.find(
            (i) => i.id === picFromOrgId || i.codeId === picFromOrgId
          )) ||
        identitasList[0];

      unregisteredDropPoints.push({
        id: `dp-${normKey}`,
        dropPointLabel: dp.label,
        ekspedisi: dp.ekspedisi,
        resiCount: dp.count,
        sampleResi: dp.sampleResi,
        suggestedOrgId: matchedOrg?.id,
        suggestedOrgName: matchedOrg?.namaOrg,
        suggestedPicId: suggestedPic?.id,
        suggestedPicName: suggestedPic?.namaLengkap,
      });
    }
  });

  const agenResiLinkIssues: AgenResiLinkIssueItem[] = [];
  resolvedAgens.forEach((agen) => {
    const matchedOrgById = organisasiList.find((o) => o.id === agen.organisasiId);
    const matchedOrgByName = !matchedOrgById
      ? organisasiList.find(
          (o) =>
            normalizeTokenText(o.namaOrg) === normalizeTokenText(agen.organisasiId)
        )
      : undefined;
    const missingOrRawOrg =
      organisasiList.length > 0 && (!matchedOrgById || Boolean(matchedOrgByName));

    const matchedPicById = identitasList.find((i) => i.id === agen.picIdentitasId);
    const matchedPicByRaw = !matchedPicById
      ? identitasList.find(
          (i) =>
            i.codeId === agen.picIdentitasId ||
            normalizeTokenText(i.namaLengkap) ===
              normalizeTokenText(agen.picIdentitasId)
        )
      : undefined;
    const missingOrRawPic =
      identitasList.length > 0 && (!matchedPicById || Boolean(matchedPicByRaw));

    if (missingOrRawOrg || missingOrRawPic) {
      const targetOrg =
        matchedOrgByName ||
        organisasiList.find((o) =>
          normalizeTokenText(o.namaOrg).includes(
            normalizeTokenText(agen.namaAgen.split(' ')[0])
          )
        ) ||
        defaultSuggestedOrg;
      const orgPicId =
        targetOrg?.picOrgEntries?.[0]?.identitasId || targetOrg?.picOrgId;
      const targetPic =
        matchedPicByRaw ||
        (orgPicId &&
          identitasList.find(
            (i) => i.id === orgPicId || i.codeId === orgPicId
          )) ||
        identitasList[0];

      agenResiLinkIssues.push({
        id: `agen-issue-${agen.id}`,
        agen,
        missingOrRawOrg,
        missingOrRawPic,
        suggestedOrgId: targetOrg?.id,
        suggestedOrgName: targetOrg?.namaOrg,
        suggestedPicId: targetPic?.id,
        suggestedPicName: targetPic?.namaLengkap,
      });
    }
  });

  const pillar2IssueCount =
    unregisteredDropPoints.length + agenResiLinkIssues.length;

  // =========================================================================
  // PILLAR 3: Auto Input List PM S-SALUR Backlog & Rule Health
  // =========================================================================
  const activeAutoPmRules = resolvedRules.filter(
    (r) => r.aktif && r.triggerEvent === 'input_no_resi'
  );
  const autoPmBacklogItems: AutoPmBacklogItem[] = [];

  const loggedOrderRuleSet = new Set<string>();
  resolvedLogs.forEach((log) => {
    if (log.orderNumber && log.ruleId) {
      loggedOrderRuleSet.add(
        `${log.orderNumber.trim().toLowerCase()}__${log.ruleId}`
      );
    }
  });

  const listPmResiSignatureSet = new Set<string>();
  listPMList.forEach((pm) => {
    const pesan = `${pm.templatePesan || ''} ${pm.autoResiTrigger || ''}`
      .toLowerCase()
      .trim();
    const nama = normalizeTokenText(pm.singleTarget?.nama);
    if (pesan) listPmResiSignatureSet.add(pesan);
    if (nama && (pm.proyekSapa || '').toLowerCase().includes('resi')) {
      listPmResiSignatureSet.add(`name:${nama}:${(pm.proyekSapa || '').toLowerCase()}`);
    }
  });

  salurOrders.forEach((order) => {
    const manifestByOrder = order.orderNumber
      ? resiByKode.get(order.orderNumber.trim().toLowerCase())
      : undefined;
    const effectiveResi = hasValidResiNumber(order.ekspedisi?.noResi)
      ? order.ekspedisi!.noResi!.trim()
      : manifestByOrder?.resi?.trim() || '';

    if (!hasValidResiNumber(effectiveResi)) return;

    const matchingRules = activeAutoPmRules.filter((rule) => {
      if (!isViaMatched(order, rule)) return false;
      const logKey = `${(order.orderNumber || '').trim().toLowerCase()}__${rule.id}`;
      if (loggedOrderRuleSet.has(logKey)) return false;

      const resiLower = effectiveResi.toLowerCase();
      for (const sig of listPmResiSignatureSet) {
        if (sig.includes(resiLower)) return false;
      }

      const recipientNorm = normalizeTokenText(order.alamat?.recipientName);
      if (
        recipientNorm &&
        listPmResiSignatureSet.has(
          `name:${recipientNorm}:${(rule.proyekSapa || '').toLowerCase()}`
        )
      ) {
        return false;
      }
      return true;
    });

    if (matchingRules.length > 0) {
      const orderViaDisplay =
        order.via ||
        (order.orderNumber.startsWith('CC') ||
        order.orderNumber.toLowerCase().includes('call center')
          ? 'Call Center'
          : order.orderNumber.replace(/^[SAD]-/, '').split(' ')[0] || 'S-SALUR');
      autoPmBacklogItems.push({
        id: `autopm-backlog-${order.id}`,
        order,
        noResi: effectiveResi,
        orderViaDisplay,
        matchedRules: matchingRules,
        recipientName: order.alamat?.recipientName || order.customerCode || '-',
        dateDisplay: order.date || '-',
      });
    }
  });

  const autoPmRuleIssues: AutoPmRuleIssueItem[] = [];
  if (templatePMList.length > 0) {
    const validTemplateIds = new Set(templatePMList.map((t) => t.id));
    const fallbackTemplate =
      templatePMList.find((t) =>
        `${t.namaTemplate} ${t.proyekSapa || ''}`.toLowerCase().includes('resi')
      ) || templatePMList[0];

    resolvedRules.forEach((rule) => {
      if (
        !rule.customTemplateText &&
        rule.templatePMId &&
        !validTemplateIds.has(rule.templatePMId)
      ) {
        autoPmRuleIssues.push({
          id: `rule-issue-tpl-${rule.id}`,
          rule,
          issueType: 'broken_template',
          reason: `Template "${rule.templatePMId}" tidak ditemukan di Template PM`,
          suggestedTemplateId: fallbackTemplate?.id,
          suggestedTemplateName: fallbackTemplate?.namaTemplate,
        });
      } else if (
        rule.aktif &&
        !rule.applyToAllVia &&
        (!rule.viaTransaksiSalur || rule.viaTransaksiSalur.length === 0)
      ) {
        autoPmRuleIssues.push({
          id: `rule-issue-via-${rule.id}`,
          rule,
          issueType: 'empty_via',
          reason: `Aturan aktif tanpa filter Via Transaksi S-SALUR`,
        });
      }
    });
  }

  const pillar3IssueCount =
    autoPmBacklogItems.length + autoPmRuleIssues.length;

  // =========================================================================
  // PILLAR 4: Report Customer S-SALUR Aggregation & Identitas Link Audit
  // =========================================================================
  const unsyncedCustomerOrders: UnsyncedCustomerOrderItem[] = [];
  const syncedOrderNumbersSet = new Set(
    loadSyncedCustomerOrderNumbers().map((n) => n.trim().toLowerCase())
  );

  const customerByCode = new Map<string, CustomerSalurReportItem>();
  const customerByName = new Map<string, CustomerSalurReportItem>();
  resolvedCustomerReports.forEach((c) => {
    if (c.customerCode && c.customerCode !== '-') {
      customerByCode.set(c.customerCode.trim().toLowerCase(), c);
    }
    const nameKey = normalizeTokenText(c.namaLengkap);
    if (nameKey) customerByName.set(nameKey, c);
  });

  salurOrders.forEach((order) => {
    const badges = calculateOrderBadges(order, mutasiItems);
    const isPaid =
      order.paymentStatus === 'Paid' ||
      badges.badge1.text === 'Paid' ||
      badges.badge2.text === 'Paid';
    if (!isPaid) return;

    const orderNumNorm = (order.orderNumber || '').trim().toLowerCase();
    if (!orderNumNorm || syncedOrderNumbersSet.has(orderNumNorm)) return;

    const recipientName =
      (order.alamat?.recipientName || '').trim() ||
      order.customerCode ||
      'Customer S-SALUR';
    const orderYear = resolveYearFromOrder(order);
    const codeKey = (order.customerCode || order.customerId || '')
      .trim()
      .toLowerCase();
    const nameKey = normalizeTokenText(recipientName);

    const existingCust =
      (codeKey && codeKey !== '-' ? customerByCode.get(codeKey) : undefined) ||
      (nameKey ? customerByName.get(nameKey) : undefined);

    const orderQty = (order.items || []).reduce(
      (sum, it) => sum + Math.max(1, Number(it.quantity || 1)),
      0
    );
    const orderNominal =
      parseRupiahFromText(order.totalDana) ||
      (order.items || []).reduce(
        (sum, it) =>
          sum + Number(it.price || 0) * Math.max(1, Number(it.quantity || 1)),
        0
      );

    // Avoid duplicating seed historical customer records where yearlyData[orderYear] already covers itemQty & nominal unless POS Kasir or new order
    const existingYearStat = existingCust?.yearlyData?.[orderYear];
    const isFromPosKasir =
      order.orderNumber.toUpperCase().includes('POS') ||
      order.id.startsWith('salur-pos-');
    if (
      existingCust &&
      existingYearStat &&
      !isFromPosKasir &&
      existingYearStat.itemQty >= Math.max(1, orderQty) &&
      existingYearStat.nominal >= orderNominal
    ) {
      return;
    }

    const matchedIdentitas = findBestIdentitasForNameOrCode(
      identitasList,
      recipientName,
      order.customerCode || order.customerId,
      order.alamat?.phone
    );

    unsyncedCustomerOrders.push({
      id: `cust-sync-${order.id}`,
      order,
      orderYear,
      recipientName,
      customerCode: order.customerCode || matchedIdentitas?.codeId || '-',
      totalItemQty: Math.max(1, orderQty),
      totalNominalRp: orderNominal,
      matchedIdentitas,
      existingCustomerMatchId: existingCust?.id,
    });
  });

  const customerIdentityLinkGaps: CustomerIdentityLinkGapItem[] = [];
  const validIdentitasCodeSet = new Set(
    identitasList.map((i) => (i.codeId || '').trim().toLowerCase()).filter(Boolean)
  );

  resolvedCustomerReports.forEach((cust) => {
    const curCode = (cust.customerCode || '').trim().toLowerCase();
    const hasValidCode = Boolean(
      curCode && curCode !== '-' && validIdentitasCodeSet.has(curCode)
    );
    if (hasValidCode) return;

    const match = findBestIdentitasForNameOrCode(
      identitasList,
      cust.namaLengkap,
      cust.customerCode
    );
    if (match?.codeId) {
      customerIdentityLinkGaps.push({
        id: `cust-id-gap-${cust.id}`,
        customer: cust,
        suggestedIdentitas: match,
        reason: !curCode || curCode === '-'
          ? `Belum punya kode ID · cocok dengan ${match.codeId} (${match.namaLengkap})`
          : `Kode ${cust.customerCode} belum tertaut ke ${match.codeId}`,
      });
    }
  });

  const pillar4IssueCount =
    unsyncedCustomerOrders.length + customerIdentityLinkGaps.length;

  const totalAllLogisticsIssues =
    pendingShipmentOrders.length +
    unlinkedResiList.length +
    pendingWaQueue.length +
    pillar2IssueCount +
    pillar3IssueCount +
    pillar4IssueCount;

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
    unregisteredDropPoints,
    agenResiLinkIssues,
    totalAgenResiCount: resolvedAgens.length,
    pillar2IssueCount,
    autoPmBacklogItems,
    autoPmRuleIssues,
    activeAutoPmRuleCount: activeAutoPmRules.length,
    totalAutoPmRuleCount: resolvedRules.length,
    autoPmLogCount: resolvedLogs.length,
    pillar3IssueCount,
    unsyncedCustomerOrders,
    customerIdentityLinkGaps,
    totalCustomerReportCount: resolvedCustomerReports.length,
    pillar4IssueCount,
    totalAllLogisticsIssues,
  };
}

// ===========================================================================
// DETERMINISTIC 1-CLICK EXECUTORS
// ===========================================================================

export function executeOneClickSyncAndRegisterAgenResi(params: {
  agenResiList: AgenResiItem[];
  unregisteredDropPoints: UnregisteredDropPointItem[];
  linkIssues: AgenResiLinkIssueItem[];
  organisasiList: OrganisasiItem[];
  identitasList: IdentitasItem[];
  actorName?: string;
}): {
  updatedAgenList: AgenResiItem[];
  createdCount: number;
  fixedCount: number;
} {
  const {
    agenResiList,
    unregisteredDropPoints,
    linkIssues,
    organisasiList,
    identitasList,
    actorName = 'Admin Logistik',
  } = params;

  const issueByAgenId = new Map(linkIssues.map((i) => [i.agen.id, i]));
  let fixedCount = 0;

  const fixedExisting: AgenResiItem[] = agenResiList.map((agen) => {
    const issue = issueByAgenId.get(agen.id);
    if (!issue) return agen;
    const nextOrgId =
      issue.missingOrRawOrg && issue.suggestedOrgId
        ? issue.suggestedOrgId
        : agen.organisasiId || organisasiList[0]?.id || 'org-1';
    const nextPicId =
      issue.missingOrRawPic && issue.suggestedPicId
        ? issue.suggestedPicId
        : agen.picIdentitasId || identitasList[0]?.id || 'id-1';
    if (nextOrgId !== agen.organisasiId || nextPicId !== agen.picIdentitasId) {
      fixedCount += 1;
    }
    return {
      ...agen,
      organisasiId: nextOrgId,
      picIdentitasId: nextPicId,
    };
  });

  const existingNamesSet = new Set(
    fixedExisting.map((a) => normalizeTokenText(a.namaAgen))
  );
  const createdItems: AgenResiItem[] = [];

  unregisteredDropPoints.forEach((dp, idx) => {
    const norm = normalizeTokenText(dp.dropPointLabel);
    if (!norm || existingNamesSet.has(norm)) return;
    existingNamesSet.add(norm);
    createdItems.push({
      id: `agen-sync-${Date.now()}-${idx}`,
      namaAgen: dp.dropPointLabel,
      organisasiId: dp.suggestedOrgId || organisasiList[0]?.id || 'org-1',
      picIdentitasId: dp.suggestedPicId || identitasList[0]?.id || 'id-1',
      isiEkspedisi: dp.ekspedisi || dp.dropPointLabel,
      keterangan: `Mitra Drop Point sinkron otomatis (${dp.resiCount} resi)`,
    });
  });

  const updatedAgenList = [...createdItems, ...fixedExisting];
  saveAgenResiItems(updatedAgenList);

  if (createdItems.length > 0 || fixedCount > 0) {
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${createdItems.length + fixedCount} AGEN`,
      recordTitle: 'Sinkronisasi Mitra Agen Resi & Drop Point',
      actionType: 'Sinkronisasi',
      field: 'Master Agen Resi ↔ Organisasi & Identitas',
      oldValue: `${unregisteredDropPoints.length} drop point baru · ${linkIssues.length} tautan kosong`,
      newValue: `${createdItems.length} agen terdaftar · ${fixedCount} tautan PIC/Org diperbaiki`,
      alasan: 'Aksi perbaikan 1-klik kendali Agen Resi & Drop Point',
      author: actorName,
    });
    emitResiLogisticsRetentionUpdated();
  }

  return {
    updatedAgenList,
    createdCount: createdItems.length,
    fixedCount,
  };
}

export function executeOneClickRunAutoPmBacklogAndFixRules(params: {
  backlogItems: AutoPmBacklogItem[];
  ruleIssues: AutoPmRuleIssueItem[];
  rules?: AutoInputSalurRule[];
  templatePMList: TemplatePMItem[];
  actorName?: string;
}): {
  generatedPMItems: ListPMItem[];
  generatedLogs: AutoInputSalurLog[];
  updatedRules: AutoInputSalurRule[];
  processedOrderCount: number;
  fixedRuleCount: number;
} {
  const {
    backlogItems,
    ruleIssues,
    rules,
    templatePMList,
    actorName = 'Admin Auto PM',
  } = params;

  const currentRules = (rules || loadAutoInputSalurRules()).map((r) => ({ ...r }));
  let fixedRuleCount = 0;

  if (ruleIssues.length > 0) {
    const issueMap = new Map(ruleIssues.map((ri) => [ri.rule.id, ri]));
    currentRules.forEach((rule) => {
      const issue = issueMap.get(rule.id);
      if (!issue) return;
      if (issue.issueType === 'empty_via') {
        rule.applyToAllVia = true;
        if (!rule.viaTransaksiSalur || rule.viaTransaksiSalur.length === 0) {
          rule.viaTransaksiSalur = INITIAL_VIA_TRANSAKSI_SALUR.map((v) => v.namaVia);
        }
        fixedRuleCount += 1;
      } else if (issue.suggestedTemplateId) {
        rule.templatePMId = issue.suggestedTemplateId;
        fixedRuleCount += 1;
      }
    });
    if (fixedRuleCount > 0) {
      saveAutoInputSalurRules(currentRules);
    }
  }

  const generatedPMItems: ListPMItem[] = [];
  const generatedLogs: AutoInputSalurLog[] = [];

  backlogItems.forEach((entry) => {
    const { items, logs } = executeAutoInputSalurRules(
      entry.order,
      entry.noResi,
      entry.matchedRules,
      templatePMList,
      new Date()
    );
    generatedPMItems.push(...items);
    generatedLogs.push(...logs);
  });

  if (generatedLogs.length > 0) {
    const existingLogs = loadAutoInputSalurLogs();
    saveAutoInputSalurLogs([...generatedLogs, ...existingLogs]);
  }

  if (backlogItems.length > 0 || fixedRuleCount > 0) {
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${backlogItems.length} ORDER`,
      recordTitle: 'Eksekusi Backlog Auto Input PM Resi S-SALUR',
      actionType: 'Sinkronisasi',
      field: 'Antrean Auto PM & Konfigurasi Aturan',
      oldValue: `${backlogItems.length} resi tertinggal · ${ruleIssues.length} aturan bermasalah`,
      newValue: `${generatedPMItems.length} item PM dibuat · ${fixedRuleCount} aturan diperbaiki`,
      alasan: 'Aksi eksekusi backlog Auto PM 1-klik',
      author: actorName,
    });
    emitResiLogisticsRetentionUpdated();
  }

  return {
    generatedPMItems,
    generatedLogs,
    updatedRules: currentRules,
    processedOrderCount: backlogItems.length,
    fixedRuleCount,
  };
}

const AVATAR_COLOR_HEX = [
  '#05828e',
  '#0284c7',
  '#14b8a6',
  '#d97706',
  '#7c3aed',
  '#0d9488',
];

export function executeOneClickSyncCustomerSalurReport(params: {
  customerReportList?: CustomerSalurReportItem[];
  unsyncedOrders: UnsyncedCustomerOrderItem[];
  identityLinkGaps: CustomerIdentityLinkGapItem[];
  identitasList: IdentitasItem[];
  actorName?: string;
}): {
  updatedCustomerList: CustomerSalurReportItem[];
  syncedOrderCount: number;
  createdCustomerCount: number;
  linkedIdentityCount: number;
} {
  const {
    customerReportList,
    unsyncedOrders,
    identityLinkGaps,
    actorName = 'Admin S-SALUR',
  } = params;

  const currentList: CustomerSalurReportItem[] = (
    customerReportList || loadCustomerSalurReportFromStorage()
  ).map((c): CustomerSalurReportItem => ({
    ...c,
    allTime: { ...c.allTime },
    yearlyData: { ...c.yearlyData },
    itemBreakdown: c.itemBreakdown
      ? c.itemBreakdown.map((ib): CustomerItemBreakdown => ({
          ...ib,
          yearly: ib.yearly ? { ...ib.yearly } : undefined,
        }))
      : [],
  }));

  let linkedIdentityCount = 0;
  const gapByCustId = new Map(identityLinkGaps.map((g) => [g.customer.id, g]));

  currentList.forEach((cust) => {
    const gap = gapByCustId.get(cust.id);
    if (gap?.suggestedIdentitas?.codeId) {
      cust.customerCode = gap.suggestedIdentitas.codeId;
      if (!cust.panggilan || cust.panggilan === '-') {
        cust.panggilan =
          gap.suggestedIdentitas.namaPanggilan || cust.namaLengkap;
      }
      linkedIdentityCount += 1;
    }
  });

  let createdCustomerCount = 0;
  const newlySyncedOrderNumbers: string[] = [];

  unsyncedOrders.forEach((entry, idx) => {
    const { order, orderYear, recipientName, matchedIdentitas } = entry;
    newlySyncedOrderNumbers.push(order.orderNumber);

    const targetCode =
      matchedIdentitas?.codeId ||
      order.customerCode ||
      order.customerId ||
      '-';

    let targetCust: CustomerSalurReportItem | undefined = currentList.find((c) => {
      if (
        entry.existingCustomerMatchId &&
        c.id === entry.existingCustomerMatchId
      ) {
        return true;
      }
      if (
        targetCode !== '-' &&
        c.customerCode.trim().toLowerCase() === targetCode.trim().toLowerCase()
      ) {
        return true;
      }
      return (
        normalizeTokenText(c.namaLengkap) === normalizeTokenText(recipientName)
      );
    });

    if (!targetCust) {
      createdCustomerCount += 1;
      const newCust: CustomerSalurReportItem = {
        id: `csr-sync-${Date.now()}-${idx}`,
        customerCode: targetCode,
        namaLengkap: matchedIdentitas?.namaLengkap || recipientName,
        panggilan:
          matchedIdentitas?.namaPanggilan ||
          recipientName.split(' ')[0] ||
          '-',
        avatarInitial: recipientName.trim().charAt(0).toUpperCase() || 'C',
        avatarBg: AVATAR_COLOR_HEX[idx % AVATAR_COLOR_HEX.length],
        allTime: {
          nominal: 0,
          itemQty: 0,
          unit: 'buku',
        },
        yearlyData: {},
        itemBreakdown: [],
      };
      currentList.unshift(newCust);
      targetCust = newCust;
    } else if (
      matchedIdentitas?.codeId &&
      (!targetCust.customerCode || targetCust.customerCode === '-')
    ) {
      targetCust.customerCode = matchedIdentitas.codeId;
      linkedIdentityCount += 1;
    }

    const orderItems = order.items || [];
    const fallbackNominal = entry.totalNominalRp;
    const prevAllQty = targetCust.allTime.itemQty || 0;
    const prevAllNom = targetCust.allTime.nominal || 0;

    let addedQty = 0;
    let addedNom = 0;

    const existingYearStat = targetCust.yearlyData[orderYear] || {
      nominal: 0,
      itemQty: 0,
      unit: 'buku',
      bySubJenis: {},
    };
    const nextBySubJenis = { ...(existingYearStat.bySubJenis || {}) };
    const breakdownList: CustomerItemBreakdown[] =
      targetCust.itemBreakdown || [];

    if (orderItems.length > 0) {
      orderItems.forEach((oItem) => {
        const q = Math.max(1, Number(oItem.quantity || 1));
        const itemNom = Number(oItem.price || 0) * q;
        const subJenis =
          oItem.subJenis ||
          (Number(oItem.price || 0) === 0
            ? 'Buku Tidak Berbayar'
            : 'Buku Berbayar');

        addedQty += q;
        addedNom += itemNom;

        const prevSub = nextBySubJenis[subJenis] || { nominal: 0, itemQty: 0 };
        nextBySubJenis[subJenis] = {
          nominal: prevSub.nominal + itemNom,
          itemQty: prevSub.itemQty + q,
        };

        const existingIb = breakdownList.find(
          (ib) =>
            normalizeTokenText(ib.namaItem) === normalizeTokenText(oItem.title)
        );
        if (existingIb) {
          existingIb.qty += q;
          existingIb.totalHarga += itemNom;
          existingIb.yearly = existingIb.yearly || {};
          const prevY = existingIb.yearly[orderYear] || {
            qty: 0,
            totalHarga: 0,
            unit: 'buku',
          };
          existingIb.yearly[orderYear] = {
            qty: prevY.qty + q,
            totalHarga: prevY.totalHarga + itemNom,
            unit: prevY.unit || 'buku',
          };
        } else {
          breakdownList.push({
            namaItem: oItem.title,
            subJenis,
            qty: q,
            unit: 'buku',
            totalHarga: itemNom,
            yearly: {
              [orderYear]: {
                qty: q,
                totalHarga: itemNom,
                unit: 'buku',
              },
            },
          });
        }
      });
    } else {
      addedQty = entry.totalItemQty || 1;
      addedNom = fallbackNominal;
      const subJenis =
        fallbackNominal === 0 ? 'Buku Tidak Berbayar' : 'Buku Berbayar';
      const prevSub = nextBySubJenis[subJenis] || { nominal: 0, itemQty: 0 };
      nextBySubJenis[subJenis] = {
        nominal: prevSub.nominal + addedNom,
        itemQty: prevSub.itemQty + addedQty,
      };
    }

    targetCust.allTime = {
      ...targetCust.allTime,
      nominal: prevAllNom + addedNom,
      itemQty: prevAllQty + addedQty,
    };
    targetCust.yearlyData[orderYear] = {
      nominal: existingYearStat.nominal + addedNom,
      itemQty: existingYearStat.itemQty + addedQty,
      unit: existingYearStat.unit || 'buku',
      bySubJenis: nextBySubJenis,
    };
    targetCust.itemBreakdown = breakdownList;
  });

  const existingSynced = loadSyncedCustomerOrderNumbers();
  if (newlySyncedOrderNumbers.length > 0) {
    saveSyncedCustomerOrderNumbers([
      ...existingSynced,
      ...newlySyncedOrderNumbers,
    ]);
  }

  const syncedOrderCount = newlySyncedOrderNumbers.length;
  if (syncedOrderCount > 0 || linkedIdentityCount > 0) {
    saveCustomerSalurReportToStorage(currentList);
    dispatchAuditEvent({
      module: 'S-SALUR',
      recordId: `${syncedOrderCount} ORDER`,
      recordTitle: 'Sinkronisasi Report Customer S-SALUR & Identitas',
      actionType: 'Sinkronisasi',
      field: 'Agregasi Transaksi S-SALUR & Customer Code',
      oldValue: `${syncedOrderCount} order belum tersinkron · ${linkedIdentityCount} customer belum tertaut`,
      newValue: `${currentList.length} customer report tersinkron (${createdCustomerCount} baru)`,
      alasan: 'Aksi sinkronisasi Report Customer S-SALUR 1-klik',
      author: actorName,
    });
  }

  return {
    updatedCustomerList: currentList,
    syncedOrderCount,
    createdCustomerCount,
    linkedIdentityCount,
  };
}
