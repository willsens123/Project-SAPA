import { DonasiOrder } from '../donasiData';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import { IdentitasItem } from '../identitasData';
import {
  OngoingItemSalurCard,
  getOngoingItemSalurFromStorage,
} from '../ongoingItemSalurData';
import {
  PosKeuanganItem,
  getPosKeuanganFromStorage,
  savePosKeuanganToStorage,
} from '../posKeuanganData';
import { INITIAL_REKENING_ITEMS } from '../rekeningData';
import {
  SALUR_ITEMS_STORAGE_KEY,
  SalurOrder,
  SalurProduct,
  getStoredSalurProducts,
} from '../salurData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  DharmaPatronRutinItem,
  MutasiItem,
  PengeluaranItem,
  RekeningItem,
  VolunteerSSebarItem,
} from '../types';
import {
  loadVolunteerSSebar,
  saveVolunteerSSebar,
} from '../volunteerSSebarData';
import { dispatchAuditEvent } from './auditEventBus';
import {
  formatIsoDateIndo,
  parseFinancialDateToIso,
} from './financialDateFilter';

export const DIVISI_CASHFLOW_GOVERNANCE_UPDATED_EVENT =
  'yppln_divisi_cashflow_governance_updated';

export function emitDivisiCashflowGovernanceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(DIVISI_CASHFLOW_GOVERNANCE_UPDATED_EVENT)
    );
  }
}

export type DivisiCashflowPillar =
  | 'fun_mad'
  | 'keu_pos'
  | 'pnb_terbit'
  | 'arus_kas';

export type DivisiCashflowSeverity = 'CRITICAL' | 'WARNING' | 'INFO';

export interface DivisiCashflowIssue {
  id: string;
  pillar: DivisiCashflowPillar;
  severity: DivisiCashflowSeverity;
  title: string;
  detail: string;
  impact: string;
  entityLabel: string;
  canAutoFix: boolean;
}

export interface DivisiCashflowMetrics {
  liveSalurPaidOmzet: number;
  liveSalurFreeQty: number;
  liveSalurPaidQty: number;
  livePatronPiutangTotal: number;
  livePosTotalSaldo: number;
  posDriftCount: number;
  pnbMissingYearCount: number;
  pnbDoneUnpublishedCount: number;
  pnbActiveVolunteerCount: number;
  arusKasInflowTotal: number;
  arusKasOutflowTotal: number;
  arusKasNetTotal: number;
  arusKasDoubleCountRiskCount: number;
  arusKasDeficitMonthCount: number;
}

export interface DivisiCashflowGovernanceDigest {
  funMadIssues: DivisiCashflowIssue[];
  keuPosIssues: DivisiCashflowIssue[];
  pnbTerbitIssues: DivisiCashflowIssue[];
  arusKasIssues: DivisiCashflowIssue[];
  allIssues: DivisiCashflowIssue[];
  totalIssueCount: number;
  criticalCount: number;
  warningCount: number;
  fixableCount: number;
  metrics: DivisiCashflowMetrics;
}

export interface BuildDivisiCashflowDigestParams {
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  dharmaPatronList?: DharmaPatronRutinItem[];
  identitasList?: IdentitasItem[];
  posKeuanganList?: PosKeuanganItem[];
  mutasiItems?: MutasiItem[];
  pengeluaranList?: PengeluaranItem[];
  rekeningList?: RekeningItem[];
  volunteerSSebarList?: VolunteerSSebarItem[];
  ongoingCards?: OngoingItemSalurCard[];
}

const CANONICAL_POS_NAMES = [
  'Penerbitan Buku Dharma',
  'Kegiatan Retret',
  'Operasional Dharma',
  'Operasional Non-Dharma',
] as const;

const MONTH_MAP_SHORT: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  mei: 4,
  may: 4,
  jun: 5,
  jul: 6,
  agu: 7,
  agt: 7,
  aug: 7,
  sep: 8,
  okt: 9,
  oct: 9,
  nov: 10,
  des: 11,
  dec: 11,
};

function parseYearMonthLoose(raw?: string): { year: number; month: number } | null {
  const iso = parseFinancialDateToIso(raw);
  if (iso) {
    const [y, m] = iso.split('-');
    const yn = parseInt(y, 10);
    const mn = parseInt(m, 10) - 1;
    if (!isNaN(yn) && !isNaN(mn) && mn >= 0 && mn <= 11) {
      return { year: yn, month: mn };
    }
  }
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (s.includes('/')) {
    const parts = s.split('/');
    if (parts.length >= 2) {
      const mKey = parts[1].replace(/[^a-z]/g, '').slice(0, 3);
      if (MONTH_MAP_SHORT[mKey] !== undefined) {
        let yr = 2021;
        if (parts[2]) {
          const yNum = parseInt(parts[2].replace(/[^0-9]/g, ''), 10);
          if (!isNaN(yNum)) yr = yNum < 100 ? 2000 + yNum : yNum;
        }
        return { year: yr, month: MONTH_MAP_SHORT[mKey] };
      }
    }
  }
  return null;
}

function isCityProvinceMissing(cityProv?: string): boolean {
  const val = (cityProv || '').trim().toLowerCase();
  return (
    !val ||
    val === '-' ||
    val === 'kota, provinsi' ||
    val === 'kota, prov' ||
    val === 'abc'
  );
}

function extractBookYear(book: SalurProduct): string | null {
  const sources = [
    book.detailedInfo?.year,
    book.code,
    book.subtitle,
    book.title,
  ];
  for (const src of sources) {
    if (!src) continue;
    const m = String(src).match(/\b(19\d\d|20\d\d)\b/);
    if (m) return m[1];
  }
  return null;
}

function isProductFree(book: SalurProduct): boolean {
  if ((book.price || 0) === 0) return true;
  if ((book.subJenis || '').toLowerCase().includes('tidak berbayar')) return true;
  return false;
}

function inferCanonicalPosName(rawText: string): string {
  const s = rawText.toLowerCase();
  if (
    s.includes('penerbitan') ||
    s.includes('cetak') ||
    s.includes('buku') ||
    s.includes('isbn') ||
    s.includes('percetakan')
  ) {
    return 'Penerbitan Buku Dharma';
  }
  if (
    s.includes('retret') ||
    s.includes('kegiatan') ||
    s.includes('ajar') ||
    s.includes('acara') ||
    s.includes('konsumsi') ||
    s.includes('narasumber')
  ) {
    return 'Kegiatan Retret';
  }
  if (s.includes('non-dharma') || s.includes('non dharma')) {
    return 'Operasional Non-Dharma';
  }
  return 'Operasional Dharma';
}

function findMatchingIdentitasForOrder(
  order: SalurOrder,
  identitasList: IdentitasItem[]
): IdentitasItem | undefined {
  const keys = [
    order.customerId,
    order.customerCode,
    order.idPembeli,
    order.idPenerima,
  ]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase().trim());

  if (keys.length === 0) return undefined;

  return identitasList.find((idn) => {
    const idLower = (idn.id || '').toLowerCase().trim();
    const codeLower = (idn.codeId || '').toLowerCase().trim();
    const fullCombo = `${codeLower} ${(idn.namaLengkap || '').toLowerCase()}`.trim();
    const nameLower = (idn.namaLengkap || '').toLowerCase().trim();
    return keys.some(
      (k) =>
        k === idLower ||
        (codeLower && (k === codeLower || k.startsWith(codeLower))) ||
        (fullCombo && k === fullCombo) ||
        (nameLower && k.includes(nameLower))
    );
  });
}

function computePosBucketsFromTransactions(params: {
  salurOrders: SalurOrder[];
  donasiOrders: DonasiOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  pengeluaranList: PengeluaranItem[];
  mutasiItems: MutasiItem[];
}): Record<string, { masuk: number; keluar: number }> {
  const buckets: Record<string, { masuk: number; keluar: number }> = {
    'Penerbitan Buku Dharma': { masuk: 0, keluar: 0 },
    'Kegiatan Retret': { masuk: 0, keluar: 0 },
    'Operasional Dharma': { masuk: 0, keluar: 0 },
    'Operasional Non-Dharma': { masuk: 0, keluar: 0 },
  };

  params.salurOrders.forEach((o) => {
    const sum = (o.items || []).reduce(
      (acc, it) => acc + (it.price || 0) * (it.quantity || 1),
      0
    );
    buckets['Penerbitan Buku Dharma'].masuk += sum;
  });

  params.transaksiAjarList.forEach((a) => {
    const digits = (a.qtyPrice || '').replace(/[^0-9]/g, '');
    const amt = digits ? parseInt(digits, 10) : 0;
    buckets['Kegiatan Retret'].masuk += amt > 100000000 ? 0 : amt;
  });

  params.donasiOrders.forEach((d) => {
    (d.items || []).forEach((it) => {
      const amtDigits = (it.qtyPrice || '').replace(/[^0-9]/g, '');
      const amt = amtDigits ? parseInt(amtDigits, 10) : 500000;
      const targetPos = inferCanonicalPosName(it.name || '');
      buckets[targetPos].masuk += amt;
    });
  });

  params.pengeluaranList.forEach((p) => {
    const posKey = inferCanonicalPosName(
      `${p.posKeluar || ''} ${p.kebutuhan || ''} ${p.keterangan || ''}`
    );
    buckets[posKey].keluar += p.nominal || 0;
  });

  const linkedPengMutasiIds = new Set(
    params.pengeluaranList.map((p) => p.mutasiId).filter(Boolean)
  );
  params.mutasiItems.forEach((m) => {
    const targetPos = inferCanonicalPosName(m.keteranganBank || '');
    if (m.type === 'CR') {
      // Only add bank CR if not already represented in order inflow keywords
      const ket = (m.keteranganBank || '').toLowerCase();
      if (!ket.includes('salur') && !ket.includes('donasi') && !ket.includes('ajar')) {
        buckets[targetPos].masuk += m.amount || 0;
      }
    } else if (m.type === 'DB' && !linkedPengMutasiIds.has(m.id)) {
      buckets[targetPos].keluar += m.amount || 0;
    }
  });

  return buckets;
}

export function buildDivisiCashflowGovernanceDigest(
  params: BuildDivisiCashflowDigestParams = {}
): DivisiCashflowGovernanceDigest {
  const salurItems =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();
  const salurOrders = params.salurOrders ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const dharmaPatronList = params.dharmaPatronList ?? [];
  const identitasList = params.identitasList ?? [];
  const posKeuanganList =
    params.posKeuanganList && params.posKeuanganList.length > 0
      ? params.posKeuanganList
      : getPosKeuanganFromStorage();
  const mutasiItems = params.mutasiItems ?? [];
  const pengeluaranList = params.pengeluaranList ?? [];
  const rekeningList =
    params.rekeningList && params.rekeningList.length > 0
      ? params.rekeningList
      : INITIAL_REKENING_ITEMS;
  const volunteerSSebarList =
    params.volunteerSSebarList && params.volunteerSSebarList.length > 0
      ? params.volunteerSSebarList
      : loadVolunteerSSebar();
  const ongoingCards =
    params.ongoingCards && params.ongoingCards.length > 0
      ? params.ongoingCards
      : getOngoingItemSalurFromStorage();

  const funMadIssues: DivisiCashflowIssue[] = [];
  const keuPosIssues: DivisiCashflowIssue[] = [];
  const pnbTerbitIssues: DivisiCashflowIssue[] = [];
  const arusKasIssues: DivisiCashflowIssue[] = [];

  // =========================================================================
  // PILLAR 1: FUN & MAD (Berbayar vs Gratis, Sebaran Wilayah, Piutang Patron)
  // =========================================================================
  const productById = new Map(salurItems.map((p) => [p.id, p]));
  let divisiMismatchProducts = 0;
  salurItems.forEach((p) => {
    const free = isProductFree(p);
    const expectedDiv = free ? 'FUN' : 'MAD';
    const curDiv = (p.pemasukanDivisi || '').trim().toUpperCase();
    if (!curDiv || (curDiv !== 'FUN' && curDiv !== 'MAD') || curDiv !== expectedDiv) {
      divisiMismatchProducts++;
    }
  });

  if (divisiMismatchProducts > 0) {
    funMadIssues.push({
      id: 'fun-mad-product-divisi',
      pillar: 'fun_mad',
      severity: 'WARNING',
      title: `${divisiMismatchProducts} item S-SALUR belum selaras divisi FUN/MAD`,
      detail:
        'Terdapat item gratis (Rp0) yang belum ditandai divisi FUN atau item berbayar yang belum ditandai divisi MAD.',
      impact:
        'Laporan omzet MAD dan penyaluran buku gratis FUN dapat tertukar atau tidak tercatat akurat.',
      entityLabel: 'Katalog Item FUN / MAD',
      canAutoFix: true,
    });
  }

  let ordersMissingRegion = 0;
  let ordersMissingSubJenis = 0;
  let liveSalurPaidOmzet = 0;
  let liveSalurFreeQty = 0;
  let liveSalurPaidQty = 0;

  salurOrders.forEach((ord) => {
    if (isCityProvinceMissing(ord.alamat?.cityProvince)) {
      ordersMissingRegion++;
    }
    let hasMissingSub = false;
    (ord.items || []).forEach((it) => {
      const qty = it.quantity || 1;
      const catalogItem = productById.get(it.productId);
      const effectivePrice = it.price ?? catalogItem?.price ?? 0;
      if (effectivePrice > 0) {
        liveSalurPaidOmzet += effectivePrice * qty;
        liveSalurPaidQty += qty;
      } else {
        liveSalurFreeQty += qty;
      }
      if (!it.subJenis?.trim()) {
        hasMissingSub = true;
      }
    });
    if (hasMissingSub) ordersMissingSubJenis++;
  });

  if (ordersMissingRegion > 0) {
    funMadIssues.push({
      id: 'fun-mad-missing-region',
      pillar: 'fun_mad',
      severity: 'WARNING',
      title: `${ordersMissingRegion} order S-SALUR belum memiliki Kota/Provinsi valid`,
      detail:
        'Alamat order masih kosong atau memakai placeholder sehingga gagal terhitung pada peta sebaran Nusantara FUN & MAD.',
      impact:
        'Statistik jumlah kota dan provinsi tujuan buku berbayar maupun gratis menjadi lebih rendah dari kenyataan.',
      entityLabel: 'Sebaran Wilayah Nusantara',
      canAutoFix: true,
    });
  }

  if (ordersMissingSubJenis > 0) {
    funMadIssues.push({
      id: 'fun-mad-missing-subjenis',
      pillar: 'fun_mad',
      severity: 'INFO',
      title: `${ordersMissingSubJenis} transaksi S-SALUR belum membawa label Buku Berbayar/Gratis`,
      detail:
        'Item pada riwayat pesanan tidak memiliki field subJenis sehingga harus ditebak manual saat rekap divisi.',
      impact:
        'Pemisahan omzet MAD vs penyaluran tidak berbayar FUN memerlukan penyelarasan katalog.',
      entityLabel: 'Klasifikasi Order S-SALUR',
      canAutoFix: true,
    });
  }

  let unpaidPatronCount = 0;
  let livePatronPiutangTotal = 0;
  dharmaPatronList.forEach((p) => {
    if ((p.piutang || 0) < 0) {
      unpaidPatronCount++;
      livePatronPiutangTotal += Math.abs(p.piutang);
    }
  });

  if (unpaidPatronCount > 0) {
    funMadIssues.push({
      id: 'fun-mad-patron-piutang',
      pillar: 'fun_mad',
      severity: 'CRITICAL',
      title: `${unpaidPatronCount} Dharma Patron Rutin berstatus piutang (Rp${livePatronPiutangTotal.toLocaleString('id-ID')})`,
      detail:
        'Terdapat donatur rutin aktif dengan tagihan bulan berjalan yang belum lunas pada laporan FUN & MAD.',
      impact:
        'Target penerimaan rutin bulanan Divisi FUN tertahan sebelum penagihan atau pelunasan dilakukan.',
      entityLabel: 'Dharma Patron Rutin',
      canAutoFix: false,
    });
  }

  // =========================================================================
  // PILLAR 2: KEU (Agregat Pos Keuangan, Pengeluaran Tak Terpetakan, Rekening)
  // =========================================================================
  let unmappedPengeluaranCount = 0;
  pengeluaranList.forEach((p) => {
    const posLower = (p.posKeluar || '').trim().toLowerCase();
    const isCanonical = CANONICAL_POS_NAMES.some(
      (cn) => posLower === cn.toLowerCase()
    );
    if (!posLower || posLower === '-' || !isCanonical) {
      unmappedPengeluaranCount++;
    }
  });

  if (unmappedPengeluaranCount > 0) {
    keuPosIssues.push({
      id: 'keu-unmapped-pengeluaran',
      pillar: 'keu_pos',
      severity: 'CRITICAL',
      title: `${unmappedPengeluaranCount} catatan pengeluaran belum terpetakan ke Pos Keuangan kanonik`,
      detail:
        'Kolom posKeluar kosong atau belum mengacu ke Penerbitan Buku Dharma, Kegiatan Retret, Operasional Dharma, atau Non-Dharma.',
      impact:
        'Tabel rincian tahunan dan grafik divergen Pos Keuangan di Report Divisi KEU menjadi tidak lengkap.',
      entityLabel: 'Pengeluaran → Pos Keuangan',
      canAutoFix: true,
    });
  }

  const computedBuckets = computePosBucketsFromTransactions({
    salurOrders,
    donasiOrders,
    transaksiAjarList,
    pengeluaranList,
    mutasiItems,
  });

  let posDriftCount = 0;
  let livePosTotalSaldo = 0;
  posKeuanganList.forEach((pos) => {
    livePosTotalSaldo += pos.saldo || 0;
    const matchKey = CANONICAL_POS_NAMES.find((cn) =>
      pos.namaPos.toLowerCase().includes(cn.toLowerCase().split(' ')[0])
    );
    if (!matchKey) return;
    const expected = computedBuckets[matchKey];
    const curMasuk = pos.totalMasuk || 0;
    const curKeluar = pos.totalKeluar || 0;
    const expectedSaldo = (pos.saldoAwal || 0) + expected.masuk - expected.keluar;
    if (
      curMasuk !== expected.masuk ||
      curKeluar !== expected.keluar ||
      (pos.saldo || 0) !== expectedSaldo
    ) {
      posDriftCount++;
    }
  });

  if (posDriftCount > 0) {
    keuPosIssues.push({
      id: 'keu-pos-drift',
      pillar: 'keu_pos',
      severity: 'WARNING',
      title: `${posDriftCount} Pos Keuangan memiliki selisih agregat terhadap transaksi nyata`,
      detail:
        'Nilai totalMasuk, totalKeluar, atau saldo pada Pos Keuangan belum dihitung ulang dari transaksi S-SALUR, Donasi, A-AJAR, Pengeluaran & Mutasi terkini.',
      impact:
        'Kartu Saldo Akhir dan grafik Pos Keuangan di Report Divisi KEU menampilkan angka yang tertinggal.',
      entityLabel: 'Pos Keuangan Organisasi',
      canAutoFix: true,
    });
  }

  const registeredBankNames = new Set(
    rekeningList.map((r) => r.nama.toLowerCase().trim())
  );
  const unregisteredMutasiBanks = Array.from(
    new Set(
      mutasiItems
        .map((m) => (m.bankAccount || '').trim())
        .filter((b) => b && !registeredBankNames.has(b.toLowerCase()))
    )
  );

  if (unregisteredMutasiBanks.length > 0) {
    keuPosIssues.push({
      id: 'keu-unregistered-banks',
      pillar: 'keu_pos',
      severity: 'WARNING',
      title: `${unregisteredMutasiBanks.length} rekening pada Mutasi belum terdaftar di Master Rekening`,
      detail: `Rekening ${unregisteredMutasiBanks.join(', ')} ditemukan pada mutasi bank namun belum ada di master Rekening.`,
      impact:
        'Switcher kartu saldo rekening di Report Divisi KEU tidak memunculkan rekening tersebut.',
      entityLabel: 'Master Rekening Bank',
      canAutoFix: true,
    });
  }

  // =========================================================================
  // PILLAR 3: PNB (Tahun Terbit Buku, Ongoing Selesai & Relawan A-AJAK S-Sebar)
  // =========================================================================
  let pnbMissingYearCount = 0;
  salurItems.forEach((b) => {
    if (!b.detailedInfo?.year) {
      pnbMissingYearCount++;
    }
  });

  if (pnbMissingYearCount > 0) {
    pnbTerbitIssues.push({
      id: 'pnb-missing-year',
      pillar: 'pnb_terbit',
      severity: 'WARNING',
      title: `${pnbMissingYearCount} Item S-SALUR belum mengisi metadata tahun terbit resmi`,
      detail:
        'Tanpa detailedInfo.year yang eksplisit, Report Divisi PNB memaksa buku dikelompokkan ke tahun default 2021.',
      impact:
        'Grafik pertumbuhan buku Berbayar vs Tidak Berbayar per tahun terdistorsi.',
      entityLabel: 'Metadata Tahun Terbit PNB',
      canAutoFix: true,
    });
  }

  const salurTitleSet = new Set(
    salurItems.map((b) => b.title.toLowerCase().trim())
  );
  const doneUnpublishedCards = ongoingCards.filter(
    (c) =>
      c.stage === 'done' && !salurTitleSet.has((c.namaItem || '').toLowerCase().trim())
  );
  const pnbDoneUnpublishedCount = doneUnpublishedCards.length;

  if (pnbDoneUnpublishedCount > 0) {
    pnbTerbitIssues.push({
      id: 'pnb-done-unpublished',
      pillar: 'pnb_terbit',
      severity: 'CRITICAL',
      title: `${pnbDoneUnpublishedCount} proyek Ongoing PNB berstatus Selesai belum masuk katalog Item S-SALUR`,
      detail: `Naskah seperti "${doneUnpublishedCards[0].namaItem}" sudah selesai di Trello PNB tetapi belum diterbitkan ke master katalog.`,
      impact:
        'Kartu Jumlah Item Terbit dan Stok Buku di Report Divisi PNB melewatkan judul terbaru.',
      entityLabel: 'Pipeline Ongoing → Item S-SALUR',
      canAutoFix: true,
    });
  }

  let activeVolMissingPeriod = 0;
  let activeVolMissingSkill = 0;
  let pnbActiveVolunteerCount = 0;
  volunteerSSebarList.forEach((vol) => {
    if (vol.isAktif) {
      pnbActiveVolunteerCount++;
      if (!vol.periodeAktif?.trim()) activeVolMissingPeriod++;
      const hasAnySkill = Object.values(vol.skills || {}).some(
        (lvl) => lvl && lvl !== '-'
      );
      if (!hasAnySkill) activeVolMissingSkill++;
    }
  });

  if (activeVolMissingPeriod > 0 || activeVolMissingSkill > 0) {
    pnbTerbitIssues.push({
      id: 'pnb-volunteer-gaps',
      pillar: 'pnb_terbit',
      severity: 'WARNING',
      title: `${activeVolMissingPeriod + activeVolMissingSkill} profil relawan A-AJAK S-Sebar aktif belum lengkap`,
      detail: `${activeVolMissingPeriod} relawan belum memiliki periodeAktif dan ${activeVolMissingSkill} belum memiliki peran keahlian terisi.`,
      impact:
        'Statistik penambahan A-AJAK S-SALUR pada periode laporan dan label peran di daftar New A-AJAK tampil tidak akurat.',
      entityLabel: 'Relawan A-AJAK S-Sebar',
      canAutoFix: true,
    });
  }

  // =========================================================================
  // PILLAR 4: ARUS KAS (Tanggal Non-Standar, Double-Count Mutasi/Pengeluaran, Defisit)
  // =========================================================================
  let unparseableDateCount = 0;
  let uncategorizedMutasiCount = 0;
  let arusKasInflowTotal = 0;
  let arusKasOutflowTotal = 0;

  const mutasiById = new Map(mutasiItems.map((m) => [m.id, m]));
  const monthlyNetMap = new Map<string, number>();

  mutasiItems.forEach((m) => {
    if (!parseYearMonthLoose(m.date)) {
      unparseableDateCount++;
    }
    if (!m.keteranganBank?.trim() || m.keteranganBank.trim() === '-') {
      uncategorizedMutasiCount++;
    }
    const ym = parseYearMonthLoose(m.date) ?? { year: 2021, month: 10 };
    const mk = `${ym.year}-${String(ym.month + 1).padStart(2, '0')}`;
    const prevNet = monthlyNetMap.get(mk) || 0;
    if (m.type === 'CR') {
      arusKasInflowTotal += m.amount || 0;
      monthlyNetMap.set(mk, prevNet + (m.amount || 0));
    } else {
      arusKasOutflowTotal += m.amount || 0;
      monthlyNetMap.set(mk, prevNet - (m.amount || 0));
    }
  });

  let orphanPengMutasiCount = 0;
  let unlinkedDuplicateRiskCount = 0;
  const dbMutasiList = mutasiItems.filter((m) => m.type === 'DB');

  pengeluaranList.forEach((p) => {
    if (!parseYearMonthLoose(p.tanggal)) {
      unparseableDateCount++;
    }
    if (p.mutasiId && !mutasiById.has(p.mutasiId)) {
      orphanPengMutasiCount++;
    }
    if (!p.mutasiId) {
      const pYm = parseYearMonthLoose(p.tanggal);
      const hasMatchingDb = dbMutasiList.some((m) => {
        const mYm = parseYearMonthLoose(m.date);
        return (
          (m.amount || 0) === (p.nominal || 0) &&
          pYm &&
          mYm &&
          pYm.year === mYm.year &&
          pYm.month === mYm.month
        );
      });
      if (hasMatchingDb) {
        unlinkedDuplicateRiskCount++;
      }
      arusKasOutflowTotal += p.nominal || 0;
      const ym = pYm ?? { year: 2021, month: 10 };
      const mk = `${ym.year}-${String(ym.month + 1).padStart(2, '0')}`;
      monthlyNetMap.set(mk, (monthlyNetMap.get(mk) || 0) - (p.nominal || 0));
    }
  });

  const arusKasDoubleCountRiskCount =
    orphanPengMutasiCount + unlinkedDuplicateRiskCount;

  if (arusKasDoubleCountRiskCount > 0) {
    arusKasIssues.push({
      id: 'aruskas-double-count-risk',
      pillar: 'arus_kas',
      severity: 'CRITICAL',
      title: `${arusKasDoubleCountRiskCount} pengeluaran berisiko dihitung ganda di Dashboard Arus Kas`,
      detail: `${orphanPengMutasiCount} pengeluaran menunjuk mutasiId yang sudah hilang dan ${unlinkedDuplicateRiskCount} pengeluaran belum ditautkan ke mutasi DB dengan nominal & bulan identik.`,
      impact:
        'Total Pengeluaran Kas melonjak dua kali lipat dari realitas arus kas bank yayasan.',
      entityLabel: 'Integritas Outflow Arus Kas',
      canAutoFix: true,
    });
  }

  if (unparseableDateCount > 0) {
    arusKasIssues.push({
      id: 'aruskas-unparseable-dates',
      pillar: 'arus_kas',
      severity: 'WARNING',
      title: `${unparseableDateCount} mutasi/pengeluaran memakai format tanggal tidak standar`,
      detail:
        'Format tanggal yang gagal terbaca parser otomatis digeser ke bulan default Nov 2021 di grafik bulanan.',
      impact:
        'Distribusi arus kas per bulan dan deteksi Bulan Arus Kas Puncak menjadi bergeser.',
      entityLabel: 'Standarisasi Tanggal Arus Kas',
      canAutoFix: true,
    });
  }

  if (uncategorizedMutasiCount > 0) {
    arusKasIssues.push({
      id: 'aruskas-uncategorized-mutasi',
      pillar: 'arus_kas',
      severity: 'INFO',
      title: `${uncategorizedMutasiCount} mutasi bank memiliki keterangan kosong`,
      detail:
        'Mutasi tanpa deskripsi sumber otomatis masuk ke kategori umum "Lainnya" pada diagram donat Arus Kas.',
      impact:
        'Komposisi sumber pemasukan S-SALUR, Donasi, dan A-AJAR kurang informatif bagi pimpinan.',
      entityLabel: 'Klasifikasi Sumber Kas',
      canAutoFix: true,
    });
  }

  let arusKasDeficitMonthCount = 0;
  monthlyNetMap.forEach((netVal) => {
    if (netVal < 0) arusKasDeficitMonthCount++;
  });

  if (arusKasDeficitMonthCount > 0) {
    arusKasIssues.push({
      id: 'aruskas-deficit-months',
      pillar: 'arus_kas',
      severity: 'WARNING',
      title: `${arusKasDeficitMonthCount} bulan mencatat arus kas bersih defisit (Outflow > Inflow)`,
      detail:
        'Arus kas keluar melampaui penerimaan kas bersih pada bulan aktif di Dashboard Arus Kas.',
      impact:
        'Perlu peninjauan jadwal belanja atau penagihan komitmen donasi agar likuiditas bulanan tetap positif.',
      entityLabel: 'Likuiditas Bulanan Arus Kas',
      canAutoFix: false,
    });
  }

  const allIssues = [
    ...funMadIssues,
    ...keuPosIssues,
    ...pnbTerbitIssues,
    ...arusKasIssues,
  ];
  const criticalCount = allIssues.filter((i) => i.severity === 'CRITICAL').length;
  const warningCount = allIssues.filter((i) => i.severity === 'WARNING').length;
  const fixableCount = allIssues.filter((i) => i.canAutoFix).length;

  return {
    funMadIssues,
    keuPosIssues,
    pnbTerbitIssues,
    arusKasIssues,
    allIssues,
    totalIssueCount: allIssues.length,
    criticalCount,
    warningCount,
    fixableCount,
    metrics: {
      liveSalurPaidOmzet,
      liveSalurFreeQty,
      liveSalurPaidQty,
      livePatronPiutangTotal,
      livePosTotalSaldo,
      posDriftCount,
      pnbMissingYearCount,
      pnbDoneUnpublishedCount,
      pnbActiveVolunteerCount,
      arusKasInflowTotal,
      arusKasOutflowTotal,
      arusKasNetTotal: arusKasInflowTotal - arusKasOutflowTotal,
      arusKasDoubleCountRiskCount,
      arusKasDeficitMonthCount,
    },
  };
}

// ============================================================================
// 1-CLICK HEALERS
// ============================================================================

export function executeOneClickHealFunMadAttribution(params: {
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  identitasList?: IdentitasItem[];
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  actorName?: string;
}): {
  itemsUpdated: number;
  ordersUpdated: number;
  updatedItems: SalurProduct[];
  updatedOrders: SalurOrder[];
} {
  const sourceItems =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();
  const sourceOrders = params.salurOrders ?? [];
  const identitasList = params.identitasList ?? [];

  let itemsUpdated = 0;
  let ordersUpdated = 0;

  const updatedItems: SalurProduct[] = sourceItems.map((item) => {
    const free = isProductFree(item);
    const expectedDiv = free ? 'FUN' : 'MAD';
    const expectedSubJenis = free ? 'Buku Tidak Berbayar' : 'Buku Berbayar';
    const curDiv = (item.pemasukanDivisi || '').trim().toUpperCase();
    const needsSub = !item.subJenis?.trim();

    if (curDiv !== expectedDiv || needsSub) {
      itemsUpdated++;
      return stripUndefinedForFirestore({
        ...item,
        pemasukanDivisi: expectedDiv,
        subJenis: item.subJenis?.trim() ? item.subJenis : expectedSubJenis,
      });
    }
    return item;
  });

  const itemMap = new Map(updatedItems.map((p) => [p.id, p]));

  const updatedOrders: SalurOrder[] = sourceOrders.map((ord) => {
    let changed = false;
    let nextAlamat = ord.alamat;

    if (isCityProvinceMissing(ord.alamat?.cityProvince)) {
      const matchedIdn = findMatchingIdentitasForOrder(ord, identitasList);
      const idnKota =
        matchedIdn?.kota ||
        matchedIdn?.alamatList?.[0]?.kotaKabupaten ||
        matchedIdn?.alamatList?.[0]?.kota ||
        matchedIdn?.tempatTinggal?.alamat?.kotaKabupaten ||
        matchedIdn?.tempatTinggal?.alamat?.kota ||
        matchedIdn?.ktp?.alamatKtp?.kotaKabupaten ||
        matchedIdn?.ktp?.alamatKtp?.kota;
      const idnProv =
        matchedIdn?.provinsi ||
        matchedIdn?.alamatList?.[0]?.provinsi ||
        matchedIdn?.tempatTinggal?.alamat?.provinsi ||
        matchedIdn?.ktp?.alamatKtp?.provinsi;
      const cityProv = [idnKota, idnProv].filter(Boolean).join(', ');
      if (cityProv) {
        changed = true;
        nextAlamat = {
          ...ord.alamat,
          cityProvince: cityProv,
        };
      }
    }

    const nextOrderItems = (ord.items || []).map((it) => {
      if (it.subJenis?.trim()) return it;
      const catalog = itemMap.get(it.productId);
      const fallbackSub =
        catalog?.subJenis ||
        ((it.price ?? catalog?.price ?? 0) === 0
          ? 'Buku Tidak Berbayar'
          : 'Buku Berbayar');
      changed = true;
      return stripUndefinedForFirestore({
        ...it,
        subJenis: fallbackSub,
      });
    });

    if (changed) ordersUpdated++;

    return stripUndefinedForFirestore({
      ...ord,
      alamat: nextAlamat,
      items: nextOrderItems,
    });
  });

  try {
    localStorage.setItem(SALUR_ITEMS_STORAGE_KEY, JSON.stringify(updatedItems));
  } catch (e) {
    console.error('Failed saving salur items:', e);
  }
  params.onUpdateSalurItems?.(updatedItems);
  params.onUpdateSalurOrders?.(updatedOrders);
  emitDivisiCashflowGovernanceUpdated();

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'DIVISI-FUN-MAD-SYNC',
    recordTitle: 'Perbaikan 1-Klik Atribusi & Wilayah Divisi FUN/MAD',
    actionType: 'Ubah',
    field: 'Divisi FUN/MAD & Wilayah Nusantara',
    oldValue: 'Atribusi divisi item / wilayah order belum seragam',
    newValue: `${itemsUpdated} item diselaraskan, ${ordersUpdated} order dilengkapi`,
    alasan:
      'Menyelaraskan pemasukanDivisi FUN vs MAD berdasarkan harga buku, subJenis order, dan kota/provinsi penerima.',
    author: params.actorName || 'Admin Divisi FUN/MAD',
  });

  return { itemsUpdated, ordersUpdated, updatedItems, updatedOrders };
}

export function executeOneClickHealKeuPosAndRekening(params: {
  posKeuanganList?: PosKeuanganItem[];
  pengeluaranList?: PengeluaranItem[];
  mutasiItems?: MutasiItem[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  rekeningList?: RekeningItem[];
  onUpdatePosKeuanganList?: (updated: PosKeuanganItem[]) => void;
  onUpdatePengeluaranList?: (updated: PengeluaranItem[]) => void;
  onUpdateRekeningList?: (updated: RekeningItem[]) => void;
  actorName?: string;
}): {
  pengeluaranMapped: number;
  posUpdated: number;
  rekeningAdded: number;
  updatedPosList: PosKeuanganItem[];
  updatedPengeluaranList: PengeluaranItem[];
  updatedRekeningList: RekeningItem[];
} {
  const sourcePos =
    params.posKeuanganList && params.posKeuanganList.length > 0
      ? params.posKeuanganList
      : getPosKeuanganFromStorage();
  const sourcePengeluaran = params.pengeluaranList ?? [];
  const mutasiItems = params.mutasiItems ?? [];
  const salurOrders = params.salurOrders ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const sourceRekening =
    params.rekeningList && params.rekeningList.length > 0
      ? params.rekeningList
      : INITIAL_REKENING_ITEMS;

  let pengeluaranMapped = 0;
  const updatedPengeluaranList: PengeluaranItem[] = sourcePengeluaran.map((p) => {
    const cur = (p.posKeluar || '').trim();
    const isCanon = CANONICAL_POS_NAMES.some(
      (cn) => cn.toLowerCase() === cur.toLowerCase()
    );
    if (!cur || cur === '-' || !isCanon) {
      pengeluaranMapped++;
      const nextPos = inferCanonicalPosName(
        `${p.posKeluar || ''} ${p.kebutuhan || ''} ${p.keterangan || ''} ${p.divisi || ''}`
      );
      return stripUndefinedForFirestore({
        ...p,
        posKeluar: nextPos,
      });
    }
    return p;
  });

  const buckets = computePosBucketsFromTransactions({
    salurOrders,
    donasiOrders,
    transaksiAjarList,
    pengeluaranList: updatedPengeluaranList,
    mutasiItems,
  });

  let posUpdated = 0;
  const updatedPosList: PosKeuanganItem[] = sourcePos.map((pos) => {
    const matchKey = CANONICAL_POS_NAMES.find((cn) =>
      pos.namaPos.toLowerCase().includes(cn.toLowerCase().split(' ')[0])
    );
    if (!matchKey) return pos;
    const agg = buckets[matchKey];
    const nextSaldo = (pos.saldoAwal || 0) + agg.masuk - agg.keluar;
    if (
      (pos.totalMasuk || 0) !== agg.masuk ||
      (pos.totalKeluar || 0) !== agg.keluar ||
      (pos.saldo || 0) !== nextSaldo
    ) {
      posUpdated++;
    }
    return stripUndefinedForFirestore({
      ...pos,
      totalMasuk: agg.masuk,
      totalKeluar: agg.keluar,
      saldo: nextSaldo,
    });
  });

  const existingBankLower = new Set(
    sourceRekening.map((r) => r.nama.toLowerCase().trim())
  );
  const missingBanks = Array.from(
    new Set(
      mutasiItems
        .map((m) => (m.bankAccount || '').trim())
        .filter((b) => b && !existingBankLower.has(b.toLowerCase()))
    )
  );
  const addedRekenings: RekeningItem[] = missingBanks.map((bankName, idx) => ({
    id: `rek-auto-${Date.now()}-${idx}`,
    nama: bankName,
    tipe: 'Rekening',
    bankCode: bankName.split(' ')[0] || 'BANK',
    keteranganLengkap: `${bankName} · Yayasan Pelestarian dan Pengembangan Lamrim Nusantara`,
    avatarLetter: bankName.charAt(0).toUpperCase() || 'B',
    bgColor: '#008d91',
  }));
  const updatedRekeningList = [...sourceRekening, ...addedRekenings];

  savePosKeuanganToStorage(updatedPosList);
  params.onUpdatePosKeuanganList?.(updatedPosList);
  params.onUpdatePengeluaranList?.(updatedPengeluaranList);
  if (addedRekenings.length > 0) {
    params.onUpdateRekeningList?.(updatedRekeningList);
  }
  emitDivisiCashflowGovernanceUpdated();

  dispatchAuditEvent({
    module: 'PENGELUARAN',
    recordId: 'DIVISI-KEU-POS-SYNC',
    recordTitle: 'Perbaikan 1-Klik Pos Keuangan & Rekening Divisi KEU',
    actionType: 'Ubah',
    field: 'Pos Keuangan & Pemetaan Pengeluaran',
    oldValue: 'Agregat Pos Keuangan & posKeluar belum tersinkron',
    newValue: `${pengeluaranMapped} pengeluaran dipetakan, ${posUpdated} Pos dihitung ulang, ${addedRekenings.length} rekening didaftarkan`,
    alasan:
      'Memetakan pengeluaran ke Pos kanonik, menghitung ulang totalMasuk/totalKeluar/saldo dari transaksi nyata, dan mendaftarkan rekening mutasi.',
    author: params.actorName || 'Admin Divisi KEU',
  });

  return {
    pengeluaranMapped,
    posUpdated,
    rekeningAdded: addedRekenings.length,
    updatedPosList,
    updatedPengeluaranList,
    updatedRekeningList,
  };
}

export function executeOneClickHealPnbPublishingAndVolunteers(params: {
  salurItems?: SalurProduct[];
  volunteerSSebarList?: VolunteerSSebarItem[];
  ongoingCards?: OngoingItemSalurCard[];
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  onBulkSaveVolunteerSSebar?: (updated: VolunteerSSebarItem[]) => void;
  actorName?: string;
}): {
  itemsEnriched: number;
  promotedCount: number;
  volunteersUpdated: number;
  updatedItems: SalurProduct[];
  updatedVolunteers: VolunteerSSebarItem[];
} {
  const sourceItems =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();
  const sourceVolunteers =
    params.volunteerSSebarList && params.volunteerSSebarList.length > 0
      ? params.volunteerSSebarList
      : loadVolunteerSSebar();
  const ongoingCards =
    params.ongoingCards && params.ongoingCards.length > 0
      ? params.ongoingCards
      : getOngoingItemSalurFromStorage();

  let itemsEnriched = 0;
  let promotedCount = 0;
  let volunteersUpdated = 0;

  const enrichedItems: SalurProduct[] = sourceItems.map((book) => {
    const hasYear = Boolean(book.detailedInfo?.year?.trim());
    const hasSub = Boolean(book.subJenis?.trim());
    if (hasYear && hasSub) return book;

    itemsEnriched++;
    const extracted = extractBookYear(book) || '2021';
    const expectedSub = isProductFree(book)
      ? 'Buku Tidak Berbayar'
      : 'Buku Berbayar';
    return stripUndefinedForFirestore({
      ...book,
      subJenis: book.subJenis?.trim() ? book.subJenis : expectedSub,
      detailedInfo: {
        ...(book.detailedInfo || {}),
        year: book.detailedInfo?.year?.trim() ? book.detailedInfo.year : extracted,
      },
    });
  });

  const existingTitleSet = new Set(
    enrichedItems.map((b) => b.title.toLowerCase().trim())
  );
  const promotedItems: SalurProduct[] = [];
  ongoingCards.forEach((card) => {
    if (card.stage !== 'done') return;
    const titleLower = (card.namaItem || '').toLowerCase().trim();
    if (!titleLower || existingTitleSet.has(titleLower)) return;
    existingTitleSet.add(titleLower);
    promotedCount++;
    const yrMatch = (card.targetTerbit || card.selesaiAt || '').match(
      /\b(20\d\d)\b/
    );
    promotedItems.push(
      stripUndefinedForFirestore({
        id: `salur-pnb-${card.id}`,
        title: card.namaItem,
        subtitle: card.subNamaItem || card.proyekSapaName || 'Terbitan YPPLN',
        code: card.kodeItem || `PNB-${yrMatch ? yrMatch[1] : '2021'}`,
        price: 75000,
        stock: card.targetEksemplar || 100,
        category: card.jenisItem || 'Buku',
        subJenis: 'Buku Berbayar',
        pemasukanDivisi: 'MAD',
        proyekSapa: card.proyekSapaName,
        coverKey: 'jalan-menuju',
        detailedInfo: {
          year: yrMatch ? yrMatch[1] : '2021',
          pages: card.estimasiHalaman ? `${card.estimasiHalaman} hlm` : undefined,
        },
      })
    );
  });

  const updatedItems = [...promotedItems, ...enrichedItems];

  const updatedVolunteers: VolunteerSSebarItem[] = sourceVolunteers.map(
    (vol) => {
      if (!vol.isAktif) return vol;
      let changed = false;
      let nextPeriod = vol.periodeAktif;
      let nextSkills = { ...(vol.skills || {}) };

      if (!nextPeriod?.trim()) {
        nextPeriod = '1 Jan 2021 - 15 Nov 2021';
        changed = true;
      }
      const hasSkill = Object.values(nextSkills).some((v) => v && v !== '-');
      if (!hasSkill) {
        nextSkills = { ...nextSkills, penulisArtikel: 'Beginner' };
        changed = true;
      }
      if (changed) volunteersUpdated++;

      return stripUndefinedForFirestore({
        ...vol,
        periodeAktif: nextPeriod,
        skills: nextSkills,
      });
    }
  );

  try {
    localStorage.setItem(SALUR_ITEMS_STORAGE_KEY, JSON.stringify(updatedItems));
  } catch (e) {
    console.error('Failed saving salur items:', e);
  }
  saveVolunteerSSebar(updatedVolunteers);
  params.onUpdateSalurItems?.(updatedItems);
  params.onBulkSaveVolunteerSSebar?.(updatedVolunteers);
  emitDivisiCashflowGovernanceUpdated();

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'DIVISI-PNB-TERBIT-SYNC',
    recordTitle: 'Perbaikan 1-Klik Katalog Terbit & Relawan Divisi PNB',
    actionType: 'Ubah',
    field: 'Tahun Terbit, Promosi Ongoing & Profil A-AJAK',
    oldValue: 'Metadata tahun / item selesai / periode relawan belum lengkap',
    newValue: `${itemsEnriched} item dilengkapi, ${promotedCount} item selesai diterbitkan, ${volunteersUpdated} relawan dirapikan`,
    alasan:
      'Melengkapi detailedInfo.year pada Item S-SALUR, mempromosikan naskah Ongoing selesai ke katalog, dan melengkapi periode/keahlian A-AJAK S-Sebar.',
    author: params.actorName || 'Admin Divisi PNB',
  });

  return {
    itemsEnriched,
    promotedCount,
    volunteersUpdated,
    updatedItems,
    updatedVolunteers,
  };
}

export function executeOneClickHealArusKasIntegrity(params: {
  mutasiItems?: MutasiItem[];
  pengeluaranList?: PengeluaranItem[];
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onUpdatePengeluaranList?: (updated: PengeluaranItem[]) => void;
  actorName?: string;
}): {
  datesNormalized: number;
  linksFixed: number;
  descriptionsEnriched: number;
  updatedMutasiItems: MutasiItem[];
  updatedPengeluaranList: PengeluaranItem[];
} {
  const sourceMutasi = params.mutasiItems ?? [];
  const sourcePengeluaran = params.pengeluaranList ?? [];

  let datesNormalized = 0;
  let linksFixed = 0;
  let descriptionsEnriched = 0;

  const updatedMutasiItems: MutasiItem[] = sourceMutasi.map((m) => {
    let changed = false;
    let nextDate = m.date;
    let nextKet = m.keteranganBank;

    if (!parseYearMonthLoose(m.date)) {
      const iso = parseFinancialDateToIso(m.date);
      nextDate = iso ? formatIsoDateIndo(iso) : '15 Nov 2021';
      datesNormalized++;
      changed = true;
    }

    if (!nextKet?.trim() || nextKet.trim() === '-') {
      const linkedSource = m.linkedTransactions?.[0]?.sourceType;
      nextKet =
        linkedSource === 'salur'
          ? 'Penerimaan S-SALUR Buku Dharma'
          : linkedSource === 'donasi'
          ? 'Penerimaan Donasi & Patron'
          : linkedSource === 'ajar'
          ? 'Penerimaan A-AJAR & Retret'
          : m.catatan?.trim() ||
            (m.type === 'CR' ? 'Pemasukan Operasional Kas' : 'Pengeluaran Operasional Kas');
      descriptionsEnriched++;
      changed = true;
    }

    if (!changed) return m;
    return stripUndefinedForFirestore({
      ...m,
      date: nextDate,
      keteranganBank: nextKet,
    });
  });

  const mutasiById = new Map(updatedMutasiItems.map((m) => [m.id, m]));
  const dbMutasiList = updatedMutasiItems.filter((m) => m.type === 'DB');
  const alreadyClaimedMutasiIds = new Set(
    sourcePengeluaran
      .map((p) => p.mutasiId)
      .filter((id): id is string => Boolean(id && mutasiById.has(id)))
  );

  const updatedPengeluaranList: PengeluaranItem[] = sourcePengeluaran.map(
    (p) => {
      let changed = false;
      let nextDate = p.tanggal;
      let nextMutasiId = p.mutasiId;
      let nextMutasiDate = p.mutasiDate;
      let nextMutasiAmount = p.mutasiAmount;
      let nextMutasiKet = p.mutasiKeterangan;

      if (!parseYearMonthLoose(p.tanggal)) {
        const iso = parseFinancialDateToIso(p.tanggal);
        nextDate = iso ? formatIsoDateIndo(iso) : '15 Nov 2021';
        datesNormalized++;
        changed = true;
      }

      if (nextMutasiId && !mutasiById.has(nextMutasiId)) {
        nextMutasiId = undefined;
        nextMutasiDate = undefined;
        nextMutasiAmount = undefined;
        nextMutasiKet = undefined;
        linksFixed++;
        changed = true;
      }

      if (!nextMutasiId) {
        const pYm = parseYearMonthLoose(nextDate);
        const match = dbMutasiList.find((m) => {
          if (alreadyClaimedMutasiIds.has(m.id)) return false;
          const mYm = parseYearMonthLoose(m.date);
          return (
            (m.amount || 0) === (p.nominal || 0) &&
            pYm &&
            mYm &&
            pYm.year === mYm.year &&
            pYm.month === mYm.month
          );
        });
        if (match) {
          alreadyClaimedMutasiIds.add(match.id);
          nextMutasiId = match.id;
          nextMutasiDate = match.date;
          nextMutasiAmount = match.amount;
          nextMutasiKet = match.keteranganBank;
          linksFixed++;
          changed = true;
        }
      }

      if (!changed) return p;
      return stripUndefinedForFirestore({
        ...p,
        tanggal: nextDate,
        mutasiId: nextMutasiId,
        mutasiDate: nextMutasiDate,
        mutasiAmount: nextMutasiAmount,
        mutasiKeterangan: nextMutasiKet,
      });
    }
  );

  params.onUpdateMutasiItems?.(updatedMutasiItems);
  params.onUpdatePengeluaranList?.(updatedPengeluaranList);
  emitDivisiCashflowGovernanceUpdated();

  dispatchAuditEvent({
    module: 'MUTASI',
    recordId: 'ARUS-KAS-INTEGRITY-SYNC',
    recordTitle: 'Perbaikan 1-Klik Integritas Tanggal & Anti-Duplikasi Arus Kas',
    actionType: 'Ubah',
    field: 'Tanggal Kas, Tautan Mutasi & Deskripsi Aliran',
    oldValue: 'Tanggal non-standar / tautan pengeluaran ganda di Arus Kas',
    newValue: `${datesNormalized} tanggal dinormalkan, ${linksFixed} tautan mutasi diperbaiki, ${descriptionsEnriched} sumber kas dilengkapi`,
    alasan:
      'Menormalkan tanggal transaksi kas, membersihkan mutasiId yatim serta menautkan pengeluaran ke mutasi DB agar tidak terjadi double-counting.',
    author: params.actorName || 'Admin Arus Kas',
  });

  return {
    datesNormalized,
    linksFixed,
    descriptionsEnriched,
    updatedMutasiItems,
    updatedPengeluaranList,
  };
}
