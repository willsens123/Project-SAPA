import jsPDF from 'jspdf';
import {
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
  findMutasiMatchSuggestions,
} from './mutasiAutoMatcher';

export type ReconciliationRowStatus =
  | 'connected_exact'
  | 'connected_partial'
  | 'suggested_high'
  | 'suggested_medium'
  | 'unmatched';

export interface ReconciliationAnalyzedRow {
  mutasi: MutasiItem;
  status: ReconciliationRowStatus;
  allocatedAmount: number;
  discrepancyAmount: number; // abs(mutasi.amount - allocatedAmount) when connected
  discrepancySigned: number; // mutasi.amount - allocatedAmount
  topSuggestion: MutasiMatchSuggestion | null;
  allSuggestions: MutasiMatchSuggestion[];
  hasDuplicateWarning: boolean;
  linkedSummary: string;
}

export interface BankReconciliationSummary {
  bankAccount: string;
  totalCount: number;
  connectedExactCount: number;
  connectedPartialCount: number;
  suggestedHighCount: number;
  suggestedMediumCount: number;
  unmatchedCount: number;
  totalAmount: number;
  reconciledAmount: number;
  unreconciledAmount: number;
  totalCrAmount: number;
  totalDbAmount: number;
  reconciledCountPct: number;
  reconciledAmountPct: number;
}

export interface ModuleReconciliationBreakdown {
  sourceType: 'salur' | 'ajar' | 'donasi' | 'pengeluaran' | 'fee' | 'lainnya';
  label: string;
  linkedCount: number;
  linkedAmount: number;
}

export interface ReconciliationWorkspaceDigest {
  rows: ReconciliationAnalyzedRow[];
  bankSummaries: BankReconciliationSummary[];
  moduleBreakdowns: ModuleReconciliationBreakdown[];
  totalCount: number;
  connectedExactCount: number;
  connectedPartialCount: number;
  suggestedHighCount: number;
  suggestedMediumCount: number;
  readyForOneClickCount: number;
  batchEligibleHighCount: number;
  unmatchedCount: number;
  totalAmount: number;
  reconciledAmount: number;
  unreconciledAmount: number;
  reconciledRatePct: number;
  crTotal: number;
  crReconciled: number;
  dbTotal: number;
  dbReconciled: number;
}

export interface BuildReconciliationDigestInput {
  mutasiItems: MutasiItem[];
  rekeningList?: RekeningItem[];
  salurOrders: SalurOrder[];
  transaksiAjarList: TransaksiAjarItem[];
  donasiOrders: DonasiOrder[];
  pengeluaranList: PengeluaranItem[];
  dismissedIds?: string[];
}

export function getStatusLabelIndo(status: ReconciliationRowStatus): string {
  switch (status) {
    case 'connected_exact':
      return 'Terhubung Tepat';
    case 'connected_partial':
      return 'Selisih Alokasi';
    case 'suggested_high':
      return 'Siap 1-Klik (>=80%)';
    case 'suggested_medium':
      return 'Kandidat Sedang (60-79%)';
    case 'unmatched':
    default:
      return 'Belum Ada Kandidat';
  }
}

export function formatRpId(amount: number): string {
  return `Rp${Math.round(amount).toLocaleString('id-ID')}`;
}

export function buildReconciliationWorkspaceDigest(
  input: BuildReconciliationDigestInput
): ReconciliationWorkspaceDigest {
  const {
    mutasiItems,
    rekeningList = [],
    salurOrders,
    transaksiAjarList,
    donasiOrders,
    pengeluaranList,
    dismissedIds = [],
  } = input;

  const dismissedSet = new Set(dismissedIds);

  const fullSources = {
    salurOrders,
    transaksiAjarList,
    donasiOrders,
    pengeluaranList,
    allMutasiItems: mutasiItems,
  };

  const rows: ReconciliationAnalyzedRow[] = [];

  const moduleStatsMap: Record<
    ModuleReconciliationBreakdown['sourceType'],
    { label: string; linkedCount: number; linkedAmount: number }
  > = {
    donasi: { label: 'D-DONASI', linkedCount: 0, linkedAmount: 0 },
    salur: { label: 'S-SALUR', linkedCount: 0, linkedAmount: 0 },
    ajar: { label: 'A-AJAR', linkedCount: 0, linkedAmount: 0 },
    pengeluaran: { label: 'PENGELUARAN', linkedCount: 0, linkedAmount: 0 },
    fee: { label: 'FEE / POTONGAN', linkedCount: 0, linkedAmount: 0 },
    lainnya: { label: 'LAINNYA', linkedCount: 0, linkedAmount: 0 },
  };

  for (const mutasi of mutasiItems) {
    const links: MutasiLinkedTransaction[] = mutasi.linkedTransactions || [];
    const allocatedAmount = links.reduce((sum, link) => {
      const absNom = Math.abs(Number(link.nominalAkhir) || 0);
      if (mutasi.type === 'CR') {
        const isDeduction = Number(link.nominalAkhir) < 0 || link.dbCr === 'DB';
        return sum + (isDeduction ? -absNom : absNom);
      } else {
        const isReduction = Number(link.nominalAkhir) > 0 && link.dbCr === 'CR';
        return sum + (isReduction ? -absNom : absNom);
      }
    }, 0);
    const hasLinks = links.length > 0;
    const discrepancySigned = mutasi.amount - allocatedAmount;
    const discrepancyAmount = Math.abs(discrepancySigned);

    for (const link of links) {
      const st = link.sourceType || 'lainnya';
      const bucket = moduleStatsMap[st] || moduleStatsMap.lainnya;
      bucket.linkedCount += 1;
      bucket.linkedAmount += Math.abs(Number(link.nominalAkhir) || 0);
    }

    let suggestions: MutasiMatchSuggestion[] = [];
    if (!hasLinks || discrepancyAmount > 1) {
      suggestions = findMutasiMatchSuggestions(mutasi, fullSources, {
        limit: 5,
        minScore: 60,
        includeAlreadyLinked: true,
      });
    }

    const activeSuggestions = dismissedSet.has(mutasi.id) ? [] : suggestions;
    const topSuggestion = activeSuggestions.length > 0 ? activeSuggestions[0] : null;
    const hasDuplicateWarning = Boolean(
      topSuggestion && topSuggestion.alreadyLinkedElsewhere
    );

    let status: ReconciliationRowStatus;
    if (hasLinks && discrepancyAmount <= 1) {
      status = 'connected_exact';
    } else if (hasLinks && discrepancyAmount > 1) {
      status = 'connected_partial';
    } else if (topSuggestion && topSuggestion.score >= 80) {
      status = 'suggested_high';
    } else if (topSuggestion && topSuggestion.score >= 60) {
      status = 'suggested_medium';
    } else {
      status = 'unmatched';
    }

    const linkedSummary = hasLinks
      ? links
          .map(
            (l) =>
              `${l.kode} (${formatRpId(Math.abs(Number(l.nominalAkhir) || 0))})`
          )
          .join(' + ')
      : '-';

    rows.push({
      mutasi,
      status,
      allocatedAmount,
      discrepancyAmount,
      discrepancySigned,
      topSuggestion,
      allSuggestions: activeSuggestions,
      hasDuplicateWarning,
      linkedSummary,
    });
  }

  // Bank summaries
  const bankNames = new Set<string>();
  rekeningList.forEach((r) => {
    if (r.nama) bankNames.add(r.nama);
  });
  rows.forEach((r) => {
    if (r.mutasi.bankAccount) bankNames.add(r.mutasi.bankAccount);
  });

  const bankSummaryMap = new Map<string, BankReconciliationSummary>();
  bankNames.forEach((bankName) => {
    bankSummaryMap.set(bankName, {
      bankAccount: bankName,
      totalCount: 0,
      connectedExactCount: 0,
      connectedPartialCount: 0,
      suggestedHighCount: 0,
      suggestedMediumCount: 0,
      unmatchedCount: 0,
      totalAmount: 0,
      reconciledAmount: 0,
      unreconciledAmount: 0,
      totalCrAmount: 0,
      totalDbAmount: 0,
      reconciledCountPct: 0,
      reconciledAmountPct: 0,
    });
  });

  let connectedExactCount = 0;
  let connectedPartialCount = 0;
  let suggestedHighCount = 0;
  let suggestedMediumCount = 0;
  let batchEligibleHighCount = 0;
  let unmatchedCount = 0;
  let totalAmount = 0;
  let reconciledAmount = 0;
  let crTotal = 0;
  let crReconciled = 0;
  let dbTotal = 0;
  let dbReconciled = 0;

  for (const row of rows) {
    const bankKey = row.mutasi.bankAccount || 'Lainnya';
    if (!bankSummaryMap.has(bankKey)) {
      bankSummaryMap.set(bankKey, {
        bankAccount: bankKey,
        totalCount: 0,
        connectedExactCount: 0,
        connectedPartialCount: 0,
        suggestedHighCount: 0,
        suggestedMediumCount: 0,
        unmatchedCount: 0,
        totalAmount: 0,
        reconciledAmount: 0,
        unreconciledAmount: 0,
        totalCrAmount: 0,
        totalDbAmount: 0,
        reconciledCountPct: 0,
        reconciledAmountPct: 0,
      });
    }
    const bs = bankSummaryMap.get(bankKey)!;
    const amt = Math.abs(row.mutasi.amount || 0);
    const isReconciledCount =
      row.status === 'connected_exact' || row.status === 'connected_partial';
    const rowReconciledAmt =
      row.status === 'connected_exact'
        ? amt
        : row.status === 'connected_partial'
        ? Math.min(amt, row.allocatedAmount)
        : 0;

    bs.totalCount += 1;
    bs.totalAmount += amt;
    bs.reconciledAmount += rowReconciledAmt;
    if (row.mutasi.type === 'CR') {
      bs.totalCrAmount += amt;
      crTotal += amt;
      crReconciled += rowReconciledAmt;
    } else {
      bs.totalDbAmount += amt;
      dbTotal += amt;
      dbReconciled += rowReconciledAmt;
    }

    totalAmount += amt;
    reconciledAmount += rowReconciledAmt;

    if (row.status === 'connected_exact') {
      bs.connectedExactCount += 1;
      connectedExactCount += 1;
    } else if (row.status === 'connected_partial') {
      bs.connectedPartialCount += 1;
      connectedPartialCount += 1;
    } else if (row.status === 'suggested_high') {
      bs.suggestedHighCount += 1;
      suggestedHighCount += 1;
      if (!row.hasDuplicateWarning) {
        batchEligibleHighCount += 1;
      }
    } else if (row.status === 'suggested_medium') {
      bs.suggestedMediumCount += 1;
      suggestedMediumCount += 1;
    } else {
      bs.unmatchedCount += 1;
      unmatchedCount += 1;
    }

    if (isReconciledCount) {
      // counted via exact/partial counters
    }
  }

  const bankSummaries = Array.from(bankSummaryMap.values())
    .filter((b) => b.totalCount > 0 || rekeningList.some((r) => r.nama === b.bankAccount))
    .map((b) => {
      const linkedTotal = b.connectedExactCount + b.connectedPartialCount;
      b.unreconciledAmount = Math.max(0, b.totalAmount - b.reconciledAmount);
      b.reconciledCountPct =
        b.totalCount > 0 ? Math.round((linkedTotal / b.totalCount) * 100) : 0;
      b.reconciledAmountPct =
        b.totalAmount > 0 ? Math.round((b.reconciledAmount / b.totalAmount) * 100) : 0;
      return b;
    });

  const moduleBreakdowns: ModuleReconciliationBreakdown[] = (
    Object.keys(moduleStatsMap) as ModuleReconciliationBreakdown['sourceType'][]
  ).map((sourceType) => ({
    sourceType,
    label: moduleStatsMap[sourceType].label,
    linkedCount: moduleStatsMap[sourceType].linkedCount,
    linkedAmount: moduleStatsMap[sourceType].linkedAmount,
  }));

  const totalCount = rows.length;
  const connectedTotalCount = connectedExactCount + connectedPartialCount;
  const reconciledRatePct =
    totalCount > 0 ? Math.round((connectedTotalCount / totalCount) * 100) : 0;

  return {
    rows,
    bankSummaries,
    moduleBreakdowns,
    totalCount,
    connectedExactCount,
    connectedPartialCount,
    suggestedHighCount,
    suggestedMediumCount,
    readyForOneClickCount: suggestedHighCount + suggestedMediumCount,
    batchEligibleHighCount,
    unmatchedCount,
    totalAmount,
    reconciledAmount,
    unreconciledAmount: Math.max(0, totalAmount - reconciledAmount),
    reconciledRatePct,
    crTotal,
    crReconciled,
    dbTotal,
    dbReconciled,
  };
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export function exportReconciliationCsv(
  rows: ReconciliationAnalyzedRow[],
  filterLabel: string
): string {
  const headers = [
    'ID Mutasi',
    'Rekening Bank',
    'Tanggal',
    'Tipe',
    'Nominal Mutasi',
    'Keterangan Bank',
    'Status Rekonsiliasi',
    'Nominal Teralokasi',
    'Selisih Nominal',
    'Transaksi Terhubung',
    'Kandidat Saran Otomatis',
    'Skor Saran (%)',
    'Alasan Kecocokan',
    'Peringatan Duplikasi',
  ];

  const lines = rows.map((row) => {
    const sug = row.topSuggestion;
    const statusLabel = getStatusLabelIndo(row.status);
    return [
      escapeCsvCell(row.mutasi.id),
      escapeCsvCell(row.mutasi.bankAccount),
      escapeCsvCell(row.mutasi.date),
      escapeCsvCell(row.mutasi.type),
      escapeCsvCell(row.mutasi.amount),
      escapeCsvCell(row.mutasi.keteranganBank),
      escapeCsvCell(statusLabel),
      escapeCsvCell(row.allocatedAmount),
      escapeCsvCell(row.discrepancyAmount),
      escapeCsvCell(row.linkedSummary),
      escapeCsvCell(sug ? `${sug.kode} (${sug.displayName})` : '-'),
      escapeCsvCell(sug ? `${sug.score}%` : '-'),
      escapeCsvCell(sug ? sug.reasons.join(' | ') : '-'),
      escapeCsvCell(row.hasDuplicateWarning ? 'Ya - Sudah terhubung di mutasi lain' : 'Tidak'),
    ].join(',');
  });

  const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...lines].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeFilter = filterLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const filename = `rekonsiliasi-mutasi-${safeFilter}-${dateStamp}.csv`;
  a.setAttribute('href', url);
  a.setAttribute('download', filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return filename;
}

export function exportReconciliationPdf(
  digest: ReconciliationWorkspaceDigest,
  filteredRows: ReconciliationAnalyzedRow[],
  filterLabel: string
): string {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const usableWidth = pageWidth - marginX * 2;
  const nowStr = new Date().toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  // Top Header Band
  doc.setFillColor(5, 130, 142); // #05828e
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('LAPORAN REKONSILIASI OTOMATIS MUTASI BANK & TRANSAKSI', marginX, 10);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Cakupan Filter: ${filterLabel}   |   Dicetak: ${nowStr}   |   Total Baris Tampil: ${filteredRows.length}`,
    marginX,
    17
  );

  // Executive Summary Strip
  let cursorY = 28;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('1. Ringkasan Eksekutif Lintas Rekening', marginX, cursorY);
  cursorY += 4;

  const boxWidth = (usableWidth - 9) / 4;
  const summaryBoxes = [
    {
      title: 'TINGKAT REKONSILIASI',
      value: `${digest.reconciledRatePct}% (${digest.connectedExactCount + digest.connectedPartialCount}/${digest.totalCount})`,
      sub: `${formatRpId(digest.reconciledAmount)} terekonsiliasi`,
    },
    {
      title: 'SIAP KONFIRMASI 1-KLIK',
      value: `${digest.readyForOneClickCount} mutasi`,
      sub: `${digest.batchEligibleHighCount} skor >=80% aman batch`,
    },
    {
      title: 'SELISIH ALOKASI',
      value: `${digest.connectedPartialCount} mutasi`,
      sub: 'Butuh penyesuaian split / admin',
    },
    {
      title: 'BELUM ADA KANDIDAT',
      value: `${digest.unmatchedCount} mutasi`,
      sub: `${formatRpId(digest.unreconciledAmount)} belum terhubung`,
    },
  ];

  summaryBoxes.forEach((box, idx) => {
    const x = marginX + idx * (boxWidth + 3);
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(203, 213, 225);
    doc.rect(x, cursorY, boxWidth, 17, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(box.title, x + 3, cursorY + 5);
    doc.setFontSize(10.5);
    doc.setTextColor(15, 23, 42);
    doc.text(box.value, x + 3, cursorY + 10.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(box.sub, x + 3, cursorY + 15);
  });

  cursorY += 23;

  // Bank Summary Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(15, 23, 42);
  doc.text('2. Ringkasan Kondisi per Rekening Bank', marginX, cursorY);
  cursorY += 3;

  const bankCols = [44, 24, 28, 28, 26, 28, 46, 49];
  const bankHeaders = [
    'Rekening',
    'Total',
    'Terhubung',
    'Siap 1-Klik',
    'Selisih',
    'Belum Cocok',
    'Nominal Total',
    'Terekonsiliasi',
  ];

  doc.setFillColor(30, 41, 59);
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.rect(marginX, cursorY, usableWidth, 7, 'F');
  let colX = marginX;
  bankHeaders.forEach((h, i) => {
    doc.text(h, colX + 2, cursorY + 4.8);
    colX += bankCols[i];
  });
  cursorY += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  digest.bankSummaries.forEach((b, idx) => {
    if (idx % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, cursorY, usableWidth, 6.5, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, cursorY + 6.5, marginX + usableWidth, cursorY + 6.5);
    doc.setTextColor(15, 23, 42);

    const vals = [
      b.bankAccount.slice(0, 22),
      String(b.totalCount),
      `${b.connectedExactCount} (${b.reconciledCountPct}%)`,
      String(b.suggestedHighCount + b.suggestedMediumCount),
      String(b.connectedPartialCount),
      String(b.unmatchedCount),
      formatRpId(b.totalAmount),
      `${formatRpId(b.reconciledAmount)} (${b.reconciledAmountPct}%)`,
    ];
    let x = marginX;
    vals.forEach((v, i) => {
      doc.text(v, x + 2, cursorY + 4.5);
      x += bankCols[i];
    });
    cursorY += 6.5;
  });

  cursorY += 7;

  // Detail Rows Header
  const detailCols = [25, 22, 12, 30, 68, 34, 82];
  const detailHeaders = [
    'Rekening',
    'Tanggal',
    'Tipe',
    'Nominal',
    'Keterangan Bank',
    'Status',
    'Tautan / Kandidat Saran',
  ];

  const drawDetailHeader = (yPos: number): number => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    doc.text('3. Rincian Baris Rekonsiliasi (Sesuai Filter)', marginX, yPos);
    const headerY = yPos + 3;
    doc.setFillColor(5, 130, 142);
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.rect(marginX, headerY, usableWidth, 7, 'F');
    let cx = marginX;
    detailHeaders.forEach((h, i) => {
      doc.text(h, cx + 2, headerY + 4.8);
      cx += detailCols[i];
    });
    return headerY + 7;
  };

  if (cursorY > pageHeight - 30) {
    doc.addPage();
    cursorY = 14;
  }
  cursorY = drawDetailHeader(cursorY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);

  filteredRows.forEach((row, index) => {
    const ketText = (row.mutasi.keteranganBank || '-').replace(/\s+/g, ' ').trim();
    const targetText =
      row.linkedSummary !== '-'
        ? row.linkedSummary
        : row.topSuggestion
        ? `Saran ${row.topSuggestion.score}%: ${row.topSuggestion.kode} (${row.topSuggestion.displayName})`
        : 'Belum ada kandidat otomatis';

    const ketLines = doc.splitTextToSize(ketText, detailCols[4] - 4).slice(0, 2);
    const targetLines = doc.splitTextToSize(targetText, detailCols[6] - 4).slice(0, 2);
    const rowHeight = Math.max(7, Math.max(ketLines.length, targetLines.length) * 3.8 + 2.5);

    if (cursorY + rowHeight > pageHeight - 12) {
      doc.addPage();
      cursorY = drawDetailHeader(14);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
    }

    if (index % 2 === 1) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, cursorY, usableWidth, rowHeight, 'F');
    }
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, cursorY + rowHeight, marginX + usableWidth, cursorY + rowHeight);

    doc.setTextColor(15, 23, 42);
    let x = marginX;
    doc.text((row.mutasi.bankAccount || '-').slice(0, 14), x + 2, cursorY + 4.3);
    x += detailCols[0];

    doc.text((row.mutasi.date || '-').slice(0, 12), x + 2, cursorY + 4.3);
    x += detailCols[1];

    doc.text(row.mutasi.type, x + 2, cursorY + 4.3);
    x += detailCols[2];

    doc.text(formatRpId(row.mutasi.amount), x + 2, cursorY + 4.3);
    x += detailCols[3];

    doc.text(ketLines, x + 2, cursorY + 4.1);
    x += detailCols[4];

    doc.text(getStatusLabelIndo(row.status).slice(0, 20), x + 2, cursorY + 4.3);
    x += detailCols[5];

    doc.text(targetLines, x + 2, cursorY + 4.1);

    cursorY += rowHeight;
  });

  // Footer page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p += 1) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Halaman ${p} dari ${totalPages}  ·  Pusat Rekonsiliasi Mutasi`,
      pageWidth - marginX,
      pageHeight - 5,
      { align: 'right' }
    );
  }

  const dateStamp = new Date().toISOString().slice(0, 10);
  const safeFilter = filterLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const filename = `laporan-rekonsiliasi-mutasi-${safeFilter}-${dateStamp}.pdf`;
  doc.save(filename);
  return filename;
}
