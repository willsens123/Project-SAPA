import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRightLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Link2,
  RotateCcw,
  Scale,
  ShieldCheck,
  Sparkles,
  Unlink,
} from 'lucide-react';
import {
  AppView,
  MutasiItem,
  PengeluaranItem,
  RekeningItem,
} from '../types';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { PosKeuanganItem } from '../posKeuanganData';
import { CoaAccount, JournalEntry } from '../accountingData';
import { formatRpId } from '../utils/mutasiReconciliationReportHelper';
import { dispatchAuditEvent } from '../utils/auditEventBus';
import {
  CrossLayerAuditDigest,
  DuplicateLinkAuditItem,
  JournalIntegrityIssueItem,
  PartialDiscrepancyAuditItem,
  UnlinkedOperationalTxnItem,
  applyOneClickApprovePendingJournals,
  applyOneClickBatchFallbackCoaRemap,
  applyOneClickSingleCoaOverride,
  buildAutoMatchBatchUpdates,
  buildBankFeeAdjustmentLink,
  buildLinkFromUnlinkedTxn,
  executeUnlinkDuplicateMutasi,
} from '../utils/reconciliationJournalAuditHelper';

interface ReconciliationJournalAuditPanelProps {
  mode: 'mutasi' | 'keuangan';
  digest: CrossLayerAuditDigest;
  mutasiItems: MutasiItem[];
  coaList?: CoaAccount[];
  onUpdateMutasiItems?: (updated: MutasiItem[]) => void;
  onOpenManualMutasiModal?: (mutasi: MutasiItem) => void;
  onRequestReversalJournal?: (entry: JournalEntry) => void;
  onSelectJournalDetail?: (entry: JournalEntry) => void;
  onNavigateView?: (view: AppView) => void;
  onAuditMutated?: () => void;
  onShowToast?: (msg: string) => void;
  currentActorName?: string;
}

type MutasiAuditSubTab = 'partial' | 'unlinked_txn' | 'duplicates';
type KeuanganAuditSubTab = 'all' | 'fallback' | 'pending' | 'unbalanced';

export const ReconciliationJournalAuditPanel: React.FC<ReconciliationJournalAuditPanelProps> = ({
  mode,
  digest,
  mutasiItems,
  coaList = [],
  onUpdateMutasiItems,
  onOpenManualMutasiModal,
  onRequestReversalJournal,
  onSelectJournalDetail,
  onNavigateView,
  onAuditMutated,
  onShowToast,
  currentActorName = 'Admin Keuangan',
}) => {
  const [isExpanded, setIsExpanded] = useState<boolean>(
    mode === 'mutasi'
      ? digest.partialDiscrepancyItems.length > 0 ||
          digest.duplicateLinkItems.length > 0 ||
          digest.unlinkedOperationalTxns.length > 0
      : digest.journalIssues.length > 0 || digest.posDrift.hasDrift
  );

  const [mutasiTab, setMutasiTab] = useState<MutasiAuditSubTab>(() => {
    if (digest.partialDiscrepancyItems.length > 0) return 'partial';
    if (digest.duplicateLinkItems.length > 0) return 'duplicates';
    return 'unlinked_txn';
  });

  const [keuanganTab, setKeuanganTab] = useState<KeuanganAuditSubTab>('all');
  const [customCoaChoice, setCustomCoaChoice] = useState<Record<string, string>>({});

  const selectableCoaAccounts = useMemo(
    () => coaList.filter((c) => !c.isHeader),
    [coaList]
  );

  // ================= MUTASI MODE HANDLERS =================
  const handleOneClickBatchAutoMatch = () => {
    if (!onUpdateMutasiItems) return;
    const { updatedMutasiItems, matchedCount } = buildAutoMatchBatchUpdates(
      mutasiItems,
      digest.autoMatchReadyRows
    );
    if (matchedCount === 0) {
      onShowToast?.('Tidak ada mutasi baru yang memenuhi syarat auto-match ≥80%.');
      return;
    }
    onUpdateMutasiItems(updatedMutasiItems);
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `radar-automatch-${Date.now()}`,
      recordTitle: `Auto-Match Radar (${matchedCount} mutasi)`,
      actionType: 'Ubah',
      field: 'Pencocokan Otomatis 1-Klik',
      oldValue: `${matchedCount} mutasi terbuka`,
      newValue: `${matchedCount} mutasi terhubung`,
      alasan: 'Eksekusi batch skor ≥80% dari Radar Audit Selisih',
      author: currentActorName,
    });
    onShowToast?.(`${matchedCount} mutasi bank berhasil dicocokkan otomatis (≥80%).`);
  };

  const handleOneClickBankFeeAdjustment = (item: PartialDiscrepancyAuditItem) => {
    if (!onUpdateMutasiItems) return;
    const adjLink = buildBankFeeAdjustmentLink(item.mutasi, item.discrepancySigned);
    const updated = mutasiItems.map((m) =>
      m.id === item.mutasi.id
        ? { ...m, linkedTransactions: [...(m.linkedTransactions || []), adjLink] }
        : m
    );
    onUpdateMutasiItems(updated);
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: item.mutasi.id,
      recordTitle: `${item.mutasi.bankAccount} · ${item.mutasi.date}`,
      actionType: 'Ubah',
      field: 'Penyesuaian Biaya Admin / Selisih',
      oldValue: `Selisih ${formatRpId(item.discrepancyAmount)}`,
      newValue: `${adjLink.kode} (${formatRpId(Math.abs(adjLink.nominalAkhir))})`,
      alasan: 'Penyesuaian 1-klik selisih rekonsiliasi bank ke COA 69999 / pembulatan',
      author: currentActorName,
    });
    onShowToast?.(
      `Selisih ${formatRpId(item.discrepancyAmount)} pada ${item.mutasi.bankAccount} disesuaikan 1-klik.`
    );
  };

  const handleOneClickAdjustAllBankFees = () => {
    if (!onUpdateMutasiItems) return;
    const targets = digest.partialDiscrepancyItems.filter((p) => p.isLikelyBankFee);
    if (targets.length === 0) return;

    const adjMap = new Map<string, ReturnType<typeof buildBankFeeAdjustmentLink>>();
    targets.forEach((t) => {
      adjMap.set(t.mutasi.id, buildBankFeeAdjustmentLink(t.mutasi, t.discrepancySigned));
    });

    const updated = mutasiItems.map((m) => {
      const link = adjMap.get(m.id);
      if (!link) return m;
      return { ...m, linkedTransactions: [...(m.linkedTransactions || []), link] };
    });
    onUpdateMutasiItems(updated);
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `batch-fee-${Date.now()}`,
      recordTitle: `Penyesuaian Biaya Bank (${targets.length} mutasi)`,
      actionType: 'Ubah',
      field: 'Batch Penyesuaian Selisih Bank',
      oldValue: `${targets.length} mutasi partial`,
      newValue: `${targets.length} penyesuaian charge bank`,
      alasan: 'Penyesuaian otomatis selisih biaya admin ≤ Rp25.000',
      author: currentActorName,
    });
    onShowToast?.(`${targets.length} selisih biaya admin bank berhasil disesuaikan sekaligus.`);
  };

  const handleOneClickUnlinkDuplicate = (dup: DuplicateLinkAuditItem) => {
    if (!onUpdateMutasiItems) return;
    const updated = executeUnlinkDuplicateMutasi(mutasiItems, dup);
    onUpdateMutasiItems(updated);
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: dup.key,
      recordTitle: `Duplikasi Tautan ${dup.kode}`,
      actionType: 'Ubah',
      field: 'Lepas Tautan Ganda',
      oldValue: `${dup.occurrences.length} mutasi terhubung ke ${dup.kode}`,
      newValue: '1 mutasi utama dipertahankan',
      alasan: 'Pembersihan tautan ganda 1-klik dari Radar Audit Rekonsiliasi',
      author: currentActorName,
    });
    onShowToast?.(`Tautan ganda "${dup.kode}" dibersihkan (1 kecocokan terbaik dipertahankan).`);
  };

  const handleOneClickLinkUnlinkedTxn = (txn: UnlinkedOperationalTxnItem) => {
    if (!onUpdateMutasiItems || !txn.bestMutasiCandidate) return;
    const newLink = buildLinkFromUnlinkedTxn(txn);
    const targetId = txn.bestMutasiCandidate.id;
    const updated = mutasiItems.map((m) =>
      m.id === targetId
        ? { ...m, linkedTransactions: [...(m.linkedTransactions || []), newLink] }
        : m
    );
    onUpdateMutasiItems(updated);
    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: targetId,
      recordTitle: `${txn.bestMutasiCandidate.bankAccount} · ${txn.bestMutasiCandidate.date}`,
      actionType: 'Ubah',
      field: 'Tautan Balik Transaksi Lunas',
      oldValue: `${txn.kode} belum tertaut`,
      newValue: `Tertaut ke ${txn.bestMutasiCandidate.bankAccount} (${txn.candidateScore}%)`,
      alasan: 'Deteksi transaksi lunas tanpa mutasi + tautan balik 1-klik',
      author: currentActorName,
    });
    onShowToast?.(
      `Transaksi ${txn.kode} ditautkan ke mutasi ${txn.bestMutasiCandidate.bankAccount} (${txn.bestMutasiCandidate.date}).`
    );
  };

  // ================= KEUANGAN MODE HANDLERS =================
  const handleApproveAllPending = () => {
    const count = applyOneClickApprovePendingJournals(
      digest.journalIssues,
      currentActorName
    );
    if (count === 0) {
      onShowToast?.('Tidak ada jurnal berstatus menunggu persetujuan.');
      return;
    }
    dispatchAuditEvent({
      module: 'LAPORAN_KEUANGAN',
      recordId: `approve-journals-${Date.now()}`,
      recordTitle: `Persetujuan Batch (${count} jurnal)`,
      actionType: 'Ubah',
      field: 'Status Persetujuan Jurnal',
      oldValue: `${count} Menunggu Persetujuan`,
      newValue: `${count} Disetujui`,
      alasan: 'Persetujuan massal 1-klik pada Audit Integritas Jurnal',
      author: currentActorName,
    });
    onAuditMutated?.();
    onShowToast?.(`${count} jurnal tertunda berhasil disetujui.`);
  };

  const handleBatchRemapFallback = () => {
    const count = applyOneClickBatchFallbackCoaRemap(
      digest.journalIssues,
      currentActorName
    );
    if (count === 0) {
      onShowToast?.('Tidak ada jurnal akun fallback yang memiliki rekomendasi COA berbeda.');
      return;
    }
    dispatchAuditEvent({
      module: 'LAPORAN_KEUANGAN',
      recordId: `remap-coa-${Date.now()}`,
      recordTitle: `Pemetaan Ulang COA (${count} jurnal)`,
      actionType: 'Ubah',
      field: 'Mapping Akun COA Jurnal',
      oldValue: `${count} akun fallback`,
      newValue: `${count} dipetakan ke COA spesifik`,
      alasan: 'Pemetaan ulang otomatis 1-klik dari Radar Audit Jurnal',
      author: currentActorName,
    });
    onAuditMutated?.();
    onShowToast?.(`${count} jurnal akun fallback berhasil dipetakan ke COA spesifik.`);
  };

  const handleSingleCoaRemap = (
    issue: JournalIntegrityIssueItem,
    code: string,
    name: string
  ) => {
    applyOneClickSingleCoaOverride(
      issue.entry.nomorJurnal,
      code,
      name,
      currentActorName
    );
    dispatchAuditEvent({
      module: 'LAPORAN_KEUANGAN',
      recordId: issue.entry.id,
      recordTitle: issue.entry.nomorJurnal,
      actionType: 'Ubah',
      field: 'Pemetaan COA Jurnal',
      oldValue: issue.fallbackCode || 'Fallback',
      newValue: `${code} - ${name}`,
      alasan: 'Pemetaan COA 1-klik melalui Radar Audit Jurnal',
      author: currentActorName,
    });
    onAuditMutated?.();
    onShowToast?.(`Jurnal ${issue.entry.nomorJurnal} dipetakan ke akun ${code} (${name}).`);
  };

  const filteredJournalIssues = useMemo(() => {
    if (keuanganTab === 'all') return digest.journalIssues;
    if (keuanganTab === 'fallback') {
      return digest.journalIssues.filter((i) => i.issueType === 'fallback_coa');
    }
    if (keuanganTab === 'pending') {
      return digest.journalIssues.filter((i) => i.issueType === 'pending_approval');
    }
    return digest.journalIssues.filter((i) => i.issueType === 'unbalanced');
  }, [digest.journalIssues, keuanganTab]);

  // ================= RENDER: MUTASI & REKONSILIASI MODE =================
  if (mode === 'mutasi') {
    const totalFindings =
      digest.partialDiscrepancyItems.length +
      digest.duplicateLinkItems.length +
      digest.unlinkedOperationalTxns.length;

    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* Header Bar */}
        <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                totalFindings > 0
                  ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {totalFindings > 0 ? (
                <AlertTriangle className="w-4.5 h-4.5" />
              ) : (
                <ShieldCheck className="w-4.5 h-4.5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Radar Audit Selisih Lintas Modul &amp; Pencocokan 1-Klik
                </h3>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  · {digest.autoMatchReadyRows.length} siap auto-match ·{' '}
                  {digest.partialDiscrepancyItems.length} selisih nominal ·{' '}
                  {digest.duplicateLinkItems.length} tautan ganda ·{' '}
                  {digest.unlinkedOperationalTxns.length} transaksi lunas belum bertaut
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Deteksi dini selisih alokasi, potongan biaya admin bank ≤ Rp25.000, duplikasi tautan, dan transaksi lunas yang belum terhubung ke mutasi bank.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {digest.autoMatchReadyRows.length > 0 && onUpdateMutasiItems && (
              <button
                type="button"
                onClick={handleOneClickBatchAutoMatch}
                className="px-3 py-1.5 rounded-xl bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Auto-Match ≥80% ({digest.autoMatchReadyRows.length})</span>
              </button>
            )}
            {digest.likelyBankFeeCount > 0 && onUpdateMutasiItems && (
              <button
                type="button"
                onClick={handleOneClickAdjustAllBankFees}
                className="px-3 py-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-800 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ArrowRightLeft className="w-3.5 h-3.5" />
                <span>Catat {digest.likelyBankFeeCount} Biaya Admin Bank</span>
              </button>
            )}
            {onNavigateView && (
              <button
                type="button"
                onClick={() => onNavigateView('laporanKeuangan')}
                className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#05828e] dark:text-teal-400" />
                <span>Audit Jurnal ({digest.journalIssues.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{isExpanded ? 'Tutup Detail' : 'Lihat Temuan'}</span>
              {isExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>

        {isExpanded && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {/* Sub-tab Strip */}
            <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                {(
                  [
                    {
                      id: 'partial',
                      label: 'Selisih & Biaya Bank',
                      count: digest.partialDiscrepancyItems.length,
                    },
                    {
                      id: 'unlinked_txn',
                      label: 'Transaksi Lunas Tanpa Mutasi',
                      count: digest.unlinkedOperationalTxns.length,
                    },
                    {
                      id: 'duplicates',
                      label: 'Tautan Ganda',
                      count: digest.duplicateLinkItems.length,
                    },
                  ] as { id: MutasiAuditSubTab; label: string; count: number }[]
                ).map((t) => {
                  const active = mutasiTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setMutasiTab(t.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                        active
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span>{t.label}</span>
                      <span className="font-mono tabular-nums text-[11px] opacity-80">
                        ({t.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Jurnal seimbang: {digest.balanceStats.balancedCount}/{digest.balanceStats.totalCount} · Fallback COA: {digest.fallbackCoaCount}
              </span>
            </div>

            {/* TAB 1: Partial Discrepancies & Admin Fees */}
            {mutasiTab === 'partial' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {digest.partialDiscrepancyItems.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Tidak ada mutasi dengan selisih alokasi saat ini. Semua mutasi terhubung sudah tepat nominalnya.
                  </div>
                ) : (
                  digest.partialDiscrepancyItems.map((item) => (
                    <div
                      key={item.mutasi.id}
                      className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {item.mutasi.bankAccount}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {item.mutasi.date}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                            Mutasi {formatRpId(item.mutasi.amount)} ({item.mutasi.type})
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-amber-700 dark:text-amber-400 font-semibold">
                            Teralokasi {formatRpId(item.allocatedAmount)} · Selisih{' '}
                            {item.discrepancySigned > 0 ? '+' : '-'}
                            {formatRpId(item.discrepancyAmount)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {item.mutasi.keteranganBank}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {item.isLikelyBankFee && onUpdateMutasiItems && (
                          <button
                            type="button"
                            onClick={() => handleOneClickBankFeeAdjustment(item)}
                            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{item.recommendedActionLabel}</span>
                          </button>
                        )}
                        {onOpenManualMutasiModal && (
                          <button
                            type="button"
                            onClick={() => onOpenManualMutasiModal(item.mutasi)}
                            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5 text-[#05828e] dark:text-teal-400" />
                            <span>Split / Sesuaikan</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 2: Unlinked Paid Operational Transactions */}
            {mutasiTab === 'unlinked_txn' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {digest.unlinkedOperationalTxns.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Seluruh transaksi S-SALUR, D-DONASI, A-AJAR lunas dan Pengeluaran sudah tertaut ke mutasi bank.
                  </div>
                ) : (
                  digest.unlinkedOperationalTxns.slice(0, 20).map((txn) => (
                    <div
                      key={txn.id}
                      className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-bold uppercase text-[#05828e] dark:text-teal-400">
                            {txn.sourceType}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {txn.kode}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                            {formatRpId(txn.nominal)} ({txn.dbCr})
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {txn.dateStr}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                          {txn.title} · {txn.subtitle}
                        </p>
                        {txn.bestMutasiCandidate && (
                          <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">
                            Kandidat mutasi ditemukan ({txn.candidateScore}%):{' '}
                            {txn.bestMutasiCandidate.bankAccount} · {txn.bestMutasiCandidate.date} ·{' '}
                            {formatRpId(txn.bestMutasiCandidate.amount)} ·{' '}
                            {txn.candidateReasons.join(', ')}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {txn.bestMutasiCandidate && onUpdateMutasiItems ? (
                          <button
                            type="button"
                            onClick={() => handleOneClickLinkUnlinkedTxn(txn)}
                            className="px-3 py-1.5 rounded-xl bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span>Tautkan 1-Klik ({txn.candidateScore}%)</span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">
                            Belum ada mutasi bank cocok
                          </span>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* TAB 3: Duplicate Links */}
            {mutasiTab === 'duplicates' && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
                {digest.duplicateLinkItems.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                    Tidak ada duplikasi tautan transaksi lintas mutasi bank.
                  </div>
                ) : (
                  digest.duplicateLinkItems.map((dup) => (
                    <div
                      key={dup.key}
                      className="px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-bold text-rose-600 dark:text-rose-400">
                            DUPLIKAT ({dup.occurrences.length}x)
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-bold text-slate-800 dark:text-slate-100">
                            {dup.sourceType}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono font-bold text-slate-900 dark:text-white">
                            {dup.kode}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-0.5">
                          {dup.occurrences.map((occ, idx) => (
                            <div key={`${occ.mutasi.id}-${idx}`} className="font-mono tabular-nums">
                              {occ.isRecommendedKeep ? 'Pertahankan:' : 'Duplikat:'}{' '}
                              <strong>{occ.mutasi.bankAccount}</strong> · {occ.mutasi.date} ·{' '}
                              {formatRpId(occ.mutasi.amount)} ({occ.mutasi.keteranganBank.slice(0, 48)})
                            </div>
                          ))}
                        </div>
                      </div>

                      {onUpdateMutasiItems && (
                        <button
                          type="button"
                          onClick={() => handleOneClickUnlinkDuplicate(dup)}
                          className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          <span>Lepas Tautan Duplikat</span>
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // ================= RENDER: KEUANGAN & JURNAL MODE =================
  const canBatchRemapCount = digest.journalIssues.filter(
    (i) =>
      i.issueType === 'fallback_coa' &&
      i.suggestedCoaCode &&
      i.suggestedCoaCode !== i.fallbackCode
  ).length;

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden mb-4">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              digest.unbalancedCount > 0
                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400'
                : digest.journalIssues.length > 0 || digest.posDrift.hasDrift
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400'
                : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            <Scale className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Audit Integritas Jurnal Akuntansi, Pemetaan COA &amp; Konsistensi Pos Keuangan
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {digest.balanceStats.balancedCount}/{digest.balanceStats.totalCount} jurnal seimbang ·{' '}
              {digest.pendingApprovalCount} menunggu persetujuan ·{' '}
              {digest.fallbackCoaCount} akun fallback COA ·{' '}
              {digest.reconciliationDigest.readyForOneClickCount} mutasi belum tertaut
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {digest.pendingApprovalCount > 0 && (
            <button
              type="button"
              onClick={handleApproveAllPending}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Setujui Semua ({digest.pendingApprovalCount})</span>
            </button>
          )}
          {canBatchRemapCount > 0 && (
            <button
              type="button"
              onClick={handleBatchRemapFallback}
              className="px-3 py-1.5 rounded-xl bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Petakan COA Otomatis ({canBatchRemapCount})</span>
            </button>
          )}
          {onNavigateView && (
            <button
              type="button"
              onClick={() => onNavigateView('rekonsiliasiMutasi')}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-[#05828e] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <span>Pusat Rekonsiliasi</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 cursor-pointer"
          >
            <span>{isExpanded ? 'Ringkas' : 'Detail Audit'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* 4 KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800 border-b border-slate-200 dark:border-slate-800">
        <div className="p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Keseimbangan Debet-Kredit
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-lg font-extrabold font-mono tabular-nums ${
                digest.unbalancedCount > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {digest.balanceStats.balancedCount}/{digest.balanceStats.totalCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {digest.unbalancedCount === 0
                ? '100% seimbang'
                : `${digest.unbalancedCount} selisih`}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setKeuanganTab('pending');
            setIsExpanded(true);
          }}
          className="p-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Menunggu Persetujuan
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-lg font-extrabold font-mono tabular-nums ${
                digest.pendingApprovalCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {digest.pendingApprovalCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              entri perlu konfirmasi
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setKeuanganTab('fallback');
            setIsExpanded(true);
          }}
          className="p-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors cursor-pointer"
        >
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Akun Fallback / Unmapped
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-lg font-extrabold font-mono tabular-nums ${
                digest.fallbackCoaCount > 0
                  ? 'text-[#05828e] dark:text-teal-400'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {digest.fallbackCoaCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {canBatchRemapCount > 0
                ? `${canBatchRemapCount} siap dipetakan 1-klik`
                : 'semua akun spesifik'}
            </span>
          </div>
        </button>

        <div className="p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Pos Keuangan vs Mutasi Bank
          </div>
          <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
            <span
              className={`text-sm font-extrabold ${
                digest.posDrift.hasDrift
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {digest.posDrift.hasDrift
                ? `CR ${digest.posDrift.crDriftAmount >= 0 ? '+' : '-'}${formatRpId(Math.abs(digest.posDrift.crDriftAmount))}`
                : 'Sinkron'}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Net Pos {formatRpId(digest.posDrift.netPos)}
            </span>
          </div>
        </div>
      </div>

      {/* Expandable Issue Queue */}
      {isExpanded && (
        <div>
          <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
              {(
                [
                  { id: 'all', label: 'Semua Temuan', count: digest.journalIssues.length },
                  { id: 'fallback', label: 'Akun Fallback COA', count: digest.fallbackCoaCount },
                  { id: 'pending', label: 'Menunggu Persetujuan', count: digest.pendingApprovalCount },
                  { id: 'unbalanced', label: 'Tidak Seimbang', count: digest.unbalancedCount },
                ] as { id: KeuanganAuditSubTab; label: string; count: number }[]
              ).map((t) => {
                const active = keuanganTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setKeuanganTab(t.id)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-80">
                      ({t.count})
                    </span>
                  </button>
                );
              })}
            </div>

            {digest.posDrift.hasDrift && (
              <span className="text-[11px] font-mono tabular-nums text-amber-700 dark:text-amber-400">
                Selisih Pos Masuk {formatRpId(digest.posDrift.crDriftAmount)} · Pos Keluar{' '}
                {formatRpId(digest.posDrift.dbDriftAmount)}
              </span>
            )}
          </div>

          {filteredJournalIssues.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Tidak ada temuan audit pada kategori ini. Seluruh jurnal telah tervalidasi.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {filteredJournalIssues.slice(0, 25).map((issue, idx) => {
                const chosenCode =
                  customCoaChoice[issue.entry.nomorJurnal] ||
                  issue.suggestedCoaCode ||
                  '';
                const chosenAcc = selectableCoaAccounts.find(
                  (c) => c.noAkun === chosenCode
                );

                return (
                  <div
                    key={`${issue.entry.id}-${issue.issueType}-${idx}`}
                    className="px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span
                          className={`font-bold uppercase text-[11px] ${
                            issue.severity === 'kritis'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {issue.issueType === 'unbalanced'
                            ? 'Tidak Seimbang'
                            : issue.issueType === 'pending_approval'
                            ? 'Menunggu Persetujuan'
                            : `COA ${issue.fallbackCode}`}
                        </span>
                        <span className="text-slate-400">·</span>
                        <button
                          type="button"
                          onClick={() => onSelectJournalDetail?.(issue.entry)}
                          className="font-mono font-bold text-slate-900 dark:text-white hover:text-[#05828e] dark:hover:text-teal-400 cursor-pointer"
                        >
                          {issue.entry.nomorJurnal}
                        </button>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {issue.entry.tanggalJurnal}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200">
                          {formatRpId(
                            issue.entry.totalDebet ??
                              issue.entry.lines.reduce((s, l) => s + (l.nominalDebet || 0), 0)
                          )}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-300 truncate">
                        {issue.entry.keteranganTransaksi}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {issue.reason}
                        {issue.suggestionReason ? ` · Saran: ${issue.suggestionReason}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {issue.issueType === 'fallback_coa' && (
                        <>
                          <select
                            value={chosenCode}
                            onChange={(e) =>
                              setCustomCoaChoice((prev) => ({
                                ...prev,
                                [issue.entry.nomorJurnal]: e.target.value,
                              }))
                            }
                            aria-label={`Pilih COA untuk ${issue.entry.nomorJurnal}`}
                            className="text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 text-slate-700 dark:text-slate-200 max-w-[210px] outline-none focus:border-[#05828e] cursor-pointer"
                          >
                            <option value="">Pilih COA Tujuan...</option>
                            {selectableCoaAccounts.map((acc) => (
                              <option key={acc.noAkun} value={acc.noAkun}>
                                {acc.noAkun} · {acc.namaAkun}
                              </option>
                            ))}
                          </select>
                          {chosenCode && chosenCode !== issue.fallbackCode && (
                            <button
                              type="button"
                              onClick={() =>
                                handleSingleCoaRemap(
                                  issue,
                                  chosenCode,
                                  chosenAcc?.namaAkun || issue.suggestedCoaName || chosenCode
                                )
                              }
                              className="px-3 py-1.5 rounded-xl bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Terapkan COA</span>
                            </button>
                          )}
                        </>
                      )}

                      {issue.issueType === 'pending_approval' && (
                        <button
                          type="button"
                          onClick={() => {
                            const count = applyOneClickApprovePendingJournals(
                              [issue],
                              currentActorName
                            );
                            if (count > 0) {
                              onAuditMutated?.();
                              onShowToast?.(`Jurnal ${issue.entry.nomorJurnal} disetujui.`);
                            }
                          }}
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Setujui 1-Klik</span>
                        </button>
                      )}

                      {onRequestReversalJournal && (
                        <button
                          type="button"
                          onClick={() => onRequestReversalJournal(issue.entry)}
                          className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-amber-500 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                          title="Buat Jurnal Pembalik (Reversal)"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Pembalik</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
