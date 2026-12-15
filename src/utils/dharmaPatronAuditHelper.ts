import {
  DharmaPatronRutinItem,
  JenisPerubahanDharmaPatronItem,
  MutasiItem,
  OrganisasiItem,
  PatronWhatsappBillingLog,
} from '../types';
import { IdentitasItem } from '../identitasData';
import { DonasiOrder, INITIAL_DONASI_ORDERS } from '../donasiData';
import {
  PatronPiutangValidationResult,
  extractMonthsFromText,
  validateAndCalculatePatronPiutang,
} from './dharmaPatronPiutangHelper';
import {
  WhatsappBillingTone,
  getPatronBillingStatus,
  normalizeWhatsappPhone,
  resolvePatronContactPhone,
} from './patronWhatsappHelper';
import {
  PatronAutomationDigest,
  PatronMutasiMatchItem,
  buildAutoPatronDonasiAndMutasiLink,
  buildPatronAutomationDigest,
  isPatronCurrentlyActive,
  isPatronEntityBlacklisted,
} from './patronAutomationHelper';
import { dispatchAuditEvent } from './auditEventBus';

export const DHARMA_PATRON_AUDIT_UPDATED_EVENT =
  'yppln_dharma_patron_audit_updated_v1';

export function emitDharmaPatronAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DHARMA_PATRON_AUDIT_UPDATED_EVENT));
  }
}

export type DharmaPatronAuditSeverity = 'kritis' | 'peringatan' | 'info';

export type PatronContactIssueType =
  | 'missing_phone_resolvable'
  | 'missing_phone_unlinked'
  | 'unnormalized_phone'
  | 'missing_identitas_link'
  | 'missing_nama_rekening'
  | 'blacklist_still_active'
  | 'unstandardized_no_donatur';

export interface PatronContactIdentityIssue {
  id: string;
  issueType: PatronContactIssueType;
  severity: DharmaPatronAuditSeverity;
  patronId: string;
  noDonatur: string;
  namaDonatur: string;
  title: string;
  reason: string;
  canAutoFix: boolean;
  resolvedPhone?: string;
  normalizedPhone?: string;
  matchedIdentitasId?: string;
  suggestedRekeningName?: string;
  suggestedNoDonatur?: string;
}

export type PatronPiutangIssueType =
  | 'piutang_nominal_or_month_drift'
  | 'pemutihan_incomplete_months'
  | 'berhenti_still_aktif'
  | 'unregistered_jenis_perubahan'
  | 'invalid_monthly_commitment';

export interface PatronPiutangLifecycleIssue {
  id: string;
  issueType: PatronPiutangIssueType;
  severity: DharmaPatronAuditSeverity;
  patronId: string;
  noDonatur: string;
  namaDonatur: string;
  title: string;
  reason: string;
  canAutoFix: boolean;
  expectedPiutang: number;
  expectedBulanPiutang: string;
  storedPiutang: number;
  storedBulanPiutang: string;
  suggestedDiputihkanMonths?: string[];
  matchedMasterJenis?: string;
  suggestedJoinDate?: string;
}

export type PatronReconciliationIssueType =
  | 'mutasi_cr_unreconciled_patron'
  | 'donasi_order_missing_coa_or_pos'
  | 'donasi_order_paid_not_synced_badge'
  | 'donasi_order_pelimpahan_drift'
  | 'donasi_order_unlinked_saypaid';

export interface PatronReconciliationAuditIssue {
  id: string;
  issueType: PatronReconciliationIssueType;
  severity: DharmaPatronAuditSeverity;
  patronId?: string;
  orderId?: string;
  mutasiId?: string;
  title: string;
  reason: string;
  amount: number;
  canAutoFix: boolean;
  mutasiMatch?: PatronMutasiMatchItem;
  expectedPelimpahanNames?: string[];
}

export type PatronBillingComplianceIssueType =
  | 'promised_pay_date_overdue'
  | 'overdue_unbilled_this_period'
  | 'wa_history_metadata_drift'
  | 'master_jenis_perubahan_incomplete';

export interface PatronBillingComplianceIssue {
  id: string;
  issueType: PatronBillingComplianceIssueType;
  severity: DharmaPatronAuditSeverity;
  patronId?: string;
  noDonatur?: string;
  namaDonatur?: string;
  title: string;
  reason: string;
  amount: number;
  canAutoFix: boolean;
  recommendedTone?: WhatsappBillingTone;
  missingMasterNames?: string[];
}

export interface DharmaPatronAuditDigest {
  contactIssues: PatronContactIdentityIssue[];
  piutangIssues: PatronPiutangLifecycleIssue[];
  reconciliationIssues: PatronReconciliationAuditIssue[];
  billingComplianceIssues: PatronBillingComplianceIssue[];
  automationDigest: PatronAutomationDigest;
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  pillar4IssueCount: number;
  totalIssues: number;
  autoFixableCount: number;
  totalPiutangDriftNominal: number;
  totalUnreconciledMutasiNominal: number;
  overduePromiseCount: number;
  overdueUnbilledCount: number;
  waContactReadinessPct: number;
  effectiveDonasiOrders: DonasiOrder[];
}

const STANDARD_JENIS_PERUBAHAN_PATRON = [
  'Mengubah nominal',
  'Pemutihan',
  'Berhenti',
  'Penundaan Sementara',
  'Re-aktivasi',
];

const AVATAR_PALETTE = [
  '#00a896',
  '#05828e',
  '#0d9488',
  '#0284c7',
  '#d97706',
];

function norm(s?: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseIndoOrIsoDateToMs(raw?: string): number | null {
  if (!raw || raw.trim() === '-' || raw.trim() === '') return null;
  const trimmed = raw.trim();

  const direct = new Date(trimmed);
  if (!Number.isNaN(direct.getTime())) {
    return direct.getTime();
  }

  const monthMap: Record<string, number> = {
    jan: 0,
    januari: 0,
    feb: 1,
    februari: 1,
    mar: 2,
    maret: 2,
    apr: 3,
    april: 3,
    mei: 4,
    may: 4,
    jun: 5,
    juni: 5,
    jul: 6,
    juli: 6,
    agu: 7,
    agt: 7,
    agustus: 7,
    aug: 7,
    sep: 8,
    september: 8,
    okt: 9,
    oktober: 9,
    oct: 9,
    nov: 10,
    november: 10,
    des: 11,
    desember: 11,
    dec: 11,
  };

  const parts = trimmed.split(/[\s/-]+/);
  if (parts.length >= 3) {
    const d = parseInt(parts[0], 10);
    const mKey = parts[1].toLowerCase();
    const y = parseInt(parts[2], 10);
    if (!Number.isNaN(d) && mKey in monthMap && !Number.isNaN(y)) {
      return new Date(y, monthMap[mKey], d).getTime();
    }
  }
  return null;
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
  return `${String(d.getDate()).padStart(2, '0')} ${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function mergeEffectiveDonasiOrders(
  donasiOrders: DonasiOrder[] = []
): DonasiOrder[] {
  const map = new Map<string, DonasiOrder>();
  INITIAL_DONASI_ORDERS.forEach((o) => map.set(o.id, o));
  donasiOrders.forEach((o) => map.set(o.id, o));
  return Array.from(map.values());
}

function isPatronDonasiOrder(order: DonasiOrder): boolean {
  const allItems = [...(order.items || []), ...(order.extraItems || [])];
  const hasPatronItem = allItems.some(
    (it) =>
      it.name.toLowerCase().includes('patron') ||
      (it.category || '').toLowerCase().includes('patron')
  );
  const hasPatronNote =
    (order.keterangan?.title || '').toLowerCase().includes('patron') ||
    (order.keterangan?.subtitle || '').toLowerCase().includes('patron') ||
    (order.orderNumber || '').toLowerCase().includes('patron');
  return hasPatronItem || hasPatronNote;
}

function findMatchingPatronForOrder(
  order: DonasiOrder,
  patrons: DharmaPatronRutinItem[]
): DharmaPatronRutinItem | undefined {
  const custNorm = norm(order.customerId);
  const donaturNorm = norm(order.namaDonatur?.name);
  return patrons.find((p) => {
    const no = norm(p.noDonatur);
    const ident = norm(p.identitasId);
    const nama = norm(p.namaDonatur);
    if (no && custNorm.includes(no)) return true;
    if (ident && custNorm.includes(ident)) return true;
    if (nama && (donaturNorm === nama || custNorm.includes(nama))) return true;
    return false;
  });
}

function getOrderLinkedMutasiCrTotal(
  order: DonasiOrder,
  mutasiItems: MutasiItem[]
): { count: number; totalCr: number } {
  let count = 0;
  let totalCr = 0;
  mutasiItems.forEach((m) => {
    m.linkedTransactions?.forEach((l) => {
      const match = l.orderId
        ? l.orderId === order.id
        : Boolean(order.orderNumber && l.kode === order.orderNumber);
      if (match) {
        count += 1;
        totalCr +=
          l.dbCr === 'DB'
            ? -Math.abs(l.nominalAkhir || 0)
            : Math.abs(l.nominalAkhir || 0);
      }
    });
  });
  return { count, totalCr };
}

function parseOrderTotalNominal(order: DonasiOrder): number {
  const raw = order.totalDana ? String(order.totalDana).replace(/[^\d]/g, '') : '0';
  return parseInt(raw, 10) || 0;
}

export function buildDharmaPatronAuditDigest(params: {
  patrons: DharmaPatronRutinItem[];
  donasiOrders?: DonasiOrder[];
  mutasiItems?: MutasiItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  jenisPerubahanList?: JenisPerubahanDharmaPatronItem[];
  referenceDate?: Date;
}): DharmaPatronAuditDigest {
  const {
    patrons,
    donasiOrders = [],
    mutasiItems = [],
    identitasList = [],
    organisasiList = [],
    jenisPerubahanList = [],
    referenceDate = new Date(),
  } = params;

  const effectiveDonasiOrders = mergeEffectiveDonasiOrders(donasiOrders);

  const automationDigest = buildPatronAutomationDigest({
    patrons,
    donasiOrders: effectiveDonasiOrders,
    mutasiItems,
    identitasList,
    organisasiList,
    referenceDate,
  });

  const contactIssues: PatronContactIdentityIssue[] = [];
  const piutangIssues: PatronPiutangLifecycleIssue[] = [];
  const reconciliationIssues: PatronReconciliationAuditIssue[] = [];
  const billingComplianceIssues: PatronBillingComplianceIssue[] = [];

  let totalPiutangDriftNominal = 0;
  let overduePromiseCount = 0;
  let overdueUnbilledCount = 0;
  let patronsWithWaReady = 0;

  const validationByPatronId = new Map<string, PatronPiutangValidationResult>();
  const masterJenisMap = new Map<string, string>();
  jenisPerubahanList.forEach((j) => {
    if (j.nama?.trim()) {
      masterJenisMap.set(norm(j.nama), j.nama.trim());
    }
  });

  patrons.forEach((patron) => {
    const isActive = isPatronCurrentlyActive(patron);
    const isBlacklisted = isPatronEntityBlacklisted(
      patron,
      identitasList,
      organisasiList
    );
    const validation = validateAndCalculatePatronPiutang(
      patron,
      effectiveDonasiOrders,
      mutasiItems
    );
    validationByPatronId.set(patron.id, validation);

    // =========================================================================
    // PILLAR 1: KONTAK WA, IDENTITAS & PROTEKSI BLACKLIST
    // =========================================================================
    const rawOwnPhone =
      patron.nomorHp && patron.nomorHp.trim() !== '-' ? patron.nomorHp.trim() : '';
    const resolvedCrossPhone = resolvePatronContactPhone(
      patron,
      identitasList,
      organisasiList
    );
    const normalizedCross = normalizeWhatsappPhone(resolvedCrossPhone);
    const normalizedOwn = normalizeWhatsappPhone(rawOwnPhone);

    if (normalizedCross) {
      patronsWithWaReady += 1;
    }

    if (!rawOwnPhone && resolvedCrossPhone && normalizedCross) {
      contactIssues.push({
        id: `p1-phone-pull-${patron.id}`,
        issueType: 'missing_phone_resolvable',
        severity: validation.piutang < 0 || isActive ? 'kritis' : 'peringatan',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Nomor HP Kosong (Tersedia di Identitas) · ${patron.namaDonatur}`,
        reason: `Profil patron belum menyimpan nomor HP, namun terdeteksi nomor ${resolvedCrossPhone} pada master Identitas/Organisasi.`,
        canAutoFix: true,
        resolvedPhone: resolvedCrossPhone,
        normalizedPhone: normalizedCross,
      });
    } else if (!rawOwnPhone && !resolvedCrossPhone && isActive) {
      contactIssues.push({
        id: `p1-phone-missing-${patron.id}`,
        issueType: 'missing_phone_unlinked',
        severity: validation.piutang < 0 ? 'kritis' : 'peringatan',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Belum Ada Nomor WhatsApp · ${patron.namaDonatur}`,
        reason: `Donatur aktif (${patron.noDonatur || '-'}) belum memiliki nomor HP di profil patron maupun master Identitas.`,
        canAutoFix: false,
      });
    } else if (rawOwnPhone) {
      const hasFormatNoise = /[^\d]/.test(rawOwnPhone);
      const lacksStandardPrefix =
        !rawOwnPhone.startsWith('62') && !rawOwnPhone.startsWith('0');
      if ((hasFormatNoise || lacksStandardPrefix) && normalizedOwn) {
        contactIssues.push({
          id: `p1-phone-norm-${patron.id}`,
          issueType: 'unnormalized_phone',
          severity: 'info',
          patronId: patron.id,
          noDonatur: patron.noDonatur,
          namaDonatur: patron.namaDonatur,
          title: `Format Nomor WA Perlu Standarisasi · ${patron.namaDonatur}`,
          reason: `Nomor "${rawOwnPhone}" perlu dinormalisasi ke "${normalizedOwn}" agar klik kirim tagihan WA tidak gagal.`,
          canAutoFix: true,
          normalizedPhone: normalizedOwn,
        });
      }
    }

    // Check missing identitasId link
    const matchedIdent = identitasList.find((id) => {
      const pIdent = norm(patron.identitasId);
      const pNo = norm(patron.noDonatur);
      const pNama = norm(patron.namaDonatur);
      return (
        (pIdent && (norm(id.codeId) === pIdent || norm(id.id) === pIdent)) ||
        (pNo && norm(id.codeId) === pNo) ||
        (pNama && norm(id.namaLengkap) === pNama)
      );
    });
    if (
      matchedIdent &&
      (!patron.identitasId ||
        (patron.identitasId !== matchedIdent.codeId &&
          patron.identitasId !== matchedIdent.id))
    ) {
      contactIssues.push({
        id: `p1-ident-link-${patron.id}`,
        issueType: 'missing_identitas_link',
        severity: 'peringatan',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Tautan Identitas Belum Terisi · ${patron.namaDonatur}`,
        reason: `Profil dapat ditautkan ke Identitas ${matchedIdent.codeId || matchedIdent.id} (${matchedIdent.namaLengkap}).`,
        canAutoFix: true,
        matchedIdentitasId: matchedIdent.codeId || matchedIdent.id,
      });
    }

    // Check missing namaRekening (breaks CR bank matching)
    if (!patron.namaRekening || patron.namaRekening.trim() === '-') {
      contactIssues.push({
        id: `p1-rek-${patron.id}`,
        issueType: 'missing_nama_rekening',
        severity: 'peringatan',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Nama Rekening Pengirim Kosong · ${patron.namaDonatur}`,
        reason: `Kolom Nama Rekening kosong sehingga auto-matching mutasi bank CR kurang akurat.`,
        canAutoFix: Boolean(patron.namaDonatur?.trim()),
        suggestedRekeningName: patron.namaDonatur?.trim(),
      });
    }

    // Check Blacklist entity still active or reminder != No
    if (
      isBlacklisted &&
      (patron.statusAktif !== 'Tidak Aktif' ||
        (patron.reminder || '').trim().toLowerCase() !== 'no')
    ) {
      contactIssues.push({
        id: `p1-blacklist-${patron.id}`,
        issueType: 'blacklist_still_active',
        severity: 'kritis',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Entitas Blacklist Masih Aktif/Terjadwal Reminder · ${patron.namaDonatur}`,
        reason: `Tercatat Blacklist di master Identitas/Organisasi namun status aktif atau pengingat WA belum dimatikan.`,
        canAutoFix: true,
      });
    }

    // Check noDonatur padding / avatar completeness
    const trimmedNo = (patron.noDonatur || '').trim();
    const isNumericUnpadded = /^\d{1,4}$/.test(trimmedNo);
    if (isNumericUnpadded || !patron.avatarLetter || !patron.avatarBg) {
      contactIssues.push({
        id: `p1-nodon-${patron.id}`,
        issueType: 'unstandardized_no_donatur',
        severity: 'info',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Atribut Nomor Donatur/Avatar Belum Lengkap · ${patron.namaDonatur}`,
        reason: isNumericUnpadded
          ? `Nomor donatur "${trimmedNo}" dapat diseragamkan ke format 5 digit (${trimmedNo.padStart(5, '0')}).`
          : `Inisial/warna avatar kartu donatur masih kosong.`,
        canAutoFix: true,
        suggestedNoDonatur: isNumericUnpadded
          ? trimmedNo.padStart(5, '0')
          : trimmedNo,
      });
    }

    // =========================================================================
    // PILLAR 2: PIUTANG REALTIME, KOMITMEN & PEMUTIHAN
    // =========================================================================
    const storedPiutang = Number(patron.piutang || 0);
    const storedBulan = (patron.bulanPiutang || '-').trim();
    const expectedPiutang = Number(validation.piutang || 0);
    const expectedBulan = (validation.bulanPiutang || '-').trim();

    if (storedPiutang !== expectedPiutang || storedBulan !== expectedBulan) {
      const driftAmt = Math.abs(storedPiutang - expectedPiutang);
      totalPiutangDriftNominal += driftAmt;
      piutangIssues.push({
        id: `p2-drift-${patron.id}`,
        issueType: 'piutang_nominal_or_month_drift',
        severity: driftAmt > 0 ? 'kritis' : 'peringatan',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Selisih Piutang Tersimpan vs Realtime · ${patron.namaDonatur}`,
        reason: `Tersimpan Rp${Math.abs(storedPiutang).toLocaleString('id-ID')} (${storedBulan}), seharusnya Rp${Math.abs(expectedPiutang).toLocaleString('id-ID')} (${expectedBulan}).`,
        canAutoFix: true,
        expectedPiutang,
        expectedBulanPiutang: expectedBulan,
        storedPiutang,
        storedBulanPiutang: storedBulan,
      });
    }

    const jenisLower = (patron.jenisPerubahanDonasi || '').trim().toLowerCase();
    const hasDiputihkanArr = (patron.bulanDiputihkan?.length || 0) > 0;

    if (
      (jenisLower.includes('pemutihan') && !hasDiputihkanArr) ||
      (!jenisLower.includes('pemutihan') && hasDiputihkanArr)
    ) {
      const fromText = extractMonthsFromText(patron.bulanMulaiPerubahanDonasi);
      const suggestedMonths = hasDiputihkanArr
        ? patron.bulanDiputihkan!
        : fromText.length > 0
        ? fromText
        : validation.unpaidMonths.length > 0
        ? validation.unpaidMonths
        : validation.expectedMonths.slice(-1);

      piutangIssues.push({
        id: `p2-pemutihan-${patron.id}`,
        issueType: 'pemutihan_incomplete_months',
        severity: 'kritis',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Data Pemutihan Periode Belum Sinkron · ${patron.namaDonatur}`,
        reason: jenisLower.includes('pemutihan')
          ? `Jenis perubahan "Pemutihan" aktif namun daftar bulan diputihkan masih kosong.`
          : `Memiliki ${patron.bulanDiputihkan?.length} bulan diputihkan namun jenis perubahan belum tercatat "Pemutihan".`,
        canAutoFix: true,
        expectedPiutang,
        expectedBulanPiutang: expectedBulan,
        storedPiutang,
        storedBulanPiutang: storedBulan,
        suggestedDiputihkanMonths: suggestedMonths,
      });
    }

    if (
      jenisLower.includes('berhenti') &&
      (patron.statusAktif !== 'Tidak Aktif' || !patron.tanggalBerhenti)
    ) {
      piutangIssues.push({
        id: `p2-berhenti-${patron.id}`,
        issueType: 'berhenti_still_aktif',
        severity: 'kritis',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Status Berhenti Belum Menonaktifkan Komitmen · ${patron.namaDonatur}`,
        reason: `Tercatat perubahan "Berhenti" namun status aktif atau tanggal berhenti belum terkunci (masih menghitung piutang baru).`,
        canAutoFix: true,
        expectedPiutang,
        expectedBulanPiutang: expectedBulan,
        storedPiutang,
        storedBulanPiutang: storedBulan,
      });
    }

    if (
      patron.jenisPerubahanDonasi &&
      patron.jenisPerubahanDonasi.trim() !== '-' &&
      jenisPerubahanList.length > 0 &&
      !masterJenisMap.has(norm(patron.jenisPerubahanDonasi))
    ) {
      const candidateMaster = jenisPerubahanList.find(
        (j) =>
          norm(j.nama).includes(norm(patron.jenisPerubahanDonasi)) ||
          norm(patron.jenisPerubahanDonasi).includes(norm(j.nama))
      );
      piutangIssues.push({
        id: `p2-jns-unreg-${patron.id}`,
        issueType: 'unregistered_jenis_perubahan',
        severity: 'peringatan',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Label Jenis Perubahan Tidak Ada di Master · ${patron.namaDonatur}`,
        reason: `Label "${patron.jenisPerubahanDonasi}" belum terdaftar persis di master Jenis Perubahan Donasi.`,
        canAutoFix: Boolean(candidateMaster),
        expectedPiutang,
        expectedBulanPiutang: expectedBulan,
        storedPiutang,
        storedBulanPiutang: storedBulan,
        matchedMasterJenis: candidateMaster?.nama,
      });
    }

    if (
      Number(patron.donasiPerbulan || 0) <= 0 ||
      !patron.tanggalBergabung ||
      patron.tanggalBergabung.trim() === '-'
    ) {
      const fallbackJoin =
        patron.bulanMulaiDonasi && patron.bulanMulaiDonasi !== '-'
          ? patron.bulanMulaiDonasi
          : effectiveDonasiOrders.find((o) =>
              findMatchingPatronForOrder(o, [patron])
            )?.date || '15 Jan 2021';

      piutangIssues.push({
        id: `p2-commit-${patron.id}`,
        issueType: 'invalid_monthly_commitment',
        severity: 'peringatan',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Komitmen Bulanan / Tgl Gabung Tidak Lengkap · ${patron.namaDonatur}`,
        reason:
          Number(patron.donasiPerbulan || 0) <= 0
            ? `Nominal komitmen bulanan Rp0 sehingga perhitungan piutang otomatis tidak akurat.`
            : `Tanggal bergabung kosong; disarankan melengkapi dengan "${fallbackJoin}".`,
        canAutoFix: Number(patron.donasiPerbulan || 0) > 0,
        expectedPiutang,
        expectedBulanPiutang: expectedBulan,
        storedPiutang,
        storedBulanPiutang: storedBulan,
        suggestedJoinDate: fallbackJoin,
      });
    }

    // =========================================================================
    // PILLAR 4 (PER-PATRON): KEPATUHAN PENAGIHAN WA & JANJI BAYAR
    // =========================================================================
    const billingStatus = getPatronBillingStatus(patron, referenceDate);
    const hasHistoryArr =
      Array.isArray(patron.whatsappBillingHistory) &&
      patron.whatsappBillingHistory.length > 0;

    if (hasHistoryArr) {
      const sortedHist = [...patron.whatsappBillingHistory!].sort((a, b) =>
        (b.billedAt || '').localeCompare(a.billedAt || '')
      );
      const top = sortedHist[0];
      if (
        top &&
        (patron.lastWhatsappBilledAt !== top.billedAt ||
          patron.lastWhatsappBilledAmount !== top.nominalTagihan ||
          patron.lastWhatsappBilledBulan !== top.bulanPiutang)
      ) {
        billingComplianceIssues.push({
          id: `p4-wahist-${patron.id}`,
          issueType: 'wa_history_metadata_drift',
          severity: 'info',
          patronId: patron.id,
          noDonatur: patron.noDonatur,
          namaDonatur: patron.namaDonatur,
          title: `Ringkasan Tagihan WA Tidak Sinkron dgn Riwayat · ${patron.namaDonatur}`,
          reason: `Metadata tagihan terakhir berbeda dengan entri terbaru pada riwayat tagihan WhatsApp.`,
          amount: Math.abs(validation.piutang || 0),
          canAutoFix: true,
        });
      }
    } else if (patron.lastWhatsappBilledAt) {
      billingComplianceIssues.push({
        id: `p4-wahist-backfill-${patron.id}`,
        issueType: 'wa_history_metadata_drift',
        severity: 'info',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Riwayat Array Tagihan WA Belum Terbentuk · ${patron.namaDonatur}`,
        reason: `Memiliki cap waktu tagihan terakhir (${billingStatus.compactDateLabel}) namun daftar riwayat masih kosong.`,
        amount: Math.abs(validation.piutang || 0),
        canAutoFix: true,
      });
    }

    // Check promisedPayDate overdue
    const promiseStatus = patron.commitmentFollowUp?.status;
    const promiseDateMs = parseIndoOrIsoDateToMs(
      patron.commitmentFollowUp?.promisedPayDate
    );
    if (
      validation.piutang < 0 &&
      (promiseStatus === 'dijadwalkan' || promiseStatus === 'menunggu_transfer') &&
      promiseDateMs !== null &&
      promiseDateMs < referenceDate.getTime() - 86400000
    ) {
      overduePromiseCount += 1;
      billingComplianceIssues.push({
        id: `p4-promise-${patron.id}`,
        issueType: 'promised_pay_date_overdue',
        severity: 'kritis',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Janji Bayar Melewati Tenggat (${patron.commitmentFollowUp?.promisedPayDate}) · ${patron.namaDonatur}`,
        reason: `Masih memiliki piutang Rp${Math.abs(validation.piutang).toLocaleString('id-ID')} setelah melewati tanggal janji transfer.`,
        amount: Math.abs(validation.piutang),
        canAutoFix: true,
        recommendedTone: 'pengingat',
      });
    } else if (
      isActive &&
      !isBlacklisted &&
      (patron.reminder || '').trim().toLowerCase() !== 'no' &&
      validation.piutang < 0 &&
      !billingStatus.isBilledThisMonth
    ) {
      overdueUnbilledCount += 1;
      billingComplianceIssues.push({
        id: `p4-unbilled-${patron.id}`,
        issueType: 'overdue_unbilled_this_period',
        severity: validation.totalUnpaidMonths >= 2 ? 'kritis' : 'peringatan',
        patronId: patron.id,
        noDonatur: patron.noDonatur,
        namaDonatur: patron.namaDonatur,
        title: `Menunggak ${validation.totalUnpaidMonths} Bulan Belum Ditagih WA · ${patron.namaDonatur}`,
        reason: `Periode piutang: ${validation.bulanPiutang} sebesar Rp${Math.abs(validation.piutang).toLocaleString('id-ID')}.`,
        amount: Math.abs(validation.piutang),
        canAutoFix: false,
        recommendedTone:
          validation.totalUnpaidMonths >= 3
            ? 'tegas'
            : validation.totalUnpaidMonths === 2
            ? 'pengingat'
            : 'ramah',
      });
    }
  });

  // =========================================================================
  // PILLAR 3: REKONSILIASI MUTASI CR, D-DONASI PATRON & PELIMPAHAN JASA
  // =========================================================================
  automationDigest.mutasiMatches.forEach((match) => {
    reconciliationIssues.push({
      id: `p3-mutmatch-${match.id}`,
      issueType: 'mutasi_cr_unreconciled_patron',
      severity: 'kritis',
      patronId: match.patron.id,
      mutasiId: match.mutasi.id,
      title: `Mutasi CR Bank Cocok dgn Patron (${match.confidence}%) · ${match.patron.namaDonatur}`,
      reason: `${match.mutasi.bankAccount} (${match.mutasi.date}) senilai Rp${match.remainingMutasiAmount.toLocaleString('id-ID')} (${match.monthsLabel}) belum dicatat sebagai D-DONASI lunas.`,
      amount: match.remainingMutasiAmount,
      canAutoFix: true,
      mutasiMatch: match,
    });
  });

  effectiveDonasiOrders.forEach((order) => {
    if (!isPatronDonasiOrder(order)) return;
    const matchedPatron = findMatchingPatronForOrder(order, patrons);
    const allItems = [...(order.items || []), ...(order.extraItems || [])];
    const orderNominal = parseOrderTotalNominal(order);

    const patronItemMissingCoa = allItems.some(
      (it) =>
        (it.name.toLowerCase().includes('patron') ||
          (it.category || '').toLowerCase().includes('patron')) &&
        (!it.coaNoAkun || !it.posPemasukan)
    );
    if (patronItemMissingCoa) {
      reconciliationIssues.push({
        id: `p3-coa-${order.id}`,
        issueType: 'donasi_order_missing_coa_or_pos',
        severity: 'peringatan',
        patronId: matchedPatron?.id,
        orderId: order.id,
        title: `D-DONASI Patron Belum Punya COA/Pos · ${order.orderNumber}`,
        reason: `Item Donasi Patron Rutin pada transaksi ${order.namaDonatur?.name || order.customerId} belum terisi COA 49997 & Pos Pemasukan YPPLN.`,
        amount: orderNominal,
        canAutoFix: true,
      });
    }

    const { count: linkedMutasiCount, totalCr } = getOrderLinkedMutasiCrTotal(
      order,
      mutasiItems
    );
    const sayPaidTotal = (order.sayPaidData || []).reduce(
      (s, sp) => s + Math.abs(Number(sp.nominal || 0)),
      0
    );
    const badge0Paid =
      (order.statusBadges?.[0] || '').trim().toLowerCase() === 'paid';
    const badge1Paid =
      (order.statusBadges?.[1] || '').trim().toLowerCase() === 'paid';

    if (
      orderNominal > 0 &&
      linkedMutasiCount > 0 &&
      totalCr >= orderNominal - 1 &&
      (!badge0Paid || !badge1Paid)
    ) {
      reconciliationIssues.push({
        id: `p3-badge-${order.id}`,
        issueType: 'donasi_order_paid_not_synced_badge',
        severity: 'peringatan',
        patronId: matchedPatron?.id,
        orderId: order.id,
        title: `Status Lunas D-DONASI Belum Terkunci Walau Mutasi CR Lengkap · ${order.orderNumber}`,
        reason: `Mutasi bank sudah menutupi Rp${totalCr.toLocaleString('id-ID')}, namun badge status lunas belum lengkap ['Paid', 'Paid'].`,
        amount: orderNominal,
        canAutoFix: true,
      });
    } else if (
      orderNominal > 0 &&
      (badge0Paid || sayPaidTotal > 0) &&
      !badge1Paid &&
      linkedMutasiCount === 0
    ) {
      reconciliationIssues.push({
        id: `p3-unlinked-${order.id}`,
        issueType: 'donasi_order_unlinked_saypaid',
        severity: 'kritis',
        patronId: matchedPatron?.id,
        orderId: order.id,
        title: `D-DONASI Patron Sudah Say Paid Belum Konek Mutasi · ${order.orderNumber}`,
        reason: `Transaksi ${order.namaDonatur?.name || order.customerId} (Rp${orderNominal.toLocaleString('id-ID')}) belum terhubung ke mutasi bank CR sehingga belum mengurangi piutang realtime.`,
        amount: orderNominal,
        canAutoFix: false,
      });
    }

    // Check Pelimpahan Jasa completeness against Patron profile
    if (
      matchedPatron &&
      Array.isArray(matchedPatron.pelimpahanJasa) &&
      matchedPatron.pelimpahanJasa.length > 0
    ) {
      const orderNames =
        order.pelimpahanJasa?.allNames && order.pelimpahanJasa.allNames.length > 0
          ? order.pelimpahanJasa.allNames
          : order.pelimpahanJasa?.name && order.pelimpahanJasa.name !== '-'
          ? [order.pelimpahanJasa.name]
          : [];
      const orderNameSet = new Set(orderNames.map((n) => norm(n)));
      const missingPelimpahan = matchedPatron.pelimpahanJasa.filter(
        (n) => n.trim() && !orderNameSet.has(norm(n))
      );
      if (missingPelimpahan.length > 0) {
        reconciliationIssues.push({
          id: `p3-pelimpahan-${order.id}`,
          issueType: 'donasi_order_pelimpahan_drift',
          severity: 'info',
          patronId: matchedPatron.id,
          orderId: order.id,
          title: `Daftar Pelimpahan Jasa Tertinggal dari Profil Patron · ${order.orderNumber}`,
          reason: `Profil ${matchedPatron.namaDonatur} mencantumkan ${matchedPatron.pelimpahanJasa.join(', ')}, belum lengkap di transaksi D-DONASI.`,
          amount: orderNominal,
          canAutoFix: true,
          expectedPelimpahanNames: matchedPatron.pelimpahanJasa,
        });
      }
    }
  });

  // Pillar 4 (Global Master): Jenis Perubahan completeness
  const existingMasterSet = new Set(
    jenisPerubahanList.map((j) => norm(j.nama)).filter(Boolean)
  );
  const missingMasterNames = STANDARD_JENIS_PERUBAHAN_PATRON.filter(
    (std) => !existingMasterSet.has(norm(std))
  );
  const hasDuplicatesOrBlank =
    jenisPerubahanList.some((j) => !j.nama?.trim()) ||
    existingMasterSet.size < jenisPerubahanList.length;

  if (missingMasterNames.length > 0 || hasDuplicatesOrBlank) {
    billingComplianceIssues.push({
      id: 'p4-master-jenis-perubahan',
      issueType: 'master_jenis_perubahan_incomplete',
      severity: 'peringatan',
      title: 'Master Jenis Perubahan Donasi Belum Lengkap / Duplikat',
      reason:
        missingMasterNames.length > 0
          ? `Belum tersedia opsi baku: ${missingMasterNames.join(', ')}.`
          : 'Terdapat entri duplikat atau kosong pada master Jenis Perubahan Donasi.',
      amount: 0,
      canAutoFix: true,
      missingMasterNames,
    });
  }

  const totalUnreconciledMutasiNominal = automationDigest.mutasiMatches.reduce(
    (sum, m) => sum + m.remainingMutasiAmount,
    0
  );

  const allIssues = [
    ...contactIssues,
    ...piutangIssues,
    ...reconciliationIssues,
    ...billingComplianceIssues,
  ];
  const autoFixableCount = allIssues.filter((i) => i.canAutoFix).length;
  const waContactReadinessPct =
    patrons.length > 0
      ? Math.round((patronsWithWaReady / patrons.length) * 100)
      : 100;

  return {
    contactIssues,
    piutangIssues,
    reconciliationIssues,
    billingComplianceIssues,
    automationDigest,
    pillar1IssueCount: contactIssues.length,
    pillar2IssueCount: piutangIssues.length,
    pillar3IssueCount: reconciliationIssues.length,
    pillar4IssueCount: billingComplianceIssues.length,
    totalIssues: allIssues.length,
    autoFixableCount,
    totalPiutangDriftNominal,
    totalUnreconciledMutasiNominal,
    overduePromiseCount,
    overdueUnbilledCount,
    waContactReadinessPct,
    effectiveDonasiOrders,
  };
}

// =============================================================================
// 1-CLICK DETERMINISTIC REPAIR EXECUTORS
// =============================================================================

export function executeOneClickHealPatronContactsAndBlacklist(params: {
  issues: PatronContactIdentityIssue[];
  patrons: DharmaPatronRutinItem[];
  onUpdatePatrons?: (updated: DharmaPatronRutinItem[]) => void;
  actorName?: string;
}): {
  phoneFilledCount: number;
  phoneNormalizedCount: number;
  blacklistSecuredCount: number;
  metadataFixedCount: number;
} {
  const {
    issues,
    patrons,
    onUpdatePatrons,
    actorName = 'Admin Dharma Patron',
  } = params;

  const byPatron = new Map<string, PatronContactIdentityIssue[]>();
  issues.forEach((iss) => {
    if (!iss.canAutoFix) return;
    const arr = byPatron.get(iss.patronId) || [];
    arr.push(iss);
    byPatron.set(iss.patronId, arr);
  });

  let phoneFilledCount = 0;
  let phoneNormalizedCount = 0;
  let blacklistSecuredCount = 0;
  let metadataFixedCount = 0;

  const updated = patrons.map((p, idx) => {
    const pIssues = byPatron.get(p.id);
    if (!pIssues || pIssues.length === 0) return p;

    const next: DharmaPatronRutinItem = { ...p };
    pIssues.forEach((iss) => {
      if (iss.issueType === 'missing_phone_resolvable' && iss.normalizedPhone) {
        next.nomorHp = iss.normalizedPhone;
        phoneFilledCount += 1;
      } else if (iss.issueType === 'unnormalized_phone' && iss.normalizedPhone) {
        next.nomorHp = iss.normalizedPhone;
        phoneNormalizedCount += 1;
      } else if (iss.issueType === 'missing_identitas_link' && iss.matchedIdentitasId) {
        next.identitasId = iss.matchedIdentitasId;
        metadataFixedCount += 1;
      } else if (iss.issueType === 'missing_nama_rekening' && iss.suggestedRekeningName) {
        next.namaRekening = iss.suggestedRekeningName;
        metadataFixedCount += 1;
      } else if (iss.issueType === 'blacklist_still_active') {
        next.statusAktif = 'Tidak Aktif';
        next.reminder = 'No';
        if (!next.tanggalBerhenti) next.tanggalBerhenti = formatTodayIndo();
        blacklistSecuredCount += 1;
      } else if (iss.issueType === 'unstandardized_no_donatur') {
        if (iss.suggestedNoDonatur && iss.suggestedNoDonatur !== next.noDonatur) {
          next.noDonatur = iss.suggestedNoDonatur;
        }
        if (!next.avatarLetter && next.namaDonatur) {
          next.avatarLetter = next.namaDonatur.trim().charAt(0).toUpperCase();
        }
        if (!next.avatarBg) {
          next.avatarBg = AVATAR_PALETTE[idx % AVATAR_PALETTE.length];
        }
        metadataFixedCount += 1;
      }
    });
    return next;
  });

  if (
    onUpdatePatrons &&
    phoneFilledCount +
      phoneNormalizedCount +
      blacklistSecuredCount +
      metadataFixedCount >
      0
  ) {
    onUpdatePatrons(updated);
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: 'DPR-AUDIT-P1',
      recordTitle: 'Audit Kontak WA, Identitas & Proteksi Blacklist',
      actionType: 'Ubah',
      field: 'Kelengkapan Kontak & Proteksi Patron',
      oldValue: `${issues.filter((i) => i.canAutoFix).length} temuan`,
      newValue: `${phoneFilledCount} HP terisi, ${phoneNormalizedCount} normalisasi WA, ${blacklistSecuredCount} proteksi blacklist`,
      alasan: 'Perbaikan 1-klik Pilar 1 Kendali Dharma Patron',
      author: actorName,
    });
    emitDharmaPatronAuditUpdated();
  }

  return {
    phoneFilledCount,
    phoneNormalizedCount,
    blacklistSecuredCount,
    metadataFixedCount,
  };
}

export function executeOneClickSyncPatronPiutangAndPemutihan(params: {
  issues: PatronPiutangLifecycleIssue[];
  patrons: DharmaPatronRutinItem[];
  donasiOrders?: DonasiOrder[];
  mutasiItems?: MutasiItem[];
  onUpdatePatrons?: (updated: DharmaPatronRutinItem[]) => void;
  actorName?: string;
}): {
  piutangSyncedCount: number;
  pemutihanFixedCount: number;
  berhentiLockedCount: number;
  metadataFixedCount: number;
} {
  const {
    issues,
    patrons,
    donasiOrders = [],
    mutasiItems = [],
    onUpdatePatrons,
    actorName = 'Admin Piutang Patron',
  } = params;

  const effectiveOrders = mergeEffectiveDonasiOrders(donasiOrders);
  const byPatron = new Map<string, PatronPiutangLifecycleIssue[]>();
  issues.forEach((iss) => {
    if (!iss.canAutoFix) return;
    const arr = byPatron.get(iss.patronId) || [];
    arr.push(iss);
    byPatron.set(iss.patronId, arr);
  });

  let piutangSyncedCount = 0;
  let pemutihanFixedCount = 0;
  let berhentiLockedCount = 0;
  let metadataFixedCount = 0;

  const updated = patrons.map((p) => {
    const pIssues = byPatron.get(p.id);
    if (!pIssues || pIssues.length === 0) return p;

    const next: DharmaPatronRutinItem = { ...p };

    pIssues.forEach((iss) => {
      if (iss.issueType === 'pemutihan_incomplete_months') {
        next.jenisPerubahanDonasi = 'Pemutihan';
        if (iss.suggestedDiputihkanMonths && iss.suggestedDiputihkanMonths.length > 0) {
          next.bulanDiputihkan = iss.suggestedDiputihkanMonths;
        }
        pemutihanFixedCount += 1;
      } else if (iss.issueType === 'berhenti_still_aktif') {
        next.statusAktif = 'Tidak Aktif';
        next.reminder = 'No';
        if (!next.tanggalBerhenti) {
          next.tanggalBerhenti =
            next.bulanMulaiPerubahanDonasi && next.bulanMulaiPerubahanDonasi !== '-'
              ? next.bulanMulaiPerubahanDonasi
              : formatTodayIndo();
        }
        berhentiLockedCount += 1;
      } else if (
        iss.issueType === 'unregistered_jenis_perubahan' &&
        iss.matchedMasterJenis
      ) {
        next.jenisPerubahanDonasi = iss.matchedMasterJenis;
        metadataFixedCount += 1;
      } else if (iss.issueType === 'invalid_monthly_commitment' && iss.suggestedJoinDate) {
        next.tanggalBergabung = iss.suggestedJoinDate;
        metadataFixedCount += 1;
      }
    });

    // Always re-evaluate piutang after lifecycle/pemutihan repair
    const recalc = validateAndCalculatePatronPiutang(
      next,
      effectiveOrders,
      mutasiItems
    );
    if (
      next.piutang !== recalc.piutang ||
      (next.bulanPiutang || '-') !== (recalc.bulanPiutang || '-')
    ) {
      next.piutang = recalc.piutang;
      next.bulanPiutang = recalc.bulanPiutang;
      piutangSyncedCount += 1;
    }

    return next;
  });

  if (
    onUpdatePatrons &&
    piutangSyncedCount +
      pemutihanFixedCount +
      berhentiLockedCount +
      metadataFixedCount >
      0
  ) {
    onUpdatePatrons(updated);
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: 'DPR-AUDIT-P2',
      recordTitle: 'Sinkronisasi Piutang Realtime & Pemutihan Patron',
      actionType: 'Ubah',
      field: 'Saldo Piutang & Status Komitmen',
      oldValue: `${issues.filter((i) => i.canAutoFix).length} ketidaksesuaian`,
      newValue: `${piutangSyncedCount} piutang disamakan, ${pemutihanFixedCount} pemutihan, ${berhentiLockedCount} berhenti dikunci`,
      alasan: 'Perbaikan 1-klik Pilar 2 Kendali Dharma Patron',
      author: actorName,
    });
    emitDharmaPatronAuditUpdated();
  }

  return {
    piutangSyncedCount,
    pemutihanFixedCount,
    berhentiLockedCount,
    metadataFixedCount,
  };
}

export function executeOneClickReconcilePatronMutasiAndDonasi(params: {
  issues: PatronReconciliationAuditIssue[];
  patrons: DharmaPatronRutinItem[];
  donasiOrders: DonasiOrder[];
  mutasiItems: MutasiItem[];
  onUpdatePatrons?: (updated: DharmaPatronRutinItem[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  actorName?: string;
}): {
  mutasiMatchedCount: number;
  coaFixedCount: number;
  badgeSyncedCount: number;
  pelimpahanSyncedCount: number;
} {
  const {
    issues,
    patrons,
    donasiOrders,
    mutasiItems,
    onUpdatePatrons,
    onUpdateDonasiOrders,
    onUpdateMutasiItems,
    actorName = 'Tim Keuangan YPPLN',
  } = params;

  const effectiveOrders = mergeEffectiveDonasiOrders(donasiOrders);
  let nextOrders = [...effectiveOrders];
  let nextMutasi = [...mutasiItems];
  const reconciledPatronIds = new Set<string>();
  const nowIso = new Date().toISOString();

  let mutasiMatchedCount = 0;
  let coaFixedCount = 0;
  let badgeSyncedCount = 0;
  let pelimpahanSyncedCount = 0;

  // 1. Mutasi CR auto-match to new paid D-DONASI
  const mutasiMatchesToRun: PatronMutasiMatchItem[] = [];
  issues.forEach((iss) => {
    if (iss.issueType === 'mutasi_cr_unreconciled_patron' && iss.mutasiMatch) {
      mutasiMatchesToRun.push(iss.mutasiMatch);
    }
  });

  if (mutasiMatchesToRun.length > 0) {
    const newOrders: DonasiOrder[] = [];
    const mutasiPatchMap = new Map<string, MutasiItem>();
    mutasiMatchesToRun.forEach((m) => {
      const { newOrder, updatedMutasi } = buildAutoPatronDonasiAndMutasiLink({
        match: m,
        actorName,
      });
      newOrders.push(newOrder);
      mutasiPatchMap.set(updatedMutasi.id, updatedMutasi);
      reconciledPatronIds.add(m.patron.id);
      mutasiMatchedCount += 1;
    });
    nextOrders = [...newOrders, ...nextOrders];
    nextMutasi = nextMutasi.map((m) => mutasiPatchMap.get(m.id) || m);
  }

  // 2. Patch existing D-DONASI orders (COA/Pos, Paid badges, Pelimpahan Jasa)
  const orderIssuesMap = new Map<string, PatronReconciliationAuditIssue[]>();
  issues.forEach((iss) => {
    if (iss.canAutoFix && iss.orderId) {
      const arr = orderIssuesMap.get(iss.orderId) || [];
      arr.push(iss);
      orderIssuesMap.set(iss.orderId, arr);
    }
  });

  nextOrders = nextOrders.map((ord) => {
    const oIssues = orderIssuesMap.get(ord.id);
    if (!oIssues || oIssues.length === 0) return ord;

    const nextOrd: DonasiOrder = { ...ord };

    oIssues.forEach((iss) => {
      if (iss.issueType === 'donasi_order_missing_coa_or_pos') {
        const patchItem = (it: typeof nextOrd.items[number]) => {
          if (
            it.name.toLowerCase().includes('patron') ||
            (it.category || '').toLowerCase().includes('patron')
          ) {
            return {
              ...it,
              coaNoAkun: it.coaNoAkun || '49997',
              coaNamaAkun: it.coaNamaAkun || 'Pendapatan Dana Dharma Patron',
              posPemasukan: it.posPemasukan || 'Pemasukan YPPLN',
            };
          }
          return it;
        };
        nextOrd.items = (nextOrd.items || []).map(patchItem);
        if (nextOrd.extraItems) {
          nextOrd.extraItems = nextOrd.extraItems.map(patchItem);
        }
        coaFixedCount += 1;
      } else if (iss.issueType === 'donasi_order_paid_not_synced_badge') {
        nextOrd.statusBadges = ['Paid', 'Paid'];
        badgeSyncedCount += 1;
      } else if (
        iss.issueType === 'donasi_order_pelimpahan_drift' &&
        iss.expectedPelimpahanNames &&
        iss.expectedPelimpahanNames.length > 0
      ) {
        const merged = Array.from(
          new Set([
            ...(nextOrd.pelimpahanJasa?.allNames || []),
            ...iss.expectedPelimpahanNames,
          ])
        ).filter((n) => n && n.trim() !== '-');
        nextOrd.pelimpahanJasa = {
          badges:
            merged.length > 1
              ? ['Sinkron', `+ ${merged.length - 1} Nama`]
              : ['Sinkron'],
          name: merged[0] || nextOrd.namaDonatur?.name || '-',
          allNames: merged,
        };
        pelimpahanSyncedCount += 1;
      }
    });

    return nextOrd;
  });

  const totalActions =
    mutasiMatchedCount + coaFixedCount + badgeSyncedCount + pelimpahanSyncedCount;

  if (totalActions > 0) {
    if (onUpdateDonasiOrders) {
      onUpdateDonasiOrders(nextOrders);
    }
    if (onUpdateMutasiItems && mutasiMatchedCount > 0) {
      onUpdateMutasiItems(nextMutasi);
    }
    if (onUpdatePatrons) {
      const nextPatrons = patrons.map((p) => {
        const recalc = validateAndCalculatePatronPiutang(
          p,
          nextOrders,
          nextMutasi
        );
        const touched = reconciledPatronIds.has(p.id);
        return {
          ...p,
          piutang: recalc.piutang,
          bulanPiutang: recalc.bulanPiutang,
          ...(touched ? { lastAutoReconciledAt: nowIso } : {}),
        };
      });
      onUpdatePatrons(nextPatrons);
    }

    dispatchAuditEvent({
      module: 'DONASI',
      recordId: 'DPR-AUDIT-P3',
      recordTitle: 'Rekonsiliasi Mutasi CR, D-DONASI Patron & Pelimpahan Jasa',
      actionType: 'Status Bayar',
      field: 'Sinkronisasi Transaksi & Mutasi Patron',
      oldValue: `${issues.filter((i) => i.canAutoFix).length} isu rekonsiliasi`,
      newValue: `${mutasiMatchedCount} mutasi CR dilunaskan, ${coaFixedCount} COA 49997, ${badgeSyncedCount} status lunas, ${pelimpahanSyncedCount} pelimpahan jasa`,
      alasan: 'Perbaikan 1-klik Pilar 3 Kendali Dharma Patron',
      author: actorName,
    });
    emitDharmaPatronAuditUpdated();
  }

  return {
    mutasiMatchedCount,
    coaFixedCount,
    badgeSyncedCount,
    pelimpahanSyncedCount,
  };
}

export function executeOneClickHealBillingComplianceAndMaster(params: {
  issues: PatronBillingComplianceIssue[];
  patrons: DharmaPatronRutinItem[];
  jenisPerubahanList: JenisPerubahanDharmaPatronItem[];
  onUpdatePatrons?: (updated: DharmaPatronRutinItem[]) => void;
  onUpdateJenisPerubahan?: (updated: JenisPerubahanDharmaPatronItem[]) => void;
  actorName?: string;
}): {
  waHistorySyncedCount: number;
  promiseEscalatedCount: number;
  masterSeededCount: number;
} {
  const {
    issues,
    patrons,
    jenisPerubahanList,
    onUpdatePatrons,
    onUpdateJenisPerubahan,
    actorName = 'Admin Kepatuhan Patron',
  } = params;

  const byPatron = new Map<string, PatronBillingComplianceIssue[]>();
  let fixMasterFlag = false;
  let missingMaster: string[] = [];

  issues.forEach((iss) => {
    if (!iss.canAutoFix) return;
    if (iss.issueType === 'master_jenis_perubahan_incomplete') {
      fixMasterFlag = true;
      missingMaster = iss.missingMasterNames || [];
    } else if (iss.patronId) {
      const arr = byPatron.get(iss.patronId) || [];
      arr.push(iss);
      byPatron.set(iss.patronId, arr);
    }
  });

  let waHistorySyncedCount = 0;
  let promiseEscalatedCount = 0;
  let masterSeededCount = 0;

  if (onUpdatePatrons && byPatron.size > 0) {
    const nextPatrons = patrons.map((p) => {
      const pIssues = byPatron.get(p.id);
      if (!pIssues || pIssues.length === 0) return p;

      const next: DharmaPatronRutinItem = { ...p };
      pIssues.forEach((iss) => {
        if (iss.issueType === 'wa_history_metadata_drift') {
          if (
            Array.isArray(next.whatsappBillingHistory) &&
            next.whatsappBillingHistory.length > 0
          ) {
            const top = [...next.whatsappBillingHistory].sort((a, b) =>
              (b.billedAt || '').localeCompare(a.billedAt || '')
            )[0];
            if (top) {
              next.lastWhatsappBilledAt = top.billedAt;
              next.lastWhatsappBilledBy = top.billedBy;
              next.lastWhatsappBilledPhone = top.phone;
              next.lastWhatsappBilledAmount = top.nominalTagihan;
              next.lastWhatsappBilledBulan = top.bulanPiutang;
              waHistorySyncedCount += 1;
            }
          } else if (next.lastWhatsappBilledAt) {
            const synthEntry: PatronWhatsappBillingLog = {
              id: `wa-hist-${next.id}-${Date.now()}`,
              billedAt: next.lastWhatsappBilledAt,
              billedBy: next.lastWhatsappBilledBy || actorName,
              phone: next.lastWhatsappBilledPhone || next.nomorHp || '-',
              tone: 'ramah',
              nominalTagihan:
                next.lastWhatsappBilledAmount ?? Math.abs(next.piutang || 0),
              bulanPiutang: next.lastWhatsappBilledBulan || next.bulanPiutang || '-',
              messagePreview: `Rekam riwayat penagihan WA (${next.lastWhatsappBilledBulan || next.bulanPiutang || 'periode berjalan'})`,
              channel: 'manual_mark',
            };
            next.whatsappBillingHistory = [synthEntry];
            waHistorySyncedCount += 1;
          }
        } else if (iss.issueType === 'promised_pay_date_overdue') {
          next.commitmentFollowUp = {
            ...(next.commitmentFollowUp || { updatedAt: new Date().toISOString() }),
            status: 'berisiko_putus',
            note: `${next.commitmentFollowUp?.note ? `${next.commitmentFollowUp.note} · ` : ''}Melewati tenggat janji bayar`,
            updatedAt: new Date().toISOString(),
            updatedBy: actorName,
          };
          promiseEscalatedCount += 1;
        }
      });
      return next;
    });

    if (waHistorySyncedCount + promiseEscalatedCount > 0) {
      onUpdatePatrons(nextPatrons);
    }
  }

  if (onUpdateJenisPerubahan && fixMasterFlag) {
    const seen = new Set<string>();
    const cleaned: JenisPerubahanDharmaPatronItem[] = [];
    jenisPerubahanList.forEach((item) => {
      const key = norm(item.nama);
      if (key && !seen.has(key)) {
        seen.add(key);
        cleaned.push({ ...item, nama: item.nama.trim() });
      }
    });
    const toAdd =
      missingMaster.length > 0
        ? missingMaster
        : STANDARD_JENIS_PERUBAHAN_PATRON.filter((n) => !seen.has(norm(n)));
    toAdd.forEach((nama, idx) => {
      cleaned.push({
        id: `jp-auto-${Date.now()}-${idx}`,
        nama,
        createdAt: new Date().toISOString(),
      });
      masterSeededCount += 1;
    });
    if (masterSeededCount > 0 || cleaned.length !== jenisPerubahanList.length) {
      onUpdateJenisPerubahan(cleaned);
    }
  }

  if (waHistorySyncedCount + promiseEscalatedCount + masterSeededCount > 0) {
    dispatchAuditEvent({
      module: 'DONASI',
      recordId: 'DPR-AUDIT-P4',
      recordTitle: 'Kepatuhan Tagihan WA, Janji Bayar & Master Perubahan',
      actionType: 'Ubah',
      field: 'Sinkronisasi Riwayat WA & Master Jenis Perubahan',
      oldValue: `${issues.filter((i) => i.canAutoFix).length} temuan`,
      newValue: `${waHistorySyncedCount} riwayat WA, ${promiseEscalatedCount} eskalasi janji bayar, ${masterSeededCount} master perubahan`,
      alasan: 'Perbaikan 1-klik Pilar 4 Kendali Dharma Patron',
      author: actorName,
    });
    emitDharmaPatronAuditUpdated();
  }

  return {
    waHistorySyncedCount,
    promiseEscalatedCount,
    masterSeededCount,
  };
}
