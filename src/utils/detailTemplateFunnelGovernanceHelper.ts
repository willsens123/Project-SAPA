import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import {
  FunnelingGroupCard,
  FunnelingMemberItem,
  JenisGroupFunnelingItem,
  countIdentitasInGroup,
  loadFunnelingGroups,
  loadFunnelingMembers,
  loadJenisGroupFunneling,
  saveFunnelingGroups,
} from '../funnelingData';
import {
  ensureAllRecipientsInDetailRows,
  loadListPM,
  saveListPM,
} from '../listPMData';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  TEMPLATE_PM_UPDATED_EVENT,
  loadTemplatePM,
  saveTemplatePM,
} from '../templatePMData';
import { ListPMDetailRow, ListPMItem, TemplatePMItem } from '../types';
import { dispatchAuditEvent } from './auditEventBus';
import {
  findMatchingTransaction,
  rowHasContactItem,
} from './pmTransactionChecker';

export const DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT =
  'yppln_detail_template_funnel_updated';

export type DetailTemplateFunnelPillar =
  | 'detail_pm'
  | 'template_pm'
  | 'group_funneling';

export type DetailTemplateFunnelSeverity = 'critical' | 'warning' | 'info';

export interface DetailTemplateFunnelIssue {
  id: string;
  pillar: DetailTemplateFunnelPillar;
  severity: DetailTemplateFunnelSeverity;
  title: string;
  detail: string;
  recommendation: string;
  entityRef: string;
  canAutoFix: boolean;
  fixActionKey?: string;
}

export interface DetailPmEvaluatedSummary {
  pendingTxUpgradeCount: number;
  pendingTxDowngradeCount: number;
  duplicateRowCount: number;
  missingRecipientRowCount: number;
  progressDrift: boolean;
  expectedProgress: number;
  storedProgress: number;
  evaluatedRows: ListPMDetailRow[];
}

export interface DetailTemplateFunnelDigest {
  detailPmIssues: DetailTemplateFunnelIssue[];
  templatePmIssues: DetailTemplateFunnelIssue[];
  funnelingGroupIssues: DetailTemplateFunnelIssue[];
  allIssues: DetailTemplateFunnelIssue[];
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  totalIssueCount: number;
  criticalCount: number;
  autoFixableCount: number;
  detailSummary: DetailPmEvaluatedSummary | null;
  orphanGroupIds: string[];
  emptyGroupIds: string[];
  countDriftGroupIds: string[];
  duplicateGroupNames: string[];
  duplicateTemplateNames: string[];
}

export interface BuildDetailTemplateFunnelDigestParams {
  activePmItem?: ListPMItem | null;
  listPMItems?: ListPMItem[];
  salurOrders?: SalurOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  donasiOrders?: DonasiOrder[];
  templatePMList?: TemplatePMItem[];
  funnelingGroups?: FunnelingGroupCard[];
  funnelingMembers?: FunnelingMemberItem[];
  jenisGroupList?: JenisGroupFunnelingItem[];
}

const INDONESIAN_MONTHS_SHORT = [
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

export function formatTodayIndonesianShort(): string {
  const now = new Date();
  return `${now.getDate()} ${INDONESIAN_MONTHS_SHORT[now.getMonth()]} ${now.getFullYear()}`;
}

export function formatNowIndonesianTimestamp(): string {
  const now = new Date();
  return `${now.getDate()} ${INDONESIAN_MONTHS_SHORT[now.getMonth()]} ${now.getFullYear()} ${String(
    now.getHours()
  ).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Unified campaign progress formula matching Pipeline List PM & Audit helpers:
 * counts both 'done_teal' (verified conversion) and 'done_gray' (sent).
 */
export function computeUnifiedPmProgress(rows: ListPMDetailRow[]): number {
  if (!rows || rows.length === 0) return 0;
  const doneCount = rows.filter(
    (r) => r.status === 'done_teal' || r.status === 'done_gray'
  ).length;
  return Math.round((doneCount / rows.length) * 100);
}

export function emitDetailTemplateFunnelUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT)
  );
}

export function subscribeDetailTemplateFunnelEvents(
  listener: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const events = [
    DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT,
    TEMPLATE_PM_UPDATED_EVENT,
    'list_pm_updated',
    'funneling_data_changed',
  ];
  events.forEach((ev) => window.addEventListener(ev, listener));
  return () => {
    events.forEach((ev) => window.removeEventListener(ev, listener));
  };
}

/**
 * Safe clipboard helper that handles iframe permission restrictions gracefully.
 */
export async function safeCopyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for sandboxed iframes
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

function normKey(raw?: string): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normDigits(raw?: string): string {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.startsWith('62')) return `0${d.slice(2)}`;
  return d;
}

function getRowIdentityDedupeKey(row: ListPMDetailRow): string {
  const idPart = normKey(row.identitasId);
  if (idPart) return `id:${idPart}`;
  const codePart = normKey(row.codeId);
  if (codePart) return `code:${codePart}`;
  const phonePart = normDigits(row.nomorHp);
  if (phonePart.length >= 8) return `hp:${phonePart}`;
  return `name:${normKey(row.nama)}`;
}

const STATUS_RANK: Record<ListPMDetailRow['status'], number> = {
  done_teal: 4,
  done_gray: 3,
  menolak: 2,
  pending: 1,
};

function hasUnbalancedBrackets(text: string): boolean {
  let curly = 0;
  let square = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '{') curly++;
    else if (ch === '}') {
      curly--;
      if (curly < 0) return true;
    } else if (ch === '[') square++;
    else if (ch === ']') {
      square--;
      if (square < 0) return true;
    }
  }
  return curly !== 0 || square !== 0;
}

function hasMixedPlaceholderStyles(text: string): boolean {
  const hasCurly = /\{[^{}]+\}/.test(text);
  const hasSquare = /\[[^[\]]+\]/.test(text);
  return hasCurly && hasSquare;
}

function expectedTemplateInitial(namaTemplate: string): string {
  const match = String(namaTemplate || '').trim().match(/[A-Za-z0-9]/);
  return match ? match[0].toUpperCase() : 'T';
}

export function evaluateDetailPmReadOnly(
  item: ListPMItem,
  salurOrders: SalurOrder[] = [],
  transaksiAjarList: TransaksiAjarItem[] = [],
  donasiOrders: DonasiOrder[] = []
): DetailPmEvaluatedSummary {
  const rows = ensureAllRecipientsInDetailRows(item);
  const storedRowsLen = item.detailRows?.length ?? 0;
  const missingRecipientRowCount = Math.max(0, rows.length - storedRowsLen);

  let pendingTxUpgradeCount = 0;
  let pendingTxDowngradeCount = 0;

  const evaluatedRows = rows.map((r) => {
    if (r.status === 'menolak') return r;
    if (r.status === 'pending' && !r.sentAt) return r;

    if (rowHasContactItem(r)) {
      const match = findMatchingTransaction(
        r,
        salurOrders,
        transaksiAjarList,
        donasiOrders
      );
      if (match) {
        if (r.status !== 'done_teal' || !r.matchedTransaction) {
          pendingTxUpgradeCount += 1;
          return {
            ...r,
            status: 'done_teal' as const,
            matchedTransaction: match,
          };
        }
      } else {
        if (r.isManualStatus && r.status === 'done_teal') {
          return r;
        }
        if (r.status === 'done_teal') {
          pendingTxDowngradeCount += 1;
          return {
            ...r,
            status: 'done_gray' as const,
            matchedTransaction: undefined,
          };
        }
      }
    }
    return r;
  });

  const seenKeys = new Map<string, number>();
  rows.forEach((r) => {
    const k = getRowIdentityDedupeKey(r);
    seenKeys.set(k, (seenKeys.get(k) || 0) + 1);
  });
  let duplicateRowCount = 0;
  seenKeys.forEach((cnt) => {
    if (cnt > 1) duplicateRowCount += cnt - 1;
  });

  const expectedProgress = computeUnifiedPmProgress(rows);
  const storedProgress = item.progressPercent ?? 0;
  const progressDrift = rows.length > 0 && expectedProgress !== storedProgress;

  return {
    pendingTxUpgradeCount,
    pendingTxDowngradeCount,
    duplicateRowCount,
    missingRecipientRowCount,
    progressDrift,
    expectedProgress,
    storedProgress,
    evaluatedRows,
  };
}

export function buildDetailTemplateFunnelDigest(
  params: BuildDetailTemplateFunnelDigestParams = {}
): DetailTemplateFunnelDigest {
  const listPMItems = params.listPMItems ?? loadListPM();
  const salurOrders = params.salurOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const templatePMList = params.templatePMList ?? loadTemplatePM();
  const funnelingGroups = params.funnelingGroups ?? loadFunnelingGroups();
  const funnelingMembers = params.funnelingMembers ?? loadFunnelingMembers();
  const jenisGroupList =
    params.jenisGroupList && params.jenisGroupList.length > 0
      ? params.jenisGroupList
      : loadJenisGroupFunneling();

  const detailPmIssues: DetailTemplateFunnelIssue[] = [];
  const templatePmIssues: DetailTemplateFunnelIssue[] = [];
  const funnelingGroupIssues: DetailTemplateFunnelIssue[] = [];

  // =========================================================================
  // PILAR 1: DETAIL LIST PM (Zero Write-on-Mount, Unified Progress, Dup Rows)
  // =========================================================================
  let detailSummary: DetailPmEvaluatedSummary | null = null;
  const targetPmItems = params.activePmItem
    ? [params.activePmItem]
    : listPMItems;

  if (params.activePmItem) {
    detailSummary = evaluateDetailPmReadOnly(
      params.activePmItem,
      salurOrders,
      transaksiAjarList,
      donasiOrders
    );

    if (
      detailSummary.pendingTxUpgradeCount > 0 ||
      detailSummary.pendingTxDowngradeCount > 0
    ) {
      detailPmIssues.push({
        id: `dpm-tx-sync-${params.activePmItem.id}`,
        pillar: 'detail_pm',
        severity: 'warning',
        title: `${
          detailSummary.pendingTxUpgradeCount +
          detailSummary.pendingTxDowngradeCount
        } status baris siap disinkronkan dengan transaksi`,
        detail: [
          detailSummary.pendingTxUpgradeCount > 0
            ? `${detailSummary.pendingTxUpgradeCount} baris cocok transaksi → Done (Tosca)`
            : '',
          detailSummary.pendingTxDowngradeCount > 0
            ? `${detailSummary.pendingTxDowngradeCount} baris tanpa transaksi → Done (Abu-abu)`
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
        recommendation:
          'Penulisan otomatis saat membuka halaman telah dihentikan. Klik Perbaiki 1-Klik untuk menyimpan secara eksplisit.',
        entityRef: params.activePmItem.proyekSapa,
        canAutoFix: true,
        fixActionKey: 'sync_detail_tx',
      });
    }

    if (detailSummary.missingRecipientRowCount > 0) {
      detailPmIssues.push({
        id: `dpm-missing-rows-${params.activePmItem.id}`,
        pillar: 'detail_pm',
        severity: 'warning',
        title: `${detailSummary.missingRecipientRowCount} penerima belum tersimpan di baris Detail PM`,
        detail:
          'Sebagian target dari daftar penerima hanya tampil sementara di layar dan belum ditulis ke detailRows.',
        recommendation: 'Sinkronkan baris penerima ke penyimpanan dengan 1 klik.',
        entityRef: params.activePmItem.proyekSapa,
        canAutoFix: true,
        fixActionKey: 'sync_detail_rows',
      });
    }

    if (detailSummary.duplicateRowCount > 0) {
      detailPmIssues.push({
        id: `dpm-dup-rows-${params.activePmItem.id}`,
        pillar: 'detail_pm',
        severity: 'critical',
        title: `${detailSummary.duplicateRowCount} target duplikat dalam kampanye ini`,
        detail:
          'Terdapat baris penerima dengan Identitas ID, Code ID, atau nomor HP yang sama.',
        recommendation:
          'Gabungkan target duplikat dengan mempertahankan status paling maju.',
        entityRef: params.activePmItem.proyekSapa,
        canAutoFix: true,
        fixActionKey: 'dedupe_detail_rows',
      });
    }

    if (detailSummary.progressDrift) {
      detailPmIssues.push({
        id: `dpm-prog-drift-${params.activePmItem.id}`,
        pillar: 'detail_pm',
        severity: 'warning',
        title: `Angka progres kampanye (${detailSummary.storedProgress}%) berbeda dari hitungan terpadu (${detailSummary.expectedProgress}%)`,
        detail:
          'Rumus terpadu menghitung seluruh target terkirim (Done Tosca + Done Abu-abu) agar seragam dengan Pipeline PM.',
        recommendation: 'Selaraskan persentase progres kampanye dengan 1 klik.',
        entityRef: params.activePmItem.proyekSapa,
        canAutoFix: true,
        fixActionKey: 'sync_detail_progress',
      });
    }
  } else {
    // Summary scan across all List PM campaigns (for Beranda strip)
    let totalDupRows = 0;
    let totalMissingStoredRows = 0;
    let totalPendingTxSync = 0;

    targetPmItems.forEach((pm) => {
      const s = evaluateDetailPmReadOnly(
        pm,
        salurOrders,
        transaksiAjarList,
        donasiOrders
      );
      totalDupRows += s.duplicateRowCount;
      totalMissingStoredRows += s.missingRecipientRowCount;
      totalPendingTxSync +=
        s.pendingTxUpgradeCount + s.pendingTxDowngradeCount;
    });

    if (totalDupRows > 0) {
      detailPmIssues.push({
        id: 'dpm-all-dup-rows',
        pillar: 'detail_pm',
        severity: 'critical',
        title: `${totalDupRows} target penerima duplikat lintas kampanye Detail PM`,
        detail: 'Berisiko mengirim pesan broadcast ganda ke kontak yang sama.',
        recommendation: 'Jalankan perbaikan 1-klik untuk menggabungkan baris ganda.',
        entityRef: `${totalDupRows} baris`,
        canAutoFix: true,
        fixActionKey: 'dedupe_detail_rows',
      });
    }
    if (totalMissingStoredRows > 0) {
      detailPmIssues.push({
        id: 'dpm-all-missing-rows',
        pillar: 'detail_pm',
        severity: 'warning',
        title: `${totalMissingStoredRows} baris penerima belum dipersistensikan di detailRows`,
        detail: 'Sinkronisasi eksplisit memastikan data tidak bergantung pada evaluasi saat dibuka.',
        recommendation: 'Simpan & selaraskan baris Detail PM dengan 1 klik.',
        entityRef: `${totalMissingStoredRows} baris`,
        canAutoFix: true,
        fixActionKey: 'sync_detail_rows',
      });
    }
    if (totalPendingTxSync > 0) {
      detailPmIssues.push({
        id: 'dpm-all-tx-sync',
        pillar: 'detail_pm',
        severity: 'info',
        title: `${totalPendingTxSync} baris Detail PM menunggu konfirmasi sinkronisasi transaksi`,
        detail: 'Hasil pencocokan transaksi hanya diperbarui saat pengguna menjalankan sinkronisasi.',
        recommendation: 'Buka Detail PM atau klik Sinkronkan untuk memperbarui status.',
        entityRef: `${totalPendingTxSync} baris`,
        canAutoFix: true,
        fixActionKey: 'sync_detail_tx',
      });
    }
  }

  // =========================================================================
  // PILAR 2: TEMPLATE PM (Placeholder Syntax, Duplicates, Empty Body, Initial)
  // =========================================================================
  const tplNameCounts = new Map<string, string[]>();
  templatePMList.forEach((tpl) => {
    const cleanName = normKey(tpl.namaTemplate);
    if (cleanName) {
      const prev = tplNameCounts.get(cleanName) || [];
      prev.push(tpl.namaTemplate);
      tplNameCounts.set(cleanName, prev);
    }

    const body = String(tpl.isiPesan || '');
    if (!body.trim()) {
      templatePmIssues.push({
        id: `tpm-empty-body-${tpl.id}`,
        pillar: 'template_pm',
        severity: 'critical',
        title: `Isi pesan template "${tpl.namaTemplate}" masih kosong`,
        detail: 'Template tanpa isi pesan berisiko mengirim chat kosong saat broadcast.',
        recommendation: 'Lengkapi isi pesan melalui tombol Edit Template.',
        entityRef: tpl.namaTemplate,
        canAutoFix: false,
      });
    } else {
      if (hasUnbalancedBrackets(body)) {
        templatePmIssues.push({
          id: `tpm-bad-brackets-${tpl.id}`,
          pillar: 'template_pm',
          severity: 'critical',
          title: `Kurung variabel tidak berpasangan pada "${tpl.namaTemplate}"`,
          detail:
            'Ditemukan karakter "{" / "}" atau "[" / "]" yang terbuka atau tidak tertutup sempurna.',
          recommendation:
            'Perbaiki sintaks placeholder agar pesan tidak terkirim membawa variabel mentah.',
          entityRef: tpl.namaTemplate,
          canAutoFix: false,
        });
      }
      if (hasMixedPlaceholderStyles(body)) {
        templatePmIssues.push({
          id: `tpm-mixed-style-${tpl.id}`,
          pillar: 'template_pm',
          severity: 'info',
          title: `Gaya placeholder campuran pada "${tpl.namaTemplate}"`,
          detail:
            'Pesan menggabungkan format {Variabel} dan [Variabel] sekaligus.',
          recommendation:
            'Seragamkan gaya kurung agar penggantian otomatis WhatsApp selalu konsisten.',
          entityRef: tpl.namaTemplate,
          canAutoFix: false,
        });
      }
    }

    const expectedInit = expectedTemplateInitial(tpl.namaTemplate);
    if (tpl.namaTemplate.trim() && tpl.avatarInitial !== expectedInit) {
      templatePmIssues.push({
        id: `tpm-initial-mismatch-${tpl.id}`,
        pillar: 'template_pm',
        severity: 'info',
        title: `Inisial avatar "${tpl.avatarInitial}" tidak cocok dengan "${tpl.namaTemplate}"`,
        detail: `Seharusnya "${expectedInit}" agar pemindaian cepat daftar template konsisten.`,
        recommendation: 'Selaraskan inisial avatar dengan 1 klik.',
        entityRef: tpl.namaTemplate,
        canAutoFix: true,
        fixActionKey: 'align_template_initials',
      });
    }
  });

  const duplicateTemplateNames: string[] = [];
  tplNameCounts.forEach((names) => {
    if (names.length > 1) {
      duplicateTemplateNames.push(names[0]);
      templatePmIssues.push({
        id: `tpm-dup-name-${normKey(names[0])}`,
        pillar: 'template_pm',
        severity: 'warning',
        title: `Nama template ganda: "${names[0]}" (${names.length}x)`,
        detail: 'Nama yang sama menyulitkan tim memilih template yang benar saat broadcast.',
        recommendation: 'Ubah salah satu nama template agar unik.',
        entityRef: names[0],
        canAutoFix: false,
      });
    }
  });

  // =========================================================================
  // PILAR 3: GROUP FUNNELING (Orphan Jenis, Duplicates, Empty Groups, Drift)
  // =========================================================================
  const jenisByLower = new Map<string, JenisGroupFunnelingItem>();
  jenisGroupList.forEach((j) => {
    jenisByLower.set(normKey(j.namaJenisGroup), j);
  });

  const grpNameCounts = new Map<string, FunnelingGroupCard[]>();
  const orphanGroupIds: string[] = [];
  const emptyGroupIds: string[] = [];
  const countDriftGroupIds: string[] = [];

  funnelingGroups.forEach((grp) => {
    const gKey = normKey(grp.name);
    if (gKey) {
      const arr = grpNameCounts.get(gKey) || [];
      arr.push(grp);
      grpNameCounts.set(gKey, arr);
    }

    const jenisKey = normKey(grp.jenisGroup);
    const matchedJenis = jenisKey ? jenisByLower.get(jenisKey) : undefined;
    if (!jenisKey || !matchedJenis) {
      orphanGroupIds.push(grp.id);
      funnelingGroupIssues.push({
        id: `fg-orphan-jenis-${grp.id}`,
        pillar: 'group_funneling',
        severity: 'warning',
        title: `Jenis group "${grp.jenisGroup || '(kosong)'}" pada "${grp.name}" tidak terdaftar`,
        detail:
          'Sebelumnya group dengan jenis tak dikenal otomatis dianggap Aktif tanpa peringatan.',
        recommendation:
          'Nonaktifkan status aktif otomatis atau tautkan ulang ke Jenis Group yang valid.',
        entityRef: grp.name,
        canAutoFix: true,
        fixActionKey: 'heal_orphan_jenis',
      });
    } else if (grp.aktif !== undefined && Boolean(grp.aktif) !== Boolean(matchedJenis.aktif)) {
      funnelingGroupIssues.push({
        id: `fg-status-mismatch-${grp.id}`,
        pillar: 'group_funneling',
        severity: 'warning',
        title: `Status aktif "${grp.name}" tidak selaras dengan master "${matchedJenis.namaJenisGroup}"`,
        detail: `Kartu group bernilai ${grp.aktif ? 'Aktif' : 'Nonaktif'}, sementara master jenis bernilai ${
          matchedJenis.aktif ? 'Aktif' : 'Nonaktif'
        }.`,
        recommendation: 'Selaraskan status aktif group mengikuti master Jenis Group.',
        entityRef: grp.name,
        canAutoFix: true,
        fixActionKey: 'sync_group_status',
      });
    }

    const actualCount = countIdentitasInGroup(grp, funnelingMembers);
    const expectedLabel = `${actualCount} orang`;
    if (grp.count !== actualCount || grp.countLabel !== expectedLabel) {
      countDriftGroupIds.push(grp.id);
      funnelingGroupIssues.push({
        id: `fg-count-drift-${grp.id}`,
        pillar: 'group_funneling',
        severity: 'info',
        title: `Hitungan "${grp.name}" tersimpan ${grp.count} vs aktual ${actualCount} orang`,
        detail: 'Data ringkasan jumlah anggota pada kartu group belum tersinkron dengan keanggotaan live.',
        recommendation: 'Sinkronkan count & label kartu group dengan 1 klik.',
        entityRef: grp.name,
        canAutoFix: true,
        fixActionKey: 'sync_group_counts',
      });
    }

    if (actualCount === 0) {
      emptyGroupIds.push(grp.id);
      funnelingGroupIssues.push({
        id: `fg-empty-${grp.id}`,
        pillar: 'group_funneling',
        severity: 'info',
        title: `Group "${grp.name}" masih kosong (0 anggota)`,
        detail: 'Group tanpa anggota bisa disembunyikan sementara dengan ikon mata di toolbar.',
        recommendation: 'Tambahkan anggota atau hapus group jika sudah tidak dipakai.',
        entityRef: grp.name,
        canAutoFix: false,
      });
    }
  });

  const duplicateGroupNames: string[] = [];
  grpNameCounts.forEach((arr) => {
    if (arr.length > 1) {
      duplicateGroupNames.push(arr[0].name);
      funnelingGroupIssues.push({
        id: `fg-dup-name-${normKey(arr[0].name)}`,
        pillar: 'group_funneling',
        severity: 'critical',
        title: `Nama group ganda: "${arr[0].name}" (${arr.length}x)`,
        detail: 'Keanggotaan dan filter jarkom berisiko terpecah ke kartu group berbeda.',
        recommendation: 'Ganti nama atau hapus salah satu group duplikat secara aman.',
        entityRef: arr[0].name,
        canAutoFix: false,
      });
    }
  });

  const allIssues = [
    ...detailPmIssues,
    ...templatePmIssues,
    ...funnelingGroupIssues,
  ];

  return {
    detailPmIssues,
    templatePmIssues,
    funnelingGroupIssues,
    allIssues,
    pillar1IssueCount: detailPmIssues.length,
    pillar2IssueCount: templatePmIssues.length,
    pillar3IssueCount: funnelingGroupIssues.length,
    totalIssueCount: allIssues.length,
    criticalCount: allIssues.filter((i) => i.severity === 'critical').length,
    autoFixableCount: allIssues.filter((i) => i.canAutoFix).length,
    detailSummary,
    orphanGroupIds,
    emptyGroupIds,
    countDriftGroupIds,
    duplicateGroupNames,
    duplicateTemplateNames,
  };
}

// ============================================================================
// 1-CLICK IDEMPOTENT HEALERS (Firestore-Sanitized + Event-Driven + Audited)
// ============================================================================

function healSinglePmItem(
  item: ListPMItem,
  salurOrders: SalurOrder[],
  transaksiAjarList: TransaksiAjarItem[],
  donasiOrders: DonasiOrder[]
): {
  updated: ListPMItem;
  dedupedCount: number;
  txChangedCount: number;
  changed: boolean;
} {
  const evalSummary = evaluateDetailPmReadOnly(
    item,
    salurOrders,
    transaksiAjarList,
    donasiOrders
  );

  // Deduplicate rows keeping highest status rank & merged matchedTransaction/sentAt
  const byKey = new Map<string, ListPMDetailRow>();
  let dedupedCount = 0;

  evalSummary.evaluatedRows.forEach((row) => {
    const k = getRowIdentityDedupeKey(row);
    const existing = byKey.get(k);
    if (!existing) {
      byKey.set(k, row);
      return;
    }
    dedupedCount += 1;
    const keepNew = STATUS_RANK[row.status] > STATUS_RANK[existing.status];
    const winner = keepNew ? row : existing;
    const loser = keepNew ? existing : row;
    byKey.set(
      k,
      stripUndefinedForFirestore({
        ...winner,
        identitasId: winner.identitasId || loser.identitasId,
        codeId: winner.codeId || loser.codeId,
        sentAt: winner.sentAt || loser.sentAt,
        matchedTransaction: winner.matchedTransaction || loser.matchedTransaction,
      })
    );
  });

  const nextRows = Array.from(byKey.values()).map((r) =>
    stripUndefinedForFirestore(r)
  );
  const nextProgress = computeUnifiedPmProgress(nextRows);
  const txChangedCount =
    evalSummary.pendingTxUpgradeCount + evalSummary.pendingTxDowngradeCount;
  const changed =
    dedupedCount > 0 ||
    txChangedCount > 0 ||
    evalSummary.missingRecipientRowCount > 0 ||
    nextProgress !== (item.progressPercent ?? 0);

  const updated: ListPMItem = stripUndefinedForFirestore({
    ...item,
    detailRows: nextRows,
    progressPercent: nextProgress,
    recipients: nextRows.map((r, idx) =>
      stripUndefinedForFirestore({
        id: `rec-${item.id}-${idx}`,
        identitasId: r.identitasId,
        codeId: r.codeId,
        nama: r.nama,
        nomorHp: r.nomorHp,
        isSent: r.status === 'done_teal' || r.status === 'done_gray',
        sentAt: r.sentAt,
      })
    ),
  });

  return { updated, dedupedCount, txChangedCount, changed };
}

export function executeOneClickHealDetailPM(params: {
  activePmItem?: ListPMItem | null;
  listPMItems?: ListPMItem[];
  salurOrders?: SalurOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  donasiOrders?: DonasiOrder[];
  onUpdateActiveItem?: (updated: ListPMItem) => void;
  onUpdateListPMItems?: (updated: ListPMItem[]) => void;
  actorName?: string;
}): {
  campaignsUpdated: number;
  dedupedRows: number;
  txSyncedRows: number;
} {
  const salurOrders = params.salurOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const donasiOrders = params.donasiOrders ?? [];

  let campaignsUpdated = 0;
  let dedupedRows = 0;
  let txSyncedRows = 0;

  if (params.activePmItem && params.onUpdateActiveItem) {
    const res = healSinglePmItem(
      params.activePmItem,
      salurOrders,
      transaksiAjarList,
      donasiOrders
    );
    if (res.changed) {
      campaignsUpdated = 1;
      dedupedRows = res.dedupedCount;
      txSyncedRows = res.txChangedCount;
      params.onUpdateActiveItem(res.updated);
    }
  } else {
    const list = params.listPMItems ?? loadListPM();
    const updatedList = list.map((pm) => {
      const res = healSinglePmItem(pm, salurOrders, transaksiAjarList, donasiOrders);
      if (res.changed) {
        campaignsUpdated += 1;
        dedupedRows += res.dedupedCount;
        txSyncedRows += res.txChangedCount;
        return res.updated;
      }
      return pm;
    });
    if (campaignsUpdated > 0) {
      saveListPM(updatedList);
      params.onUpdateListPMItems?.(updatedList);
    }
  }

  emitDetailTemplateFunnelUpdated();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('list_pm_updated'));
  }
  dispatchAuditEvent({
    module: 'PROYEK',
    recordId: params.activePmItem?.id || 'DETAIL-PM-ALL',
    recordTitle: params.activePmItem
      ? `Perbaikan 1-Klik Detail PM: ${params.activePmItem.proyekSapa}`
      : 'Perbaikan 1-Klik Seluruh Detail PM',
    actionType: 'Ubah',
    field: 'Target Duplikat, Transaksi & Progres',
    oldValue: 'Belum sinkron / target ganda',
    newValue: `${campaignsUpdated} kampanye, ${dedupedRows} duplikat digabung, ${txSyncedRows} status disinkronkan`,
    alasan: 'Aksi perbaikan eksplisit Kendali Terpadu Detail PM (bebas write-on-mount)',
    author: params.actorName || 'Admin YPPLN',
  });

  return { campaignsUpdated, dedupedRows, txSyncedRows };
}

export function executeOneClickHealTemplatePM(params: {
  templatePMList?: TemplatePMItem[];
  onUpdateTemplatePMList?: (updated: TemplatePMItem[]) => void;
  actorName?: string;
}): {
  initialsAligned: number;
  trimmedCount: number;
} {
  const source = params.templatePMList ?? loadTemplatePM();
  let initialsAligned = 0;
  let trimmedCount = 0;

  const updated = source.map((tpl) => {
    const cleanName = tpl.namaTemplate.trim();
    const cleanKegiatan = tpl.kegiatan.trim();
    const expectedInit = expectedTemplateInitial(cleanName);
    let changed = false;

    if (cleanName !== tpl.namaTemplate || cleanKegiatan !== tpl.kegiatan) {
      trimmedCount += 1;
      changed = true;
    }
    if (cleanName && tpl.avatarInitial !== expectedInit) {
      initialsAligned += 1;
      changed = true;
    }

    if (!changed) return tpl;

    return stripUndefinedForFirestore({
      ...tpl,
      namaTemplate: cleanName,
      kegiatan: cleanKegiatan,
      avatarInitial: expectedInit,
    });
  });

  if (initialsAligned > 0 || trimmedCount > 0) {
    saveTemplatePM(updated);
    params.onUpdateTemplatePMList?.(updated);
  }

  emitDetailTemplateFunnelUpdated();
  dispatchAuditEvent({
    module: 'PROYEK',
    recordId: 'TEMPLATE-PM-HYGIENE',
    recordTitle: 'Perbaikan 1-Klik Kerapian Template PM',
    actionType: 'Ubah',
    field: 'Inisial Avatar & Spasi Template',
    oldValue: 'Inisial / spasi tidak seragam',
    newValue: `${initialsAligned} inisial selaras, ${trimmedCount} nama dirapikan`,
    alasan: 'Aksi perbaikan otomatis Kendali Terpadu Template PM',
    author: params.actorName || 'Admin YPPLN',
  });

  return { initialsAligned, trimmedCount };
}

export function executeOneClickHealFunnelingGroups(params: {
  funnelingGroups?: FunnelingGroupCard[];
  funnelingMembers?: FunnelingMemberItem[];
  jenisGroupList?: JenisGroupFunnelingItem[];
  onGroupsUpdated?: (updated: FunnelingGroupCard[]) => void;
  actorName?: string;
}): {
  countsSynced: number;
  orphanDeactivated: number;
  statusAligned: number;
} {
  const groups = params.funnelingGroups ?? loadFunnelingGroups();
  const members = params.funnelingMembers ?? loadFunnelingMembers();
  const jenisList =
    params.jenisGroupList && params.jenisGroupList.length > 0
      ? params.jenisGroupList
      : loadJenisGroupFunneling();

  const jenisByLower = new Map<string, JenisGroupFunnelingItem>();
  jenisList.forEach((j) => jenisByLower.set(normKey(j.namaJenisGroup), j));

  let countsSynced = 0;
  let orphanDeactivated = 0;
  let statusAligned = 0;

  const updated = groups.map((grp) => {
    let changed = false;
    const actualCount = countIdentitasInGroup(grp, members);
    const expectedLabel = `${actualCount} orang`;
    let nextCount = grp.count;
    let nextLabel = grp.countLabel;
    let nextAktif = grp.aktif;

    if (grp.count !== actualCount || grp.countLabel !== expectedLabel) {
      nextCount = actualCount;
      nextLabel = expectedLabel;
      countsSynced += 1;
      changed = true;
    }

    const jenisKey = normKey(grp.jenisGroup);
    const matchedJenis = jenisKey ? jenisByLower.get(jenisKey) : undefined;
    if (!jenisKey || !matchedJenis) {
      if (grp.aktif !== false) {
        nextAktif = false;
        orphanDeactivated += 1;
        changed = true;
      }
    } else if (grp.aktif !== undefined && Boolean(grp.aktif) !== Boolean(matchedJenis.aktif)) {
      nextAktif = Boolean(matchedJenis.aktif);
      statusAligned += 1;
      changed = true;
    }

    if (!changed) return grp;

    return stripUndefinedForFirestore({
      ...grp,
      count: nextCount,
      countLabel: nextLabel,
      aktif: nextAktif,
    });
  });

  if (countsSynced > 0 || orphanDeactivated > 0 || statusAligned > 0) {
    saveFunnelingGroups(updated);
    params.onGroupsUpdated?.(updated);
  }

  emitDetailTemplateFunnelUpdated();
  dispatchAuditEvent({
    module: 'PROYEK',
    recordId: 'GROUP-FUNNELING-HYGIENE',
    recordTitle: 'Perbaikan 1-Klik Integritas Group Funneling',
    actionType: 'Ubah',
    field: 'Hitungan Anggota & Status Jenis Group',
    oldValue: 'Hitungan meleset / jenis yatim aktif diam-diam',
    newValue: `${countsSynced} hitungan disinkronkan, ${orphanDeactivated} yatim dinonaktifkan, ${statusAligned} status diselaraskan`,
    alasan: 'Aksi perbaikan otomatis Kendali Terpadu Group Funneling',
    author: params.actorName || 'Admin YPPLN',
  });

  return { countsSynced, orphanDeactivated, statusAligned };
}

export function executeOneClickHealAllDetailTemplateFunnel(params: {
  listPMItems?: ListPMItem[];
  salurOrders?: SalurOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  donasiOrders?: DonasiOrder[];
  templatePMList?: TemplatePMItem[];
  jenisGroupList?: JenisGroupFunnelingItem[];
  onUpdateListPMItems?: (updated: ListPMItem[]) => void;
  onUpdateTemplatePMList?: (updated: TemplatePMItem[]) => void;
  actorName?: string;
}): {
  detailFixed: number;
  templateFixed: number;
  groupFixed: number;
} {
  const detailRes = executeOneClickHealDetailPM({
    listPMItems: params.listPMItems,
    salurOrders: params.salurOrders,
    transaksiAjarList: params.transaksiAjarList,
    donasiOrders: params.donasiOrders,
    onUpdateListPMItems: params.onUpdateListPMItems,
    actorName: params.actorName,
  });
  const tplRes = executeOneClickHealTemplatePM({
    templatePMList: params.templatePMList,
    onUpdateTemplatePMList: params.onUpdateTemplatePMList,
    actorName: params.actorName,
  });
  const grpRes = executeOneClickHealFunnelingGroups({
    jenisGroupList: params.jenisGroupList,
    actorName: params.actorName,
  });

  return {
    detailFixed: detailRes.dedupedRows + detailRes.txSyncedRows + detailRes.campaignsUpdated,
    templateFixed: tplRes.initialsAligned + tplRes.trimmedCount,
    groupFixed: grpRes.countsSynced + grpRes.orphanDeactivated + grpRes.statusAligned,
  };
}
