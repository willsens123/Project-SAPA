import {
  JenisViaAjarItem,
  ViaTransaksiAjarItem,
} from '../viaAjarData';
import {
  JenisViaDonasiItem,
  ViaTransaksiDonasiItem,
} from '../viaDonasiData';
import {
  JenisViaSalurItem,
  ViaTransaksiSalurItem,
} from '../viaSalurData';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { RekeningItem, SayPaidRecord } from '../types';
import { KumpulanRekeningItem } from '../kumpulanRekeningData';
import { PosKeuanganItem } from '../posKeuanganData';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import { dispatchAuditEvent } from './auditEventBus';
import {
  formatDisplayKodeTransaksi,
  normalizeVia,
} from './kodeTransaksiHelper';

export const CHANNEL_VIA_REKENING_AUDIT_UPDATED_EVENT =
  'yppln_channel_via_rekening_audit_updated';

export function emitChannelViaRekeningAuditUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(CHANNEL_VIA_REKENING_AUDIT_UPDATED_EVENT)
    );
  }
}

export type ChannelAuditPillar =
  | 'channel_master'
  | 'order_routing'
  | 'rekening_master'
  | 'kumpulan_rekening';

export type ChannelAuditSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface ChannelAuditIssue {
  id: string;
  pillar: ChannelAuditPillar;
  division?: 'SALUR' | 'DONASI' | 'AJAR' | 'FINANCE';
  issueType:
    | 'missing_jenis_via_ref'
    | 'duplicate_via_name'
    | 'channel_mode_mismatch'
    | 'missing_via_metadata'
    | 'donasi_receipt_policy_gap'
    | 'order_missing_or_legacy_via'
    | 'order_unregistered_via'
    | 'order_code_prefix_drift'
    | 'saypaid_unknown_rekening'
    | 'duplicate_rekening_nomor'
    | 'rekening_bank_identity_mismatch'
    | 'rekening_unmapped_pos'
    | 'kumpulan_nonstandard_bank'
    | 'kumpulan_invalid_nomor_format'
    | 'kumpulan_duplicate_owner_rekening';
  severity: ChannelAuditSeverity;
  title: string;
  description: string;
  recommendation: string;
  canAutoFix: boolean;
  targetId: string;
  targetLabel: string;
}

export interface ChannelViaRekeningAuditDigest {
  channelMasterIssues: ChannelAuditIssue[];
  orderRoutingIssues: ChannelAuditIssue[];
  rekeningMasterIssues: ChannelAuditIssue[];
  kumpulanRekeningIssues: ChannelAuditIssue[];
  allIssues: ChannelAuditIssue[];
  totalIssueCount: number;
  autoFixableCount: number;
  criticalCount: number;
  highCount: number;
  summary: {
    totalViaCount: number;
    totalJenisViaCount: number;
    totalOrdersScanned: number;
    ordersWithValidViaPct: number;
    totalRekeningCount: number;
    uniqueRekeningCount: number;
    totalKumpulanCount: number;
  };
}

function norm(val?: string): string {
  return (val || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function digitsOnly(val?: string): string {
  return (val || '').replace(/\D/g, '');
}

function standardizeBankLabel(rawBank?: string): string {
  const clean = (rawBank || '').trim();
  if (!clean) return 'BCA';
  const upper = clean.toUpperCase();
  if (upper.includes('BCA')) return 'BCA';
  if (upper.includes('MANDIRI')) return 'Mandiri';
  if (upper.includes('BNI')) return 'BNI';
  if (upper.includes('BRI')) return 'BRI';
  if (upper.includes('BSI') || upper.includes('SYARIAH INDONESIA')) return 'BSI';
  if (upper.includes('PERMATA')) return 'Permata';
  if (upper.includes('CIMB') || upper.includes('NIAGA')) return 'CIMB Niaga';
  if (upper.includes('DANAMON')) return 'Danamon';
  if (upper.includes('JAGO')) return 'Bank Jago';
  if (upper.includes('BTN')) return 'BTN';
  if (upper.includes('OCBC')) return 'OCBC';
  if (upper.includes('PANIN')) return 'Panin';
  if (upper.includes('MEGA')) return 'Bank Mega';
  return clean;
}

function inferExpectedChannelMode(
  namaVia: string,
  jenisVia: string
): 'Online' | 'Offline' | null {
  const combined = `${namaVia} ${jenisVia}`.toLowerCase();
  if (
    /online|website|form|tokopedia|shopee|lazada|blibli|tiktok|instagram|facebook|media social|call center|whatsapp|zoom/.test(
      combined
    )
  ) {
    return 'Online';
  }
  if (/vihara|agen purna|stand$/.test(combined.trim()) && !/online/.test(combined)) {
    return 'Offline';
  }
  return null;
}

function inferBankProfile(nama: string, currentBankCode?: string): {
  bankCode: string;
  avatarLetter: string;
  bgColor: string;
} {
  const ref = `${nama} ${currentBankCode || ''}`.toUpperCase();
  if (ref.includes('MANDIRI')) {
    return { bankCode: 'Mandiri', avatarLetter: 'M', bgColor: '#8c52ad' };
  }
  if (ref.includes('BNI')) {
    return { bankCode: 'BNI', avatarLetter: 'B', bgColor: '#0f766e' };
  }
  if (ref.includes('BRI')) {
    return { bankCode: 'BRI', avatarLetter: 'B', bgColor: '#0284c7' };
  }
  if (ref.includes('BSI')) {
    return { bankCode: 'BSI', avatarLetter: 'B', bgColor: '#05828e' };
  }
  if (ref.includes('PERMATA')) {
    return { bankCode: 'Permata', avatarLetter: 'P', bgColor: '#0f766e' };
  }
  return { bankCode: 'BCA', avatarLetter: 'B', bgColor: '#0f827e' };
}

function resolveMatchedRekening(
  rawRekName: string | undefined,
  rekeningList: RekeningItem[]
): RekeningItem | null {
  const q = norm(rawRekName);
  if (!q) return null;
  const exact = rekeningList.find(
    (r) => norm(r.nama) === q || norm(r.id) === q || digitsOnly(r.nomorRekening) === digitsOnly(q)
  );
  if (exact) return exact;
  // Bank keyword partial match (e.g. "BCA" -> "BCA 888")
  const bankMatches = rekeningList.filter(
    (r) =>
      norm(r.nama).includes(q) ||
      q.includes(norm(r.nama)) ||
      (r.bankCode && q.includes(norm(r.bankCode)))
  );
  if (bankMatches.length > 0) return bankMatches[0];
  return null;
}

function deriveDistinctRekeningNomor(
  rek: RekeningItem,
  usedDigits: Set<string>,
  index: number
): string {
  const namaDigits = digitsOnly(rek.nama);
  const baseDigits = digitsOnly(rek.nomorRekening) || '0077119888';
  const profile = inferBankProfile(rek.nama, rek.bankCode);

  const candidates: string[] = [];
  if (namaDigits.length >= 3 && baseDigits.length >= 6) {
    candidates.push(
      `${baseDigits.slice(0, Math.max(4, baseDigits.length - namaDigits.length))}${namaDigits}`
    );
  }
  if (profile.bankCode === 'Mandiri') {
    candidates.push(`14000${baseDigits.slice(-8).padStart(8, '0')}`);
  } else if (profile.bankCode === 'BNI') {
    candidates.push(`08899${baseDigits.slice(-5).padStart(5, '0')}`);
  } else if (profile.bankCode === 'BRI') {
    candidates.push(`020601${baseDigits.slice(-9).padStart(9, '0')}`);
  }
  candidates.push(
    `${baseDigits.slice(0, Math.max(4, baseDigits.length - 3))}${String(300 + index * 17).slice(-3)}`
  );

  for (const cand of candidates) {
    if (cand.length >= 8 && !usedDigits.has(cand)) {
      return cand;
    }
  }

  let counter = 100 + index;
  while (counter < 999) {
    const fallback = `0077119${String(counter).padStart(3, '0')}`;
    if (!usedDigits.has(fallback)) return fallback;
    counter += 1;
  }
  return `0077119${String(Date.now()).slice(-3)}`;
}

function extractViaFromOrderNumber(orderNumber?: string): string {
  const raw = (orderNumber || '').trim();
  if (!raw) return '';
  const prefixMatch = raw.match(/^[SAD]-([^0-9]+?)\s+\d{6,}/i);
  if (prefixMatch && prefixMatch[1]) {
    return prefixMatch[1].trim();
  }
  const legacyMatch = raw.match(/^([A-Za-z]+)\s+\d{6,}/);
  if (legacyMatch && legacyMatch[1]) {
    return legacyMatch[1].trim();
  }
  return '';
}

export function buildChannelViaRekeningAuditDigest(params: {
  viaSalurList?: ViaTransaksiSalurItem[];
  jenisViaSalurList?: JenisViaSalurItem[];
  viaDonasiList?: ViaTransaksiDonasiItem[];
  jenisViaDonasiList?: JenisViaDonasiItem[];
  viaAjarList?: ViaTransaksiAjarItem[];
  jenisViaAjarList?: JenisViaAjarItem[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  rekeningList?: RekeningItem[];
  kumpulanRekeningList?: KumpulanRekeningItem[];
  posKeuanganList?: PosKeuanganItem[];
}): ChannelViaRekeningAuditDigest {
  const viaSalurList = params.viaSalurList || [];
  const jenisViaSalurList = params.jenisViaSalurList || [];
  const viaDonasiList = params.viaDonasiList || [];
  const jenisViaDonasiList = params.jenisViaDonasiList || [];
  const viaAjarList = params.viaAjarList || [];
  const jenisViaAjarList = params.jenisViaAjarList || [];
  const salurOrders = params.salurOrders || [];
  const donasiOrders = params.donasiOrders || [];
  const transaksiAjarList = params.transaksiAjarList || [];
  const rekeningList = params.rekeningList || [];
  const kumpulanRekeningList = params.kumpulanRekeningList || [];
  const posKeuanganList = params.posKeuanganList || [];

  const channelMasterIssues: ChannelAuditIssue[] = [];
  const orderRoutingIssues: ChannelAuditIssue[] = [];
  const rekeningMasterIssues: ChannelAuditIssue[] = [];
  const kumpulanRekeningIssues: ChannelAuditIssue[] = [];

  // ============================================================================
  // PILAR 1: MASTER VIA & JENIS VIA LINTAS DIVISI
  // ============================================================================
  const jenisSalurSet = new Set(jenisViaSalurList.map((j) => norm(j.namaJenisVia)));
  const seenSalurNames = new Map<string, ViaTransaksiSalurItem>();
  viaSalurList.forEach((v) => {
    const k = norm(v.namaVia);
    if (seenSalurNames.has(k)) {
      channelMasterIssues.push({
        id: `ch-dup-salur-${v.id}`,
        pillar: 'channel_master',
        division: 'SALUR',
        issueType: 'duplicate_via_name',
        severity: 'HIGH',
        title: `Duplikasi Via S-SALUR: ${v.namaVia}`,
        description: `Nama kanal "${v.namaVia}" tercatat lebih dari satu kali pada master Via S-SALUR.`,
        recommendation: 'Gabungkan duplikasi kanal agar pilihan di Form & Laporan konsisten.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    } else if (k) {
      seenSalurNames.set(k, v);
    }

    if (!v.jenisVia?.trim() || !jenisSalurSet.has(norm(v.jenisVia))) {
      channelMasterIssues.push({
        id: `ch-jenis-salur-${v.id}`,
        pillar: 'channel_master',
        division: 'SALUR',
        issueType: 'missing_jenis_via_ref',
        severity: 'HIGH',
        title: `Jenis Via belum terdaftar di S-SALUR: ${v.jenisVia || '(Kosong)'}`,
        description: `Via "${v.namaVia}" merujuk Jenis Via "${v.jenisVia || '-'}" yang tidak ada di master Jenis Via S-SALUR.`,
        recommendation: 'Daftarkan Jenis Via otomatis ke master Jenis Via S-SALUR.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }

    const expectedMode = inferExpectedChannelMode(v.namaVia, v.jenisVia);
    if (expectedMode && v.tipe !== expectedMode) {
      channelMasterIssues.push({
        id: `ch-mode-salur-${v.id}`,
        pillar: 'channel_master',
        division: 'SALUR',
        issueType: 'channel_mode_mismatch',
        severity: 'MEDIUM',
        title: `Ketidaksesuaian mode Online/Offline (${v.namaVia})`,
        description: `Kanal S-SALUR "${v.namaVia}" bertipe "${v.tipe}", seharusnya "${expectedMode}".`,
        recommendation: `Ubah tipe kanal menjadi ${expectedMode} agar analitik online/offline akurat.`,
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }
  });

  const jenisDonasiSet = new Set(jenisViaDonasiList.map((j) => norm(j.namaJenisVia)));
  const seenDonasiNames = new Map<string, ViaTransaksiDonasiItem>();
  viaDonasiList.forEach((v) => {
    const k = norm(v.namaVia);
    if (seenDonasiNames.has(k)) {
      channelMasterIssues.push({
        id: `ch-dup-donasi-${v.id}`,
        pillar: 'channel_master',
        division: 'DONASI',
        issueType: 'duplicate_via_name',
        severity: 'HIGH',
        title: `Duplikasi Via D-DONASI: ${v.namaVia}`,
        description: `Nama kanal "${v.namaVia}" tercatat ganda pada master Via D-DONASI.`,
        recommendation: 'Konsolidasikan entri ganda dengan mempertahankan flag Kirim Resi aktif.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    } else if (k) {
      seenDonasiNames.set(k, v);
    }

    if (!v.jenisVia?.trim() || !jenisDonasiSet.has(norm(v.jenisVia))) {
      channelMasterIssues.push({
        id: `ch-jenis-donasi-${v.id}`,
        pillar: 'channel_master',
        division: 'DONASI',
        issueType: 'missing_jenis_via_ref',
        severity: 'HIGH',
        title: `Jenis Via belum terdaftar di D-DONASI: ${v.jenisVia || '(Kosong)'}`,
        description: `Via "${v.namaVia}" merujuk Jenis Via "${v.jenisVia || '-'}" yang belum terdaftar.`,
        recommendation: 'Daftarkan Jenis Via ke master Jenis Via D-DONASI.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }

    const expectedMode = inferExpectedChannelMode(v.namaVia, v.jenisVia);
    if (expectedMode && v.onlineOffline !== expectedMode) {
      channelMasterIssues.push({
        id: `ch-mode-donasi-${v.id}`,
        pillar: 'channel_master',
        division: 'DONASI',
        issueType: 'channel_mode_mismatch',
        severity: 'MEDIUM',
        title: `Mode Online/Offline tidak sesuai (${v.namaVia})`,
        description: `Kanal D-DONASI "${v.namaVia}" bertipe "${v.onlineOffline}", seharusnya "${expectedMode}".`,
        recommendation: `Selaraskan ke mode ${expectedMode}.`,
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }

    if (!v.keterangan || !v.keterangan.trim()) {
      channelMasterIssues.push({
        id: `ch-meta-donasi-${v.id}`,
        pillar: 'channel_master',
        division: 'DONASI',
        issueType: 'missing_via_metadata',
        severity: 'LOW',
        title: `Keterangan Via D-DONASI kosong: ${v.namaVia}`,
        description: `Kanal "${v.namaVia}" belum memiliki keterangan operasional standar.`,
        recommendation: 'Isi keterangan standar berdasarkan jenis kanal.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }

    if (
      v.kirimResi === false &&
      /call center|patron hunter|stand$/i.test(`${v.namaVia} ${v.jenisVia}`.trim()) &&
      !/online event/i.test(v.namaVia)
    ) {
      channelMasterIssues.push({
        id: `ch-resi-donasi-${v.id}`,
        pillar: 'channel_master',
        division: 'DONASI',
        issueType: 'donasi_receipt_policy_gap',
        severity: 'MEDIUM',
        title: `Kirim Resi nonaktif pada kanal utama: ${v.namaVia}`,
        description: `Kanal "${v.namaVia}" (${v.jenisVia}) menonaktifkan pengiriman resi/tanda terima.`,
        recommendation: 'Aktifkan flag Kirim Resi untuk kepatuhan bukti terima donatur.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }
  });

  const jenisAjarSet = new Set(jenisViaAjarList.map((j) => norm(j.namaJenisVia)));
  const seenAjarNames = new Map<string, ViaTransaksiAjarItem>();
  viaAjarList.forEach((v) => {
    const k = norm(v.namaVia);
    if (seenAjarNames.has(k)) {
      channelMasterIssues.push({
        id: `ch-dup-ajar-${v.id}`,
        pillar: 'channel_master',
        division: 'AJAR',
        issueType: 'duplicate_via_name',
        severity: 'HIGH',
        title: `Duplikasi Via A-AJAR: ${v.namaVia}`,
        description: `Nama kanal "${v.namaVia}" tercatat lebih dari satu kali pada master Via A-AJAR.`,
        recommendation: 'Hapus duplikasi agar registrasi acara memilih 1 kanal tunggal.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    } else if (k) {
      seenAjarNames.set(k, v);
    }

    if (!v.jenisVia?.trim() || !jenisAjarSet.has(norm(v.jenisVia))) {
      channelMasterIssues.push({
        id: `ch-jenis-ajar-${v.id}`,
        pillar: 'channel_master',
        division: 'AJAR',
        issueType: 'missing_jenis_via_ref',
        severity: 'HIGH',
        title: `Jenis Via belum terdaftar di A-AJAR: ${v.jenisVia || '(Kosong)'}`,
        description: `Via "${v.namaVia}" merujuk Jenis Via "${v.jenisVia || '-'}" yang tidak ditemukan.`,
        recommendation: 'Daftarkan Jenis Via ke master Jenis Via A-AJAR.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }

    const expectedMode = inferExpectedChannelMode(v.namaVia, v.jenisVia);
    if (expectedMode && v.onlineOffline !== expectedMode) {
      channelMasterIssues.push({
        id: `ch-mode-ajar-${v.id}`,
        pillar: 'channel_master',
        division: 'AJAR',
        issueType: 'channel_mode_mismatch',
        severity: 'MEDIUM',
        title: `Mode Online/Offline tidak sesuai (${v.namaVia})`,
        description: `Kanal A-AJAR "${v.namaVia}" bertipe "${v.onlineOffline}", seharusnya "${expectedMode}".`,
        recommendation: `Selaraskan ke mode ${expectedMode}.`,
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }

    if (!v.keterangan || !v.keterangan.trim()) {
      channelMasterIssues.push({
        id: `ch-meta-ajar-${v.id}`,
        pillar: 'channel_master',
        division: 'AJAR',
        issueType: 'missing_via_metadata',
        severity: 'LOW',
        title: `Keterangan Via A-AJAR kosong: ${v.namaVia}`,
        description: `Kanal "${v.namaVia}" belum memiliki keterangan standar.`,
        recommendation: 'Lengkapi deskripsi kanal A-AJAR secara otomatis.',
        canAutoFix: true,
        targetId: v.id,
        targetLabel: v.namaVia,
      });
    }
  });

  // ============================================================================
  // PILAR 2: KETERKAITAN ORDER, KODE TRANSAKSI & SAYPAID REKENING
  // ============================================================================
  const viaSalurNormMap = new Map(viaSalurList.map((v) => [norm(v.namaVia), v.namaVia]));
  const viaDonasiNormMap = new Map(viaDonasiList.map((v) => [norm(v.namaVia), v.namaVia]));
  const viaAjarNormMap = new Map(viaAjarList.map((v) => [norm(v.namaVia), v.namaVia]));

  let validOrderViaCount = 0;
  const totalOrdersScanned =
    salurOrders.length + donasiOrders.length + transaksiAjarList.length;

  const inspectOrder = (paramsOrder: {
    id: string;
    division: 'SALUR' | 'DONASI' | 'AJAR';
    prefix: 'S' | 'D' | 'A';
    orderNumber: string;
    via?: string;
    sayPaidData?: SayPaidRecord[];
    masterViaMap: Map<string, string>;
  }) => {
    const rawVia = (paramsOrder.via || '').trim();
    const inferredFromCode = extractViaFromOrderNumber(paramsOrder.orderNumber);
    const effectiveRaw = rawVia || inferredFromCode;
    const normalized = normalizeVia(effectiveRaw);

    if (!rawVia || rawVia.toUpperCase() === 'CC') {
      orderRoutingIssues.push({
        id: `ord-via-miss-${paramsOrder.division}-${paramsOrder.id}`,
        pillar: 'order_routing',
        division: paramsOrder.division,
        issueType: 'order_missing_or_legacy_via',
        severity: 'MEDIUM',
        title: `${paramsOrder.division} ${paramsOrder.orderNumber}: Via kosong/singkatan lama`,
        description: `Order memakai nilai via "${rawVia || '(Kosong)'}" dan perlu dinormalisasi ke "${normalized}".`,
        recommendation: 'Normalisasi kolom via & selaraskan dengan master kanal divisi.',
        canAutoFix: true,
        targetId: paramsOrder.id,
        targetLabel: paramsOrder.orderNumber,
      });
    }

    const masterMatch = paramsOrder.masterViaMap.get(norm(normalized));
    if (!masterMatch) {
      orderRoutingIssues.push({
        id: `ord-via-unreg-${paramsOrder.division}-${paramsOrder.id}`,
        pillar: 'order_routing',
        division: paramsOrder.division,
        issueType: 'order_unregistered_via',
        severity: 'HIGH',
        title: `Via order belum terdaftar di master ${paramsOrder.division}: ${normalized}`,
        description: `Order ${paramsOrder.orderNumber} memakai kanal "${normalized}" yang belum ada di master Via ${paramsOrder.division}.`,
        recommendation: 'Daftarkan otomatis kanal ini ke master Via divisi terkait.',
        canAutoFix: true,
        targetId: paramsOrder.id,
        targetLabel: paramsOrder.orderNumber,
      });
    } else if (rawVia && rawVia !== 'CC') {
      validOrderViaCount += 1;
    }

    const expectedPrefixRegex = new RegExp(`^${paramsOrder.prefix}-.+ \\d{11}$`);
    if (paramsOrder.orderNumber && !expectedPrefixRegex.test(paramsOrder.orderNumber.trim())) {
      orderRoutingIssues.push({
        id: `ord-code-drift-${paramsOrder.division}-${paramsOrder.id}`,
        pillar: 'order_routing',
        division: paramsOrder.division,
        issueType: 'order_code_prefix_drift',
        severity: 'LOW',
        title: `Format kode transaksi non-standar: ${paramsOrder.orderNumber}`,
        description: `Kode "${paramsOrder.orderNumber}" belum mengikuti format kanonik ${paramsOrder.prefix}-[Via] YYMMDDNNNNN.`,
        recommendation: 'Format ulang kode transaksi sesuai standar lintas divisi.',
        canAutoFix: true,
        targetId: paramsOrder.id,
        targetLabel: paramsOrder.orderNumber,
      });
    }

    (paramsOrder.sayPaidData || []).forEach((sp, spIdx) => {
      const matchedRek = resolveMatchedRekening(sp.rekening, rekeningList);
      if (!matchedRek) {
        orderRoutingIssues.push({
          id: `ord-saypaid-rek-${paramsOrder.division}-${paramsOrder.id}-${spIdx}`,
          pillar: 'order_routing',
          division: paramsOrder.division,
          issueType: 'saypaid_unknown_rekening',
          severity: 'CRITICAL',
          title: `Target Rekening SayPaid tidak dikenali (${paramsOrder.orderNumber})`,
          description: `Konfirmasi bayar #${spIdx + 1} merujuk rekening "${sp.rekening || '(Kosong)'}" yang tidak terdaftar di Master Rekening Yayasan.`,
          recommendation: 'Petakan otomatis ke Rekening Yayasan terdekat atau rekening utama BCA 888.',
          canAutoFix: rekeningList.length > 0,
          targetId: paramsOrder.id,
          targetLabel: `${paramsOrder.orderNumber} · ${sp.rekening || '-'}`,
        });
      }
    });
  };

  salurOrders.forEach((o) =>
    inspectOrder({
      id: o.id,
      division: 'SALUR',
      prefix: 'S',
      orderNumber: o.orderNumber,
      via: o.via,
      sayPaidData: o.sayPaidData,
      masterViaMap: viaSalurNormMap,
    })
  );
  donasiOrders.forEach((o) =>
    inspectOrder({
      id: o.id,
      division: 'DONASI',
      prefix: 'D',
      orderNumber: o.orderNumber,
      via: o.via,
      sayPaidData: o.sayPaidData,
      masterViaMap: viaDonasiNormMap,
    })
  );
  transaksiAjarList.forEach((o) =>
    inspectOrder({
      id: o.id,
      division: 'AJAR',
      prefix: 'A',
      orderNumber: o.orderNumber,
      via: o.via,
      sayPaidData: o.sayPaidData,
      masterViaMap: viaAjarNormMap,
    })
  );

  // ============================================================================
  // PILAR 3: INTEGRITAS MASTER REKENING YAYASAN & SETTLEMENT POS KEUANGAN
  // ============================================================================
  const rekeningByDigits = new Map<string, RekeningItem[]>();
  rekeningList.forEach((r) => {
    const d = digitsOnly(r.nomorRekening);
    if (d) {
      const arr = rekeningByDigits.get(d) || [];
      arr.push(r);
      rekeningByDigits.set(d, arr);
    }

    const profile = inferBankProfile(r.nama, r.bankCode);
    const ketUpper = (r.keteranganLengkap || '').toUpperCase();
    const expectedBankUpper = profile.bankCode.toUpperCase();
    const bankCodeMismatch =
      !r.bankCode ||
      norm(r.bankCode) !== norm(profile.bankCode) ||
      (r.keteranganLengkap && !ketUpper.startsWith(expectedBankUpper)) ||
      r.avatarLetter !== profile.avatarLetter;

    if (bankCodeMismatch) {
      rekeningMasterIssues.push({
        id: `rek-ident-mismatch-${r.id}`,
        pillar: 'rekening_master',
        division: 'FINANCE',
        issueType: 'rekening_bank_identity_mismatch',
        severity: 'HIGH',
        title: `Identitas bank tidak sinkron pada "${r.nama}"`,
        description: `Kode bank/prefix keterangan/ikon huruf "${r.nama}" (${r.bankCode || '-'}) tidak selaras dengan nama rekening.`,
        recommendation: `Selaraskan bankCode, avatarLetter, dan awalan keterangan lengkap ke "${profile.bankCode}".`,
        canAutoFix: true,
        targetId: r.id,
        targetLabel: r.nama,
      });
    }
  });

  rekeningByDigits.forEach((group, digits) => {
    if (group.length > 1) {
      rekeningMasterIssues.push({
        id: `rek-dup-no-${digits}`,
        pillar: 'rekening_master',
        division: 'FINANCE',
        issueType: 'duplicate_rekening_nomor',
        severity: 'CRITICAL',
        title: `Nomor rekening kembar ${digits} (${group.length} akun)`,
        description: `Rekening ${group.map((g) => `"${g.nama}"`).join(', ')} memakai nomor rekening yang sama persis (${digits}).`,
        recommendation: 'Bedakan nomor rekening per entri bank secara deterministik & perbarui keterangannya.',
        canAutoFix: true,
        targetId: group[1].id,
        targetLabel: group.map((g) => g.nama).join(' / '),
      });
    }
  });

  if (posKeuanganList.length > 0 && rekeningList.length > 0) {
    const kasPosLabels = posKeuanganList
      .map((p) => `${p.namaPos} ${p.coaNamaAkun || ''}`.toLowerCase())
      .join(' ');
    rekeningList.forEach((r) => {
      const profile = inferBankProfile(r.nama, r.bankCode);
      if (!kasPosLabels.includes(profile.bankCode.toLowerCase())) {
        rekeningMasterIssues.push({
          id: `rek-pos-unmapped-${r.id}`,
          pillar: 'rekening_master',
          division: 'FINANCE',
          issueType: 'rekening_unmapped_pos',
          severity: 'MEDIUM',
          title: `Pos Keuangan Kas belum mencantumkan bank ${profile.bankCode}`,
          description: `Rekening "${r.nama}" (${profile.bankCode}) belum tercantum eksplisit pada daftar Pos Keuangan kas yayasan.`,
          recommendation: 'Tinjau Pos Keuangan untuk pemetaan akun Kas bank terkait.',
          canAutoFix: false,
          targetId: r.id,
          targetLabel: `${r.nama} (${profile.bankCode})`,
        });
      }
    });
  }

  // ============================================================================
  // PILAR 4: KEPATUHAN KUMPULAN REKENING MITRA & PENERIMA
  // ============================================================================
  const ownerBankDigitsMap = new Map<string, KumpulanRekeningItem[]>();
  kumpulanRekeningList.forEach((kr) => {
    const stdBank = standardizeBankLabel(kr.bank);
    if ((kr.bank || '').trim() !== stdBank) {
      kumpulanRekeningIssues.push({
        id: `kr-bank-std-${kr.id}`,
        pillar: 'kumpulan_rekening',
        division: 'FINANCE',
        issueType: 'kumpulan_nonstandard_bank',
        severity: 'MEDIUM',
        title: `Nama bank belum standar: "${kr.bank || '-'}" -> "${stdBank}"`,
        description: `Rekening penerima ${kr.atasNama} memakai label bank "${kr.bank || '-'}".`,
        recommendation: `Standarisasi nama bank menjadi "${stdBank}".`,
        canAutoFix: true,
        targetId: kr.id,
        targetLabel: `${kr.atasNama} (${kr.bank})`,
      });
    }

    const rawNo = (kr.nomorRekening || '').trim();
    const cleanedDigits = digitsOnly(rawNo);
    if (!rawNo || rawNo !== cleanedDigits || cleanedDigits.length < 8) {
      kumpulanRekeningIssues.push({
        id: `kr-no-fmt-${kr.id}`,
        pillar: 'kumpulan_rekening',
        division: 'FINANCE',
        issueType: 'kumpulan_invalid_nomor_format',
        severity: 'HIGH',
        title: `Format nomor rekening perlu dibersihkan: ${kr.atasNama}`,
        description: `Nomor "${rawNo || '(Kosong)'}" mengandung spasi/karakter non-angka atau kurang dari 8 digit.`,
        recommendation:
          cleanedDigits.length >= 8
            ? `Bersihkan menjadi angka murni "${cleanedDigits}".`
            : 'Lengkapi nomor rekening minimal 8 digit secara manual.',
        canAutoFix: cleanedDigits.length >= 8 && rawNo !== cleanedDigits,
        targetId: kr.id,
        targetLabel: `${kr.atasNama} (${rawNo || '-'})`,
      });
    }

    if (cleanedDigits) {
      const ownerKey = `${norm(kr.idIdentitas)}::${norm(stdBank)}::${cleanedDigits}`;
      const arr = ownerBankDigitsMap.get(ownerKey) || [];
      arr.push(kr);
      ownerBankDigitsMap.set(ownerKey, arr);
    }
  });

  ownerBankDigitsMap.forEach((group, key) => {
    if (group.length > 1) {
      kumpulanRekeningIssues.push({
        id: `kr-dup-owner-${key}`,
        pillar: 'kumpulan_rekening',
        division: 'FINANCE',
        issueType: 'kumpulan_duplicate_owner_rekening',
        severity: 'HIGH',
        title: `Duplikasi rekening penerima: ${group[0].atasNama}`,
        description: `Pemilik ${group[0].idIdentitas} memiliki ${group.length} entri identik untuk ${group[0].bank} ${group[0].nomorRekening}.`,
        recommendation: 'Gabungkan entri ganda dengan mempertahankan keterangan paling lengkap.',
        canAutoFix: true,
        targetId: group[1].id,
        targetLabel: `${group[0].atasNama} · ${group[0].nomorRekening}`,
      });
    }
  });

  const allIssues = [
    ...channelMasterIssues,
    ...orderRoutingIssues,
    ...rekeningMasterIssues,
    ...kumpulanRekeningIssues,
  ];

  const ordersWithValidViaPct =
    totalOrdersScanned > 0
      ? Math.min(100, Math.round((validOrderViaCount / totalOrdersScanned) * 100))
      : 100;

  return {
    channelMasterIssues,
    orderRoutingIssues,
    rekeningMasterIssues,
    kumpulanRekeningIssues,
    allIssues,
    totalIssueCount: allIssues.length,
    autoFixableCount: allIssues.filter((i) => i.canAutoFix).length,
    criticalCount: allIssues.filter((i) => i.severity === 'CRITICAL').length,
    highCount: allIssues.filter((i) => i.severity === 'HIGH').length,
    summary: {
      totalViaCount: viaSalurList.length + viaDonasiList.length + viaAjarList.length,
      totalJenisViaCount:
        jenisViaSalurList.length + jenisViaDonasiList.length + jenisViaAjarList.length,
      totalOrdersScanned,
      ordersWithValidViaPct,
      totalRekeningCount: rekeningList.length,
      uniqueRekeningCount: rekeningByDigits.size,
      totalKumpulanCount: kumpulanRekeningList.length,
    },
  };
}

// ============================================================================
// 1-CLICK HEAL EXECUTORS (Non-destructive & Firestore-safe)
// ============================================================================

export function executeOneClickHealChannelMasters(params: {
  viaSalurList: ViaTransaksiSalurItem[];
  jenisViaSalurList: JenisViaSalurItem[];
  viaDonasiList: ViaTransaksiDonasiItem[];
  jenisViaDonasiList: JenisViaDonasiItem[];
  viaAjarList: ViaTransaksiAjarItem[];
  jenisViaAjarList: JenisViaAjarItem[];
  onUpdateViaSalurList?: (updated: ViaTransaksiSalurItem[]) => void;
  onUpdateJenisViaSalurList?: (updated: JenisViaSalurItem[]) => void;
  onUpdateViaDonasiList?: (updated: ViaTransaksiDonasiItem[]) => void;
  onUpdateJenisViaDonasiList?: (updated: JenisViaDonasiItem[]) => void;
  onUpdateViaAjarList?: (updated: ViaTransaksiAjarItem[]) => void;
  onUpdateJenisViaAjarList?: (updated: JenisViaAjarItem[]) => void;
  actorName?: string;
}): {
  jenisRegistered: number;
  duplicatesMerged: number;
  modesAligned: number;
  metadataFilled: number;
  receiptPolicyEnabled: number;
} {
  const actorName = params.actorName || 'Admin Kanal Bayar';
  let jenisRegistered = 0;
  let duplicatesMerged = 0;
  let modesAligned = 0;
  let metadataFilled = 0;
  let receiptPolicyEnabled = 0;

  // 1. S-SALUR
  const nextJenisSalur = [...params.jenisViaSalurList];
  const jenisSalurSet = new Set(nextJenisSalur.map((j) => norm(j.namaJenisVia)));
  const salurSeen = new Map<string, ViaTransaksiSalurItem>();
  params.viaSalurList.forEach((v) => {
    const jenisName = (v.jenisVia || 'Lainnya').trim();
    if (!jenisSalurSet.has(norm(jenisName))) {
      jenisSalurSet.add(norm(jenisName));
      nextJenisSalur.push(
        stripUndefinedForFirestore({
          id: `jvs-auto-${Date.now()}-${jenisRegistered}`,
          namaJenisVia: jenisName,
          keterangan: `Didaftarkan otomatis dari Via ${v.namaVia}`,
        })
      );
      jenisRegistered += 1;
    }

    const expectedMode = inferExpectedChannelMode(v.namaVia, jenisName);
    const nextTipe = expectedMode || v.tipe;
    if (nextTipe !== v.tipe) modesAligned += 1;

    const k = norm(v.namaVia);
    const existing = salurSeen.get(k);
    if (existing) {
      duplicatesMerged += 1;
      if (!existing.keterangan && v.keterangan) {
        salurSeen.set(k, { ...existing, keterangan: v.keterangan });
      }
    } else {
      salurSeen.set(
        k,
        stripUndefinedForFirestore({
          ...v,
          jenisVia: jenisName,
          tipe: nextTipe,
        })
      );
    }
  });
  const nextViaSalur = Array.from(salurSeen.values());

  // 2. D-DONASI
  const nextJenisDonasi = [...params.jenisViaDonasiList];
  const jenisDonasiSet = new Set(nextJenisDonasi.map((j) => norm(j.namaJenisVia)));
  const donasiSeen = new Map<string, ViaTransaksiDonasiItem>();
  params.viaDonasiList.forEach((v) => {
    const jenisName = (v.jenisVia || 'Lainnya').trim();
    if (!jenisDonasiSet.has(norm(jenisName))) {
      jenisDonasiSet.add(norm(jenisName));
      nextJenisDonasi.push(
        stripUndefinedForFirestore({
          id: `jvd-auto-${Date.now()}-${jenisRegistered}`,
          namaJenisVia: jenisName,
          keterangan: `Didaftarkan otomatis dari Via ${v.namaVia}`,
          createdAt: new Date().toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
        })
      );
      jenisRegistered += 1;
    }

    const expectedMode = inferExpectedChannelMode(v.namaVia, jenisName);
    const nextMode = expectedMode || v.onlineOffline;
    if (nextMode !== v.onlineOffline) modesAligned += 1;

    let nextKirimResi = v.kirimResi ?? true;
    if (
      v.kirimResi === false &&
      /call center|patron hunter|stand$/i.test(`${v.namaVia} ${jenisName}`.trim()) &&
      !/online event/i.test(v.namaVia)
    ) {
      nextKirimResi = true;
      receiptPolicyEnabled += 1;
    }

    let nextKet = (v.keterangan || '').trim();
    if (!nextKet) {
      nextKet = `Kanal penerimaan D-DONASI (${jenisName} · ${nextMode})`;
      metadataFilled += 1;
    }

    const k = norm(v.namaVia);
    const existing = donasiSeen.get(k);
    if (existing) {
      duplicatesMerged += 1;
      donasiSeen.set(
        k,
        stripUndefinedForFirestore({
          ...existing,
          kirimResi: Boolean(existing.kirimResi || nextKirimResi),
          keterangan: existing.keterangan || nextKet,
        })
      );
    } else {
      donasiSeen.set(
        k,
        stripUndefinedForFirestore({
          ...v,
          jenisVia: jenisName,
          onlineOffline: nextMode,
          kirimResi: nextKirimResi,
          keterangan: nextKet,
        })
      );
    }
  });
  const nextViaDonasi = Array.from(donasiSeen.values());

  // 3. A-AJAR
  const nextJenisAjar = [...params.jenisViaAjarList];
  const jenisAjarSet = new Set(nextJenisAjar.map((j) => norm(j.namaJenisVia)));
  const ajarSeen = new Map<string, ViaTransaksiAjarItem>();
  params.viaAjarList.forEach((v) => {
    const jenisName = (v.jenisVia || 'Lainnya').trim();
    if (!jenisAjarSet.has(norm(jenisName))) {
      jenisAjarSet.add(norm(jenisName));
      nextJenisAjar.push(
        stripUndefinedForFirestore({
          id: `jva-auto-${Date.now()}-${jenisRegistered}`,
          namaJenisVia: jenisName,
          keterangan: `Didaftarkan otomatis dari Via ${v.namaVia}`,
          createdAt: new Date().toLocaleDateString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          }),
        })
      );
      jenisRegistered += 1;
    }

    const expectedMode = inferExpectedChannelMode(v.namaVia, jenisName);
    const nextMode = expectedMode || v.onlineOffline;
    if (nextMode !== v.onlineOffline) modesAligned += 1;

    let nextKet = (v.keterangan || '').trim();
    if (!nextKet) {
      nextKet = `Kanal pendaftaran A-AJAR (${jenisName} · ${nextMode})`;
      metadataFilled += 1;
    }

    const k = norm(v.namaVia);
    const existing = ajarSeen.get(k);
    if (existing) {
      duplicatesMerged += 1;
    } else {
      ajarSeen.set(
        k,
        stripUndefinedForFirestore({
          ...v,
          jenisVia: jenisName,
          onlineOffline: nextMode,
          keterangan: nextKet,
        })
      );
    }
  });
  const nextViaAjar = Array.from(ajarSeen.values());

  params.onUpdateJenisViaSalurList?.(nextJenisSalur);
  params.onUpdateViaSalurList?.(nextViaSalur);
  params.onUpdateJenisViaDonasiList?.(nextJenisDonasi);
  params.onUpdateViaDonasiList?.(nextViaDonasi);
  params.onUpdateJenisViaAjarList?.(nextJenisAjar);
  params.onUpdateViaAjarList?.(nextViaAjar);

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'MASTER-VIA-CHANNEL',
    recordTitle: 'Master Via & Jenis Via Lintas Divisi',
    actionType: 'Sinkronisasi',
    field: 'Normalisasi Kanal Bayar 1-Klik',
    oldValue: 'Celah referensi/mode/duplikasi',
    newValue: `${jenisRegistered} jenis didaftarkan · ${duplicatesMerged} duplikat · ${modesAligned} mode · ${receiptPolicyEnabled} resi`,
    alasan: 'Perbaikan otomatis master Via & Jenis Via S-SALUR, D-DONASI, dan A-AJAR',
    author: actorName,
  });

  emitChannelViaRekeningAuditUpdated();
  return {
    jenisRegistered,
    duplicatesMerged,
    modesAligned,
    metadataFilled,
    receiptPolicyEnabled,
  };
}

export function executeOneClickHealOrderChannelRouting(params: {
  viaSalurList: ViaTransaksiSalurItem[];
  viaDonasiList: ViaTransaksiDonasiItem[];
  viaAjarList: ViaTransaksiAjarItem[];
  salurOrders: SalurOrder[];
  donasiOrders: DonasiOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  rekeningList: RekeningItem[];
  onUpdateViaSalurList?: (updated: ViaTransaksiSalurItem[]) => void;
  onUpdateViaDonasiList?: (updated: ViaTransaksiDonasiItem[]) => void;
  onUpdateViaAjarList?: (updated: ViaTransaksiAjarItem[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  actorName?: string;
}): {
  channelsAutoRegistered: number;
  ordersViaHealed: number;
  orderCodesStandardized: number;
  sayPaidRekeningHealed: number;
} {
  const actorName = params.actorName || 'Admin Routing Transaksi';
  let channelsAutoRegistered = 0;
  let ordersViaHealed = 0;
  let orderCodesStandardized = 0;
  let sayPaidRekeningHealed = 0;

  const defaultRekeningName = params.rekeningList[0]?.nama || 'BCA 888';

  const nextViaSalur = [...params.viaSalurList];
  const salurViaMap = new Map(nextViaSalur.map((v) => [norm(v.namaVia), v.namaVia]));
  const nextSalurOrders = params.salurOrders.map((ord, idx) => {
    const rawVia = (ord.via || extractViaFromOrderNumber(ord.orderNumber) || '').trim();
    const normalizedViaName = normalizeVia(rawVia);
    let canonicalVia = salurViaMap.get(norm(normalizedViaName));
    if (!canonicalVia) {
      canonicalVia = normalizedViaName;
      salurViaMap.set(norm(canonicalVia), canonicalVia);
      nextViaSalur.push(
        stripUndefinedForFirestore({
          id: `vts-auto-${Date.now()}-${channelsAutoRegistered}`,
          namaVia: canonicalVia,
          jenisVia: 'YPPLN',
          tipe: inferExpectedChannelMode(canonicalVia, 'YPPLN') || 'Online',
          keterangan: 'Didaftarkan otomatis dari transaksi S-SALUR',
        })
      );
      channelsAutoRegistered += 1;
    }

    let updated = ord;
    if (ord.via !== canonicalVia) {
      updated = { ...updated, via: canonicalVia };
      ordersViaHealed += 1;
    }

    const expectedPrefixRegex = /^S-.+ \d{11}$/;
    if (ord.orderNumber && !expectedPrefixRegex.test(ord.orderNumber.trim())) {
      const formatted = formatDisplayKodeTransaksi(
        'S',
        { ...updated, via: canonicalVia },
        idx + 1
      );
      if (formatted !== ord.orderNumber) {
        updated = { ...updated, orderNumber: formatted };
        orderCodesStandardized += 1;
      }
    }

    if (Array.isArray(ord.sayPaidData) && ord.sayPaidData.length > 0) {
      let spChanged = false;
      const nextSp = ord.sayPaidData.map((sp) => {
        const matched = resolveMatchedRekening(sp.rekening, params.rekeningList);
        if (!matched) {
          spChanged = true;
          sayPaidRekeningHealed += 1;
          return stripUndefinedForFirestore({ ...sp, rekening: defaultRekeningName });
        }
        return stripUndefinedForFirestore(sp);
      });
      if (spChanged) {
        updated = { ...updated, sayPaidData: nextSp };
      }
    }

    return stripUndefinedForFirestore(updated);
  });

  const nextViaDonasi = [...params.viaDonasiList];
  const donasiViaMap = new Map(nextViaDonasi.map((v) => [norm(v.namaVia), v.namaVia]));
  const nextDonasiOrders = params.donasiOrders.map((ord, idx) => {
    const rawVia = (ord.via || extractViaFromOrderNumber(ord.orderNumber) || '').trim();
    const normalizedViaName = normalizeVia(rawVia);
    let canonicalVia = donasiViaMap.get(norm(normalizedViaName));
    if (!canonicalVia) {
      canonicalVia = normalizedViaName;
      donasiViaMap.set(norm(canonicalVia), canonicalVia);
      nextViaDonasi.push(
        stripUndefinedForFirestore({
          id: `vtd-auto-${Date.now()}-${channelsAutoRegistered}`,
          namaVia: canonicalVia,
          jenisVia: 'Call Center',
          onlineOffline: inferExpectedChannelMode(canonicalVia, 'Call Center') || 'Online',
          kirimResi: true,
          keterangan: 'Didaftarkan otomatis dari transaksi D-DONASI',
        })
      );
      channelsAutoRegistered += 1;
    }

    let updated = ord;
    if (ord.via !== canonicalVia) {
      updated = { ...updated, via: canonicalVia };
      ordersViaHealed += 1;
    }

    const expectedPrefixRegex = /^D-.+ \d{11}$/;
    if (ord.orderNumber && !expectedPrefixRegex.test(ord.orderNumber.trim())) {
      const formatted = formatDisplayKodeTransaksi(
        'D',
        { ...updated, via: canonicalVia },
        idx + 1
      );
      if (formatted !== ord.orderNumber) {
        updated = { ...updated, orderNumber: formatted };
        orderCodesStandardized += 1;
      }
    }

    if (Array.isArray(ord.sayPaidData) && ord.sayPaidData.length > 0) {
      let spChanged = false;
      const nextSp = ord.sayPaidData.map((sp) => {
        const matched = resolveMatchedRekening(sp.rekening, params.rekeningList);
        if (!matched) {
          spChanged = true;
          sayPaidRekeningHealed += 1;
          return stripUndefinedForFirestore({ ...sp, rekening: defaultRekeningName });
        }
        return stripUndefinedForFirestore(sp);
      });
      if (spChanged) {
        updated = { ...updated, sayPaidData: nextSp };
      }
    }

    return stripUndefinedForFirestore(updated);
  });

  const nextViaAjar = [...params.viaAjarList];
  const ajarViaMap = new Map(nextViaAjar.map((v) => [norm(v.namaVia), v.namaVia]));
  const nextAjarOrders = params.transaksiAjarList.map((ord, idx) => {
    const rawVia = (ord.via || extractViaFromOrderNumber(ord.orderNumber) || '').trim();
    const normalizedViaName = normalizeVia(rawVia);
    let canonicalVia = ajarViaMap.get(norm(normalizedViaName));
    if (!canonicalVia) {
      canonicalVia = normalizedViaName;
      ajarViaMap.set(norm(canonicalVia), canonicalVia);
      nextViaAjar.push(
        stripUndefinedForFirestore({
          id: `vta-auto-${Date.now()}-${channelsAutoRegistered}`,
          namaVia: canonicalVia,
          jenisVia: 'Call Center',
          onlineOffline: inferExpectedChannelMode(canonicalVia, 'Call Center') || 'Online',
          keterangan: 'Didaftarkan otomatis dari transaksi A-AJAR',
        })
      );
      channelsAutoRegistered += 1;
    }

    let updated = ord;
    if (ord.via !== canonicalVia) {
      updated = { ...updated, via: canonicalVia };
      ordersViaHealed += 1;
    }

    const expectedPrefixRegex = /^A-.+ \d{11}$/;
    if (ord.orderNumber && !expectedPrefixRegex.test(ord.orderNumber.trim())) {
      const formatted = formatDisplayKodeTransaksi(
        'A',
        { ...updated, via: canonicalVia },
        idx + 1
      );
      if (formatted !== ord.orderNumber) {
        updated = { ...updated, orderNumber: formatted };
        orderCodesStandardized += 1;
      }
    }

    if (Array.isArray(ord.sayPaidData) && ord.sayPaidData.length > 0) {
      let spChanged = false;
      const nextSp = ord.sayPaidData.map((sp) => {
        const matched = resolveMatchedRekening(sp.rekening, params.rekeningList);
        if (!matched) {
          spChanged = true;
          sayPaidRekeningHealed += 1;
          return stripUndefinedForFirestore({ ...sp, rekening: defaultRekeningName });
        }
        return stripUndefinedForFirestore(sp);
      });
      if (spChanged) {
        updated = { ...updated, sayPaidData: nextSp };
      }
    }

    return stripUndefinedForFirestore(updated);
  });

  if (nextViaSalur.length !== params.viaSalurList.length) {
    params.onUpdateViaSalurList?.(nextViaSalur);
  }
  if (nextViaDonasi.length !== params.viaDonasiList.length) {
    params.onUpdateViaDonasiList?.(nextViaDonasi);
  }
  if (nextViaAjar.length !== params.viaAjarList.length) {
    params.onUpdateViaAjarList?.(nextViaAjar);
  }

  params.onUpdateSalurOrders?.(nextSalurOrders);
  params.onUpdateDonasiOrders?.(nextDonasiOrders);
  params.onUpdateTransaksiAjar?.(nextAjarOrders);

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'ORDER-VIA-ROUTING',
    recordTitle: 'Keterkaitan Via & SayPaid Lintas Divisi',
    actionType: 'Sinkronisasi',
    field: 'Routing Kanal & Konfirmasi Bayar',
    oldValue: 'Via/Kode/SayPaid belum selaras',
    newValue: `${channelsAutoRegistered} kanal baru · ${ordersViaHealed} order · ${orderCodesStandardized} kode · ${sayPaidRekeningHealed} SayPaid`,
    alasan: 'Normalisasi keterkaitan Via Transaksi dan rekening SayPaid pada order 3 divisi',
    author: actorName,
  });

  emitChannelViaRekeningAuditUpdated();
  return {
    channelsAutoRegistered,
    ordersViaHealed,
    orderCodesStandardized,
    sayPaidRekeningHealed,
  };
}

export function executeOneClickHealRekeningMaster(params: {
  rekeningList: RekeningItem[];
  onUpdateRekeningList?: (updated: RekeningItem[]) => void;
  actorName?: string;
}): {
  duplicatesResolved: number;
  identitiesAligned: number;
} {
  const actorName = params.actorName || 'Bendahara Master Rekening';
  let duplicatesResolved = 0;
  let identitiesAligned = 0;
  const usedDigits = new Set<string>();

  const nextRekening = params.rekeningList.map((r, idx) => {
    const profile = inferBankProfile(r.nama, r.bankCode);
    const atasNama =
      (r.atasNama || '').trim() ||
      'Yayasan Pelestarian dan Pengembangan Lamrim Nusantara';
    let nomor = digitsOnly(r.nomorRekening);

    if (!nomor || usedDigits.has(nomor)) {
      if (nomor && usedDigits.has(nomor)) {
        duplicatesResolved += 1;
      }
      nomor = deriveDistinctRekeningNomor(r, usedDigits, idx);
    }
    usedDigits.add(nomor);

    const expectedKet = `${profile.bankCode} ${nomor} an ${atasNama}`;
    const hadIdentityDrift =
      norm(r.bankCode) !== norm(profile.bankCode) ||
      r.avatarLetter !== profile.avatarLetter ||
      (r.keteranganLengkap || '').trim() !== expectedKet;

    if (hadIdentityDrift) {
      identitiesAligned += 1;
    }

    return stripUndefinedForFirestore({
      ...r,
      bankCode: profile.bankCode,
      nomorRekening: nomor,
      atasNama,
      avatarLetter: profile.avatarLetter,
      bgColor: r.bgColor || profile.bgColor,
      keteranganLengkap: expectedKet,
    });
  });

  params.onUpdateRekeningList?.(nextRekening);

  dispatchAuditEvent({
    module: 'MUTASI',
    recordId: 'MASTER-REKENING',
    recordTitle: 'Master Rekening Yayasan',
    actionType: 'Sinkronisasi',
    field: 'Integritas Nomor & Identitas Bank',
    oldValue: `${params.rekeningList.length} akun`,
    newValue: `${duplicatesResolved} nomor kembar dibedakan · ${identitiesAligned} identitas bank diselaraskan`,
    alasan: 'Normalisasi keunikan nomor rekening yayasan dan sinkronisasi prefix bank',
    author: actorName,
  });

  emitChannelViaRekeningAuditUpdated();
  return { duplicatesResolved, identitiesAligned };
}

export function executeOneClickHealKumpulanRekening(params: {
  kumpulanRekeningList: KumpulanRekeningItem[];
  onUpdateKumpulanRekeningList?: (updated: KumpulanRekeningItem[]) => void;
  actorName?: string;
}): {
  banksStandardized: number;
  numbersCleaned: number;
  duplicatesMerged: number;
} {
  const actorName = params.actorName || 'Admin Kumpulan Rekening';
  let banksStandardized = 0;
  let numbersCleaned = 0;
  let duplicatesMerged = 0;

  const dedupMap = new Map<string, KumpulanRekeningItem>();
  params.kumpulanRekeningList.forEach((kr) => {
    const stdBank = standardizeBankLabel(kr.bank);
    if ((kr.bank || '').trim() !== stdBank) {
      banksStandardized += 1;
    }
    const rawNo = (kr.nomorRekening || '').trim();
    const cleaned = digitsOnly(rawNo);
    const finalNo = cleaned.length >= 8 ? cleaned : rawNo;
    if (finalNo !== rawNo) {
      numbersCleaned += 1;
    }

    const cleanedItem = stripUndefinedForFirestore({
      ...kr,
      bank: stdBank,
      nomorRekening: finalNo,
    });

    const ownerKey = `${norm(cleanedItem.idIdentitas)}::${norm(stdBank)}::${digitsOnly(finalNo) || cleanedItem.id}`;
    const existing = dedupMap.get(ownerKey);
    if (existing) {
      duplicatesMerged += 1;
      const bestKet =
        (existing.keterangan || '').length >= (cleanedItem.keterangan || '').length
          ? existing.keterangan
          : cleanedItem.keterangan;
      dedupMap.set(
        ownerKey,
        stripUndefinedForFirestore({
          ...existing,
          keterangan: bestKet,
        })
      );
    } else {
      dedupMap.set(ownerKey, cleanedItem);
    }
  });

  const nextList = Array.from(dedupMap.values());
  params.onUpdateKumpulanRekeningList?.(nextList);

  dispatchAuditEvent({
    module: 'MUTASI',
    recordId: 'KUMPULAN-REKENING',
    recordTitle: 'Kumpulan Rekening Mitra & Penerima',
    actionType: 'Sinkronisasi',
    field: 'Standarisasi Bank & Format Nomor',
    oldValue: `${params.kumpulanRekeningList.length} entri`,
    newValue: `${banksStandardized} bank · ${numbersCleaned} format nomor · ${duplicatesMerged} duplikat`,
    alasan: 'Normalisasi label bank, pembersihan nomor rekening, dan deduplikasi entri',
    author: actorName,
  });

  emitChannelViaRekeningAuditUpdated();
  return { banksStandardized, numbersCleaned, duplicatesMerged };
}
