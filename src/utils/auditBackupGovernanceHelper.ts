import {
  AuditAnomalyJobReport,
  AuditModule,
  CentralAuditLogEntry,
  IdentitasChangeLog,
  MutasiItem,
  PengeluaranItem,
  ProjectItem,
} from '../types';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import {
  CENTRAL_AUDIT_LOGS_STORAGE_KEY,
  dispatchAuditEvent,
  formatAuditTimestamp,
  loadCentralAuditLogs,
  saveCentralAuditLogs,
} from './auditEventBus';
import {
  ANOMALY_STATUS_STORAGE_KEY,
  auditAnomalyWorker,
  getLogEpoch,
  loadAnomalyStatusOverrides,
  saveAnomalyStatusOverride,
} from './auditAnomalyDetector';
import {
  AllApplicationData,
  BACKUP_SNAPSHOT_META_STORAGE_KEY,
  BackupSnapshotMeta,
  downloadAllDataAsJson,
  getStoredBackupSnapshotMeta,
  recordBackupSnapshotMeta,
} from './exportAllDataHelper';

export {
  BACKUP_SNAPSHOT_META_STORAGE_KEY,
  getStoredBackupSnapshotMeta,
  recordBackupSnapshotMeta,
};
export type { BackupSnapshotMeta };

export const AUDIT_BACKUP_GOVERNANCE_UPDATED_EVENT =
  'yppln_audit_backup_governance_updated_v1';

export function emitAuditBackupGovernanceUpdated(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(AUDIT_BACKUP_GOVERNANCE_UPDATED_EVENT));
  } catch {
    // Ignore non-browser environments
  }
}

export type AuditBackupPillar =
  | 'audit_coverage'
  | 'anomaly_lintas_modul'
  | 'backup_readiness'
  | 'storage_sync_health';

export type AuditBackupSeverity = 'KRITIS' | 'PERINGATAN' | 'INFO';

export interface AuditBackupGovernanceIssue {
  id: string;
  pillar: AuditBackupPillar;
  severity: AuditBackupSeverity;
  title: string;
  detail: string;
  impact: string;
  entityLabel: string;
  canAutoFix: boolean;
}

export interface CrossModuleAnomalyAlert {
  id: string;
  module: AuditModule | string;
  actor: string;
  recordKey: string;
  reason: string;
  severity: 'KRITIS' | 'PERINGATAN';
  eventCount: number;
  windowLabel: string;
}

export interface AuditBackupGovernanceDigest {
  auditCoverageIssues: AuditBackupGovernanceIssue[];
  crossModuleAnomalyIssues: AuditBackupGovernanceIssue[];
  backupReadinessIssues: AuditBackupGovernanceIssue[];
  storageSyncHealthIssues: AuditBackupGovernanceIssue[];
  allIssues: AuditBackupGovernanceIssue[];
  totalIssueCount: number;
  criticalCount: number;
  fixableCount: number;
  crossModuleAlerts: CrossModuleAnomalyAlert[];
  summaryMetrics: {
    totalCentralLogs: number;
    missingCoverageCount: number;
    simulatedLogCount: number;
    crossModuleAnomalyCount: number;
    backupAgeDays: number | null;
    lastBackupFormatted: string;
    mutationsSinceBackup: number;
    cloudAuditRatioPercent: number;
    orphanOverrideCount: number;
  };
}

const BACKUP_MAX_AGE_DAYS = 7;
const BACKUP_MUTATION_DRIFT_THRESHOLD = 10;
const AUDIT_CLOUD_LIMIT = 500;
const CHANGELOG_CLOUD_WARNING = 450;
const CHANGELOG_CLOUD_TARGET = 380;
const LOCAL_STORAGE_WARNING_BYTES = 2 * 1024 * 1024;

const MONITORED_STORAGE_KEYS = [
  CENTRAL_AUDIT_LOGS_STORAGE_KEY,
  'identitas_change_logs_v1',
  ANOMALY_STATUS_STORAGE_KEY,
  BACKUP_SNAPSHOT_META_STORAGE_KEY,
  'yppln_salur_orders',
  'yppln_donasi_orders',
  'yppln_transaksi_ajar_list',
  'yppln_stok_salur_items',
];

function isPaidOrDoneOrder(badges?: string[], paymentStatus?: string): boolean {
  if (paymentStatus && paymentStatus.toLowerCase().includes('paid')) return true;
  if (!Array.isArray(badges)) return false;
  return badges.some((b) => {
    const low = String(b || '').toLowerCase();
    return low.includes('paid') || low.includes('lunas') || low.includes('done');
  });
}

function measureLocalStorageFootprint(): {
  totalBytes: number;
  corruptKeys: string[];
} {
  if (typeof window === 'undefined') return { totalBytes: 0, corruptKeys: [] };
  let totalBytes = 0;
  const corruptKeys: string[] = [];

  MONITORED_STORAGE_KEYS.forEach((key) => {
    try {
      const val = window.localStorage.getItem(key);
      if (!val) return;
      totalBytes += val.length * 2;
      if (
        (val.startsWith('{') || val.startsWith('[')) &&
        key !== BACKUP_SNAPSHOT_META_STORAGE_KEY
      ) {
        try {
          JSON.parse(val);
        } catch {
          corruptKeys.push(key);
        }
      }
    } catch {
      // Ignore inaccessible localStorage
    }
  });

  return { totalBytes, corruptKeys };
}

function loadRawChangeLogs(): IdentitasChangeLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem('identitas_change_logs_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function scanCrossModuleAuditAnomalies(
  logs: CentralAuditLogEntry[]
): CrossModuleAnomalyAlert[] {
  const alerts: CrossModuleAnomalyAlert[] = [];
  const DAY_MS = 24 * 60 * 60 * 1000;
  const SEVEN_DAYS_MS = 7 * DAY_MS;

  const deleteByActor = new Map<string, CentralAuditLogEntry[]>();
  logs.forEach((entry) => {
    if ((entry.actionType || '').toLowerCase() !== 'hapus') return;
    if (entry.metadata?.isSimulatedAnomaly) return;
    const actor = (entry.author || 'Admin').trim();
    const list = deleteByActor.get(actor) || [];
    list.push(entry);
    deleteByActor.set(actor, list);
  });

  deleteByActor.forEach((entries, actor) => {
    if (entries.length < 3) return;
    const sorted = [...entries].sort((a, b) => getLogEpoch(a) - getLogEpoch(b));
    for (let i = 0; i < sorted.length; i++) {
      const t0 = getLogEpoch(sorted[i]);
      if (!t0) continue;
      const in24h = sorted.filter((e) => {
        const ep = getLogEpoch(e);
        return ep >= t0 && ep <= t0 + DAY_MS;
      });
      if (in24h.length >= 3) {
        const modulesLabel = Array.from(new Set(in24h.map((e) => e.module))).join(', ');
        alerts.push({
          id: `xm-del-${actor.toLowerCase().replace(/\s+/g, '-')}`,
          module: modulesLabel || 'MULTI',
          actor,
          recordKey: `${in24h.length} penghapusan`,
          reason: `${actor} melakukan ${in24h.length}x penghapusan data dalam 24 jam pada modul ${modulesLabel}.`,
          severity: in24h.length >= 5 ? 'KRITIS' : 'PERINGATAN',
          eventCount: in24h.length,
          windowLabel: '24 jam',
        });
        break;
      }
    }
  });

  const sensitiveRecordGroups = new Map<string, CentralAuditLogEntry[]>();
  logs.forEach((entry) => {
    if (entry.module === 'IDENTITAS' || entry.metadata?.isSimulatedAnomaly) return;
    const actionLow = (entry.actionType || '').toLowerCase();
    const fieldLow = (entry.field || '').toLowerCase();
    const isSensitive =
      actionLow === 'status bayar' ||
      fieldLow.includes('nominal') ||
      fieldLow.includes('total') ||
      fieldLow.includes('bayar') ||
      fieldLow.includes('rekening') ||
      fieldLow.includes('saldo');
    if (!isSensitive || !entry.recordId || entry.recordId === '-') return;
    const key = `${entry.module}::${entry.recordId}`;
    const arr = sensitiveRecordGroups.get(key) || [];
    arr.push(entry);
    sensitiveRecordGroups.set(key, arr);
  });

  sensitiveRecordGroups.forEach((entries, key) => {
    if (entries.length < 3) return;
    const sorted = [...entries].sort((a, b) => getLogEpoch(a) - getLogEpoch(b));
    for (let i = 0; i < sorted.length; i++) {
      const t0 = getLogEpoch(sorted[i]);
      if (!t0) continue;
      const in7d = sorted.filter((e) => {
        const ep = getLogEpoch(e);
        return ep >= t0 && ep <= t0 + SEVEN_DAYS_MS;
      });
      if (in7d.length >= 3) {
        const sample = in7d[in7d.length - 1];
        alerts.push({
          id: `xm-fin-${key.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
          module: sample.module,
          actor: Array.from(new Set(in7d.map((e) => e.author))).join(', '),
          recordKey: sample.recordId,
          reason: `Record ${sample.recordId} (${sample.recordTitle}) mengalami ${in7d.length}x perubahan data finansial/status bayar dalam 7 hari.`,
          severity: in7d.length >= 4 ? 'KRITIS' : 'PERINGATAN',
          eventCount: in7d.length,
          windowLabel: '7 hari',
        });
        break;
      }
    }
  });

  return alerts;
}

export function buildAuditBackupGovernanceDigest(params: {
  centralAuditLogs?: CentralAuditLogEntry[];
  anomalyReport?: AuditAnomalyJobReport;
  changeLogs?: IdentitasChangeLog[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  pengeluaranList?: PengeluaranItem[];
  mutasiItems?: MutasiItem[];
  projects?: ProjectItem[];
  allDataTotalRecords?: number;
}): AuditBackupGovernanceDigest {
  const centralAuditLogs = params.centralAuditLogs ?? loadCentralAuditLogs();
  const anomalyReport = params.anomalyReport ?? auditAnomalyWorker.getReport(centralAuditLogs);
  const changeLogs = params.changeLogs ?? loadRawChangeLogs();
  const salurOrders = params.salurOrders ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const pengeluaranList = params.pengeluaranList ?? [];
  const mutasiItems = params.mutasiItems ?? [];
  const projects = params.projects ?? [];

  const auditCoverageIssues: AuditBackupGovernanceIssue[] = [];
  const crossModuleAnomalyIssues: AuditBackupGovernanceIssue[] = [];
  const backupReadinessIssues: AuditBackupGovernanceIssue[] = [];
  const storageSyncHealthIssues: AuditBackupGovernanceIssue[] = [];

  const recordedIds = new Set(centralAuditLogs.map((l) => l.id));
  const recordedModuleRecordPairs = new Set(
    centralAuditLogs.map(
      (l) => `${String(l.module).toUpperCase()}::${String(l.recordId || '').trim().toLowerCase()}`
    )
  );

  const missingSalur = salurOrders.filter((ord) => {
    if (!isPaidOrDoneOrder(ord.statusBadges, ord.paymentStatus)) return false;
    const key1 = `S-SALUR::${(ord.orderNumber || '').trim().toLowerCase()}`;
    const key2 = `S-SALUR::${(ord.id || '').trim().toLowerCase()}`;
    return !recordedModuleRecordPairs.has(key1) && !recordedModuleRecordPairs.has(key2);
  });

  const missingDonasi = donasiOrders.filter((ord) => {
    if (!isPaidOrDoneOrder(ord.statusBadges)) return false;
    const key1 = `DONASI::${(ord.orderNumber || '').trim().toLowerCase()}`;
    const key2 = `DONASI::${(ord.id || '').trim().toLowerCase()}`;
    return !recordedModuleRecordPairs.has(key1) && !recordedModuleRecordPairs.has(key2);
  });

  const missingAjar = transaksiAjarList.filter((item) => {
    if (!isPaidOrDoneOrder(item.statusBadges)) return false;
    const key1 = `AJAR::${(item.orderNumber || item.kodeTransaksi || '').trim().toLowerCase()}`;
    const key2 = `AJAR::${(item.id || '').trim().toLowerCase()}`;
    return !recordedModuleRecordPairs.has(key1) && !recordedModuleRecordPairs.has(key2);
  });

  const missingPengeluaran = pengeluaranList.filter((p) => {
    const key1 = `PENGELUARAN::${String(p.no || '').trim().toLowerCase()}`;
    const key2 = `PENGELUARAN::${String(p.id || '').trim().toLowerCase()}`;
    return !recordedModuleRecordPairs.has(key1) && !recordedModuleRecordPairs.has(key2);
  });

  const missingChangeLogs = changeLogs.filter(
    (cl) =>
      !recordedIds.has(`audit-idlog-${cl.id}`) &&
      !centralAuditLogs.some(
        (l) =>
          l.module === 'IDENTITAS' &&
          (l.recordId === cl.codeId || l.recordId === cl.identitasId) &&
          l.field === cl.field &&
          l.newValue === cl.newValue
      )
  );

  const missingTotalCount =
    missingSalur.length +
    missingDonasi.length +
    missingAjar.length +
    missingPengeluaran.length +
    missingChangeLogs.length;

  if (missingSalur.length + missingDonasi.length + missingAjar.length > 0) {
    auditCoverageIssues.push({
      id: 'cov-unlogged-paid-transactions',
      pillar: 'audit_coverage',
      severity: 'PERINGATAN',
      title: `${missingSalur.length + missingDonasi.length + missingAjar.length} transaksi lunas (Salur/Donasi/Ajar) belum tercatat di Audit Log pusat`,
      detail: `Rincian: ${missingSalur.length} S-SALUR, ${missingDonasi.length} D-DONASI, ${missingAjar.length} A-AJAR.`,
      impact:
        'Pelacakan historis penerimaan dana dan verifikasi transaksi di Audit Log terpusat belum lengkap.',
      entityLabel: 'Transaksi Lintas Modul ↔ Audit Log',
      canAutoFix: true,
    });
  }

  if (missingPengeluaran.length > 0) {
    auditCoverageIssues.push({
      id: 'cov-unlogged-expenses',
      pillar: 'audit_coverage',
      severity: 'PERINGATAN',
      title: `${missingPengeluaran.length} catatan Pengeluaran Kas belum memiliki jejak di Audit Log pusat`,
      detail:
        'Beberapa bukti/pengeluaran kas tercatat di tabel keuangan namun belum disinkronkan ke lini masa Audit Log.',
      impact:
        'Auditor eksternal tidak dapat memantau seluruh riwayat pencairan kas dari satu tempat.',
      entityLabel: 'Pengeluaran Kas ↔ Audit Log',
      canAutoFix: true,
    });
  }

  if (missingChangeLogs.length > 0) {
    auditCoverageIssues.push({
      id: 'cov-unsynced-identitas-changelog',
      pillar: 'audit_coverage',
      severity: 'INFO',
      title: `${missingChangeLogs.length} riwayat perubahan profil Identitas belum tersalin ke Audit Log pusat`,
      detail:
        'Histori lokal perubahan profil relawan/donatur perlu disinkronkan agar deteksi anomali memindai penuh.',
      impact:
        'Background job anomali bisa melewatkan modifikasi beruntun yang hanya tercatat di log lokal.',
      entityLabel: 'Log Identitas → Audit Log Pusat',
      canAutoFix: true,
    });
  }

  const simulatedLogs = centralAuditLogs.filter((l) => Boolean(l.metadata?.isSimulatedAnomaly));
  if (simulatedLogs.length > 0) {
    auditCoverageIssues.push({
      id: 'cov-simulated-logs-present',
      pillar: 'audit_coverage',
      severity: 'INFO',
      title: `${simulatedLogs.length} entri Audit Log merupakan data uji coba/simulasi anomali`,
      detail:
        'Entri bertanda isSimulatedAnomaly masih tersimpan bersama log produksi dan memengaruhi metrik harian.',
      impact:
        'Statistik ekspor CSV Audit Log mencampur data uji coba dengan aktivitas admin nyata.',
      entityLabel: 'Kebersihan Log Produksi',
      canAutoFix: true,
    });
  }

  const crossModuleAlerts = scanCrossModuleAuditAnomalies(centralAuditLogs);

  if (crossModuleAlerts.length > 0) {
    const hasCriticalBurst = crossModuleAlerts.some((a) => a.severity === 'KRITIS');
    crossModuleAnomalyIssues.push({
      id: 'anom-cross-module-burst',
      pillar: 'anomaly_lintas_modul',
      severity: hasCriticalBurst ? 'KRITIS' : 'PERINGATAN',
      title: `${crossModuleAlerts.length} pola anomali lintas modul terdeteksi (non-Identitas)`,
      detail: crossModuleAlerts
        .slice(0, 2)
        .map((a) => a.reason)
        .join(' '),
      impact:
        'Potensi penghapusan masif atau perubahan berulang nominal/status pembayaran perlu verifikasi pimpinan.',
      entityLabel: 'Pemindai Lintas Modul Keuangan & Operasional',
      canAutoFix: true,
    });
  }

  const simulatedFlags = (anomalyReport?.flags || []).filter(
    (f) =>
      f.status !== 'DISMISSED' &&
      (f.matchingLogs || []).length > 0 &&
      (f.matchingLogs || []).every((m) => Boolean(m.metadata?.isSimulatedAnomaly))
  );
  if (simulatedFlags.length > 0) {
    crossModuleAnomalyIssues.push({
      id: 'anom-simulated-flags-open',
      pillar: 'anomaly_lintas_modul',
      severity: 'INFO',
      title: `${simulatedFlags.length} peringatan anomali berasal dari uji coba simulasi yang masih aktif`,
      detail:
        'Bendera peringatan hasil simulasi dapat ditutup otomatis agar hanya anomali riil yang tampil menonjol.',
      impact: 'Mengurangi kebisingan alarm saat rapat evaluasi audit harian.',
      entityLabel: 'Filter Peringatan Anomali',
      canAutoFix: true,
    });
  }

  const activeRealFlagsNoNotes = (anomalyReport?.flags || []).filter(
    (f) =>
      f.status === 'ACTIVE' &&
      !(f.matchingLogs || []).every((m) => Boolean(m.metadata?.isSimulatedAnomaly)) &&
      !(f.notes || '').trim()
  );
  if (activeRealFlagsNoNotes.length > 0) {
    crossModuleAnomalyIssues.push({
      id: 'anom-real-flags-awaiting-review',
      pillar: 'anomaly_lintas_modul',
      severity: 'KRITIS',
      title: `${activeRealFlagsNoNotes.length} peringatan anomali nyata menunggu catatan investigasi admin`,
      detail: `Subjek utama: ${activeRealFlagsNoNotes
        .slice(0, 2)
        .map((f) => `${f.recordTitle} (${f.field})`)
        .join(', ')}.`,
      impact: 'Anomali kritis berisiko dibiarkan tanpa keputusan status Investigated/Dismissed.',
      entityLabel: 'Antrean Investigasi Anomali',
      canAutoFix: false,
    });
  }

  const snapshotMeta = getStoredBackupSnapshotMeta();
  const computedTotalRecords =
    typeof params.allDataTotalRecords === 'number'
      ? params.allDataTotalRecords
      : salurOrders.length +
        donasiOrders.length +
        transaksiAjarList.length +
        pengeluaranList.length +
        mutasiItems.length +
        projects.length +
        centralAuditLogs.length;

  let backupAgeDays: number | null = null;
  let mutationsSinceBackup = 0;

  if (!snapshotMeta) {
    backupReadinessIssues.push({
      id: 'bak-no-snapshot-recorded',
      pillar: 'backup_readiness',
      severity: 'PERINGATAN',
      title: 'Belum ada catatan ekspor snapshot JSON/CSV di sesi perangkat ini',
      detail:
        'Sistem belum mencatat pengunduhan arsip cadangan penuh untuk pemulihan cepat jika terjadi kesalahan input massal.',
      impact:
        'Tim tidak memiliki arsip lokal terbaru sebagai jaring pengaman sebelum koreksi atau impor massal.',
      entityLabel: 'Kesiapan Arsip Backup JSON/CSV',
      canAutoFix: true,
    });
  } else {
    const exportedMs = Date.parse(snapshotMeta.lastExportAtIso);
    if (!isNaN(exportedMs) && exportedMs > 0) {
      backupAgeDays = Math.max(0, Math.floor((Date.now() - exportedMs) / (24 * 60 * 60 * 1000)));
      if (backupAgeDays > BACKUP_MAX_AGE_DAYS) {
        backupReadinessIssues.push({
          id: 'bak-stale-snapshot-age',
          pillar: 'backup_readiness',
          severity: backupAgeDays > 14 ? 'KRITIS' : 'PERINGATAN',
          title: `Snapshot cadangan terakhir sudah berusia ${backupAgeDays} hari (${snapshotMeta.lastExportAtFormatted})`,
          detail: `Ambang batas cadangan berkala adalah maksimal ${BACKUP_MAX_AGE_DAYS} hari agar selisih pemulihan tetap kecil.`,
          impact:
            'Risiko kehilangan transaksi dan log mutasi minggu berjalan bila diperlukan rollback.',
          entityLabel: 'Jadwal Backup Berkala',
          canAutoFix: true,
        });
      }

      const logsAfterBackup = centralAuditLogs.filter((l) => {
        const ep = getLogEpoch(l);
        return ep > exportedMs;
      }).length;
      const recordDelta = Math.abs(computedTotalRecords - (snapshotMeta.lastTotalRecords || 0));
      mutationsSinceBackup = Math.max(logsAfterBackup, recordDelta);

      if (mutationsSinceBackup >= BACKUP_MUTATION_DRIFT_THRESHOLD) {
        backupReadinessIssues.push({
          id: 'bak-drift-since-last-export',
          pillar: 'backup_readiness',
          severity: 'PERINGATAN',
          title: `Terdapat ±${mutationsSinceBackup} perubahan/penambahan rekaman sejak snapshot terakhir`,
          detail: `Snapshot terakhir (${snapshotMeta.lastExportFormat}) menyimpan ${snapshotMeta.lastTotalRecords} rekaman.`,
          impact:
            'Cadangan sebelumnya sudah tertinggal dari kondisi data produksi terkini.',
          entityLabel: 'Selisih Snapshot vs Produksi',
          canAutoFix: true,
        });
      }
    }
  }

  const missingKeyCount =
    salurOrders.filter((o) => !o.id && !o.orderNumber).length +
    donasiOrders.filter((o) => !o.id && !o.orderNumber).length +
    transaksiAjarList.filter((o) => !o.id && !o.orderNumber).length +
    pengeluaranList.filter((o) => !o.id && !o.no).length +
    mutasiItems.filter((o) => !o.id).length +
    projects.filter((o) => !o.id).length;

  if (missingKeyCount > 0) {
    backupReadinessIssues.push({
      id: 'bak-missing-unique-keys',
      pillar: 'backup_readiness',
      severity: 'KRITIS',
      title: `${missingKeyCount} rekaman belum memiliki kunci unik (ID) untuk pemulihan mode Merge`,
      detail:
        'Rekaman tanpa ID unik berpotensi terduplikasi saat file JSON dipulihkan kembali menggunakan mode Merge.',
      impact: 'Menurunkan akurasi pencocokan rekaman ketika melakukan restore parsial.',
      entityLabel: 'Integritas Kunci Backup JSON',
      canAutoFix: false,
    });
  }

  const overridesMap = loadAnomalyStatusOverrides();
  const knownFlagIds = new Set((anomalyReport?.flags || []).map((f) => f.id));
  const orphanOverrideKeys = Object.keys(overridesMap).filter(
    (fid) => !knownFlagIds.has(fid)
  );

  if (orphanOverrideKeys.length > 0) {
    storageSyncHealthIssues.push({
      id: 'sync-orphan-anomaly-overrides',
      pillar: 'storage_sync_health',
      severity: 'INFO',
      title: `${orphanOverrideKeys.length} catatan status anomali yatim masih tersimpan di cache lokal`,
      detail:
        'Penanda investigasi lama tetap tersimpan meskipun flag pemicunya sudah dibersihkan atau digabung.',
      impact: 'Menambah residu penyimpanan lokal tanpa manfaat audit aktif.',
      entityLabel: 'Cache Status Anomali Lokal',
      canAutoFix: true,
    });
  }

  const seenClIds = new Set<string>();
  let dupChangeLogCount = 0;
  changeLogs.forEach((cl) => {
    if (seenClIds.has(cl.id)) dupChangeLogCount++;
    else seenClIds.add(cl.id);
  });

  if (dupChangeLogCount > 0 || changeLogs.length > CHANGELOG_CLOUD_WARNING) {
    storageSyncHealthIssues.push({
      id: 'sync-identitas-changelog-health',
      pillar: 'storage_sync_health',
      severity: changeLogs.length >= AUDIT_CLOUD_LIMIT ? 'KRITIS' : 'PERINGATAN',
      title:
        dupChangeLogCount > 0
          ? `${dupChangeLogCount} entri Log Identitas duplikat & total ${changeLogs.length}/500 batas cloud`
          : `Log Perubahan Identitas mendekati batas sinkronisasi cloud (${changeLogs.length}/500)`,
      detail:
        'Koleksi identitas_change_logs dibatasi 500 entri teratas saat disinkronkan ke Cloud Firestore.',
      impact:
        'Riwayat duplikat atau terlalu panjang memperlambat pembacaan dan berisiko terpotong saat sinkronisasi.',
      entityLabel: 'Kapasitas Cloud Log Identitas',
      canAutoFix: true,
    });
  }

  const footprint = measureLocalStorageFootprint();
  if (footprint.corruptKeys.length > 0 || footprint.totalBytes > LOCAL_STORAGE_WARNING_BYTES) {
    storageSyncHealthIssues.push({
      id: 'sync-local-storage-footprint',
      pillar: 'storage_sync_health',
      severity: footprint.corruptKeys.length > 0 ? 'KRITIS' : 'PERINGATAN',
      title:
        footprint.corruptKeys.length > 0
          ? `${footprint.corruptKeys.length} kunci cache lokal terdeteksi tidak valid`
          : `Ukuran cache audit & transaksi lokal mencapai ${(footprint.totalBytes / (1024 * 1024)).toFixed(2)} MiB`,
      detail:
        footprint.corruptKeys.length > 0
          ? `Kunci bermasalah: ${footprint.corruptKeys.join(', ')}.`
          : 'Pengarsipan log lama dan pembersihan entri simulasi membantu menjaga performa browser tetap ringan.',
      impact: 'Cache berlebih berisiko memicu kuota penyimpanan browser penuh.',
      entityLabel: 'Kesehatan Penyimpanan Browser',
      canAutoFix: true,
    });
  }

  const allIssues = [
    ...auditCoverageIssues,
    ...crossModuleAnomalyIssues,
    ...backupReadinessIssues,
    ...storageSyncHealthIssues,
  ];

  const criticalCount = allIssues.filter((i) => i.severity === 'KRITIS').length;
  const fixableCount = allIssues.filter((i) => i.canAutoFix).length;
  const cloudAuditRatioPercent = Math.min(
    100,
    Math.round((centralAuditLogs.length / AUDIT_CLOUD_LIMIT) * 100)
  );

  return {
    auditCoverageIssues,
    crossModuleAnomalyIssues,
    backupReadinessIssues,
    storageSyncHealthIssues,
    allIssues,
    totalIssueCount: allIssues.length,
    criticalCount,
    fixableCount,
    crossModuleAlerts,
    summaryMetrics: {
      totalCentralLogs: centralAuditLogs.length,
      missingCoverageCount: missingTotalCount,
      simulatedLogCount: simulatedLogs.length,
      crossModuleAnomalyCount: crossModuleAlerts.length,
      backupAgeDays,
      lastBackupFormatted: snapshotMeta?.lastExportAtFormatted || 'Belum pernah',
      mutationsSinceBackup,
      cloudAuditRatioPercent,
      orphanOverrideCount: orphanOverrideKeys.length,
    },
  };
}

export function executeOneClickHealAuditCoverageAndCleanup(params: {
  centralAuditLogs?: CentralAuditLogEntry[];
  changeLogs?: IdentitasChangeLog[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  pengeluaranList?: PengeluaranItem[];
  onUpdateCentralAuditLogs?: (updated: CentralAuditLogEntry[]) => void;
  actorName?: string;
} = {}): {
  backfilledCount: number;
  removedSimulatedCount: number;
  finalLogCount: number;
} {
  const sourceLogs = [...(params.centralAuditLogs ?? loadCentralAuditLogs())];
  const changeLogs = params.changeLogs ?? loadRawChangeLogs();
  const salurOrders = params.salurOrders ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const pengeluaranList = params.pengeluaranList ?? [];

  const nonSimulated = sourceLogs.filter((l) => !l.metadata?.isSimulatedAnomaly);
  const removedSimulatedCount = sourceLogs.length - nonSimulated.length;

  const existingPairs = new Set(
    nonSimulated.map(
      (l) => `${String(l.module).toUpperCase()}::${String(l.recordId || '').trim().toLowerCase()}`
    )
  );
  const existingIds = new Set(nonSimulated.map((l) => l.id));

  const appended: CentralAuditLogEntry[] = [];
  const nowIso = new Date().toISOString();
  const nowFmt = formatAuditTimestamp(new Date());

  const pushIfMissing = (
    module: AuditModule,
    rawId: string,
    recordTitle: string,
    actionType: string,
    field: string,
    newValue: string,
    alasan: string,
    ts?: string
  ) => {
    const cleanId = String(rawId || '').trim();
    if (!cleanId) return;
    const pairKey = `${module}::${cleanId.toLowerCase()}`;
    const deterministicId = `audit-cov-${module.toLowerCase()}-${cleanId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
    if (existingPairs.has(pairKey) || existingIds.has(deterministicId)) return;
    existingPairs.add(pairKey);
    existingIds.add(deterministicId);

    appended.push(
      stripUndefinedForFirestore({
        id: deterministicId,
        timestamp: ts || nowFmt,
        isoTimestamp: nowIso,
        module,
        recordId: cleanId,
        recordTitle: recordTitle || cleanId,
        actionType,
        field,
        oldValue: '-',
        newValue,
        alasan,
        author: params.actorName || 'Sinkronisasi Audit Otomatis',
      })
    );
  };

  salurOrders.slice(0, 40).forEach((ord) => {
    if (!isPaidOrDoneOrder(ord.statusBadges, ord.paymentStatus)) return;
    pushIfMissing(
      'S-SALUR',
      ord.orderNumber || ord.id,
      ord.customerId || ord.customerCode || 'Order S-SALUR',
      'Status Bayar',
      'Status Pembayaran Order',
      `${ord.paymentStatus || 'Paid'} · ${ord.totalDana || 'Rp0'}`,
      'Backfill otomatis jejak transaksi S-SALUR lunas',
      ord.date
    );
  });

  donasiOrders.slice(0, 40).forEach((ord) => {
    if (!isPaidOrDoneOrder(ord.statusBadges)) return;
    pushIfMissing(
      'DONASI',
      ord.orderNumber || ord.id,
      `${ord.namaDonatur?.name || ord.customerId} (${ord.keterangan?.title || 'Donasi'})`,
      'Status Bayar',
      'Penerimaan Donasi Lunas',
      ord.totalDana || ord.items?.[0]?.qtyPrice || 'Paid',
      'Backfill otomatis jejak transaksi D-DONASI lunas',
      ord.date
    );
  });

  transaksiAjarList.slice(0, 40).forEach((item) => {
    if (!isPaidOrDoneOrder(item.statusBadges)) return;
    pushIfMissing(
      'AJAR',
      item.orderNumber || item.kodeTransaksi || item.id,
      `${item.customerId || item.recipients?.[0] || 'Peserta'} (${item.eventName || 'A-AJAR'})`,
      'Status Bayar',
      'Pendaftaran & Pembayaran A-AJAR',
      `${item.itemName || 'Program'} · ${item.totalDana || 'Paid'}`,
      'Backfill otomatis jejak transaksi A-AJAR lunas',
      item.date
    );
  });

  pengeluaranList.slice(0, 40).forEach((p) => {
    pushIfMissing(
      'PENGELUARAN',
      p.no || p.id,
      `${p.divisi || 'UMM'} · ${p.keterangan || p.kebutuhan}`,
      'Tambah',
      'Pengeluaran Kas',
      `Rp${Number(p.nominal || 0).toLocaleString('id-ID')}`,
      'Backfill otomatis catatan pengeluaran kas ke Audit Log pusat',
      p.tanggal
    );
  });

  changeLogs.slice(0, 40).forEach((cl) => {
    const detId = `audit-idlog-${cl.id}`;
    if (existingIds.has(detId)) return;
    const alreadyExists = nonSimulated.some(
      (l) =>
        l.module === 'IDENTITAS' &&
        (l.recordId === cl.codeId || l.recordId === cl.identitasId) &&
        l.field === cl.field &&
        l.newValue === cl.newValue
    );
    if (alreadyExists) return;
    existingIds.add(detId);
    appended.push(
      stripUndefinedForFirestore({
        id: detId,
        timestamp: cl.timestamp || nowFmt,
        isoTimestamp: cl.isoTimestamp || nowIso,
        module: 'IDENTITAS',
        recordId: cl.codeId || cl.identitasId,
        recordTitle: cl.namaLengkap || cl.codeId,
        actionType: cl.actionType || 'Ubah',
        field: cl.field || 'Profil Identitas',
        oldValue: cl.oldValue || '-',
        newValue: cl.newValue || '-',
        alasan: cl.alasan || 'Sinkronisasi log perubahan Identitas',
        author: cl.author || params.actorName || 'Admin Identitas',
      })
    );
  });

  const maxSafeAppend = Math.max(0, 460 - nonSimulated.length);
  const safeAppended = appended.slice(0, maxSafeAppend);
  const merged = [...safeAppended, ...nonSimulated].slice(0, AUDIT_CLOUD_LIMIT);

  if (safeAppended.length > 0 || removedSimulatedCount > 0) {
    if (params.onUpdateCentralAuditLogs) {
      params.onUpdateCentralAuditLogs(merged);
    } else {
      saveCentralAuditLogs(merged);
    }

    dispatchAuditEvent({
      module: 'PROYEK',
      actionType: 'Sinkronisasi Cakupan Audit',
      recordId: 'audit-coverage-heal',
      recordTitle: 'Audit Log Terpusat Lintas Modul',
      field: 'cakupan & kebersihan log',
      oldValue: `${removedSimulatedCount} simulasi, ${safeAppended.length} belum tercatat`,
      newValue: `${safeAppended.length} jejak dipulihkan, ${removedSimulatedCount} simulasi dibersihkan`,
      alasan: 'Aksi perbaikan 1-klik Kendali Audit Log Terpusat',
      author: params.actorName || 'Auditor Sistem YPPLN',
    });
    emitAuditBackupGovernanceUpdated();
  }

  return {
    backfilledCount: safeAppended.length,
    removedSimulatedCount,
    finalLogCount: merged.length,
  };
}

export function executeOneClickHealCrossModuleAnomalies(params: {
  centralAuditLogs?: CentralAuditLogEntry[];
  anomalyReport?: AuditAnomalyJobReport;
  onTriggerJobScan?: () => void;
  actorName?: string;
} = {}): {
  dismissedSimFlagsCount: number;
  escalatedCrossAlertsCount: number;
} {
  const logs = params.centralAuditLogs ?? loadCentralAuditLogs();
  const report = params.anomalyReport ?? auditAnomalyWorker.runScan();

  let dismissedSimFlagsCount = 0;
  (report.flags || []).forEach((flag) => {
    const isPureSimulation =
      flag.status !== 'DISMISSED' &&
      (flag.matchingLogs || []).length > 0 &&
      (flag.matchingLogs || []).every((m) => Boolean(m.metadata?.isSimulatedAnomaly));
    if (isPureSimulation) {
      saveAnomalyStatusOverride(
        flag.id,
        'DISMISSED',
        'Ditutup otomatis sebagai data uji coba simulasi.',
        params.actorName || 'Auditor Sistem YPPLN'
      );
      dismissedSimFlagsCount++;
    }
  });

  const crossAlerts = scanCrossModuleAuditAnomalies(logs);
  if (crossAlerts.length > 0) {
    dispatchAuditEvent({
      module: 'PROYEK',
      actionType: 'Eskalasi Anomali Lintas Modul',
      recordId: 'cross-module-anomaly-scan',
      recordTitle: 'Pemindai Anomali Lintas Modul',
      field: 'pola hapus & mutasi nominal',
      oldValue: `${crossAlerts.length} pola terdeteksi`,
      newValue: crossAlerts
        .slice(0, 3)
        .map((a) => `${a.module}:${a.recordKey}`)
        .join(', '),
      alasan: 'Pencatatan resmi hasil pemindaian anomali lintas modul 1-klik',
      author: params.actorName || 'Auditor Sistem YPPLN',
    });
  }

  if (params.onTriggerJobScan) {
    params.onTriggerJobScan();
  } else {
    auditAnomalyWorker.runScan();
  }
  emitAuditBackupGovernanceUpdated();

  return {
    dismissedSimFlagsCount,
    escalatedCrossAlertsCount: crossAlerts.length,
  };
}

export function executeOneClickHealBackupReadiness(params: {
  allData: AllApplicationData;
  actorName?: string;
}): {
  filename: string;
  totalRecords: number;
} {
  const filename = downloadAllDataAsJson(params.allData);
  const totalRecords = params.allData.metadata?.totalRecords || 0;

  dispatchAuditEvent({
    module: 'PROYEK',
    actionType: 'Ekspor Backup',
    recordId: filename,
    recordTitle: 'Snapshot Cadangan Penuh JSON',
    field: 'backupSnapshot',
    oldValue: '-',
    newValue: `${totalRecords} rekaman diekspor`,
    alasan: 'Ekspor snapshot JSON terverifikasi melalui Kendali Backup Data 1-klik',
    author: params.actorName || 'Admin YPPLN',
  });
  emitAuditBackupGovernanceUpdated();

  return {
    filename,
    totalRecords,
  };
}

export function executeOneClickHealStorageAndSyncHealth(params: {
  anomalyReport?: AuditAnomalyJobReport;
  changeLogs?: IdentitasChangeLog[];
  onUpdateChangeLogs?: (updated: IdentitasChangeLog[]) => void;
  actorName?: string;
} = {}): {
  orphansRemovedCount: number;
  changeLogsTrimmedCount: number;
  corruptKeysClearedCount: number;
} {
  const report = params.anomalyReport ?? auditAnomalyWorker.getReport();
  const knownFlagIds = new Set((report.flags || []).map((f) => f.id));

  let orphansRemovedCount = 0;
  try {
    const overrides = loadAnomalyStatusOverrides();
    const cleaned: typeof overrides = {};
    Object.entries(overrides).forEach(([k, v]) => {
      if (knownFlagIds.has(k)) {
        cleaned[k] = v;
      } else {
        orphansRemovedCount++;
      }
    });
    if (orphansRemovedCount > 0 && typeof window !== 'undefined') {
      window.localStorage.setItem(ANOMALY_STATUS_STORAGE_KEY, JSON.stringify(cleaned));
    }
  } catch {
    // Ignore storage cleanup error
  }

  let corruptKeysClearedCount = 0;
  if (typeof window !== 'undefined') {
    MONITORED_STORAGE_KEYS.forEach((key) => {
      try {
        const val = window.localStorage.getItem(key);
        if (!val) return;
        if (val.startsWith('{') || val.startsWith('[')) {
          try {
            JSON.parse(val);
          } catch {
            window.localStorage.removeItem(key);
            corruptKeysClearedCount++;
          }
        }
      } catch {
        // Ignore
      }
    });
  }

  const rawChangeLogs = params.changeLogs ?? loadRawChangeLogs();
  const seenCl = new Set<string>();
  const dedupedChangeLogs: IdentitasChangeLog[] = [];
  rawChangeLogs.forEach((cl) => {
    if (cl && cl.id && !seenCl.has(cl.id)) {
      seenCl.add(cl.id);
      dedupedChangeLogs.push(stripUndefinedForFirestore(cl));
    }
  });

  const finalChangeLogs =
    dedupedChangeLogs.length > CHANGELOG_CLOUD_WARNING
      ? dedupedChangeLogs.slice(0, CHANGELOG_CLOUD_TARGET)
      : dedupedChangeLogs;
  const changeLogsTrimmedCount = Math.max(0, rawChangeLogs.length - finalChangeLogs.length);

  if (changeLogsTrimmedCount > 0) {
    if (params.onUpdateChangeLogs) {
      params.onUpdateChangeLogs(finalChangeLogs);
    } else if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('identitas_change_logs_v1', JSON.stringify(finalChangeLogs));
      } catch {
        // Ignore
      }
    }
  }

  if (orphansRemovedCount + changeLogsTrimmedCount + corruptKeysClearedCount > 0) {
    dispatchAuditEvent({
      module: 'PROYEK',
      actionType: 'Optimasi Cache & Cloud',
      recordId: 'storage-sync-health',
      recordTitle: 'Kesehatan Memori & Kapasitas Cloud',
      field: 'cache & batas dokumen',
      oldValue: `${orphansRemovedCount} override yatim, ${changeLogsTrimmedCount} log duplikat/lebih`,
      newValue: 'Dibersihkan & disesuaikan untuk Firestore',
      alasan: 'Aksi perbaikan 1-klik Kesehatan Penyimpanan & Sinkronisasi Cloud',
      author: params.actorName || 'Auditor Sistem YPPLN',
    });
    emitAuditBackupGovernanceUpdated();
  }

  return {
    orphansRemovedCount,
    changeLogsTrimmedCount,
    corruptKeysClearedCount,
  };
}
