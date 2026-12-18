import {
  ContainerItemAllocation,
  GudangLocationData,
  JenisPerubahanStockSalur,
  LokasiStokItemSalur,
  StockInOutSalurRecord,
  StokSalurItem,
  getStoredGudangSalurData,
  getStoredJenisPerubahanSalur,
  getStoredLokasiStokSalur,
  getStoredStockInOutSalur,
  getStoredStokSalurItems,
  isMatchingSalurItem,
  saveStoredGudangSalurData,
  saveStoredJenisPerubahanSalur,
  saveStoredLokasiStokSalur,
  saveStoredStockInOutSalur,
  saveStoredStokSalurItems,
} from '../stokSalurData';
import {
  OngoingItemSalurCard,
  getOngoingItemSalurFromStorage,
  saveOngoingItemSalurToStorage,
} from '../ongoingItemSalurData';
import {
  PercetakanSalurItem,
  getStoredPercetakanSalur,
  saveStoredPercetakanSalur,
} from '../percetakanSalurData';
import {
  SALUR_ITEMS_STORAGE_KEY,
  SalurProduct,
  getStoredSalurProducts,
} from '../salurData';
import { ONGOING_SALUR_UPDATED_EVENT } from './printProcurementProjectionHelper';
import { dispatchAuditEvent } from './auditEventBus';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';

export const STOK_IN_OUT_ONGOING_GOVERNANCE_UPDATED_EVENT =
  'sapa_stok_in_out_ongoing_governance_updated';

export function emitStokInOutOngoingGovernanceUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(STOK_IN_OUT_ONGOING_GOVERNANCE_UPDATED_EVENT));
  window.dispatchEvent(new Event('stok_salur_updated'));
  window.dispatchEvent(new Event('stock_in_out_updated'));
  window.dispatchEvent(new Event(ONGOING_SALUR_UPDATED_EVENT));
}

export type StokInOutOngoingPillar =
  | 'gudang_katalog'
  | 'in_out_jenis'
  | 'percetakan_vendor'
  | 'ongoing_pipeline';

export type StokInOutOngoingSeverity = 'KRITIS' | 'PERINGATAN' | 'INFO';

export interface StokInOutOngoingIssue {
  id: string;
  pillar: StokInOutOngoingPillar;
  severity: StokInOutOngoingSeverity;
  title: string;
  detail: string;
  impact: string;
  entityLabel: string;
  canAutoFix: boolean;
}

export interface StokInOutOngoingGovernanceDigest {
  gudangKatalogIssues: StokInOutOngoingIssue[];
  inOutJenisIssues: StokInOutOngoingIssue[];
  percetakanVendorIssues: StokInOutOngoingIssue[];
  ongoingPipelineIssues: StokInOutOngoingIssue[];
  allIssues: StokInOutOngoingIssue[];
  totalIssueCount: number;
  criticalCount: number;
  fixableCount: number;
  summaryMetrics: {
    activeCatalogCount: number;
    catalogSyncMismatchCount: number;
    unregisteredJenisCount: number;
    registeredPercetakanCount: number;
    openKendalaCount: number;
    readyToAdvanceOngoingCount: number;
  };
}

export interface BuildStokInOutOngoingDigestParams {
  salurItems?: SalurProduct[];
  stokItems?: StokSalurItem[];
  gudangList?: GudangLocationData[];
  lokasiList?: LokasiStokItemSalur[];
  stockIoRecords?: StockInOutSalurRecord[];
  jenisPerubahanList?: JenisPerubahanStockSalur[];
  percetakanList?: PercetakanSalurItem[];
  ongoingCards?: OngoingItemSalurCard[];
}

const MONTH_SHORT_ID = [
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

function formatDateDisplayId(raw?: string): string {
  const s = (raw || '').trim();
  if (!s) {
    const now = new Date();
    return `${now.getDate()} ${MONTH_SHORT_ID[now.getMonth()]} ${now.getFullYear()}`;
  }
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Math.max(0, Math.min(11, Number(isoMatch[2]) - 1));
    const d = Number(isoMatch[3]);
    return `${d} ${MONTH_SHORT_ID[m]} ${y}`;
  }
  return s;
}

function isNonStandardDateText(raw?: string): boolean {
  const s = (raw || '').trim();
  if (!s || s === '-') return true;
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(s)) return true;
  return false;
}

function inferJenisDirectionDescription(name: string): string {
  const low = name.trim().toLowerCase();
  if (
    low.includes('masuk') ||
    low.includes('cetak') ||
    low.includes('retur') ||
    low.includes('nemu') ||
    low.includes('stock in')
  ) {
    return `Penambahan stok gudang (+) — ${name.trim()}`;
  }
  if (
    low.includes('jual') ||
    low.includes('keluar') ||
    low.includes('hilang') ||
    low.includes('rusak') ||
    low.includes('agen') ||
    low.includes('stand') ||
    low.includes('stock out')
  ) {
    return `Pengurangan / penyaluran stok (-) — ${name.trim()}`;
  }
  if (low.includes('pindah') || low.includes('rak') || low.includes('mutasi')) {
    return `Perpindahan stok antar rak/lokasi gudang (⇄) — ${name.trim()}`;
  }
  return `Penyesuaian saldo stok gudang (±) — ${name.trim()}`;
}

function extractPrinterNamesFromText(text?: string): string[] {
  if (!text) return [];
  const found: string[] = [];
  const regex = /\b(Percetakan\s+[A-Z][A-Za-z0-9.&-]*(?:\s+[A-Z][A-Za-z0-9.&-]*){0,3})/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const clean = m[1].trim().replace(/[.,;:]+$/, '');
    if (clean.length >= 12 && !found.includes(clean)) {
      found.push(clean);
    }
  }
  return found;
}

function saveCatalogSalurItems(
  items: SalurProduct[],
  onUpdateSalurItems?: (updated: SalurProduct[]) => void
): void {
  const sanitized = items.map((it) => stripUndefinedForFirestore(it));
  if (onUpdateSalurItems) {
    onUpdateSalurItems(sanitized);
  }
  try {
    localStorage.setItem(SALUR_ITEMS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch (e) {
    console.error('Failed saving salurItems:', e);
  }
}

export function buildStokInOutOngoingGovernanceDigest(
  params: BuildStokInOutOngoingDigestParams = {}
): StokInOutOngoingGovernanceDigest {
  const salurItems =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();
  const activeCatalog = salurItems.filter((p) => Boolean(p.id && p.title));
  const stokItems =
    params.stokItems && params.stokItems.length > 0
      ? params.stokItems
      : getStoredStokSalurItems(salurItems);
  const gudangList =
    params.gudangList && params.gudangList.length > 0
      ? params.gudangList
      : getStoredGudangSalurData();
  const lokasiList =
    params.lokasiList && params.lokasiList.length > 0
      ? params.lokasiList
      : getStoredLokasiStokSalur();
  const stockIoRecords =
    params.stockIoRecords && params.stockIoRecords.length > 0
      ? params.stockIoRecords
      : getStoredStockInOutSalur();
  const jenisPerubahanList =
    params.jenisPerubahanList && params.jenisPerubahanList.length > 0
      ? params.jenisPerubahanList
      : getStoredJenisPerubahanSalur();
  const percetakanList =
    params.percetakanList && params.percetakanList.length > 0
      ? params.percetakanList
      : getStoredPercetakanSalur();
  const ongoingCards =
    params.ongoingCards && params.ongoingCards.length > 0
      ? params.ongoingCards
      : getOngoingItemSalurFromStorage();

  const gudangKatalogIssues: StokInOutOngoingIssue[] = [];
  const inOutJenisIssues: StokInOutOngoingIssue[] = [];
  const percetakanVendorIssues: StokInOutOngoingIssue[] = [];
  const ongoingPipelineIssues: StokInOutOngoingIssue[] = [];

  // =========================================================================
  // PILAR 1: STOK GUDANG VS KATALOG S-SALUR & LOKASI YATIM
  // =========================================================================
  let missingInStokCount = 0;
  let catalogMismatchCount = 0;
  const mismatchTitles: string[] = [];
  const missingTitles: string[] = [];

  activeCatalog.forEach((prod) => {
    const matchedStok = stokItems.find(
      (si) =>
        si.productId === prod.id || isMatchingSalurItem(si.namaItem, prod.title)
    );
    if (!matchedStok) {
      missingInStokCount++;
      if (missingTitles.length < 3) missingTitles.push(prod.title);
      return;
    }
    const containerTotal =
      matchedStok.containers && matchedStok.containers.length > 0
        ? matchedStok.containers.reduce((sum, c) => sum + (Number(c.stok) || 0), 0)
        : Number(matchedStok.stok) || 0;
    const catStock = Number(prod.stock) || 0;
    if (catStock !== containerTotal) {
      catalogMismatchCount++;
      if (mismatchTitles.length < 3) {
        mismatchTitles.push(`${prod.title} (${catStock} vs ${containerTotal})`);
      }
    }
  });

  if (missingInStokCount > 0) {
    gudangKatalogIssues.push({
      id: 'gk-missing-catalog-stok',
      pillar: 'gudang_katalog',
      severity: 'PERINGATAN',
      title: `${missingInStokCount} item katalog S-SALUR belum punya alokasi stok gudang`,
      detail: `Item seperti ${missingTitles.join(', ')} sudah aktif di katalog tetapi belum tercatat di tabel Stok Gudang.`,
      impact:
        'Transaksi Stock In/Out dan pelacakan kontainer gudang tidak dapat memetakan item tersebut.',
      entityLabel: 'Katalog ↔ Stok Gudang',
      canAutoFix: true,
    });
  }

  if (catalogMismatchCount > 0) {
    gudangKatalogIssues.push({
      id: 'gk-catalog-vs-warehouse-mismatch',
      pillar: 'gudang_katalog',
      severity: 'KRITIS',
      title: `${catalogMismatchCount} item selisih antara stok katalog penjualan & fisik gudang`,
      detail: `Selisih terdeteksi pada: ${mismatchTitles.join(', ')}.`,
      impact:
        'Angka ketersediaan di kasir/order S-SALUR dapat berbeda dengan total stok aktual di seluruh kontainer.',
      entityLabel: 'Sinkronisasi Katalog ↔ Kontainer',
      canAutoFix: true,
    });
  }

  const lokasiPlaceholderCount = lokasiList.filter(
    (l) =>
      !l.jenisLokasi?.trim() ||
      l.jenisLokasi.trim() === '-' ||
      !l.keterangan?.trim() ||
      l.keterangan.trim() === '-'
  ).length;

  if (lokasiPlaceholderCount > 0) {
    gudangKatalogIssues.push({
      id: 'gk-lokasi-placeholder-meta',
      pillar: 'gudang_katalog',
      severity: 'PERINGATAN',
      title: `${lokasiPlaceholderCount} lokasi gudang belum dilengkapi jenis/keterangan operasional`,
      detail:
        'Beberapa entri di master Lokasi Stok masih memiliki keterangan "-" atau jenis lokasi kosong.',
      impact:
        'Tim gudang sulit membedakan fungsi lokasi penyimpanan utama, cabang, atau stand acara.',
      entityLabel: 'Master Lokasi Stok',
      canAutoFix: true,
    });
  }

  const gudangLocTotals = new Map<string, number>();
  gudangList.forEach((g) => {
    const key = (g.namaLokasi || '').trim().toLowerCase();
    const total = g.containers.reduce(
      (s, c) =>
        s + c.items.reduce((siSum, it) => siSum + (Number(it.stok) || 0), 0),
      0
    );
    gudangLocTotals.set(key, (gudangLocTotals.get(key) || 0) + total);
  });

  const emptyMasterLocations = lokasiList.filter(
    (l) => (gudangLocTotals.get((l.lokasi || '').trim().toLowerCase()) || 0) === 0
  );
  if (emptyMasterLocations.length > 0) {
    gudangKatalogIssues.push({
      id: 'gk-empty-warehouse-locations',
      pillar: 'gudang_katalog',
      severity: 'INFO',
      title: `${emptyMasterLocations.length} lokasi gudang terdaftar berstatus saldo 0 pcs`,
      detail: `Lokasi tanpa stok aktif saat ini: ${emptyMasterLocations
        .slice(0, 3)
        .map((l) => l.lokasi)
        .join(', ')}.`,
      impact:
        'Berguna sebagai informasi kapasitas kosong sebelum menerima barang masuk/pindahan.',
      entityLabel: 'Kapasitas Lokasi Gudang',
      canAutoFix: false,
    });
  }

  // =========================================================================
  // PILAR 2: MASTER JENIS PERUBAHAN & KEPATUHAN STOCK IN/OUT
  // =========================================================================
  const masterJenisSet = new Set(
    jenisPerubahanList.map((jp) => (jp.jenisPerubahan || '').trim().toLowerCase())
  );

  const unregisteredJenisNames = new Set<string>();
  let badDateLogCount = 0;
  let invalidQtyOrLoopCount = 0;

  stockIoRecords.forEach((rec) => {
    const jpName = (rec.jenisPerubahan || '').trim();
    if (jpName && !masterJenisSet.has(jpName.toLowerCase())) {
      unregisteredJenisNames.add(jpName);
    }
    if (isNonStandardDateText(rec.tanggal)) {
      badDateLogCount++;
    }
    const sameSourceTarget =
      (rec.sumberLokasi || '').trim().toLowerCase() ===
        (rec.tujuanLokasi || '').trim().toLowerCase() &&
      (rec.sumberContainer || '').trim().toLowerCase() ===
        (rec.tujuanContainer || '').trim().toLowerCase() &&
      Boolean((rec.sumberLokasi || '').trim());
    if ((Number(rec.jumlah) || 0) <= 0 || sameSourceTarget) {
      invalidQtyOrLoopCount++;
    }
  });

  if (unregisteredJenisNames.size > 0) {
    inOutJenisIssues.push({
      id: 'io-unregistered-jenis',
      pillar: 'in_out_jenis',
      severity: 'PERINGATAN',
      title: `${unregisteredJenisNames.size} jenis perubahan pada log Stock In/Out belum terdaftar di Master`,
      detail: `Jenis tidak terdaftar: ${Array.from(unregisteredJenisNames)
        .slice(0, 4)
        .join(', ')}.`,
      impact:
        'Filter dan rekap per kategori perubahan di tabel Stock In/Out tidak lengkap.',
      entityLabel: 'Jenis Perubahan ↔ Log In/Out',
      canAutoFix: true,
    });
  }

  const jenisMissingDescCount = jenisPerubahanList.filter(
    (jp) => !jp.keterangan?.trim() || jp.keterangan.trim() === '-'
  ).length;

  if (jenisMissingDescCount > 0) {
    inOutJenisIssues.push({
      id: 'io-jenis-missing-desc',
      pillar: 'in_out_jenis',
      severity: 'PERINGATAN',
      title: `${jenisMissingDescCount} master Jenis Perubahan Stock belum menjelaskan arah penambahan/pengurangan`,
      detail:
        'Beberapa entri masih memakai keterangan "-" sehingga operator baru berisiko keliru memilih tipe mutasi.',
      impact:
        'Penambahan vs pengurangan saldo gudang lebih aman jika setiap jenis memiliki panduan arah yang tegas.',
      entityLabel: 'Master Jenis Perubahan Stock',
      canAutoFix: true,
    });
  }

  if (badDateLogCount > 0) {
    inOutJenisIssues.push({
      id: 'io-bad-date-format',
      pillar: 'in_out_jenis',
      severity: 'PERINGATAN',
      title: `${badDateLogCount} log Stock In/Out memiliki format tanggal kosong atau belum standar`,
      detail:
        'Tanggal berbentuk ISO atau kosong menyulitkan pengurutan kronologis di tabel riwayat Stock In/Out.',
      impact: 'Riwayat keluar-masuk harian tampil kurang seragam saat diaudit.',
      entityLabel: 'Kronologi Log Stock In/Out',
      canAutoFix: true,
    });
  }

  if (invalidQtyOrLoopCount > 0) {
    inOutJenisIssues.push({
      id: 'io-invalid-qty-or-loop',
      pillar: 'in_out_jenis',
      severity: 'KRITIS',
      title: `${invalidQtyOrLoopCount} log Stock In/Out memiliki jumlah ≤ 0 atau sumber & tujuan identik`,
      detail:
        'Terdapat catatan pergerakan stok dengan nilai kuantitas tidak valid atau dipindahkan ke kontainer yang sama.',
      impact:
        'Berisiko mencemari histori pergerakan stok gudang saat audit stok opname.',
      entityLabel: 'Validitas Transaksi In/Out',
      canAutoFix: false,
    });
  }

  // =========================================================================
  // PILAR 3: VENDOR PERCETAKAN & REGISTRASI MITRA PRODUKSI
  // =========================================================================
  const masterPercetakanNames = new Set(
    percetakanList.map((p) => (p.namaPercetakan || '').trim().toLowerCase())
  );
  const discoveredUnregisteredPrinters = new Set<string>();

  stockIoRecords.forEach((rec) => {
    extractPrinterNamesFromText(`${rec.sumberLokasi || ''} ${rec.keterangan || ''}`).forEach(
      (name) => {
        if (!masterPercetakanNames.has(name.toLowerCase())) {
          discoveredUnregisteredPrinters.add(name);
        }
      }
    );
  });

  ongoingCards.forEach((card) => {
    const combinedText = [
      card.catatan || '',
      card.proyekSapaKeterangan || '',
      ...(card.pekerjaanAjak || []).map((a) => `${a.namaPekerjaan} ${a.keterangan || ''}`),
      ...(card.kendala || []).map((k) => `${k.judul} ${k.deskripsi} ${k.solusi || ''}`),
    ].join(' ');
    extractPrinterNamesFromText(combinedText).forEach((name) => {
      if (!masterPercetakanNames.has(name.toLowerCase())) {
        discoveredUnregisteredPrinters.add(name);
      }
    });
  });

  if (discoveredUnregisteredPrinters.size > 0) {
    percetakanVendorIssues.push({
      id: 'pr-unregistered-vendor-refs',
      pillar: 'percetakan_vendor',
      severity: 'PERINGATAN',
      title: `${discoveredUnregisteredPrinters.size} nama percetakan di log In/Out atau Ongoing belum terdaftar di Master`,
      detail: `Terdeteksi nama mitra: ${Array.from(discoveredUnregisteredPrinters)
        .slice(0, 3)
        .join(', ')}.`,
      impact:
        'Mitra cetak belum muncul pada pilihan dropdown cepat saat mencatat barang masuk cetak baru.',
      entityLabel: 'Referensi Percetakan Lintas Modul',
      canAutoFix: true,
    });
  }

  const vendorPlaceholderFieldsCount = percetakanList.filter((p) => {
    const emptyKontak = !p.kontak?.trim() || p.kontak.trim() === '-';
    const emptyAlamat = !p.alamat?.trim() || p.alamat.trim() === '-';
    const emptyKet = !p.keterangan?.trim() || p.keterangan.trim() === '-';
    return emptyKontak || emptyAlamat || emptyKet;
  }).length;

  if (vendorPlaceholderFieldsCount > 0) {
    percetakanVendorIssues.push({
      id: 'pr-placeholder-profiles',
      pillar: 'percetakan_vendor',
      severity: 'PERINGATAN',
      title: `${vendorPlaceholderFieldsCount} profil percetakan memiliki PIC, alamat, atau spesialisasi placeholder`,
      detail:
        'Field kontak/alamat/keterangan masih bernilai "-" atau kosong pada direktori mitra percetakan.',
      impact:
        'Tim PNB & Gudang kehilangan konteks keahlian cetak serta alamat pengiriman dummy/PO.',
      entityLabel: 'Direktori Master Percetakan',
      canAutoFix: true,
    });
  }

  const inactiveVendors = percetakanList.filter((p) => {
    const lowName = (p.namaPercetakan || '').toLowerCase();
    const usedInIo = stockIoRecords.some((r) =>
      `${r.sumberLokasi} ${r.keterangan || ''}`.toLowerCase().includes(lowName)
    );
    const usedInOngoing = ongoingCards.some((c) =>
      `${c.catatan || ''} ${(c.pekerjaanAjak || [])
        .map((a) => `${a.namaPekerjaan} ${a.keterangan || ''}`)
        .join(' ')}`
        .toLowerCase()
        .includes(lowName)
    );
    return !usedInIo && !usedInOngoing;
  });

  if (inactiveVendors.length > 0 && percetakanList.length > 0) {
    percetakanVendorIssues.push({
      id: 'pr-standby-vendors-info',
      pillar: 'percetakan_vendor',
      severity: 'INFO',
      title: `${inactiveVendors.length} mitra percetakan berstatus cadangan tanpa riwayat log aktif`,
      detail: `Mitra cadangan: ${inactiveVendors
        .slice(0, 3)
        .map((v) => v.namaPercetakan)
        .join(', ')}.`,
      impact:
        'Siap dijadikan vendor alternatif saat antrean cetak di percetakan utama padat.',
      entityLabel: 'Utilisasi Mitra Percetakan',
      canAutoFix: false,
    });
  }

  // =========================================================================
  // PILAR 4: HAMBATAN PIPELINE, DEPENDENSI & KENDALA ONGOING S-SALUR
  // =========================================================================
  const cardById = new Map(ongoingCards.map((c) => [c.id, c]));

  let readyToAdvanceCount = 0;
  let staleDependencyCount = 0;
  let solvableKendalaCount = 0;
  let openUnsolvedKendalaCount = 0;
  let missingAssigneeOrTargetCount = 0;

  ongoingCards.forEach((card) => {
    const checks = card.checklists || [];
    const jobs = card.pekerjaanAjak || [];
    const hasWork = checks.length > 0 || jobs.length > 0;
    const allChecksDone = checks.every((ch) => ch.completed);
    const allJobsDone = jobs.every((jb) => jb.status === 'Selesai');

    if (card.stage !== 'done' && hasWork && allChecksDone && allJobsDone) {
      readyToAdvanceCount++;
    }

    if (card.dependsOnCardId) {
      const parent = cardById.get(card.dependsOnCardId);
      if (!parent || parent.stage === 'done') {
        staleDependencyCount++;
      }
    }

    (card.kendala || []).forEach((k) => {
      if (k.status !== 'Selesai') {
        if (k.solusi?.trim()) {
          solvableKendalaCount++;
        } else {
          openUnsolvedKendalaCount++;
        }
      }
    });

    if (
      card.stage !== 'done' &&
      (!card.picUtama?.trim() || !card.targetTerbit?.trim())
    ) {
      missingAssigneeOrTargetCount++;
    }
  });

  if (readyToAdvanceCount > 0) {
    ongoingPipelineIssues.push({
      id: 'on-ready-to-done',
      pillar: 'ongoing_pipeline',
      severity: 'KRITIS',
      title: `${readyToAdvanceCount} kartu Ongoing sudah 100% tuntas namun belum dipindah ke tahap Selesai`,
      detail:
        'Seluruh checklist dan pekerjaan A-AJAK kartu ini berstatus selesai tetapi masih tertahan di kolom berjalan.',
      impact:
        'Menghambat penerbitan ke katalog S-SALUR dan pencatatan Modal Cetak.',
      entityLabel: 'Pipeline Kanban Ongoing',
      canAutoFix: true,
    });
  }

  if (staleDependencyCount > 0) {
    ongoingPipelineIssues.push({
      id: 'on-stale-dependencies',
      pillar: 'ongoing_pipeline',
      severity: 'PERINGATAN',
      title: `${staleDependencyCount} kartu Ongoing memiliki gembok ketergantungan yang induknya sudah selesai`,
      detail:
        'Kartu prasyarat sudah selesai atau tidak lagi aktif, sehingga kartu turunan dapat langsung dibuka.',
      impact:
        'Tim produksi mengira item masih menunggu kartu sebelumnya padahal siap dikerjakan.',
      entityLabel: 'Dependensi Kartu Ongoing',
      canAutoFix: true,
    });
  }

  if (solvableKendalaCount > 0) {
    ongoingPipelineIssues.push({
      id: 'on-solvable-kendala',
      pillar: 'ongoing_pipeline',
      severity: 'PERINGATAN',
      title: `${solvableKendalaCount} kendala Ongoing sudah berisi solusi namun statusnya belum ditutup`,
      detail:
        'Catatan solusi sudah diinput pada kendala, tetapi status masih Open / Sedang Ditangani.',
      impact:
        'Menimbulkan alarm hambatan semu pada dasbor pengawasan pimpinan PNB.',
      entityLabel: 'Kendala Produksi Ongoing',
      canAutoFix: true,
    });
  }

  if (missingAssigneeOrTargetCount > 0) {
    ongoingPipelineIssues.push({
      id: 'on-missing-pic-target',
      pillar: 'ongoing_pipeline',
      severity: 'PERINGATAN',
      title: `${missingAssigneeOrTargetCount} kartu Ongoing aktif belum memiliki PIC Utama atau Target Terbit`,
      detail:
        'Kartu berjalan tanpa penanggung jawab atau tanggal target terbit standar.',
      impact:
        'Menyulitkan pelacakan tenggat penerbitan buku & penugasan tim A-AJAK.',
      entityLabel: 'Penugasan & Tenggat Ongoing',
      canAutoFix: true,
    });
  }

  if (openUnsolvedKendalaCount > 0) {
    ongoingPipelineIssues.push({
      id: 'on-open-unsolved-kendala',
      pillar: 'ongoing_pipeline',
      severity: 'KRITIS',
      title: `${openUnsolvedKendalaCount} kendala produksi Ongoing aktif menunggu penyelesaian tim`,
      detail:
        'Terdapat kendala berstatus Open atau Sedang Ditangani tanpa catatan solusi final.',
      impact:
        'Berpotensi memundurkan target terbit apabila tidak segera ditindaklanjuti.',
      entityLabel: 'Eskalasi Kendala Ongoing',
      canAutoFix: false,
    });
  }

  const allIssues = [
    ...gudangKatalogIssues,
    ...inOutJenisIssues,
    ...percetakanVendorIssues,
    ...ongoingPipelineIssues,
  ];

  const criticalCount = allIssues.filter((i) => i.severity === 'KRITIS').length;
  const fixableCount = allIssues.filter((i) => i.canAutoFix).length;

  return {
    gudangKatalogIssues,
    inOutJenisIssues,
    percetakanVendorIssues,
    ongoingPipelineIssues,
    allIssues,
    totalIssueCount: allIssues.length,
    criticalCount,
    fixableCount,
    summaryMetrics: {
      activeCatalogCount: activeCatalog.length,
      catalogSyncMismatchCount: catalogMismatchCount + missingInStokCount,
      unregisteredJenisCount: unregisteredJenisNames.size,
      registeredPercetakanCount: percetakanList.length,
      openKendalaCount: openUnsolvedKendalaCount + solvableKendalaCount,
      readyToAdvanceOngoingCount: readyToAdvanceCount,
    },
  };
}

// ===========================================================================
// AKSI PERBAIKAN 1-KLIK LINTAS 4 PILAR
// ===========================================================================

export function executeOneClickHealGudangCatalogSync(params: {
  salurItems?: SalurProduct[];
  stokItems?: StokSalurItem[];
  lokasiList?: LokasiStokItemSalur[];
  onUpdateSalurItems?: (updated: SalurProduct[]) => void;
  actorName?: string;
}): {
  catalogSyncedCount: number;
  stokAllocatedCount: number;
  lokasiEnrichedCount: number;
} {
  const sourceCatalog =
    params.salurItems && params.salurItems.length > 0
      ? params.salurItems
      : getStoredSalurProducts();
  const sourceStok =
    params.stokItems && params.stokItems.length > 0
      ? params.stokItems
      : getStoredStokSalurItems(sourceCatalog);
  const sourceLokasi =
    params.lokasiList && params.lokasiList.length > 0
      ? params.lokasiList
      : getStoredLokasiStokSalur();
  const gudangList = getStoredGudangSalurData();

  const defaultLocName =
    sourceLokasi[0]?.lokasi || gudangList[0]?.namaLokasi || 'Rumah Tsa-Tsa';
  const defaultLocType = sourceLokasi[0]?.jenisLokasi || 'Gudang YPPLN';

  let catalogSyncedCount = 0;
  let stokAllocatedCount = 0;
  let lokasiEnrichedCount = 0;

  const updatedStok: StokSalurItem[] = sourceStok.map((si) =>
    stripUndefinedForFirestore({ ...si })
  );
  const updatedGudang: GudangLocationData[] = gudangList.map((g) => ({
    ...g,
    containers: g.containers.map((c) => ({
      ...c,
      items: [...c.items],
    })),
  }));

  const updatedCatalog: SalurProduct[] = sourceCatalog.map((prod) => {
    const idx = updatedStok.findIndex(
      (si) =>
        si.productId === prod.id || isMatchingSalurItem(si.namaItem, prod.title)
    );

    if (idx === -1) {
      const initQty = Math.max(0, Number(prod.stock) || 0);
      const newContainer: ContainerItemAllocation = {
        id: `cont-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        namaContainer: 'Container Utama',
        lokasiGudang: defaultLocName,
        jenisLokasi: defaultLocType,
        stok: initQty,
        keterangan: 'Alokasi awal otomatis dari Katalog S-SALUR',
        tanggal: formatDateDisplayId(),
      };
      const newStokRow: StokSalurItem = stripUndefinedForFirestore({
        id: `stok-auto-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: prod.id,
        namaItem: prod.title,
        subtitle: `${prod.subJenis || 'Buku'}, ${prod.code || prod.id} - ${prod.detailedInfo?.year || new Date().getFullYear()}`,
        subJenis: prod.subJenis || 'Buku Berbayar',
        tanggal: formatDateDisplayId(),
        stok: initQty,
        jumlahLokasi: 1,
        jumlahContainer: 1,
        keterangan: 'Sinkronisasi otomatis katalog ke gudang',
        containers: [newContainer],
      });
      updatedStok.push(newStokRow);
      stokAllocatedCount++;

      // Register in GudangLocationData too if matching warehouse exists
      const gTarget = updatedGudang[0];
      if (gTarget) {
        if (gTarget.containers.length === 0) {
          gTarget.containers.push({
            id: `gcont-${Date.now()}`,
            namaContainer: 'Container Utama',
            lokasiGudang: gTarget.namaLokasi || defaultLocName,
            jenisLokasi: gTarget.jenisLokasi || defaultLocType,
            judulItem: 0,
            stok: 0,
            keterangan: '-',
            items: [],
          });
        }
        const targetCont = gTarget.containers[0];
        if (
          !targetCont.items.some((it) =>
            isMatchingSalurItem(it.namaItem, prod.title)
          )
        ) {
          targetCont.items.push({
            id: `git-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            itemId: newStokRow.id,
            namaItem: prod.title,
            subtitle: newStokRow.subtitle,
            stokTotal: initQty,
            stok: initQty,
            keterangan: 'Alokasi otomatis katalog',
          });
          targetCont.judulItem = targetCont.items.length;
          targetCont.stok = targetCont.items.reduce(
            (sum, it) => sum + (Number(it.stok) || 0),
            0
          );
        }
      }
      return prod;
    }

    const stRow = updatedStok[idx];
    const containerSum =
      stRow.containers && stRow.containers.length > 0
        ? stRow.containers.reduce((sum, c) => sum + (Number(c.stok) || 0), 0)
        : Number(stRow.stok) || 0;

    if (Number(stRow.stok || 0) !== containerSum) {
      updatedStok[idx] = stripUndefinedForFirestore({
        ...stRow,
        stok: containerSum,
      });
    }

    if (Number(prod.stock || 0) !== containerSum) {
      catalogSyncedCount++;
      return stripUndefinedForFirestore({
        ...prod,
        stock: containerSum,
      });
    }
    return prod;
  });

  const updatedLokasi: LokasiStokItemSalur[] = sourceLokasi.map((loc) => {
    const emptyJenis = !loc.jenisLokasi?.trim() || loc.jenisLokasi.trim() === '-';
    const emptyKet = !loc.keterangan?.trim() || loc.keterangan.trim() === '-';
    if (!emptyJenis && !emptyKet) return loc;
    lokasiEnrichedCount++;
    return stripUndefinedForFirestore({
      ...loc,
      jenisLokasi: emptyJenis ? 'Gudang YPPLN' : loc.jenisLokasi,
      keterangan: emptyKet
        ? `Lokasi penyimpanan aktif (${loc.lokasi})`
        : loc.keterangan,
    });
  });

  if (stokAllocatedCount > 0 || catalogSyncedCount > 0) {
    saveStoredStokSalurItems(updatedStok);
    saveStoredGudangSalurData(updatedGudang);
    saveCatalogSalurItems(updatedCatalog, params.onUpdateSalurItems);
  }
  if (lokasiEnrichedCount > 0) {
    saveStoredLokasiStokSalur(updatedLokasi);
  }

  if (catalogSyncedCount + stokAllocatedCount + lokasiEnrichedCount > 0) {
    dispatchAuditEvent({
      module: 'S-SALUR',
      actionType: 'Sinkronisasi Gudang & Katalog',
      recordId: 'stok-katalog-sync',
      recordTitle: 'Katalog Item S-SALUR ↔ Stok Gudang',
      field: 'stock & lokasiGudang',
      oldValue: `${catalogSyncedCount} selisih stok, ${stokAllocatedCount} belum teralokasi`,
      newValue: `Diselaraskan (${lokasiEnrichedCount} lokasi dilengkapi)`,
      alasan: 'Aksi perbaikan 1-klik Kendali Stok Gudang & Katalog S-SALUR',
      author: params.actorName || 'Admin Gudang S-SALUR',
    });
    emitStokInOutOngoingGovernanceUpdated();
  }

  return {
    catalogSyncedCount,
    stokAllocatedCount,
    lokasiEnrichedCount,
  };
}

export function executeOneClickHealStockIoAndJenisPerubahan(params: {
  stockIoRecords?: StockInOutSalurRecord[];
  jenisPerubahanList?: JenisPerubahanStockSalur[];
  actorName?: string;
} = {}): {
  jenisRegisteredCount: number;
  jenisEnrichedCount: number;
  datesNormalizedCount: number;
} {
  const sourceIo =
    params.stockIoRecords && params.stockIoRecords.length > 0
      ? params.stockIoRecords
      : getStoredStockInOutSalur();
  const sourceJenis =
    params.jenisPerubahanList && params.jenisPerubahanList.length > 0
      ? params.jenisPerubahanList
      : getStoredJenisPerubahanSalur();

  let jenisRegisteredCount = 0;
  let jenisEnrichedCount = 0;
  let datesNormalizedCount = 0;

  const updatedJenis: JenisPerubahanStockSalur[] = sourceJenis.map((jp) => {
    if (!jp.keterangan?.trim() || jp.keterangan.trim() === '-') {
      jenisEnrichedCount++;
      return stripUndefinedForFirestore({
        ...jp,
        keterangan: inferJenisDirectionDescription(jp.jenisPerubahan),
      });
    }
    return jp;
  });

  const existingKeys = new Set(
    updatedJenis.map((jp) => (jp.jenisPerubahan || '').trim().toLowerCase())
  );

  const updatedIo: StockInOutSalurRecord[] = sourceIo.map((rec) => {
    const jpName = (rec.jenisPerubahan || '').trim();
    if (jpName && !existingKeys.has(jpName.toLowerCase())) {
      existingKeys.add(jpName.toLowerCase());
      jenisRegisteredCount++;
      updatedJenis.push(
        stripUndefinedForFirestore({
          id: `jp-auto-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          jenisPerubahan: jpName,
          keterangan: inferJenisDirectionDescription(jpName),
        })
      );
    }
    if (isNonStandardDateText(rec.tanggal)) {
      datesNormalizedCount++;
      return stripUndefinedForFirestore({
        ...rec,
        tanggal: formatDateDisplayId(rec.tanggal),
      });
    }
    return rec;
  });

  if (jenisRegisteredCount > 0 || jenisEnrichedCount > 0) {
    saveStoredJenisPerubahanSalur(updatedJenis);
  }
  if (datesNormalizedCount > 0) {
    saveStoredStockInOutSalur(updatedIo);
  }

  if (jenisRegisteredCount + jenisEnrichedCount + datesNormalizedCount > 0) {
    dispatchAuditEvent({
      module: 'S-SALUR',
      actionType: 'Penertiban Jenis Perubahan & Log In/Out',
      recordId: 'jenis-perubahan-stock-io',
      recordTitle: 'Master Jenis Perubahan & Stock In/Out',
      field: 'jenisPerubahan & tanggal',
      oldValue: `${jenisRegisteredCount} tak terdaftar, ${datesNormalizedCount} tanggal non-standar`,
      newValue: `Ditertibkan (${jenisEnrichedCount} keterangan dilengkapi)`,
      alasan: 'Aksi perbaikan 1-klik Kendali In/Out & Jenis Perubahan Stock',
      author: params.actorName || 'Admin Gudang S-SALUR',
    });
    emitStokInOutOngoingGovernanceUpdated();
  }

  return {
    jenisRegisteredCount,
    jenisEnrichedCount,
    datesNormalizedCount,
  };
}

export function executeOneClickHealPercetakanMaster(params: {
  percetakanList?: PercetakanSalurItem[];
  stockIoRecords?: StockInOutSalurRecord[];
  ongoingCards?: OngoingItemSalurCard[];
  actorName?: string;
} = {}): {
  vendorsRegisteredCount: number;
  profilesEnrichedCount: number;
} {
  const sourcePercetakan =
    params.percetakanList && params.percetakanList.length > 0
      ? params.percetakanList
      : getStoredPercetakanSalur();
  const stockIoRecords =
    params.stockIoRecords && params.stockIoRecords.length > 0
      ? params.stockIoRecords
      : getStoredStockInOutSalur();
  const ongoingCards =
    params.ongoingCards && params.ongoingCards.length > 0
      ? params.ongoingCards
      : getOngoingItemSalurFromStorage();

  let vendorsRegisteredCount = 0;
  let profilesEnrichedCount = 0;

  const updatedPercetakan: PercetakanSalurItem[] = sourcePercetakan.map((p) => {
    const needKontak = !p.kontak?.trim() || p.kontak.trim() === '-';
    const needAlamat = !p.alamat?.trim() || p.alamat.trim() === '-';
    const needKet = !p.keterangan?.trim() || p.keterangan.trim() === '-';
    if (!needKontak && !needAlamat && !needKet) return p;
    profilesEnrichedCount++;
    return stripUndefinedForFirestore({
      ...p,
      kontak: needKontak ? 'Tim Layanan Produksi' : p.kontak,
      alamat: needAlamat ? 'Alamat produksi menunggu pembaruan PIC' : p.alamat,
      keterangan: needKet
        ? `Mitra cetak literatur & buku S-SALUR (${p.namaPercetakan})`
        : p.keterangan,
    });
  });

  const existingKeys = new Set(
    updatedPercetakan.map((p) => (p.namaPercetakan || '').trim().toLowerCase())
  );

  const registerIfMissing = (name: string, sourceLabel: string) => {
    if (existingKeys.has(name.toLowerCase())) return;
    existingKeys.add(name.toLowerCase());
    vendorsRegisteredCount++;
    updatedPercetakan.unshift(
      stripUndefinedForFirestore({
        id: `percetakan-auto-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        namaPercetakan: name,
        kontak: 'PIC Produksi Mitra',
        telepon: '-',
        alamat: 'Menunggu konfirmasi alamat mitra cetak',
        keterangan: `Didaftarkan otomatis dari referensi ${sourceLabel}`,
        createdAt: formatDateDisplayId(),
      })
    );
  };

  stockIoRecords.forEach((rec) => {
    extractPrinterNamesFromText(`${rec.sumberLokasi || ''} ${rec.keterangan || ''}`).forEach(
      (name) => registerIfMissing(name, 'Stock In/Out')
    );
  });

  ongoingCards.forEach((card) => {
    const combinedText = [
      card.catatan || '',
      card.proyekSapaKeterangan || '',
      ...(card.pekerjaanAjak || []).map((a) => `${a.namaPekerjaan} ${a.keterangan || ''}`),
      ...(card.kendala || []).map((k) => `${k.judul} ${k.deskripsi} ${k.solusi || ''}`),
    ].join(' ');
    extractPrinterNamesFromText(combinedText).forEach((name) =>
      registerIfMissing(name, `Ongoing (${card.kodeItem || card.namaItem})`)
    );
  });

  if (vendorsRegisteredCount > 0 || profilesEnrichedCount > 0) {
    saveStoredPercetakanSalur(updatedPercetakan);
    dispatchAuditEvent({
      module: 'S-SALUR',
      actionType: 'Sinkronisasi Master Percetakan',
      recordId: 'percetakan-salur-master',
      recordTitle: 'Direktori Mitra Percetakan S-SALUR',
      field: 'namaPercetakan & profil',
      oldValue: `${vendorsRegisteredCount} belum terdaftar, ${profilesEnrichedCount} placeholder`,
      newValue: 'Mitra & profil cetak dilengkapi',
      alasan: 'Aksi perbaikan 1-klik Kendali Vendor Percetakan S-SALUR',
      author: params.actorName || 'Admin Percetakan S-SALUR',
    });
    emitStokInOutOngoingGovernanceUpdated();
  }

  return {
    vendorsRegisteredCount,
    profilesEnrichedCount,
  };
}

export function executeOneClickHealOngoingPipelineBlockers(params: {
  ongoingCards?: OngoingItemSalurCard[];
  actorName?: string;
} = {}): {
  advancedToDoneCount: number;
  dependenciesUnlockedCount: number;
  kendalaClosedCount: number;
  metadataFilledCount: number;
} {
  const sourceCards =
    params.ongoingCards && params.ongoingCards.length > 0
      ? params.ongoingCards
      : getOngoingItemSalurFromStorage();
  const cardById = new Map(sourceCards.map((c) => [c.id, c]));

  let advancedToDoneCount = 0;
  let dependenciesUnlockedCount = 0;
  let kendalaClosedCount = 0;
  let metadataFilledCount = 0;

  const nowIso = new Date().toISOString().slice(0, 10);
  const doneTimestamp = `${formatDateDisplayId()}, ${new Date()
    .toTimeString()
    .slice(0, 5)}`;

  const updatedCards: OngoingItemSalurCard[] = sourceCards.map((card) => {
    let changed = false;
    let nextStage = card.stage;
    let nextSelesaiAt = card.selesaiAt;
    let nextDepId = card.dependsOnCardId;
    let nextDepTitle = card.dependsOnCardTitle;
    let nextPic = card.picUtama;
    let nextTarget = card.targetTerbit;
    let nextKendala = card.kendala;

    const checks = card.checklists || [];
    const jobs = card.pekerjaanAjak || [];
    const hasWork = checks.length > 0 || jobs.length > 0;
    const allChecksDone = checks.every((ch) => ch.completed);
    const allJobsDone = jobs.every((jb) => jb.status === 'Selesai');

    if (card.stage !== 'done' && hasWork && allChecksDone && allJobsDone) {
      nextStage = 'done';
      nextSelesaiAt = card.selesaiAt || doneTimestamp;
      advancedToDoneCount++;
      changed = true;
    }

    if (card.dependsOnCardId) {
      const parent = cardById.get(card.dependsOnCardId);
      if (!parent || parent.stage === 'done') {
        nextDepId = undefined;
        nextDepTitle = undefined;
        dependenciesUnlockedCount++;
        changed = true;
      }
    }

    if (Array.isArray(card.kendala) && card.kendala.length > 0) {
      let localClosed = 0;
      const mappedK = card.kendala.map((k) => {
        if (k.status !== 'Selesai' && k.solusi?.trim()) {
          localClosed++;
          return { ...k, status: 'Selesai' as const };
        }
        return k;
      });
      if (localClosed > 0) {
        nextKendala = mappedK;
        kendalaClosedCount += localClosed;
        changed = true;
      }
    }

    if (nextStage !== 'done') {
      const missingPic = !card.picUtama?.trim();
      const missingTarget = !card.targetTerbit?.trim();
      if (missingPic || missingTarget) {
        if (missingPic) nextPic = 'Tim Penerbitan PNB';
        if (missingTarget) {
          const d = new Date();
          d.setDate(d.getDate() + 30);
          nextTarget = `${d.getDate()} ${MONTH_SHORT_ID[d.getMonth()]} ${d.getFullYear()}`;
        }
        metadataFilledCount++;
        changed = true;
      }
    }

    if (!changed) return card;

    return stripUndefinedForFirestore({
      ...card,
      stage: nextStage,
      selesaiAt: nextSelesaiAt,
      dependsOnCardId: nextDepId,
      dependsOnCardTitle: nextDepTitle,
      picUtama: nextPic,
      targetTerbit: nextTarget,
      kendala: nextKendala,
      updatedAt: nowIso,
    });
  });

  if (
    advancedToDoneCount +
      dependenciesUnlockedCount +
      kendalaClosedCount +
      metadataFilledCount >
    0
  ) {
    saveOngoingItemSalurToStorage(updatedCards);
    dispatchAuditEvent({
      module: 'S-SALUR',
      actionType: 'Pelancaran Pipeline Ongoing S-SALUR',
      recordId: 'ongoing-pipeline-sync',
      recordTitle: 'Kanban Ongoing Create Item S-SALUR',
      field: 'stage, dependsOn & kendala',
      oldValue: `${advancedToDoneCount} tertahan selesai, ${dependenciesUnlockedCount} gembok lama`,
      newValue: `${advancedToDoneCount} selesai, ${dependenciesUnlockedCount} dibuka, ${kendalaClosedCount} kendala ditutup`,
      alasan: 'Aksi perbaikan 1-klik Kendali Pipeline Ongoing S-SALUR',
      author: params.actorName || 'Admin Penerbitan PNB',
    });
    emitStokInOutOngoingGovernanceUpdated();
  }

  return {
    advancedToDoneCount,
    dependenciesUnlockedCount,
    kendalaClosedCount,
    metadataFilledCount,
  };
}
