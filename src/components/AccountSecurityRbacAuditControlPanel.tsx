import React, { useMemo, useState, useEffect } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  KeyRound,
  Laptop,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { AccountItem } from '../accountData';
import {
  AppView,
  AuditAnomalyJobReport,
  CentralAuditLogEntry,
  KaryawanItem,
  LoginActivityRecord,
  MergeSessionRecord,
  RbacPolicyConfig,
} from '../types';
import {
  ACCOUNT_SECURITY_AUDIT_UPDATED_EVENT,
  AccountSecurityAuditIssue,
  SecurityAuditPillar,
  buildAccountSecurityRbacAuditDigest,
  executeOneClickHealAccountCredentialsAndHolders,
  executeOneClickHealAuditLogAndAnomalies,
  executeOneClickHealLoginSessions,
  executeOneClickHealRbacCompliance,
} from '../utils/accountSecurityRbacAuditHelper';

export type SecurityControlPanelMode = 'account' | 'rbac_login' | 'audit_log';

interface AccountSecurityRbacAuditControlPanelProps {
  mode: SecurityControlPanelMode;
  initialTab?: SecurityAuditPillar;
  accountList?: AccountItem[];
  karyawanList?: KaryawanItem[];
  rbacConfig?: RbacPolicyConfig | null;
  loginActivityLogs?: LoginActivityRecord[];
  centralAuditLogs?: CentralAuditLogEntry[];
  anomalyReport?: AuditAnomalyJobReport;
  mergeSessionRecords?: MergeSessionRecord[];
  currentSessionId?: string;
  currentActorName?: string;
  canManageSecurity?: boolean;
  onUpdateAccounts?: (updated: AccountItem[]) => void;
  onUpdateKaryawan?: (updated: KaryawanItem[]) => void;
  onUpdateRbacConfig?: (next: RbacPolicyConfig) => void;
  onUpdateLoginActivityLogs?: (updated: LoginActivityRecord[]) => void;
  onUpdateCentralAuditLogs?: (updated: CentralAuditLogEntry[]) => void;
  onTriggerAnomalyScan?: () => void;
  onRevokeSession?: (record: LoginActivityRecord) => void;
  onEditAccount?: (acc: AccountItem) => void;
  onOpenRbacTab?: () => void;
  onOpenLoginActivityTab?: () => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

const PILLAR_LABELS: Record<SecurityAuditPillar, string> = {
  credential: 'Kredensial & PIC',
  rbac: 'RBAC & Divisi',
  session: 'Sesi Login',
  audit: 'Audit & Anomali',
};

const SEVERITY_STYLE: Record<string, string> = {
  CRITICAL: 'text-rose-700 dark:text-rose-300 font-bold',
  HIGH: 'text-amber-700 dark:text-amber-300 font-bold',
  MEDIUM: 'text-sky-700 dark:text-sky-300 font-semibold',
  LOW: 'text-slate-600 dark:text-slate-400 font-medium',
};

export const AccountSecurityRbacAuditControlPanel: React.FC<
  AccountSecurityRbacAuditControlPanelProps
> = ({
  mode,
  initialTab,
  accountList = [],
  karyawanList = [],
  rbacConfig,
  loginActivityLogs = [],
  centralAuditLogs = [],
  anomalyReport,
  mergeSessionRecords = [],
  currentSessionId = '',
  currentActorName = 'Super Admin Keamanan',
  canManageSecurity = true,
  onUpdateAccounts,
  onUpdateKaryawan,
  onUpdateRbacConfig,
  onUpdateLoginActivityLogs,
  onUpdateCentralAuditLogs,
  onTriggerAnomalyScan,
  onRevokeSession,
  onEditAccount,
  onOpenRbacTab,
  onOpenLoginActivityTab,
  onNavigateView,
  onShowToast,
}) => {
  const defaultTab: SecurityAuditPillar =
    initialTab ||
    (mode === 'account' ? 'credential' : mode === 'rbac_login' ? 'rbac' : 'audit');

  const [activeTab, setActiveTab] = useState<SecurityAuditPillar>(defaultTab);
  const [isExpanded, setIsExpanded] = useState<boolean>(mode === 'rbac_login');
  const [searchQuery, setSearchQuery] = useState('');
  const [syncTick, setSyncTick] = useState(0);
  const [isHealing, setIsHealing] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    const handleUpdated = () => setSyncTick((t) => t + 1);
    window.addEventListener(ACCOUNT_SECURITY_AUDIT_UPDATED_EVENT, handleUpdated);
    return () =>
      window.removeEventListener(ACCOUNT_SECURITY_AUDIT_UPDATED_EVENT, handleUpdated);
  }, []);

  const digest = useMemo(
    () =>
      buildAccountSecurityRbacAuditDigest({
        accountList,
        karyawanList,
        rbacConfig,
        loginActivityLogs,
        centralAuditLogs,
        mergeSessionRecords,
        anomalyReport,
        currentSessionId,
      }),
    [
      accountList,
      karyawanList,
      rbacConfig,
      loginActivityLogs,
      centralAuditLogs,
      mergeSessionRecords,
      anomalyReport,
      currentSessionId,
      syncTick,
    ]
  );

  const tabIssues = useMemo(() => {
    switch (activeTab) {
      case 'credential':
        return digest.credentialIssues;
      case 'rbac':
        return digest.rbacIssues;
      case 'session':
        return digest.sessionIssues;
      case 'audit':
        return digest.auditIssues;
    }
  }, [activeTab, digest]);

  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return tabIssues;
    return tabIssues.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.targetLabel.toLowerCase().includes(q) ||
        (i.divisionCode || '').toLowerCase().includes(q)
    );
  }, [tabIssues, searchQuery]);

  const handleFixPillar = async (
    pillar: SecurityAuditPillar,
    targetIssues: AccountSecurityAuditIssue[]
  ) => {
    if (!canManageSecurity) {
      onShowToast?.('Akses terbatas: hanya Super Admin / pengelola keamanan yang dapat menjalankan perbaikan.');
      return;
    }
    setIsHealing(true);
    try {
      if (pillar === 'credential') {
        const res = await executeOneClickHealAccountCredentialsAndHolders({
          issues: targetIssues,
          accountList,
          karyawanList,
          onUpdateAccounts,
          onUpdateKaryawan,
          actorName: currentActorName,
        });
        onShowToast?.(
          `Kredensial diperbaiki: ${res.rotatedServicePasswords} sandi layanan dirotasi, ${res.memberPasswordsHashed} password di-hash, ${res.reassignedHolders} PIC dialihkan.`
        );
      } else if (pillar === 'rbac') {
        const res = executeOneClickHealRbacCompliance({
          issues: targetIssues,
          rbacConfig,
          karyawanList,
          accountList,
          onUpdateRbacConfig,
          onUpdateKaryawan,
          actorName: currentActorName,
        });
        onShowToast?.(
          `RBAC diselaraskan: ${res.divisionsRegistered} divisi didaftarkan, ${res.memberRolesAssigned} role eksplisit, ${res.riskyOverridesStripped} override dicabut.`
        );
      } else if (pillar === 'session') {
        const res = executeOneClickHealLoginSessions({
          issues: targetIssues,
          loginActivityLogs,
          karyawanList,
          currentSessionId,
          onUpdateLoginActivityLogs,
          actorName: currentActorName,
        });
        onShowToast?.(
          `Sesi login dirapikan: ${res.inactiveSessionsRevoked} nonaktif, ${res.staleSessionsRevoked} usang, ${res.duplicateSessionsRevoked} duplikat diputus.`
        );
      } else {
        const res = executeOneClickHealAuditLogAndAnomalies({
          issues: targetIssues,
          centralAuditLogs,
          mergeSessionRecords,
          anomalyReport,
          onUpdateCentralAuditLogs,
          onTriggerAnomalyScan,
          actorName: currentActorName,
        });
        onShowToast?.(
          `Audit & anomali diperbaiki: ${res.mergeLogsBackfilled} merge backfill, ${res.anomaliesAutoMarked} anomali ditandai, scan ulang selesai.`
        );
      }
      setSyncTick((t) => t + 1);
    } finally {
      setIsHealing(false);
    }
  };

  const handleHealAll = async () => {
    if (!canManageSecurity) {
      onShowToast?.('Akses terbatas: hanya Super Admin / pengelola keamanan yang dapat memperbaiki semua temuan.');
      return;
    }
    setIsHealing(true);
    try {
      const r1 = await executeOneClickHealAccountCredentialsAndHolders({
        issues: digest.credentialIssues,
        accountList,
        karyawanList,
        onUpdateAccounts,
        onUpdateKaryawan,
        actorName: currentActorName,
      });
      const r2 = executeOneClickHealRbacCompliance({
        issues: digest.rbacIssues,
        rbacConfig,
        karyawanList,
        accountList,
        onUpdateRbacConfig,
        onUpdateKaryawan,
        actorName: currentActorName,
      });
      const r3 = executeOneClickHealLoginSessions({
        issues: digest.sessionIssues,
        loginActivityLogs,
        karyawanList,
        currentSessionId,
        onUpdateLoginActivityLogs,
        actorName: currentActorName,
      });
      const r4 = executeOneClickHealAuditLogAndAnomalies({
        issues: digest.auditIssues,
        centralAuditLogs,
        mergeSessionRecords,
        anomalyReport,
        onUpdateCentralAuditLogs,
        onTriggerAnomalyScan,
        actorName: currentActorName,
      });
      setSyncTick((t) => t + 1);
      const total =
        r1.rotatedServicePasswords +
        r1.memberPasswordsHashed +
        r1.reassignedHolders +
        r1.terminatedMembersLocked +
        r1.loginsNormalized +
        r1.inactiveReasonFilled +
        r1.linksUpgraded +
        r2.divisionsRegistered +
        r2.memberRolesAssigned +
        r2.riskyOverridesStripped +
        r3.inactiveSessionsRevoked +
        r3.staleSessionsRevoked +
        r3.duplicateSessionsRevoked +
        r3.metadataSyncedCount +
        r4.mergeLogsBackfilled +
        r4.duplicatesRemoved +
        r4.malformedNormalized +
        r4.capacityTrimmed +
        r4.anomaliesAutoMarked;
      onShowToast?.(
        total > 0
          ? `Kendali keamanan selesai: ${total} item keamanan, RBAC, sesi, dan audit diperbaiki 1-klik.`
          : 'Semua 4 pilar keamanan sudah dalam kondisi bersih.'
      );
    } finally {
      setIsHealing(false);
    }
  };

  const titleText =
    mode === 'account'
      ? 'Kendali Keamanan Kredensial & Pemegang Akun Layanan'
      : mode === 'rbac_login'
        ? 'Kendali Terpadu RBAC, Aktivitas Login & Keamanan Akun'
        : 'Kendali Integritas Audit Log & Anomali Keamanan';

  const currentTabFixable = tabIssues.filter((i) => i.canAutoFix).length;

  return (
    <section
      aria-label={titleText}
      className="mb-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-2xs overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              digest.totalIssueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/60 text-[#05828e] dark:text-teal-400'
            }`}
          >
            {digest.totalIssueCount > 0 ? (
              <ShieldAlert className="w-4.5 h-4.5" />
            ) : (
              <ShieldCheck className="w-4.5 h-4.5" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white tracking-tight">
              {titleText}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {digest.pillar1IssueCount} kredensial
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {digest.pillar2IssueCount} RBAC
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {digest.pillar3IssueCount} sesi login
              </span>
              <span>·</span>
              <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                {digest.pillar4IssueCount} audit &amp; anomali
              </span>
              {digest.criticalCount > 0 && (
                <>
                  <span>·</span>
                  <span className="font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
                    {digest.criticalCount} kritis
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {digest.autoFixableCount > 0 && canManageSecurity && (
            <button
              type="button"
              disabled={isHealing}
              onClick={handleHealAll}
              className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Perbaiki Semua ({digest.autoFixableCount})</span>
            </button>
          )}

          {mode !== 'account' && onNavigateView && (
            <button
              type="button"
              onClick={() => onNavigateView('listAccount')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              List Account
            </button>
          )}

          {mode !== 'rbac_login' && onNavigateView && (
            <button
              type="button"
              onClick={() => onNavigateView('karyawan')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              RBAC &amp; Login
            </button>
          )}

          {mode !== 'audit_log' && onNavigateView && (
            <button
              type="button"
              onClick={() => onNavigateView('auditLog')}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Audit Log
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{isExpanded ? 'Tutup Rincian' : 'Buka Kendali'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { id: 'credential', count: digest.pillar1IssueCount, icon: KeyRound },
                  { id: 'rbac', count: digest.pillar2IssueCount, icon: UserCheck },
                  { id: 'session', count: digest.pillar3IssueCount, icon: Laptop },
                  { id: 'audit', count: digest.pillar4IssueCount, icon: History },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{PILLAR_LABELS[tab.id]}</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari temuan keamanan..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#05828e]/20 focus:border-[#05828e] w-48 sm:w-56"
                />
              </div>

              {currentTabFixable > 0 && canManageSecurity && (
                <button
                  type="button"
                  disabled={isHealing}
                  onClick={() => handleFixPillar(activeTab, tabIssues)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>
                    Perbaiki {PILLAR_LABELS[activeTab]} ({currentTabFixable})
                  </span>
                </button>
              )}
            </div>
          </div>

          {filteredIssues.length === 0 ? (
            <div className="py-6 px-4 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 flex items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-600 shrink-0" />
              <span>
                Tidak ada hambatan terbuka pada pilar{' '}
                <strong className="text-slate-800 dark:text-white">
                  {PILLAR_LABELS[activeTab]}
                </strong>
                . Seluruh parameter mematuhi standar keamanan operasional.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
              {filteredIssues.slice(0, 20).map((issue) => {
                const matchedAcc =
                  issue.targetType === 'account'
                    ? accountList.find((a) => a.id === issue.targetId)
                    : undefined;
                const matchedSess =
                  issue.targetType === 'session'
                    ? loginActivityLogs.find((s) => s.id === issue.targetId)
                    : undefined;

                return (
                  <div
                    key={issue.id}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className={SEVERITY_STYLE[issue.severity] || 'text-slate-600'}>
                          {issue.severity}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600">·</span>
                        <span className="font-bold text-slate-900 dark:text-white">
                          {issue.title}
                        </span>
                        {issue.divisionCode && (
                          <>
                            <span className="text-slate-300 dark:text-slate-600">·</span>
                            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {issue.divisionCode}
                            </span>
                          </>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {issue.description}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Saran: {issue.recommendation}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {issue.canAutoFix && canManageSecurity && (
                        <button
                          type="button"
                          disabled={isHealing}
                          onClick={() => handleFixPillar(issue.pillar, [issue])}
                          className="px-2.5 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Perbaiki 1-Klik
                        </button>
                      )}

                      {matchedAcc && onEditAccount && (
                        <button
                          type="button"
                          onClick={() => onEditAccount(matchedAcc)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Edit Akun
                        </button>
                      )}

                      {matchedSess &&
                        matchedSess.status === 'active' &&
                        onRevokeSession &&
                        canManageSecurity && (
                          <button
                            type="button"
                            onClick={() => onRevokeSession(matchedSess)}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Putus Sesi
                          </button>
                        )}

                      {issue.pillar === 'rbac' && onOpenRbacTab && (
                        <button
                          type="button"
                          onClick={onOpenRbacTab}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Buka Hak Akses
                        </button>
                      )}

                      {issue.pillar === 'session' && onOpenLoginActivityTab && (
                        <button
                          type="button"
                          onClick={onOpenLoginActivityTab}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Tab Aktivitas
                        </button>
                      )}

                      {issue.pillar === 'audit' && onTriggerAnomalyScan && (
                        <button
                          type="button"
                          onClick={onTriggerAnomalyScan}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#05828e] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                        >
                          Pindai Ulang
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            <span>
              Akun layanan aktif: {digest.stats.activeServiceAccounts}/{digest.stats.totalServiceAccounts} · Anggota hash SHA-256: {digest.stats.hashedMemberCount}/{digest.stats.totalMembers}
            </span>
            <span>
              Sesi aktif: {digest.stats.activeSessionsCount} · Anomali aktif: {digest.stats.unresolvedAnomaliesCount} · Entri audit: {digest.stats.totalAuditLogsCount}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
