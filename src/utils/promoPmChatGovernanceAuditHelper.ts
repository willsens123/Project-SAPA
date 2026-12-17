import {
  ChatAutoLogItem,
  ChatAutoRule,
  detectViaFromKode,
  isViaAllowedByRule,
  loadChatAutoLogs,
  loadChatAutoRules,
  renderTemplateMessage,
  saveChatAutoLogs,
  saveChatAutoRules,
} from '../chatAutoSalurData';
import { DonasiOrder } from '../donasiData';
import { stripUndefinedForFirestore } from '../firebase/firestoreSanitizer';
import { IdentitasItem } from '../identitasData';
import {
  checkTransaksiRealTime,
  getKontenPromosiFromStorage,
  saveKontenPromosiToStorage,
} from '../kontenPromosiData';
import { loadListPM, saveListPM } from '../listPMData';
import { ResiItem, loadResiItems } from '../resiData';
import { SalurOrder, SalurProduct } from '../salurData';
import {
  calculateTemplatePMRate,
  loadTemplatePM,
  saveTemplatePM,
} from '../templatePMData';
import { loadTimelinePMJourneys } from '../timelinePMData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import {
  KontenPromosiItem,
  ListPMDetailRow,
  ListPMItem,
  TemplatePMItem,
  TimelinePMJourney,
} from '../types';
import {
  INITIAL_VIA_TRANSAKSI_SALUR,
  ViaTransaksiSalurItem,
} from '../viaSalurData';
import { dispatchAuditEvent } from './auditEventBus';

export const PROMO_PM_CHAT_GOVERNANCE_UPDATED_EVENT =
  'yppln_promo_pm_chat_governance_updated';

export function emitPromoPmChatGovernanceUpdated(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PROMO_PM_CHAT_GOVERNANCE_UPDATED_EVENT)
    );
  }
}

export type PromoPmChatPillar =
  | 'konten_promosi'
  | 'template_pm'
  | 'pipeline_rincian'
  | 'chat_auto';

export type PromoPmChatSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export interface PromoPmChatGovernanceIssue {
  id: string;
  pillar: PromoPmChatPillar;
  severity: PromoPmSeverityCompat;
  title: string;
  detail: string;
  impact: string;
  entityLabel: string;
  canAutoFix: boolean;
}

type PromoPmSeverityCompat = PromoPmChatSeverity;

export interface PromoPmChatGovernanceDigest {
  kontenPromosiIssues: PromoPmChatGovernanceIssue[];
  templatePmIssues: PromoPmChatGovernanceIssue[];
  pipelineRincianIssues: PromoPmChatGovernanceIssue[];
  chatAutoIssues: PromoPmChatGovernanceIssue[];
  allIssues: PromoPmChatGovernanceIssue[];
  totalIssueCount: number;
  criticalCount: number;
  fixableCount: number;
  activeKontenCount: number;
  activeTemplateCount: number;
  pipelineCampaignCount: number;
  activeChatAutoRuleCount: number;
}

export interface BuildPromoPmChatGovernanceDigestParams {
  kontenPromosiList?: KontenPromosiItem[];
  templatePMList?: TemplatePMItem[];
  listPMList?: ListPMItem[];
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  identitasList?: IdentitasItem[];
  viaSalurList?: ViaTransaksiSalurItem[];
  chatAutoRules?: ChatAutoRule[];
  chatAutoLogs?: ChatAutoLogItem[];
  resiList?: ResiItem[];
  timelineJourneys?: TimelinePMJourney[];
}

function normalizePhone62(raw?: string): string {
  const digits = (raw || '').replace(/[^\d+]/g, '').trim();
  if (!digits) return '';
  if (digits.startsWith('+62')) return digits;
  if (digits.startsWith('62')) return `+${digits}`;
  if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
  return digits.startsWith('+') ? digits : `+62${digits}`;
}

function needsPhoneNormalization(raw?: string): boolean {
  const trimmed = (raw || '').trim();
  if (!trimmed) return false;
  return !trimmed.startsWith('+62');
}

function resolveCanonicalTemplateId(
  rawTemplateId: string | undefined,
  rawTemplateName: string | undefined,
  templates: TemplatePMItem[]
): TemplatePMItem | undefined {
  if (!templates.length) return undefined;
  const idLower = (rawTemplateId || '').trim().toLowerCase();
  const nameLower = (rawTemplateName || '').trim().toLowerCase();

  const exactId = templates.find((t) => t.id.toLowerCase() === idLower);
  if (exactId) return exactId;

  // Known seed alias mappings between ChatAutoSalur & TemplatePM
  if (
    idLower === 'tpm-resi-salur' ||
    nameLower.includes('pemberitahuan resi') ||
    nameLower.includes('kirim resi')
  ) {
    const kResi = templates.find(
      (t) =>
        t.id === 'tpm-2' ||
        t.namaTemplate.toLowerCase().includes('kirim resi') ||
        t.namaTemplate.toLowerCase().includes('resi')
    );
    if (kResi) return kResi;
  }

  if (
    idLower === 'tpm-konfirmasi-salur' ||
    nameLower.includes('konfirmasi penerimaan')
  ) {
    const konf = templates.find(
      (t) =>
        t.id === 'tpm-followup-paket' ||
        t.namaTemplate.toLowerCase().includes('konfirmasi penerimaan')
    );
    if (konf) return konf;
  }

  if (nameLower) {
    const byName = templates.find(
      (t) =>
        t.namaTemplate.toLowerCase() === nameLower ||
        t.namaTemplate.toLowerCase().includes(nameLower) ||
        nameLower.includes(t.namaTemplate.toLowerCase())
    );
    if (byName) return byName;
  }

  return undefined;
}

function buildExpectedItemSummary(
  targetItems: KontenPromosiItem['targetItems']
): string {
  if (!targetItems || targetItems.length === 0) return '';
  if (targetItems.length === 1) return targetItems[0].title;
  return `${targetItems[0].title}, + ${targetItems.length - 1} more item`;
}

function buildBlacklistSet(identitasList: IdentitasItem[]): {
  ids: Set<string>;
  phones: Set<string>;
  names: Set<string>;
} {
  const ids = new Set<string>();
  const phones = new Set<string>();
  const names = new Set<string>();

  identitasList.forEach((idn) => {
    if (!String(idn.status || '').toLowerCase().includes('blacklist')) return;
    if (idn.id) ids.add(idn.id.toLowerCase().trim());
    if (idn.codeId) ids.add(idn.codeId.toLowerCase().trim());
    if (idn.nomorHandPhone) phones.add(normalizePhone62(idn.nomorHandPhone));
    if (idn.namaLengkap) names.add(idn.namaLengkap.toLowerCase().trim());
    if (idn.namaPanggilan) names.add(idn.namaPanggilan.toLowerCase().trim());
  });

  return { ids, phones, names };
}

function computeExpectedProgress(pm: ListPMItem): {
  total: number;
  doneCount: number;
  percent: number;
} {
  if (pm.detailRows && pm.detailRows.length > 0) {
    const total = pm.detailRows.length;
    const doneCount = pm.detailRows.filter(
      (r) => r.status === 'done_teal' || r.status === 'done_gray'
    ).length;
    return {
      total,
      doneCount,
      percent: Math.round((doneCount / total) * 100),
    };
  }
  if (pm.recipients && pm.recipients.length > 0) {
    const total = pm.recipients.length;
    const doneCount = pm.recipients.filter((r) => r.isSent).length;
    return {
      total,
      doneCount,
      percent: Math.round((doneCount / total) * 100),
    };
  }
  return { total: 0, doneCount: 0, percent: pm.progressPercent || 0 };
}

export function buildPromoPmChatGovernanceDigest(
  params: BuildPromoPmChatGovernanceDigestParams = {}
): PromoPmChatGovernanceDigest {
  const kontenList = params.kontenPromosiList ?? getKontenPromosiFromStorage();
  const templateList = params.templatePMList ?? loadTemplatePM();
  const listPM = params.listPMList ?? loadListPM();
  const salurItems = params.salurItems ?? [];
  const salurOrders = params.salurOrders ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];
  const identitasList = params.identitasList ?? [];
  const viaSalurList =
    params.viaSalurList && params.viaSalurList.length > 0
      ? params.viaSalurList
      : INITIAL_VIA_TRANSAKSI_SALUR;
  const chatAutoRules = params.chatAutoRules ?? loadChatAutoRules();
  const chatAutoLogs = params.chatAutoLogs ?? loadChatAutoLogs();
  const resiList = params.resiList ?? loadResiItems();
  const timelineJourneys = params.timelineJourneys ?? loadTimelinePMJourneys();

  const kontenPromosiIssues: PromoPmChatGovernanceIssue[] = [];
  const templatePmIssues: PromoPmChatGovernanceIssue[] = [];
  const pipelineRincianIssues: PromoPmChatGovernanceIssue[] = [];
  const chatAutoIssues: PromoPmChatGovernanceIssue[] = [];

  // =========================================================================
  // PILAR 1: Konten Promosi (Atribusi Real-Time, Durasi, Target Item & Reach)
  // =========================================================================
  kontenList.forEach((konten) => {
    const rt = checkTransaksiRealTime(
      konten,
      salurOrders,
      donasiOrders,
      transaksiAjarList
    );
    const storedCount = konten.transaksiCount ?? 0;

    if (storedCount !== rt.totalCount) {
      kontenPromosiIssues.push({
        id: `kp-drift-${konten.id}`,
        pillar: 'konten_promosi',
        severity: 'HIGH',
        title: `Atribusi transaksi "${konten.judul}" tidak sinkron`,
        detail: `Tersimpan ${storedCount} transaksi, sedangkan pencocokan real-time lintas S-SALUR, D-DONASI & A-AJAR mencatat ${rt.totalCount} unit (${rt.startDateStr}–${rt.endDateStr}).`,
        impact:
          'Efektivitas kampanye konten promosi terbaca terlalu tinggi/rendah pada evaluasi mingguan.',
        entityLabel: `${konten.judul} · ${konten.format}`,
        canAutoFix: true,
      });
    }

    const expectedSummary = buildExpectedItemSummary(konten.targetItems);
    const hasDurationGap =
      konten.setWaktuHari === undefined || konten.setWaktuHari <= 0;
    const hasSummaryGap =
      Boolean(expectedSummary) &&
      konten.itemSummary.trim() !== expectedSummary.trim();

    if (hasDurationGap || hasSummaryGap) {
      kontenPromosiIssues.push({
        id: `kp-meta-${konten.id}`,
        pillar: 'konten_promosi',
        severity: 'MEDIUM',
        title: `Metadata jendela & ringkasan "${konten.judul}" belum seragam`,
        detail: [
          hasDurationGap ? 'Field setWaktuHari belum diisi eksplisit' : '',
          hasSummaryGap
            ? `itemSummary ("${konten.itemSummary}") belum selaras dengan daftar targetItems`
            : '',
        ]
          .filter(Boolean)
          .join('; '),
        impact:
          'Durasi evaluasi konversi dan ringkasan produk pada kartu konten menjadi inkonsisten.',
        entityLabel: konten.judul,
        canAutoFix: true,
      });
    }

    if (salurItems.length > 0 && konten.targetItems?.length > 0) {
      const brokenTargets = konten.targetItems.filter((t) => {
        const byId = salurItems.some((p) => p.id === t.id);
        const byTitle = salurItems.some(
          (p) => p.title.toLowerCase().trim() === t.title.toLowerCase().trim()
        );
        return !byId && !byTitle;
      });
      if (brokenTargets.length > 0) {
        kontenPromosiIssues.push({
          id: `kp-target-${konten.id}`,
          pillar: 'konten_promosi',
          severity: 'MEDIUM',
          title: `${brokenTargets.length} target item di "${konten.judul}" tidak terhubung ke katalog`,
          detail: `Target "${brokenTargets.map((b) => b.title).join(', ')}" belum cocok dengan ID/judul Master Item S-SALUR.`,
          impact:
            'Pencocokan order otomatis berisiko melewatkan penjualan item tersebut.',
          entityLabel: konten.judul,
          canAutoFix: true,
        });
      }
    }

    const totalReach =
      (konten.ig?.reach || 0) +
      (konten.tiktok?.reach || 0) +
      (konten.jarkom?.reach || 0);
    if (totalReach === 0) {
      kontenPromosiIssues.push({
        id: `kp-reach-${konten.id}`,
        pillar: 'konten_promosi',
        severity: 'LOW',
        title: `Metrik jangkauan kanal "${konten.judul}" masih 0`,
        detail:
          'Instagram, TikTok, dan Jarkom belum mencatat angka reach setelah tanggal sebar.',
        impact: 'Rasio konversi per kanal promosi belum bisa dibandingkan.',
        entityLabel: konten.judul,
        canAutoFix: false,
      });
    }
  });

  // =========================================================================
  // PILAR 2: Template PM (Binding Chat Auto, Lampiran Gambar & Kelengkapan)
  // =========================================================================
  chatAutoRules.forEach((rule) => {
    const exactMatch = templateList.find((t) => t.id === rule.templatePmId);
    if (!exactMatch) {
      const candidate = resolveCanonicalTemplateId(
        rule.templatePmId,
        rule.templatePmName,
        templateList
      );
      templatePmIssues.push({
        id: `tpm-rule-bind-${rule.id}`,
        pillar: 'template_pm',
        severity: 'CRITICAL',
        title: `Aturan Chat Auto "${rule.namaAturan}" menunjuk Template PM tidak valid`,
        detail: `ID template "${rule.templatePmId}" tidak ditemukan di Master Template PM.${
          candidate
            ? ` Dapat ditautkan ke "${candidate.namaTemplate}" (${candidate.id}).`
            : ''
        }`,
        impact:
          'Pesan otomatis saat input resi akan jatuh ke template cadangan yang tidak sesuai konteks.',
        entityLabel: `${rule.namaAturan} · ${rule.templatePmId}`,
        canAutoFix: true,
      });
    } else if (!exactMatch.aktif && rule.aktif) {
      templatePmIssues.push({
        id: `tpm-inactive-rule-${exactMatch.id}-${rule.id}`,
        pillar: 'template_pm',
        severity: 'HIGH',
        title: `Template "${exactMatch.namaTemplate}" nonaktif padahal dipakai aturan aktif`,
        detail: `Aturan "${rule.namaAturan}" sedang aktif, tetapi template terkait berstatus tidak aktif.`,
        impact: 'Operator kesulitan memantau dan memilih template aktif pada List PM.',
        entityLabel: exactMatch.namaTemplate,
        canAutoFix: true,
      });
    }
  });

  templateList.forEach((tpl) => {
    if (tpl.hasImage && !tpl.imageUrl) {
      templatePmIssues.push({
        id: `tpm-img-${tpl.id}`,
        pillar: 'template_pm',
        severity: 'MEDIUM',
        title: `Template "${tpl.namaTemplate}" bertanda gambar tanpa aset visual`,
        detail:
          'Properti hasImage bernilai aktif namun URL atau SVG lampiran gambar masih kosong.',
        impact:
          'Admin mengira template membawa poster lampiran saat mengirim broadcast PM.',
        entityLabel: tpl.namaTemplate,
        canAutoFix: true,
      });
    }

    const missingMeta =
      !tpl.proyekSapa?.trim() ||
      !tpl.itemTerkait?.trim() ||
      tpl.baseRatePercent === undefined;
    if (missingMeta) {
      templatePmIssues.push({
        id: `tpm-meta-${tpl.id}`,
        pillar: 'template_pm',
        severity: 'LOW',
        title: `Metadata proyek, item, atau rate "${tpl.namaTemplate}" belum lengkap`,
        detail: [
          !tpl.proyekSapa?.trim() ? 'proyekSapa kosong' : '',
          !tpl.itemTerkait?.trim() ? 'itemTerkait kosong' : '',
          tpl.baseRatePercent === undefined ? 'baseline %Rate belum terisi' : '',
        ]
          .filter(Boolean)
          .join(' · '),
        impact:
          'Perhitungan konversi template pada tabel Template PM kurang presisi.',
        entityLabel: tpl.namaTemplate,
        canAutoFix: true,
      });
    }
  });

  // =========================================================================
  // PILAR 3: Pipeline PM, Rincian Broadcast & Timeline PM
  // =========================================================================
  const blacklist = buildBlacklistSet(identitasList);

  listPM.forEach((pm) => {
    const prog = computeExpectedProgress(pm);
    if (prog.total > 0 && pm.progressPercent !== prog.percent) {
      pipelineRincianIssues.push({
        id: `pm-prog-${pm.id}`,
        pillar: 'pipeline_rincian',
        severity: 'HIGH',
        title: `Progress "${pm.proyekSapa}" (${pm.progressPercent}%) tidak cocok dengan Rincian (${prog.percent}%)`,
        detail: `Tercatat ${prog.doneCount} dari ${prog.total} penerima selesai dikirim, tetapi kartu Pipeline/List PM menampilkan ${pm.progressPercent}%.`,
        impact:
          'Laporan progres tim di Pipeline List PM dan Rincian List PM saling bertolak belakang.',
        entityLabel: `${pm.proyekSapa} · ${pm.proyekKode}`,
        canAutoFix: true,
      });
    }

    if (
      prog.total > 0 &&
      prog.percent === 100 &&
      pm.statusBisaPM &&
      pm.statusBisaPM !== 'sudah'
    ) {
      pipelineRincianIssues.push({
        id: `pm-stage-${pm.id}`,
        pillar: 'pipeline_rincian',
        severity: 'MEDIUM',
        title: `Status pipeline "${pm.proyekSapa}" belum maju ke Selesai meski 100% terkirim`,
        detail: `Seluruh ${prog.total} target sudah terkirim, namun tahap pipeline masih "${pm.statusBisaPM}".`,
        impact: 'Kartu menumpuk di kolom antrean aktif Pipeline List PM.',
        entityLabel: pm.proyekSapa,
        canAutoFix: true,
      });
    }

    const rows = pm.detailRows || [];
    let unformattedPhoneCount = 0;
    let unlinkedIdentitasCount = 0;
    let blacklistedPendingCount = 0;
    let missingTemplateRowCount = 0;

    rows.forEach((row) => {
      if (needsPhoneNormalization(row.nomorHp)) unformattedPhoneCount++;

      const rowPhoneNorm = normalizePhone62(row.nomorHp);
      const rowNameLower = (row.nama || '').toLowerCase().trim();
      const rowIdLower = (row.identitasId || '').toLowerCase().trim();
      const rowCodeLower = (row.codeId || '').toLowerCase().trim();

      if (!row.identitasId && identitasList.length > 0) {
        const matched = identitasList.find(
          (idn) =>
            (rowCodeLower && idn.codeId?.toLowerCase().trim() === rowCodeLower) ||
            (rowPhoneNorm && normalizePhone62(idn.nomorHandPhone) === rowPhoneNorm) ||
            (rowNameLower &&
              (idn.namaLengkap?.toLowerCase().trim() === rowNameLower ||
                idn.namaPanggilan?.toLowerCase().trim() === rowNameLower))
        );
        if (matched) unlinkedIdentitasCount++;
      }

      const isBlacklisted =
        (rowIdLower && blacklist.ids.has(rowIdLower)) ||
        (rowCodeLower && blacklist.ids.has(rowCodeLower)) ||
        (rowPhoneNorm && blacklist.phones.has(rowPhoneNorm)) ||
        (rowNameLower && blacklist.names.has(rowNameLower));
      if (isBlacklisted && row.status === 'pending') {
        blacklistedPendingCount++;
      }

      if (!row.templateName?.trim() || !row.templateContent?.trim()) {
        missingTemplateRowCount++;
      }
    });

    if (blacklistedPendingCount > 0) {
      pipelineRincianIssues.push({
        id: `pm-blacklist-${pm.id}`,
        pillar: 'pipeline_rincian',
        severity: 'CRITICAL',
        title: `${blacklistedPendingCount} target berstatus Blacklist masih pending di "${pm.proyekSapa}"`,
        detail:
          'Penerima yang masuk daftar Blacklist tetap tercatat menunggu broadcast WhatsApp.',
        impact: 'Berisiko mengirim pesan ke kontak yang seharusnya diblokir.',
        entityLabel: pm.proyekSapa,
        canAutoFix: true,
      });
    }

    if (
      unformattedPhoneCount > 0 ||
      unlinkedIdentitasCount > 0 ||
      missingTemplateRowCount > 0
    ) {
      pipelineRincianIssues.push({
        id: `pm-rows-${pm.id}`,
        pillar: 'pipeline_rincian',
        severity: 'MEDIUM',
        title: `Kerapian baris Rincian "${pm.proyekSapa}" perlu normalisasi`,
        detail: [
          unformattedPhoneCount > 0
            ? `${unformattedPhoneCount} nomor HP belum format +62`
            : '',
          unlinkedIdentitasCount > 0
            ? `${unlinkedIdentitasCount} baris belum tertaut identitasId`
            : '',
          missingTemplateRowCount > 0
            ? `${missingTemplateRowCount} baris kekurangan template pesan`
            : '',
        ]
          .filter(Boolean)
          .join(' · '),
        impact:
          'Tautan WhatsApp sekali klik dan pelacakan konversi per Identitas ID menjadi kurang akurat.',
        entityLabel: pm.proyekSapa,
        canAutoFix: true,
      });
    }
  });

  if (timelineJourneys.length > 0 && listPM.length > 0) {
    const emptyJourneys = timelineJourneys.filter(
      (j) => !j.nodes || j.nodes.length === 0
    );
    if (emptyJourneys.length > 0) {
      pipelineRincianIssues.push({
        id: 'timeline-empty-journeys',
        pillar: 'pipeline_rincian',
        severity: 'LOW',
        title: `${emptyJourneys.length} perjalanan Timeline PM belum memiliki node aktivitas`,
        detail: emptyJourneys.map((j) => j.targetName).join(', '),
        impact: 'Riwayat interaksi group/donatur tampil kosong di Timeline PM.',
        entityLabel: 'Timeline PM',
        canAutoFix: false,
      });
    }
  }

  // =========================================================================
  // PILAR 4: Chat Auto Khusus S-SALUR (Via, Sync Log, & Rule Overlap)
  // =========================================================================
  const validViaIds = new Set(viaSalurList.map((v) => v.id));

  chatAutoRules.forEach((rule) => {
    if (!rule.semuaVia) {
      const invalidVias = (rule.viaIds || []).filter((vid) => !validViaIds.has(vid));
      if (invalidVias.length > 0 || (rule.viaIds || []).length === 0) {
        chatAutoIssues.push({
          id: `ca-via-${rule.id}`,
          pillar: 'chat_auto',
          severity: 'HIGH',
          title: `Kanal Via pada aturan "${rule.namaAturan}" tidak valid/kosong`,
          detail:
            invalidVias.length > 0
              ? `ID Via tidak terdaftar di Master Via S-SALUR: ${invalidVias.join(', ')}.`
              : 'Belum ada kanal Via Transaksi S-SALUR yang dipilih.',
          impact: 'Aturan otomasi gagal mencocokkan transaksi masuk dari resi.',
          entityLabel: rule.namaAturan,
          canAutoFix: true,
        });
      }
    }

    if (rule.aktif) {
      const syncedInListPm = listPM.some(
        (pm) =>
          pm.id === `pm-autochat-${rule.id}` || pm.sourceRuleId === rule.id
      );
      if (!syncedInListPm) {
        chatAutoIssues.push({
          id: `ca-unsynced-pm-${rule.id}`,
          pillar: 'chat_auto',
          severity: 'HIGH',
          title: `Aturan aktif "${rule.namaAturan}" belum tersinkron ke List PM`,
          detail:
            'Aturan aktif belum menghasilkan kartu pemantauan di List PM / Pipeline PM.',
          impact: 'Tim Call Center tidak melihat antrean pengiriman otomatis di List PM.',
          entityLabel: rule.namaAturan,
          canAutoFix: true,
        });
      }
    }

    const matchingLogs = chatAutoLogs.filter((l) => l.ruleId === rule.id);
    const matchingResiCount = resiList.filter((r) => {
      const via = detectViaFromKode(r.kode, viaSalurList);
      return isViaAllowedByRule(rule, via);
    }).length;
    const failedOrPendingLogs = matchingLogs.filter(
      (l) => l.status === 'Gagal' || l.status === 'Terjadwal'
    ).length;

    if (
      matchingLogs.length > 0 &&
      rule.totalTerkirim === 0 &&
      matchingLogs.some((l) => l.status === 'Terkirim')
    ) {
      chatAutoIssues.push({
        id: `ca-counter-${rule.id}`,
        pillar: 'chat_auto',
        severity: 'LOW',
        title: `Penghitung log "${rule.namaAturan}" perlu disinkronkan`,
        detail: `Log mencatat ${
          matchingLogs.filter((l) => l.status === 'Terkirim').length
        } terkirim dan ${failedOrPendingLogs} tertunda/gagal (${matchingResiCount} resi cocok).`,
        impact: 'Angka ringkasan pada kartu aturan Chat Auto tidak mencerminkan log aktual.',
        entityLabel: rule.namaAturan,
        canAutoFix: true,
      });
    }
  });

  // Check broken template ID inside historical logs
  const brokenLogTemplates = chatAutoLogs.filter(
    (l) => !templateList.some((t) => t.id === l.templatePmId)
  );
  if (brokenLogTemplates.length > 0) {
    chatAutoIssues.push({
      id: 'ca-logs-template-drift',
      pillar: 'chat_auto',
      severity: 'MEDIUM',
      title: `${brokenLogTemplates.length} riwayat log Chat Auto merujuk ID template lama`,
      detail: `ID tidak ditemukan di Master Template PM (${Array.from(
        new Set(brokenLogTemplates.map((l) => l.templatePmId))
      ).join(', ')}).`,
      impact: 'Audit penelusuran template pada log historis tidak tertaut ke template aktif.',
      entityLabel: 'Log Chat Auto S-SALUR',
      canAutoFix: true,
    });
  }

  // Check duplicate/overlapping active rules
  const activeRules = chatAutoRules.filter((r) => r.aktif);
  for (let i = 0; i < activeRules.length; i++) {
    for (let j = i + 1; j < activeRules.length; j++) {
      const a = activeRules[i];
      const b = activeRules[j];
      const sameTiming =
        a.pemicu === b.pemicu &&
        a.delayValue === b.delayValue &&
        a.delayUnit === b.delayUnit;
      const overlapVia =
        a.semuaVia ||
        b.semuaVia ||
        a.viaIds.some((vid) => b.viaIds.includes(vid));
      if (sameTiming && overlapVia) {
        chatAutoIssues.push({
          id: `ca-overlap-${a.id}-${b.id}`,
          pillar: 'chat_auto',
          severity: 'HIGH',
          title: `Potensi pesan ganda: "${a.namaAturan}" & "${b.namaAturan}"`,
          detail:
            'Dua aturan aktif memiliki pemicu, jeda waktu, dan kanal Via yang tumpang tindih.',
          impact: 'Pembeli berpotensi menerima dua chat WhatsApp sekaligus.',
          entityLabel: `${a.namaAturan} / ${b.namaAturan}`,
          canAutoFix: false,
        });
      }
    }
  }

  const allIssues = [
    ...kontenPromosiIssues,
    ...templatePmIssues,
    ...pipelineRincianIssues,
    ...chatAutoIssues,
  ];

  const severityOrder: Record<PromoPmChatSeverity, number> = {
    CRITICAL: 0,
    HIGH: 1,
    MEDIUM: 2,
    LOW: 3,
  };
  allIssues.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return {
    kontenPromosiIssues,
    templatePmIssues,
    pipelineRincianIssues,
    chatAutoIssues,
    allIssues,
    totalIssueCount: allIssues.length,
    criticalCount: allIssues.filter((i) => i.severity === 'CRITICAL').length,
    fixableCount: allIssues.filter((i) => i.canAutoFix).length,
    activeKontenCount: kontenList.length,
    activeTemplateCount: templateList.filter((t) => t.aktif).length,
    pipelineCampaignCount: listPM.length,
    activeChatAutoRuleCount: activeRules.length,
  };
}

// ============================================================================
// 1-CLICK HEALING ACTIONS (Idempotent + Firestore-Safe + Audit Logged)
// ============================================================================

export function executeOneClickHealKontenPromosiAttribution(params: {
  kontenPromosiList?: KontenPromosiItem[];
  salurItems?: SalurProduct[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  onUpdateKontenPromosiList?: (updated: KontenPromosiItem[]) => void;
  actorName?: string;
}): {
  kontenUpdated: number;
  targetsAligned: number;
  updatedList: KontenPromosiItem[];
} {
  const sourceList = params.kontenPromosiList ?? getKontenPromosiFromStorage();
  const salurItems = params.salurItems ?? [];
  const salurOrders = params.salurOrders ?? [];
  const donasiOrders = params.donasiOrders ?? [];
  const transaksiAjarList = params.transaksiAjarList ?? [];

  let kontenUpdated = 0;
  let targetsAligned = 0;

  const updatedList = sourceList.map((konten) => {
    let changed = false;

    // 1. Align targetItems against live SalurProduct catalog
    let nextTargets = konten.targetItems || [];
    if (salurItems.length > 0 && nextTargets.length > 0) {
      nextTargets = nextTargets.map((target) => {
        const match =
          salurItems.find((p) => p.id === target.id) ||
          salurItems.find(
            (p) =>
              p.title.toLowerCase().trim() === target.title.toLowerCase().trim()
          );
        if (match && (match.id !== target.id || match.title !== target.title)) {
          targetsAligned++;
          changed = true;
          return stripUndefinedForFirestore({
            ...target,
            id: match.id,
            title: match.title,
            coverKey: match.coverKey || target.coverKey,
          });
        }
        return target;
      });
    }

    // 2. Standardize window duration
    const resolvedDuration = Math.max(
      1,
      konten.setWaktuHari ?? konten.durasiHariCekTransaksi ?? 5
    );
    if (
      konten.setWaktuHari !== resolvedDuration ||
      konten.durasiHariCekTransaksi !== resolvedDuration
    ) {
      changed = true;
    }

    // 3. Synchronize itemSummary
    const expectedSummary = buildExpectedItemSummary(nextTargets);
    const nextSummary =
      expectedSummary || konten.itemSummary || 'Semua Item Terkait';
    if (nextSummary !== konten.itemSummary) {
      changed = true;
    }

    // 4. Recalculate real-time transactions across S-SALUR, D-DONASI, A-AJAR
    const rt = checkTransaksiRealTime(
      {
        ...konten,
        targetItems: nextTargets,
        itemSummary: nextSummary,
        setWaktuHari: resolvedDuration,
        durasiHariCekTransaksi: resolvedDuration,
      },
      salurOrders,
      donasiOrders,
      transaksiAjarList
    );

    if ((konten.transaksiCount ?? 0) !== rt.totalCount) {
      changed = true;
    }

    if (changed) kontenUpdated++;

    return stripUndefinedForFirestore({
      ...konten,
      targetItems: nextTargets,
      itemSummary: nextSummary,
      setWaktuHari: resolvedDuration,
      durasiHariCekTransaksi: resolvedDuration,
      transaksiCount: rt.totalCount,
    });
  });

  saveKontenPromosiToStorage(updatedList);
  params.onUpdateKontenPromosiList?.(updatedList);
  emitPromoPmChatGovernanceUpdated();

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'KONTEN-PROMOSI-ALL',
    recordTitle: 'Perbaikan 1-Klik Atribusi Konten Promosi',
    actionType: 'Ubah',
    field: 'Atribusi & Durasi Transaksi',
    oldValue: 'Atribusi & ringkasan item belum sinkron',
    newValue: `${kontenUpdated} konten diselaraskan, ${targetsAligned} target item ditautkan`,
    alasan:
      'Menyelaraskan transaksiCount real-time lintas S-SALUR/D-DONASI/A-AJAR, durasi setWaktuHari, dan ringkasan target item.',
    author: params.actorName || 'Admin Konten Promosi',
  });

  return { kontenUpdated, targetsAligned, updatedList };
}

export function executeOneClickHealTemplatePmAndBindings(params: {
  templatePMList?: TemplatePMItem[];
  chatAutoRules?: ChatAutoRule[];
  listPMList?: ListPMItem[];
  salurOrders?: SalurOrder[];
  onUpdateTemplatePMList?: (updated: TemplatePMItem[]) => void;
  actorName?: string;
}): {
  templatesUpdated: number;
  rulesRelinked: number;
  updatedTemplates: TemplatePMItem[];
} {
  const templates = params.templatePMList ?? loadTemplatePM();
  const rules = params.chatAutoRules ?? loadChatAutoRules();
  const listPM = params.listPMList ?? loadListPM();
  const salurOrders = params.salurOrders ?? [];

  let templatesUpdated = 0;
  let rulesRelinked = 0;

  const referencedTemplateIds = new Set<string>();
  const updatedRules = rules.map((rule) => {
    const exact = templates.find((t) => t.id === rule.templatePmId);
    if (exact) {
      if (rule.aktif) referencedTemplateIds.add(exact.id);
      return rule;
    }
    const candidate = resolveCanonicalTemplateId(
      rule.templatePmId,
      rule.templatePmName,
      templates
    );
    if (candidate) {
      rulesRelinked++;
      if (rule.aktif) referencedTemplateIds.add(candidate.id);
      return stripUndefinedForFirestore({
        ...rule,
        templatePmId: candidate.id,
        templatePmName: candidate.namaTemplate,
      });
    }
    return rule;
  });

  if (rulesRelinked > 0) {
    saveChatAutoRules(updatedRules);
  }

  const updatedTemplates = templates.map((tpl) => {
    let changed = false;
    let nextAktif = tpl.aktif;
    let nextHasImage = tpl.hasImage;
    let nextProyekSapa = tpl.proyekSapa;
    let nextItemTerkait = tpl.itemTerkait;
    let nextBaseRate = tpl.baseRatePercent;

    if (!nextAktif && referencedTemplateIds.has(tpl.id)) {
      nextAktif = true;
      changed = true;
    }

    if (tpl.hasImage && !tpl.imageUrl) {
      nextHasImage = false;
      changed = true;
    }

    if (!nextProyekSapa?.trim()) {
      nextProyekSapa = tpl.kegiatan || tpl.namaTemplate;
      changed = true;
    }

    if (!nextItemTerkait?.trim()) {
      nextItemTerkait = tpl.kegiatan || 'Program SAPA';
      changed = true;
    }

    if (nextBaseRate === undefined) {
      const calc = calculateTemplatePMRate(tpl, listPM, salurOrders);
      nextBaseRate = calc.ratePercent ?? 0;
      changed = true;
    }

    if (changed) templatesUpdated++;

    return stripUndefinedForFirestore({
      ...tpl,
      aktif: nextAktif,
      hasImage: nextHasImage,
      proyekSapa: nextProyekSapa,
      itemTerkait: nextItemTerkait,
      baseRatePercent: nextBaseRate,
    });
  });

  saveTemplatePM(updatedTemplates);
  params.onUpdateTemplatePMList?.(updatedTemplates);
  emitPromoPmChatGovernanceUpdated();

  dispatchAuditEvent({
    module: 'PROYEK',
    recordId: 'TEMPLATE-PM-ALL',
    recordTitle: 'Perbaikan 1-Klik Template PM & Relasi Chat Auto',
    actionType: 'Ubah',
    field: 'Template PM & Binding Chat Auto',
    oldValue: 'Binding templatePmId / metadata belum selaras',
    newValue: `${templatesUpdated} template dirapikan, ${rulesRelinked} tautan aturan diperbaiki`,
    alasan:
      'Memperbaiki binding templatePmId yang patah dari Chat Auto, membersihkan flag gambar kosong, dan melengkapi metadata/baseline rate.',
    author: params.actorName || 'Admin Template PM',
  });

  return { templatesUpdated, rulesRelinked, updatedTemplates };
}

export function executeOneClickHealPipelineAndRincianPm(params: {
  listPMList?: ListPMItem[];
  identitasList?: IdentitasItem[];
  templatePMList?: TemplatePMItem[];
  onUpdateListPMList?: (updated: ListPMItem[]) => void;
  actorName?: string;
}): {
  campaignsUpdated: number;
  rowsNormalized: number;
  blacklistedFlagged: number;
  updatedList: ListPMItem[];
} {
  const sourceList = params.listPMList ?? loadListPM();
  const identitasList = params.identitasList ?? [];
  const templateList = params.templatePMList ?? loadTemplatePM();
  const blacklist = buildBlacklistSet(identitasList);

  let campaignsUpdated = 0;
  let rowsNormalized = 0;
  let blacklistedFlagged = 0;

  const updatedList = sourceList.map((pm) => {
    let changed = false;

    const matchingTemplate = resolveCanonicalTemplateId(
      undefined,
      pm.proyekSapa,
      templateList
    );

    const nextRows: ListPMDetailRow[] | undefined = pm.detailRows
      ? pm.detailRows.map((row) => {
          let rowChanged = false;
          let nextPhone = row.nomorHp;
          let nextIdentitasId = row.identitasId;
          let nextCodeId = row.codeId;
          let nextStatus = row.status;
          let nextTemplateName = row.templateName;
          let nextTemplateContent = row.templateContent;

          if (needsPhoneNormalization(row.nomorHp)) {
            nextPhone = normalizePhone62(row.nomorHp);
            rowChanged = true;
          }

          const normPhone = normalizePhone62(nextPhone);
          const nameLower = (row.nama || '').toLowerCase().trim();
          const codeLower = (row.codeId || '').toLowerCase().trim();

          if (!nextIdentitasId && identitasList.length > 0) {
            const matched = identitasList.find(
              (idn) =>
                (codeLower && idn.codeId?.toLowerCase().trim() === codeLower) ||
                (normPhone && normalizePhone62(idn.nomorHandPhone) === normPhone) ||
                (nameLower &&
                  (idn.namaLengkap?.toLowerCase().trim() === nameLower ||
                    idn.namaPanggilan?.toLowerCase().trim() === nameLower))
            );
            if (matched) {
              nextIdentitasId = matched.id;
              if (!nextCodeId && matched.codeId) nextCodeId = matched.codeId;
              rowChanged = true;
            }
          }

          const isBlacklisted =
            (nextIdentitasId && blacklist.ids.has(nextIdentitasId.toLowerCase())) ||
            (nextCodeId && blacklist.ids.has(nextCodeId.toLowerCase())) ||
            (normPhone && blacklist.phones.has(normPhone)) ||
            (nameLower && blacklist.names.has(nameLower));

          if (isBlacklisted && nextStatus === 'pending') {
            nextStatus = 'menolak';
            blacklistedFlagged++;
            rowChanged = true;
          }

          if (!nextTemplateName?.trim()) {
            nextTemplateName =
              matchingTemplate?.namaTemplate || pm.proyekSapa || 'Template PM';
            rowChanged = true;
          }

          if (!nextTemplateContent?.trim()) {
            nextTemplateContent =
              pm.templatePesan || matchingTemplate?.isiPesan || '-';
            rowChanged = true;
          }

          if (rowChanged) {
            rowsNormalized++;
            changed = true;
          }

          return stripUndefinedForFirestore({
            ...row,
            nomorHp: nextPhone,
            identitasId: nextIdentitasId,
            codeId: nextCodeId,
            status: nextStatus,
            templateName: nextTemplateName,
            templateContent: nextTemplateContent,
          });
        })
      : undefined;

    const nextRecipients = pm.recipients
      ? pm.recipients.map((rec) => {
          if (needsPhoneNormalization(rec.nomorHp)) {
            rowsNormalized++;
            changed = true;
            return stripUndefinedForFirestore({
              ...rec,
              nomorHp: normalizePhone62(rec.nomorHp),
            });
          }
          return rec;
        })
      : undefined;

    const tempPm: ListPMItem = {
      ...pm,
      detailRows: nextRows,
      recipients: nextRecipients,
    };
    const prog = computeExpectedProgress(tempPm);
    const nextProgress =
      prog.total > 0 ? prog.percent : pm.progressPercent || 0;
    if (nextProgress !== pm.progressPercent) {
      changed = true;
    }

    let nextStatusBisaPM = pm.statusBisaPM;
    if (prog.total > 0 && prog.percent === 100 && nextStatusBisaPM !== 'sudah') {
      nextStatusBisaPM = 'sudah';
      changed = true;
    } else if (
      prog.total > 0 &&
      prog.percent > 0 &&
      prog.percent < 100 &&
      nextStatusBisaPM === 'belum'
    ) {
      nextStatusBisaPM = 'sudah_dihubungi';
      changed = true;
    }

    if (changed) campaignsUpdated++;

    return stripUndefinedForFirestore({
      ...tempPm,
      progressPercent: nextProgress,
      statusBisaPM: nextStatusBisaPM,
    });
  });

  saveListPM(updatedList);
  params.onUpdateListPMList?.(updatedList);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('list_pm_updated'));
  }
  emitPromoPmChatGovernanceUpdated();

  dispatchAuditEvent({
    module: 'PROYEK',
    recordId: 'PIPELINE-RINCIAN-PM',
    recordTitle: 'Perbaikan 1-Klik Pipeline & Rincian PM',
    actionType: 'Ubah',
    field: 'Pipeline & Rincian Penerima PM',
    oldValue: 'Progress, nomor HP & blacklist belum ternormalisasi',
    newValue: `${campaignsUpdated} proyek PM, ${rowsNormalized} baris penerima dirapikan`,
    alasan: `Menyelaraskan progressPercent, format +62 & tautan identitasId, serta menahan ${blacklistedFlagged} target blacklist dari antrean pending.`,
    author: params.actorName || 'Admin Pipeline PM',
  });

  return {
    campaignsUpdated,
    rowsNormalized,
    blacklistedFlagged,
    updatedList,
  };
}

export function executeOneClickHealChatAutoRulesAndLogs(params: {
  chatAutoRules?: ChatAutoRule[];
  chatAutoLogs?: ChatAutoLogItem[];
  templatePMList?: TemplatePMItem[];
  viaSalurList?: ViaTransaksiSalurItem[];
  resiList?: ResiItem[];
  listPMList?: ListPMItem[];
  onUpdateListPMList?: (updated: ListPMItem[]) => void;
  actorName?: string;
}): {
  rulesUpdated: number;
  logsUpdated: number;
  listPmSynced: number;
  updatedRules: ChatAutoRule[];
  updatedLogs: ChatAutoLogItem[];
} {
  const sourceRules = params.chatAutoRules ?? loadChatAutoRules();
  const sourceLogs = params.chatAutoLogs ?? loadChatAutoLogs();
  const templates = params.templatePMList ?? loadTemplatePM();
  const viaSalurList =
    params.viaSalurList && params.viaSalurList.length > 0
      ? params.viaSalurList
      : INITIAL_VIA_TRANSAKSI_SALUR;
  const resiList = params.resiList ?? loadResiItems();
  const currentListPM = params.listPMList ?? loadListPM();

  const validViaIds = new Set(viaSalurList.map((v) => v.id));
  let rulesUpdated = 0;
  let logsUpdated = 0;

  const updatedLogs = sourceLogs.map((log) => {
    const exact = templates.find((t) => t.id === log.templatePmId);
    if (exact) return log;
    const candidate = resolveCanonicalTemplateId(
      log.templatePmId,
      log.templatePmName,
      templates
    );
    if (candidate) {
      logsUpdated++;
      return stripUndefinedForFirestore({
        ...log,
        templatePmId: candidate.id,
        templatePmName: candidate.namaTemplate,
      });
    }
    return log;
  });

  const updatedRules = sourceRules.map((rule) => {
    let changed = false;
    let nextTemplateId = rule.templatePmId;
    let nextTemplateName = rule.templatePmName;
    let nextViaIds = [...(rule.viaIds || [])];

    const exact = templates.find((t) => t.id === rule.templatePmId);
    if (!exact) {
      const candidate = resolveCanonicalTemplateId(
        rule.templatePmId,
        rule.templatePmName,
        templates
      );
      if (candidate) {
        nextTemplateId = candidate.id;
        nextTemplateName = candidate.namaTemplate;
        changed = true;
      }
    }

    if (!rule.semuaVia) {
      const filteredVias = nextViaIds.filter((vid) => validViaIds.has(vid));
      if (filteredVias.length !== nextViaIds.length) {
        nextViaIds = filteredVias;
        changed = true;
      }
      if (nextViaIds.length === 0 && viaSalurList.length > 0) {
        nextViaIds = [viaSalurList[0].id];
        changed = true;
      }
    }

    const ruleLogs = updatedLogs.filter((l) => l.ruleId === rule.id);
    let nextTerkirim = rule.totalTerkirim;
    let nextTertunda = rule.totalTertunda;
    if (ruleLogs.length > 0) {
      const sentInLogs = ruleLogs.filter((l) => l.status === 'Terkirim').length;
      const pendingInLogs = ruleLogs.filter(
        (l) => l.status === 'Terjadwal' || l.status === 'Gagal'
      ).length;
      if (nextTerkirim === 0 && sentInLogs > 0) {
        nextTerkirim = sentInLogs;
        changed = true;
      }
      if (nextTertunda === 0 && pendingInLogs > 0) {
        nextTertunda = pendingInLogs;
        changed = true;
      }
    }

    if (changed) rulesUpdated++;

    return stripUndefinedForFirestore({
      ...rule,
      templatePmId: nextTemplateId,
      templatePmName: nextTemplateName,
      viaIds: nextViaIds,
      totalTerkirim: nextTerkirim,
      totalTertunda: nextTertunda,
    });
  });

  saveChatAutoRules(updatedRules);
  saveChatAutoLogs(updatedLogs);

  // Safely sync active Chat Auto rules into ListPM without dropping manual campaigns
  const nonAuto = currentListPM.filter(
    (item) => !item.isChatAutoSalur && !item.id.startsWith('pm-autochat-')
  );
  const activeRules = updatedRules.filter((r) => r.aktif);
  const generatedAutoItems: ListPMItem[] = activeRules.map((rule) => {
    const tpl =
      templates.find((t) => t.id === rule.templatePmId) || templates[0];
    const tplContent = tpl?.isiPesan || '';
    const matchingResis = resiList.filter((r) =>
      isViaAllowedByRule(rule, detectViaFromKode(r.kode, viaSalurList))
    );
    const isImmediate = rule.pemicu === 'saat_input_resi';
    const deadlineText = isImmediate
      ? '-'
      : `+${rule.delayValue} ${rule.delayUnit === 'bulan' ? 'Bulan' : rule.delayUnit}`;

    const detailRows: ListPMDetailRow[] = matchingResis.map((r, idx) => ({
      id: `dr-ca-${rule.id}-${r.id || idx}`,
      deadline: isImmediate ? r.tanggal || '10 Nov 2021' : '10 Des 2021',
      identitasId: `id-salur-${idx + 1}`,
      codeId: r.kode || `CC-445100${idx}`,
      nama: r.nama,
      nomorHp: normalizePhone62(
        `0812${(34567890 + idx * 1111).toString().slice(0, 8)}`
      ),
      avatarInitial: r.nama?.charAt(0)?.toUpperCase() || 'P',
      avatarBg:
        idx % 3 === 0
          ? 'bg-[#008d91]'
          : idx % 3 === 1
          ? 'bg-[#d94819]'
          : 'bg-[#2295d8]',
      proyekSapa: 'Penyaluran S-SALUR',
      proyekKode: 'SAL',
      templateName: rule.templatePmName || tpl?.namaTemplate || 'Template S-SALUR',
      templateContent: renderTemplateMessage(tplContent, {
        nama: r.nama,
        resi: r.resi,
        ekspedisi: r.ekspedisi,
        kode: r.kode,
        tujuan: r.tujuan,
        tanggal: r.tanggal,
      }),
      itemTitle: 'Buku Dharma Penyaluran S-SALUR',
      itemSubtitle: `Ekspedisi: ${r.ekspedisi} · Resi: ${r.resi}`,
      itemStock: `Via: ${detectViaFromKode(r.kode, viaSalurList).namaVia}`,
      status: isImmediate ? 'done_teal' : 'pending',
      sentAt: isImmediate ? `${r.tanggal} 14:20` : undefined,
    }));

    const sentCount = detailRows.filter((d) => d.status === 'done_teal').length;
    const progressPercent =
      detailRows.length > 0
        ? Math.round((sentCount / detailRows.length) * 100)
        : isImmediate
        ? 100
        : 0;

    const baseAvatars = detailRows.slice(0, 3).map((d) => ({
      initial: d.avatarInitial || 'S',
      bg: d.avatarBg || 'bg-[#008d91]',
    }));
    const targetAvatars =
      baseAvatars.length > 0
        ? baseAvatars
        : [{ initial: 'S', bg: 'bg-[#008d91]' }];

    return stripUndefinedForFirestore({
      id: `pm-autochat-${rule.id}`,
      proyekSapa: rule.namaAturan,
      proyekKode: 'S-SALUR',
      iconType: isImmediate ? 'package' : 'rocket',
      targetType: 'multiple' as const,
      targetCount: detailRows.length || 1,
      targetAvatars,
      deadline: deadlineText,
      deadlineColor: isImmediate ? ('teal' as const) : ('amber' as const),
      templatePesan: tplContent,
      progressPercent,
      recipients: detailRows.map((d) => ({
        id: `rec-${d.id}`,
        codeId: d.codeId,
        nama: d.nama,
        nomorHp: d.nomorHp,
        isSent: d.status === 'done_teal',
        sentAt: d.sentAt,
      })),
      detailBadge: {
        label: rule.namaAturan,
        countText: `${detailRows.length || 1} buah`,
      },
      detailRows,
      createdAt: rule.createdAt || '2021-11-10',
      tabType: 'non-rutin' as const,
      statusBisaPM: isImmediate ? ('sudah' as const) : ('belum' as const),
      itemTitle: 'Buku Dharma Penyaluran S-SALUR',
      dihubungiOleh: 'Call Center S-SALUR',
      dihubungiOlehType: 'call_center' as const,
      targetSourceType: 'identitas' as const,
      targetSourceName: 'Penerima Resi S-SALUR',
      isChatAutoSalur: true,
      sourceRuleId: rule.id,
      autoResiTrigger: rule.pemicu,
    });
  });

  const mergedListPM = [...generatedAutoItems, ...nonAuto];
  saveListPM(mergedListPM);
  params.onUpdateListPMList?.(mergedListPM);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('list_pm_updated'));
  }
  emitPromoPmChatGovernanceUpdated();

  dispatchAuditEvent({
    module: 'S-SALUR',
    recordId: 'CHAT-AUTO-SSALUR',
    recordTitle: 'Perbaikan 1-Klik Chat Auto S-SALUR & Sinkronisasi Log',
    actionType: 'Ubah',
    field: 'Aturan, Log & Sinkronisasi List PM',
    oldValue: 'Via ID / templatePmId aturan & log belum sinkron',
    newValue: `${rulesUpdated} aturan, ${logsUpdated} log, ${generatedAutoItems.length} sinkron List PM`,
    alasan:
      'Memvalidasi Via ID, menautkan Template PM valid pada aturan & log, serta menyinkronkan aturan aktif ke List PM.',
    author: params.actorName || 'Admin Chat Auto S-SALUR',
  });

  return {
    rulesUpdated,
    logsUpdated,
    listPmSynced: generatedAutoItems.length,
    updatedRules,
    updatedLogs,
  };
}
