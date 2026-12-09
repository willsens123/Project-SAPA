import {
  DonasiItem,
  DonasiOrder,
  INITIAL_DONASI_ORDERS,
} from '../donasiData';
import {
  ItemDonasiEvent,
  INITIAL_ITEM_DONASI_EVENTS,
} from '../itemDonasiData';
import {
  SubJenisItemDonasiItem,
  getSubJenisDonasiFromStorage,
  saveSubJenisDonasiToStorage,
} from '../subJenisDonasiData';
import {
  AlokasiDonasiSalurRecord,
  loadAlokasiDonasiSalurHistory,
  saveAlokasiDonasiSalurHistory,
} from '../alokasiDonasiSalurData';
import {
  CarouselStatCard,
  INITIAL_PELIMPAHAN_JASA_ITEMS,
  PELIMPAHAN_JASA_STORAGE_KEY,
  PelimpahanJasaItemSummary,
  getNameHighlightStatuses,
  isForbiddenCarouselCard,
  loadCarouselStats,
  saveCarouselStats,
  syncPelimpahanJasaWithOrders,
} from '../reportPelimpahanJasaData';
import {
  SalurOrder,
  SalurOrderItem,
  SalurProduct,
  generateSalurOrderNumber,
} from '../salurData';
import { IdentitasItem } from '../identitasData';
import { CoaAccount } from '../accountingData';
import {
  PosPemasukanGroup,
  getPosPemasukanFromStorage,
} from '../posPemasukanData';
import {
  INITIAL_VIA_TRANSAKSI_DONASI,
  ViaTransaksiDonasiItem,
} from '../viaDonasiData';
import {
  MutasiItem,
  MutasiLinkedTransaction,
  TemplatePMItem,
} from '../types';
import { loadTemplatePM } from '../templatePMData';
import { dispatchAuditEvent } from './auditEventBus';
import { parseFinancialDateToIso } from './financialDateFilter';
import { toLocalIsoDate } from './projectDeadlineUtils';

export const DONASI_ALLOCATION_AUDIT_UPDATED_EVENT =
  'sapa_donasi_allocation_audit_updated';
export const ITEM_DONASI_STORAGE_KEY = 'yppln_item_donasi_events';
export const TEMPLATE_MAPPING_STORAGE_KEY = 'yppln_proyek_template_pm_mapping';

export interface ProyekTemplateMappingRecord {
  id: string;
  proyekSapa: string;
  itemDonasiName?: string;
  itemDonasiId?: string;
  templatePMId: string | null;
  templatePMName?: string;
  updatedAt?: string;
}

export const INITIAL_TEMPLATE_MAPPINGS: ProyekTemplateMappingRecord[] = [
  {
    id: 'map-1',
    proyekSapa: 'Kathina Dana - MAD',
    itemDonasiName: 'Kathina 2021',
    itemDonasiId: 'item-donasi-1',
    templatePMId: 'tpm-kathina-2021',
    templatePMName: 'Tanda Terima Kathina Dana 2021',
    updatedAt: '17 Sep 2026',
  },
  {
    id: 'map-2',
    proyekSapa: 'Dharma Patron Non-Rutin - FUN',
    itemDonasiName: 'Empat Segel Agung',
    itemDonasiId: 'item-donasi-2',
    templatePMId: 'tpm-dharma-patron',
    templatePMName: 'Tanda Terima Dharma Patron',
    updatedAt: '17 Sep 2026',
  },
  {
    id: 'map-3',
    proyekSapa: 'Event - EVE',
    itemDonasiName: 'Event XXX',
    itemDonasiId: 'item-donasi-7',
    templatePMId: null,
    templatePMName: undefined,
    updatedAt: '17 Sep 2026',
  },
  {
    id: 'map-4',
    proyekSapa: 'Penyaluran Buku & Kegiatan Dharma',
    itemDonasiName: 'Penyaluran Buku Dharma',
    templatePMId: 'tpm-dharma-patron',
    templatePMName: 'Tanda Terima Dharma Patron',
    updatedAt: '17 Sep 2026',
  },
];

export function emitDonasiAllocationAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DONASI_ALLOCATION_AUDIT_UPDATED_EVENT));
    window.dispatchEvent(new Event('pelimpahan_jasa_updated'));
  }
}

export function loadStoredItemDonasiEvents(): ItemDonasiEvent[] {
  try {
    const raw = localStorage.getItem(ITEM_DONASI_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((evt: ItemDonasiEvent) => ({
          ...evt,
          proyekSapa: evt.proyekSapa || evt.subtitle || 'D-DONASI',
        }));
      }
    }
  } catch (e) {
    console.warn('Gagal membaca Item D-DONASI:', e);
  }
  return INITIAL_ITEM_DONASI_EVENTS;
}

export function saveStoredItemDonasiEvents(events: ItemDonasiEvent[]): void {
  try {
    localStorage.setItem(ITEM_DONASI_STORAGE_KEY, JSON.stringify(events));
  } catch (e) {
    console.warn('Gagal menyimpan Item D-DONASI:', e);
  }
}

export function loadStoredTemplateMappings(): ProyekTemplateMappingRecord[] {
  try {
    const raw = localStorage.getItem(TEMPLATE_MAPPING_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Gagal membaca pemetaan Template Tanda Terima:', e);
  }
  return INITIAL_TEMPLATE_MAPPINGS;
}

export function saveStoredTemplateMappings(
  mappings: ProyekTemplateMappingRecord[]
): void {
  try {
    localStorage.setItem(TEMPLATE_MAPPING_STORAGE_KEY, JSON.stringify(mappings));
  } catch (e) {
    console.warn('Gagal menyimpan pemetaan Template Tanda Terima:', e);
  }
}

export function loadStoredPelimpahanItemsSafe(): PelimpahanJasaItemSummary[] {
  try {
    const raw = localStorage.getItem(PELIMPAHAN_JASA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Gagal membaca Pelimpahan Jasa:', e);
  }
  return INITIAL_PELIMPAHAN_JASA_ITEMS;
}

function norm(val?: string): string {
  return (val || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function parseRpValue(val?: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const digits = String(val).replace(/[^\d]/g, '');
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : 0;
}

export function parseDonasiQtyPriceTotal(qtyPrice?: string): number {
  if (!qtyPrice) return 0;
  const parts = qtyPrice.split(/x/i);
  if (parts.length >= 2) {
    const qty = parseInt(parts[0].replace(/[^\d]/g, ''), 10) || 1;
    const unit = parseRpValue(parts.slice(1).join('x'));
    return qty * unit;
  }
  return parseRpValue(qtyPrice);
}

export function computeExpectedDonasiOrderTotal(order: DonasiOrder): number {
  const allItems = [...(order.items || []), ...(order.extraItems || [])];
  if (allItems.length === 0) return parseRpValue(order.totalDana);
  return allItems.reduce((sum, it) => sum + parseDonasiQtyPriceTotal(it.qtyPrice), 0);
}

export function isDonasiOrderPaid(order: DonasiOrder): boolean {
  const badges = order.statusBadges || [];
  if (badges.some((b) => norm(b).includes('belum bayar'))) return false;
  if (badges.some((b) => norm(b).includes('paid') || norm(b).includes('lunas'))) {
    return true;
  }
  return Array.isArray(order.sayPaidData) && order.sayPaidData.length > 0;
}

export function isOrderLinkedToMutasi(
  order: DonasiOrder,
  mutasiItems: MutasiItem[]
): boolean {
  const ordNo = norm(order.orderNumber);
  return mutasiItems.some((m) =>
    (m.linkedTransactions || []).some(
      (l) =>
        l.orderId === order.id ||
        (ordNo && norm(l.kode) === ordNo) ||
        norm(l.kode) === norm(order.id)
    )
  );
}

function getMutasiRemainingAmount(m: MutasiItem): number {
  const allocated = (m.linkedTransactions || []).reduce((sum, l) => {
    if (l.dbCr === 'CR') return sum + Math.abs(l.nominalAkhir);
    if (l.dbCr === 'DB') return sum - Math.abs(l.nominalAkhir);
    return sum + l.nominalAkhir;
  }, 0);
  return Math.max(0, m.amount - allocated);
}

function resolveCoaAndPosForDonasiItem(
  item: DonasiItem,
  coaList: CoaAccount[],
  posPemasukanList: PosPemasukanGroup[]
): { coaNoAkun: string; coaNamaAkun: string; posPemasukan: string } {
  const text = norm(`${item.name} ${item.category}`);
  const defaultPos = posPemasukanList[0]?.namaPosPemasukan || 'Pemasukan YPPLN';
  const penerbitanPos =
    posPemasukanList.find((p) => norm(p.namaPosPemasukan).includes('penerbitan'))
      ?.namaPosPemasukan || defaultPos;
  const opsPos =
    posPemasukanList.find((p) => norm(p.namaPosPemasukan).includes('operasional'))
      ?.namaPosPemasukan || defaultPos;

  const findCoa = (keywords: string[], fallbackNo: string, fallbackNama: string) => {
    const found = coaList.find(
      (c) =>
        keywords.some((kw) => norm(c.namaAkun).includes(kw)) ||
        c.noAkun === fallbackNo
    );
    return found
      ? { no: found.noAkun, nama: found.namaAkun }
      : { no: fallbackNo, nama: fallbackNama };
  };

  if (text.includes('patron')) {
    const c = findCoa(['patron'], '49997', 'Pendapatan Dana Dharma Patron');
    return { coaNoAkun: c.no, coaNamaAkun: c.nama, posPemasukan: defaultPos };
  }
  if (text.includes('kathina')) {
    const c = findCoa(['kathina', 'event'], '49996', 'Pendapatan Dana Kathina & Event');
    return { coaNoAkun: c.no, coaNamaAkun: c.nama, posPemasukan: defaultPos };
  }
  if (text.includes('penerbitan') || text.includes('buku')) {
    const c = findCoa(['penerbitan', 'buku'], '49995', 'Pendapatan Donasi Penerbitan Buku');
    return { coaNoAkun: c.no, coaNamaAkun: c.nama, posPemasukan: penerbitanPos };
  }
  if (text.includes('operasional')) {
    const c = findCoa(['operasional'], '49994', 'Pendapatan Dana Operasional');
    return { coaNoAkun: c.no, coaNamaAkun: c.nama, posPemasukan: opsPos };
  }
  if (text.includes('makan') || text.includes('sangha') || text.includes('puja')) {
    const c = findCoa(['sangha', 'puja', 'donasi'], '49993', 'Pendapatan Dana Sangha & Puja');
    return { coaNoAkun: c.no, coaNamaAkun: c.nama, posPemasukan: defaultPos };
  }
  const c = findCoa(['donasi', 'sumbangan'], '49990', 'Pendapatan Donasi Umum');
  return { coaNoAkun: c.no, coaNamaAkun: c.nama, posPemasukan: defaultPos };
}

function parseEndDateFromRange(tanggalRange?: string): string | null {
  if (!tanggalRange) return null;
  const parts = tanggalRange
    .split('-')
    .map((p) => p.trim())
    .filter(Boolean);
  const candidate = parts.length > 1 ? parts[parts.length - 1] : parts[0];
  return parseFinancialDateToIso(candidate);
}

// =========================================================================
// DIGEST INTERFACES
// =========================================================================

export interface DonasiOrderMissingCoaAudit {
  order: DonasiOrder;
  missingItemCount: number;
  totalItemsCount: number;
  sampleItemName: string;
}

export interface DonasiOrderNominalDriftAudit {
  order: DonasiOrder;
  recordedNominal: number;
  expectedNominal: number;
  diffNominal: number;
}

export interface DonasiMutasiMatchCandidate {
  order: DonasiOrder;
  donorName: string;
  orderNominal: number;
  mutasi: MutasiItem;
  mutasiRemaining: number;
  matchScore: number;
  matchReason: string;
}

export interface DonasiProgramTemplateGap {
  event: ItemDonasiEvent;
  mappingId?: string;
  hasMappingRow: boolean;
  recommendedTemplate: TemplatePMItem | null;
}

export interface DonasiOverdueOngoingEvent {
  event: ItemDonasiEvent;
  endDateIso: string;
}

export interface DonasiIdleBalanceAudit {
  event: ItemDonasiEvent;
  collectedNominal: number;
  allocatedNominal: number;
  idleNominal: number;
  allocationCount: number;
  allocationPct: number;
}

export interface AlokasiIntegrityAudit {
  record: AlokasiDonasiSalurRecord;
  issues: (
    | 'draft'
    | 'missing_salur_order'
    | 'insufficient_stock'
    | 'incomplete_recipient'
  )[];
  issueLabels: string[];
  matchedIdentitas?: IdentitasItem;
  shortageSummary?: string;
}

export interface PelimpahanBadgeMismatchAudit {
  order: DonasiOrder;
  donorName: string;
  actualExtraCount: number;
  expectedBadges: string[];
  currentBadges: string[];
}

export interface PelimpahanDuplicateNameAudit {
  itemId: string;
  itemName: string;
  duplicateExactNames: string[];
  similarPairs: [string, string][];
  totalIssueNames: number;
}

export interface PelimpahanCarouselMismatchAudit {
  card: CarouselStatCard;
  actualDownloaded: number;
  actualPending: number;
  diffDownloaded: number;
  diffPending: number;
}

export interface DonasiAllocationPelimpahanDigest {
  referenceDateIso: string;
  totalAllIssues: number;

  ordersMissingCoa: DonasiOrderMissingCoaAudit[];
  totalItemsMissingCoaCount: number;
  nominalDriftOrders: DonasiOrderNominalDriftAudit[];
  unlinkedPaidDonasiOrders: DonasiOrder[];
  mutasiCrCandidates: DonasiMutasiMatchCandidate[];
  onlineViaWithoutResi: ViaTransaksiDonasiItem[];
  pillar1IssueCount: number;

  unmappedTemplatePrograms: DonasiProgramTemplateGap[];
  subJenisMissingPos: SubJenisItemDonasiItem[];
  overdueOngoingEvents: DonasiOverdueOngoingEvent[];
  pillar2IssueCount: number;

  idleProgramBalances: DonasiIdleBalanceAudit[];
  totalIdleBalanceNominal: number;
  alokasiIntegrityIssues: AlokasiIntegrityAudit[];
  draftOrMissingOrderAlokasiCount: number;
  recipientGapAlokasiCount: number;
  pillar3IssueCount: number;

  pelimpahanBadgeMismatches: PelimpahanBadgeMismatchAudit[];
  pelimpahanDuplicateGroups: PelimpahanDuplicateNameAudit[];
  carouselCountMismatches: PelimpahanCarouselMismatchAudit[];
  pillar4IssueCount: number;
}

export interface BuildDonasiAllocationDigestParams {
  donasiOrders?: DonasiOrder[];
  mutasiItems?: MutasiItem[];
  salurOrders?: SalurOrder[];
  salurProducts?: SalurProduct[];
  identitasList?: IdentitasItem[];
  coaList?: CoaAccount[];
  posPemasukanList?: PosPemasukanGroup[];
  templatePMList?: TemplatePMItem[];
  itemDonasiEvents?: ItemDonasiEvent[];
  subJenisDonasiList?: SubJenisItemDonasiItem[];
  viaDonasiList?: ViaTransaksiDonasiItem[];
  alokasiHistory?: AlokasiDonasiSalurRecord[];
  templateMappings?: ProyekTemplateMappingRecord[];
  pelimpahanReportItems?: PelimpahanJasaItemSummary[];
}

export function buildDonasiAllocationPelimpahanDigest(
  params: BuildDonasiAllocationDigestParams = {}
): DonasiAllocationPelimpahanDigest {
  const donasiOrders =
    params.donasiOrders && params.donasiOrders.length > 0
      ? params.donasiOrders
      : INITIAL_DONASI_ORDERS;
  const mutasiItems = params.mutasiItems || [];
  const salurOrders = params.salurOrders || [];
  const salurProducts = params.salurProducts || [];
  const identitasList = params.identitasList || [];
  const coaList = params.coaList || [];
  const posPemasukanList =
    params.posPemasukanList && params.posPemasukanList.length > 0
      ? params.posPemasukanList
      : getPosPemasukanFromStorage();
  const templatePMList =
    params.templatePMList && params.templatePMList.length > 0
      ? params.templatePMList
      : loadTemplatePM();
  const itemDonasiEvents =
    params.itemDonasiEvents && params.itemDonasiEvents.length > 0
      ? params.itemDonasiEvents
      : loadStoredItemDonasiEvents();
  const subJenisDonasiList =
    params.subJenisDonasiList && params.subJenisDonasiList.length > 0
      ? params.subJenisDonasiList
      : getSubJenisDonasiFromStorage();
  const viaDonasiList =
    params.viaDonasiList && params.viaDonasiList.length > 0
      ? params.viaDonasiList
      : INITIAL_VIA_TRANSAKSI_DONASI;
  const alokasiHistory =
    params.alokasiHistory && params.alokasiHistory.length > 0
      ? params.alokasiHistory
      : loadAlokasiDonasiSalurHistory();
  const templateMappings =
    params.templateMappings && params.templateMappings.length > 0
      ? params.templateMappings
      : loadStoredTemplateMappings();
  const pelimpahanBase =
    params.pelimpahanReportItems && params.pelimpahanReportItems.length > 0
      ? params.pelimpahanReportItems
      : loadStoredPelimpahanItemsSafe();

  const referenceDateIso = toLocalIsoDate(new Date());

  // =======================================================================
  // PILLAR 1: Transaksi D-DONASI, COA & Mutasi Kredit
  // =======================================================================
  const ordersMissingCoa: DonasiOrderMissingCoaAudit[] = [];
  let totalItemsMissingCoaCount = 0;
  const nominalDriftOrders: DonasiOrderNominalDriftAudit[] = [];
  const unlinkedPaidDonasiOrders: DonasiOrder[] = [];

  donasiOrders.forEach((order) => {
    const allItems = [...(order.items || []), ...(order.extraItems || [])];
    const missingItems = allItems.filter(
      (it) => !it.coaNoAkun?.trim() || !it.posPemasukan?.trim()
    );
    if (missingItems.length > 0) {
      totalItemsMissingCoaCount += missingItems.length;
      ordersMissingCoa.push({
        order,
        missingItemCount: missingItems.length,
        totalItemsCount: allItems.length,
        sampleItemName: missingItems[0].name,
      });
    }

    const expectedNominal = computeExpectedDonasiOrderTotal(order);
    const recordedNominal = parseRpValue(order.totalDana);
    if (expectedNominal > 0 && Math.abs(expectedNominal - recordedNominal) >= 100) {
      nominalDriftOrders.push({
        order,
        recordedNominal,
        expectedNominal,
        diffNominal: recordedNominal - expectedNominal,
      });
    }

    if (isDonasiOrderPaid(order) && !isOrderLinkedToMutasi(order, mutasiItems)) {
      unlinkedPaidDonasiOrders.push(order);
    }
  });

  const openCrMutasis = mutasiItems.filter(
    (m) => m.type === 'CR' && getMutasiRemainingAmount(m) > 0
  );
  const usedMutasiIds = new Set<string>();
  const mutasiCrCandidates: DonasiMutasiMatchCandidate[] = [];

  unlinkedPaidDonasiOrders.forEach((order) => {
    const orderNominal = parseRpValue(order.totalDana);
    if (orderNominal <= 0) return;

    const donorName =
      order.namaDonatur?.name ||
      order.customerId.replace(/^\d+\s*/, '').trim() ||
      'Donatur';
    const donorTokens = norm(donorName)
      .split(' ')
      .filter((t) => t.length >= 3);
    const firstItemToken = norm(order.items?.[0]?.name || '').split(' ')[0] || '';

    let bestMutasi: MutasiItem | null = null;
    let bestScore = 0;
    let bestReason = '';

    openCrMutasis.forEach((m) => {
      if (usedMutasiIds.has(m.id)) return;
      const rem = getMutasiRemainingAmount(m);
      if (rem < orderNominal * 0.95) return;

      let score = 0;
      const reasons: string[] = [];
      if (Math.abs(m.amount - orderNominal) <= 10 || Math.abs(rem - orderNominal) <= 10) {
        score += 55;
        reasons.push('Nominal persis');
      } else if (rem >= orderNominal) {
        score += 30;
        reasons.push('Saldo mutasi mencukupi');
      }

      const bankText = norm(m.keteranganBank);
      const matchedTokens = donorTokens.filter((t) => bankText.includes(t));
      if (matchedTokens.length > 0) {
        score += Math.min(35, matchedTokens.length * 20);
        reasons.push(`Nama cocok (${matchedTokens.join(', ')})`);
      }
      if (firstItemToken.length >= 4 && bankText.includes(firstItemToken)) {
        score += 10;
        reasons.push('Kata kunci program cocok');
      }

      if (score >= 70 && score > bestScore) {
        bestScore = score;
        bestMutasi = m;
        bestReason = reasons.join(' + ');
      }
    });

    if (bestMutasi) {
      const mPicked: MutasiItem = bestMutasi;
      usedMutasiIds.add(mPicked.id);
      mutasiCrCandidates.push({
        order,
        donorName,
        orderNominal,
        mutasi: mPicked,
        mutasiRemaining: getMutasiRemainingAmount(mPicked),
        matchScore: Math.min(100, bestScore),
        matchReason: bestReason,
      });
    }
  });

  const onlineViaWithoutResi = viaDonasiList.filter(
    (v) => v.onlineOffline === 'Online' && !v.kirimResi
  );

  const pillar1IssueCount =
    ordersMissingCoa.length +
    nominalDriftOrders.length +
    mutasiCrCandidates.length +
    onlineViaWithoutResi.length;

  // =======================================================================
  // PILLAR 2: Program Item, Sub-Jenis & Template Tanda Terima
  // =======================================================================
  const unmappedTemplatePrograms: DonasiProgramTemplateGap[] = [];
  const overdueOngoingEvents: DonasiOverdueOngoingEvent[] = [];

  const pickRecommendedTemplate = (evt: ItemDonasiEvent): TemplatePMItem | null => {
    const text = norm(`${evt.name} ${evt.subtitle} ${evt.subJenis}`);
    const matchByKeyword = templatePMList.find((tpl) => {
      const tn = norm(`${tpl.namaTemplate} ${tpl.subTitle || ''} ${tpl.kegiatan || ''}`);
      if (text.includes('kathina') && tn.includes('kathina')) return true;
      if (text.includes('patron') && tn.includes('patron')) return true;
      if (text.includes('buku') && (tn.includes('salur') || tn.includes('buku')))
        return true;
      if (text.includes('event') && tn.includes('event')) return true;
      return false;
    });
    return (
      matchByKeyword ||
      templatePMList.find((t) => norm(t.namaTemplate).includes('tanda terima')) ||
      templatePMList[0] ||
      null
    );
  };

  itemDonasiEvents.forEach((evt) => {
    const mappingRow = templateMappings.find(
      (m) =>
        m.itemDonasiId === evt.id ||
        norm(m.proyekSapa) === norm(evt.proyekSapa || evt.subtitle) ||
        (m.itemDonasiName && norm(m.itemDonasiName) === norm(evt.name))
    );

    const hasEventTemplate = Boolean(evt.tandaTerimaTemplateId);
    const hasMappingTemplate = Boolean(mappingRow?.templatePMId);
    if (!hasEventTemplate || !hasMappingTemplate) {
      unmappedTemplatePrograms.push({
        event: evt,
        mappingId: mappingRow?.id,
        hasMappingRow: Boolean(mappingRow),
        recommendedTemplate: pickRecommendedTemplate(evt),
      });
    }

    if (norm(evt.status) === 'ongoing') {
      const endIso = parseEndDateFromRange(evt.tanggalRange);
      if (endIso && endIso < referenceDateIso) {
        overdueOngoingEvents.push({
          event: evt,
          endDateIso: endIso,
        });
      }
    }
  });

  const subJenisMissingPos = subJenisDonasiList.filter(
    (sj) => !sj.pos || sj.pos.trim() === '' || sj.pos.trim() === '-'
  );

  const pillar2IssueCount =
    unmappedTemplatePrograms.length +
    subJenisMissingPos.length +
    overdueOngoingEvents.length;

  // =======================================================================
  // PILLAR 3: Alokasi D-DONASI ke S-SALUR
  // =======================================================================
  const idleProgramBalances: DonasiIdleBalanceAudit[] = [];
  let totalIdleBalanceNominal = 0;

  itemDonasiEvents.forEach((evt) => {
    const evtKey = norm(evt.name);
    const evtProyek = norm(evt.proyekSapa || evt.subtitle);
    const evtSub = norm(evt.subJenis);

    const matchedOrderNominal = donasiOrders.reduce((acc, order) => {
      if (!isDonasiOrderPaid(order)) return acc;
      const items = [...(order.items || []), ...(order.extraItems || [])];
      const itemSum = items.reduce((s, it) => {
        const itName = norm(it.name);
        const itCat = norm(it.category);
        const matches =
          (evtKey && (itName.includes(evtKey) || evtKey.includes(itName))) ||
          (evtProyek && (itCat.includes(evtProyek) || evtProyek.includes(itCat))) ||
          (evtSub && itCat.includes(evtSub));
        return matches ? s + parseDonasiQtyPriceTotal(it.qtyPrice) : s;
      }, 0);
      return acc + itemSum;
    }, 0);

    const seededPool =
      evt.id === 'item-donasi-1'
        ? 25000000
        : evt.id === 'item-donasi-2'
        ? 18500000
        : 0;
    const collectedNominal = Math.max(matchedOrderNominal, seededPool);

    const relatedAllocations = alokasiHistory.filter(
      (a) =>
        a.itemDonasiId === evt.id ||
        norm(a.itemDonasiName) === evtKey ||
        (evtProyek && norm(a.proyekSapa || a.itemDonasiSubtitle) === evtProyek)
    );
    const allocatedNominal = relatedAllocations.reduce(
      (sum, a) => sum + (a.grandTotal || 0),
      0
    );
    const idleNominal = Math.max(0, collectedNominal - allocatedNominal);
    const allocationPct =
      collectedNominal > 0
        ? Math.min(100, Math.round((allocatedNominal / collectedNominal) * 100))
        : 100;

    if (idleNominal >= 1000000 && norm(evt.status) !== 'berakhir') {
      totalIdleBalanceNominal += idleNominal;
      idleProgramBalances.push({
        event: evt,
        collectedNominal,
        allocatedNominal,
        idleNominal,
        allocationCount: relatedAllocations.length,
        allocationPct,
      });
    }
  });

  const alokasiIntegrityIssues: AlokasiIntegrityAudit[] = [];
  let draftOrMissingOrderAlokasiCount = 0;
  let recipientGapAlokasiCount = 0;

  alokasiHistory.forEach((rec) => {
    const issues: AlokasiIntegrityAudit['issues'] = [];
    const issueLabels: string[] = [];

    if (rec.status === 'Draft') {
      issues.push('draft');
      issueLabels.push('Masih berstatus Draft');
    }

    const linkedOrder = salurOrders.find(
      (o) =>
        (rec.salurOrderId && o.id === rec.salurOrderId) ||
        (rec.salurOrderNumber && norm(o.orderNumber) === norm(rec.salurOrderNumber))
    );
    if (!linkedOrder) {
      issues.push('missing_salur_order');
      issueLabels.push('Order S-SALUR belum dibuat/terhubung');
    }

    if (issues.includes('draft') || issues.includes('missing_salur_order')) {
      draftOrMissingOrderAlokasiCount++;
    }

    let shortageSummary: string | undefined;
    if (salurProducts.length > 0 && rec.items && rec.items.length > 0) {
      const shortages: string[] = [];
      rec.items.forEach((it) => {
        const prod = salurProducts.find(
          (p) => p.id === it.productId || norm(p.title) === norm(it.title)
        );
        if (prod && prod.stock < it.quantity) {
          shortages.push(`${prod.title} (butuh ${it.quantity}, stok ${prod.stock})`);
        }
      });
      if (shortages.length > 0) {
        issues.push('insufficient_stock');
        issueLabels.push('Stok buku S-SALUR tidak mencukupi');
        shortageSummary = shortages.join('; ');
      }
    }

    const phoneDigits = (rec.penerima.telepon || '').replace(/\D/g, '');
    const missingRecipientInfo =
      !rec.penerima.identitasId?.trim() ||
      phoneDigits.length < 8 ||
      !rec.penerima.alamat?.trim();

    const matchedIdentitas = identitasList.find(
      (idIt) =>
        (rec.penerima.identitasId &&
          (idIt.codeId === rec.penerima.identitasId ||
            idIt.id === rec.penerima.identitasId)) ||
        (rec.penerima.nama &&
          norm(rec.penerima.nama).includes(norm(idIt.namaLengkap)))
    );

    if (missingRecipientInfo) {
      issues.push('incomplete_recipient');
      issueLabels.push('Identitas/kontak penerima belum lengkap');
      recipientGapAlokasiCount++;
    }

    if (issues.length > 0) {
      alokasiIntegrityIssues.push({
        record: rec,
        issues,
        issueLabels,
        matchedIdentitas,
        shortageSummary,
      });
    }
  });

  const pillar3IssueCount =
    idleProgramBalances.length + alokasiIntegrityIssues.length;

  // =======================================================================
  // PILLAR 4: Kebersihan Nama Pelimpahan Jasa & Rekonsiliasi Seremoni
  // =======================================================================
  const pelimpahanBadgeMismatches: PelimpahanBadgeMismatchAudit[] = [];

  donasiOrders.forEach((order) => {
    const rawNames =
      Array.isArray(order.pelimpahanJasa?.allNames) &&
      order.pelimpahanJasa.allNames.length > 0
        ? order.pelimpahanJasa.allNames
        : order.pelimpahanJasa?.name
        ? [order.pelimpahanJasa.name]
        : [];
    const cleanedNames: string[] = [];
    const seen = new Set<string>();
    rawNames.forEach((n) => {
      const cleaned = n.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      if (!seen.has(norm(cleaned))) {
        seen.add(norm(cleaned));
        cleanedNames.push(cleaned);
      }
    });

    const extraCount = Math.max(0, cleanedNames.length - 1);
    const hasSent = (order.pelimpahanJasa?.badges || []).some((b) =>
      norm(b).includes('sudah dikirim')
    );
    const expectedBadges = [
      hasSent ? 'Sudah Dikirim' : 'Belum Dikirim',
      ...(extraCount > 0 ? [`+ ${extraCount} Nama`] : []),
    ];

    const currentBadges = order.pelimpahanJasa?.badges || [];
    const hasDuplicateNames = cleanedNames.length < rawNames.length;
    const badgeTextMismatch =
      extraCount > 0 &&
      !currentBadges.some((b) => norm(b) === norm(`+ ${extraCount} Nama`));
    const staleExtraBadge =
      extraCount === 0 &&
      currentBadges.some((b) => /^\+\s*\d+\s*nama/i.test(b.trim()));

    if (hasDuplicateNames || badgeTextMismatch || staleExtraBadge) {
      pelimpahanBadgeMismatches.push({
        order,
        donorName:
          order.namaDonatur?.name ||
          order.customerId.replace(/^\d+\s*/, '').trim(),
        actualExtraCount: extraCount,
        expectedBadges,
        currentBadges,
      });
    }
  });

  const syncedPelimpahan = syncPelimpahanJasaWithOrders(
    pelimpahanBase,
    donasiOrders
  );
  const pelimpahanDuplicateGroups: PelimpahanDuplicateNameAudit[] = [];

  syncedPelimpahan.forEach((grp) => {
    const allOccurrences = grp.donaturs.flatMap((d) => d.names || []);
    const statuses = getNameHighlightStatuses(allOccurrences);
    const dupSet = new Set<string>();
    const similarList: string[] = [];

    Object.entries(statuses).forEach(([name, st]) => {
      if (st === 'duplicate') dupSet.add(name);
      if (st === 'similar') similarList.push(name);
    });

    const similarPairs: [string, string][] = [];
    for (let i = 0; i < similarList.length; i += 2) {
      if (similarList[i + 1]) {
        similarPairs.push([similarList[i], similarList[i + 1]]);
      }
    }

    if (dupSet.size > 0 || similarPairs.length > 0) {
      pelimpahanDuplicateGroups.push({
        itemId: grp.id,
        itemName: grp.name,
        duplicateExactNames: Array.from(dupSet),
        similarPairs,
        totalIssueNames: dupSet.size + similarPairs.length,
      });
    }
  });

  const carouselCards = loadCarouselStats().filter(
    (c) => !isForbiddenCarouselCard(c.title)
  );
  const carouselCountMismatches: PelimpahanCarouselMismatchAudit[] = [];

  carouselCards.forEach((card) => {
    const matchedGrp = syncedPelimpahan.find(
      (g) => g.id === card.linkedItemId || norm(g.name) === norm(card.title)
    );
    if (!matchedGrp) return;

    const uniqueNames = new Set<string>();
    matchedGrp.donaturs.forEach((d) =>
      d.names.forEach((n) => {
        if (n.trim()) uniqueNames.add(n.trim());
      })
    );
    if (matchedGrp.nameDownloadDates) {
      Object.keys(matchedGrp.nameDownloadDates).forEach((k) => {
        if (k.trim()) uniqueNames.add(k.trim());
      });
    }

    let actualDownloaded = 0;
    let actualPending = 0;
    uniqueNames.forEach((nm) => {
      const dt = matchedGrp.nameDownloadDates?.[nm];
      if (dt) actualDownloaded++;
      else actualPending++;
    });

    const diffDownloaded = card.jumlahDownloaded - actualDownloaded;
    const diffPending = card.jumlahBelumDownload - actualPending;
    if (diffDownloaded !== 0 || diffPending !== 0) {
      carouselCountMismatches.push({
        card,
        actualDownloaded,
        actualPending,
        diffDownloaded,
        diffPending,
      });
    }
  });

  const pillar4IssueCount =
    pelimpahanBadgeMismatches.length +
    pelimpahanDuplicateGroups.length +
    carouselCountMismatches.length;

  const totalAllIssues =
    pillar1IssueCount +
    pillar2IssueCount +
    pillar3IssueCount +
    pillar4IssueCount;

  return {
    referenceDateIso,
    totalAllIssues,
    ordersMissingCoa,
    totalItemsMissingCoaCount,
    nominalDriftOrders,
    unlinkedPaidDonasiOrders,
    mutasiCrCandidates,
    onlineViaWithoutResi,
    pillar1IssueCount,
    unmappedTemplatePrograms,
    subJenisMissingPos,
    overdueOngoingEvents,
    pillar2IssueCount,
    idleProgramBalances,
    totalIdleBalanceNominal,
    alokasiIntegrityIssues,
    draftOrMissingOrderAlokasiCount,
    recipientGapAlokasiCount,
    pillar3IssueCount,
    pelimpahanBadgeMismatches,
    pelimpahanDuplicateGroups,
    carouselCountMismatches,
    pillar4IssueCount,
  };
}

// =========================================================================
// ONE-CLICK EXECUTORS
// =========================================================================

export function executeOneClickFillDonasiCoaAndPos(
  donasiOrders: DonasiOrder[],
  coaList: CoaAccount[],
  posPemasukanList: PosPemasukanGroup[],
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void,
  author = 'Admin Donasi'
): { updatedOrdersCount: number; updatedItemsCount: number } {
  let updatedOrdersCount = 0;
  let updatedItemsCount = 0;

  const nextOrders = donasiOrders.map((order) => {
    let changed = false;
    const fillItem = (it: DonasiItem): DonasiItem => {
      if (it.coaNoAkun?.trim() && it.posPemasukan?.trim()) return it;
      const resolved = resolveCoaAndPosForDonasiItem(it, coaList, posPemasukanList);
      changed = true;
      updatedItemsCount++;
      return {
        ...it,
        coaNoAkun: it.coaNoAkun?.trim() || resolved.coaNoAkun,
        coaNamaAkun: it.coaNamaAkun?.trim() || resolved.coaNamaAkun,
        posPemasukan: it.posPemasukan?.trim() || resolved.posPemasukan,
      };
    };

    const items = (order.items || []).map(fillItem);
    const extraItems = order.extraItems ? order.extraItems.map(fillItem) : undefined;
    if (changed) {
      updatedOrdersCount++;
      return {
        ...order,
        items,
        ...(extraItems ? { extraItems } : {}),
      };
    }
    return order;
  });

  if (updatedOrdersCount > 0) {
    onUpdateDonasiOrders?.(nextOrders);
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `donasi-coa-fill-${Date.now()}`,
      recordTitle: `Lengkapi COA & Pos Pemasukan (${updatedOrdersCount} order)`,
      actionType: 'Ubah',
      field: 'COA & Pos Pemasukan Item D-DONASI',
      oldValue: `${updatedItemsCount} item belum terisi COA/Pos`,
      newValue: `${updatedItemsCount} item lengkap COA & Pos`,
      alasan: 'Standarisasi jurnal akun pemasukan transaksi D-DONASI (1-klik)',
      author,
    });
  }

  return { updatedOrdersCount, updatedItemsCount };
}

export function executeOneClickRecalculateDonasiTotals(
  donasiOrders: DonasiOrder[],
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void,
  author = 'Admin Donasi'
): { updatedOrdersCount: number } {
  let updatedOrdersCount = 0;

  const nextOrders = donasiOrders.map((order) => {
    const expected = computeExpectedDonasiOrderTotal(order);
    const recorded = parseRpValue(order.totalDana);
    if (expected > 0 && Math.abs(expected - recorded) >= 100) {
      updatedOrdersCount++;
      return {
        ...order,
        totalDana: `Rp${expected.toLocaleString('id-ID')}`,
      };
    }
    return order;
  });

  if (updatedOrdersCount > 0) {
    onUpdateDonasiOrders?.(nextOrders);
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `donasi-total-sync-${Date.now()}`,
      recordTitle: `Sinkron Total Dana (${updatedOrdersCount} order)`,
      actionType: 'Ubah',
      field: 'totalDana',
      oldValue: 'Selisih terhadap rincian item',
      newValue: `${updatedOrdersCount} order diselaraskan`,
      alasan: 'Perbaikan selisih nominal transaksi D-DONASI (1-klik)',
      author,
    });
  }

  return { updatedOrdersCount };
}

export function executeOneClickAutoLinkDonasiMutasi(
  candidates: DonasiMutasiMatchCandidate[],
  mutasiItems: MutasiItem[],
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void,
  author = 'Admin Keuangan'
): { linkedCount: number } {
  if (candidates.length === 0) return { linkedCount: 0 };

  let linkedCount = 0;
  const candidateByMutasiId = new Map<string, DonasiMutasiMatchCandidate[]>();
  candidates.forEach((c) => {
    const arr = candidateByMutasiId.get(c.mutasi.id) || [];
    arr.push(c);
    candidateByMutasiId.set(c.mutasi.id, arr);
  });

  const nextMutasi = mutasiItems.map((m) => {
    const matches = candidateByMutasiId.get(m.id);
    if (!matches || matches.length === 0) return m;

    const existingLinks = m.linkedTransactions || [];
    const addedLinks: MutasiLinkedTransaction[] = [];

    matches.forEach((c) => {
      const alreadyLinked = existingLinks.some(
        (l) => l.orderId === c.order.id || norm(l.kode) === norm(c.order.orderNumber)
      );
      if (alreadyLinked) return;
      linkedCount++;
      addedLinks.push({
        id: `link-donasi-${c.order.id}-${Date.now()}`,
        sourceType: 'donasi',
        kode: c.order.orderNumber || c.order.id,
        orderId: c.order.id,
        dbCr: 'CR',
        nominalAkhir: c.orderNominal,
        keterangan: `Auto-taut D-DONASI: ${c.donorName}`,
      });
    });

    if (addedLinks.length === 0) return m;
    return {
      ...m,
      linkedTransactions: [...existingLinks, ...addedLinks],
    };
  });

  if (linkedCount > 0) {
    try {
      localStorage.setItem('mutasi_items_data_v1', JSON.stringify(nextMutasi));
    } catch {
      // ignore storage errors
    }
    onUpdateMutasiItems?.(nextMutasi);
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `donasi-mutasi-link-${Date.now()}`,
      recordTitle: `Auto-Taut Mutasi Kredit (${linkedCount} order)`,
      actionType: 'Ubah',
      field: 'Koneksi Kode Mutasi CR',
      oldValue: `${linkedCount} order lunas belum tertaut mutasi`,
      newValue: `${linkedCount} order tertaut mutasi CR`,
      alasan: 'Rekonsiliasi 1-klik Transaksi D-DONASI dengan Mutasi Kredit',
      author,
    });
  }

  return { linkedCount };
}

export function executeOneClickEnableOnlineViaKirimResi(
  viaList: ViaTransaksiDonasiItem[],
  onUpdateViaList?: (updated: ViaTransaksiDonasiItem[]) => void,
  author = 'Admin Donasi'
): { updatedCount: number } {
  let updatedCount = 0;
  const nextList = viaList.map((v) => {
    if (v.onlineOffline === 'Online' && !v.kirimResi) {
      updatedCount++;
      return { ...v, kirimResi: true };
    }
    return v;
  });

  if (updatedCount > 0) {
    onUpdateViaList?.(nextList);
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `via-donasi-resi-${Date.now()}`,
      recordTitle: `Aktifkan Kirim Resi Kanal Online (${updatedCount} via)`,
      actionType: 'Ubah',
      field: 'kirimResi',
      oldValue: 'Nonaktif pada kanal online',
      newValue: 'Checklist aktif',
      alasan: 'Standarisasi pengiriman bukti kwitansi kanal online (1-klik)',
      author,
    });
  }

  return { updatedCount };
}

export function executeOneClickMapMissingDonasiTemplates(
  gaps: DonasiProgramTemplateGap[],
  author = 'Admin Donasi'
): { mappedCount: number } {
  const validGaps = gaps.filter((g) => g.recommendedTemplate);
  if (validGaps.length === 0) return { mappedCount: 0 };

  const currentEvents = loadStoredItemDonasiEvents();
  const currentMappings = loadStoredTemplateMappings();
  let mappedCount = 0;

  const updatedMappings = [...currentMappings];
  const updatedEvents = currentEvents.map((evt) => {
    const gap = validGaps.find((g) => g.event.id === evt.id);
    if (!gap || !gap.recommendedTemplate) return evt;

    const tpl = gap.recommendedTemplate;
    mappedCount++;

    const mapIdx = updatedMappings.findIndex(
      (m) =>
        m.itemDonasiId === evt.id ||
        norm(m.proyekSapa) === norm(evt.proyekSapa || evt.subtitle)
    );
    if (mapIdx >= 0) {
      updatedMappings[mapIdx] = {
        ...updatedMappings[mapIdx],
        itemDonasiId: evt.id,
        itemDonasiName: evt.name,
        templatePMId: tpl.id,
        templatePMName: tpl.namaTemplate,
        updatedAt: 'Baru saja',
      };
    } else {
      updatedMappings.unshift({
        id: `map-${evt.id}-${Date.now()}`,
        proyekSapa: evt.proyekSapa || evt.subtitle || evt.name,
        itemDonasiId: evt.id,
        itemDonasiName: evt.name,
        templatePMId: tpl.id,
        templatePMName: tpl.namaTemplate,
        updatedAt: 'Baru saja',
      });
    }

    return {
      ...evt,
      tandaTerimaTemplateId: tpl.id,
      tandaTerimaTemplateName: tpl.namaTemplate,
    };
  });

  if (mappedCount > 0) {
    saveStoredTemplateMappings(updatedMappings);
    saveStoredItemDonasiEvents(updatedEvents);
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `donasi-tpl-map-${Date.now()}`,
      recordTitle: `Pemetaan Template Tanda Terima (${mappedCount} program)`,
      actionType: 'Ubah',
      field: 'Template PM Tanda Terima',
      oldValue: `${mappedCount} program belum terhubung`,
      newValue: `${mappedCount} program dipetakan otomatis`,
      alasan: 'Melengkapi pemetaan e-Tanda Terima Item D-DONASI (1-klik)',
      author,
    });
  }

  return { mappedCount };
}

export function executeOneClickAssignSubJenisDonasiPos(
  subJenisList: SubJenisItemDonasiItem[],
  posPemasukanList: PosPemasukanGroup[],
  onUpdateSubJenisList?: (updated: SubJenisItemDonasiItem[]) => void,
  author = 'Admin Donasi'
): { updatedCount: number } {
  const defaultPos = posPemasukanList[0]?.namaPosPemasukan || 'Pemasukan YPPLN';
  const penerbitanPos =
    posPemasukanList.find((p) => norm(p.namaPosPemasukan).includes('penerbitan'))
      ?.namaPosPemasukan || defaultPos;
  const opsPos =
    posPemasukanList.find((p) => norm(p.namaPosPemasukan).includes('operasional'))
      ?.namaPosPemasukan || defaultPos;

  let updatedCount = 0;
  const nextList = subJenisList.map((sj) => {
    if (sj.pos && sj.pos.trim() !== '' && sj.pos.trim() !== '-') return sj;
    const nm = norm(sj.namaSubJenis);
    const pickedPos =
      nm.includes('penerbitan') || nm.includes('buku')
        ? penerbitanPos
        : nm.includes('operasional')
        ? opsPos
        : defaultPos;
    updatedCount++;
    return { ...sj, pos: pickedPos };
  });

  if (updatedCount > 0) {
    saveSubJenisDonasiToStorage(nextList);
    onUpdateSubJenisList?.(nextList);
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `sub-jenis-donasi-pos-${Date.now()}`,
      recordTitle: `Lengkapi Pos Pemasukan Sub-Jenis (${updatedCount} baris)`,
      actionType: 'Ubah',
      field: 'Pos Pemasukan Sub-Jenis Donasi',
      oldValue: 'Kosong (-)',
      newValue: `${updatedCount} sub-jenis ditetapkan Pos`,
      alasan: 'Penetapan Pos Pemasukan pada master Sub-Jenis D-DONASI (1-klik)',
      author,
    });
  }

  return { updatedCount };
}

export function executeOneClickCloseOverdueDonasiEvents(
  overdueEvents: DonasiOverdueOngoingEvent[],
  author = 'Admin Donasi'
): { closedCount: number } {
  if (overdueEvents.length === 0) return { closedCount: 0 };

  const targetIds = new Set(overdueEvents.map((o) => o.event.id));
  const current = loadStoredItemDonasiEvents();
  let closedCount = 0;

  const updated = current.map((evt) => {
    if (targetIds.has(evt.id) && norm(evt.status) === 'ongoing') {
      closedCount++;
      return { ...evt, status: 'Berakhir' };
    }
    return evt;
  });

  if (closedCount > 0) {
    saveStoredItemDonasiEvents(updated);
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `item-donasi-close-${Date.now()}`,
      recordTitle: `Tutup Program D-DONASI Lewat Periode (${closedCount} item)`,
      actionType: 'Ubah',
      field: 'status',
      oldValue: 'Ongoing',
      newValue: 'Berakhir',
      alasan: 'Menutup program donasi yang melewati rentang tanggal aktif (1-klik)',
      author,
    });
  }

  return { closedCount };
}

export function executeOneClickFinalizeAndLinkAlokasi(
  issues: AlokasiIntegrityAudit[],
  salurOrders: SalurOrder[],
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void,
  salurProducts?: SalurProduct[],
  onUpdateSalurProducts?: (updated: SalurProduct[]) => void,
  author = 'Admin Penyaluran'
): { finalizedCount: number; createdSalurOrderCount: number } {
  const actionable = issues.filter(
    (i) => i.issues.includes('draft') || i.issues.includes('missing_salur_order')
  );
  if (actionable.length === 0) {
    return { finalizedCount: 0, createdSalurOrderCount: 0 };
  }

  const history = loadAlokasiDonasiSalurHistory();
  const nextSalurOrders = [...salurOrders];
  let nextProducts = salurProducts ? [...salurProducts] : undefined;
  let finalizedCount = 0;
  let createdSalurOrderCount = 0;

  const targetMap = new Map(actionable.map((a) => [a.record.id, a]));

  const updatedHistory: AlokasiDonasiSalurRecord[] = history.map((rec) => {
    const found = targetMap.get(rec.id);
    if (!found) return rec;

    finalizedCount++;
    let linkedOrder = nextSalurOrders.find(
      (o) =>
        (rec.salurOrderId && o.id === rec.salurOrderId) ||
        (rec.salurOrderNumber && norm(o.orderNumber) === norm(rec.salurOrderNumber))
    );

    if (!linkedOrder) {
      const seq = nextSalurOrders.length + 1;
      const gen = generateSalurOrderNumber(
        'DNS',
        rec.tanggal || '15 Nov 2021',
        seq
      );
      const mappedItems: SalurOrderItem[] = (rec.items || []).map((it, idx) => ({
        id: `salur-alk-${rec.id}-${idx}`,
        productId: it.productId,
        title: it.title,
        price: it.needDiscount
          ? Math.round(it.subtotal / Math.max(1, it.quantity))
          : it.price,
        quantity: it.quantity,
        coverKey: (it.coverKey as SalurOrderItem['coverKey']) || 'jalan-menuju',
      }));

      linkedOrder = {
        id: rec.salurOrderId || `order-salur-alk-${rec.id}-${Date.now()}`,
        orderNumber: rec.salurOrderNumber || gen.orderNumber,
        via: 'DNS',
        customerId: `D-DONASI: ${rec.itemDonasiName}`,
        customerCode: rec.penerima.nama,
        idPembeli: `Program Donasi: ${rec.itemDonasiName}`,
        idPenerima: rec.penerima.nama,
        date: rec.tanggal || '15 Nov 2021',
        paymentStatus: 'Paid',
        shippingStatus: 'Belum dikirim',
        statusBadges: ['Paid', 'Alokasi Donasi'],
        items: mappedItems,
        alamat: {
          recipientName: rec.penerima.nama || 'Penerima Alokasi',
          phone: rec.penerima.telepon || '-',
          street: rec.penerima.alamat || 'Alamat penerima',
          cityProvince: `${rec.penerima.kota ? `${rec.penerima.kota}, ` : ''}${
            rec.penerima.provinsi || 'Indonesia'
          }`,
          postalCode: rec.penerima.kodepos || '-',
        },
        ekspedisi: {
          name: rec.ongkir?.ekspedisi || 'TIKI ECO',
          noResi: '-',
          isShipped: false,
        },
        costBreakdown: {
          ongkir: `Rp${(rec.totalOngkir || 0).toLocaleString('id-ID')}`,
          donasi: `Rp${(rec.totalBukuNet || 0).toLocaleString('id-ID')}`,
          kodeUnik: `Diskon: Rp${(rec.totalPotongan || 0).toLocaleString('id-ID')}`,
        },
        totalDana: `Rp${(rec.grandTotal || 0).toLocaleString('id-ID')}`,
        keterangan: `Alokasi D-DONASI ${rec.alokasiNumber} · ${rec.itemDonasiName}`,
        proyekSapa:
          rec.proyekSapa || rec.itemDonasiSubtitle || rec.itemDonasiName,
      };

      nextSalurOrders.unshift(linkedOrder);
      createdSalurOrderCount++;

      if (nextProducts) {
        nextProducts = nextProducts.map((prod) => {
          const hit = (rec.items || []).find(
            (r) => r.productId === prod.id || norm(r.title) === norm(prod.title)
          );
          return hit
            ? { ...prod, stock: Math.max(0, prod.stock - hit.quantity) }
            : prod;
        });
      }
    }

    return {
      ...rec,
      status: 'Ditandai & Masuk Transaksi',
      salurOrderId: linkedOrder.id,
      salurOrderNumber: linkedOrder.orderNumber,
    };
  });

  if (finalizedCount > 0) {
    saveAlokasiDonasiSalurHistory(updatedHistory);
    if (createdSalurOrderCount > 0) {
      onUpdateSalurOrders?.(nextSalurOrders);
      if (nextProducts) onUpdateSalurProducts?.(nextProducts);
    }
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `alokasi-finalize-${Date.now()}`,
      recordTitle: `Finalisasi & Taut Order S-SALUR (${finalizedCount} alokasi)`,
      actionType: 'Ubah',
      field: 'Alokasi D-DONASI ke S-SALUR',
      oldValue: `${finalizedCount} draft/belum terhubung`,
      newValue: `${createdSalurOrderCount} order S-SALUR dibuat`,
      alasan:
        'Sinkronisasi realisasi penyaluran D-DONASI ke Transaksi S-SALUR (1-klik)',
      author,
    });
  }

  return { finalizedCount, createdSalurOrderCount };
}

export function executeOneClickSyncAlokasiRecipientIdentitas(
  issues: AlokasiIntegrityAudit[],
  identitasList: IdentitasItem[],
  author = 'Admin Penyaluran'
): { syncedCount: number } {
  const history = loadAlokasiDonasiSalurHistory();
  let syncedCount = 0;

  const updated = history.map((rec) => {
    const gap = issues.find((i) => i.record.id === rec.id);
    if (!gap || !gap.issues.includes('incomplete_recipient')) return rec;

    const matched =
      gap.matchedIdentitas ||
      identitasList.find(
        (idIt) =>
          (rec.penerima.nama &&
            norm(rec.penerima.nama).includes(norm(idIt.namaLengkap))) ||
          (idIt.codeId && idIt.codeId === rec.penerima.identitasId)
      );

    if (!matched) return rec;
    const primaryAlamat =
      matched.alamatList?.find((a) => a.isPrimary) ||
      matched.alamatList?.[0] ||
      matched.tempatTinggal?.alamat ||
      matched.ktp?.alamatKtp;
    syncedCount++;
    return {
      ...rec,
      penerima: {
        ...rec.penerima,
        identitasId: rec.penerima.identitasId || matched.codeId || matched.id,
        telepon:
          rec.penerima.telepon && rec.penerima.telepon.replace(/\D/g, '').length >= 8
            ? rec.penerima.telepon
            : matched.nomorHandPhone || primaryAlamat?.nomorHp || rec.penerima.telepon,
        alamat: rec.penerima.alamat?.trim()
          ? rec.penerima.alamat
          : primaryAlamat?.alamat || rec.penerima.alamat,
        kota: rec.penerima.kota?.trim()
          ? rec.penerima.kota
          : matched.kota ||
            primaryAlamat?.kotaKabupaten ||
            primaryAlamat?.kota ||
            rec.penerima.kota,
        provinsi: rec.penerima.provinsi?.trim()
          ? rec.penerima.provinsi
          : matched.provinsi || primaryAlamat?.provinsi || rec.penerima.provinsi,
        kodepos: rec.penerima.kodepos?.trim()
          ? rec.penerima.kodepos
          : primaryAlamat?.kodePos || rec.penerima.kodepos,
      },
    };
  });

  if (syncedCount > 0) {
    saveAlokasiDonasiSalurHistory(updated);
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `alokasi-identitas-${Date.now()}`,
      recordTitle: `Lengkapi Identitas Penerima Alokasi (${syncedCount} riwayat)`,
      actionType: 'Ubah',
      field: 'penerima',
      oldValue: 'Data penerima alokasi tidak lengkap',
      newValue: `${syncedCount} penerima disinkronkan dari Identitas`,
      alasan: 'Pelengkapan kontak & ID penerima penyaluran barang (1-klik)',
      author,
    });
  }

  return { syncedCount };
}

export function executeOneClickCleanPelimpahanDuplicatesAndBadges(
  donasiOrders: DonasiOrder[],
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void,
  author = 'Admin Seremoni'
): { cleanedOrdersCount: number; cleanedReportGroupsCount: number } {
  let cleanedOrdersCount = 0;

  const nextOrders = donasiOrders.map((order) => {
    const rawNames =
      Array.isArray(order.pelimpahanJasa?.allNames) &&
      order.pelimpahanJasa.allNames.length > 0
        ? order.pelimpahanJasa.allNames
        : order.pelimpahanJasa?.name
        ? [order.pelimpahanJasa.name]
        : [];

    const deduped: string[] = [];
    const seen = new Set<string>();
    rawNames.forEach((n) => {
      const clean = n.replace(/\s+/g, ' ').trim();
      if (!clean) return;
      if (!seen.has(norm(clean))) {
        seen.add(norm(clean));
        deduped.push(clean);
      }
    });

    const extraCount = Math.max(0, deduped.length - 1);
    const hasSent = (order.pelimpahanJasa?.badges || []).some((b) =>
      norm(b).includes('sudah dikirim')
    );
    const expectedBadges = [
      hasSent ? 'Sudah Dikirim' : 'Belum Dikirim',
      ...(extraCount > 0 ? [`+ ${extraCount} Nama`] : []),
    ];

    const namesChanged =
      deduped.length !== rawNames.length ||
      deduped.some((n, i) => n !== rawNames[i]);
    const badgesChanged =
      expectedBadges.join('|') !== (order.pelimpahanJasa?.badges || []).join('|');

    if (namesChanged || badgesChanged) {
      cleanedOrdersCount++;
      return {
        ...order,
        pelimpahanJasa: {
          ...order.pelimpahanJasa,
          name: deduped[0] || order.pelimpahanJasa?.name || '',
          allNames: deduped,
          badges: expectedBadges,
        },
      };
    }
    return order;
  });

  if (cleanedOrdersCount > 0) {
    onUpdateDonasiOrders?.(nextOrders);
  }

  const baseReport = loadStoredPelimpahanItemsSafe();
  let cleanedReportGroupsCount = 0;
  const cleanedReport = baseReport.map((grp) => {
    let groupChanged = false;
    const dedupedDonaturs = grp.donaturs.map((d) => {
      const seen = new Set<string>();
      const nextNames: string[] = [];
      (d.names || []).forEach((n) => {
        const clean = n.replace(/\s+/g, ' ').trim();
        if (clean && !seen.has(norm(clean))) {
          seen.add(norm(clean));
          nextNames.push(clean);
        } else {
          groupChanged = true;
        }
      });
      return { ...d, names: nextNames };
    });

    if (groupChanged) cleanedReportGroupsCount++;
    return { ...grp, donaturs: dedupedDonaturs };
  });

  try {
    localStorage.setItem(
      PELIMPAHAN_JASA_STORAGE_KEY,
      JSON.stringify(cleanedReport)
    );
  } catch {
    // ignore storage error
  }

  if (cleanedOrdersCount > 0 || cleanedReportGroupsCount > 0) {
    emitDonasiAllocationAuditUpdated();
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `pelimpahan-clean-${Date.now()}`,
      recordTitle: `Rapikan Nama & Badge Pelimpahan (${cleanedOrdersCount} order)`,
      actionType: 'Ubah',
      field: 'Pelimpahan Jasa & Daftar Nama',
      oldValue: 'Duplikat / badge nama tidak selaras',
      newValue: `${cleanedOrdersCount} order & ${cleanedReportGroupsCount} grup dirapikan`,
      alasan:
        'Pembersihan duplikasi nama & sinkronisasi badge Pelimpahan Jasa (1-klik)',
      author,
    });
  }

  return { cleanedOrdersCount, cleanedReportGroupsCount };
}

export function executeOneClickReconcilePelimpahanCarousel(
  donasiOrders: DonasiOrder[],
  author = 'Admin Seremoni'
): { updatedCardsCount: number } {
  const baseReport = loadStoredPelimpahanItemsSafe();
  const synced = syncPelimpahanJasaWithOrders(baseReport, donasiOrders);
  const cards = loadCarouselStats().filter(
    (c) => !isForbiddenCarouselCard(c.title)
  );

  let updatedCardsCount = 0;
  const nextCards = cards.map((card) => {
    const grp = synced.find(
      (g) => g.id === card.linkedItemId || norm(g.name) === norm(card.title)
    );
    if (!grp) return card;

    const uniqueNames = new Set<string>();
    grp.donaturs.forEach((d) =>
      d.names.forEach((n) => {
        if (n.trim()) uniqueNames.add(n.trim());
      })
    );
    if (grp.nameDownloadDates) {
      Object.keys(grp.nameDownloadDates).forEach((k) => {
        if (k.trim()) uniqueNames.add(k.trim());
      });
    }

    let downloaded = 0;
    let pending = 0;
    uniqueNames.forEach((nm) => {
      if (grp.nameDownloadDates?.[nm]) downloaded++;
      else pending++;
    });

    if (
      card.jumlahDownloaded !== downloaded ||
      card.jumlahBelumDownload !== pending
    ) {
      updatedCardsCount++;
      return {
        ...card,
        jumlahDownloaded: downloaded,
        jumlahBelumDownload: pending,
      };
    }
    return card;
  });

  const updatedReport = synced.map((grp) => {
    const uniqueNames = new Set<string>();
    grp.donaturs.forEach((d) =>
      d.names.forEach((n) => {
        if (n.trim()) uniqueNames.add(n.trim());
      })
    );
    if (grp.nameDownloadDates) {
      Object.keys(grp.nameDownloadDates).forEach((k) => {
        if (k.trim()) uniqueNames.add(k.trim());
      });
    }
    const pending = Array.from(uniqueNames).filter(
      (nm) => !grp.nameDownloadDates?.[nm]
    ).length;
    return {
      ...grp,
      totalNamaCount: uniqueNames.size,
      subtextNamaCount: pending > 0 ? `(+${pending} Nama)` : '',
    };
  });

  try {
    localStorage.setItem(
      PELIMPAHAN_JASA_STORAGE_KEY,
      JSON.stringify(updatedReport)
    );
  } catch {
    // ignore storage error
  }
  saveCarouselStats(nextCards);
  emitDonasiAllocationAuditUpdated();

  if (updatedCardsCount > 0) {
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: `pelimpahan-carousel-sync-${Date.now()}`,
      recordTitle: `Rekonsiliasi Statistik Report Seremoni (${updatedCardsCount} kartu)`,
      actionType: 'Ubah',
      field: 'CarouselStatCard & PelimpahanJasaItemSummary',
      oldValue: 'Selisih hitung unduhan vs daftar nama',
      newValue: `${updatedCardsCount} kartu disinkronkan`,
      alasan: 'Menyelaraskan counter kartu Report Pelimpahan Jasa (1-klik)',
      author,
    });
  }

  return { updatedCardsCount };
}
