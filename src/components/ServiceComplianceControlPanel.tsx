import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Link2,
  MessageSquareWarning,
  Search,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  AppView,
  ComplaintItem,
  DharmaPatronRutinItem,
  OrganisasiItem,
  ProjectItem,
} from '../types';
import { IdentitasItem } from '../identitasData';
import { QuickReplyItem } from '../quickReplyData';
import { FaqItem, TentangFaqItem } from '../faqData';
import { DonasiOrder } from '../donasiData';
import { SalurOrder } from '../salurData';
import {
  SERVICE_COMPLIANCE_UPDATED_EVENT,
  ServiceComplianceAuditDigest,
  buildServiceComplianceAuditDigest,
  executeOneClickCleanPlaceholderComplaints,
  executeOneClickCreateStandardQuickReplies,
  executeOneClickDeactivateBlacklistPatrons,
  executeOneClickEscalateOpenComplaints,
  executeOneClickFillBlacklistDefaultNotes,
  executeOneClickGenerateProjectFaqs,
  executeOneClickLinkComplaintIdentitas,
  executeOneClickNormalizeQuickReplyCommands,
  executeOneClickSyncTentangFaqCategories,
} from '../utils/serviceComplianceAuditHelper';

export type ServiceControlMode =
  | 'complaint'
  | 'quick_reply'
  | 'list_faq'
  | 'list_blacklist';

interface ServiceComplianceControlPanelProps {
  mode: ServiceControlMode;
  complaints?: ComplaintItem[];
  quickReplyList?: QuickReplyItem[];
  faqList?: FaqItem[];
  tentangFaqList?: TentangFaqItem[];
  projects?: ProjectItem[];
  identitasList?: IdentitasItem[];
  organisasiList?: OrganisasiItem[];
  dharmaPatronList?: DharmaPatronRutinItem[];
  donasiOrders?: DonasiOrder[];
  salurOrders?: SalurOrder[];
  currentActorName?: string;
  onBulkSaveComplaints?: (updated: ComplaintItem[]) => void;
  onBulkSaveQuickReplies?: (updated: QuickReplyItem[]) => void;
  onBulkSaveFaqList?: (updated: FaqItem[]) => void;
  onBulkSaveTentangFaqList?: (updated: TentangFaqItem[]) => void;
  onBulkSaveDharmaPatron?: (updated: DharmaPatronRutinItem[]) => void;
  onBulkSaveIdentitas?: (updated: IdentitasItem[]) => void;
  onBulkSaveOrganisasi?: (updated: OrganisasiItem[]) => void;
  onManageTentangClick?: () => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

export const ServiceComplianceControlPanel: React.FC<
  ServiceComplianceControlPanelProps
> = ({
  mode,
  complaints = [],
  quickReplyList = [],
  faqList = [],
  tentangFaqList = [],
  projects = [],
  identitasList = [],
  organisasiList = [],
  dharmaPatronList = [],
  donasiOrders = [],
  salurOrders = [],
  currentActorName = 'Admin Layanan',
  onBulkSaveComplaints,
  onBulkSaveQuickReplies,
  onBulkSaveFaqList,
  onBulkSaveTentangFaqList,
  onBulkSaveDharmaPatron,
  onBulkSaveIdentitas,
  onBulkSaveOrganisasi,
  onManageTentangClick,
  onNavigateView,
  onShowToast,
}) => {
  const [syncTick, setSyncTick] = useState(0);
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const bump = () => setSyncTick((t) => t + 1);
    window.addEventListener(SERVICE_COMPLIANCE_UPDATED_EVENT, bump);
    return () => window.removeEventListener(SERVICE_COMPLIANCE_UPDATED_EVENT, bump);
  }, []);

  const digest: ServiceComplianceAuditDigest = useMemo(
    () =>
      buildServiceComplianceAuditDigest({
        complaints,
        quickReplyList,
        faqList,
        tentangFaqList,
        projects,
        identitasList,
        organisasiList,
        dharmaPatronList,
        donasiOrders,
        salurOrders,
      }),
    [
      complaints,
      quickReplyList,
      faqList,
      tentangFaqList,
      projects,
      identitasList,
      organisasiList,
      dharmaPatronList,
      donasiOrders,
      salurOrders,
      syncTick,
    ]
  );

  const modeMeta = useMemo(() => {
    switch (mode) {
      case 'complaint': {
        const issueCount =
          digest.openComplaintCount +
          digest.placeholderComplaintCount +
          digest.unlinkedIdentitasLinkableCount +
          digest.blacklistComplaintCount;
        return {
          title: 'Deteksi Dini Layanan Komplain & Tindak Lanjut CS',
          subtitle:
            issueCount > 0
              ? `${digest.openComplaintCount} open · ${digest.placeholderComplaintCount} catatan placeholder · ${digest.unlinkedIdentitasLinkableCount} belum tertaut identitas · ${digest.blacklistComplaintCount} kontak blacklist`
              : 'Seluruh komplain terverifikasi, tertaut profil, dan catatan tindak lanjut rapi',
          issueCount,
          icon: MessageSquareWarning,
        };
      }
      case 'quick_reply': {
        const issueCount =
          digest.uncoveredQuickReplyTopicCount +
          digest.missingSlashCount +
          digest.duplicateCommandCount;
        return {
          title: 'Audit Cakupan & Standarisasi Quick Reply CS',
          subtitle:
            issueCount > 0
              ? `${digest.uncoveredQuickReplyTopicCount} topik belum punya template · ${digest.missingSlashCount} tanpa awalan / · ${digest.duplicateCommandCount} duplikat command`
              : 'Seluruh topik utama layanan telah memiliki perintah Quick Reply yang standar',
          issueCount,
          icon: Zap,
        };
      }
      case 'list_faq': {
        const issueCount =
          digest.activeProjectsMissingFaqCount + digest.unregisteredTentangCount;
        return {
          title: 'Audit Kesiapan Knowledge Base FAQ & Proyek SAPA',
          subtitle:
            issueCount > 0
              ? `${digest.activeProjectsMissingFaqCount} proyek SAPA aktif tanpa FAQ · ${digest.unregisteredTentangCount} kategori belum di master · ${digest.completedProjectFaqCount} FAQ proyek selesai`
              : 'Seluruh proyek SAPA berjalan sudah memiliki FAQ dan kategori master tersinkron',
          issueCount,
          icon: BookOpen,
        };
      }
      case 'list_blacklist': {
        const issueCount =
          digest.blacklistPatronConflictCount +
          digest.blacklistOpenOrderConflictCount +
          digest.blacklistMissingNoteCount;
        return {
          title: 'Audit Risiko & Kepatuhan List Blacklist Lintas Modul',
          subtitle:
            issueCount > 0
              ? `${digest.blacklistPatronConflictCount} patron rutin masih aktif · ${digest.blacklistOpenOrderConflictCount} order terbuka · ${digest.blacklistMissingNoteCount} belum punya alasan catatan`
              : 'Tidak ada konflik transaksi atau Dharma Patron aktif pada kontak Blacklist',
          issueCount,
          icon: ShieldAlert,
        };
      }
    }
  }, [mode, digest]);

  const Icon = modeMeta.icon;
  const q = searchQuery.trim().toLowerCase();

  return (
    <section
      aria-label={modeMeta.title}
      className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
              modeMeta.issueCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800/70 text-amber-600 dark:text-amber-400'
                : 'bg-teal-50 dark:bg-teal-950/50 border-teal-200 dark:border-teal-800/70 text-[#05828e] dark:text-teal-400'
            }`}
          >
            <Icon className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {modeMeta.title}
              </h3>
              {modeMeta.issueCount > 0 ? (
                <span className="font-mono text-[11px] font-bold tabular-nums px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300">
                  {modeMeta.issueCount} temuan
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Terkendali</span>
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {modeMeta.subtitle}
            </p>
          </div>
        </div>

        {/* Mode-specific 1-Click Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {mode === 'complaint' && (
            <>
              {digest.openComplaintCount > 0 && onBulkSaveComplaints && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickEscalateOpenComplaints(
                      complaints,
                      currentActorName,
                      onBulkSaveComplaints
                    );
                    onShowToast?.(
                      `${res.updatedCount} komplain Open dinaikkan ke Diproses.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Proses Komplain Open ({digest.openComplaintCount})</span>
                </button>
              )}
              {digest.placeholderComplaintCount > 0 && onBulkSaveComplaints && (
                <button
                  type="button"
                  onClick={() => {
                    const res = executeOneClickCleanPlaceholderComplaints(
                      complaints,
                      currentActorName,
                      onBulkSaveComplaints
                    );
                    onShowToast?.(
                      `${res.cleanedCount} catatan komplain placeholder dirapikan.`
                    );
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Rapikan Placeholder ({digest.placeholderComplaintCount})</span>
                </button>
              )}
              {digest.unlinkedIdentitasLinkableCount > 0 &&
                onBulkSaveComplaints && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickLinkComplaintIdentitas(
                        complaints,
                        identitasList,
                        currentActorName,
                        onBulkSaveComplaints
                      );
                      onShowToast?.(
                        `${res.linkedCount} komplain ditautkan ke profil Identitas.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg border border-[#05828e] text-[#05828e] dark:text-teal-400 hover:bg-[#05828e] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>
                      Tautkan Profil ({digest.unlinkedIdentitasLinkableCount})
                    </span>
                  </button>
                )}
              {onNavigateView && (
                <button
                  type="button"
                  onClick={() => onNavigateView('quickReply')}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Quick Reply</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {mode === 'quick_reply' && (
            <>
              {digest.uncoveredQuickReplyTopicCount > 0 &&
                onBulkSaveQuickReplies && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickCreateStandardQuickReplies(
                        quickReplyList,
                        currentActorName,
                        onBulkSaveQuickReplies
                      );
                      onShowToast?.(
                        `${res.createdCount} template Quick Reply standar berhasil dibuat.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      Buat Paket Standar ({digest.uncoveredQuickReplyTopicCount})
                    </span>
                  </button>
                )}
              {digest.missingSlashCount + digest.duplicateCommandCount > 0 &&
                onBulkSaveQuickReplies && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickNormalizeQuickReplyCommands(
                        quickReplyList,
                        currentActorName,
                        onBulkSaveQuickReplies
                      );
                      onShowToast?.(
                        `${res.normalizedCount} format perintah /QuickReply dirapikan.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Rapikan Awalan /</span>
                  </button>
                )}
            </>
          )}

          {mode === 'list_faq' && (
            <>
              {digest.activeProjectsMissingFaqCount > 0 &&
                onBulkSaveFaqList && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickGenerateProjectFaqs(
                        faqList,
                        projects,
                        currentActorName,
                        onBulkSaveFaqList
                      );
                      onShowToast?.(
                        `${res.createdCount} draf FAQ Proyek SAPA berhasil dibuat.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      Generate FAQ Proyek ({digest.activeProjectsMissingFaqCount})
                    </span>
                  </button>
                )}
              {digest.unregisteredTentangCount > 0 &&
                onBulkSaveTentangFaqList && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickSyncTentangFaqCategories(
                        faqList,
                        tentangFaqList,
                        projects,
                        currentActorName,
                        onBulkSaveTentangFaqList
                      );
                      onShowToast?.(
                        `${res.addedCount} kategori Tentang FAQ disinkronkan ke master.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>Sinkron Master Tentang ({digest.unregisteredTentangCount})</span>
                  </button>
                )}
              {onManageTentangClick && (
                <button
                  type="button"
                  onClick={onManageTentangClick}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <span>Master Tentang</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </>
          )}

          {mode === 'list_blacklist' && (
            <>
              {digest.blacklistPatronConflictCount > 0 &&
                onBulkSaveDharmaPatron && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickDeactivateBlacklistPatrons(
                        dharmaPatronList,
                        digest.blacklistPatronConflicts,
                        currentActorName,
                        onBulkSaveDharmaPatron
                      );
                      onShowToast?.(
                        `${res.deactivatedCount} Dharma Patron milik kontak Blacklist dinonaktifkan.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>
                      Nonaktifkan Patron ({digest.blacklistPatronConflictCount})
                    </span>
                  </button>
                )}
              {digest.blacklistMissingNoteCount > 0 &&
                (onBulkSaveIdentitas || onBulkSaveOrganisasi) && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = executeOneClickFillBlacklistDefaultNotes(
                        identitasList,
                        organisasiList,
                        currentActorName,
                        onBulkSaveIdentitas,
                        onBulkSaveOrganisasi
                      );
                      onShowToast?.(
                        `${
                          res.updatedIdentitasCount + res.updatedOrganisasiCount
                        } profil Blacklist dilengkapi catatan verifikasi.`
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      Lengkapi Catatan ({digest.blacklistMissingNoteCount})
                    </span>
                  </button>
                )}
            </>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>{isExpanded ? 'Tutup Detail' : 'Rincian Audit'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded Audit Detail Drawer */}
      {isExpanded && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
          {/* Quick filter bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter temuan audit..."
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#05828e]"
              />
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Menampilkan maks. 6 prioritas teratas
            </span>
          </div>

          {mode === 'complaint' && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden">
              {digest.complaintIssues
                .filter(
                  (ci) =>
                    !q ||
                    ci.complaint.nama.toLowerCase().includes(q) ||
                    ci.complaint.jenisKomplain.toLowerCase().includes(q) ||
                    ci.complaint.komplain.toLowerCase().includes(q)
                )
                .slice(0, 6)
                .map((ci) => (
                  <div
                    key={ci.complaint.id}
                    className="p-3 bg-white dark:bg-slate-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          {ci.complaint.nama}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-500 dark:text-slate-400 font-mono">
                          {ci.complaint.jenisKomplain} · {ci.complaint.tanggal}
                        </span>
                        {ci.isBlacklistedContact && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[10px] font-bold">
                            Kontak Blacklist
                          </span>
                        )}
                        {ci.isPlaceholder && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                            Catatan Placeholder
                          </span>
                        )}
                        {ci.isUnlinkedIdentitas && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                            Siap Taut Profil
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {ci.complaint.komplain}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {ci.recommendedQuickReply && (
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(
                              ci.recommendedQuickReply!.isiTeks
                            );
                            onShowToast?.(
                              `Template ${ci.recommendedQuickReply!.quickReply} disalin untuk ${ci.complaint.subNama || ci.complaint.nama}`
                            );
                          }}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#05828e] text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          title={`Salin balasan ${ci.recommendedQuickReply.quickReply}`}
                        >
                          <Copy className="w-3 h-3 text-[#05828e]" />
                          <span>Salin {ci.recommendedQuickReply.quickReply}</span>
                        </button>
                      )}
                      {onBulkSaveComplaints &&
                        ci.complaint.status !== 'Selesai' && (
                          <button
                            type="button"
                            onClick={() => {
                              const nextSt =
                                (ci.complaint.status || 'Open') === 'Open'
                                  ? 'Diproses'
                                  : 'Selesai';
                              const next = complaints.map((c) =>
                                c.id === ci.complaint.id
                                  ? { ...c, status: nextSt as 'Diproses' | 'Selesai' }
                                  : c
                              );
                              onBulkSaveComplaints(next);
                              onShowToast?.(
                                `Komplain ${ci.complaint.nama} diubah ke ${nextSt}.`
                              );
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {(ci.complaint.status || 'Open') === 'Open'
                              ? 'Proses'
                              : 'Selesai'}
                          </button>
                        )}
                    </div>
                  </div>
                ))}
              {digest.complaintIssues.length === 0 && (
                <div className="p-4 text-xs text-center text-emerald-700 dark:text-emerald-400">
                  Tidak ada temuan komplain yang memerlukan perbaikan.
                </div>
              )}
            </div>
          )}

          {mode === 'quick_reply' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Topik Layanan Belum Memiliki Template ({digest.uncoveredQuickReplyTopicCount})
                </div>
                {digest.quickReplyAudit.uncoveredTopics.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {digest.quickReplyAudit.uncoveredTopics
                      .filter((t) => !q || t.toLowerCase().includes(q))
                      .map((topic) => (
                        <span
                          key={topic}
                          className="px-2 py-1 rounded bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-xs font-semibold text-amber-800 dark:text-amber-300"
                        >
                          {topic}
                        </span>
                      ))}
                  </div>
                ) : (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Semua kategori topik utama telah tercakup.
                  </p>
                )}
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Format / Command &amp; Duplikasi (
                  {digest.missingSlashCount + digest.duplicateCommandCount})
                </div>
                {digest.missingSlashCount + digest.duplicateCommandCount === 0 ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Seluruh shortcut Quick Reply diawali / dan unik.
                  </p>
                ) : (
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {digest.quickReplyAudit.missingSlashItems.map((it) => (
                      <li key={it.id}>
                        Tanpa awalan /: <span className="font-mono font-bold">{it.quickReply}</span> ({it.tentang})
                      </li>
                    ))}
                    {digest.quickReplyAudit.duplicateCommands.map((dup) => (
                      <li key={dup.command}>
                        Duplikat command: <span className="font-mono font-bold">{dup.command}</span> ({dup.items.length} entri)
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {mode === 'list_faq' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Proyek SAPA Aktif Belum Memiliki FAQ ({digest.activeProjectsMissingFaqCount})
                </div>
                {digest.faqAudit.activeProjectsMissingFaq.length > 0 ? (
                  <ul className="space-y-1.5 text-xs">
                    {digest.faqAudit.activeProjectsMissingFaq
                      .filter(
                        (p) =>
                          !q ||
                          p.namaKegiatan.toLowerCase().includes(q) ||
                          p.divisi.toLowerCase().includes(q)
                      )
                      .slice(0, 6)
                      .map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-2 text-slate-700 dark:text-slate-200"
                        >
                          <span className="font-semibold truncate">
                            {p.namaKegiatan}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                            {p.divisi} · {p.status}
                          </span>
                        </li>
                      ))}
                  </ul>
                ) : (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Semua proyek aktif sudah memiliki FAQ.
                  </p>
                )}
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Sinkronisasi Kategori &amp; FAQ Proyek Selesai
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <div>
                    Kategori belum di Master Tentang:{' '}
                    <span className="font-mono font-bold">
                      {digest.faqAudit.unregisteredTentangCategories.length > 0
                        ? digest.faqAudit.unregisteredTentangCategories.join(', ')
                        : 'Tidak ada'}
                    </span>
                  </div>
                  <div>
                    FAQ proyek berstatus Done:{' '}
                    <span className="font-mono font-bold">
                      {digest.completedProjectFaqCount} entri
                    </span>{' '}
                    (tersedia di tab Proyek SAPA selesai)
                  </div>
                </div>
              </div>
            </div>
          )}

          {mode === 'list_blacklist' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Konflik Patron Rutin &amp; Order Terbuka (
                  {digest.blacklistPatronConflictCount +
                    digest.blacklistOpenOrderConflictCount}
                  )
                </div>
                {digest.blacklistPatronConflictCount +
                  digest.blacklistOpenOrderConflictCount ===
                0 ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Tidak ada Dharma Patron aktif maupun order belum lunas pada kontak Blacklist.
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
                    {digest.blacklistPatronConflicts.slice(0, 4).map((c) => (
                      <li key={c.patron.id} className="flex justify-between gap-2">
                        <span className="font-semibold text-rose-700 dark:text-rose-400 truncate">
                          Patron Aktif: {c.entityName}
                        </span>
                        <span className="font-mono text-[11px] shrink-0">
                          {c.patron.noDonatur || c.codeId || '-'}
                        </span>
                      </li>
                    ))}
                    {digest.blacklistOrderConflicts.slice(0, 4).map((o, i) => (
                      <li key={`${o.orderNumber}-${i}`} className="flex justify-between gap-2">
                        <span className="truncate">
                          {o.source} #{o.orderNumber} · {o.customerLabel}
                        </span>
                        <span className="font-mono text-[11px] text-amber-700 dark:text-amber-300 shrink-0">
                          {o.statusLabel}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2">
                <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Profil Blacklist Tanpa Catatan Alasan (
                  {digest.blacklistMissingNoteCount})
                </div>
                {digest.blacklistMissingNoteEntries.length === 0 ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Semua entri Blacklist telah memiliki catatan verifikasi.
                  </p>
                ) : (
                  <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                    {digest.blacklistMissingNoteEntries.slice(0, 6).map((e) => (
                      <li key={`${e.entityType}-${e.id}`}>
                        {e.entityType === 'identitas' ? 'Identitas' : 'Organisasi'}:{' '}
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {e.nama}
                        </span>
                        {e.codeId ? ` (${e.codeId})` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
