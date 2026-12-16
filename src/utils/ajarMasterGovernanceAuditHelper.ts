import {
  ItemAjarChild,
  ItemAjarEvent,
  INITIAL_ITEM_AJAR_EVENTS,
} from '../itemAjarData';
import {
  SubJenisItemAjarItem,
  getSubJenisAjarFromStorage,
  saveSubJenisAjarToStorage,
} from '../subJenisAjarData';
import {
  JenisAcaraItemAjarItem,
  getJenisAcaraAjarFromStorage,
  saveJenisAcaraAjarToStorage,
} from '../jenisAcaraAjarData';
import {
  PengisiAcaraItemAjarItem,
  getPengisiAcaraAjarFromStorage,
  savePengisiAcaraAjarToStorage,
} from '../pengisiAcaraAjarData';
import {
  PanitiaNode,
  loadStrukturKepanitiaan,
  saveStrukturKepanitiaan,
} from '../kepanitiaanAjarData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { IdentitasItem, INITIAL_IDENTITAS } from '../identitasData';
import { PosPemasukanGroup } from '../posPemasukanData';
import {
  PosPemasukanSubJenisMapping,
  savePosPemasukanSubJenisToStorage,
} from '../posPemasukanSubJenisData';
import { KaryawanItem, ProjectItem, VolunteerAJarItem } from '../types';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import { dispatchAuditEvent } from './auditEventBus';
import {
  loadItemAjarEventsMerged,
  notifyAjarSSebarAuditUpdated,
  saveItemAjarEventsMerged,
} from './ajarSSebarAuditHelper';

export const AJAR_MASTER_GOVERNANCE_UPDATED_EVENT =
  'yppln_ajar_master_governance_updated';

export function emitAjarMasterGovernanceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(AJAR_MASTER_GOVERNANCE_UPDATED_EVENT));
  }
}

export type AjarMasterPillar =
  | 'sub_jenis_jenis_acara'
  | 'item_ajar_catalog'
  | 'pengisi_acara'
  | 'kepanitiaan_peserta';

export type AjarMasterSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface AjarMasterGovernanceIssue {
  id: string;
  pillar: AjarMasterPillar;
  issueType:
    | 'sub_jenis_unmapped_pos'
    | 'sub_jenis_missing_kode'
    | 'sub_jenis_event_unregistered'
    | 'pos_subjenis_mapping_gap'
    | 'jenis_acara_placeholder_kode'
    | 'jenis_acara_unmapped_pos'
    | 'jenis_acara_missing_core'
    | 'jenis_acara_duplicate'
    | 'item_ajar_legacy_var_year'
    | 'item_ajar_missing_curriculum_vars'
    | 'item_ajar_missing_divisi_or_proyek'
    | 'item_ajar_package_desc_gap'
    | 'pengisi_missing_keterangan'
    | 'pengisi_duplicate_role'
    | 'pengisi_missing_core_roles'
    | 'pengisi_volunteer_pool_gap'
    | 'kepanitiaan_single_person_overload'
    | 'kepanitiaan_missing_core_divisions'
    | 'kepanitiaan_typo_or_empty_tugas'
    | 'transaksi_ajar_event_package_drift';
  severity: AjarMasterSeverity;
  title: string;
  description: string;
  recommendation: string;
  canAutoFix: boolean;
  targetId: string;
  targetLabel: string;
}

export interface AjarMasterGovernanceDigest {
  subJenisJenisAcaraIssues: AjarMasterGovernanceIssue[];
  itemAjarCatalogIssues: AjarMasterGovernanceIssue[];
  pengisiAcaraIssues: AjarMasterGovernanceIssue[];
  kepanitiaanPesertaIssues: AjarMasterGovernanceIssue[];
  allIssues: AjarMasterGovernanceIssue[];
  totalIssueCount: number;
  autoFixableCount: number;
  criticalCount: number;
  highCount: number;
  summary: {
    totalSubJenis: number;
    mappedSubJenisPosCount: number;
    totalJenisAcara: number;
    totalItemAjarEvents: number;
    totalPengisiRoles: number;
    activeAjarVolunteerCount: number;
    balancedKepanitiaanEventsCount: number;
  };
}

function norm(val?: string): string {
  return (val || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function deriveShortCode(label: string, existingCodes: Set<string>): string {
  const clean = (label || '').trim();
  const knownMap: Record<string, string> = {
    talkshow: 'TLK',
    'bedah buku': 'BDB',
    retreat: 'RET',
    festival: 'FST',
    webinar: 'WBN',
    pelatihan: 'PLT',
    workshop: 'WKS',
    seminar: 'SMN',
  };
  const key = norm(clean);
  for (const [k, v] of Object.entries(knownMap)) {
    if (key.includes(k) && !existingCodes.has(v)) {
      return v;
    }
  }
  const words = clean
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  let candidate =
    words.length >= 2
      ? words
          .slice(0, 4)
          .map((w) => w[0])
          .join('')
          .toUpperCase()
      : (words[0] || 'AJR').slice(0, 4).toUpperCase();
  if (candidate.length < 2) candidate = 'AJR';
  let suffix = 1;
  let unique = candidate;
  while (existingCodes.has(unique)) {
    unique = `${candidate}${suffix}`;
    suffix += 1;
  }
  return unique;
}

function resolveCanonicalAjarPosName(
  posPemasukanList: PosPemasukanGroup[]
): string {
  const yppln = posPemasukanList.find((p) =>
    norm(p.namaPosPemasukan).includes('pemasukan yppln')
  );
  if (yppln) return yppln.namaPosPemasukan;
  if (posPemasukanList.length > 0) return posPemasukanList[0].namaPosPemasukan;
  return 'Pemasukan YPPLN';
}

function extractEventYear(evt: ItemAjarEvent): string | null {
  const match = `${evt.name} ${evt.subtitle} ${evt.tanggalRange}`.match(
    /\b(20\d{2})\b/
  );
  return match ? match[1] : null;
}

const CORE_PENGISI_ROLES: Array<{
  namaPengisiAcara: string;
  keterangan: string;
}> = [
  {
    namaPengisiAcara: 'Pembicara',
    keterangan: 'Narasumber utama penyampai materi Dharma atau topik acara',
  },
  {
    namaPengisiAcara: 'Moderator',
    keterangan: 'Pemandu jalannya sesi dialog, tanya jawab, dan panel diskusi',
  },
  {
    namaPengisiAcara: 'Narasumber / Guru Dharma',
    keterangan: 'Bhikkhu, Acharya, atau Guru Dharma pengajar materi inti',
  },
  {
    namaPengisiAcara: 'MC / Pembawa Acara',
    keterangan: 'Pembawa acara pembukaan, transisi sesi, dan penutupan',
  },
  {
    namaPengisiAcara: 'Fasilitator Meditasi',
    keterangan: 'Pemandu praktik meditasi Shamatha, Vipassana, dan refleksi',
  },
  {
    namaPengisiAcara: 'Penerjemah Dharma',
    keterangan:
      'Penerjemah simultan atau konsekutif untuk pembicara internasional',
  },
];

const CORE_JENIS_ACARA_DEFAULTS: Array<{
  namaJenisAcara: string;
  kode: string;
  iconLetter: string;
  iconBg: string;
  keterangan: string;
}> = [
  {
    namaJenisAcara: 'Retreat Dharma',
    kode: 'RET',
    iconLetter: 'R',
    iconBg: '#008d91',
    keterangan: 'Retreat pengajaran & meditasi intensif multi-hari',
  },
  {
    namaJenisAcara: 'Festival & Pameran Dharma',
    kode: 'FST',
    iconLetter: 'F',
    iconBg: '#7c3aed',
    keterangan: 'Festival pengajaran & pameran literatur Dharma berskala besar',
  },
  {
    namaJenisAcara: 'Webinar & Diskusi Online',
    kode: 'WBN',
    iconLetter: 'W',
    iconBg: '#dc2626',
    keterangan: 'Sesi pengajaran dan dialog Dharma daring via Zoom / YouTube',
  },
];

export function buildAjarMasterGovernanceDigest(params: {
  subJenisAjarList?: SubJenisItemAjarItem[];
  jenisAcaraAjarList?: JenisAcaraItemAjarItem[];
  pengisiAcaraAjarList?: PengisiAcaraItemAjarItem[];
  events?: ItemAjarEvent[];
  posPemasukanList?: PosPemasukanGroup[];
  posPemasukanSubJenisList?: PosPemasukanSubJenisMapping[];
  transaksiAjarList?: TransaksiAjarItem[];
  identitasList?: IdentitasItem[];
  karyawanList?: KaryawanItem[];
  volunteerAJarList?: VolunteerAJarItem[];
  projects?: ProjectItem[];
}): AjarMasterGovernanceDigest {
  const subJenisAjarList =
    params.subJenisAjarList ?? getSubJenisAjarFromStorage();
  const jenisAcaraAjarList =
    params.jenisAcaraAjarList ?? getJenisAcaraAjarFromStorage();
  const pengisiAcaraAjarList =
    params.pengisiAcaraAjarList ?? getPengisiAcaraAjarFromStorage();
  const events =
    params.events && params.events.length > 0
      ? params.events
      : loadItemAjarEventsMerged();
  const posPemasukanList = params.posPemasukanList ?? [];
  const posPemasukanSubJenisList = params.posPemasukanSubJenisList ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const identitasList =
    params.identitasList && params.identitasList.length > 0
      ? params.identitasList
      : INITIAL_IDENTITAS;
  const volunteerAJarList = params.volunteerAJarList ?? [];

  const subJenisJenisAcaraIssues: AjarMasterGovernanceIssue[] = [];
  const itemAjarCatalogIssues: AjarMasterGovernanceIssue[] = [];
  const pengisiAcaraIssues: AjarMasterGovernanceIssue[] = [];
  const kepanitiaanPesertaIssues: AjarMasterGovernanceIssue[] = [];

  const canonicalPosName = resolveCanonicalAjarPosName(posPemasukanList);
  const validPosNames = new Set(
    posPemasukanList.map((p) => norm(p.namaPosPemasukan)).filter(Boolean)
  );

  // ==========================================================================
  // PILAR 1: SUB-JENIS & JENIS ACARA ITEM A-AJAR + POS PEMASUKAN MAPPING
  // ==========================================================================
  let mappedSubJenisPosCount = 0;
  const ajarMappings = posPemasukanSubJenisList.filter(
    (m) => m.sourceModule === 'A-AJAR'
  );

  subJenisAjarList.forEach((sj) => {
    const posClean = (sj.pos || '').trim();
    const matchedMapping = ajarMappings.find(
      (m) =>
        norm(m.subJenisId) === norm(sj.id) ||
        norm(m.namaSubJenis) === norm(sj.namaSubJenis) ||
        norm(m.namaSubJenis) === norm(sj.kode)
    );
    const hasValidFieldPos =
      Boolean(posClean) && posClean !== '-' && posClean !== '?';
    const hasValidMappingPos =
      Boolean(matchedMapping) &&
      (validPosNames.size === 0 ||
        validPosNames.has(norm(matchedMapping?.namaPosPemasukan))) &&
      norm(matchedMapping?.namaPosPemasukan) !== norm(sj.namaSubJenis);

    if (hasValidFieldPos || hasValidMappingPos) {
      mappedSubJenisPosCount += 1;
    }

    if (!hasValidFieldPos) {
      subJenisJenisAcaraIssues.push({
        id: `sj-pos-${sj.id}`,
        pillar: 'sub_jenis_jenis_acara',
        issueType: 'sub_jenis_unmapped_pos',
        severity: 'HIGH',
        title: `Sub-Jenis "${sj.namaSubJenis}" belum memetakan Pos Pemasukan`,
        description: `Kolom Pos pada master Sub-Jenis (${sj.kode}) masih bernilai "${posClean || '(Kosong)'}".`,
        recommendation: `Petakan otomatis ke Pos Pemasukan kanonik "${canonicalPosName}".`,
        canAutoFix: true,
        targetId: sj.id,
        targetLabel: `${sj.namaSubJenis} (${sj.kode})`,
      });
    }

    if (!sj.kode || sj.kode.trim() === '?' || sj.kode.trim() === '-') {
      subJenisJenisAcaraIssues.push({
        id: `sj-kode-${sj.id}`,
        pillar: 'sub_jenis_jenis_acara',
        issueType: 'sub_jenis_missing_kode',
        severity: 'MEDIUM',
        title: `Kode Sub-Jenis "${sj.namaSubJenis}" belum terisi`,
        description:
          'Kode singkatan Sub-Jenis diperlukan untuk klasifikasi dan filter katalog A-AJAR.',
        recommendation: 'Generate kode singkatan unik secara otomatis.',
        canAutoFix: true,
        targetId: sj.id,
        targetLabel: sj.namaSubJenis,
      });
    }

    if (posPemasukanSubJenisList.length > 0 && !hasValidMappingPos) {
      subJenisJenisAcaraIssues.push({
        id: `sj-psj-${sj.id}`,
        pillar: 'sub_jenis_jenis_acara',
        issueType: 'pos_subjenis_mapping_gap',
        severity: 'MEDIUM',
        title: `Mapping Pos Pemasukan untuk Sub-Jenis "${sj.namaSubJenis}" belum selaras`,
        description: matchedMapping
          ? `Mapping saat ini mengarah ke "${matchedMapping.namaPosPemasukan}" yang belum cocok dengan Pos Pemasukan resmi.`
          : `Sub-Jenis "${sj.namaSubJenis}" belum memiliki baris pemetaan pada Pos Pemasukan per Sub-Jenis.`,
        recommendation: `Sinkronkan mapping A-AJAR ke "${canonicalPosName}".`,
        canAutoFix: true,
        targetId: sj.id,
        targetLabel: `${sj.namaSubJenis} → ${canonicalPosName}`,
      });
    }
  });

  // Check if any event references a subJenis not registered in subJenisAjarList
  const unregisteredSubNames = new Set<string>();
  events.forEach((evt) => {
    const subName = (evt.subJenis || evt.subJenisItem || '').trim();
    if (!subName) return;
    const exists = subJenisAjarList.some(
      (sj) =>
        norm(sj.namaSubJenis) === norm(subName) ||
        norm(sj.kode) === norm(subName)
    );
    if (!exists && !unregisteredSubNames.has(norm(subName))) {
      unregisteredSubNames.add(norm(subName));
      subJenisJenisAcaraIssues.push({
        id: `sj-evt-unreg-${norm(subName)}`,
        pillar: 'sub_jenis_jenis_acara',
        issueType: 'sub_jenis_event_unregistered',
        severity: 'HIGH',
        title: `Sub-Jenis "${subName}" pada katalog acara belum ada di master`,
        description: `Acara "${evt.name}" memakai Sub-Jenis "${subName}" yang belum terdaftar di Master Sub-Jenis A-AJAR.`,
        recommendation: `Daftarkan otomatis "${subName}" ke Master Sub-Jenis & Pos Pemasukan.`,
        canAutoFix: true,
        targetId: evt.id,
        targetLabel: subName,
      });
    }
  });

  // Jenis Acara checks
  const seenJenisMap = new Map<string, string>();
  jenisAcaraAjarList.forEach((ja) => {
    const k = norm(ja.namaJenisAcara);
    if (seenJenisMap.has(k)) {
      subJenisJenisAcaraIssues.push({
        id: `ja-dup-${ja.id}`,
        pillar: 'sub_jenis_jenis_acara',
        issueType: 'jenis_acara_duplicate',
        severity: 'MEDIUM',
        title: `Duplikasi Jenis Acara "${ja.namaJenisAcara}"`,
        description: `Nama Jenis Acara "${ja.namaJenisAcara}" tercatat lebih dari satu kali di master.`,
        recommendation: 'Gabungkan entri duplikat sambil mempertahankan kode kanonik.',
        canAutoFix: true,
        targetId: ja.id,
        targetLabel: ja.namaJenisAcara,
      });
    } else {
      seenJenisMap.set(k, ja.id);
    }

    const kodeClean = (ja.kode || '').trim();
    if (!kodeClean || kodeClean === '?' || kodeClean === '-') {
      subJenisJenisAcaraIssues.push({
        id: `ja-kode-${ja.id}`,
        pillar: 'sub_jenis_jenis_acara',
        issueType: 'jenis_acara_placeholder_kode',
        severity: 'HIGH',
        title: `Kode Jenis Acara "${ja.namaJenisAcara}" masih placeholder ("${kodeClean || 'kosong'}")`,
        description: `Jenis Acara "${ja.namaJenisAcara}" belum memiliki kode singkatan standar.`,
        recommendation: 'Isi kode kanonik secara otomatis (mis. TLK, BDB).',
        canAutoFix: true,
        targetId: ja.id,
        targetLabel: ja.namaJenisAcara,
      });
    }

    const posClean = (ja.pos || '').trim();
    if (!posClean || posClean === '-' || posClean === '?') {
      subJenisJenisAcaraIssues.push({
        id: `ja-pos-${ja.id}`,
        pillar: 'sub_jenis_jenis_acara',
        issueType: 'jenis_acara_unmapped_pos',
        severity: 'HIGH',
        title: `Jenis Acara "${ja.namaJenisAcara}" belum memetakan Pos Pemasukan`,
        description: `Kolom Pos pada Jenis Acara "${ja.namaJenisAcara}" masih bernilai "${posClean || 'kosong'}".`,
        recommendation: `Hubungkan otomatis ke "${canonicalPosName}".`,
        canAutoFix: true,
        targetId: ja.id,
        targetLabel: ja.namaJenisAcara,
      });
    }
  });

  CORE_JENIS_ACARA_DEFAULTS.forEach((core) => {
    const prefix = norm(core.namaJenisAcara.split(' ')[0]);
    const exists = jenisAcaraAjarList.some((ja) =>
      norm(ja.namaJenisAcara).includes(prefix)
    );
    if (!exists) {
      subJenisJenisAcaraIssues.push({
        id: `ja-core-${core.kode}`,
        pillar: 'sub_jenis_jenis_acara',
        issueType: 'jenis_acara_missing_core',
        severity: 'LOW',
        title: `Kategori acara standar belum terdaftar: ${core.namaJenisAcara}`,
        description: `Acara aktif A-AJAR mencakup retreat, festival, dan webinar, namun master Jenis Acara belum memiliki "${core.namaJenisAcara}".`,
        recommendation: `Tambahkan "${core.namaJenisAcara}" (${core.kode}) dengan Pos "${canonicalPosName}".`,
        canAutoFix: true,
        targetId: core.kode,
        targetLabel: `${core.namaJenisAcara} (${core.kode})`,
      });
    }
  });

  // ==========================================================================
  // PILAR 2: KATALOG ITEM A-AJAR, KURIKULUM VARIABEL & PAKET PESERTA
  // ==========================================================================
  events.forEach((evt) => {
    const evtYear = extractEventYear(evt);
    const vars = Array.isArray(evt.variables) ? evt.variables : [];

    // 1. Wrong-year copy in variables (e.g., ILR 2021 listing ILR 2018)
    if (evtYear) {
      const legacyVar = vars.find((v) => {
        const m = v.match(/\b(20\d{2})\b/);
        return Boolean(m && m[1] !== evtYear && norm(v).includes('retreat'));
      });
      if (legacyVar) {
        itemAjarCatalogIssues.push({
          id: `ia-legacy-var-${evt.id}`,
          pillar: 'item_ajar_catalog',
          issueType: 'item_ajar_legacy_var_year',
          severity: 'HIGH',
          title: `Referensi tahun lama tertinggal di "${evt.name}"`,
          description: `Daftar variabel mencantumkan "${legacyVar}" yang tidak sesuai tahun acara (${evtYear}).`,
          recommendation: `Perbarui referensi variabel menjadi "${evt.name}".`,
          canAutoFix: true,
          targetId: evt.id,
          targetLabel: evt.name,
        });
      }
    }

    // 2. Missing variables or keteranganVariable
    if (vars.length === 0 || !(evt.keteranganVariable || '').trim()) {
      itemAjarCatalogIssues.push({
        id: `ia-vars-missing-${evt.id}`,
        pillar: 'item_ajar_catalog',
        issueType: 'item_ajar_missing_curriculum_vars',
        severity: 'MEDIUM',
        title: `Kurikulum & ringkasan variabel belum lengkap pada "${evt.name}"`,
        description:
          vars.length === 0
            ? 'Daftar variabel sesi materi masih kosong meskipun sub-item acara sudah tersedia.'
            : 'Ringkasan keterangan variabel utama acara masih kosong.',
        recommendation:
          'Hasilkan otomatis variabel kurikulum dari daftar anak item & topik acara.',
        canAutoFix: true,
        targetId: evt.id,
        targetLabel: evt.name,
      });
    }

    // 3. Missing proyekSapa or pemasukanDivisi
    if (!(evt.proyekSapa || '').trim() || !(evt.pemasukanDivisi || '').trim()) {
      itemAjarCatalogIssues.push({
        id: `ia-meta-${evt.id}`,
        pillar: 'item_ajar_catalog',
        issueType: 'item_ajar_missing_divisi_or_proyek',
        severity: 'MEDIUM',
        title: `Tautan Divisi / Proyek SAPA belum lengkap pada "${evt.name}"`,
        description: `Field proyekSapa ("${evt.proyekSapa || '-'}") atau pemasukanDivisi ("${evt.pemasukanDivisi || '-'}") masih kosong.`,
        recommendation: 'Tautkan ke Proyek SAPA yang sesuai & setel divisi kanonik EVE.',
        canAutoFix: true,
        targetId: evt.id,
        targetLabel: evt.name,
      });
    }

    // 4. Child descriptions or Paket keteranganPaket gaps
    const children = evt.children || [];
    const gapChildCount = children.filter((c) => {
      const noDesc = !c.description || c.description.trim() === '-';
      const isPaket = (c.badgeLetter || '').toUpperCase() === 'P';
      const noKetPaket =
        isPaket && (!c.keteranganPaket || c.keteranganPaket.trim() === '-');
      return noDesc || noKetPaket;
    }).length;
    if (gapChildCount > 0) {
      itemAjarCatalogIssues.push({
        id: `ia-child-desc-${evt.id}`,
        pillar: 'item_ajar_catalog',
        issueType: 'item_ajar_package_desc_gap',
        severity: 'LOW',
        title: `${gapChildCount} paket/sesi pada "${evt.name}" belum memiliki keterangan lengkap`,
        description:
          'Beberapa paket atau sesi masih menampilkan keterangan "-" sehingga kurang informatif bagi peserta dan kasir.',
        recommendation:
          'Lengkapi deskripsi manfaat paket/sesi secara otomatis dan non-destruktif.',
        canAutoFix: true,
        targetId: evt.id,
        targetLabel: `${evt.name} (${gapChildCount} item)`,
      });
    }
  });

  // ==========================================================================
  // PILAR 3: MASTER PENGISI ACARA & KESIAPAN RELAWAN
  // ==========================================================================
  const pengisiSeen = new Map<string, string>();
  pengisiAcaraAjarList.forEach((pa) => {
    const k = norm(pa.namaPengisiAcara);
    if (pengisiSeen.has(k)) {
      pengisiAcaraIssues.push({
        id: `pa-dup-${pa.id}`,
        pillar: 'pengisi_acara',
        issueType: 'pengisi_duplicate_role',
        severity: 'MEDIUM',
        title: `Duplikasi peran Pengisi Acara "${pa.namaPengisiAcara}"`,
        description: `Peran "${pa.namaPengisiAcara}" muncul lebih dari satu kali pada Master Pengisi Acara.`,
        recommendation: 'Gabungkan peran ganda menjadi satu entri kanonik.',
        canAutoFix: true,
        targetId: pa.id,
        targetLabel: pa.namaPengisiAcara,
      });
    } else {
      pengisiSeen.set(k, pa.id);
    }

    const ket = (pa.keterangan || '').trim();
    if (!ket || ket === '-' || ket === '?') {
      pengisiAcaraIssues.push({
        id: `pa-ket-${pa.id}`,
        pillar: 'pengisi_acara',
        issueType: 'pengisi_missing_keterangan',
        severity: 'LOW',
        title: `Deskripsi tugas Pengisi Acara "${pa.namaPengisiAcara}" masih kosong`,
        description: `Kolom keterangan untuk "${pa.namaPengisiAcara}" masih bernilai "${ket || 'kosong'}".`,
        recommendation: 'Isi deskripsi peran standar untuk memandu tim acara.',
        canAutoFix: true,
        targetId: pa.id,
        targetLabel: pa.namaPengisiAcara,
      });
    }
  });

  CORE_PENGISI_ROLES.forEach((core) => {
    const firstWord = norm(core.namaPengisiAcara.split(/[\s/]+/)[0]);
    const exists = pengisiAcaraAjarList.some((pa) =>
      norm(pa.namaPengisiAcara).includes(firstWord)
    );
    if (!exists) {
      pengisiAcaraIssues.push({
        id: `pa-core-${core.namaPengisiAcara}`,
        pillar: 'pengisi_acara',
        issueType: 'pengisi_missing_core_roles',
        severity: 'HIGH',
        title: `Peran standar pengisi acara belum tersedia: ${core.namaPengisiAcara}`,
        description: `Acara Dharma A-AJAR memerlukan peran "${core.namaPengisiAcara}" di Master Pengisi Acara.`,
        recommendation: `Tambahkan "${core.namaPengisiAcara}" beserta deskripsi standarnya.`,
        canAutoFix: true,
        targetId: core.namaPengisiAcara,
        targetLabel: core.namaPengisiAcara,
      });
    }
  });

  const activeAjarVolunteers = volunteerAJarList.filter(
    (v) => v.isAktif !== false
  );
  const speakerReadyVolunteers = activeAjarVolunteers.filter((v) => {
    const activeSkillKeys = Object.entries(v.skills || {})
      .filter(
        ([, level]) => level && !['none', '-', 'tidak'].includes(norm(level))
      )
      .map(([skillKey]) => skillKey)
      .join(' ');
    return /mc|moderator|pembicara|pengajar|fasilitator|dhamma|dharma|terjemah|penerjemah|acara|speaker|editing|translator/i.test(
      `${activeSkillKeys} ${v.catatan || ''} ${v.status || ''}`
    );
  });
  if (activeAjarVolunteers.length > 0 && speakerReadyVolunteers.length === 0) {
    pengisiAcaraIssues.push({
      id: 'pa-vol-pool-gap',
      pillar: 'pengisi_acara',
      issueType: 'pengisi_volunteer_pool_gap',
      severity: 'LOW',
      title: 'Belum ada Relawan A-AJAR bertag keahlian Pengisi/Moderator',
      description: `Dari ${activeAjarVolunteers.length} relawan aktif, belum ada tag keahlian MC/Moderator/Fasilitator.`,
      recommendation:
        'Perbarui keahlian relawan A-AJAR agar siap dipetakan sebagai pengisi acara.',
      canAutoFix: false,
      targetId: 'volunteer-ajar-pool',
      targetLabel: `${activeAjarVolunteers.length} Relawan A-AJAR`,
    });
  }

  // ==========================================================================
  // PILAR 4: STRUKTUR KEPANITIAAN, DISTRIBUSI PIC & KESELARASAN TRANSAKSI
  // ==========================================================================
  let balancedKepanitiaanEventsCount = 0;
  events.forEach((evt) => {
    const nodes = loadStrukturKepanitiaan(evt.id, evt.name);
    const holderCountMap = new Map<string, number>();
    let hasTypoOrEmptyTask = false;
    let hasDuplicateNodeId = false;

    nodes.forEach((n) => {
      const ids = Array.isArray(n.identitasIds)
        ? n.identitasIds
        : n.identitasId
        ? [n.identitasId]
        : [];
      const uniq = new Set(ids);
      if (uniq.size !== ids.length) hasDuplicateNodeId = true;
      uniq.forEach((pid) => {
        holderCountMap.set(pid, (holderCountMap.get(pid) || 0) + 1);
      });
      if (
        norm(n.posisi) === 'sekertaris' ||
        !(n.tugasDanTanggungJawab || '').trim() ||
        n.tugasDanTanggungJawab?.trim() === '-'
      ) {
        hasTypoOrEmptyTask = true;
      }
    });

    let maxHeldRoles = 0;
    let overloadedId = '';
    holderCountMap.forEach((cnt, pid) => {
      if (cnt > maxHeldRoles) {
        maxHeldRoles = cnt;
        overloadedId = pid;
      }
    });

    if (maxHeldRoles >= 3 || hasDuplicateNodeId) {
      const holderName =
        identitasList.find((i) => i.id === overloadedId)?.namaLengkap ||
        overloadedId ||
        '1 personel';
      kepanitiaanPesertaIssues.push({
        id: `kep-overload-${evt.id}`,
        pillar: 'kepanitiaan_peserta',
        issueType: 'kepanitiaan_single_person_overload',
        severity: 'CRITICAL',
        title: `Penumpukan jabatan panitia pada "${evt.name}"`,
        description: `${holderName} memegang ${maxHeldRoles} posisi panitia sekaligus${hasDuplicateNodeId ? ' disertai entri anggota ganda' : ''}.`,
        recommendation:
          'Pertahankan Ketua Panitia & distribusikan peran lain ke relawan/anggota direktori yang tersedia.',
        canAutoFix: true,
        targetId: evt.id,
        targetLabel: `${evt.name} (${maxHeldRoles} peran)`,
      });
    } else {
      balancedKepanitiaanEventsCount += 1;
    }

    const isOngoing = norm(evt.status) === 'ongoing';
    if (isOngoing) {
      const hasPub = nodes.some((n) => norm(n.divisi).includes('publikasi'));
      const hasLog = nodes.some((n) => norm(n.divisi).includes('logistik'));
      if (!hasPub || !hasLog) {
        const missingDivs = [
          !hasPub ? 'Divisi Publikasi & Desain' : '',
          !hasLog ? 'Divisi Logistik & Perlengkapan' : '',
        ].filter(Boolean);
        kepanitiaanPesertaIssues.push({
          id: `kep-div-${evt.id}`,
          pillar: 'kepanitiaan_peserta',
          issueType: 'kepanitiaan_missing_core_divisions',
          severity: 'HIGH',
          title: `Divisi inti panitia belum lengkap pada acara Ongoing "${evt.name}"`,
          description: `Acara aktif belum memiliki ${missingDivs.join(' dan ')}.`,
          recommendation:
            'Tambahkan simpul divisi inti yang hilang beserta PIC awal.',
          canAutoFix: true,
          targetId: evt.id,
          targetLabel: evt.name,
        });
      }
    }

    if (hasTypoOrEmptyTask) {
      kepanitiaanPesertaIssues.push({
        id: `kep-typo-${evt.id}`,
        pillar: 'kepanitiaan_peserta',
        issueType: 'kepanitiaan_typo_or_empty_tugas',
        severity: 'LOW',
        title: `Ejaan jabatan / deskripsi tugas panitia perlu dirapikan pada "${evt.name}"`,
        description:
          'Ditemukan ejaan "Sekertaris" atau tugas dan tanggung jawab panitia yang masih kosong.',
        recommendation: 'Standarisasi ejaan menjadi "Sekretaris" & lengkapi uraian tugas.',
        canAutoFix: true,
        targetId: evt.id,
        targetLabel: evt.name,
      });
    }
  });

  // Audit transaksi A-AJAR year/event & package alignment
  transaksiAjarList.forEach((tx) => {
    const matchedEvt = events.find(
      (e) =>
        norm(e.name) === norm(tx.eventName) ||
        norm(e.subtitle) === norm(tx.eventName)
    );
    const txYearMatch = (tx.eventName || '').match(/\b(20\d{2})\b/);
    const ketYearMatch = (tx.keterangan || '').match(/\b(20\d{2})\b/);
    const yearDrift = Boolean(
      txYearMatch && ketYearMatch && txYearMatch[1] !== ketYearMatch[1]
    );
    const pkgMissing =
      Boolean(matchedEvt) &&
      Boolean(tx.itemName) &&
      !(matchedEvt?.children || []).some(
        (c) => norm(c.name) === norm(tx.itemName)
      );

    if (yearDrift || pkgMissing) {
      kepanitiaanPesertaIssues.push({
        id: `tx-drift-${tx.id}`,
        pillar: 'kepanitiaan_peserta',
        issueType: 'transaksi_ajar_event_package_drift',
        severity: yearDrift ? 'HIGH' : 'MEDIUM',
        title: `Ketidakselarasan transaksi ${tx.orderNumber} (${tx.eventName})`,
        description:
          yearDrift && pkgMissing
            ? `Keterangan ("${tx.keterangan}") berbeda tahun dan paket "${tx.itemName}" belum tercatat di sub-item acara.`
            : yearDrift
            ? `Keterangan transaksi ("${tx.keterangan}") berbeda tahun dengan acara "${tx.eventName}".`
            : `Nama paket "${tx.itemName}" belum tercatat pada daftar anak item "${matchedEvt?.name}".`,
        recommendation:
          'Selaraskan keterangan transaksi & daftarkan paket yang belum tercatat.',
        canAutoFix: true,
        targetId: tx.id,
        targetLabel: `${tx.orderNumber} · ${tx.eventName}`,
      });
    }
  });

  const allIssues = [
    ...subJenisJenisAcaraIssues,
    ...itemAjarCatalogIssues,
    ...pengisiAcaraIssues,
    ...kepanitiaanPesertaIssues,
  ];

  return {
    subJenisJenisAcaraIssues,
    itemAjarCatalogIssues,
    pengisiAcaraIssues,
    kepanitiaanPesertaIssues,
    allIssues,
    totalIssueCount: allIssues.length,
    autoFixableCount: allIssues.filter((i) => i.canAutoFix).length,
    criticalCount: allIssues.filter((i) => i.severity === 'CRITICAL').length,
    highCount: allIssues.filter((i) => i.severity === 'HIGH').length,
    summary: {
      totalSubJenis: subJenisAjarList.length,
      mappedSubJenisPosCount,
      totalJenisAcara: jenisAcaraAjarList.length,
      totalItemAjarEvents: events.length,
      totalPengisiRoles: pengisiAcaraAjarList.length,
      activeAjarVolunteerCount: activeAjarVolunteers.length,
      balancedKepanitiaanEventsCount,
    },
  };
}

// ============================================================================
// 1-CLICK HEAL EXECUTORS (Non-destructive & Firestore-safe)
// ============================================================================

export function executeOneClickHealSubJenisAndJenisAcara(params: {
  subJenisAjarList: SubJenisItemAjarItem[];
  jenisAcaraAjarList: JenisAcaraItemAjarItem[];
  events?: ItemAjarEvent[];
  posPemasukanList?: PosPemasukanGroup[];
  posPemasukanSubJenisList?: PosPemasukanSubJenisMapping[];
  onUpdateSubJenisAjarList?: (updated: SubJenisItemAjarItem[]) => void;
  onUpdateJenisAcaraAjarList?: (updated: JenisAcaraItemAjarItem[]) => void;
  onUpdatePosPemasukanSubJenisList?: (
    updated: PosPemasukanSubJenisMapping[]
  ) => void;
  actorName?: string;
}): {
  subJenisPosMapped: number;
  subJenisAdded: number;
  jenisAcaraFixed: number;
  jenisAcaraAdded: number;
  posMappingsSynced: number;
} {
  const actorName = params.actorName || 'Admin Master A-AJAR';
  const posPemasukanList = params.posPemasukanList ?? [];
  const canonicalPosName = resolveCanonicalAjarPosName(posPemasukanList);
  const events =
    params.events && params.events.length > 0
      ? params.events
      : loadItemAjarEventsMerged();

  let subJenisPosMapped = 0;
  let subJenisAdded = 0;
  let jenisAcaraFixed = 0;
  let jenisAcaraAdded = 0;
  let posMappingsSynced = 0;

  // 1. Sub-Jenis Ajar
  const usedSubCodes = new Set(
    params.subJenisAjarList
      .map((s) => (s.kode || '').toUpperCase().trim())
      .filter(Boolean)
  );
  const nextSubJenis = params.subJenisAjarList.map((sj) => {
    const posClean = (sj.pos || '').trim();
    const needsPos = !posClean || posClean === '-' || posClean === '?';
    let nextKode = (sj.kode || '').trim();
    if (!nextKode || nextKode === '?' || nextKode === '-') {
      nextKode = deriveShortCode(sj.namaSubJenis, usedSubCodes);
      usedSubCodes.add(nextKode);
    }
    if (needsPos) subJenisPosMapped += 1;
    return stripUndefinedForFirestore({
      ...sj,
      kode: nextKode,
      pos: needsPos ? canonicalPosName : posClean,
    });
  });

  // Register missing subJenis referenced on events
  events.forEach((evt) => {
    const subName = (evt.subJenis || evt.subJenisItem || '').trim();
    if (!subName) return;
    const exists = nextSubJenis.some(
      (sj) =>
        norm(sj.namaSubJenis) === norm(subName) ||
        norm(sj.kode) === norm(subName)
    );
    if (!exists) {
      const code = deriveShortCode(subName, usedSubCodes);
      usedSubCodes.add(code);
      nextSubJenis.push(
        stripUndefinedForFirestore({
          id: `sja-auto-${Date.now()}-${subJenisAdded}`,
          namaSubJenis: subName,
          kode: code,
          pos: canonicalPosName,
          iconLetter: subName[0]?.toUpperCase() || 'A',
          iconBg: evt.badgeColor?.startsWith('bg-[')
            ? evt.badgeColor.slice(4, -1)
            : '#008d91',
          iconType: 'sparkles',
          keterangan: `Didaftarkan otomatis dari katalog "${evt.name}"`,
        })
      );
      subJenisAdded += 1;
    }
  });

  // 2. Jenis Acara Ajar (deduplicate + replace '?' + add core)
  const usedJenisCodes = new Set<string>();
  const jenisSeenMap = new Map<string, JenisAcaraItemAjarItem>();
  params.jenisAcaraAjarList.forEach((ja) => {
    const k = norm(ja.namaJenisAcara);
    if (jenisSeenMap.has(k)) {
      jenisAcaraFixed += 1;
      return;
    }
    let nextKode = (ja.kode || '').trim();
    const posClean = (ja.pos || '').trim();
    const needsKode = !nextKode || nextKode === '?' || nextKode === '-';
    const needsPos = !posClean || posClean === '-' || posClean === '?';
    if (needsKode) {
      nextKode = deriveShortCode(ja.namaJenisAcara, usedJenisCodes);
    }
    usedJenisCodes.add(nextKode.toUpperCase());
    if (needsKode || needsPos) {
      jenisAcaraFixed += 1;
    }
    jenisSeenMap.set(
      k,
      stripUndefinedForFirestore({
        ...ja,
        kode: nextKode,
        pos: needsPos ? canonicalPosName : posClean,
        iconLetter:
          ja.iconLetter && ja.iconLetter !== '?'
            ? ja.iconLetter
            : ja.namaJenisAcara[0]?.toUpperCase() || 'A',
        keterangan:
          ja.keterangan && ja.keterangan !== '-'
            ? ja.keterangan
            : `Kategori acara ${ja.namaJenisAcara}`,
      })
    );
  });

  CORE_JENIS_ACARA_DEFAULTS.forEach((core) => {
    const exists = Array.from(jenisSeenMap.values()).some((ja) =>
      norm(ja.namaJenisAcara).includes(norm(core.namaJenisAcara.split(' ')[0]))
    );
    if (!exists) {
      usedJenisCodes.add(core.kode);
      jenisSeenMap.set(
        norm(core.namaJenisAcara),
        stripUndefinedForFirestore({
          id: `jaa-auto-${core.kode.toLowerCase()}`,
          namaJenisAcara: core.namaJenisAcara,
          kode: core.kode,
          pos: canonicalPosName,
          iconLetter: core.iconLetter,
          iconBg: core.iconBg,
          keterangan: core.keterangan,
        })
      );
      jenisAcaraAdded += 1;
    }
  });
  const nextJenisAcara = Array.from(jenisSeenMap.values());

  // 3. Pos Pemasukan Sub-Jenis A-AJAR sync
  const validPosNames = new Set(
    posPemasukanList.map((p) => norm(p.namaPosPemasukan)).filter(Boolean)
  );
  const currentMappings = [...(params.posPemasukanSubJenisList || [])];
  const nextMappings: PosPemasukanSubJenisMapping[] = currentMappings.map(
    (m) => {
      if (m.sourceModule !== 'A-AJAR') return stripUndefinedForFirestore(m);
      const valid =
        validPosNames.size === 0 || validPosNames.has(norm(m.namaPosPemasukan));
      if (!valid || norm(m.namaPosPemasukan) === norm(m.namaSubJenis)) {
        posMappingsSynced += 1;
        return stripUndefinedForFirestore({
          ...m,
          namaPosPemasukan: canonicalPosName,
          subTitlePosPemasukan: 'Pos Pemasukan',
          iconLetterPosPemasukan: canonicalPosName[0]?.toUpperCase() || 'P',
          iconBgPosPemasukan: '#2D3748',
          keterangan:
            m.keterangan && m.keterangan !== '-'
              ? m.keterangan
              : 'Diselaraskan ke Pos Pemasukan A-AJAR',
        });
      }
      return stripUndefinedForFirestore(m);
    }
  );

  nextSubJenis.forEach((sj) => {
    const exists = nextMappings.some(
      (m) =>
        m.sourceModule === 'A-AJAR' &&
        (norm(m.subJenisId) === norm(sj.id) ||
          norm(m.namaSubJenis) === norm(sj.namaSubJenis) ||
          norm(m.namaSubJenis) === norm(sj.kode))
    );
    if (!exists) {
      posMappingsSynced += 1;
      nextMappings.push(
        stripUndefinedForFirestore({
          id: `psj-ajar-${sj.id}`,
          sourceModule: 'A-AJAR',
          subJenisId: sj.id,
          namaSubJenis: sj.namaSubJenis,
          subTitleSubJenis: 'Sub-Jenis Item',
          iconLetterSubJenis:
            sj.iconLetter || sj.namaSubJenis[0]?.toUpperCase() || 'A',
          iconBgSubJenis: sj.iconBg || '#008d91',
          namaPosPemasukan: canonicalPosName,
          subTitlePosPemasukan: 'Pos Pemasukan',
          iconLetterPosPemasukan: canonicalPosName[0]?.toUpperCase() || 'P',
          iconBgPosPemasukan: '#2D3748',
          keterangan: `Pemetaan otomatis Sub-Jenis ${sj.kode}`,
        })
      );
    }
  });

  saveSubJenisAjarToStorage(nextSubJenis);
  saveJenisAcaraAjarToStorage(nextJenisAcara);
  params.onUpdateSubJenisAjarList?.(nextSubJenis);
  params.onUpdateJenisAcaraAjarList?.(nextJenisAcara);
  if (params.posPemasukanSubJenisList) {
    savePosPemasukanSubJenisToStorage(nextMappings);
    params.onUpdatePosPemasukanSubJenisList?.(nextMappings);
  }

  dispatchAuditEvent({
    module: 'AJAR',
    recordId: 'MASTER-SUBJENIS-JENISACARA',
    recordTitle: 'Master Sub-Jenis & Jenis Acara A-AJAR',
    actionType: 'Sinkronisasi',
    field: 'Kode & Pemetaan Pos Pemasukan',
    oldValue: 'Kode placeholder / Pos belum terpetakan',
    newValue: `${subJenisPosMapped} Sub-Jenis dipetakan · ${jenisAcaraFixed} kode/pos Jenis Acara · ${posMappingsSynced} mapping Pos`,
    alasan: 'Perbaikan otomatis 1-klik Master Sub-Jenis & Jenis Acara Item A-AJAR',
    author: actorName,
  });

  emitAjarMasterGovernanceUpdated();
  notifyAjarSSebarAuditUpdated();
  return {
    subJenisPosMapped,
    subJenisAdded,
    jenisAcaraFixed,
    jenisAcaraAdded,
    posMappingsSynced,
  };
}

export function executeOneClickHealItemAjarCatalog(params: {
  events?: ItemAjarEvent[];
  subJenisAjarList?: SubJenisItemAjarItem[];
  projects?: ProjectItem[];
  onEventsUpdated?: (updated: ItemAjarEvent[]) => void;
  actorName?: string;
}): {
  legacyVariablesFixed: number;
  curriculumVarsFilled: number;
  metadataLinked: number;
  childDescriptionsEnriched: number;
} {
  const actorName = params.actorName || 'Admin Katalog A-AJAR';
  const events =
    params.events && params.events.length > 0
      ? params.events
      : loadItemAjarEventsMerged();
  const subJenisList = params.subJenisAjarList ?? getSubJenisAjarFromStorage();
  const projects = params.projects ?? [];

  let legacyVariablesFixed = 0;
  let curriculumVarsFilled = 0;
  let metadataLinked = 0;
  let childDescriptionsEnriched = 0;

  const nextEvents: ItemAjarEvent[] = events.map((evt) => {
    const evtYear = extractEventYear(evt);
    let vars = Array.isArray(evt.variables) ? [...evt.variables] : [];

    // 1. Clean legacy wrong-year references
    if (evtYear) {
      let changedVar = false;
      vars = vars.map((v) => {
        const m = v.match(/\b(20\d{2})\b/);
        if (m && m[1] !== evtYear && norm(v).includes('retreat')) {
          changedVar = true;
          return evt.name;
        }
        return v;
      });
      if (changedVar) legacyVariablesFixed += 1;
    }

    // 2. Fill missing variables or keteranganVariable
    const children = Array.isArray(evt.children) ? [...evt.children] : [];
    let nextKetVar = (evt.keteranganVariable || '').trim();
    if (vars.length === 0) {
      const childDerived = children
        .filter((c) => (c.badgeLetter || '').toUpperCase() !== 'P')
        .map((c) => c.name);
      vars =
        childDerived.length > 0
          ? childDerived
          : [
              `Sesi 1: Pengajaran Inti ${evt.name}`,
              `Sesi 2: Diskusi & Praktik ${evt.subtitle || evt.name}`,
            ];
      curriculumVarsFilled += 1;
    }
    if (!nextKetVar) {
      nextKetVar = `Kurikulum & materi resmi ${evt.name}`;
      curriculumVarsFilled += 1;
    }

    // 3. Ensure proyekSapa & pemasukanDivisi & subJenis
    let nextProyekSapa = (evt.proyekSapa || '').trim();
    let nextDivisi = (evt.pemasukanDivisi || '').trim();
    let nextSubJenis = (evt.subJenis || evt.subJenisItem || '').trim();

    if (!nextProyekSapa) {
      const matchedProj = projects.find(
        (p) =>
          norm(p.namaKegiatan).includes(norm(evt.subtitle || '')) ||
          norm(evt.name).includes(norm(p.namaKegiatan))
      );
      nextProyekSapa = matchedProj?.namaKegiatan || evt.subtitle || evt.name;
      metadataLinked += 1;
    }
    if (!nextDivisi) {
      nextDivisi = 'EVE';
      metadataLinked += 1;
    }
    if (!nextSubJenis && subJenisList.length > 0) {
      const sjMatch = subJenisList.find((sj) =>
        norm(evt.name).includes(norm(sj.namaSubJenis))
      );
      if (sjMatch) nextSubJenis = sjMatch.namaSubJenis;
    }

    // 4. Enrich child package descriptions
    const nextChildren: ItemAjarChild[] = children.map((c) => {
      let changedChild = false;
      let nextDesc = (c.description || '').trim();
      let nextKetPaket = (c.keteranganPaket || '').trim();
      if (!nextDesc || nextDesc === '-') {
        nextDesc = `Akses materi dan partisipasi ${c.name}`;
        changedChild = true;
      }
      if (
        (c.badgeLetter || '').toUpperCase() === 'P' &&
        (!nextKetPaket || nextKetPaket === '-')
      ) {
        nextKetPaket = `${c.name} · ${nextDesc} (${c.price || 'Terdaftar'})`;
        changedChild = true;
      }
      if (changedChild) childDescriptionsEnriched += 1;
      return stripUndefinedForFirestore({
        ...c,
        description: nextDesc,
        keteranganPaket: nextKetPaket || c.keteranganPaket,
      });
    });

    return stripUndefinedForFirestore({
      ...evt,
      subJenis: nextSubJenis || evt.subJenis,
      proyekSapa: nextProyekSapa,
      pemasukanDivisi: nextDivisi,
      variables: vars,
      keteranganVariable: nextKetVar,
      children: nextChildren,
    });
  });

  saveItemAjarEventsMerged(nextEvents);
  params.onEventsUpdated?.(nextEvents);

  dispatchAuditEvent({
    module: 'AJAR',
    recordId: 'KATALOG-ITEM-AJAR',
    recordTitle: 'Katalog Item Ajar, Kurikulum & Paket',
    actionType: 'Sinkronisasi',
    field: 'Kurikulum Variabel & Metadata Paket',
    oldValue: 'Referensi tahun lama / keterangan paket belum lengkap',
    newValue: `${legacyVariablesFixed} tahun variabel · ${curriculumVarsFilled} kurikulum · ${metadataLinked} tautan proyek/divisi · ${childDescriptionsEnriched} paket`,
    alasan: 'Perbaikan otomatis 1-klik kelengkapan katalog acara A-AJAR',
    author: actorName,
  });

  emitAjarMasterGovernanceUpdated();
  notifyAjarSSebarAuditUpdated();
  return {
    legacyVariablesFixed,
    curriculumVarsFilled,
    metadataLinked,
    childDescriptionsEnriched,
  };
}

export function executeOneClickHealPengisiAcaraMaster(params: {
  pengisiAcaraAjarList: PengisiAcaraItemAjarItem[];
  onUpdatePengisiAcaraAjarList?: (updated: PengisiAcaraItemAjarItem[]) => void;
  actorName?: string;
}): {
  descriptionsFilled: number;
  duplicatesMerged: number;
  coreRolesAdded: number;
} {
  const actorName = params.actorName || 'Admin Pengisi A-AJAR';
  let descriptionsFilled = 0;
  let duplicatesMerged = 0;
  let coreRolesAdded = 0;

  const seenMap = new Map<string, PengisiAcaraItemAjarItem>();
  params.pengisiAcaraAjarList.forEach((pa) => {
    const k = norm(pa.namaPengisiAcara);
    if (seenMap.has(k)) {
      duplicatesMerged += 1;
      return;
    }
    const coreMatch = CORE_PENGISI_ROLES.find(
      (c) =>
        norm(c.namaPengisiAcara) === k ||
        norm(c.namaPengisiAcara).includes(k)
    );
    const ketClean = (pa.keterangan || '').trim();
    const needsKet = !ketClean || ketClean === '-' || ketClean === '?';
    if (needsKet) descriptionsFilled += 1;
    seenMap.set(
      k,
      stripUndefinedForFirestore({
        ...pa,
        keterangan: needsKet
          ? coreMatch?.keterangan ||
            `Peran ${pa.namaPengisiAcara} dalam sesi pengajaran Dharma`
          : ketClean,
      })
    );
  });

  CORE_PENGISI_ROLES.forEach((core) => {
    const firstWord = norm(core.namaPengisiAcara.split(/[\s/]+/)[0]);
    const exists = Array.from(seenMap.values()).some((pa) =>
      norm(pa.namaPengisiAcara).includes(firstWord)
    );
    if (!exists) {
      coreRolesAdded += 1;
      seenMap.set(
        norm(core.namaPengisiAcara),
        stripUndefinedForFirestore({
          id: `paa-core-${coreRolesAdded}-${Date.now()}`,
          namaPengisiAcara: core.namaPengisiAcara,
          keterangan: core.keterangan,
        })
      );
    }
  });

  const nextList = Array.from(seenMap.values());
  savePengisiAcaraAjarToStorage(nextList);
  params.onUpdatePengisiAcaraAjarList?.(nextList);

  dispatchAuditEvent({
    module: 'AJAR',
    recordId: 'MASTER-PENGISI-ACARA',
    recordTitle: 'Master Pengisi Acara A-AJAR',
    actionType: 'Sinkronisasi',
    field: 'Standarisasi Peran & Deskripsi',
    oldValue: `${params.pengisiAcaraAjarList.length} peran`,
    newValue: `${descriptionsFilled} keterangan diisi · ${duplicatesMerged} duplikat · ${coreRolesAdded} peran inti ditambahkan`,
    alasan: 'Melengkapi Master Pengisi Acara dengan peran standar Dharma & deskripsi jelas',
    author: actorName,
  });

  emitAjarMasterGovernanceUpdated();
  return { descriptionsFilled, duplicatesMerged, coreRolesAdded };
}

export function executeOneClickHealKepanitiaanAndParticipantLinks(params: {
  events?: ItemAjarEvent[];
  identitasList?: IdentitasItem[];
  volunteerAJarList?: VolunteerAJarItem[];
  transaksiAjarList?: TransaksiAjarItem[];
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  actorName?: string;
}): {
  eventsRebalanced: number;
  rolesRedistributed: number;
  coreDivisionsAdded: number;
  typosAndTasksFixed: number;
  transaksiAligned: number;
} {
  const actorName = params.actorName || 'Admin Kepanitiaan A-AJAR';
  const events =
    params.events && params.events.length > 0
      ? params.events
      : loadItemAjarEventsMerged();
  const identitasList =
    params.identitasList && params.identitasList.length > 0
      ? params.identitasList
      : INITIAL_IDENTITAS;
  const volunteerAJarList = params.volunteerAJarList ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];

  let eventsRebalanced = 0;
  let rolesRedistributed = 0;
  let coreDivisionsAdded = 0;
  let typosAndTasksFixed = 0;
  let transaksiAligned = 0;

  const candidateIds: string[] = [];
  const pushUniqueId = (id?: string) => {
    if (id && !candidateIds.includes(id)) candidateIds.push(id);
  };
  volunteerAJarList.forEach((v) => {
    const m = identitasList.find(
      (i) =>
        norm(i.namaLengkap) === norm(v.nama) ||
        (v.kode && i.codeId === v.kode)
    );
    if (m) pushUniqueId(m.id);
  });
  identitasList.forEach((i) => pushUniqueId(i.id));

  events.forEach((evt) => {
    const rawNodes = loadStrukturKepanitiaan(evt.id, evt.name);
    let evtChanged = false;

    let nextNodes: PanitiaNode[] = rawNodes.map((n) => {
      let nextPosisi = n.posisi;
      let nextTugas = (n.tugasDanTanggungJawab || '').trim();
      if (norm(nextPosisi) === 'sekertaris') {
        nextPosisi = 'Sekretaris';
        typosAndTasksFixed += 1;
        evtChanged = true;
      }
      if (!nextTugas || nextTugas === '-') {
        nextTugas = `Mengelola tugas operasional ${nextPosisi} pada ${n.divisi}.`;
        typosAndTasksFixed += 1;
        evtChanged = true;
      }
      const uniqueIds = Array.from(
        new Set(
          [
            ...(Array.isArray(n.identitasIds) ? n.identitasIds : []),
            ...(n.identitasId ? [n.identitasId] : []),
          ].filter(Boolean)
        )
      );
      if (
        Array.isArray(n.identitasIds) &&
        uniqueIds.length !== n.identitasIds.length
      ) {
        evtChanged = true;
      }
      return stripUndefinedForFirestore({
        ...n,
        posisi: nextPosisi,
        tugasDanTanggungJawab: nextTugas,
        identitasId: uniqueIds[0] || n.identitasId,
        identitasIds: uniqueIds,
      });
    });

    const countMap = new Map<string, number>();
    nextNodes.forEach((n) => {
      (n.identitasIds || []).forEach((pid) => {
        countMap.set(pid, (countMap.get(pid) || 0) + 1);
      });
    });
    let overloadedId = '';
    let maxRoles = 0;
    countMap.forEach((cnt, pid) => {
      if (cnt > maxRoles) {
        maxRoles = cnt;
        overloadedId = pid;
      }
    });

    if (maxRoles >= 3 && candidateIds.length >= 2) {
      let cursor = 0;
      let keptFirst = false;
      nextNodes = nextNodes.map((n) => {
        const holdsOverloaded = (n.identitasIds || []).includes(overloadedId);
        if (!holdsOverloaded) return n;
        if (
          !keptFirst &&
          (n.tingkat === 'pimpinan' || norm(n.posisi).includes('ketua'))
        ) {
          keptFirst = true;
          return n;
        }
        const pool = candidateIds.filter((id) => id !== overloadedId);
        if (pool.length === 0) return n;
        const chosen = pool[cursor % pool.length];
        cursor += 1;
        rolesRedistributed += 1;
        evtChanged = true;
        return stripUndefinedForFirestore({
          ...n,
          identitasId: chosen,
          identitasIds: [chosen],
        });
      });
      eventsRebalanced += 1;
    }

    const isOngoing = norm(evt.status) === 'ongoing';
    if (isOngoing) {
      const parentRef =
        nextNodes.find((n) => n.tingkat === 'pimpinan' && n.parentId)?.id ||
        nextNodes[0]?.id ||
        null;
      const usedSet = new Set(nextNodes.flatMap((n) => n.identitasIds || []));
      const pickFreshPerson = (fallbackIdx: number) =>
        candidateIds.find((id) => !usedSet.has(id)) ||
        candidateIds[fallbackIdx % Math.max(1, candidateIds.length)] ||
        'id-1';

      if (!nextNodes.some((n) => norm(n.divisi).includes('publikasi'))) {
        const pic = pickFreshPerson(2);
        usedSet.add(pic);
        nextNodes.push(
          stripUndefinedForFirestore({
            id: `panitia-pub-${evt.id}`,
            posisi: 'Koordinator Publikasi & Desain',
            divisi: 'Divisi Publikasi & Desain',
            tingkat: 'divisi',
            parentId: parentRef,
            identitasId: pic,
            identitasIds: [pic],
            tugasDanTanggungJawab:
              'Mengelola materi promosi, poster acara, dan publikasi digital peserta.',
          })
        );
        coreDivisionsAdded += 1;
        evtChanged = true;
      }

      if (!nextNodes.some((n) => norm(n.divisi).includes('logistik'))) {
        const pic = pickFreshPerson(3);
        usedSet.add(pic);
        nextNodes.push(
          stripUndefinedForFirestore({
            id: `panitia-log-${evt.id}`,
            posisi: 'Koordinator Logistik & Perlengkapan',
            divisi: 'Divisi Logistik & Perlengkapan',
            tingkat: 'divisi',
            parentId: parentRef,
            identitasId: pic,
            identitasIds: [pic],
            tugasDanTanggungJawab:
              'Menyiapkan ruang, perangkat Zoom/audio, dan perlengkapan peserta.',
          })
        );
        coreDivisionsAdded += 1;
        evtChanged = true;
      }
    }

    if (evtChanged) {
      saveStrukturKepanitiaan(evt.id, nextNodes);
    }
  });

  if (transaksiAjarList.length > 0 && params.onUpdateTransaksiAjar) {
    let anyTxChanged = false;
    const nextTx = transaksiAjarList.map((tx) => {
      const txYearMatch = (tx.eventName || '').match(/\b(20\d{2})\b/);
      const ketYearMatch = (tx.keterangan || '').match(/\b(20\d{2})\b/);
      if (txYearMatch && ketYearMatch && txYearMatch[1] !== ketYearMatch[1]) {
        anyTxChanged = true;
        transaksiAligned += 1;
        return stripUndefinedForFirestore({
          ...tx,
          keterangan: tx.eventName,
        });
      }
      return stripUndefinedForFirestore(tx);
    });
    if (anyTxChanged) {
      params.onUpdateTransaksiAjar(nextTx);
    }
  }

  dispatchAuditEvent({
    module: 'AJAR',
    recordId: 'KEPANITIAAN-PESERTA-AJAR',
    recordTitle: 'Struktur Kepanitiaan & Transaksi A-AJAR',
    actionType: 'Sinkronisasi',
    field: 'Penyeimbangan PIC & Divisi Panitia',
    oldValue: 'Jabatan menumpuk / ejaan & divisi belum lengkap',
    newValue: `${eventsRebalanced} acara diseimbangkan · ${rolesRedistributed} peran didistribusi · ${coreDivisionsAdded} divisi inti · ${transaksiAligned} transaksi selaras`,
    alasan:
      'Menghilangkan penumpukan jabatan panitia dan menyelaraskan keterangan transaksi peserta',
    author: actorName,
  });

  emitAjarMasterGovernanceUpdated();
  notifyAjarSSebarAuditUpdated();
  return {
    eventsRebalanced,
    rolesRedistributed,
    coreDivisionsAdded,
    typosAndTasksFixed,
    transaksiAligned,
  };
}

export { INITIAL_ITEM_AJAR_EVENTS };
