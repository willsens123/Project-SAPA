import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import {
  countIdentitasInGroup,
  loadFunnelingGroups,
  loadFunnelingMembers,
} from '../funnelingData';
import { INITIAL_IDENTITAS, IdentitasItem } from '../identitasData';
import {
  LIST_PM_UPDATED_EVENT,
  ensureAllRecipientsInDetailRows,
  loadListPM,
  saveListPM,
} from '../listPMData';
import { INITIAL_ORGANISASI } from '../organisasiData';
import {
  TIMELINE_PM_UPDATED_EVENT,
  loadTimelinePMJourneys,
  saveTimelinePMJourneys,
} from '../timelinePMData';
import {
  ListPMDetailRow,
  ListPMItem,
  OrganisasiItem,
  TimelinePMJourney,
} from '../types';
import {
  VOLUNTEER_AAJAK_ALL_UPDATED_EVENT,
  VolunteerAAjakAllItem,
  loadVolunteerAAjakAll,
  saveVolunteerAAjakAll,
} from '../volunteerAAjakAllData';
import { dispatchAuditEvent } from './auditEventBus';

export const PM_PIPELINE_AAJAK_UPDATED_EVENT =
  'yppln-pm-pipeline-aajak-updated';

export function emitPmPipelineAAjakUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PM_PIPELINE_AAJAK_UPDATED_EVENT));
  }
}

export function subscribePmPipelineAAjakEvents(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const events = [
    LIST_PM_UPDATED_EVENT,
    TIMELINE_PM_UPDATED_EVENT,
    VOLUNTEER_AAJAK_ALL_UPDATED_EVENT,
    PM_PIPELINE_AAJAK_UPDATED_EVENT,
    'funneling_data_changed',
    'identitas-updated',
    'organisasi-updated',
    'list_pm_updated',
    'storage',
  ];
  events.forEach((ev) => window.addEventListener(ev, handler));
  return () => {
    events.forEach((ev) => window.removeEventListener(ev, handler));
  };
}

export type PmPipelineAAjakPillar =
  | 'pipeline_rincian'
  | 'timeline_pm'
  | 'volunteer_aajak'
  | 'cross_module_sync';

export type PmPipelineAAjakSeverity = 'critical' | 'warning' | 'info';

export type PmPipelineAAjakIssueKind =
  | 'pipeline_invalid_stage'
  | 'rincian_missing_rows'
  | 'rincian_duplicate_contact'
  | 'rincian_missing_phone'
  | 'timeline_audience_mismatch'
  | 'timeline_orphan_target'
  | 'timeline_invalid_month'
  | 'timeline_pending_tx'
  | 'aajak_duplicate_kode'
  | 'aajak_missing_kategori'
  | 'aajak_stale_active'
  | 'aajak_invalid_cv_url'
  | 'aajak_empty_karya'
  | 'sync_pipeline_pending';

export interface PmPipelineAAjakIssue {
  id: string;
  pillar: PmPipelineAAjakPillar;
  kind: PmPipelineAAjakIssueKind;
  severity: PmPipelineAAjakSeverity;
  title: string;
  detail: string;
  recommendation: string;
  sourceLabel: string;
  canAutoFix: boolean;
  targetRef?: {
    pmId?: string;
    duplicateRowIds?: string[];
    detailRowId?: string;
    journeyId?: string;
    nodeId?: string;
    volunteerId?: string;
    suggestedKategori?: string;
    suggestedAudienceCount?: number;
  };
}

export interface PmPipelineAAjakDigest {
  pipelineRincianIssues: PmPipelineAAjakIssue[];
  timelinePmIssues: PmPipelineAAjakIssue[];
  volunteerAAjakIssues: PmPipelineAAjakIssue[];
  syncIssues: PmPipelineAAjakIssue[];
  allIssues: PmPipelineAAjakIssue[];
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  pillar4IssueCount: number;
  totalIssueCount: number;
  criticalCount: number;
  warningCount: number;
  autoFixableCount: number;
  healthScorePct: number;
  summaryMetrics: {
    totalPmCampaigns: number;
    totalDetailRows: number;
    totalJourneys: number;
    totalVolunteers: number;
    activeVolunteers: number;
    lastEvaluatedAt: string;
  };
}

const VALID_PIPELINE_STAGES = new Set(['belum', 'sudah_dihubungi', 'sudah']);

const MONTH_ABBR_MAP: Record<string, string> = {
  jan: 'Jan', januari: 'Jan', january: 'Jan',
  feb: 'Feb', februari: 'Feb', february: 'Feb',
  mar: 'Mar', maret: 'Mar', march: 'Mar',
  apr: 'Apr', april: 'Apr',
  mei: 'Mei', may: 'Mei',
  jun: 'Jun', juni: 'Jun', june: 'Jun',
  jul: 'Jul', juli: 'Jul', july: 'Jul',
  agu: 'Agu', agustus: 'Agu', agt: 'Agu', aug: 'Agu', august: 'Agu',
  sep: 'Sep', september: 'Sep',
  okt: 'Okt', oktober: 'Okt', oct: 'Okt', october: 'Okt',
  nov: 'Nov', november: 'Nov',
  des: 'Des', desember: 'Des', dec: 'Des', december: 'Des',
};

const VALID_SHORT_MONTHS = new Set([
  'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
]);

function norm(val?: string): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function normPhone(val?: string): string {
  return (val || '').replace(/[^\d]/g, '');
}

export function loadLiveIdentitas(): IdentitasItem[] {
  try {
    const raw = localStorage.getItem('identitas_data_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return INITIAL_IDENTITAS;
}

export function loadLiveOrganisasi(): OrganisasiItem[] {
  try {
    const raw = localStorage.getItem('organisasi_data_v1');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // fallback
  }
  return INITIAL_ORGANISASI;
}

function inferKategoriFromKarya(karya: string[]): string {
  const joined = norm(karya.join(' '));
  if (
    joined.includes('terjemah') ||
    joined.includes('penyunting') ||
    joined.includes('naskah') ||
    joined.includes('penulis') ||
    joined.includes('artikel') ||
    joined.includes('editor')
  ) {
    return 'Penerjemah';
  }
  if (
    joined.includes('design') ||
    joined.includes('desain') ||
    joined.includes('layout') ||
    joined.includes('cover') ||
    joined.includes('gambar') ||
    joined.includes('ilustrasi')
  ) {
    return 'Gambar';
  }
  if (
    joined.includes('panitia') ||
    joined.includes('acara') ||
    joined.includes('konsumsi') ||
    joined.includes('mc') ||
    joined.includes('dokumentasi')
  ) {
    return 'Acara';
  }
  return 'Lainnya';
}

function isValidHttpUrl(raw?: string): boolean {
  if (!raw || !raw.trim()) return true;
  try {
    const u = new URL(raw.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

function resolveIdentitasMatch(
  row: { identitasId?: string; codeId?: string; nama?: string },
  identitasList: IdentitasItem[]
): IdentitasItem | undefined {
  if (row.identitasId) {
    const byId = identitasList.find((i) => i.id === row.identitasId);
    if (byId) return byId;
  }
  if (row.codeId) {
    const c = norm(row.codeId);
    const byCode = identitasList.find((i) => norm(i.codeId) === c);
    if (byCode) return byCode;
  }
  if (row.nama) {
    const n = norm(row.nama);
    return identitasList.find((i) => norm(i.namaLengkap) === n);
  }
  return undefined;
}

function getDetailRowRichness(row: ListPMDetailRow): number {
  let score = 0;
  if (row.status === 'done_teal' || row.status === 'done_gray') score += 4;
  else if (row.status === 'menolak') score += 3;
  if (row.sentAt) score += 2;
  if (row.matchedTransaction) score += 3;
  if (normPhone(row.nomorHp).length >= 8) score += 2;
  if (row.identitasId) score += 1;
  return score;
}

function normalizeMonthAbbr(raw?: string): string | null {
  if (!raw || !raw.trim()) return null;
  const cleaned = norm(raw).replace(/[^a-z]/g, '');
  return MONTH_ABBR_MAP[cleaned] || null;
}

function getReferenceMaxYear(volunteers: VolunteerAAjakAllItem[]): number {
  let maxYear = 0;
  volunteers.forEach((v) => {
    const y = parseInt((v.terakhirAktif || '').replace(/[^\d]/g, '').slice(0, 4), 10);
    if (Number.isFinite(y) && y > maxYear) maxYear = y;
  });
  const nowYear = new Date().getFullYear();
  if (maxYear > 0 && maxYear <= 2022 && nowYear >= 2025) {
    return maxYear;
  }
  return nowYear;
}

export interface BuildPmPipelineAAjakDigestInput {
  listPMItems?: ListPMItem[];
  journeys?: TimelinePMJourney[];
  volunteers?: VolunteerAAjakAllItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
}

export function buildPmPipelineAAjakGovernanceDigest(
  input: BuildPmPipelineAAjakDigestInput = {}
): PmPipelineAAjakDigest {
  const pmItems = input.listPMItems ?? loadListPM();
  const journeys = input.journeys ?? loadTimelinePMJourneys();
  const volunteers = input.volunteers ?? loadVolunteerAAjakAll();
  const identitasList = input.identitasList ?? loadLiveIdentitas();
  const organisasiList = input.organisasiList ?? loadLiveOrganisasi();
  const funnelingGroups = loadFunnelingGroups();
  const funnelingMembers = loadFunnelingMembers();

  const pipelineRincianIssues: PmPipelineAAjakIssue[] = [];
  const timelinePmIssues: PmPipelineAAjakIssue[] = [];
  const volunteerAAjakIssues: PmPipelineAAjakIssue[] = [];
  const syncIssues: PmPipelineAAjakIssue[] = [];

  let totalDetailRows = 0;

  // --- PILAR 1: Higienitas Kartu Pipeline & Baris Rincian PM ---
  pmItems.forEach((pm) => {
    const rawStage = (pm.statusBisaPM || '').trim().toLowerCase();
    if (!VALID_PIPELINE_STAGES.has(rawStage)) {
      pipelineRincianIssues.push({
        id: `pm-stage-${pm.id}`,
        pillar: 'pipeline_rincian',
        kind: 'pipeline_invalid_stage',
        severity: 'critical',
        title: `Status kolom Pipeline tidak valid: ${pm.proyekSapa}`,
        detail: `Nilai status "${pm.statusBisaPM || 'kosong'}" tidak cocok dengan 3 kolom papan Pipeline.`,
        recommendation: 'Normalkan status tahap berdasarkan progres pengiriman aktual.',
        sourceLabel: 'Pipeline List PM',
        canAutoFix: true,
        targetRef: { pmId: pm.id },
      });
    }

    const recipients = Array.isArray(pm.recipients) ? pm.recipients : [];
    const rows = Array.isArray(pm.detailRows) ? pm.detailRows : [];
    totalDetailRows += rows.length;

    if (recipients.length > 0 && rows.length === 0) {
      pipelineRincianIssues.push({
        id: `pm-norows-${pm.id}`,
        pillar: 'pipeline_rincian',
        kind: 'rincian_missing_rows',
        severity: 'warning',
        title: `Baris Rincian kosong: ${pm.proyekSapa}`,
        detail: `Kampanye memiliki ${recipients.length} penerima namun detailRows belum terbentuk.`,
        recommendation: 'Bangun ulang baris Rincian langsung dari daftar penerima.',
        sourceLabel: 'Rincian List PM',
        canAutoFix: true,
        targetRef: { pmId: pm.id },
      });
    }

    // Check duplicate contacts inside the same campaign
    const dupMap = new Map<string, ListPMDetailRow[]>();
    rows.forEach((row) => {
      const phoneKey = normPhone(row.nomorHp);
      const idKey = row.identitasId ? `id:${row.identitasId}` : '';
      const key =
        idKey ||
        (phoneKey.length >= 8 ? `hp:${phoneKey}` : `nm:${norm(row.nama)}`);
      if (key && key !== 'nm:') {
        const list = dupMap.get(key) || [];
        list.push(row);
        dupMap.set(key, list);
      }

      // Missing phone check
      if (phoneKey.length < 8) {
        const matched = resolveIdentitasMatch(row, identitasList);
        const canFixFromMaster = Boolean(matched && normPhone(matched.nomorHandPhone).length >= 8);
        pipelineRincianIssues.push({
          id: `pm-phone-${pm.id}-${row.id}`,
          pillar: 'pipeline_rincian',
          kind: 'rincian_missing_phone',
          severity: 'warning',
          title: `Kontak tanpa nomor HP valid: ${row.nama || 'Tanpa Nama'}`,
          detail: `Kampanye "${pm.proyekSapa}" · nomor tercatat "${row.nomorHp || '-'}"${canFixFromMaster ? ' (tersedia di Master Identitas).' : '.'}`,
          recommendation: canFixFromMaster
            ? 'Isi otomatis nomor HP dari Master Identitas.'
            : 'Lengkapi nomor HP penerima di Master Identitas atau Rincian List PM.',
          sourceLabel: 'Rincian List PM',
          canAutoFix: canFixFromMaster,
          targetRef: { pmId: pm.id, detailRowId: row.id },
        });
      }
    });

    dupMap.forEach((group, key) => {
      if (group.length > 1) {
        const sorted = [...group].sort(
          (a, b) => getDetailRowRichness(b) - getDetailRowRichness(a)
        );
        const keeper = sorted[0];
        pipelineRincianIssues.push({
          id: `pm-dup-${pm.id}-${key}`,
          pillar: 'pipeline_rincian',
          kind: 'rincian_duplicate_contact',
          severity: 'critical',
          title: `Duplikat kontak (${group.length}x): ${keeper.nama}`,
          detail: `Kampanye "${pm.proyekSapa}" memiliki ${group.length} baris Rincian untuk penerima yang sama.`,
          recommendation: 'Gabungkan menjadi 1 baris paling lengkap (status & riwayat kirim terbaik).',
          sourceLabel: 'Rincian List PM',
          canAutoFix: true,
          targetRef: {
            pmId: pm.id,
            detailRowId: keeper.id,
            duplicateRowIds: sorted.slice(1).map((r) => r.id),
          },
        });
      }
    });
  });

  // --- PILAR 2: Integritas Referensi & Audiens Timeline PM ---
  journeys.forEach((journey) => {
    if (journey.targetType === 'groupFunneling') {
      const grp = funnelingGroups.find(
        (g) =>
          g.id === journey.targetId ||
          norm(g.name) === norm(journey.targetName)
      );
      if (!grp) {
        timelinePmIssues.push({
          id: `tlpm-orphan-${journey.id}`,
          pillar: 'timeline_pm',
          kind: 'timeline_orphan_target',
          severity: 'warning',
          title: `Target grup belum terhubung: ${journey.targetName}`,
          detail: `Perjalanan "${journey.targetName}" tidak ditemukan di daftar live Grup Funneling.`,
          recommendation: 'Periksa penamaan grup atau tautkan ulang ke grup Funneling aktif.',
          sourceLabel: 'Timeline PM',
          canAutoFix: false,
          targetRef: { journeyId: journey.id },
        });
      } else {
        const liveCount = countIdentitasInGroup(grp, funnelingMembers);
        if (liveCount > 0 && journey.audienceCount !== liveCount) {
          timelinePmIssues.push({
            id: `tlpm-aud-${journey.id}`,
            pillar: 'timeline_pm',
            kind: 'timeline_audience_mismatch',
            severity: 'warning',
            title: `Selisih jumlah audiens: ${journey.targetName}`,
            detail: `Kartu Timeline menampilkan ${journey.audienceCount} orang, sedangkan anggota live "${grp.name}" berjumlah ${liveCount} orang.`,
            recommendation: `Sinkronkan audiens kartu menjadi ${liveCount} orang.`,
            sourceLabel: 'Timeline PM',
            canAutoFix: true,
            targetRef: {
              journeyId: journey.id,
              suggestedAudienceCount: liveCount,
            },
          });
        }
      }
    } else if (journey.targetType === 'identitas') {
      const exists = identitasList.some(
        (i) =>
          i.id === journey.targetId ||
          norm(i.namaLengkap) === norm(journey.targetName)
      );
      if (!exists) {
        timelinePmIssues.push({
          id: `tlpm-orphan-${journey.id}`,
          pillar: 'timeline_pm',
          kind: 'timeline_orphan_target',
          severity: 'warning',
          title: `Identitas tidak ditemukan: ${journey.targetName}`,
          detail: 'Target perjalanan Timeline PM tidak ada di data live Identitas.',
          recommendation: 'Perbarui target perjalanan pada tampilan Timeline PM.',
          sourceLabel: 'Timeline PM',
          canAutoFix: false,
          targetRef: { journeyId: journey.id },
        });
      }
    } else if (journey.targetType === 'organisasi') {
      const exists = organisasiList.some(
        (o) =>
          o.id === journey.targetId ||
          norm(o.namaOrg) === norm(journey.targetName)
      );
      if (!exists) {
        timelinePmIssues.push({
          id: `tlpm-orphan-${journey.id}`,
          pillar: 'timeline_pm',
          kind: 'timeline_orphan_target',
          severity: 'warning',
          title: `Organisasi tidak ditemukan: ${journey.targetName}`,
          detail: 'Target perjalanan Timeline PM tidak ada di data live Organisasi.',
          recommendation: 'Perbarui target perjalanan pada tampilan Timeline PM.',
          sourceLabel: 'Timeline PM',
          canAutoFix: false,
          targetRef: { journeyId: journey.id },
        });
      }
    }

    // Node month normalization & pending transaction review
    (journey.nodes || []).forEach((node) => {
      if (node.month && !VALID_SHORT_MONTHS.has(node.month.trim())) {
        const normalized = normalizeMonthAbbr(node.month);
        timelinePmIssues.push({
          id: `tlpm-month-${journey.id}-${node.id}`,
          pillar: 'timeline_pm',
          kind: 'timeline_invalid_month',
          severity: 'info',
          title: `Format bulan tidak baku: ${node.title}`,
          detail: `Label bulan "${node.month}" pada "${journey.targetName}" belum memakai singkatan standar 3 huruf.`,
          recommendation: normalized
            ? `Normalkan menjadi "${normalized}".`
            : 'Perbaiki label bulan menjadi format Jan–Des.',
          sourceLabel: 'Timeline PM',
          canAutoFix: Boolean(normalized),
          targetRef: { journeyId: journey.id, nodeId: node.id },
        });
      }

      const subSteps = node.midBranchTransaction?.subSteps || [];
      subSteps.forEach((step) => {
        const txStatus = norm(step.transactionData?.status);
        if (
          step.isTransaction &&
          (txStatus.includes('pending') || txStatus.includes('belum'))
        ) {
          timelinePmIssues.push({
            id: `tlpm-tx-${journey.id}-${node.id}-${step.id}`,
            pillar: 'timeline_pm',
            kind: 'timeline_pending_tx',
            severity: 'warning',
            title: `Transaksi belum lunas: ${step.label}`,
            detail: `Node "${node.title}" pada "${journey.targetName}" berstatus "${step.transactionData?.status}".`,
            recommendation: 'Tindak lanjuti pembayaran/verifikasi di modul transaksi terkait.',
            sourceLabel: 'Timeline PM',
            canAutoFix: false,
            targetRef: { journeyId: journey.id, nodeId: node.id },
          });
        }
      });
    });
  });

  // --- PILAR 3: Akurasi Database Relawan A-AJAK ---
  const kodeMap = new Map<string, VolunteerAAjakAllItem[]>();
  const refYear = getReferenceMaxYear(volunteers);

  volunteers.forEach((v) => {
    const k = norm(v.kode);
    if (k) {
      const list = kodeMap.get(k) || [];
      list.push(v);
      kodeMap.set(k, list);
    }

    if (!v.kategori || !v.kategori.trim()) {
      const suggested = inferKategoriFromKarya(v.karya || []);
      volunteerAAjakIssues.push({
        id: `aajak-kat-${v.id}`,
        pillar: 'volunteer_aajak',
        kind: 'aajak_missing_kategori',
        severity: 'warning',
        title: `Kategori kosong: ${v.nama}`,
        detail: `Relawan kode ${v.kode || '-'} belum memiliki kategori keahlian.`,
        recommendation: `Tetapkan otomatis sebagai "${suggested}" berdasarkan catatan karya.`,
        sourceLabel: 'Database A-AJAK',
        canAutoFix: true,
        targetRef: { volunteerId: v.id, suggestedKategori: suggested },
      });
    }

    const lastYear = parseInt(
      (v.terakhirAktif || '').replace(/[^\d]/g, '').slice(0, 4),
      10
    );
    if (
      v.isAktif === true &&
      Number.isFinite(lastYear) &&
      lastYear > 1990 &&
      refYear - lastYear > 3
    ) {
      volunteerAAjakIssues.push({
        id: `aajak-stale-${v.id}`,
        pillar: 'volunteer_aajak',
        kind: 'aajak_stale_active',
        severity: 'warning',
        title: `Status aktif usang: ${v.nama}`,
        detail: `Ditandai aktif padahal terakhir aktif tahun ${lastYear} (selisih > 3 tahun dari acuan ${refYear}).`,
        recommendation: 'Ubah status menjadi Nonaktif hingga relawan kembali berpartisipasi.',
        sourceLabel: 'Database A-AJAK',
        canAutoFix: true,
        targetRef: { volunteerId: v.id },
      });
    }

    if (v.cvUrl && !isValidHttpUrl(v.cvUrl)) {
      volunteerAAjakIssues.push({
        id: `aajak-cv-${v.id}`,
        pillar: 'volunteer_aajak',
        kind: 'aajak_invalid_cv_url',
        severity: 'info',
        title: `Format tautan CV kurang tepat: ${v.nama}`,
        detail: `Tautan "${v.cvUrl}" tidak diawali http:// atau https://.`,
        recommendation: 'Tambahkan awalan https:// otomatis agar tautan bisa dibuka.',
        sourceLabel: 'Database A-AJAK',
        canAutoFix: true,
        targetRef: { volunteerId: v.id },
      });
    }

    if (!Array.isArray(v.karya) || v.karya.filter((x) => x.trim()).length === 0) {
      volunteerAAjakIssues.push({
        id: `aajak-karya-${v.id}`,
        pillar: 'volunteer_aajak',
        kind: 'aajak_empty_karya',
        severity: 'info',
        title: `Catatan karya kosong: ${v.nama}`,
        detail: `Relawan ${v.kode || '-'} belum memiliki riwayat kontribusi/karya tercatat.`,
        recommendation: 'Tambahkan catatan kontribusi agar pemetaan keahlian lebih akurat.',
        sourceLabel: 'Database A-AJAK',
        canAutoFix: false,
        targetRef: { volunteerId: v.id },
      });
    }
  });

  kodeMap.forEach((group, key) => {
    if (group.length > 1) {
      group.slice(1).forEach((dup) => {
        volunteerAAjakIssues.push({
          id: `aajak-dup-${key}-${dup.id}`,
          pillar: 'volunteer_aajak',
          kind: 'aajak_duplicate_kode',
          severity: 'critical',
          title: `Kode relawan ganda (${dup.kode}): ${dup.nama}`,
          detail: `Kode "${dup.kode}" dipakai oleh ${group.length} entri relawan berbeda.`,
          recommendation: 'Berikan kode urut unik baru pada entri duplikat.',
          sourceLabel: 'Database A-AJAK',
          canAutoFix: true,
          targetRef: { volunteerId: dup.id },
        });
      });
    }
  });

  // --- PILAR 4: Sinkronisasi Lintas Modul ---
  const fixableInP123 =
    pipelineRincianIssues.filter((i) => i.canAutoFix).length +
    timelinePmIssues.filter((i) => i.canAutoFix).length +
    volunteerAAjakIssues.filter((i) => i.canAutoFix).length;

  if (fixableInP123 > 0) {
    syncIssues.push({
      id: 'sync-pm-aajak-all',
      pillar: 'cross_module_sync',
      kind: 'sync_pipeline_pending',
      severity: fixableInP123 >= 5 ? 'critical' : 'warning',
      title: `${fixableInP123} perbaikan lintas modul siap dijalankan`,
      detail: 'Orkestrasi 1-klik merapikan Pipeline & Rincian PM → menyinkronkan audiens & bulan Timeline PM → merapikan Database A-AJAK.',
      recommendation: 'Jalankan "Sinkron & Pulihkan Semua" untuk menjaga konsistensi seluruh modul.',
      sourceLabel: 'Bus Event Lintas Modul',
      canAutoFix: true,
    });
  }

  const allIssues = [
    ...pipelineRincianIssues,
    ...timelinePmIssues,
    ...volunteerAAjakIssues,
    ...syncIssues,
  ];
  const criticalCount = allIssues.filter((i) => i.severity === 'critical').length;
  const warningCount = allIssues.filter((i) => i.severity === 'warning').length;
  const autoFixableCount = allIssues.filter((i) => i.canAutoFix).length;
  const totalBase =
    pipelineRincianIssues.length +
    timelinePmIssues.length +
    volunteerAAjakIssues.length;

  const weightedPenalty =
    criticalCount * 6 +
    warningCount * 2.5 +
    Math.max(0, totalBase - criticalCount - warningCount) * 0.5;
  const healthScorePct = Math.max(
    0,
    Math.min(100, Math.round(100 - Math.min(85, weightedPenalty)))
  );

  return {
    pipelineRincianIssues,
    timelinePmIssues,
    volunteerAAjakIssues,
    syncIssues,
    allIssues,
    pillar1IssueCount: pipelineRincianIssues.length,
    pillar2IssueCount: timelinePmIssues.length,
    pillar3IssueCount: volunteerAAjakIssues.length,
    pillar4IssueCount: syncIssues.length,
    totalIssueCount: totalBase,
    criticalCount,
    warningCount,
    autoFixableCount,
    healthScorePct,
    summaryMetrics: {
      totalPmCampaigns: pmItems.length,
      totalDetailRows,
      totalJourneys: journeys.length,
      totalVolunteers: volunteers.length,
      activeVolunteers: volunteers.filter((v) => v.isAktif !== false).length,
      lastEvaluatedAt: new Date().toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    },
  };
}

// --- 1-CLICK HEALERS ---

export function executeOneClickHealPipelineRincian(params: {
  listPMItems?: ListPMItem[];
  identitasList?: IdentitasItem[];
  targetIssueId?: string;
  onBulkSaveItems?: (items: ListPMItem[]) => void;
  actorName?: string;
}): {
  updatedItems: ListPMItem[];
  stagesFixed: number;
  rowsRebuilt: number;
  duplicatesMerged: number;
  phonesFilled: number;
} {
  const listPMItems = params.listPMItems ?? loadListPM();
  const identitasList = params.identitasList ?? loadLiveIdentitas();

  const digest = buildPmPipelineAAjakGovernanceDigest({
    listPMItems,
    identitasList,
  });

  const issuesToFix = (
    params.targetIssueId
      ? digest.pipelineRincianIssues.filter((i) => i.id === params.targetIssueId)
      : digest.pipelineRincianIssues
  ).filter((i) => i.canAutoFix);

  const itemMap = new Map<string, ListPMItem>(listPMItems.map((p) => [p.id, p]));
  let stagesFixed = 0;
  let rowsRebuilt = 0;
  let duplicatesMerged = 0;
  let phonesFilled = 0;

  issuesToFix.forEach((issue) => {
    const pmId = issue.targetRef?.pmId;
    if (!pmId) return;
    const current = itemMap.get(pmId);
    if (!current) return;

    if (issue.kind === 'pipeline_invalid_stage') {
      const nextStage: ListPMItem['statusBisaPM'] =
        current.progressPercent >= 100
          ? 'sudah'
          : current.progressPercent > 0
          ? 'sudah_dihubungi'
          : 'belum';
      itemMap.set(
        pmId,
        stripUndefinedForFirestore({
          ...current,
          statusBisaPM: nextStage,
        })
      );
      stagesFixed += 1;
    } else if (issue.kind === 'rincian_missing_rows') {
      const rebuilt = ensureAllRecipientsInDetailRows(current);
      itemMap.set(
        pmId,
        stripUndefinedForFirestore({
          ...current,
          detailRows: rebuilt,
        })
      );
      rowsRebuilt += 1;
    } else if (
      issue.kind === 'rincian_duplicate_contact' &&
      issue.targetRef?.duplicateRowIds
    ) {
      const removeSet = new Set(issue.targetRef.duplicateRowIds);
      const nextRows = (current.detailRows || []).filter(
        (r) => !removeSet.has(r.id)
      );
      duplicatesMerged += removeSet.size;
      itemMap.set(
        pmId,
        stripUndefinedForFirestore({
          ...current,
          detailRows: nextRows,
        })
      );
    } else if (
      issue.kind === 'rincian_missing_phone' &&
      issue.targetRef?.detailRowId
    ) {
      const nextRows = (current.detailRows || []).map((row) => {
        if (row.id !== issue.targetRef?.detailRowId) return row;
        const matched = resolveIdentitasMatch(row, identitasList);
        if (!matched || normPhone(matched.nomorHandPhone).length < 8) return row;
        phonesFilled += 1;
        return stripUndefinedForFirestore({
          ...row,
          nomorHp: matched.nomorHandPhone,
          identitasId: row.identitasId || matched.id,
          codeId: row.codeId || matched.codeId,
        });
      });
      itemMap.set(
        pmId,
        stripUndefinedForFirestore({
          ...current,
          detailRows: nextRows,
        })
      );
    }
  });

  const updatedItems = listPMItems.map((p) => itemMap.get(p.id) || p);
  const total = stagesFixed + rowsRebuilt + duplicatesMerged + phonesFilled;

  if (total > 0) {
    saveListPM(updatedItems);
    params.onBulkSaveItems?.(updatedItems);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: params.targetIssueId || 'PM-PIPELINE-HEAL-ALL',
      recordTitle: 'Perbaikan 1-Klik Pipeline & Rincian PM',
      actionType: 'Ubah',
      field: 'Tahap Pipeline & Baris Rincian',
      oldValue: `${total} isu terdeteksi`,
      newValue: `${stagesFixed} tahap, ${rowsRebuilt} rebuild, ${duplicatesMerged} duplikat, ${phonesFilled} nomor HP`,
      alasan: 'Aksi perbaikan otomatis Kendali Terpadu Pipeline & Rincian PM',
      author: params.actorName || 'Admin YPPLN',
    });
    emitPmPipelineAAjakUpdated();
  }

  return {
    updatedItems,
    stagesFixed,
    rowsRebuilt,
    duplicatesMerged,
    phonesFilled,
  };
}

export function executeOneClickHealTimelinePM(params: {
  journeys?: TimelinePMJourney[];
  targetIssueId?: string;
  onUpdateJourneys?: (journeys: TimelinePMJourney[]) => void;
  actorName?: string;
}): {
  updatedJourneys: TimelinePMJourney[];
  audiencesSynced: number;
  monthsNormalized: number;
} {
  const journeys = params.journeys ?? loadTimelinePMJourneys();
  const digest = buildPmPipelineAAjakGovernanceDigest({ journeys });

  const issuesToFix = (
    params.targetIssueId
      ? digest.timelinePmIssues.filter((i) => i.id === params.targetIssueId)
      : digest.timelinePmIssues
  ).filter((i) => i.canAutoFix);

  const journeyMap = new Map<string, TimelinePMJourney>(
    journeys.map((j) => [j.id, j])
  );
  let audiencesSynced = 0;
  let monthsNormalized = 0;

  issuesToFix.forEach((issue) => {
    const jId = issue.targetRef?.journeyId;
    if (!jId) return;
    const current = journeyMap.get(jId);
    if (!current) return;

    if (
      issue.kind === 'timeline_audience_mismatch' &&
      issue.targetRef?.suggestedAudienceCount !== undefined
    ) {
      const nextCount = issue.targetRef.suggestedAudienceCount;
      journeyMap.set(
        jId,
        stripUndefinedForFirestore({
          ...current,
          audienceCount: nextCount,
          audienceLabel: `${nextCount} orang`,
        })
      );
      audiencesSynced += 1;
    } else if (
      issue.kind === 'timeline_invalid_month' &&
      issue.targetRef?.nodeId
    ) {
      const nextNodes = (current.nodes || []).map((n) => {
        if (n.id !== issue.targetRef?.nodeId) return n;
        const normalized = normalizeMonthAbbr(n.month);
        if (!normalized) return n;
        monthsNormalized += 1;
        return stripUndefinedForFirestore({
          ...n,
          month: normalized,
        });
      });
      journeyMap.set(
        jId,
        stripUndefinedForFirestore({
          ...current,
          nodes: nextNodes,
        })
      );
    }
  });

  const updatedJourneys = journeys.map((j) => journeyMap.get(j.id) || j);
  const total = audiencesSynced + monthsNormalized;

  if (total > 0) {
    saveTimelinePMJourneys(updatedJourneys);
    params.onUpdateJourneys?.(updatedJourneys);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: params.targetIssueId || 'TIMELINE-PM-HEAL-ALL',
      recordTitle: 'Perbaikan 1-Klik Timeline PM',
      actionType: 'Ubah',
      field: 'Audiens & Format Bulan Timeline PM',
      oldValue: `${total} isu terdeteksi`,
      newValue: `${audiencesSynced} audiens disinkronkan, ${monthsNormalized} label bulan dinormalkan`,
      alasan: 'Aksi perbaikan otomatis Kendali Terpadu Timeline PM',
      author: params.actorName || 'Admin YPPLN',
    });
    emitPmPipelineAAjakUpdated();
  }

  return {
    updatedJourneys,
    audiencesSynced,
    monthsNormalized,
  };
}

export function executeOneClickHealVolunteerAAjak(params: {
  volunteers?: VolunteerAAjakAllItem[];
  targetIssueId?: string;
  onUpdateVolunteers?: (next: VolunteerAAjakAllItem[]) => void;
  actorName?: string;
}): {
  updatedVolunteers: VolunteerAAjakAllItem[];
  kodesFixed: number;
  kategorisFilled: number;
  stalesDeactivated: number;
  cvUrlsFixed: number;
} {
  const volunteers = params.volunteers ?? loadVolunteerAAjakAll();
  const digest = buildPmPipelineAAjakGovernanceDigest({ volunteers });

  const issuesToFix = (
    params.targetIssueId
      ? digest.volunteerAAjakIssues.filter((i) => i.id === params.targetIssueId)
      : digest.volunteerAAjakIssues
  ).filter((i) => i.canAutoFix);

  const usedCodes = new Set<string>(
    volunteers.map((v) => norm(v.kode)).filter(Boolean)
  );
  const allocateNextCode = (): string => {
    let maxNum = 0;
    usedCodes.forEach((c) => {
      const n = parseInt(c.replace(/[^\d]/g, ''), 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    });
    let candidate = String(maxNum + 1).padStart(5, '0');
    while (usedCodes.has(norm(candidate))) {
      maxNum += 1;
      candidate = String(maxNum + 1).padStart(5, '0');
    }
    usedCodes.add(norm(candidate));
    return candidate;
  };

  const volMap = new Map<string, VolunteerAAjakAllItem>(
    volunteers.map((v) => [v.id, v])
  );
  let kodesFixed = 0;
  let kategorisFilled = 0;
  let stalesDeactivated = 0;
  let cvUrlsFixed = 0;

  issuesToFix.forEach((issue) => {
    const vId = issue.targetRef?.volunteerId;
    if (!vId) return;
    const current = volMap.get(vId);
    if (!current) return;

    if (issue.kind === 'aajak_duplicate_kode') {
      volMap.set(
        vId,
        stripUndefinedForFirestore({
          ...current,
          kode: allocateNextCode(),
        })
      );
      kodesFixed += 1;
    } else if (issue.kind === 'aajak_missing_kategori') {
      const nextKat =
        issue.targetRef?.suggestedKategori ||
        inferKategoriFromKarya(current.karya || []);
      volMap.set(
        vId,
        stripUndefinedForFirestore({
          ...current,
          kategori: nextKat,
        })
      );
      kategorisFilled += 1;
    } else if (issue.kind === 'aajak_stale_active') {
      volMap.set(
        vId,
        stripUndefinedForFirestore({
          ...current,
          isAktif: false,
        })
      );
      stalesDeactivated += 1;
    } else if (issue.kind === 'aajak_invalid_cv_url' && current.cvUrl) {
      volMap.set(
        vId,
        stripUndefinedForFirestore({
          ...current,
          cvUrl: `https://${current.cvUrl.trim().replace(/^\/+/, '')}`,
        })
      );
      cvUrlsFixed += 1;
    }
  });

  const updatedVolunteers = volunteers.map((v) => volMap.get(v.id) || v);
  const total = kodesFixed + kategorisFilled + stalesDeactivated + cvUrlsFixed;

  if (total > 0) {
    saveVolunteerAAjakAll(updatedVolunteers);
    params.onUpdateVolunteers?.(updatedVolunteers);
    dispatchAuditEvent({
      module: 'PROYEK',
      recordId: params.targetIssueId || 'AAJAK-VOLUNTEER-HEAL-ALL',
      recordTitle: 'Perbaikan 1-Klik Database Relawan A-AJAK',
      actionType: 'Ubah',
      field: 'Kode, Kategori, Status & CV',
      oldValue: `${total} isu terdeteksi`,
      newValue: `${kodesFixed} kode unik, ${kategorisFilled} kategori, ${stalesDeactivated} nonaktif pasif, ${cvUrlsFixed} tautan CV`,
      alasan: 'Aksi perbaikan otomatis Kendali Terpadu Database A-AJAK',
      author: params.actorName || 'Admin YPPLN',
    });
    emitPmPipelineAAjakUpdated();
  }

  return {
    updatedVolunteers,
    kodesFixed,
    kategorisFilled,
    stalesDeactivated,
    cvUrlsFixed,
  };
}

export function executeOneClickHealAllPmPipelineAAjak(params: {
  listPMItems?: ListPMItem[];
  journeys?: TimelinePMJourney[];
  volunteers?: VolunteerAAjakAllItem[];
  identitasList?: IdentitasItem[];
  onBulkSaveItems?: (items: ListPMItem[]) => void;
  onUpdateJourneys?: (journeys: TimelinePMJourney[]) => void;
  onUpdateVolunteers?: (next: VolunteerAAjakAllItem[]) => void;
  actorName?: string;
}): {
  pmFixed: number;
  timelineFixed: number;
  aajakFixed: number;
} {
  // Ordered orchestration: 1) Pipeline & Rincian -> 2) Timeline PM -> 3) A-AJAK
  const pmRes = executeOneClickHealPipelineRincian({
    listPMItems: params.listPMItems,
    identitasList: params.identitasList,
    onBulkSaveItems: params.onBulkSaveItems,
    actorName: params.actorName,
  });

  const tlRes = executeOneClickHealTimelinePM({
    journeys: params.journeys,
    onUpdateJourneys: params.onUpdateJourneys,
    actorName: params.actorName,
  });

  const ajRes = executeOneClickHealVolunteerAAjak({
    volunteers: params.volunteers,
    onUpdateVolunteers: params.onUpdateVolunteers,
    actorName: params.actorName,
  });

  emitPmPipelineAAjakUpdated();

  return {
    pmFixed:
      pmRes.stagesFixed +
      pmRes.rowsRebuilt +
      pmRes.duplicatesMerged +
      pmRes.phonesFilled,
    timelineFixed: tlRes.audiencesSynced + tlRes.monthsNormalized,
    aajakFixed:
      ajRes.kodesFixed +
      ajRes.kategorisFilled +
      ajRes.stalesDeactivated +
      ajRes.cvUrlsFixed,
  };
}
