import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  GitBranch,
  Landmark,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  JenisViaAjarItem,
  ViaTransaksiAjarItem,
} from '../viaAjarData';
import {
  JenisViaDonasiItem,
  ViaTransaksiDonasiItem,
} from '../viaDonasiData';
import {
  JenisViaSalurItem,
  ViaTransaksiSalurItem,
} from '../viaSalurData';
import { SalurOrder } from '../salurData';
import { DonasiOrder } from '../donasiData';
import { TransaksiAjarItem } from '../transaksiAjarData';
import { AppView, RekeningItem } from '../types';
import { KumpulanRekeningItem } from '../kumpulanRekeningData';
import { PosKeuanganItem } from '../posKeuanganData';
import {
  CHANNEL_VIA_REKENING_AUDIT_UPDATED_EVENT,
  ChannelAuditIssue,
  ChannelAuditPillar,
  buildChannelViaRekeningAuditDigest,
  executeOneClickHealChannelMasters,
  executeOneClickHealKumpulanRekening,
  executeOneClickHealOrderChannelRouting,
  executeOneClickHealRekeningMaster,
} from '../utils/channelViaRekeningAuditHelper';

export type ChannelViaRekeningPanelMode =
  | 'via_salur'
  | 'via_donasi'
  | 'via_ajar'
  | 'rekening'
  | 'kumpulan_rekening';

interface ChannelViaRekeningControlPanelProps {
  mode: ChannelViaRekeningPanelMode;
  viaSalurList?: ViaTransaksiSalurItem[];
  jenisViaSalurList?: JenisViaSalurItem[];
  viaDonasiList?: ViaTransaksiDonasiItem[];
  jenisViaDonasiList?: JenisViaDonasiItem[];
  viaAjarList?: ViaTransaksiAjarItem[];
  jenisViaAjarList?: JenisViaAjarItem[];
  salurOrders?: SalurOrder[];
  donasiOrders?: DonasiOrder[];
  transaksiAjarList?: TransaksiAjarItem[];
  rekeningList?: RekeningItem[];
  kumpulanRekeningList?: KumpulanRekeningItem[];
  posKeuanganList?: PosKeuanganItem[];
  currentActorName?: string;
  onUpdateViaSalurList?: (updated: ViaTransaksiSalurItem[]) => void;
  onUpdateJenisViaSalurList?: (updated: JenisViaSalurItem[]) => void;
  onUpdateViaDonasiList?: (updated: ViaTransaksiDonasiItem[]) => void;
  onUpdateJenisViaDonasiList?: (updated: JenisViaDonasiItem[]) => void;
  onUpdateViaAjarList?: (updated: ViaTransaksiAjarItem[]) => void;
  onUpdateJenisViaAjarList?: (updated: JenisViaAjarItem[]) => void;
  onUpdateSalurOrders?: (updated: SalurOrder[]) => void;
  onUpdateDonasiOrders?: (updated: DonasiOrder[]) => void;
  onUpdateTransaksiAjar?: (updated: TransaksiAjarItem[]) => void;
  onUpdateRekeningList?: (updated: RekeningItem[]) => void;
  onUpdateKumpulanRekeningList?: (updated: KumpulanRekeningItem[]) => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

const PILLAR_LABELS: Record<ChannelAuditPillar, string> = {
  channel_master: 'Master Via & Jenis',
  order_routing: 'Order & SayPaid',
  rekening_master: 'Rekening Yayasan',
  kumpulan_rekening: 'Kumpulan Rekening',
};

const SEVERITY_TEXT_CLASS: Record<string, string> = {
  CRITICAL: 'text-rose-700 dark:text-rose-300 font-bold',
  HIGH: 'text-amber-700 dark:text-amber-300 font-bold',
  MEDIUM: 'text-sky-700 dark:text-sky-300 font-semibold',
  LOW: 'text-slate-600 dark:text-slate-400 font-medium',
};

function getInitialPillar(mode: ChannelViaRekeningPanelMode): ChannelAuditPillar {
  if (mode === 'rekening') return 'rekening_master';
  if (mode === 'kumpulan_rekening') return 'kumpulan_rekening';
  return 'channel_master';
}

export const ChannelViaRekeningControlPanel: React.FC<
  ChannelViaRekeningControlPanelProps
> = ({
  mode,
  viaSalurList = [],
  jenisViaSalurList = [],
  viaDonasiList = [],
  jenisViaDonasiList = [],
  viaAjarList = [],
  jenisViaAjarList = [],
  salurOrders = [],
  donasiOrders = [],
  transaksiAjarList = [],
  rekeningList = [],
  kumpulanRekeningList = [],
  posKeuanganList = [],
  currentActorName = 'Admin Kanal Bayar',
  onUpdateViaSalurList,
  onUpdateJenisViaSalurList,
  onUpdateViaDonasiList,
  onUpdateJenisViaDonasiList,
  onUpdateViaAjarList,
  onUpdateJenisViaAjarList,
  onUpdateSalurOrders,
  onUpdateDonasiOrders,
  onUpdateTransaksiAjar,
  onUpdateRekeningList,
  onUpdateKumpulanRekeningList,
  onNavigateView,
  onShowToast,
}) => {
  const [activePillar, setActivePillar] = useState<ChannelAuditPillar>(() =>
    getInitialPillar(mode)
  );
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [severityFilter, setSeverityFilter] = useState<
    'ALL' | 'CRITICAL' | 'HIGH'
  >('ALL');
  const [syncTick, setSyncTick] = useState(0);

  useEffect(() => {
    setActivePillar(getInitialPillar(mode));
  }, [mode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onUpdated = () => setSyncTick((t) => t + 1);
    window.addEventListener(CHANNEL_VIA_REKENING_AUDIT_UPDATED_EVENT, onUpdated);
    return () => {
      window.removeEventListener(
        CHANNEL_VIA_REKENING_AUDIT_UPDATED_EVENT,
        onUpdated
      );
    };
  }, []);

  const digest = useMemo(
    () =>
      buildChannelViaRekeningAuditDigest({
        viaSalurList,
        jenisViaSalurList,
        viaDonasiList,
        jenisViaDonasiList,
        viaAjarList,
        jenisViaAjarList,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        rekeningList,
        kumpulanRekeningList,
        posKeuanganList,
      }),
    [
      viaSalurList,
      jenisViaSalurList,
      viaDonasiList,
      jenisViaDonasiList,
      viaAjarList,
      jenisViaAjarList,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      rekeningList,
      kumpulanRekeningList,
      posKeuanganList,
      syncTick,
    ]
  );

  const visibleIssues = useMemo(() => {
    let source: ChannelAuditIssue[] = [];
    if (activePillar === 'channel_master') source = digest.channelMasterIssues;
    else if (activePillar === 'order_routing') source = digest.orderRoutingIssues;
    else if (activePillar === 'rekening_master')
      source = digest.rekeningMasterIssues;
    else source = digest.kumpulanRekeningIssues;

    if (severityFilter !== 'ALL') {
      source = source.filter((i) => i.severity === severityFilter);
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return source;
    return source.filter(
      (i) =>
        i.title.toLowerCase().includes(q) ||
        i.description.toLowerCase().includes(q) ||
        i.targetLabel.toLowerCase().includes(q) ||
        (i.division || '').toLowerCase().includes(q)
    );
  }, [activePillar, digest, severityFilter, searchQuery]);

  const activeAutoFixCount = useMemo(
    () => visibleIssues.filter((i) => i.canAutoFix).length,
    [visibleIssues]
  );

  const handleHealActivePillar = () => {
    if (activePillar === 'channel_master') {
      const r = executeOneClickHealChannelMasters({
        viaSalurList,
        jenisViaSalurList,
        viaDonasiList,
        jenisViaDonasiList,
        viaAjarList,
        jenisViaAjarList,
        onUpdateViaSalurList,
        onUpdateJenisViaSalurList,
        onUpdateViaDonasiList,
        onUpdateJenisViaDonasiList,
        onUpdateViaAjarList,
        onUpdateJenisViaAjarList,
        actorName: currentActorName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Master Via diselaraskan: ${r.jenisRegistered} jenis didaftarkan, ${r.duplicatesMerged} duplikat, ${r.modesAligned} mode, ${r.receiptPolicyEnabled} resi diaktifkan.`
      );
    } else if (activePillar === 'order_routing') {
      const r = executeOneClickHealOrderChannelRouting({
        viaSalurList,
        viaDonasiList,
        viaAjarList,
        salurOrders,
        donasiOrders,
        transaksiAjarList,
        rekeningList,
        onUpdateViaSalurList,
        onUpdateViaDonasiList,
        onUpdateViaAjarList,
        onUpdateSalurOrders,
        onUpdateDonasiOrders,
        onUpdateTransaksiAjar,
        actorName: currentActorName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Routing order diperbaiki: ${r.channelsAutoRegistered} kanal baru, ${r.ordersViaHealed} via order, ${r.orderCodesStandardized} kode, ${r.sayPaidRekeningHealed} SayPaid.`
      );
    } else if (activePillar === 'rekening_master') {
      const r = executeOneClickHealRekeningMaster({
        rekeningList,
        onUpdateRekeningList,
        actorName: currentActorName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Master Rekening diperbaiki: ${r.duplicatesResolved} nomor kembar dibedakan, ${r.identitiesAligned} identitas bank diselaraskan.`
      );
    } else {
      const r = executeOneClickHealKumpulanRekening({
        kumpulanRekeningList,
        onUpdateKumpulanRekeningList,
        actorName: currentActorName,
      });
      setSyncTick((t) => t + 1);
      onShowToast?.(
        `Kumpulan Rekening dirapikan: ${r.banksStandardized} label bank, ${r.numbersCleaned} nomor dibersihkan, ${r.duplicatesMerged} duplikat digabung.`
      );
    }
  };

  const handleHealAllPillars = () => {
    const c = executeOneClickHealChannelMasters({
      viaSalurList,
      jenisViaSalurList,
      viaDonasiList,
      jenisViaDonasiList,
      viaAjarList,
      jenisViaAjarList,
      onUpdateViaSalurList,
      onUpdateJenisViaSalurList,
      onUpdateViaDonasiList,
      onUpdateJenisViaDonasiList,
      onUpdateViaAjarList,
      onUpdateJenisViaAjarList,
      actorName: currentActorName,
    });
    const o = executeOneClickHealOrderChannelRouting({
      viaSalurList,
      viaDonasiList,
      viaAjarList,
      salurOrders,
      donasiOrders,
      transaksiAjarList,
      rekeningList,
      onUpdateViaSalurList,
      onUpdateViaDonasiList,
      onUpdateViaAjarList,
      onUpdateSalurOrders,
      onUpdateDonasiOrders,
      onUpdateTransaksiAjar,
      actorName: currentActorName,
    });
    const rk = executeOneClickHealRekeningMaster({
      rekeningList,
      onUpdateRekeningList,
      actorName: currentActorName,
    });
    const kr = executeOneClickHealKumpulanRekening({
      kumpulanRekeningList,
      onUpdateKumpulanRekeningList,
      actorName: currentActorName,
    });
    setSyncTick((t) => t + 1);
    const totalTouched =
      c.jenisRegistered +
      c.duplicatesMerged +
      c.modesAligned +
      c.metadataFilled +
      c.receiptPolicyEnabled +
      o.channelsAutoRegistered +
      o.ordersViaHealed +
      o.orderCodesStandardized +
      o.sayPaidRekeningHealed +
      rk.duplicatesResolved +
      rk.identitiesAligned +
      kr.banksStandardized +
      kr.numbersCleaned +
      kr.duplicatesMerged;
    onShowToast?.(
      `Pemulihan terpadu selesai (${totalTouched} penyesuaian kanal bayar & rekening).`
    );
  };

  const modeSubtitle =
    mode === 'via_salur'
      ? 'Audit Kanal S-SALUR, Jenis Via & Keterkaitan Order'
      : mode === 'via_donasi'
      ? 'Audit Kanal D-DONASI, Kebijakan Resi & Order Donasi'
      : mode === 'via_ajar'
      ? 'Audit Kanal A-AJAR, Jenis Via & Registrasi Peserta'
      : mode === 'rekening'
      ? 'Tata Kelola Keunikan Nomor Rekening, Prefix Bank & SayPaid'
      : 'Standarisasi Label Bank & Format Nomor Kumpulan Rekening';

  const pillarCounts: Record<ChannelAuditPillar, number> = {
    channel_master: digest.channelMasterIssues.length,
    order_routing: digest.orderRoutingIssues.length,
    rekening_master: digest.rekeningMasterIssues.length,
    kumpulan_rekening: digest.kumpulanRekeningIssues.length,
  };

  return (
    <section
      aria-label="Kendali Kanal Bayar, Via Transaksi & Rekening"
      className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 transition-colors"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {digest.totalIssueCount > 0 ? (
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              Kendali Terpadu Kanal Bayar, Via Transaksi &amp; Rekening
            </h3>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {modeSubtitle} ·{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
              {digest.summary.totalViaCount}
            </span>{' '}
            Via ·{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
              {digest.summary.totalRekeningCount}
            </span>{' '}
            Rekening Yayasan ·{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
              {digest.summary.totalKumpulanCount}
            </span>{' '}
            Rekening Penerima · Validasi Order{' '}
            <span className="font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-300">
              {digest.summary.ordersWithValidViaPct}%
            </span>
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {digest.autoFixableCount > 0 && (
            <button
              type="button"
              onClick={handleHealAllPillars}
              className="px-3.5 py-2 rounded-lg bg-[#05828e] hover:bg-[#046c76] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                Perbaiki Semua (
                <span className="font-mono tabular-nums">
                  {digest.autoFixableCount}
                </span>
                )
              </span>
            </button>
          )}

          {activeAutoFixCount > 0 && activeAutoFixCount !== digest.autoFixableCount && (
            <button
              type="button"
              onClick={handleHealActivePillar}
              className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-[#05828e] text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>
                Rapikan Tab Ini (
                <span className="font-mono tabular-nums">
                  {activeAutoFixCount}
                </span>
                )
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>
              {isExpanded
                ? 'Tutup Rincian'
                : `Lihat Rincian (${digest.totalIssueCount})`}
            </span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* 4-Pillar Compact Metric Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800">
        {(
          [
            {
              key: 'channel_master' as ChannelAuditPillar,
              label: 'Master Via & Jenis',
              icon: GitBranch,
            },
            {
              key: 'order_routing' as ChannelAuditPillar,
              label: 'Order & SayPaid',
              icon: Building2,
            },
            {
              key: 'rekening_master' as ChannelAuditPillar,
              label: 'Rekening Yayasan',
              icon: Landmark,
            },
            {
              key: 'kumpulan_rekening' as ChannelAuditPillar,
              label: 'Kumpulan Rekening',
              icon: CreditCard,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const count = pillarCounts[item.key];
          const isActive = activePillar === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setActivePillar(item.key);
                if (!isExpanded && count > 0) setIsExpanded(true);
              }}
              className={`text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                isActive
                  ? 'border-[#05828e] bg-[#05828e]/5 dark:bg-[#05828e]/10'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate flex items-center gap-1.5">
                  <Icon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                <span
                  className={`font-mono tabular-nums text-sm font-bold shrink-0 ${
                    count === 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {count}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Expanded Detail Inspection */}
      {isExpanded && (
        <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          {/* Toolbar: Search, Severity Filter, Quick Nav */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={`Cari temuan ${PILLAR_LABELS[activePillar]}...`}
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 placeholder:text-slate-400 outline-none focus:border-[#05828e] w-56 sm:w-64"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['ALL', 'CRITICAL', 'HIGH'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      severityFilter === sev
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {sev === 'ALL' ? 'Semua' : sev}
                  </button>
                ))}
              </div>
            </div>

            {onNavigateView && (
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { view: 'viaTransaksiSalur' as AppView, label: 'Via Salur' },
                    { view: 'viaTransaksiDonasi' as AppView, label: 'Via Donasi' },
                    { view: 'viaTransaksiAjar' as AppView, label: 'Via Ajar' },
                    { view: 'rekening' as AppView, label: 'Rekening' },
                    { view: 'kumpulanRekening' as AppView, label: 'Kumpulan Rek.' },
                  ] as const
                ).map((nav) => (
                  <button
                    key={nav.view}
                    type="button"
                    onClick={() => onNavigateView(nav.view)}
                    className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-[#05828e] dark:hover:text-teal-400 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <span>{nav.label}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Issue List */}
          {visibleIssues.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto mb-1.5" />
              <p className="font-semibold text-slate-700 dark:text-slate-200">
                Tidak ada temuan pada {PILLAR_LABELS[activePillar]}
              </p>
              <p className="mt-0.5">
                Seluruh kanal bayar, referensi kode, dan nomor rekening pada pilar ini dalam kondisi sehat.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
              {visibleIssues.map((issue) => (
                <div
                  key={issue.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={SEVERITY_TEXT_CLASS[issue.severity]}>
                        {issue.severity === 'CRITICAL' || issue.severity === 'HIGH' ? (
                          <AlertTriangle className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
                        ) : null}
                        {issue.severity}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {issue.division || 'MASTER'}
                      </span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span className="font-semibold text-slate-800 dark:text-slate-100">
                        {issue.title}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {issue.description}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Target:{' '}
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
                        {issue.targetLabel}
                      </span>{' '}
                      · Rekomendasi: {issue.recommendation}
                    </p>
                  </div>

                  {issue.canAutoFix && (
                    <button
                      type="button"
                      onClick={handleHealActivePillar}
                      className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#05828e] hover:text-[#05828e] dark:hover:text-teal-400 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      Perbaiki 1-Klik
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
