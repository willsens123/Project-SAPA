import {
  DharmaPatronRutinItem,
  MutasiItem,
  MutasiLinkedTransaction,
  OrganisasiItem,
} from '../types';
import { IdentitasItem } from '../identitasData';
import { DonasiOrder } from '../donasiData';
import {
  validateAndCalculatePatronPiutang,
  PatronPiutangValidationResult,
} from './dharmaPatronPiutangHelper';
import {
  WhatsappBillingTone,
  getPatronBillingStatus,
  PatronBillingStatusSummary,
  resolvePatronContactPhone,
  normalizeWhatsappPhone,
} from './patronWhatsappHelper';

export type PatronRetentionRiskLevel = 'Tinggi' | 'Sedang' | 'Re-aktivasi';

export interface PatronBillingQueueItem {
  patron: DharmaPatronRutinItem;
  validation: PatronPiutangValidationResult;
  billingStatus: PatronBillingStatusSummary;
  isActive: boolean;
  isReminderOptOut: boolean;
  isBlacklisted: boolean;
  resolvedPhone: string;
  hasWhatsappNumber: boolean;
  recommendedTone: WhatsappBillingTone;
  unpaidCount: number;
  piutangAbs: number;
  isReadyForBatch: boolean;
  skipReasons: string[];
  priorityScore: number;
}

export interface PatronMutasiMatchItem {
  id: string;
  mutasi: MutasiItem;
  patron: DharmaPatronRutinItem;
  validation: PatronPiutangValidationResult;
  remainingMutasiAmount: number;
  donasiPerbulan: number;
  monthsCoveredCount: number;
  monthsToCover: string[];
  monthsLabel: string;
  confidence: number; // 0 - 100
  matchReasons: string[];
  isExactMultiple: boolean;
}

export interface PatronRetentionRiskItem {
  patron: DharmaPatronRutinItem;
  validation: PatronPiutangValidationResult;
  billingStatus: PatronBillingStatusSummary;
  isActive: boolean;
  isBlacklisted: boolean;
  riskLevel: PatronRetentionRiskLevel;
  riskScore: number;
  unpaidCount: number;
  piutangAbs: number;
  daysSinceLastBill: number | null;
  riskReasons: string[];
  recommendedAction: 'pm_reaktivasi' | 'wa_ramah' | 'pemutihan_edit';
}

export interface PatronAutomationDigest {
  billingQueue: PatronBillingQueueItem[];
  batchEligibleItems: PatronBillingQueueItem[];
  batchEligiblePatrons: DharmaPatronRutinItem[];
  recommendedToneByPatronId: Record<string, WhatsappBillingTone>;
  blacklistByPatronId: Record<string, boolean>;
  mutasiMatches: PatronMutasiMatchItem[];
  mutasiMatchTotalNominal: number;
  retentionRisks: PatronRetentionRiskItem[];
  highRiskCount: number;
  billedThisPeriodCount: number;
  totalActivePatrons: number;
  totalQueueCount: number;
  totalOverdueNominal: number;
}

const STOP_WORDS = new Set([
  'trsf',
  'ebanking',
  'cr',
  'db',
  'ftscy',
  'switching',
  'bi',
  'fast',
  'bca',
  'mandiri',
  'bni',
  'bri',
  'cimb',
  'dan',
  'ke',
  'dari',
  'untuk',
  'donasi',
  'patron',
  'rutin',
  'dharma',
  'yppln',
  'bp',
  'ibu',
  'sdr',
  'pt',
  'cv',
  'yayasan',
]);

function normalizeText(raw?: string): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeMeaningful(raw?: string): string[] {
  return normalizeText(raw)
    .split(' ')
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d+$/.test(w));
}

export function isPatronCurrentlyActive(item: DharmaPatronRutinItem): boolean {
  if (item.statusAktif === 'Tidak Aktif') return false;
  if (item.statusAktif === 'Aktif') return true;
  if (
    item.jenisPerubahanDonasi &&
    item.jenisPerubahanDonasi.trim().toLowerCase() === 'berhenti'
  ) {
    return false;
  }
  return true;
}

export function isPatronEntityBlacklisted(
  patron: DharmaPatronRutinItem,
  identitasList: IdentitasItem[] = [],
  organisasiList: OrganisasiItem[] = []
): boolean {
  const patronName = normalizeText(patron.namaDonatur);
  const patronIdent = normalizeText(patron.identitasId);
  const patronNo = normalizeText(patron.noDonatur);

  const matchedId = identitasList.find((id) => {
    const code = normalizeText(id.codeId);
    const uid = normalizeText(id.id);
    const full = normalizeText(id.namaLengkap);
    return (
      (patronIdent && (code === patronIdent || uid === patronIdent)) ||
      (patronNo && code === patronNo) ||
      (patronName && full === patronName)
    );
  });

  if (matchedId && normalizeText(matchedId.status) === 'blacklist') {
    return true;
  }

  const matchedOrg = organisasiList.find((org) => {
    const oid = normalizeText(org.id);
    const oname = normalizeText(org.namaOrg);
    return (
      (patronIdent && (oid === patronIdent || oname === patronIdent)) ||
      (patronName && oname === patronName)
    );
  });

  if (matchedOrg && normalizeText(matchedOrg.status) === 'blacklist') {
    return true;
  }

  return false;
}

export function getRecommendedWhatsappTone(unpaidCount: number): WhatsappBillingTone {
  if (unpaidCount >= 3) return 'tegas';
  if (unpaidCount === 2) return 'pengingat';
  return 'ramah';
}

export function getRecommendedToneDisplay(tone: WhatsappBillingTone): string {
  if (tone === 'ramah') return 'Ramah';
  if (tone === 'pengingat') return 'Terstruktur';
  return 'Formal';
}

function calculateDaysSinceIso(iso?: string, referenceDate: Date = new Date()): number | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  const diffMs = referenceDate.getTime() - parsed.getTime();
  return Math.max(0, Math.floor(diffMs / 86400000));
}

function getAllocatedAmount(mutasi: MutasiItem): number {
  if (!mutasi.linkedTransactions || mutasi.linkedTransactions.length === 0) return 0;
  return mutasi.linkedTransactions.reduce(
    (sum, link) => sum + Math.abs(Number(link.nominalAkhir || 0)),
    0
  );
}

function getMonthNamesLabel(months: string[]): string {
  if (months.length === 0) return 'Bulan Berjalan';
  if (months.length === 1) return months[0];
  if (months.length === 2) return `${months[0]}, ${months[1]}`;
  return `${months[0]} - ${months[months.length - 1]}`;
}

function formatDateIndonesian(d: Date = new Date()): string {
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
  const day = String(d.getDate()).padStart(2, '0');
  const mon = months[d.getMonth()] || 'Nov';
  const year = d.getFullYear();
  return `${day} ${mon} ${year}`;
}

export function buildPatronAutomationDigest(params: {
  patrons: DharmaPatronRutinItem[];
  donasiOrders: DonasiOrder[];
  mutasiItems: MutasiItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  referenceDate?: Date;
}): PatronAutomationDigest {
  const {
    patrons,
    donasiOrders,
    mutasiItems,
    identitasList = [],
    organisasiList = [],
    referenceDate = new Date(),
  } = params;

  const billingQueue: PatronBillingQueueItem[] = [];
  const retentionRisks: PatronRetentionRiskItem[] = [];
  const recommendedToneByPatronId: Record<string, WhatsappBillingTone> = {};
  const blacklistByPatronId: Record<string, boolean> = {};

  let billedThisPeriodCount = 0;
  let totalActivePatrons = 0;
  let totalOverdueNominal = 0;

  const patronValidationMap = new Map<string, PatronPiutangValidationResult>();

  patrons.forEach((patron) => {
    const isActive = isPatronCurrentlyActive(patron);
    if (isActive) totalActivePatrons += 1;

    const validation = validateAndCalculatePatronPiutang(
      patron,
      donasiOrders,
      mutasiItems
    );
    patronValidationMap.set(patron.id, validation);

    const billingStatus = getPatronBillingStatus(patron, referenceDate);
    if (billingStatus.isBilledThisMonth) {
      billedThisPeriodCount += 1;
    }

    const isBlacklisted = isPatronEntityBlacklisted(
      patron,
      identitasList,
      organisasiList
    );
    blacklistByPatronId[patron.id] = isBlacklisted;

    const isReminderOptOut =
      (patron.reminder || '').trim().toLowerCase() === 'no';

    const resolvedPhone = resolvePatronContactPhone(
      patron,
      identitasList,
      organisasiList
    );
    const hasWhatsappNumber = Boolean(normalizeWhatsappPhone(resolvedPhone));

    const unpaidCount = validation.totalUnpaidMonths;
    const piutangAbs = Math.abs(validation.piutang || 0);
    const recommendedTone = getRecommendedWhatsappTone(unpaidCount);
    recommendedToneByPatronId[patron.id] = recommendedTone;

    // 1. Billing Queue (patrons with overdue piutang)
    if (piutangAbs > 0 || unpaidCount > 0) {
      totalOverdueNominal += piutangAbs;

      const skipReasons: string[] = [];
      if (!isActive) skipReasons.push('Status Tidak Aktif');
      if (isBlacklisted) skipReasons.push('Blacklist');
      if (isReminderOptOut) skipReasons.push('Reminder: No');
      if (billingStatus.isBilledThisMonth || billingStatus.isBilledWithin7Days) {
        skipReasons.push('Baru Ditagih');
      }

      const isReadyForBatch = skipReasons.length === 0;
      const priorityScore =
        (isReadyForBatch ? 1000 : 0) +
        unpaidCount * 100 +
        (hasWhatsappNumber ? 20 : 0) +
        Math.min(50, Math.round(piutangAbs / 100000));

      billingQueue.push({
        patron,
        validation,
        billingStatus,
        isActive,
        isReminderOptOut,
        isBlacklisted,
        resolvedPhone,
        hasWhatsappNumber,
        recommendedTone,
        unpaidCount,
        piutangAbs,
        isReadyForBatch,
        skipReasons,
        priorityScore,
      });
    }

    // 2. Retention & Churn Risk Scoring
    const daysSinceLastBill = calculateDaysSinceIso(
      billingStatus.lastBilledAt,
      referenceDate
    );
    const riskReasons: string[] = [];
    let riskLevel: PatronRetentionRiskLevel | null = null;
    let riskScore = 0;

    if (isActive) {
      if (unpaidCount >= 3) {
        riskLevel = 'Tinggi';
        riskScore += 90 + unpaidCount * 10;
        riskReasons.push(`Menunggak ${unpaidCount} bulan beruntun`);
      } else if (unpaidCount === 2) {
        riskLevel = 'Tinggi';
        riskScore += 75;
        riskReasons.push('Tunggakan 2 bulan berturut-turut');
      } else if (
        unpaidCount === 1 &&
        (patron.commitmentFollowUp?.status === 'berisiko_putus' ||
          (daysSinceLastBill !== null && daysSinceLastBill >= 14))
      ) {
        riskLevel = 'Sedang';
        riskScore += 55;
        if (daysSinceLastBill !== null && daysSinceLastBill >= 14) {
          riskReasons.push(`Belum respons sejak tagih ${daysSinceLastBill} hari lalu`);
        }
      }

      if (patron.commitmentFollowUp?.status === 'berisiko_putus') {
        if (!riskLevel) riskLevel = 'Sedang';
        riskScore += 30;
        riskReasons.push('Ditandai berisiko putus komitmen');
      }

      if (
        riskLevel &&
        billingStatus.isBilledThisMonth &&
        daysSinceLastBill !== null &&
        daysSinceLastBill >= 7
      ) {
        riskReasons.push(`Sudah ditagih ${daysSinceLastBill} hari lalu`);
      } else if (riskLevel && !billingStatus.hasBeenBilled) {
        riskReasons.push('Belum pernah ditindaklanjuti WA');
      }
    } else if (
      unpaidCount > 0 ||
      patron.jenisPerubahanDonasi?.toLowerCase().includes('berhenti')
    ) {
      riskLevel = 'Re-aktivasi';
      riskScore += 45 + unpaidCount * 5;
      riskReasons.push(
        patron.tanggalBerhenti
          ? `Berhenti pada ${patron.tanggalBerhenti}`
          : 'Komitmen non-aktif · potensial re-aktivasi'
      );
      if (unpaidCount > 0) {
        riskReasons.push(`Sisa ${unpaidCount} bulan belum tertagih`);
      }
    }

    if (riskLevel) {
      const recommendedAction: PatronRetentionRiskItem['recommendedAction'] =
        riskLevel === 'Re-aktivasi'
          ? 'pm_reaktivasi'
          : unpaidCount >= 3
          ? 'pemutihan_edit'
          : 'wa_ramah';

      retentionRisks.push({
        patron,
        validation,
        billingStatus,
        isActive,
        isBlacklisted,
        riskLevel,
        riskScore,
        unpaidCount,
        piutangAbs,
        daysSinceLastBill,
        riskReasons,
        recommendedAction,
      });
    }
  });

  billingQueue.sort((a, b) => b.priorityScore - a.priorityScore);
  retentionRisks.sort((a, b) => b.riskScore - a.riskScore);

  const batchEligibleItems = billingQueue.filter((item) => item.isReadyForBatch);
  const batchEligiblePatrons = batchEligibleItems.map((item) => item.patron);

  // 3. Auto-match unlinked CR bank mutations belonging to Dharma Patrons
  const mutasiMatches: PatronMutasiMatchItem[] = [];
  const usedMutasiIds = new Set<string>();

  const candidateMutasis = mutasiItems.filter((m) => {
    if (m.type !== 'CR') return false;
    const allocated = getAllocatedAmount(m);
    const remaining = Math.abs(Number(m.amount || 0)) - allocated;
    return remaining >= 25000;
  });

  candidateMutasis.forEach((mutasi) => {
    const allocated = getAllocatedAmount(mutasi);
    const remaining = Math.abs(Number(mutasi.amount || 0)) - allocated;
    const bankDescNorm = normalizeText(mutasi.keteranganBank);
    const bankTokens = new Set(tokenizeMeaningful(mutasi.keteranganBank));

    let bestMatch: PatronMutasiMatchItem | null = null;

    patrons.forEach((patron) => {
      const donasiPerbulan = Number(patron.donasiPerbulan || 0);
      if (donasiPerbulan <= 0) return;

      const validation =
        patronValidationMap.get(patron.id) ||
        validateAndCalculatePatronPiutang(patron, donasiOrders, mutasiItems);

      const reasons: string[] = [];
      let nameScore = 0;

      const rekeningNorm = normalizeText(patron.namaRekening);
      const donaturNorm = normalizeText(patron.namaDonatur);
      const shortNorm = normalizeText(patron.namaPendek || patron.panggilan);
      const noDonaturNorm = normalizeText(patron.noDonatur);

      if (noDonaturNorm && noDonaturNorm.length >= 4 && bankDescNorm.includes(noDonaturNorm)) {
        nameScore = Math.max(nameScore, 55);
        reasons.push(`ID Donatur ${patron.noDonatur}`);
      }

      if (rekeningNorm && rekeningNorm.length >= 4 && bankDescNorm.includes(rekeningNorm)) {
        nameScore = Math.max(nameScore, 55);
        reasons.push(`Nama Rekening "${patron.namaRekening}"`);
      } else if (donaturNorm && donaturNorm.length >= 4 && bankDescNorm.includes(donaturNorm)) {
        nameScore = Math.max(nameScore, 52);
        reasons.push(`Nama Donatur "${patron.namaDonatur}"`);
      } else {
        const candidateTokens = Array.from(
          new Set([
            ...tokenizeMeaningful(patron.namaRekening),
            ...tokenizeMeaningful(patron.namaDonatur),
            ...tokenizeMeaningful(shortNorm),
          ])
        );
        const matchedTokens = candidateTokens.filter((tok) => bankTokens.has(tok));
        if (matchedTokens.length >= 2) {
          nameScore = Math.max(nameScore, 46);
          reasons.push(`Kata kunci pengirim (${matchedTokens.slice(0, 2).join(', ')})`);
        } else if (
          matchedTokens.length === 1 &&
          matchedTokens[0].length >= 5 &&
          (rekeningNorm.split(' ').length === 1 || shortNorm === matchedTokens[0])
        ) {
          nameScore = Math.max(nameScore, 36);
          reasons.push(`Nama pengirim "${matchedTokens[0]}"`);
        }
      }

      if (nameScore === 0) return;

      let nominalScore = 0;
      let monthsCount = 1;
      let isExactMultiple = false;

      const exactDiff1 = Math.abs(remaining - donasiPerbulan);
      if (exactDiff1 === 0) {
        nominalScore = 43;
        monthsCount = 1;
        isExactMultiple = true;
        reasons.push(`Nominal tepat 1x komitmen (Rp${donasiPerbulan.toLocaleString('id-ID')})`);
      } else if (remaining > donasiPerbulan) {
        const ratio = Math.round(remaining / donasiPerbulan);
        if (ratio >= 2 && ratio <= 12) {
          const multipleTarget = ratio * donasiPerbulan;
          const multDiff = Math.abs(remaining - multipleTarget);
          if (multDiff === 0) {
            nominalScore = 40;
            monthsCount = ratio;
            isExactMultiple = true;
            reasons.push(`Kelipatan tepat ${ratio} bulan komitmen`);
          } else if (multDiff <= 1500) {
            nominalScore = 32;
            monthsCount = ratio;
            reasons.push(`Mendekati ${ratio} bulan komitmen (kode unik)`);
          }
        }
      } else if (exactDiff1 <= 1500) {
        nominalScore = 33;
        monthsCount = 1;
        reasons.push('Nominal mendekati 1x komitmen (kode unik)');
      }

      if (nominalScore === 0) return;

      let contextBonus = 0;
      if (validation.totalUnpaidMonths > 0) {
        contextBonus += 4;
      }
      if (bankDescNorm.includes('patron') || bankDescNorm.includes('rutin')) {
        contextBonus += 3;
        reasons.push('Keterangan memuat kata Patron/Rutin');
      }

      const confidence = Math.min(99, nameScore + nominalScore + contextBonus);
      if (confidence < 72) return;

      const monthsToCover =
        validation.unpaidMonths.length > 0
          ? validation.unpaidMonths.slice(0, monthsCount)
          : [validation.currentMonthName || 'Bulan Berjalan'];

      const candidate: PatronMutasiMatchItem = {
        id: `${mutasi.id}::${patron.id}`,
        mutasi,
        patron,
        validation,
        remainingMutasiAmount: remaining,
        donasiPerbulan,
        monthsCoveredCount: monthsCount,
        monthsToCover,
        monthsLabel: getMonthNamesLabel(monthsToCover),
        confidence,
        matchReasons: reasons,
        isExactMultiple,
      };

      if (!bestMatch || candidate.confidence > bestMatch.confidence) {
        bestMatch = candidate;
      }
    });

    if (bestMatch && !usedMutasiIds.has(mutasi.id)) {
      usedMutasiIds.add(mutasi.id);
      mutasiMatches.push(bestMatch);
    }
  });

  mutasiMatches.sort((a, b) => b.confidence - a.confidence);
  const mutasiMatchTotalNominal = mutasiMatches.reduce(
    (sum, m) => sum + m.remainingMutasiAmount,
    0
  );

  const highRiskCount = retentionRisks.filter(
    (r) => r.riskLevel === 'Tinggi'
  ).length;

  return {
    billingQueue,
    batchEligibleItems,
    batchEligiblePatrons,
    recommendedToneByPatronId,
    blacklistByPatronId,
    mutasiMatches,
    mutasiMatchTotalNominal,
    retentionRisks,
    highRiskCount,
    billedThisPeriodCount,
    totalActivePatrons,
    totalQueueCount: billingQueue.length,
    totalOverdueNominal,
  };
}

export function buildAutoPatronDonasiAndMutasiLink(params: {
  match: PatronMutasiMatchItem;
  actorName?: string;
}): {
  newOrder: DonasiOrder;
  updatedMutasi: MutasiItem;
  linkedTx: MutasiLinkedTransaction;
} {
  const { match } = params;
  const { mutasi, patron, remainingMutasiAmount, monthsCoveredCount, monthsLabel } =
    match;

  const now = new Date();
  const displayDate = mutasi.date || formatDateIndonesian(now);
  const uniqueSuffix = `${Date.now().toString().slice(-6)}${Math.floor(
    10 + Math.random() * 89
  )}`;
  const orderId = `donasi-auto-dpr-${patron.noDonatur || patron.id}-${uniqueSuffix}`;
  const orderNumber = `D-Patron Auto ${uniqueSuffix}`;
  const nominalFormatted = `Rp${Math.round(remainingMutasiAmount).toLocaleString(
    'id-ID'
  )}`;
  const unitFormatted = `Rp${Math.round(patron.donasiPerbulan || remainingMutasiAmount).toLocaleString(
    'id-ID'
  )}`;

  const pelimpahanNames =
    Array.isArray(patron.pelimpahanJasa) && patron.pelimpahanJasa.length > 0
      ? patron.pelimpahanJasa
      : [patron.namaDonatur];

  const newOrder: DonasiOrder = {
    id: orderId,
    orderNumber,
    via: `Mutasi ${mutasi.bankAccount}`,
    customerId: `${patron.noDonatur ? `${patron.noDonatur} ` : ''}${patron.namaDonatur}`.trim(),
    date: displayDate,
    statusBadges: ['Paid', 'Paid'],
    sayPaidData: [
      {
        id: `sp-${orderId}`,
        rekening: mutasi.bankAccount,
        tanggalPembayaran: displayDate,
        nominal: remainingMutasiAmount,
      },
    ],
    items: [
      {
        id: `item-${orderId}`,
        codeBadge: 'D',
        codeBadgeColor: 'bg-amber-500',
        name: 'Donasi Patron Rutin',
        qtyPrice: `${monthsCoveredCount} x ${unitFormatted}`,
        category: 'Dharma Patron Rutin - FUN',
        coaNoAkun: '49997',
        coaNamaAkun: 'Pendapatan Dana Dharma Patron',
        posPemasukan: 'Pemasukan YPPLN',
      },
    ],
    namaDonatur: {
      badgeDate: displayDate,
      name: patron.namaDonatur,
    },
    keterangan: {
      title: 'Dharma Patron Rutin',
      subtitle: monthsLabel,
    },
    pelimpahanJasa: {
      badges:
        pelimpahanNames.length > 1
          ? ['Otomatis', `+ ${pelimpahanNames.length - 1} Nama`]
          : ['Otomatis'],
      name: pelimpahanNames[0],
      allNames: pelimpahanNames,
    },
    totalDana: nominalFormatted,
    notesText: `Tercatat otomatis dari Mutasi ${mutasi.bankAccount} (${mutasi.date}) — ${mutasi.keteranganBank}`,
  };

  const linkedTx: MutasiLinkedTransaction = {
    id: `link-auto-${orderId}`,
    orderId: newOrder.id,
    sourceType: 'donasi',
    sourceId: newOrder.id,
    kode: newOrder.orderNumber,
    dbCr: 'CR',
    nominalAkhir: remainingMutasiAmount,
    keterangan: `Dharma Patron ${patron.namaDonatur} (${monthsLabel})`,
    createdAt: now.toISOString(),
  };

  const existingLinks = Array.isArray(mutasi.linkedTransactions)
    ? mutasi.linkedTransactions
    : [];

  const updatedMutasi: MutasiItem = {
    ...mutasi,
    linkedTransactions: [...existingLinks, linkedTx],
  };

  return {
    newOrder,
    updatedMutasi,
    linkedTx,
  };
}
