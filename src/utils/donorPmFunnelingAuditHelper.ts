import { DonasiOrder } from '../donasiData';
import {
  PELIMPAHAN_JASA_STORAGE_KEY,
  INITIAL_PELIMPAHAN_JASA_ITEMS,
  PelimpahanJasaItemSummary,
  syncPelimpahanJasaWithOrders,
  loadCarouselStats,
  saveCarouselStats,
} from '../reportPelimpahanJasaData';
import {
  ListPMItem,
  ListPMDetailRow,
  TemplatePMItem,
  OrganisasiItem,
  DharmaPatronRutinItem,
} from '../types';
import { IdentitasItem } from '../identitasData';
import { SalurOrder } from '../salurData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  getEffectiveStatusBisaPM,
  isTanggalMulaiPMDue,
  saveListPM,
} from '../listPMData';
import {
  findMatchingTransaction,
  MatchedTransactionInfo,
  parseDateFlexible,
} from './pmTransactionChecker';
import {
  AutoInputSalurRule,
  loadAutoInputSalurRules,
  loadAutoInputSalurLogs,
  saveAutoInputSalurLogs,
  executeAutoInputSalurRules,
  isViaMatched,
  formatIndonesianDate,
} from '../autoInputSalurRulesData';
import {
  FunnelingGroupCard,
  FunnelingMemberItem,
  JenisGroupFunnelingItem,
  INITIAL_JENIS_GROUP_FUNNELING,
  loadFunnelingGroups,
  loadFunnelingMembers,
  loadJenisGroupFunneling,
  saveFunnelingGroups,
  saveFunnelingMembers,
} from '../funnelingData';
import { INITIAL_ITEM_DONASI_EVENTS, ItemDonasiEvent } from '../itemDonasiData';
import {
  AlokasiDonasiSalurRecord,
  loadAlokasiDonasiSalurHistory,
} from '../alokasiDonasiSalurData';

export const DONOR_PM_FUNNELING_UPDATED_EVENT = 'sapa_donor_pm_funneling_updated';

export function dispatchDonorPmFunnelingUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(DONOR_PM_FUNNELING_UPDATED_EVENT));
    window.dispatchEvent(new Event('pelimpahan_jasa_updated'));
  }
}

export interface PelimpahanPendingAuditItem {
  id: string;
  order: DonasiOrder;
  donorName: string;
  donorCode: string;
  programTitle: string;
  nominal: number;
  names: string[];
  pelimpahanSent: boolean;
  reportSyncedAndDownloaded: boolean;
  kwitansiWaSent: boolean;
  issueLabels: string[];
}

export interface PmDueActivationAuditItem {
  id: string;
  item: ListPMItem;
  recipientCount: number;
  tanggalMulaiPM: string;
}

export interface PmConversionUpgradeItem {
  id: string;
  pmItem: ListPMItem;
  row: ListPMDetailRow;
  matchedTransaction: MatchedTransactionInfo;
}

export interface AutoInputSalurBacklogItem {
  id: string;
  order: SalurOrder;
  noResi: string;
  recipientName: string;
  matchedRules: AutoInputSalurRule[];
}

export interface FunnelingIntegrityIssueItem {
  id: string;
  issueType: 'blacklist' | 'duplicate_unique' | 'missing_phone';
  severity: 'kritis' | 'tinjau';
  memberName: string;
  codeId: string;
  identitasId?: string;
  groupNames: string[];
  memberId?: string;
  reason: string;
}

export interface UnfunnelledDonorCandidate {
  id: string;
  identitasId?: string;
  codeId: string;
  nama: string;
  namaPanggilan: string;
  sourceLabel: 'D-DONASI Lunas' | 'Dharma Patron Aktif';
  totalNominal: number;
  orderCount: number;
  nomorHp?: string;
  targetGroupName: string;
}

export interface AllocationIdleProgramItem {
  eventId: string;
  eventName: string;
  collectedNominal: number;
  allocatedNominal: number;
  idleNominal: number;
  allocationRatePct: number;
  draftAllocationCount: number;
}

export interface DonorPmFunnelingAuditDigest {
  pelimpahanPendingItems: PelimpahanPendingAuditItem[];
  pelimpahanNotSentCount: number;
  kwitansiWaPendingCount: number;
  undownloadedReportNamesCount: number;
  overdueUnpaidDonasiCount: number;
  pmDueActivationItems: PmDueActivationAuditItem[];
  pmConversionUpgrades: PmConversionUpgradeItem[];
  autoInputSalurBacklog: AutoInputSalurBacklogItem[];
  funnelingIntegrityIssues: FunnelingIntegrityIssueItem[];
  funnelingBlacklistCount: number;
  funnelingDuplicateCount: number;
  unfunnelledDonorCandidates: UnfunnelledDonorCandidate[];
  allocationIdlePrograms: AllocationIdleProgramItem[];
  totalIdleAllocationNominal: number;
  totalPelimpahanIssues: number;
  totalPmIssues: number;
  totalFunnelingIssues: number;
  totalAllIssues: number;
}

function norm(val?: string): string {
  return (val || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function parseNominalRp(val?: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const digits = String(val).replace(/[^\d]/g, '');
  const n = parseInt(digits, 10);
  return Number.isFinite(n) ? n : 0;
}

export function isOrderPaid(order: DonasiOrder): boolean {
  const badges = order.statusBadges || [];
  if (badges.some((b) => norm(b).includes('belum bayar'))) return false;
  if (badges.some((b) => norm(b).includes('paid') || norm(b).includes('lunas'))) return true;
  return Array.isArray(order.sayPaidData) && order.sayPaidData.length > 0;
}

export function extractOrderPelimpahanNames(order: DonasiOrder): string[] {
  const names: string[] = [];
  if (Array.isArray(order.pelimpahanJasa?.allNames) && order.pelimpahanJasa.allNames.length > 0) {
    order.pelimpahanJasa.allNames.forEach((n) => {
      if (n && n.trim() && !names.includes(n.trim())) names.push(n.trim());
    });
  } else if (order.pelimpahanJasa?.name && order.pelimpahanJasa.name.trim()) {
    names.push(order.pelimpahanJasa.name.trim());
  }
  return names;
}

export function loadStoredPelimpahanItems(): PelimpahanJasaItemSummary[] {
  try {
    const raw = localStorage.getItem(PELIMPAHAN_JASA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Gagal membaca penyimpanan Pelimpahan Jasa:', e);
  }
  return INITIAL_PELIMPAHAN_JASA_ITEMS;
}

export interface BuildDonorPmFunnelingDigestParams {
  donasiOrders?: DonasiOrder[];
  listPMItems?: ListPMItem[];
  salurOrders?: SalurOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  dharmaPatronList?: DharmaPatronRutinItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  jenisGroupList?: JenisGroupFunnelingItem[];
  itemDonasiEvents?: ItemDonasiEvent[];
  alokasiHistory?: AlokasiDonasiSalurRecord[];
  pelimpahanReportItems?: PelimpahanJasaItemSummary[];
}

export function buildDonorPmFunnelingAuditDigest(
  params: BuildDonorPmFunnelingDigestParams
): DonorPmFunnelingAuditDigest {
  const {
    donasiOrders = [],
    listPMItems = [],
    salurOrders = [],
    transaksiAjarList = [],
    dharmaPatronList = [],
    identitasList = [],
    organisasiList = [],
    jenisGroupList,
    itemDonasiEvents = INITIAL_ITEM_DONASI_EVENTS,
    alokasiHistory,
    pelimpahanReportItems,
  } = params;

  // 1. D-DONASI Pelimpahan Jasa & E-Kwitansi Audit
  const baseReport = pelimpahanReportItems || loadStoredPelimpahanItems();
  const syncedReport = syncPelimpahanJasaWithOrders(baseReport, donasiOrders);

  const undownloadedNameSet = new Set<string>();
  let undownloadedReportNamesCount = 0;
  syncedReport.forEach((grp) => {
    const dates = grp.nameDownloadDates || {};
    Object.entries(dates).forEach(([nameKey, dt]) => {
      if (!dt) {
        undownloadedNameSet.add(norm(nameKey));
        undownloadedReportNamesCount++;
      }
    });
  });

  const carouselCards = loadCarouselStats();
  const carouselPendingCount = carouselCards.reduce(
    (s, c) => s + (c.jumlahBelumDownload || 0),
    0
  );
  undownloadedReportNamesCount = Math.max(undownloadedReportNamesCount, carouselPendingCount);

  const pelimpahanPendingItems: PelimpahanPendingAuditItem[] = [];
  let pelimpahanNotSentCount = 0;
  let kwitansiWaPendingCount = 0;
  let overdueUnpaidDonasiCount = 0;

  donasiOrders.forEach((order) => {
    const paid = isOrderPaid(order);
    if (!paid) {
      const orderDate = parseDateFlexible(order.date);
      const refNow = new Date();
      if (orderDate) {
        const diffDays = Math.floor(
          (refNow.getTime() - orderDate.getTime()) / (24 * 60 * 60 * 1000)
        );
        if (diffDays > 2) overdueUnpaidDonasiCount++;
      }
      return;
    }

    const badges = order.pelimpahanJasa?.badges || [];
    const pelimpahanSent = badges.some((b) => norm(b).includes('sudah dikirim'));
    const names = extractOrderPelimpahanNames(order);
    const hasPendingUndownloaded =
      names.length > 0 && names.some((n) => undownloadedNameSet.has(norm(n)));
    const reportSyncedAndDownloaded = names.length > 0 && !hasPendingUndownloaded;
    const kwitansiWaSent = Boolean(order.lastWhatsappSentAt);

    const issueLabels: string[] = [];
    if (!pelimpahanSent) {
      pelimpahanNotSentCount++;
      issueLabels.push('Pelimpahan belum dikirim');
    }
    if (names.length === 0) {
      issueLabels.push('Daftar nama pelimpahan kosong');
    } else if (hasPendingUndownloaded) {
      issueLabels.push('Belum diunduh di Report Seremoni');
    }
    if (!kwitansiWaSent) {
      kwitansiWaPendingCount++;
      issueLabels.push('E-Kwitansi WA belum dikirim');
    }

    if (issueLabels.length > 0) {
      const codeMatch = order.customerId.match(/^\d+/)?.[0] || '-';
      const donorName =
        order.namaDonatur?.name || order.customerId.replace(/^\d+\s*/, '').trim() || 'Donatur';
      const programTitle =
        order.items?.[0]?.name || order.keterangan?.title || 'Program D-DONASI';

      pelimpahanPendingItems.push({
        id: order.id,
        order,
        donorName,
        donorCode: codeMatch,
        programTitle,
        nominal: parseNominalRp(order.totalDana),
        names,
        pelimpahanSent,
        reportSyncedAndDownloaded,
        kwitansiWaSent,
        issueLabels,
      });
    }
  });

  // 2. List PM Audit (Due Activations, 7-day Conversions, Auto-Input S-SALUR Backlog)
  const pmDueActivationItems: PmDueActivationAuditItem[] = [];
  const pmConversionUpgrades: PmConversionUpgradeItem[] = [];

  listPMItems.forEach((pm) => {
    const rawStatus = pm.statusBisaPM || 'sudah';
    const effective = getEffectiveStatusBisaPM(pm);

    // Explicitly marked 'belum' even though its start date is due
    if (rawStatus === 'belum' && isTanggalMulaiPMDue(pm.tanggalMulaiPM)) {
      const recCount =
        pm.detailRows?.length || pm.recipients?.length || pm.targetCount || 1;
      pmDueActivationItems.push({
        id: `due-${pm.id}`,
        item: pm,
        recipientCount: recCount,
        tanggalMulaiPM: pm.tanggalMulaiPM || pm.deadline || '-',
      });
    }

    // Conversion check within 7 days for non-done_teal rows
    const rows = pm.detailRows || [];
    rows.forEach((row) => {
      if (row.status === 'done_teal' || row.status === 'menolak') return;
      if (effective === 'belum' && rawStatus === 'belum') return;

      const evalRow: ListPMDetailRow = {
        ...row,
        sentAt: row.sentAt || pm.tanggalMulaiPM || row.deadline,
      };
      const matched = findMatchingTransaction(
        evalRow,
        salurOrders,
        transaksiAjarList,
        donasiOrders
      );
      if (matched) {
        pmConversionUpgrades.push({
          id: `conv-${pm.id}-${row.id}`,
          pmItem: pm,
          row,
          matchedTransaction: matched,
        });
      }
    });
  });

  // Auto-Input S-SALUR backlog
  const autoRules = loadAutoInputSalurRules().filter(
    (r) => r.aktif && r.triggerEvent === 'input_no_resi'
  );
  const autoLogs = loadAutoInputSalurLogs();
  const loggedKeys = new Set(
    autoLogs.map((l) => `${norm(l.orderNumber)}::${norm(l.noResi)}`)
  );
  const pmLoggedResiTexts = new Set(
    listPMItems
      .flatMap((pm) => (pm.detailRows || []).map((r) => norm(r.itemSubtitle)))
      .filter(Boolean)
  );

  const autoInputSalurBacklog: AutoInputSalurBacklogItem[] = [];
  if (autoRules.length > 0) {
    salurOrders.forEach((order) => {
      const noResi = (order.ekspedisi?.noResi || '').trim();
      if (!noResi || noResi === '-') return;

      const logKey = `${norm(order.orderNumber)}::${norm(noResi)}`;
      if (loggedKeys.has(logKey)) return;

      // Check if noResi already embedded inside any ListPM detailRow subtitle
      const nResi = norm(noResi);
      const alreadyInPm = Array.from(pmLoggedResiTexts).some((sub) => sub.includes(nResi));
      if (alreadyInPm) return;

      const matchedRules = autoRules.filter((rule) => isViaMatched(order, rule));
      if (matchedRules.length === 0) return;

      autoInputSalurBacklog.push({
        id: `auto-salur-${order.id}`,
        order,
        noResi,
        recipientName:
          order.alamat?.recipientName || order.customerId || 'Penerima S-SALUR',
        matchedRules,
      });
    });
  }

  // 3. Funneling Hygiene & Unfunnelled Paid Donors Audit
  const funnelingMembers = loadFunnelingMembers();
  const funnelingGroups = loadFunnelingGroups();
  const activeJenisList = (
    jenisGroupList && jenisGroupList.length > 0
      ? jenisGroupList
      : loadJenisGroupFunneling() || INITIAL_JENIS_GROUP_FUNNELING
  ).filter((j) => j.aktif !== false);

  const uniqueJenisNames = new Set(
    activeJenisList.filter((j) => j.uniqueId).map((j) => norm(j.namaJenisGroup))
  );

  const identitasById = new Map<string, IdentitasItem>();
  const identitasByCode = new Map<string, IdentitasItem>();
  const identitasByName = new Map<string, IdentitasItem>();
  identitasList.forEach((idItem) => {
    identitasById.set(idItem.id, idItem);
    if (idItem.codeId) identitasByCode.set(norm(idItem.codeId), idItem);
    if (idItem.namaLengkap) identitasByName.set(norm(idItem.namaLengkap), idItem);
  });

  const blacklistedOrgNames = new Set(
    organisasiList
      .filter((o) => norm(o.status) === 'blacklist')
      .map((o) => norm(o.namaOrg))
  );

  const funnelingIntegrityIssues: FunnelingIntegrityIssueItem[] = [];
  const codeOccurrencesInUnique = new Map<string, FunnelingMemberItem[]>();

  funnelingMembers.forEach((member) => {
    const matchedIdentitas =
      (member.identitasId ? identitasById.get(member.identitasId) : undefined) ||
      identitasByCode.get(norm(member.codeId)) ||
      identitasByName.get(norm(member.nama));

    const groupsJoined =
      member.groupNames && member.groupNames.length > 0
        ? member.groupNames
        : [
            ...(member.groupA ? ['Group A'] : []),
            ...(member.groupB ? ['Group B'] : []),
          ];

    const isBlacklisted =
      norm(matchedIdentitas?.status) === 'blacklist' ||
      blacklistedOrgNames.has(norm(member.nama));

    if (isBlacklisted) {
      funnelingIntegrityIssues.push({
        id: `bl-${member.id}`,
        issueType: 'blacklist',
        severity: 'kritis',
        memberName: member.nama,
        codeId: member.codeId,
        identitasId: matchedIdentitas?.id || member.identitasId,
        groupNames: groupsJoined,
        memberId: member.id,
        reason: 'Entitas berstatus Blacklist masih aktif di Group Funneling (risiko terkirim jarkom)',
      });
    } else if (
      matchedIdentitas &&
      (!matchedIdentitas.nomorHandPhone ||
        matchedIdentitas.nomorHandPhone.replace(/\D/g, '').length < 8)
    ) {
      funnelingIntegrityIssues.push({
        id: `noph-${member.id}`,
        issueType: 'missing_phone',
        severity: 'tinjau',
        memberName: member.nama,
        codeId: member.codeId,
        identitasId: matchedIdentitas.id,
        groupNames: groupsJoined,
        memberId: member.id,
        reason: 'Nomor WhatsApp/HP di Identitas kosong atau kurang dari 8 digit',
      });
    }

    const memberJenis = norm(member.jenisGroup || member.category || 'Funneling Donasi');
    if (uniqueJenisNames.has(memberJenis) && member.codeId) {
      const key = `${memberJenis}::${norm(member.codeId)}`;
      const arr = codeOccurrencesInUnique.get(key) || [];
      arr.push(member);
      codeOccurrencesInUnique.set(key, arr);
    }
  });

  codeOccurrencesInUnique.forEach((arr) => {
    if (arr.length <= 1) return;
    arr.slice(1).forEach((dup) => {
      funnelingIntegrityIssues.push({
        id: `dup-${dup.id}`,
        issueType: 'duplicate_unique',
        severity: 'kritis',
        memberName: dup.nama,
        codeId: dup.codeId,
        identitasId: dup.identitasId,
        groupNames: dup.groupNames || [],
        memberId: dup.id,
        reason: `Duplikat Code ID "${dup.codeId}" pada jenis group dengan aturan Unique ID aktif`,
      });
    });
  });

  funnelingGroups.forEach((grp) => {
    if (grp.aktif === false || !Array.isArray(grp.identitasIds)) return;
    grp.identitasIds.forEach((idRef) => {
      const idObj = identitasById.get(idRef);
      if (idObj && norm(idObj.status) === 'blacklist') {
        const alreadyLogged = funnelingIntegrityIssues.some(
          (i) => i.issueType === 'blacklist' && i.identitasId === idObj.id
        );
        if (!alreadyLogged) {
          funnelingIntegrityIssues.push({
            id: `bl-grp-${grp.id}-${idObj.id}`,
            issueType: 'blacklist',
            severity: 'kritis',
            memberName: idObj.namaLengkap,
            codeId: idObj.codeId || '-',
            identitasId: idObj.id,
            groupNames: [grp.name],
            reason: `Entitas Blacklist tercantum dalam kartu ${grp.name}`,
          });
        }
      }
    });
  });

  const funnelingBlacklistCount = funnelingIntegrityIssues.filter(
    (i) => i.issueType === 'blacklist'
  ).length;
  const funnelingDuplicateCount = funnelingIntegrityIssues.filter(
    (i) => i.issueType === 'duplicate_unique'
  ).length;

  // Unfunnelled Paid Donors & Active Patrons
  const existingFunnelRefs = new Set<string>();
  funnelingMembers.forEach((m) => {
    if (m.codeId) existingFunnelRefs.add(norm(m.codeId));
    if (m.identitasId) existingFunnelRefs.add(m.identitasId);
    if (m.nama) existingFunnelRefs.add(norm(m.nama));
  });
  funnelingGroups.forEach((g) => {
    (g.identitasIds || []).forEach((idRef) => existingFunnelRefs.add(idRef));
  });

  const targetDonasiGroup =
    funnelingGroups.find(
      (g) => g.aktif !== false && norm(g.jenisGroup).includes('donasi')
    )?.name || 'Group A';

  const unfunnelledMap = new Map<string, UnfunnelledDonorCandidate>();

  donasiOrders.forEach((order) => {
    if (!isOrderPaid(order)) return;
    const codeMatch = order.customerId.match(/^\d+/)?.[0] || '';
    const rawName =
      order.namaDonatur?.name || order.customerId.replace(/^\d+\s*/, '').trim() || 'Donatur';
    const matchedId =
      (codeMatch ? identitasByCode.get(norm(codeMatch)) : undefined) ||
      identitasByName.get(norm(rawName));

    if (matchedId && norm(matchedId.status) === 'blacklist') return;

    const alreadyInFunnel =
      (codeMatch && existingFunnelRefs.has(norm(codeMatch))) ||
      (matchedId && existingFunnelRefs.has(matchedId.id)) ||
      existingFunnelRefs.has(norm(rawName));

    if (alreadyInFunnel) return;

    const key = norm(codeMatch || rawName);
    const prev = unfunnelledMap.get(key);
    const nom = parseNominalRp(order.totalDana);
    if (prev) {
      prev.totalNominal += nom;
      prev.orderCount += 1;
    } else {
      unfunnelledMap.set(key, {
        id: `unfun-don-${key}`,
        identitasId: matchedId?.id,
        codeId: codeMatch || matchedId?.codeId || '-',
        nama: matchedId?.namaLengkap || rawName,
        namaPanggilan: matchedId?.namaPanggilan || rawName.split(' ')[0] || rawName,
        sourceLabel: 'D-DONASI Lunas',
        totalNominal: nom,
        orderCount: 1,
        nomorHp: matchedId?.nomorHandPhone,
        targetGroupName: targetDonasiGroup,
      });
    }
  });

  dharmaPatronList.forEach((patron) => {
    if (patron.statusAktif === 'Tidak Aktif') return;
    const matchedId =
      (patron.identitasId ? identitasById.get(patron.identitasId) : undefined) ||
      identitasByCode.get(norm(patron.noDonatur)) ||
      identitasByName.get(norm(patron.namaDonatur));

    if (matchedId && norm(matchedId.status) === 'blacklist') return;

    const alreadyInFunnel =
      existingFunnelRefs.has(norm(patron.noDonatur)) ||
      (matchedId && existingFunnelRefs.has(matchedId.id)) ||
      existingFunnelRefs.has(norm(patron.namaDonatur));

    if (alreadyInFunnel) return;

    const key = norm(patron.noDonatur || patron.namaDonatur);
    if (!unfunnelledMap.has(key)) {
      unfunnelledMap.set(key, {
        id: `unfun-pat-${patron.id}`,
        identitasId: matchedId?.id || patron.identitasId,
        codeId: patron.noDonatur || '-',
        nama: patron.namaDonatur,
        namaPanggilan: patron.panggilan || patron.namaPendek || patron.namaDonatur,
        sourceLabel: 'Dharma Patron Aktif',
        totalNominal: patron.donasiPerbulan || 0,
        orderCount: 1,
        nomorHp: patron.nomorHp || matchedId?.nomorHandPhone,
        targetGroupName: targetDonasiGroup,
      });
    }
  });

  const unfunnelledDonorCandidates = Array.from(unfunnelledMap.values()).sort(
    (a, b) => b.totalNominal - a.totalNominal
  );

  // 4. Alokasi Dana D-DONASI -> S-SALUR Idle Funds
  const alokasiList = alokasiHistory || loadAlokasiDonasiSalurHistory();
  const allocationIdlePrograms: AllocationIdleProgramItem[] = [];

  itemDonasiEvents.forEach((ev) => {
    const evLower = norm(ev.name);
    const matchingOrders = donasiOrders.filter((o) => {
      if (!isOrderPaid(o)) return false;
      const text = norm(
        `${o.keterangan?.title || ''} ${o.keterangan?.subtitle || ''} ${(o.items || [])
          .map((i) => i.name)
          .join(' ')}`
      );
      if (evLower.includes('kathina')) return text.includes('kathina');
      if (evLower.includes('patron') && evLower.includes('rutin')) return text.includes('patron rutin');
      if (evLower.includes('empat segel')) return text.includes('empat segel') || text.includes('non-rutin');
      return text.includes(evLower);
    });

    const collectedFromOrders = matchingOrders.reduce(
      (sum, o) => sum + parseNominalRp(o.totalDana),
      0
    );
    const baselinePool =
      ev.id === 'item-donasi-1'
        ? 25000000
        : ev.id === 'item-donasi-2'
        ? 18500000
        : 0;
    const collectedNominal = Math.max(collectedFromOrders, baselinePool);
    if (collectedNominal <= 0) return;

    const matchingAlokasi = alokasiList.filter(
      (a) => a.itemDonasiId === ev.id || norm(a.itemDonasiName) === evLower
    );
    const confirmedAllocated = matchingAlokasi
      .filter((a) => a.status !== 'Draft')
      .reduce((s, a) => s + (a.grandTotal || 0), 0);
    const draftAllocationCount = matchingAlokasi.filter((a) => a.status === 'Draft').length;
    const idleNominal = Math.max(0, collectedNominal - confirmedAllocated);
    const allocationRatePct =
      collectedNominal > 0
        ? Math.min(100, Math.round((confirmedAllocated / collectedNominal) * 100))
        : 0;

    if (idleNominal > 0 || draftAllocationCount > 0) {
      allocationIdlePrograms.push({
        eventId: ev.id,
        eventName: ev.name,
        collectedNominal,
        allocatedNominal: confirmedAllocated,
        idleNominal,
        allocationRatePct,
        draftAllocationCount,
      });
    }
  });

  const totalIdleAllocationNominal = allocationIdlePrograms.reduce(
    (s, p) => s + p.idleNominal,
    0
  );

  const totalPelimpahanIssues = pelimpahanPendingItems.length;
  const totalPmIssues =
    pmDueActivationItems.length + pmConversionUpgrades.length + autoInputSalurBacklog.length;
  const totalFunnelingIssues =
    funnelingIntegrityIssues.length + unfunnelledDonorCandidates.length;

  return {
    pelimpahanPendingItems,
    pelimpahanNotSentCount,
    kwitansiWaPendingCount,
    undownloadedReportNamesCount,
    overdueUnpaidDonasiCount,
    pmDueActivationItems,
    pmConversionUpgrades,
    autoInputSalurBacklog,
    funnelingIntegrityIssues,
    funnelingBlacklistCount,
    funnelingDuplicateCount,
    unfunnelledDonorCandidates,
    allocationIdlePrograms,
    totalIdleAllocationNominal,
    totalPelimpahanIssues,
    totalPmIssues,
    totalFunnelingIssues,
    totalAllIssues: totalPelimpahanIssues + totalPmIssues + totalFunnelingIssues,
  };
}

/**
 * 1-Klik: Sinkronkan seluruh nama pelimpahan jasa dari order D-DONASI Paid,
 * tandai tanggal unduh di Report Pelimpahan Jasa, dan update badge order menjadi 'Sudah Dikirim'.
 */
export function executeOneClickSyncAndMarkPelimpahanSent(
  donasiOrders: DonasiOrder[],
  onUpdateOrders?: (updated: DonasiOrder[]) => void
): {
  syncedOrdersCount: number;
  markedNamesCount: number;
  skippedMissingNamesCount: number;
} {
  const todayLabel = formatIndonesianDate(new Date());
  let syncedOrdersCount = 0;
  let skippedMissingNamesCount = 0;

  const updatedOrders = donasiOrders.map((order) => {
    if (!isOrderPaid(order)) return order;
    const names = extractOrderPelimpahanNames(order);
    if (names.length === 0) {
      skippedMissingNamesCount++;
      return order;
    }

    const currentBadges = Array.isArray(order.pelimpahanJasa?.badges)
      ? order.pelimpahanJasa.badges
      : [];
    const alreadySent = currentBadges.some((b) => norm(b).includes('sudah dikirim'));
    if (alreadySent) return order;

    syncedOrdersCount++;
    const nextBadges = [
      'Sudah Dikirim',
      ...currentBadges.filter((b) => !norm(b).includes('belum')),
    ];

    return {
      ...order,
      pelimpahanJasa: {
        ...order.pelimpahanJasa,
        name: order.pelimpahanJasa?.name || names[0],
        allNames: names,
        badges: nextBadges,
      },
    };
  });

  if (syncedOrdersCount > 0 && onUpdateOrders) {
    onUpdateOrders(updatedOrders);
  }

  const baseReport = loadStoredPelimpahanItems();
  const syncedReport = syncPelimpahanJasaWithOrders(baseReport, updatedOrders);
  let markedNamesCount = 0;

  const finalizedReport = syncedReport.map((group) => {
    const nextDates = { ...(group.nameDownloadDates || {}) };
    Object.keys(nextDates).forEach((nameKey) => {
      if (!nextDates[nameKey]) {
        nextDates[nameKey] = todayLabel;
        markedNamesCount++;
      }
    });
    return {
      ...group,
      nameDownloadDates: nextDates,
      subtextNamaCount: '',
    };
  });

  try {
    localStorage.setItem(PELIMPAHAN_JASA_STORAGE_KEY, JSON.stringify(finalizedReport));
  } catch (e) {
    console.warn('Gagal menyimpan laporan pelimpahan jasa:', e);
  }

  const carouselStats = loadCarouselStats().map((card) => {
    const total = (card.jumlahDownloaded || 0) + (card.jumlahBelumDownload || 0);
    return {
      ...card,
      jumlahDownloaded: total,
      jumlahBelumDownload: 0,
    };
  });
  saveCarouselStats(carouselStats);

  dispatchDonorPmFunnelingUpdated();

  return {
    syncedOrdersCount,
    markedNamesCount,
    skippedMissingNamesCount,
  };
}

/**
 * 1-Klik: Aktifkan proyek List PM yang tanggal mulainya sudah jatuh tempo ke tab 'Sudah bisa di-PM'.
 */
export function executeOneClickActivateDuePM(
  listPMItems: ListPMItem[],
  dueItems: PmDueActivationAuditItem[],
  onBulkSaveItems?: (itemsToUpdate: ListPMItem[]) => void
): number {
  if (dueItems.length === 0) return 0;
  const dueIds = new Set(dueItems.map((d) => d.item.id));
  const updatedItemsToSave: ListPMItem[] = [];

  const nextAll = listPMItems.map((item) => {
    if (!dueIds.has(item.id)) return item;
    const activated: ListPMItem = {
      ...item,
      statusBisaPM: 'sudah',
      deadlineColor: item.deadline === '-' ? 'teal' : item.deadlineColor || 'teal',
    };
    updatedItemsToSave.push(activated);
    return activated;
  });

  if (updatedItemsToSave.length === 0) return 0;

  if (onBulkSaveItems) {
    onBulkSaveItems(updatedItemsToSave);
  } else {
    saveListPM(nextAll);
  }

  dispatchDonorPmFunnelingUpdated();
  return updatedItemsToSave.length;
}

/**
 * 1-Klik: Rekalkulasi & tingkatkan status baris List PM yang terbukti bertransaksi dalam 7 hari ke 'done_teal'.
 */
export function executeOneClickSyncPmConversions(
  listPMItems: ListPMItem[],
  upgrades: PmConversionUpgradeItem[],
  onBulkSaveItems?: (itemsToUpdate: ListPMItem[]) => void
): { upgradedRowCount: number; updatedPmCount: number } {
  if (upgrades.length === 0) return { upgradedRowCount: 0, updatedPmCount: 0 };

  const upgradeByPmId = new Map<string, Map<string, MatchedTransactionInfo>>();
  upgrades.forEach((u) => {
    const rowMap = upgradeByPmId.get(u.pmItem.id) || new Map<string, MatchedTransactionInfo>();
    rowMap.set(u.row.id, u.matchedTransaction);
    upgradeByPmId.set(u.pmItem.id, rowMap);
  });

  const updatedItemsToSave: ListPMItem[] = [];
  let upgradedRowCount = 0;

  const nextAll = listPMItems.map((pm) => {
    const rowMap = upgradeByPmId.get(pm.id);
    if (!rowMap) return pm;

    const nextDetailRows = (pm.detailRows || []).map((row) => {
      const match = rowMap.get(row.id);
      if (!match) return row;
      upgradedRowCount++;
      return {
        ...row,
        status: 'done_teal' as const,
        sentAt: row.sentAt || pm.tanggalMulaiPM || formatIndonesianDate(new Date()),
        matchedTransaction: {
          source: match.source,
          orderId: match.orderId,
          orderNumber: match.orderNumber,
          txDate: match.txDate,
          matchedItem: match.matchedItem,
          matchedCustomer: match.matchedCustomer,
          daysAfterPM: match.daysAfterPM,
        },
      };
    });

    const matchedRowKeys = new Set(
      nextDetailRows
        .filter((r) => r.status === 'done_teal' || r.status === 'done_gray')
        .map((r) => norm(r.nama))
    );

    const nextRecipients = (pm.recipients || []).map((rec) => {
      if (rec.isSent) return rec;
      if (matchedRowKeys.has(norm(rec.nama))) {
        return { ...rec, isSent: true };
      }
      return rec;
    });

    const totalCount = Math.max(nextDetailRows.length, nextRecipients.length, 1);
    const doneCount = nextDetailRows.filter(
      (r) => r.status === 'done_teal' || r.status === 'done_gray'
    ).length;
    const progressPercent = Math.min(100, Math.round((doneCount / totalCount) * 100));

    const updatedPm: ListPMItem = {
      ...pm,
      statusBisaPM: getEffectiveStatusBisaPM(pm) === 'sudah' ? 'sudah' : pm.statusBisaPM,
      detailRows: nextDetailRows,
      recipients: nextRecipients,
      progressPercent,
    };
    updatedItemsToSave.push(updatedPm);
    return updatedPm;
  });

  if (updatedItemsToSave.length > 0) {
    if (onBulkSaveItems) {
      onBulkSaveItems(updatedItemsToSave);
    } else {
      saveListPM(nextAll);
    }
  }

  dispatchDonorPmFunnelingUpdated();
  return {
    upgradedRowCount,
    updatedPmCount: updatedItemsToSave.length,
  };
}

/**
 * 1-Klik: Jalankan Auto-Input List PM dari order S-SALUR yang sudah memiliki nomor resi & memenuhi aturan aktif.
 */
export function executeOneClickRunAutoInputSalur(
  backlog: AutoInputSalurBacklogItem[],
  templatePMList: TemplatePMItem[],
  onAddListPMItems?: (newItems: ListPMItem[]) => void
): { generatedPmCount: number; processedOrderCount: number } {
  if (backlog.length === 0) return { generatedPmCount: 0, processedOrderCount: 0 };

  const rules = loadAutoInputSalurRules();
  const existingLogs = loadAutoInputSalurLogs();
  const generatedItems: ListPMItem[] = [];
  const generatedLogs = [...existingLogs];
  let processedOrderCount = 0;

  backlog.forEach((entry) => {
    const { items, logs } = executeAutoInputSalurRules(
      entry.order,
      entry.noResi,
      rules,
      templatePMList,
      new Date()
    );
    if (items.length > 0) {
      processedOrderCount++;
      generatedItems.push(...items);
      generatedLogs.unshift(...logs);
    }
  });

  if (generatedItems.length > 0) {
    saveAutoInputSalurLogs(generatedLogs);
    if (onAddListPMItems) {
      onAddListPMItems(generatedItems);
    }
    dispatchDonorPmFunnelingUpdated();
  }

  return {
    generatedPmCount: generatedItems.length,
    processedOrderCount,
  };
}

/**
 * 1-Klik: Keluarkan anggota berstatus Blacklist & bersihkan duplikat Unique ID dari Group Funneling.
 */
export function executeOneClickCleanFunnelingBlacklistAndDuplicates(
  issues: FunnelingIntegrityIssueItem[]
): { removedMembersCount: number; cleanedGroupsCount: number } {
  const targetIssues = issues.filter(
    (i) => i.issueType === 'blacklist' || i.issueType === 'duplicate_unique'
  );
  if (targetIssues.length === 0) {
    return { removedMembersCount: 0, cleanedGroupsCount: 0 };
  }

  const removeMemberIds = new Set(
    targetIssues.map((i) => i.memberId).filter((v): v is string => Boolean(v))
  );
  const removeBlacklistIdentitasIds = new Set(
    targetIssues
      .filter((i) => i.issueType === 'blacklist' && i.identitasId)
      .map((i) => i.identitasId as string)
  );
  const removeBlacklistCodes = new Set(
    targetIssues
      .filter((i) => i.issueType === 'blacklist' && i.codeId)
      .map((i) => norm(i.codeId))
  );

  const members = loadFunnelingMembers();
  const filteredMembers = members.filter((m) => {
    if (removeMemberIds.has(m.id)) return false;
    if (m.identitasId && removeBlacklistIdentitasIds.has(m.identitasId)) return false;
    if (m.codeId && removeBlacklistCodes.has(norm(m.codeId))) return false;
    return true;
  });
  const removedMembersCount = members.length - filteredMembers.length;
  if (removedMembersCount > 0) {
    saveFunnelingMembers(filteredMembers);
  }

  const groups = loadFunnelingGroups();
  let cleanedGroupsCount = 0;
  const updatedGroups: FunnelingGroupCard[] = groups.map((g) => {
    if (!Array.isArray(g.identitasIds) || g.identitasIds.length === 0) return g;
    const nextIds = g.identitasIds.filter((idRef) => !removeBlacklistIdentitasIds.has(idRef));
    if (nextIds.length === g.identitasIds.length) return g;
    cleanedGroupsCount++;
    const diff = g.identitasIds.length - nextIds.length;
    const nextCount = Math.max(0, (g.count || nextIds.length) - diff);
    return {
      ...g,
      identitasIds: nextIds,
      count: nextCount,
      countLabel: `${nextCount} orang`,
    };
  });

  if (cleanedGroupsCount > 0) {
    saveFunnelingGroups(updatedGroups);
  }

  dispatchDonorPmFunnelingUpdated();
  return { removedMembersCount, cleanedGroupsCount };
}

/**
 * 1-Klik: Daftarkan seluruh donatur Paid & Dharma Patron aktif yang belum tergabung ke Funneling Donasi.
 */
export function executeOneClickEnrollUnfunnelledDonors(
  candidates: UnfunnelledDonorCandidate[]
): { enrolledCount: number; targetGroupName: string } {
  if (candidates.length === 0) {
    return { enrolledCount: 0, targetGroupName: 'Group A' };
  }

  const members = loadFunnelingMembers();
  const groups = loadFunnelingGroups();

  const targetGroupIndex = groups.findIndex(
    (g) => g.aktif !== false && norm(g.jenisGroup).includes('donasi')
  );
  const targetGroupName =
    targetGroupIndex >= 0 ? groups[targetGroupIndex].name : 'Group A';

  const avatarPalette = [
    'bg-[#00a89d]',
    'bg-[#008d91]',
    'bg-[#d94819]',
    'bg-[#2295d8]',
    'bg-[#7a8a68]',
  ];

  const existingCodeSet = new Set(members.map((m) => norm(m.codeId)));
  const existingNameSet = new Set(members.map((m) => norm(m.nama)));

  const newMembers: FunnelingMemberItem[] = [];
  const addedIdentitasIds: string[] = [];

  candidates.forEach((cand, idx) => {
    if (
      (cand.codeId && cand.codeId !== '-' && existingCodeSet.has(norm(cand.codeId))) ||
      existingNameSet.has(norm(cand.nama))
    ) {
      return;
    }

    const refId = cand.identitasId || `id-fun-${Date.now()}-${idx}`;
    addedIdentitasIds.push(refId);
    newMembers.push({
      id: `fm-auto-${Date.now()}-${idx}`,
      identitasId: cand.identitasId,
      codeId: cand.codeId !== '-' ? cand.codeId : `D${100 + members.length + idx}`,
      nama: cand.nama,
      namaPanggilan: cand.namaPanggilan,
      avatarInitial: (cand.nama.charAt(0) || 'D').toUpperCase(),
      avatarBg: avatarPalette[idx % avatarPalette.length],
      groupA: true,
      groupB: false,
      category: 'Funneling Donasi',
      jenisGroup: 'Funneling Donasi',
      groupNames: [targetGroupName],
    });
  });

  if (newMembers.length === 0) {
    return { enrolledCount: 0, targetGroupName };
  }

  saveFunnelingMembers([...newMembers, ...members]);

  if (targetGroupIndex >= 0) {
    const grp = groups[targetGroupIndex];
    const mergedIds = Array.from(
      new Set([...(grp.identitasIds || []), ...addedIdentitasIds])
    );
    const nextCount = (grp.count || 0) + newMembers.length;
    const updatedGroups = groups.map((g, i) =>
      i === targetGroupIndex
        ? {
            ...g,
            identitasIds: mergedIds,
            count: nextCount,
            countLabel: `${nextCount} orang`,
          }
        : g
    );
    saveFunnelingGroups(updatedGroups);
  }

  dispatchDonorPmFunnelingUpdated();
  return { enrolledCount: newMembers.length, targetGroupName };
}
