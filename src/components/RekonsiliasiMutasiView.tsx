import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Link2,
  RotateCcw,
  Search,
  Sparkles,
  Unlink,
  X,
} from 'lucide-react';
import {
  AppView,
  MutasiItem,
  MutasiLinkedTransaction,
  PengeluaranItem,
  RekeningItem,
} from '../types';
import { SalurOrder } from '../salurData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { DonasiOrder } from '../donasiData';
import {
  MutasiMatchSuggestion,
  buildLinkedTransactionFromSuggestion,
} from '../utils/mutasiAutoMatcher';
import {
  ReconciliationAnalyzedRow,
  buildReconciliationWorkspaceDigest,
  exportReconciliationCsv,
  exportReconciliationPdf,
  formatRpId,
  getStatusLabelIndo,
} from '../utils/mutasiReconciliationReportHelper';
import { dispatchAuditEvent } from '../utils/auditEventBus';
import { ModalHubungkanMutasi } from './ModalHubungkanMutasi';
import { ReconciliationJournalAuditPanel } from './ReconciliationJournalAuditPanel';
import {
  BANK_FEE_AUTO_TOLERANCE,
  buildBankFeeAdjustmentLink,
  buildCrossLayerAuditDigest,
} from '../utils/reconciliationJournalAuditHelper';
import { MutasiRekeningKoneksiControlPanel } from './MutasiRekeningKoneksiControlPanel';

interface RekonsiliasiMutasiViewProps {
  mutasiItems: MutasiItem[];
  rekeningList?: RekeningItem[];
  salurOrders: SalurOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  donasiOrders: DonasiOrder[];
  pengeluaranList: PengeluaranItem[];
  onUpdateMutasiItems: (updated: MutasiItem[]) => void;
  onUpdateRekeningList?: (updated: RekeningItem[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdatePengeluaranList?: (updated: PengeluaranItem[]) => void;
  onNavigateView: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
  currentActorName?: string;
}

type StatusTab = 'ready' | 'partial' | 'unmatched' | 'connected' | 'all';

const SOURCE_MODULE_LABEL: Record<MutasiMatchSuggestion['sourceType'], string> = {
  donasi: 'D-DONASI',
  salur: 'S-SALUR',
  ajar: 'A-AJAR',
  pengeluaran: 'PENGELUARAN',
};

export const RekonsiliasiMutasiView: React.FC<RekonsiliasiMutasiViewProps> = ({
  mutasiItems,
  rekeningList = [],
  salurOrders,
  transaksiAjarList,
  donasiOrders,
  pengeluaranList,
  onUpdateMutasiItems,
  onUpdateRekeningList,
  onUpdateSalurOrders,
  onUpdateDonasiOrders,
  onUpdateTransaksiAjar,
  onUpdatePengeluaranList,
  onNavigateView,
  onShowToast,
  currentActorName = 'Admin Keuangan',
}) => {
  const [activeTab, setActiveTab] = useState<StatusTab>('ready');
  const [selectedBank, setSelectedBank] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'CR' | 'DB'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [selectedSuggestionByMutasi, setSelectedSuggestionByMutasi] = useState<
    Record<string, string>
  >({});
  const [checkedMutasiIds, setCheckedMutasiIds] = useState<string[]>([]);
  const [showBankBreakdown, setShowBankBreakdown] = useState<boolean>(true);
  const [modalMutasi, setModalMutasi] = useState<MutasiItem | null>(null);
  const [lastBatchActionMsg, setLastBatchActionMsg] = useState<string | null>(null);

  const digest = useMemo(
    () =>
      buildReconciliationWorkspaceDigest({
        mutasiItems,
        rekeningList,
        salurOrders,
        transaksiAjarList,
        donasiOrders,
        pengeluaranList,
        dismissedIds,
      }),
    [
      mutasiItems,
      rekeningList,
      salurOrders,
      transaksiAjarList,
      donasiOrders,
      pengeluaranList,
      dismissedIds,
    ]
  );

  const crossLayerDigest = useMemo(
    () =>
      buildCrossLayerAuditDigest({
        mutasiItems,
        rekeningList,
        salurOrders,
        transaksiAjarList,
        donasiOrders,
        pengeluaranList,
      }),
    [
      mutasiItems,
      rekeningList,
      salurOrders,
      transaksiAjarList,
      donasiOrders,
      pengeluaranList,
    ]
  );

  // Available bank options from rekeningList & mutasiItems
  const bankOptions = useMemo(() => {
    const names = new Set<string>();
    rekeningList.forEach((r) => {
      if (r.nama) names.add(r.nama);
    });
    mutasiItems.forEach((m) => {
      if (m.bankAccount) names.add(m.bankAccount);
    });
    return Array.from(names);
  }, [rekeningList, mutasiItems]);

  // Helper to resolve which suggestion is currently active for a row (default topSuggestion)
  const getActiveSuggestionForRow = (
    row: ReconciliationAnalyzedRow
  ): MutasiMatchSuggestion | null => {
    const chosenId = selectedSuggestionByMutasi[row.mutasi.id];
    if (chosenId) {
      const found = row.allSuggestions.find((s) => s.id === chosenId);
      if (found) return found;
    }
    return row.topSuggestion;
  };

  // Pre-tab filtered rows (bank, CR/DB, search) for accurate tab counters
  const baseFilteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return digest.rows.filter((row) => {
      if (selectedBank !== 'ALL' && row.mutasi.bankAccount !== selectedBank) {
        return false;
      }
      if (typeFilter !== 'ALL' && row.mutasi.type !== typeFilter) {
        return false;
      }
      if (q) {
        const sugText = row.allSuggestions
          .map((s) => `${s.kode} ${s.displayName} ${s.subtitle}`)
          .join(' ');
        const haystack = [
          row.mutasi.bankAccount,
          row.mutasi.date,
          row.mutasi.keteranganBank,
          row.mutasi.catatan || '',
          String(row.mutasi.amount),
          row.linkedSummary,
          sugText,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [digest.rows, selectedBank, typeFilter, searchQuery]);

  const tabCounts = useMemo(() => {
    let ready = 0;
    let partial = 0;
    let unmatched = 0;
    let connected = 0;
    for (const r of baseFilteredRows) {
      if (r.status === 'suggested_high' || r.status === 'suggested_medium') {
        ready += 1;
      } else if (r.status === 'connected_partial') {
        partial += 1;
      } else if (r.status === 'unmatched') {
        unmatched += 1;
      } else if (r.status === 'connected_exact') {
        connected += 1;
      }
    }
    return {
      ready,
      partial,
      unmatched,
      connected,
      all: baseFilteredRows.length,
    };
  }, [baseFilteredRows]);

  const visibleRows = useMemo(() => {
    const filtered = baseFilteredRows.filter((row) => {
      if (activeTab === 'ready') {
        return row.status === 'suggested_high' || row.status === 'suggested_medium';
      }
      if (activeTab === 'partial') {
        return row.status === 'connected_partial';
      }
      if (activeTab === 'unmatched') {
        return row.status === 'unmatched';
      }
      if (activeTab === 'connected') {
        return row.status === 'connected_exact';
      }
      return true;
    });

    if (activeTab === 'ready') {
      return [...filtered].sort(
        (a, b) => (b.topSuggestion?.score || 0) - (a.topSuggestion?.score || 0)
      );
    }
    return filtered;
  }, [baseFilteredRows, activeTab]);

  // High confidence rows in current filtered view eligible for 1-click batch confirm
  const batchEligibleRows = useMemo(() => {
    return baseFilteredRows.filter((row) => {
      const activeSug = getActiveSuggestionForRow(row);
      return (
        (row.status === 'suggested_high' || row.status === 'connected_partial') &&
        Boolean(activeSug) &&
        activeSug!.score >= 80 &&
        !activeSug!.alreadyLinkedElsewhere
      );
    });
  }, [baseFilteredRows, selectedSuggestionByMutasi]);

  const visibleConfirmableIds = useMemo(() => {
    return visibleRows
      .filter((row) => Boolean(getActiveSuggestionForRow(row)))
      .map((row) => row.mutasi.id);
  }, [visibleRows, selectedSuggestionByMutasi]);

  const allVisibleSelected =
    visibleConfirmableIds.length > 0 &&
    visibleConfirmableIds.every((id) => checkedMutasiIds.includes(id));

  const toggleSelectRow = (mutasiId: string) => {
    setCheckedMutasiIds((prev) =>
      prev.includes(mutasiId) ? prev.filter((id) => id !== mutasiId) : [...prev, mutasiId]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setCheckedMutasiIds((prev) => prev.filter((id) => !visibleConfirmableIds.includes(id)));
    } else {
      setCheckedMutasiIds((prev) => Array.from(new Set([...prev, ...visibleConfirmableIds])));
    }
  };

  // Single 1-click confirmation
  const handleOneClickConfirm = (row: ReconciliationAnalyzedRow) => {
    const sug = getActiveSuggestionForRow(row);
    if (!sug) return;

    const newLink = buildLinkedTransactionFromSuggestion(sug);
    const updated = mutasiItems.map((m) =>
      m.id === row.mutasi.id
        ? { ...m, linkedTransactions: [...(m.linkedTransactions || []), newLink] }
        : m
    );
    onUpdateMutasiItems(updated);

    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: row.mutasi.id,
      recordTitle: `${row.mutasi.bankAccount} · ${row.mutasi.date}`,
      actionType: 'Ubah',
      field: 'Rekonsiliasi Otomatis (1-Klik)',
      oldValue: row.linkedSummary,
      newValue: `${newLink.kode} (${formatRpId(Math.abs(newLink.nominalAkhir))})`,
      alasan: `Konfirmasi 1-klik skor ${sug.score}% (${sug.reasons.join(', ')})`,
      author: currentActorName,
    });

    setCheckedMutasiIds((prev) => prev.filter((id) => id !== row.mutasi.id));
    onShowToast?.(
      `Terhubung 1-klik: ${row.mutasi.bankAccount} (${formatRpId(row.mutasi.amount)}) -> ${sug.kode}`
    );
  };

  // Batch confirm (either high-score eligible or manually checked rows)
  const handleBatchConfirm = (targetRows: ReconciliationAnalyzedRow[], modeLabel: string) => {
    if (targetRows.length === 0) return;

    const usedKeys = new Set<string>();
    mutasiItems.forEach((m) => {
      (m.linkedTransactions || []).forEach((l) => {
        if (l.sourceType && l.sourceId) usedKeys.add(`${l.sourceType}:${l.sourceId}`);
        if (l.kode) usedKeys.add(l.kode.toLowerCase().trim());
      });
    });

    const appliedMap = new Map<string, MutasiLinkedTransaction>();
    let skippedDuplicate = 0;

    for (const row of targetRows) {
      const sug = getActiveSuggestionForRow(row);
      if (!sug) continue;
      const key = `${sug.sourceType}:${sug.sourceId}`;
      const codeKey = sug.kode.toLowerCase().trim();
      if (sug.alreadyLinkedElsewhere || usedKeys.has(key) || usedKeys.has(codeKey)) {
        skippedDuplicate += 1;
        continue;
      }
      usedKeys.add(key);
      usedKeys.add(codeKey);
      appliedMap.set(row.mutasi.id, buildLinkedTransactionFromSuggestion(sug));
    }

    if (appliedMap.size === 0) {
      onShowToast?.(
        skippedDuplicate > 0
          ? 'Semua kandidat terpilih berpotensi duplikat dan perlu verifikasi manual.'
          : 'Tidak ada mutasi yang memenuhi syarat konfirmasi batch.'
      );
      return;
    }

    const updated = mutasiItems.map((m) => {
      const linkToAdd = appliedMap.get(m.id);
      if (!linkToAdd) return m;
      return {
        ...m,
        linkedTransactions: [...(m.linkedTransactions || []), linkToAdd],
      };
    });

    onUpdateMutasiItems(updated);
    setCheckedMutasiIds([]);

    dispatchAuditEvent({
      module: 'MUTASI',
      recordId: `batch-reconcile-${Date.now()}`,
      recordTitle: `Rekonsiliasi Batch (${appliedMap.size} mutasi)`,
      actionType: 'Ubah',
      field: 'Rekonsiliasi Massal',
      oldValue: `${appliedMap.size} mutasi belum penuh`,
      newValue: `${appliedMap.size} tautan baru (${modeLabel})`,
      alasan: `Konfirmasi otomatis batch${skippedDuplicate > 0 ? `, ${skippedDuplicate} dilewati karena pengaman anti-duplikasi` : ''}`,
      author: currentActorName,
    });

    const feedback =
      skippedDuplicate > 0
        ? `${appliedMap.size} mutasi berhasil dihubungkan (${skippedDuplicate} berpotensi ganda dilewati untuk review manual).`
        : `${appliedMap.size} mutasi berhasil dihubungkan sekaligus.`;
    setLastBatchActionMsg(feedback);
    onShowToast?.(feedback);
  };

  // Manual link save handler from ModalHubungkanMutasi
  const handleSaveManualLink = (mutasiId: string, link: MutasiLinkedTransaction) => {
    const target = mutasiItems.find((m) => m.id === mutasiId);
    const updated = mutasiItems.map((m) =>
      m.id === mutasiId
        ? { ...m, linkedTransactions: [...(m.linkedTransactions || []), link] }
        : m
    );
    onUpdateMutasiItems(updated);

    if (target) {
      dispatchAuditEvent({
        module: 'MUTASI',
        recordId: mutasiId,
        recordTitle: `${target.bankAccount} · ${target.date}`,
        actionType: 'Ubah',
        field: 'Tautan Manual / Split',
        oldValue: `${target.linkedTransactions?.length || 0} tautan`,
        newValue: `${link.kode} (${formatRpId(Math.abs(link.nominalAkhir))})`,
        alasan: 'Koneksi manual / split melalui Pusat Rekonsiliasi',
        author: currentActorName,
      });
    }
    onShowToast?.(`Tautan "${link.kode}" berhasil ditambahkan.`);
  };

  // Unlink individual linked transaction
  const handleUnlinkTransaction = (mutasi: MutasiItem, linkId: string) => {
    const removedLink = (mutasi.linkedTransactions || []).find((l) => l.id === linkId);
    const updated = mutasiItems.map((m) =>
      m.id === mutasi.id
        ? {
            ...m,
            linkedTransactions: (m.linkedTransactions || []).filter((l) => l.id !== linkId),
          }
        : m
    );
    onUpdateMutasiItems(updated);

    if (removedLink) {
      dispatchAuditEvent({
        module: 'MUTASI',
        recordId: mutasi.id,
        recordTitle: `${mutasi.bankAccount} · ${mutasi.date}`,
        actionType: 'Ubah',
        field: 'Putus Tautan Mutasi',
        oldValue: `${removedLink.kode} (${formatRpId(Math.abs(removedLink.nominalAkhir))})`,
        newValue: 'Terputus',
        alasan: 'Pembatalan tautan dari Pusat Rekonsiliasi Mutasi',
        author: currentActorName,
      });
    }
    onShowToast?.(`Tautan "${removedLink?.kode || '-'}" dilepas dari mutasi.`);
  };

  const handleDismissSuggestion = (mutasiId: string) => {
    setDismissedIds((prev) => (prev.includes(mutasiId) ? prev : [...prev, mutasiId]));
    setCheckedMutasiIds((prev) => prev.filter((id) => id !== mutasiId));
    onShowToast?.('Saran otomatis untuk mutasi ini disembunyikan sementara.');
  };

  const handleRestoreAllDismissed = () => {
    setDismissedIds([]);
    onShowToast?.('Semua saran yang diabaikan telah dipulihkan.');
  };

  const activeFilterLabel = useMemo(() => {
    const bankLabel = selectedBank === 'ALL' ? 'Semua Rekening' : selectedBank;
    const typeLabel = typeFilter === 'ALL' ? 'CR & DB' : typeFilter;
    const tabMap: Record<StatusTab, string> = {
      ready: 'Siap 1-Klik',
      partial: 'Selisih Alokasi',
      unmatched: 'Belum Ada Kandidat',
      connected: 'Sudah Terhubung',
      all: 'Semua Mutasi',
    };
    return `${bankLabel} · ${typeLabel} · ${tabMap[activeTab]}`;
  }, [selectedBank, typeFilter, activeTab]);

  const handleExportCsv = () => {
    const filename = exportReconciliationCsv(visibleRows, activeFilterLabel);
    onShowToast?.(`Ekspor CSV berhasil (${filename}).`);
  };

  const handleExportPdf = () => {
    const filename = exportReconciliationPdf(digest, visibleRows, activeFilterLabel);
    onShowToast?.(`Ekspor PDF berhasil (${filename}).`);
  };

  return (
    <div className="space-y-5 font-['Plus_Jakarta_Sans',sans-serif] text-slate-900 dark:text-slate-100">
      {/* ================= TOP ACTION HEADER ================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-[#05828e] dark:text-teal-400 uppercase tracking-wider">
              Keuangan &amp; Rekonsiliasi
            </span>
            <span>·</span>
            <span className="font-mono tabular-nums">
              {digest.totalCount} mutasi tercatat
            </span>
            <span>·</span>
            <span>4 modul transaksi + pengeluaran</span>
          </div>
          <h2 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Pusat Rekonsiliasi Otomatis Mutasi Bank
          </h2>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Verifikasi kecocokan mutasi bank dengan konfirmasi 1-klik, deteksi selisih split, dan ekspor laporan CSV atau PDF.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateView('mutasi')}
            className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Mutasi Bank</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateView('rincianMutasi')}
            className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Rincian Mutasi</span>
            <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={visibleRows.length === 0}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={digest.totalCount === 0}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 disabled:opacity-50 text-white flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Ekspor PDF</span>
          </button>
        </div>
      </div>

      {/* ================= KPI SUMMARY PANEL ================= */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        {/* KPI 1: Reconciliation Coverage */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Tingkat Rekonsiliasi
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {digest.reconciledRatePct}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              ({digest.connectedExactCount + digest.connectedPartialCount}/{digest.totalCount} baris)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.min(100, Math.max(0, digest.reconciledRatePct))}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums truncate">
            {formatRpId(digest.reconciledAmount)} / {formatRpId(digest.totalAmount)}
          </p>
        </div>

        {/* KPI 2: Ready for 1-Click */}
        <button
          type="button"
          onClick={() => setActiveTab('ready')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-[#05828e] dark:hover:border-teal-500 rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Siap Konfirmasi 1-Klik
            </span>
            <Sparkles className="w-4 h-4 text-[#05828e] dark:text-teal-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono tabular-nums text-[#05828e] dark:text-teal-400">
              {digest.readyForOneClickCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">kandidat ditemukan</span>
          </div>
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            {digest.batchEligibleHighCount} skor &ge;80% aman konfirmasi massal
          </p>
        </button>

        {/* KPI 3: Partial / Discrepancy */}
        <button
          type="button"
          onClick={() => setActiveTab('partial')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-amber-500 rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Selisih Alokasi / Split
            </span>
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono tabular-nums text-amber-600 dark:text-amber-400">
              {digest.connectedPartialCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">mutasi perlu cek nominal</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Total tautan belum sama dengan nominal mutasi bank
          </p>
        </button>

        {/* KPI 4: Unmatched */}
        <button
          type="button"
          onClick={() => setActiveTab('unmatched')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-rose-500 rounded-2xl p-4 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Belum Ada Kandidat
            </span>
            <Link2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {digest.unmatchedCount}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">mutasi terbuka</span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Sisa belum terhubung: {formatRpId(digest.unreconciledAmount)}
          </p>
        </button>
      </div>

      {/* ================= CROSS-LAYER AUDIT RADAR & 1-CLICK FIXES ================= */}
      <ReconciliationJournalAuditPanel
        mode="mutasi"
        digest={crossLayerDigest}
        mutasiItems={mutasiItems}
        onUpdateMutasiItems={onUpdateMutasiItems}
        onOpenManualMutasiModal={(mut) => setModalMutasi(mut)}
        onNavigateView={onNavigateView}
        onShowToast={onShowToast}
        currentActorName={currentActorName}
      />

      {/* ================= INTEGRATED REKENING, MUTASI, RINCIAN & 2-WAY CONNECTION CONTROL ================= */}
      <MutasiRekeningKoneksiControlPanel
        mode="rekonsiliasi"
        rekeningList={rekeningList}
        mutasiItems={mutasiItems}
        salurOrders={salurOrders}
        donasiOrders={donasiOrders}
        transaksiAjarList={transaksiAjarList}
        pengeluaranList={pengeluaranList}
        currentActorName={currentActorName}
        onUpdateRekeningList={onUpdateRekeningList}
        onUpdateMutasiItems={onUpdateMutasiItems}
        onUpdateSalurOrders={onUpdateSalurOrders}
        onUpdateDonasiOrders={onUpdateDonasiOrders}
        onUpdateTransaksiAjar={onUpdateTransaksiAjar}
        onUpdatePengeluaranList={onUpdatePengeluaranList}
        onSelectBankFilter={(bankName) => setSelectedBank(bankName)}
        onOpenConnectModal={(mut) => setModalMutasi(mut)}
        onNavigateView={onNavigateView}
        onShowToast={onShowToast}
      />

      {/* ================= BANK & MODULE BREAKDOWN SUMMARY PANEL ================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Ringkasan Lintas Rekening Bank &amp; Sebaran Modul
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              · Klik baris rekening untuk langsung memfilter tabel
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowBankBreakdown((prev) => !prev)}
            className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <span>{showBankBreakdown ? 'Ringkas' : 'Tampilkan'}</span>
            {showBankBreakdown ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {showBankBreakdown && (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Rekening Bank</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Mutasi</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Terhubung Tepat</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Siap 1-Klik</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Selisih</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Belum Cocok</th>
                    <th className="px-3 py-2.5 font-semibold text-right">Total Nominal</th>
                    <th className="px-4 py-2.5 font-semibold text-right">Terekonsiliasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {digest.bankSummaries.map((b) => {
                    const isActiveBank = selectedBank === b.bankAccount;
                    return (
                      <tr
                        key={b.bankAccount}
                        onClick={() =>
                          setSelectedBank(isActiveBank ? 'ALL' : b.bankAccount)
                        }
                        className={`transition-colors cursor-pointer ${
                          isActiveBank
                            ? 'bg-teal-50/70 dark:bg-teal-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-white">
                          <span className="inline-flex items-center gap-1.5">
                            <span>{b.bankAccount}</span>
                            {isActiveBank && (
                              <span className="text-[11px] font-semibold text-[#05828e] dark:text-teal-400">
                                (Aktif)
                              </span>
                            )}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {b.totalCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                          {b.connectedExactCount} ({b.reconciledCountPct}%)
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#05828e] dark:text-teal-400 font-semibold">
                          {b.suggestedHighCount + b.suggestedMediumCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                          {b.connectedPartialCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                          {b.unmatchedCount}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatRpId(b.totalAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                          {formatRpId(b.reconciledAmount)}{' '}
                          <span className="text-slate-500 dark:text-slate-400 font-normal">
                            ({b.reconciledAmountPct}%)
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Module linkage coverage strip (clean plain text with · separators) */}
            <div className="px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/30 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Sebaran Tautan per Modul:
              </span>
              {digest.moduleBreakdowns.map((mod) => (
                <span
                  key={mod.sourceType}
                  className="text-slate-600 dark:text-slate-400 font-mono tabular-nums"
                >
                  <span className="font-sans font-semibold text-slate-800 dark:text-slate-200">
                    {mod.label}
                  </span>{' '}
                  {mod.linkedCount}x · {formatRpId(mod.linkedAmount)}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* ================= BATCH ACTION FEEDBACK BANNER ================= */}
      {lastBatchActionMsg && (
        <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-800 dark:text-emerald-300">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="font-medium">{lastBatchActionMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setLastBatchActionMsg(null)}
            className="text-emerald-700 dark:text-emerald-400 hover:opacity-75 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ================= WORKSPACE TABS, FILTERS & BATCH CONFIRM ================= */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {/* Filter & Tab Header */}
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3.5">
          {/* Segmented Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { id: 'ready', label: 'Siap 1-Klik', count: tabCounts.ready },
                  { id: 'partial', label: 'Selisih Alokasi', count: tabCounts.partial },
                  { id: 'unmatched', label: 'Belum Ada Kandidat', count: tabCounts.unmatched },
                  { id: 'connected', label: 'Sudah Terhubung', count: tabCounts.connected },
                  { id: 'all', label: 'Semua Mutasi', count: tabCounts.all },
                ] as { id: StatusTab; label: string; count: number }[]
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      setCheckedMutasiIds([]);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className="font-mono tabular-nums text-[11px] opacity-80">
                      ({tab.count})
                    </span>
                  </button>
                );
              })}
            </div>

            {/* One-Click Batch Actions */}
            <div className="flex flex-wrap items-center gap-2">
              {dismissedIds.length > 0 && (
                <button
                  type="button"
                  onClick={handleRestoreAllDismissed}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Pulihkan {dismissedIds.length} Diabaikan</span>
                </button>
              )}

              {checkedMutasiIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const checkedRows = visibleRows.filter((r) =>
                      checkedMutasiIds.includes(r.mutasi.id)
                    );
                    handleBatchConfirm(checkedRows, 'Pilihan Manual');
                  }}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Konfirmasi Terpilih ({checkedMutasiIds.length})</span>
                </button>
              )}

              <button
                type="button"
                disabled={batchEligibleRows.length === 0}
                onClick={() =>
                  handleBatchConfirm(batchEligibleRows, 'Otomatis Skor Tinggi >=80%')
                }
                title="Konfirmasi seluruh saran berskor >= 80% yang tidak berpotensi duplikat"
                className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#05828e] hover:bg-[#046c76] disabled:opacity-45 disabled:cursor-not-allowed text-white flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  Konfirmasi Semua Skor Tinggi ({batchEligibleRows.length})
                </span>
              </button>
            </div>
          </div>

          {/* Search & Secondary Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex-1 min-w-[220px] flex items-center gap-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-1.5">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari keterangan bank, nominal, kode order, atau nama donatur/customer..."
                className="w-full bg-transparent text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={selectedBank}
              onChange={(e) => setSelectedBank(e.target.value)}
              aria-label="Filter Rekening Bank"
              className="text-xs font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2 text-slate-700 dark:text-slate-200 outline-none focus:border-[#05828e] cursor-pointer"
            >
              <option value="ALL">Semua Rekening ({bankOptions.length})</option>
              {bankOptions.map((bank) => (
                <option key={bank} value={bank}>
                  {bank}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-0.5 text-xs">
              {(['ALL', 'CR', 'DB'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-2.5 py-1 rounded-lg font-semibold transition-colors cursor-pointer ${
                    typeFilter === t
                      ? 'bg-[#05828e] text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {t === 'ALL' ? 'Semua' : t === 'CR' ? 'CR (Masuk)' : 'DB (Keluar)'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Select-all header strip when confirmable rows exist */}
        {visibleConfirmableIds.length > 0 && (
          <div className="px-4 py-2 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allVisibleSelected}
                onChange={toggleSelectAllVisible}
                className="w-3.5 h-3.5 rounded accent-[#05828e] cursor-pointer"
              />
              <span className="font-medium">
                Pilih semua baris siap konfirmasi di tab ini ({visibleConfirmableIds.length})
              </span>
            </label>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Anti-duplikasi aktif: transaksi yang sudah tertaut di mutasi lain ditandai merah dan dilewati dari batch otomatis.
            </span>
          </div>
        )}

        {/* ================= RECONCILIATION COMPARISON ROWS ================= */}
        {visibleRows.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-2">
            <CheckCircle2 className="w-9 h-9 text-emerald-500 mx-auto opacity-80" />
            <h4 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              Tidak ada baris mutasi pada filter &ldquo;{activeFilterLabel}&rdquo;
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {activeTab === 'ready'
                ? 'Seluruh mutasi dengan saran otomatis saat ini sudah ditangani. Periksa tab Selisih Alokasi atau Belum Ada Kandidat jika masih ada mutasi terbuka.'
                : 'Ubah filter rekening, tipe CR/DB, atau kata kunci pencarian untuk melihat mutasi lainnya.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {visibleRows.map((row) => {
              const activeSug = getActiveSuggestionForRow(row);
              const isChecked = checkedMutasiIds.includes(row.mutasi.id);
              const links = row.mutasi.linkedTransactions || [];

              return (
                <div
                  key={row.mutasi.id}
                  className="p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* LEFT: MUTASI BANK (5 cols) */}
                    <div className="lg:col-span-5 flex items-start gap-3">
                      {activeSug && (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectRow(row.mutasi.id)}
                          aria-label={`Pilih mutasi ${row.mutasi.id}`}
                          className="mt-1 w-4 h-4 rounded accent-[#05828e] cursor-pointer shrink-0"
                        />
                      )}

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {row.mutasi.bankAccount}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {row.mutasi.date}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span
                            className={`inline-flex items-center gap-0.5 font-mono font-bold ${
                              row.mutasi.type === 'CR'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {row.mutasi.type === 'CR' ? (
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            )}
                            {row.mutasi.type}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {getStatusLabelIndo(row.status)}
                          </span>
                        </div>

                        <div className="text-base font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                          {formatRpId(row.mutasi.amount)}
                        </div>

                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed break-words">
                          {row.mutasi.keteranganBank}
                        </p>

                        {row.mutasi.catatan && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Catatan: {row.mutasi.catatan}
                          </p>
                        )}

                        {row.status === 'connected_partial' && (
                          <div className="text-xs font-medium text-amber-700 dark:text-amber-400 font-mono tabular-nums">
                            Teralokasi {formatRpId(row.allocatedAmount)} · Selisih{' '}
                            {row.discrepancySigned > 0 ? '+' : '-'}
                            {formatRpId(row.discrepancyAmount)}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* RIGHT: CANDIDATE / LINKED TRANSACTIONS + ACTIONS (7 cols) */}
                    <div className="lg:col-span-7 flex flex-col justify-between gap-3">
                      {/* Existing linked transactions if any */}
                      {links.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Tautan Terhubung ({links.length})
                          </div>
                          <div className="space-y-1.5">
                            {links.map((link) => (
                              <div
                                key={link.id}
                                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-bold text-slate-900 dark:text-white font-mono">
                                      {link.kode}
                                    </span>
                                    <span className="text-slate-400">·</span>
                                    <span className="uppercase text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                                      {link.sourceType || 'lainnya'}
                                    </span>
                                    <span className="text-slate-400">·</span>
                                    <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                                      {formatRpId(Math.abs(link.nominalAkhir))}
                                    </span>
                                  </div>
                                  {link.keterangan && (
                                    <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                      {link.keterangan}
                                    </p>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleUnlinkTransaction(row.mutasi, link.id)}
                                  title="Lepas tautan transaksi ini dari mutasi"
                                  className="px-2 py-1 rounded-lg text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-100/70 dark:hover:bg-rose-950/50 flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <Unlink className="w-3 h-3" />
                                  <span>Putus</span>
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Active auto-match suggestion card */}
                      {activeSug && (
                        <div
                          className={`rounded-xl border p-3 space-y-2 ${
                            activeSug.alreadyLinkedElsewhere
                              ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-950/20'
                              : activeSug.score >= 80
                              ? 'border-teal-200 dark:border-teal-900/70 bg-teal-50/40 dark:bg-teal-950/20'
                              : 'border-amber-200 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/20'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span
                                  className={`font-mono tabular-nums font-extrabold ${
                                    activeSug.score >= 80
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  Skor {activeSug.score}%
                                </span>
                                <span className="text-slate-400">·</span>
                                <span className="font-bold text-[#05828e] dark:text-teal-400">
                                  {SOURCE_MODULE_LABEL[activeSug.sourceType]}
                                </span>
                                <span className="text-slate-400">·</span>
                                <span className="font-mono font-bold text-slate-900 dark:text-white">
                                  {activeSug.kode}
                                </span>
                              </div>

                              <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                                {activeSug.displayName}{' '}
                                <span className="text-slate-400 font-normal">·</span>{' '}
                                <span className="font-mono tabular-nums">
                                  {formatRpId(activeSug.nominal)}
                                </span>
                                {activeSug.dateStr && (
                                  <>
                                    <span className="text-slate-400 font-normal"> · </span>
                                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 font-normal">
                                      {activeSug.dateStr}
                                    </span>
                                  </>
                                )}
                              </div>

                              <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                {activeSug.subtitle} · {activeSug.reasons.join(' · ')}
                              </div>

                              {activeSug.alreadyLinkedElsewhere && (
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                  <span>
                                    Peringatan duplikasi: transaksi ini sudah terhubung di mutasi bank lain. Verifikasi manual sebelum menautkan ulang.
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Alternative candidate switcher if multiple suggestions exist */}
                            {row.allSuggestions.length > 1 && (
                              <select
                                value={activeSug.id}
                                onChange={(e) =>
                                  setSelectedSuggestionByMutasi((prev) => ({
                                    ...prev,
                                    [row.mutasi.id]: e.target.value,
                                  }))
                                }
                                aria-label="Pilih kandidat alternatif"
                                className="text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 text-slate-700 dark:text-slate-200 outline-none max-w-[210px] cursor-pointer"
                              >
                                {row.allSuggestions.map((alt) => (
                                  <option key={alt.id} value={alt.id}>
                                    [{alt.score}%] {alt.kode} · {formatRpId(alt.nominal)}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        </div>
                      )}

                      {!activeSug && links.length === 0 && (
                        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-3 py-2.5 text-xs text-slate-500 dark:text-slate-400">
                          Belum ada kandidat otomatis di atas skor minimum (60%). Gunakan tombol Hubungkan Manual untuk memilih transaksi atau mencatat biaya admin / split.
                        </div>
                      )}

                      {/* Row Action Buttons */}
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {row.status === 'connected_partial' &&
                          row.discrepancyAmount > 1 &&
                          row.discrepancyAmount <= BANK_FEE_AUTO_TOLERANCE &&
                          !links.some((l) => l.sourceType === 'fee') && (
                            <button
                              type="button"
                              onClick={() => {
                                const adjLink = buildBankFeeAdjustmentLink(
                                  row.mutasi,
                                  row.discrepancySigned
                                );
                                const updated = mutasiItems.map((m) =>
                                  m.id === row.mutasi.id
                                    ? {
                                        ...m,
                                        linkedTransactions: [
                                          ...(m.linkedTransactions || []),
                                          adjLink,
                                        ],
                                      }
                                    : m
                                );
                                onUpdateMutasiItems(updated);
                                onShowToast?.(
                                  `Selisih ${formatRpId(row.discrepancyAmount)} dicatat sebagai ${adjLink.kode} (1-klik).`
                                );
                              }}
                              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                Catat Selisih {formatRpId(row.discrepancyAmount)} (1-Klik)
                              </span>
                            </button>
                          )}

                        {activeSug && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDismissSuggestion(row.mutasi.id)}
                              className="px-2.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              Abaikan
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOneClickConfirm(row)}
                              className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-[#05828e] hover:bg-[#046c76] text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Konfirmasi 1-Klik</span>
                            </button>
                          </>
                        )}

                        <button
                          type="button"
                          onClick={() => setModalMutasi(row.mutasi)}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5 text-[#05828e] dark:text-teal-400" />
                          <span>
                            {links.length > 0 ? 'Split / Tambah Tautan' : 'Hubungkan Manual'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ================= MANUAL / SPLIT LINK MODAL ================= */}
      <ModalHubungkanMutasi
        isOpen={Boolean(modalMutasi)}
        onClose={() => setModalMutasi(null)}
        mutasi={modalMutasi}
        allMutasiItems={mutasiItems}
        salurOrders={salurOrders}
        transaksiAjarList={transaksiAjarList}
        donasiOrders={donasiOrders}
        pengeluaranList={pengeluaranList}
        onSaveLink={handleSaveManualLink}
        onShowToast={onShowToast}
      />
    </div>
  );
};
