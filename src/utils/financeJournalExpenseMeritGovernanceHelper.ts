import { CoaAccount, JournalEntry } from '../accountingData';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import {
  PelimpahanJasaItemSummary,
  PelimpahanJasaDonaturRecord,
} from '../reportPelimpahanJasaData';
import { JenisProyekItem, PengeluaranItem, ProjectItem } from '../types';
import { dispatchAuditEvent } from './auditEventBus';

export const FINANCE_JOURNAL_EXPENSE_MERIT_UPDATED_EVENT =
  'yppln_finance_journal_expense_merit_updated';
export const COA_UPDATED_EVENT = 'yppln_coa_list_updated';
export const PELIMPAHAN_JASA_REPORT_UPDATED_EVENT = 'pelimpahan_jasa_updated';

export type FinanceMeritPillar =
  | 'coa_balance'
  | 'journal_consolidation'
  | 'expense_form'
  | 'pelimpahan_jasa';

export type FinanceMeritSeverity = 'critical' | 'warning' | 'info';

export interface FinanceMeritIssue {
  id: string;
  pillar: FinanceMeritPillar;
  severity: FinanceMeritSeverity;
  title: string;
  detail: string;
  recommendation: string;
  entityRef: string;
  canAutoFix: boolean;
  fixActionKey?: string;
}

export interface ExpenseFormDraftContext {
  isEditing: boolean;
  editingId?: string;
  no: string;
  tanggal: string;
  divisi: string;
  proyekSapa: string;
  posKeluar: string;
  kebutuhan: string;
  keterangan: string;
  nominal: number;
  hasRealUploadedReceipt: boolean;
}

export interface GhostCoaAccountCandidate {
  noAkun: string;
  namaAkun: string;
  kelompok: CoaAccount['kelompok'];
  pos: 'D' | 'K';
  occurrences: number;
}

export interface FinanceJournalExpenseMeritDigest {
  coaIssues: FinanceMeritIssue[];
  journalIssues: FinanceMeritIssue[];
  expenseFormIssues: FinanceMeritIssue[];
  pelimpahanIssues: FinanceMeritIssue[];
  allIssues: FinanceMeritIssue[];
  pillar1IssueCount: number;
  pillar2IssueCount: number;
  pillar3IssueCount: number;
  pillar4IssueCount: number;
  totalIssueCount: number;
  criticalCount: number;
  autoFixableCount: number;
  coaOpeningBalanceSummary: {
    totalDebet: number;
    totalKredit: number;
    selisih: number;
    isBalanced: boolean;
  };
  ghostAccounts: GhostCoaAccountCandidate[];
  unbalancedEntryIds: string[];
  unknownSourceEntryIds: string[];
  suggestedNextExpenseNo: string;
}

export interface BuildFinanceMeritDigestParams {
  coaList?: CoaAccount[];
  computedCoaBalances?: Array<
    CoaAccount & { currentDebet?: number; currentKredit?: number }
  >;
  journalEntries?: JournalEntry[];
  existingExpenses?: PengeluaranItem[];
  expenseDraft?: ExpenseFormDraftContext;
  projects?: ProjectItem[];
  jenisProyekList?: JenisProyekItem[];
  pelimpahanItem?: PelimpahanJasaItemSummary;
}

const KNOWN_JOURNAL_SOURCES = new Set([
  'Mutasi Bank',
  'Transaksi Salur',
  'Transaksi Donasi',
  'Transaksi Ajar',
  'Pengeluaran',
  'Manual',
]);

export function emitFinanceMeritUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(FINANCE_JOURNAL_EXPENSE_MERIT_UPDATED_EVENT)
  );
}

export function subscribeFinanceMeritEvents(listener: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const events = [
    FINANCE_JOURNAL_EXPENSE_MERIT_UPDATED_EVENT,
    COA_UPDATED_EVENT,
    PELIMPAHAN_JASA_REPORT_UPDATED_EVENT,
    'yppln_journal_audit_updated',
    'yppln_expense_bon_pos_coa_audit_updated',
  ];
  events.forEach((ev) => window.addEventListener(ev, listener));
  return () => {
    events.forEach((ev) => window.removeEventListener(ev, listener));
  };
}

export function inferCoaGroupAndPosFromCode(code: string): {
  kelompok: CoaAccount['kelompok'];
  pos: 'D' | 'K';
} {
  const clean = (code || '').trim();
  if (clean.startsWith('1')) return { kelompok: 'AKTIVA', pos: 'D' };
  if (clean.startsWith('2')) return { kelompok: 'KEWAJIBAN', pos: 'K' };
  if (clean.startsWith('3')) return { kelompok: 'EKUITAS', pos: 'K' };
  if (clean.startsWith('4')) return { kelompok: 'PENDAPATAN', pos: 'K' };
  if (clean.startsWith('5')) return { kelompok: 'BIAYA PROGRAM', pos: 'D' };
  return { kelompok: 'BIAYA OPERASIONAL', pos: 'D' };
}

/**
 * Hardened RFC-4180 CSV cell escaping with spreadsheet formula neutralization.
 */
export function escapeCsvCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  const trimmedStart = str.trimStart();
  const safe =
    trimmedStart.length > 0 && /^[=+\-@\t\r]/.test(trimmedStart)
      ? `'${str}`
      : str;
  const escaped = safe.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function normalizePelimpahanName(raw: string): string {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getNextUniqueExpenseNumber(
  existingItems: PengeluaranItem[] = []
): string {
  const used = new Set<number>();
  existingItems.forEach((it) => {
    const n = parseInt(String(it.no || '').trim(), 10);
    if (Number.isFinite(n) && n > 0) used.add(n);
  });
  let candidate = used.size > 0 ? Math.max(...Array.from(used)) + 1 : 1;
  while (used.has(candidate)) {
    candidate += 1;
  }
  return String(candidate);
}

export function getActiveJournalCoaCodes(
  journalEntries: JournalEntry[] = []
): Set<string> {
  const used = new Set<string>();
  journalEntries.forEach((entry) => {
    entry.lines.forEach((line) => {
      if (line.kodeAkunDb && (line.nominalDebet || 0) !== 0) {
        used.add(line.kodeAkunDb.trim());
      }
      if (line.kodeAkunKr && (line.nominalKredit || 0) !== 0) {
        used.add(line.kodeAkunKr.trim());
      }
    });
  });
  return used;
}

export function buildFinanceJournalExpenseMeritDigest(
  params: BuildFinanceMeritDigestParams = {}
): FinanceJournalExpenseMeritDigest {
  const coaList = params.coaList ?? [];
  const computedCoaBalances = params.computedCoaBalances ?? [];
  const journalEntries = params.journalEntries ?? [];
  const existingExpenses = params.existingExpenses ?? [];
  const projects = params.projects ?? [];
  const jenisProyekList = params.jenisProyekList ?? [];
  const pelimpahanItem = params.pelimpahanItem;

  const coaIssues: FinanceMeritIssue[] = [];
  const journalIssues: FinanceMeritIssue[] = [];
  const expenseFormIssues: FinanceMeritIssue[] = [];
  const pelimpahanIssues: FinanceMeritIssue[] = [];

  // =========================================================================
  // PILAR 1: CHART OF ACCOUNTS (SALDO AWAL, HEADER, DUPLIKAT & SALDO NEGATIF)
  // =========================================================================
  let totalOpeningDebet = 0;
  let totalOpeningKredit = 0;
  const headerWithBalance: CoaAccount[] = [];
  const dualSidedAccounts: CoaAccount[] = [];
  const codeCount = new Map<string, number>();

  coaList.forEach((acc) => {
    const code = (acc.noAkun || '').trim();
    if (code) {
      codeCount.set(code, (codeCount.get(code) || 0) + 1);
    }
    const db = Number(acc.saldoAwalDebet) || 0;
    const kr = Number(acc.saldoAwalKredit) || 0;

    if (acc.isHeader) {
      if (db !== 0 || kr !== 0) {
        headerWithBalance.push(acc);
      }
      return;
    }

    totalOpeningDebet += db;
    totalOpeningKredit += kr;

    if (db !== 0 && kr !== 0) {
      dualSidedAccounts.push(acc);
    }
  });

  const selisihOpening = totalOpeningDebet - totalOpeningKredit;
  const isOpeningBalanced = Math.abs(selisihOpening) < 0.01;

  if (coaList.length > 0 && !isOpeningBalanced) {
    coaIssues.push({
      id: 'coa-unbalanced-opening',
      pillar: 'coa_balance',
      severity: 'warning',
      title: `Saldo awal COA belum seimbang (selisih Rp ${Math.abs(
        Math.round(selisihOpening)
      ).toLocaleString('id-ID')})`,
      detail: `Total saldo awal Debet Rp ${Math.round(
        totalOpeningDebet
      ).toLocaleString('id-ID')} vs Kredit Rp ${Math.round(
        totalOpeningKredit
      ).toLocaleString('id-ID')}.`,
      recommendation:
        'Tinjau saldo awal akun non-header atau akun Ekuitas/Saldo Laba Ditahan.',
      entityRef: 'Neraca Saldo Awal',
      canAutoFix: false,
    });
  }

  if (headerWithBalance.length > 0) {
    coaIssues.push({
      id: 'coa-header-nonzero',
      pillar: 'coa_balance',
      severity: 'critical',
      title: `${headerWithBalance.length} akun header menyimpan saldo awal bukan nol`,
      detail: `Contoh: ${headerWithBalance[0].noAkun} ${headerWithBalance[0].namaAkun}. Akun header tidak boleh menampung saldo transaksi langsung.`,
      recommendation: 'Nolkan saldo awal pada seluruh akun bertanda header.',
      entityRef: `${headerWithBalance.length} akun header`,
      canAutoFix: true,
      fixActionKey: 'zero_header_balances',
    });
  }

  if (dualSidedAccounts.length > 0) {
    coaIssues.push({
      id: 'coa-dual-sided-opening',
      pillar: 'coa_balance',
      severity: 'warning',
      title: `${dualSidedAccounts.length} akun mengisi kedua sisi saldo awal (Debet & Kredit)`,
      detail: `Contoh: ${dualSidedAccounts[0].noAkun} ${dualSidedAccounts[0].namaAkun}.`,
      recommendation:
        'Bersihkan sisi saldo awal yang berlawanan dengan posisi normal akun.',
      entityRef: `${dualSidedAccounts.length} akun`,
      canAutoFix: true,
      fixActionKey: 'normalize_dual_sided_coa',
    });
  }

  const dupCodes = Array.from(codeCount.entries()).filter(([, c]) => c > 1);
  if (dupCodes.length > 0) {
    coaIssues.push({
      id: 'coa-duplicate-codes',
      pillar: 'coa_balance',
      severity: 'critical',
      title: `${dupCodes.length} nomor akun COA ganda terdeteksi`,
      detail: `Nomor akun ganda: ${dupCodes
        .slice(0, 4)
        .map(([code, cnt]) => `${code} (${cnt}x)`)
        .join(', ')}.`,
      recommendation: 'Ubah nomor akun ganda agar setiap kode COA unik.',
      entityRef: `${dupCodes.length} kode`,
      canAutoFix: false,
    });
  }

  const negativeRunningAccounts = computedCoaBalances.filter(
    (a) =>
      !a.isHeader &&
      ((a.pos === 'D' && (a.currentDebet ?? 0) < 0) ||
        (a.pos === 'K' && (a.currentKredit ?? 0) < 0))
  );
  if (negativeRunningAccounts.length > 0) {
    coaIssues.push({
      id: 'coa-negative-running-balance',
      pillar: 'coa_balance',
      severity: 'info',
      title: `${negativeRunningAccounts.length} akun COA memiliki saldo berjalan negatif`,
      detail: `Contoh: ${negativeRunningAccounts[0].noAkun} ${negativeRunningAccounts[0].namaAkun}.`,
      recommendation:
        'Periksa kesesuaian saldo awal atau arah debet/kredit pada posting terkait.',
      entityRef: `${negativeRunningAccounts.length} akun`,
      canAutoFix: false,
    });
  }

  // =========================================================================
  // PILAR 2: RINGKASAN JURNAL KONSOLIDASI (GHOST COA, SUMBER & BALANCE)
  // =========================================================================
  const coaCodeSet = new Set(coaList.map((a) => (a.noAkun || '').trim()));
  const ghostMap = new Map<string, GhostCoaAccountCandidate>();
  const unbalancedEntryIds: string[] = [];
  const unknownSourceEntryIds: string[] = [];
  let zeroNoiseLines = 0;

  journalEntries.forEach((entry) => {
    if (!KNOWN_JOURNAL_SOURCES.has(String(entry.sumberTransaksi || '').trim())) {
      unknownSourceEntryIds.push(entry.id);
    }

    let entryDebet = 0;
    let entryKredit = 0;

    entry.lines.forEach((line) => {
      const db = Number(line.nominalDebet) || 0;
      const kr = Number(line.nominalKredit) || 0;
      entryDebet += db;
      entryKredit += kr;

      if (db === 0 && kr === 0) {
        zeroNoiseLines += 1;
      }

      if (line.kodeAkunDb && db > 0 && coaList.length > 0) {
        const code = line.kodeAkunDb.trim();
        if (!coaCodeSet.has(code)) {
          const prev = ghostMap.get(code);
          const inferred = inferCoaGroupAndPosFromCode(code);
          ghostMap.set(code, {
            noAkun: code,
            namaAkun:
              prev?.namaAkun ||
              (line.namaAkun || line.keterangan || `Akun ${code}`).trim(),
            kelompok: inferred.kelompok,
            pos: inferred.pos,
            occurrences: (prev?.occurrences || 0) + 1,
          });
        }
      }

      if (line.kodeAkunKr && kr > 0 && coaList.length > 0) {
        const code = line.kodeAkunKr.trim();
        if (!coaCodeSet.has(code)) {
          const prev = ghostMap.get(code);
          const inferred = inferCoaGroupAndPosFromCode(code);
          ghostMap.set(code, {
            noAkun: code,
            namaAkun:
              prev?.namaAkun ||
              (line.namaAkun || line.keterangan || `Akun ${code}`).trim(),
            kelompok: inferred.kelompok,
            pos: inferred.pos,
            occurrences: (prev?.occurrences || 0) + 1,
          });
        }
      }
    });

    if (Math.abs(entryDebet - entryKredit) >= 0.01) {
      unbalancedEntryIds.push(entry.id);
    }
  });

  const ghostAccounts = Array.from(ghostMap.values()).sort((a, b) =>
    a.noAkun.localeCompare(b.noAkun)
  );

  if (ghostAccounts.length > 0) {
    journalIssues.push({
      id: 'journal-ghost-coa-accounts',
      pillar: 'journal_consolidation',
      severity: 'critical',
      title: `${ghostAccounts.length} kode akun jurnal belum terdaftar di Master COA`,
      detail: `Kode akun: ${ghostAccounts
        .slice(0, 4)
        .map((g) => g.noAkun)
        .join(', ')}. Sebelumnya konsolidasi membentuk akun bayangan di memori.`,
      recommendation:
        'Daftarkan kode akun tersebut ke Master COA agar laporan posisi keuangan dan aktivitas akurat.',
      entityRef: `${ghostAccounts.length} akun bayangan`,
      canAutoFix: true,
      fixActionKey: 'register_ghost_coa',
    });
  }

  if (unbalancedEntryIds.length > 0) {
    journalIssues.push({
      id: 'journal-unbalanced-entries',
      pillar: 'journal_consolidation',
      severity: 'critical',
      title: `${unbalancedEntryIds.length} entri jurnal tidak seimbang (Debet ≠ Kredit)`,
      detail:
        'Terdapat entri jurnal dengan selisih nilai antara total sisi Debet dan Kredit.',
      recommendation:
        'Gunakan filter bermasalah pada tabel konsolidasi untuk meninjau sumber entri tersebut.',
      entityRef: `${unbalancedEntryIds.length} entri`,
      canAutoFix: false,
    });
  }

  if (unknownSourceEntryIds.length > 0) {
    journalIssues.push({
      id: 'journal-unknown-source',
      pillar: 'journal_consolidation',
      severity: 'warning',
      title: `${unknownSourceEntryIds.length} entri memiliki sumber transaksi tak dikenal`,
      detail:
        'Entri tanpa label sumber resmi sebelumnya digabung diam-diam ke kelompok Mutasi Bank.',
      recommendation:
        'Tinjau entri tersebut agar klasifikasi sumber konsolidasi tetap akurat.',
      entityRef: `${unknownSourceEntryIds.length} entri`,
      canAutoFix: false,
    });
  }

  if (zeroNoiseLines > 0) {
    journalIssues.push({
      id: 'journal-zero-noise-lines',
      pillar: 'journal_consolidation',
      severity: 'info',
      title: `${zeroNoiseLines} baris jurnal bernilai Rp 0`,
      detail:
        'Baris kosong ini tidak mengubah saldo namun dapat memperpanjang daftar konsolidasi.',
      recommendation: 'Pastikan transaksi sumber memiliki nominal valid.',
      entityRef: `${zeroNoiseLines} baris`,
      canAutoFix: false,
    });
  }

  // =========================================================================
  // PILAR 3: FORM PENGELUARAN — VALIDASI PRA-SIMPAN & DUPLIKASI
  // =========================================================================
  const suggestedNextExpenseNo = getNextUniqueExpenseNumber(existingExpenses);
  const draft = params.expenseDraft;

  if (draft) {
    const cleanNo = draft.no.trim();
    const conflictItem = existingExpenses.find(
      (it) =>
        String(it.no || '').trim() === cleanNo &&
        (!draft.isEditing || it.id !== draft.editingId)
    );
    if (cleanNo && conflictItem) {
      expenseFormIssues.push({
        id: 'expense-duplicate-no',
        pillar: 'expense_form',
        severity: 'critical',
        title: `Nomor bukti #${cleanNo} sudah digunakan oleh pengeluaran lain`,
        detail: `Bentrok dengan "${conflictItem.keterangan || conflictItem.kebutuhan}" (${conflictItem.tanggal}).`,
        recommendation: `Gunakan nomor unik berikutnya (#${suggestedNextExpenseNo}).`,
        entityRef: `#${cleanNo}`,
        canAutoFix: true,
        fixActionKey: `set_expense_no:${suggestedNextExpenseNo}`,
      });
    }

    if (
      draft.nominal > 0 &&
      draft.tanggal.trim() &&
      (draft.keterangan.trim() || draft.kebutuhan.trim())
    ) {
      const targetKet = draft.keterangan.trim().toLowerCase();
      const targetKeb = draft.kebutuhan.trim().toLowerCase();
      const dupMatch = existingExpenses.find((it) => {
        if (draft.isEditing && it.id === draft.editingId) return false;
        const sameDate =
          String(it.tanggal || '').trim().toLowerCase() ===
          draft.tanggal.trim().toLowerCase();
        const sameNom = Number(it.nominal) === Number(draft.nominal);
        const sameText =
          (targetKet &&
            String(it.keterangan || '').trim().toLowerCase() === targetKet) ||
          (targetKeb &&
            String(it.kebutuhan || '').trim().toLowerCase() === targetKeb);
        return sameDate && sameNom && sameText;
      });
      if (dupMatch) {
        expenseFormIssues.push({
          id: 'expense-potential-duplicate',
          pillar: 'expense_form',
          severity: 'warning',
          title: `Potensi input ganda dengan bukti #${dupMatch.no}`,
          detail: `Tanggal (${draft.tanggal}), nominal (Rp ${draft.nominal.toLocaleString(
            'id-ID'
          )}), dan keterangan/kebutuhan cocok.`,
          recommendation:
            'Pastikan pengeluaran ini memang transaksi berbeda sebelum menekan Simpan.',
          entityRef: `#${dupMatch.no}`,
          canAutoFix: false,
        });
      }
    }

    if (draft.proyekSapa.trim()) {
      const proj = projects.find(
        (p) =>
          p.namaKegiatan.trim().toLowerCase() ===
          draft.proyekSapa.trim().toLowerCase()
      );
      if (proj) {
        if (
          proj.divisi &&
          draft.divisi.trim().toLowerCase() !== proj.divisi.trim().toLowerCase()
        ) {
          expenseFormIssues.push({
            id: 'expense-divisi-mismatch',
            pillar: 'expense_form',
            severity: 'warning',
            title: `Divisi (${draft.divisi || '-'}) berbeda dari divisi proyek (${proj.divisi})`,
            detail: `Proyek "${proj.namaKegiatan}" terdaftar di bawah divisi ${proj.divisi}.`,
            recommendation: `Selaraskan divisi ke "${proj.divisi}".`,
            entityRef: proj.divisi,
            canAutoFix: true,
            fixActionKey: `set_expense_divisi:${proj.divisi}`,
          });
        }

        const jp = jenisProyekList.find(
          (j) =>
            j.jenisKegiatan.trim().toLowerCase() ===
            (proj.jenisProyek || '').trim().toLowerCase()
        );
        if (jp && jp.isCoa && jp.coaCode) {
          const expectedPos = `${jp.coaCode} ${
            jp.coaName || jp.jenisKegiatan
          }`.trim();
          if (
            draft.posKeluar.trim() &&
            !draft.posKeluar.trim().startsWith(jp.coaCode)
          ) {
            expenseFormIssues.push({
              id: 'expense-pos-coa-mismatch',
              pillar: 'expense_form',
              severity: 'warning',
              title: `Pos Keluar belum mengarah ke akun COA proyek (${jp.coaCode})`,
              detail: `Proyek ini terhubung ke "${expectedPos}", sedangkan Pos Keluar saat ini "${draft.posKeluar}".`,
              recommendation: `Arahkan Pos Keluar ke "${expectedPos}" dengan 1 klik.`,
              entityRef: jp.coaCode,
              canAutoFix: true,
              fixActionKey: `set_expense_pos:${expectedPos}`,
            });
          }
        }
      }
    }

    if (!draft.hasRealUploadedReceipt && draft.nominal > 0) {
      expenseFormIssues.push({
        id: 'expense-missing-real-receipt',
        pillar: 'expense_form',
        severity: 'info',
        title: 'Bukti bon asli belum diunggah',
        detail:
          'Jika disimpan sekarang, sistem akan melampirkan struk sintetis sementara — bukan foto bon asli.',
        recommendation:
          'Unggah foto/PDF bon fisik asli agar audit keuangan akurat.',
        entityRef: 'Bukti Bon',
        canAutoFix: false,
      });
    }
  } else if (existingExpenses.length > 0) {
    const noCounts = new Map<string, number>();
    existingExpenses.forEach((it) => {
      const k = String(it.no || '').trim();
      if (k) noCounts.set(k, (noCounts.get(k) || 0) + 1);
    });
    const dupNoList = Array.from(noCounts.entries()).filter(([, c]) => c > 1);
    if (dupNoList.length > 0) {
      expenseFormIssues.push({
        id: 'expense-summary-dup-no',
        pillar: 'expense_form',
        severity: 'warning',
        title: `${dupNoList.length} nomor bukti pengeluaran dipakai ganda`,
        detail: `Contoh: #${dupNoList[0][0]} (${dupNoList[0][1]}x). Nomor berikutnya disarankan #${suggestedNextExpenseNo}.`,
        recommendation:
          'Gunakan nomor urut unik saat membuat pengeluaran baru di Form Pengeluaran.',
        entityRef: `${dupNoList.length} nomor`,
        canAutoFix: false,
      });
    }
  }

  // =========================================================================
  // PILAR 4: LAPORAN DOWNLOAD PELIMPAHAN JASA
  // =========================================================================
  if (pelimpahanItem) {
    const allRawNames: string[] = [];
    pelimpahanItem.donaturs.forEach((d) => {
      d.names.forEach((n) => allRawNames.push(n));
    });

    const whitespaceDirtyNames = allRawNames.filter(
      (n) => n !== normalizePelimpahanName(n)
    );
    if (whitespaceDirtyNames.length > 0) {
      pelimpahanIssues.push({
        id: 'pelimpahan-dirty-whitespace',
        pillar: 'pelimpahan_jasa',
        severity: 'info',
        title: `${whitespaceDirtyNames.length} nama mengandung spasi berlebih`,
        detail:
          'Spasi awal/akhir atau spasi ganda dapat membuat nama identik terbaca berbeda.',
        recommendation: 'Rapikan spasi seluruh nama secara otomatis.',
        entityRef: `${whitespaceDirtyNames.length} nama`,
        canAutoFix: true,
        fixActionKey: 'normalize_pelimpahan_names',
      });
    }

    const seenLower = new Map<string, number>();
    allRawNames.forEach((n) => {
      const k = normalizePelimpahanName(n).toLowerCase();
      if (k) seenLower.set(k, (seenLower.get(k) || 0) + 1);
    });
    const exactDupCount = Array.from(seenLower.values()).filter(
      (c) => c > 1
    ).length;
    if (exactDupCount > 0) {
      pelimpahanIssues.push({
        id: 'pelimpahan-exact-duplicates',
        pillar: 'pelimpahan_jasa',
        severity: 'warning',
        title: `${exactDupCount} nama pelimpahan jasa tercatat duplikat identik`,
        detail:
          'Nama yang sama muncul lebih dari sekali (tidak peka huruf besar/kecil).',
        recommendation:
          'Gabungkan duplikat identik sambil mempertahankan tanggal unduh terawal.',
        entityRef: `${exactDupCount} nama`,
        canAutoFix: true,
        fixActionKey: 'deduplicate_pelimpahan_names',
      });
    }

    const activeNormalizedSet = new Set(
      allRawNames.map((n) => normalizePelimpahanName(n).toLowerCase())
    );
    const orphanDateKeys = Object.keys(
      pelimpahanItem.nameDownloadDates || {}
    ).filter((k) => !activeNormalizedSet.has(normalizePelimpahanName(k).toLowerCase()));
    if (orphanDateKeys.length > 0) {
      pelimpahanIssues.push({
        id: 'pelimpahan-orphan-date-keys',
        pillar: 'pelimpahan_jasa',
        severity: 'info',
        title: `${orphanDateKeys.length} kunci tanggal unduh tidak lagi ada di daftar donatur`,
        detail:
          'Kunci riwayat unduh lama dapat menampilkan nama yang sudah dihapus dari pesanan.',
        recommendation: 'Bersihkan kunci tanggal unduh yatim dengan 1 klik.',
        entityRef: `${orphanDateKeys.length} kunci`,
        canAutoFix: true,
        fixActionKey: 'prune_pelimpahan_orphan_keys',
      });
    }

    if (allRawNames.length === 0) {
      pelimpahanIssues.push({
        id: 'pelimpahan-empty-real-data',
        pillar: 'pelimpahan_jasa',
        severity: 'info',
        title: 'Belum ada nama donatur asli pada item ini',
        detail:
          'Tampilan nama demo tiruan telah dinonaktifkan agar laporan resmi selalu akurat.',
        recommendation:
          'Tambahkan nama secara manual atau tunggu pesanan donasi masuk.',
        entityRef: pelimpahanItem.name,
        canAutoFix: false,
      });
    }
  }

  const allIssues = [
    ...coaIssues,
    ...journalIssues,
    ...expenseFormIssues,
    ...pelimpahanIssues,
  ];

  return {
    coaIssues,
    journalIssues,
    expenseFormIssues,
    pelimpahanIssues,
    allIssues,
    pillar1IssueCount: coaIssues.length,
    pillar2IssueCount: journalIssues.length,
    pillar3IssueCount: expenseFormIssues.length,
    pillar4IssueCount: pelimpahanIssues.length,
    totalIssueCount: allIssues.length,
    criticalCount: allIssues.filter((i) => i.severity === 'critical').length,
    autoFixableCount: allIssues.filter((i) => i.canAutoFix).length,
    coaOpeningBalanceSummary: {
      totalDebet: totalOpeningDebet,
      totalKredit: totalOpeningKredit,
      selisih: selisihOpening,
      isBalanced: isOpeningBalanced,
    },
    ghostAccounts,
    unbalancedEntryIds,
    unknownSourceEntryIds,
    suggestedNextExpenseNo,
  };
}

// ============================================================================
// 1-CLICK HEALERS (IDEMPOTENT, SANITIZED, EVENT-DRIVEN)
// ============================================================================

export function executeOneClickHealCoa(params: {
  coaList: CoaAccount[];
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  actorName?: string;
}): {
  headerZeroed: number;
  dualSidedFixed: number;
} {
  let headerZeroed = 0;
  let dualSidedFixed = 0;

  const updated = params.coaList
    .map((acc) => {
      const next: CoaAccount = { ...acc };
      const db = Number(next.saldoAwalDebet) || 0;
      const kr = Number(next.saldoAwalKredit) || 0;

      if (next.isHeader && (db !== 0 || kr !== 0)) {
        next.saldoAwalDebet = 0;
        next.saldoAwalKredit = 0;
        headerZeroed += 1;
      } else if (!next.isHeader && db !== 0 && kr !== 0) {
        if (next.pos === 'D') {
          next.saldoAwalDebet = db - kr;
          next.saldoAwalKredit = 0;
        } else {
          next.saldoAwalKredit = kr - db;
          next.saldoAwalDebet = 0;
        }
        dualSidedFixed += 1;
      }
      return stripUndefinedForFirestore(next);
    })
    .sort((a, b) => a.noAkun.localeCompare(b.noAkun));

  params.onUpdateCoaList?.(updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COA_UPDATED_EVENT));
  }
  emitFinanceMeritUpdated();
  dispatchAuditEvent({
    module: 'MUTASI',
    recordId: 'COA-HEAL-ALL',
    recordTitle: 'Perbaikan 1-Klik Chart of Accounts (COA)',
    actionType: 'Ubah',
    field: 'Saldo Awal Header & Dual-Sided',
    oldValue: 'Anomali saldo awal COA',
    newValue: `${headerZeroed} header dinolkan, ${dualSidedFixed} akun dua sisi dirapikan`,
    alasan: 'Aksi perbaikan otomatis Kendali Terpadu COA',
    author: params.actorName || 'Admin YPPLN',
  });

  return { headerZeroed, dualSidedFixed };
}

export function executeOneClickRegisterGhostCoaAccounts(params: {
  coaList: CoaAccount[];
  ghostAccounts: GhostCoaAccountCandidate[];
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  actorName?: string;
}): { addedCount: number } {
  if (!params.ghostAccounts.length || !params.onUpdateCoaList) {
    return { addedCount: 0 };
  }

  const existingCodes = new Set(params.coaList.map((a) => a.noAkun.trim()));
  const newAccounts: CoaAccount[] = [];

  params.ghostAccounts.forEach((g) => {
    const code = g.noAkun.trim();
    if (!code || existingCodes.has(code)) return;
    existingCodes.add(code);
    newAccounts.push(
      stripUndefinedForFirestore({
        noAkun: code,
        namaAkun: g.namaAkun || `Akun ${code}`,
        pos: g.pos,
        kelompok: g.kelompok,
        saldoAwalDebet: 0,
        saldoAwalKredit: 0,
      })
    );
  });

  if (newAccounts.length === 0) return { addedCount: 0 };

  const updated = [...params.coaList, ...newAccounts].sort((a, b) =>
    a.noAkun.localeCompare(b.noAkun)
  );
  params.onUpdateCoaList(updated);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COA_UPDATED_EVENT));
  }
  emitFinanceMeritUpdated();
  dispatchAuditEvent({
    module: 'MUTASI',
    recordId: 'JOURNAL-REGISTER-GHOST-COA',
    recordTitle: 'Pendaftaran 1-Klik Akun Bayangan Jurnal ke COA',
    actionType: 'Tambah',
    field: 'Master COA',
    oldValue: `${params.ghostAccounts.length} akun belum terdaftar`,
    newValue: `${newAccounts.length} akun didaftarkan ke Master COA`,
    alasan: 'Aksi perbaikan otomatis Kendali Terpadu Konsolidasi Jurnal',
    author: params.actorName || 'Admin YPPLN',
  });

  return { addedCount: newAccounts.length };
}

export function executeOneClickNormalizePelimpahanItem(params: {
  item: PelimpahanJasaItemSummary;
  onUpdateItem: (updated: PelimpahanJasaItemSummary) => void;
  actorName?: string;
}): {
  trimmedCount: number;
  mergedDuplicates: number;
  prunedKeys: number;
} {
  let trimmedCount = 0;
  let mergedDuplicates = 0;
  const canonicalByLower = new Map<string, string>();
  const oldDates = params.item.nameDownloadDates || {};
  const newDates: Record<string, string | null> = {};

  const cleanedDonaturs: PelimpahanJasaDonaturRecord[] =
    params.item.donaturs.map((d) => {
      const nextNames: string[] = [];
      const seenInDonor = new Set<string>();
      d.names.forEach((raw) => {
        const cleaned = normalizePelimpahanName(raw);
        if (cleaned !== raw) trimmedCount += 1;
        if (!cleaned) return;
        const low = cleaned.toLowerCase();
        const canonical = canonicalByLower.get(low) || cleaned;
        if (!canonicalByLower.has(low)) {
          canonicalByLower.set(low, canonical);
        }
        if (seenInDonor.has(low)) {
          mergedDuplicates += 1;
          return;
        }
        seenInDonor.add(low);
        nextNames.push(canonical);
      });
      return stripUndefinedForFirestore({ ...d, names: nextNames });
    });

  // Carry over download dates for canonical active names (keeping earliest non-null)
  let prunedKeys = 0;
  const activeLowerSet = new Set(canonicalByLower.keys());
  Object.entries(oldDates).forEach(([rawKey, val]) => {
    const low = normalizePelimpahanName(rawKey).toLowerCase();
    if (!activeLowerSet.has(low)) {
      prunedKeys += 1;
      return;
    }
    const canonical = canonicalByLower.get(low)!;
    const prevVal = newDates[canonical];
    if (prevVal === undefined || (prevVal === null && val)) {
      newDates[canonical] = val;
    }
  });

  canonicalByLower.forEach((canonical) => {
    if (newDates[canonical] === undefined) {
      newDates[canonical] = null;
    }
  });

  const updatedItem: PelimpahanJasaItemSummary = stripUndefinedForFirestore({
    ...params.item,
    donaturs: cleanedDonaturs,
    nameDownloadDates: newDates,
    totalNamaCount: canonicalByLower.size,
  });

  params.onUpdateItem(updatedItem);
  emitFinanceMeritUpdated();
  dispatchAuditEvent({
    module: 'DONASI',
    recordId: params.item.id,
    recordTitle: `Normalisasi Pelimpahan Jasa: ${params.item.name}`,
    actionType: 'Ubah',
    field: 'Daftar Nama & Tanggal Unduh',
    oldValue: 'Spasi / duplikat / kunci tanggal yatim',
    newValue: `${trimmedCount} dirapikan, ${mergedDuplicates} duplikat digabung, ${prunedKeys} kunci dibersihkan`,
    alasan: 'Aksi perbaikan otomatis Kendali Terpadu Pelimpahan Jasa',
    author: params.actorName || 'Admin YPPLN',
  });

  return { trimmedCount, mergedDuplicates, prunedKeys };
}

export function executeOneClickHealAllFinanceMerit(params: {
  coaList: CoaAccount[];
  journalEntries?: JournalEntry[];
  onUpdateCoaList?: (updated: CoaAccount[]) => void;
  actorName?: string;
}): {
  coaFixed: number;
  ghostRegistered: number;
} {
  let workingCoa = params.coaList;
  const coaRes = executeOneClickHealCoa({
    coaList: workingCoa,
    onUpdateCoaList: (updated) => {
      workingCoa = updated;
      params.onUpdateCoaList?.(updated);
    },
    actorName: params.actorName,
  });

  const digest = buildFinanceJournalExpenseMeritDigest({
    coaList: workingCoa,
    journalEntries: params.journalEntries ?? [],
  });

  const ghostRes = executeOneClickRegisterGhostCoaAccounts({
    coaList: workingCoa,
    ghostAccounts: digest.ghostAccounts,
    onUpdateCoaList: params.onUpdateCoaList,
    actorName: params.actorName,
  });

  return {
    coaFixed: coaRes.headerZeroed + coaRes.dualSidedFixed,
    ghostRegistered: ghostRes.addedCount,
  };
}
