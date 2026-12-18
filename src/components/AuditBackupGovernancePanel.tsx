import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  DatabaseBackup,
  HardDrive,
  History,
  Radar,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import {
  AppView,
  AuditAnomalyJobReport,
  CentralAuditLogEntry,
  IdentitasChangeLog,
  MutasiItem,
  PengeluaranItem,
  ProjectItem,
} from '../types';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { AllApplicationData } from '../utils/exportAllDataHelper';
import {
  AUDIT_BACKUP_GOVERNANCE_UPDATED_EVENT,
  AuditBackupGovernanceIssue,
  AuditBackupPillar,
  buildAuditBackupGovernanceDigest,
  executeOneClickHealAuditCoverageAndCleanup,
  executeOneClickHealBackupReadiness,
  executeOneClickHealCrossModuleAnomalies,
  executeOneClickHealStorageAndSyncHealth,
} from '../utils/auditBackupGovernanceHelper';

export type AuditBackupGovernancePanelMode =
  | 'audit_log'
  | 'backup_modal'
  | 'notification_drawer';

interface AuditBackupGovernancePanelProps {
  mode: AuditBackupGovernancePanelMode;
  centralAuditLogs?: CentralAuditLogEntry[];
  anomalyReport?: AuditAnomalyJobReport;
  changeLogs?: IdentitasChangeLog[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  pengeluaranList?: PengeluaranItem[];
  mutasiItems?: MutasiItem[];
  projects?: ProjectItem[];
  allData?: AllApplicationData;
  currentAdminName?: string;
  onUpdateCentralAuditLogs?: (updated: CentralAuditLogEntry[]) => void;
  onUpdateChangeLogs?: (updated: IdentitasChangeLog[]) => void;
  onTriggerAnomalyScan?: () => void;
  onNavigateView?: (view: AppView) => void;
  onOpenBackupModal?: () => void;
  onShowToast?: (msg: string) => void;
}

const PILLAR_LABELS: Record<AuditBackupPillar, string> = {
  audit_coverage: 'Cakupan Jejak Audit & Kebersihan Log',
  anomaly_lintas_modul: 'Deteksi Anomali Lintas Modul',
  backup_readiness: 'Kesiapan Snapshot Cadangan',
  storage_sync_health: 'Kesehatan Cache & Sinkronisasi Cloud',
};

export const AuditBackupGovernancePanel: React.FC<
  AuditBackupGovernancePanelProps
> = ({
  mode,
  centralAuditLogs,
  anomalyReport,
  changeLogs,
  salurOrders,
  donasiOrders,
  transaksiAjarList,
  pengeluaranList,
  mutasiItems,
  projects,
  allData,
  currentAdminName = 'Admin YPPLN',
  onUpdateCentralAuditLogs,
  onUpdateChangeLogs,
  onTriggerAnomalyScan,
  onNavigateView,
  onOpenBackupModal,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [activePillar, setActivePillar] = useState<'all' | AuditBackupPillar>('all');

  useEffect(() => {
    const refresh = () => setSyncTick((t) => t + 1);
    window.addEventListener(AUDIT_BACKUP_GOVERNANCE_UPDATED_EVENT, refresh);
    window.addEventListener('yppln_backup_snapshot_recorded', refresh);
    window.addEventListener('yppln_audit_anomalies_updated', refresh);
    window.addEventListener('app:audit-log', refresh);
    return () => {
      window.removeEventListener(AUDIT_BACKUP_GOVERNANCE_UPDATED_EVENT, refresh);
      window.removeEventListener('yppln_backup_snapshot_recorded', refresh);
      window.removeEventListener('yppln_audit_anomalies_updated', refresh);
      window.removeEventListener('app:audit-log', refresh);
    };
  }, []);

  const digest = useMemo(
    () =>
      buildAuditBackupGovernanceDigest({
        centralAuditLogs,
        anomalyReport,
        changeLogs,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        pengeluaranList,
        mutasiItems,
        projects,
        allDataTotalRecords: allData?.metadata?.totalRecords,
      }),
    [
      centralAuditLogs,
      anomalyReport,
      changeLogs,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      pengeluaranList,
      mutasiItems,
      projects,
      allData?.metadata?.totalRecords,
      syncTick,
    ]
  );

  const visibleIssues = useMemo<AuditBackupGovernanceIssue[]>(() => {
    if (activePillar === 'audit_coverage') return digest.auditCoverageIssues;
    if (activePillar === 'anomaly_lintas_modul') return digest.crossModuleAnomalyIssues;
    if (activePillar === 'backup_readiness') return digest.backupReadinessIssues;
    if (activePillar === 'storage_sync_health') return digest.storageSyncHealthIssues;
    return digest.allIssues;
  }, [activePillar, digest]);

  const handleHealPillar = (pillar: AuditBackupPillar) => {
    if (pillar === 'audit_coverage') {
      const res = executeOneClickHealAuditCoverageAndCleanup({
        centralAuditLogs,
        changeLogs,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        pengeluaranList,
        onUpdateCentralAuditLogs,
        actorName: currentAdminName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Cakupan Audit disinkronkan: ${res.backfilledCount} jejak transaksi ditambahkan & ${res.removedSimulatedCount} log uji coba dibersihkan.`
      );
      return;
    }

    if (pillar === 'anomaly_lintas_modul') {
      const res = executeOneClickHealCrossModuleAnomalies({
        centralAuditLogs,
        anomalyReport,
        onTriggerJobScan: onTriggerAnomalyScan,
        actorName: currentAdminName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Pemindaian Anomali Lintas Modul selesai: ${res.dismissedSimFlagsCount} flag simulasi ditutup & ${res.escalatedCrossAlertsCount} pola dievaluasi.`
      );
      return;
    }

    if (pillar === 'backup_readiness') {
      if (allData) {
        const res = executeOneClickHealBackupReadiness({
          allData,
          actorName: currentAdminName,
        });
        setSyncTick((t) => t + 1);
        onShowToast?.(
          `Snapshot cadangan JSON (${res.totalRecords} rekaman) berhasil diunduh: ${res.filename}.`
        );
      } else if (onOpenBackupModal) {
        onOpenBackupModal();
      }
      return;
    }

    const res = executeOneClickHealStorageAndSyncHealth({
      anomalyReport,
      changeLogs,
      onUpdateChangeLogs,
      actorName: currentAdminName,
    });
    setSyncTick((t) => t + 1);
    onShowToast?.(
      `Cache & Cloud dioptimalkan: ${res.orphansRemovedCount} residu status & ${res.changeLogsTrimmedCount} log berlebih dirapikan.`
    );
  };

  if (mode === 'notification_drawer') {
    return (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 p-3.5 space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                digest.criticalCount > 0
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                  : digest.totalIssueCount > 0
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
              }`}
            >
              <DatabaseBackup className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                Audit Log Terpusat, Anomali &amp; Backup
              </h4>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {digest.totalIssueCount} temuan · {digest.criticalCount} kritis · Backup:{' '}
                {digest.summaryMetrics.lastBackupFormatted}
              </p>
            </div>
          </div>

          {onNavigateView && (
            <button
              type="button"
              onClick={() => onNavigateView('auditLog')}
              className="text-[11px] font-semibold text-[#05828e] hover:underline inline-flex items-center gap-0.5 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <span>Buka Audit</span>
              <ArrowUpRight className="w-3 h-3" />
            </button>
          )}
        </div>

        {digest.allIssues.length > 0 ? (
          <div className="space-y-1.5">
            {digest.allIssues.slice(0, 3).map((issue) => (
              <div
                key={issue.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-950 px-2.5 py-2"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[10px] font-bold font-mono uppercase ${
                        issue.severity === 'KRITIS'
                          ? 'text-rose-600 dark:text-rose-400'
                          : issue.severity === 'PERINGATAN'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-sky-600 dark:text-sky-400'
                      }`}
                    >
                      {issue.severity}
                    </span>
                    <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                      {issue.title}
                    </span>
                  </div>
                </div>
                {issue.canAutoFix && (
                  <button
                    type="button"
                    onClick={() => handleHealPillar(issue.pillar)}
                    className="px-2 py-1 rounded bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-semibold shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    Perbaiki
                  </button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>Cakupan audit, anomali lintas modul, dan cadangan snapshot siap.</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <section
      aria-label="Kendali Terpadu Audit Log Terpusat, Anomali & Backup Data"
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 space-y-4"
    >
      {/* Header & Quick Action Strip */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
              digest.criticalCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800'
                : digest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800'
                : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800'
            }`}
          >
            {digest.criticalCount > 0 ? (
              <ShieldAlert className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {mode === 'backup_modal'
                  ? 'Kendali Kesiapan Backup, Integritas Kunci & Sinkronisasi Audit'
                  : 'Kendali Terpadu Cakupan Audit, Anomali Lintas Modul & Snapshot Backup'}
              </h3>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                •{' '}
                {digest.totalIssueCount > 0
                  ? `${digest.totalIssueCount} temuan (${digest.criticalCount} kritis)`
                  : 'Seluruh 4 pilar audit & backup dalam kondisi prima'}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Deteksi dini kesenjangan jejak transaksi keuangan/pengeluaran, pola anomali non-Identitas, usia snapshot cadangan, dan kapasitas cache/cloud.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {digest.auditCoverageIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => handleHealPillar('audit_coverage')}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5" />
              <span>Sinkronkan Jejak &amp; Bersihkan Uji Coba</span>
            </button>
          )}

          {digest.crossModuleAnomalyIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => handleHealPillar('anomaly_lintas_modul')}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Radar className="w-3.5 h-3.5" />
              <span>Pindai Anomali Lintas Modul</span>
            </button>
          )}

          {digest.backupReadinessIssues.some((i) => i.canAutoFix) &&
            (allData || onOpenBackupModal) && (
              <button
                type="button"
                onClick={() => handleHealPillar('backup_readiness')}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <DatabaseBackup className="w-3.5 h-3.5" />
                <span>{allData ? 'Unduh Snapshot JSON' : 'Buka Menu Backup'}</span>
              </button>
            )}

          {digest.storageSyncHealthIssues.some((i) => i.canAutoFix) && (
            <button
              type="button"
              onClick={() => handleHealPillar('storage_sync_health')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Optimalkan Cache &amp; Cloud</span>
            </button>
          )}

          {mode === 'audit_log' && onOpenBackupModal && (
            <button
              type="button"
              onClick={onOpenBackupModal}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Backup &amp; Restore</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSyncTick((t) => t + 1)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Segarkan pemindaian kendali audit & backup"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* 4 Telemetry Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Celah Jejak Transaksi
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span className="text-base font-bold text-slate-900 dark:text-slate-100">
              {digest.summaryMetrics.missingCoverageCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {digest.summaryMetrics.simulatedLogCount} simulasi
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Anomali Lintas Modul
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span className="text-base font-bold text-slate-900 dark:text-slate-100">
              {digest.summaryMetrics.crossModuleAnomalyCount}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              hapus &amp; nominal
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Snapshot Backup Terakhir
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
              {digest.summaryMetrics.lastBackupFormatted}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              ±{digest.summaryMetrics.mutationsSinceBackup} mutasi
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Kapasitas Cloud Log
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2 font-mono tabular-nums">
            <span className="text-base font-bold text-slate-900 dark:text-slate-100">
              {digest.summaryMetrics.totalCentralLogs}/500
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {digest.summaryMetrics.orphanOverrideCount} residu
            </span>
          </div>
        </div>
      </div>

      {/* Pillar Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActivePillar('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
            activePillar === 'all'
              ? 'bg-[#05828e] text-white border-[#05828e]'
              : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#05828e]'
          }`}
        >
          Semua Pilar ({digest.totalIssueCount})
        </button>
        {(
          [
            ['audit_coverage', digest.auditCoverageIssues.length],
            ['anomaly_lintas_modul', digest.crossModuleAnomalyIssues.length],
            ['backup_readiness', digest.backupReadinessIssues.length],
            ['storage_sync_health', digest.storageSyncHealthIssues.length],
          ] as Array<[AuditBackupPillar, number]>
        ).map(([pillarKey, count]) => (
          <button
            key={pillarKey}
            type="button"
            onClick={() => setActivePillar(pillarKey)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
              activePillar === pillarKey
                ? 'bg-[#05828e] text-white border-[#05828e]'
                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-[#05828e]'
            }`}
          >
            {PILLAR_LABELS[pillarKey]} ({count})
          </button>
        ))}
      </div>

      {/* Issue Rows */}
      {visibleIssues.length > 0 ? (
        <div className="space-y-2">
          {visibleIssues.map((issue) => (
            <div
              key={issue.id}
              className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 text-[11px] font-bold font-mono uppercase ${
                      issue.severity === 'KRITIS'
                        ? 'text-rose-600 dark:text-rose-400'
                        : issue.severity === 'PERINGATAN'
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-sky-600 dark:text-sky-400'
                    }`}
                  >
                    <AlertTriangle className="w-3 h-3" />
                    {issue.severity}
                  </span>
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">
                    {issue.entityLabel}
                  </span>
                </div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {issue.title}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {issue.detail}{' '}
                  <span className="text-slate-500 dark:text-slate-500">
                    Dampak: {issue.impact}
                  </span>
                </p>
              </div>

              {issue.canAutoFix && (
                <button
                  type="button"
                  onClick={() => handleHealPillar(issue.pillar)}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Perbaiki 1-Klik</span>
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 px-4 py-3 flex items-center gap-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>
            Tidak ada hambatan pada pilar terpilih. Jejak audit lintas modul, deteksi anomali, dan kesiapan snapshot dalam kondisi aman.
          </span>
        </div>
      )}

      {/* Cross-Module Anomaly Sub-Table if detected */}
      {digest.crossModuleAlerts.length > 0 &&
        (activePillar === 'all' || activePillar === 'anomaly_lintas_modul') && (
          <div className="rounded-xl border border-rose-200/80 dark:border-rose-900/60 bg-rose-50/30 dark:bg-rose-950/20 p-3.5 space-y-2">
            <div className="text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <Radar className="w-3.5 h-3.5" />
              <span>Rincian Anomali Lintas Modul Terdeteksi ({digest.crossModuleAlerts.length})</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {digest.crossModuleAlerts.slice(0, 4).map((al) => (
                <div
                  key={al.id}
                  className="rounded-lg border border-rose-200/70 dark:border-rose-800/60 bg-white dark:bg-slate-900 px-3 py-2 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2 font-mono tabular-nums">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {al.module} · {al.recordKey}
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        al.severity === 'KRITIS'
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {al.eventCount}x / {al.windowLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    {al.reason}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
    </section>
  );
};
