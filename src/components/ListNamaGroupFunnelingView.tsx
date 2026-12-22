import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  AlertTriangle,
  EyeOff,
  Eye,
  Search,
  SlidersHorizontal,
  Plus,
  MoreVertical,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  FunnelingGroupCard,
  FunnelingMemberItem,
  JenisGroupFunnelingItem,
  loadFunnelingGroups,
  saveFunnelingGroups,
  loadFunnelingMembers,
  loadJenisGroupFunneling,
  countIdentitasInGroup,
} from '../funnelingData';
import { AppView } from '../types';
import { DetailTemplateFunnelControlPanel } from './DetailTemplateFunnelControlPanel';
import { DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT } from '../utils/detailTemplateFunnelGovernanceHelper';

interface ListNamaGroupFunnelingViewProps {
  jenisGroupList?: JenisGroupFunnelingItem[];
  onNavigateToFormListGroupFunneling: () => void;
  onNavigateToListGroupFunneling?: () => void;
  onNavigateView?: (view: AppView) => void;
  onShowToast?: (msg: string) => void;
}

export const ListNamaGroupFunnelingView: React.FC<ListNamaGroupFunnelingViewProps> = ({
  jenisGroupList: propJenisGroupList,
  onNavigateToFormListGroupFunneling,
  onNavigateToListGroupFunneling,
  onNavigateView,
  onShowToast = (_msg: string) => {},
}) => {
  const [groups, setGroups] = useState<FunnelingGroupCard[]>(() => loadFunnelingGroups());
  const [members, setMembers] = useState<FunnelingMemberItem[]>(() => loadFunnelingMembers());
  const [activeJenisList, setActiveJenisList] = useState<JenisGroupFunnelingItem[]>(() =>
    propJenisGroupList && propJenisGroupList.length > 0
      ? propJenisGroupList
      : loadJenisGroupFunneling()
  );

  // Sync prop changes
  useEffect(() => {
    if (propJenisGroupList && propJenisGroupList.length > 0) {
      setActiveJenisList(propJenisGroupList);
    }
  }, [propJenisGroupList]);

  // Live subscription to funneling & governance updates
  useEffect(() => {
    const refreshFunnelingState = () => {
      setGroups(loadFunnelingGroups());
      setMembers(loadFunnelingMembers());
      if (!propJenisGroupList || propJenisGroupList.length === 0) {
        setActiveJenisList(loadJenisGroupFunneling());
      }
    };
    refreshFunnelingState();
    window.addEventListener('funneling_data_changed', refreshFunnelingState);
    window.addEventListener(DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT, refreshFunnelingState);
    return () => {
      window.removeEventListener('funneling_data_changed', refreshFunnelingState);
      window.removeEventListener(DETAIL_TEMPLATE_FUNNEL_UPDATED_EVENT, refreshFunnelingState);
    };
  }, [propJenisGroupList]);

  // UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchInput, setShowSearchInput] = useState(false);
  const [hideInactiveAndEmpty, setHideInactiveAndEmpty] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | 'aktif' | 'tidak' | 'yatim'>('all');
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [pendingDeleteGroup, setPendingDeleteGroup] = useState<{
    id: string;
    name: string;
    memberCount: number;
  } | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setActiveMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Explicit status resolver (stops silent default-active for unknown jenisGroup)
  const getGroupStatus = (groupJenis?: string): 'aktif' | 'tidak' | 'yatim' => {
    const cleaned = (groupJenis || '').toLowerCase().trim();
    if (!cleaned) return 'yatim';
    const found = activeJenisList.find(
      (j) => j.namaJenisGroup.toLowerCase().trim() === cleaned
    );
    if (!found) return 'yatim';
    return found.aktif ? 'aktif' : 'tidak';
  };

  // Real-time count of Identitas IDs joined in this group
  const getJumlahIdYangBergabung = (group: FunnelingGroupCard): number => {
    return countIdentitasInGroup(group, members);
  };

  // Filtered groups
  const filteredGroups = useMemo(() => {
    return groups.filter((grp) => {
      const matchesSearch =
        searchQuery === '' ||
        grp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (grp.jenisGroup || '').toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      const status = getGroupStatus(grp.jenisGroup);
      if (statusFilter !== 'all' && status !== statusFilter) return false;

      if (hideInactiveAndEmpty) {
        const memberCount = getJumlahIdYangBergabung(grp);
        if (status !== 'aktif' || memberCount === 0) return false;
      }

      return true;
    });
  }, [groups, searchQuery, statusFilter, activeJenisList, members, hideInactiveAndEmpty]);

  // Confirmed Delete Group
  const confirmDeleteGroup = () => {
    if (!pendingDeleteGroup) return;
    const updated = groups.filter((g) => g.id !== pendingDeleteGroup.id);
    setGroups(updated);
    saveFunnelingGroups(updated);
    onShowToast(`Group "${pendingDeleteGroup.name}" berhasil dihapus`);
    setPendingDeleteGroup(null);
  };

  return (
    <div className="w-full bg-white dark:bg-slate-900 rounded-2xl shadow-sm border border-slate-100 dark:border-slate-800 p-4 sm:p-7">
      <DetailTemplateFunnelControlPanel
        mode="group_funneling"
        funnelingGroups={groups}
        funnelingMembers={members}
        jenisGroupList={activeJenisList}
        onGroupsUpdated={(updated) => setGroups(updated)}
        onNavigateView={onNavigateView}
        onShowToast={onShowToast}
      />

      {/* Top Toolbar: Eye/Compact Toggle, Search, Sliders, and + Add Button */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-2">
          {showSearchInput ? (
            <div className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama group / jenis group..."
                className="pl-9 pr-8 py-2 text-sm border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#008d91]/20 focus:border-[#008d91] w-64 sm:w-80 transition-all"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400 font-medium font-mono tabular-nums">
              Menampilkan {filteredGroups.length} dari {groups.length} group funneling
              {hideInactiveAndEmpty ? ' (mode ringkas aktif)' : ''}
            </div>
          )}
        </div>

        {/* Action icons right aligned */}
        <div className="flex items-center justify-end gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => {
              const next = !hideInactiveAndEmpty;
              setHideInactiveAndEmpty(next);
              onShowToast(
                next
                  ? 'Mode ringkas aktif: group nonaktif, yatim & kosong disembunyikan'
                  : 'Menampilkan seluruh group funneling'
              );
            }}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              hideInactiveAndEmpty
                ? 'text-[#008d91] bg-teal-50 dark:bg-teal-950/60'
                : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
            }`}
            title={
              hideInactiveAndEmpty
                ? 'Tampilkan Semua Group'
                : 'Sembunyikan Group Nonaktif & Kosong'
            }
          >
            {hideInactiveAndEmpty ? (
              <Eye className="w-5 h-5" />
            ) : (
              <EyeOff className="w-5 h-5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowSearchInput(!showSearchInput)}
            className={`p-1.5 transition-colors cursor-pointer ${
              showSearchInput || searchQuery
                ? 'text-[#008d91] font-semibold'
                : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
            }`}
            title="Pencarian"
          >
            <Search className="w-5 h-5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setShowFilterDropdown(!showFilterDropdown)}
              className={`p-1.5 transition-colors cursor-pointer ${
                statusFilter !== 'all'
                  ? 'text-[#008d91] font-semibold'
                  : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-200'
              }`}
              title="Filter Status"
            >
              <SlidersHorizontal className="w-5 h-5" />
            </button>

            {showFilterDropdown && (
              <div className="absolute right-0 top-full mt-2 w-52 bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-100 dark:border-slate-700 py-1.5 z-30 animate-in fade-in zoom-in-95 duration-150">
                <div className="px-3 py-1.5 text-[11px] font-bold tracking-wider text-slate-400 uppercase">
                  Filter Status Jenis
                </div>
                {(
                  [
                    ['all', 'Semua'],
                    ['aktif', 'Hanya Aktif (Yes)'],
                    ['tidak', 'Hanya Tidak Aktif (No)'],
                    ['yatim', 'Jenis Yatim (Perlu Tautan)'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(key);
                      setShowFilterDropdown(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between cursor-pointer ${
                      statusFilter === key
                        ? 'bg-teal-50 dark:bg-teal-950/60 text-[#008d91] dark:text-teal-300 font-semibold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* + Add Button */}
          <button
            type="button"
            onClick={onNavigateToFormListGroupFunneling}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#008d91] hover:bg-[#007b7f] text-white text-sm font-semibold rounded-xl shadow-sm transition-all active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {/* Table Section */}
      <div className="w-full overflow-x-auto">
        <div className="min-w-[720px]">
          {/* Table Header */}
          <div className="grid grid-cols-12 items-center text-slate-700 dark:text-slate-200 font-semibold text-sm sm:text-base border-b border-slate-200/80 dark:border-slate-800 pb-4 mb-3">
            <div className="col-span-3 text-left pl-2">Nama Group Funneling</div>
            <div className="col-span-3 text-left">Jenis Group Jarkom</div>
            <div className="col-span-3 text-center">Aktif/Tidak</div>
            <div className="col-span-2 text-center">Jumlah ID yang bergabung</div>
            <div className="col-span-1 text-right pr-2"></div>
          </div>

          {/* Table Rows */}
          {filteredGroups.length === 0 ? (
            <div className="text-center py-16 text-slate-400 text-sm">
              Tidak ada data group funneling yang sesuai.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredGroups.map((group) => {
                const status = getGroupStatus(group.jenisGroup);
                const jumlahId = getJumlahIdYangBergabung(group);
                const isMenuOpen = activeMenuId === group.id;

                return (
                  <div
                    key={group.id}
                    className="grid grid-cols-12 items-center py-4 sm:py-5 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 rounded-xl transition-colors text-sm sm:text-base"
                  >
                    {/* Nama Group Funneling */}
                    <div className="col-span-3 text-left pl-2 text-slate-700 dark:text-slate-200 font-medium">
                      {group.name}
                    </div>

                    {/* Jenis Group Jarkom */}
                    <div className="col-span-3 text-left text-slate-600 dark:text-slate-300 font-normal">
                      {group.jenisGroup || '-'}
                      {status === 'yatim' && (
                        <span className="block text-[11px] text-amber-600 dark:text-amber-400 font-medium">
                          Tidak terdaftar di Master Jenis Group
                        </span>
                      )}
                    </div>

                    {/* Aktif/Tidak Status */}
                    <div className="col-span-3 flex items-center justify-center">
                      {status === 'aktif' && (
                        <span className="inline-flex items-center justify-center bg-[#008d91] text-white text-sm font-medium px-7 py-2 rounded-full min-w-[84px] shadow-sm whitespace-nowrap shrink-0">
                          Yes
                        </span>
                      )}
                      {status === 'tidak' && (
                        <span className="inline-flex items-center justify-center bg-[#f87171] text-white text-sm font-medium px-7 py-2 rounded-full min-w-[84px] shadow-sm whitespace-nowrap shrink-0">
                          No
                        </span>
                      )}
                      {status === 'yatim' && (
                        <span className="inline-flex items-center justify-center gap-1 border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 text-xs font-semibold px-4 py-1.5 rounded-full min-w-[96px] whitespace-nowrap shrink-0">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Jenis Yatim</span>
                        </span>
                      )}
                    </div>

                    {/* Jumlah ID yang bergabung */}
                    <div className="col-span-2 flex items-center justify-center">
                      <span
                        className={`inline-flex items-center justify-center text-sm font-mono font-semibold tabular-nums px-6 py-2 rounded-full min-w-[84px] whitespace-nowrap shrink-0 ${
                          jumlahId === 0
                            ? 'border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            : 'bg-[#008d91] text-white shadow-sm'
                        }`}
                      >
                        {jumlahId}
                      </span>
                    </div>

                    {/* Three Vertical Dots Action Menu */}
                    <div className="col-span-1 flex items-center justify-end pr-2 relative">
                      <button
                        type="button"
                        onClick={() => setActiveMenuId(isMenuOpen ? null : group.id)}
                        className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title="Opsi"
                      >
                        <MoreVertical className="w-5 h-5" />
                      </button>

                      {isMenuOpen && (
                        <div
                          ref={menuRef}
                          className="absolute right-2 top-full mt-1 w-52 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-100 dark:border-slate-700 py-2 z-40 animate-in fade-in zoom-in-95 duration-150"
                        >
                          {onNavigateToListGroupFunneling && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveMenuId(null);
                                onNavigateToListGroupFunneling();
                              }}
                              className="w-full text-left px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                            >
                              <Users className="w-3.5 h-3.5 text-slate-400" />
                              <span>Buka di List Group Funneling</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setActiveMenuId(null);
                              onNavigateToFormListGroupFunneling();
                            }}
                            className="w-full text-left px-3.5 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5 text-[#008d91]" />
                            <span>Tambah Anggota ke Group</span>
                          </button>
                          <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                          <button
                            type="button"
                            onClick={() => {
                              setActiveMenuId(null);
                              setPendingDeleteGroup({
                                id: group.id,
                                name: group.name,
                                memberCount: jumlahId,
                              });
                            }}
                            className="w-full text-left px-3.5 py-2 text-xs text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 flex items-center gap-2 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-red-500" />
                            <span>Hapus Group</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* In-app Member-Safe Delete Confirmation Modal */}
      {pendingDeleteGroup && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingDeleteGroup(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Hapus Group &ldquo;{pendingDeleteGroup.name}&rdquo;?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                  {pendingDeleteGroup.memberCount > 0
                    ? `Group ini masih memiliki ${pendingDeleteGroup.memberCount} anggota aktif. Menghapus group akan memutus kartu group dari tampilan daftar.`
                    : 'Group ini kosong (0 anggota) dan aman dihapus dari daftar.'}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-5 pt-3 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setPendingDeleteGroup(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmDeleteGroup}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Ya, Hapus Group
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
