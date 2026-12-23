import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Search,
  SlidersHorizontal,
  Plus,
  Eye,
  EyeOff,
  MoreVertical,
  Pencil,
  Trash2,
  X,
  AlertTriangle,
  ArrowLeft,
  Check,
} from 'lucide-react';
import { FaqItem, TentangFaqItem } from '../faqData';
import {
  evaluateTentangFaqHygiene,
  executeOneClickNormalizeTentangFaq,
  isEmptyTentangKeterangan,
  normalizeTentangCategoryName,
} from '../utils/authIdentitasFaqGovernanceHelper';
import { AuthIdentitasFaqControlPanel } from './AuthIdentitasFaqControlPanel';

type TentangFilterMode =
  | 'all'
  | 'with_keterangan'
  | 'empty_keterangan'
  | 'unused'
  | 'flagged';

interface TentangListFaqViewProps {
  items: TentangFaqItem[];
  faqList?: FaqItem[];
  onBack: () => void;
  onSaveItem: (item: TentangFaqItem) => void;
  onBulkSaveItems?: (updated: TentangFaqItem[]) => void;
  onDeleteItem: (id: string) => void;
  onShowToast: (msg: string) => void;
}

const FILTER_LABELS: { id: TentangFilterMode; label: string }[] = [
  { id: 'all', label: 'Semua Kategori' },
  { id: 'with_keterangan', label: 'Keterangan Lengkap' },
  { id: 'empty_keterangan', label: "Keterangan Kosong '-'" },
  { id: 'unused', label: 'Belum Dipakai di FAQ' },
  { id: 'flagged', label: 'Semua Bermasalah' },
];

export const TentangListFaqView: React.FC<TentangListFaqViewProps> = ({
  items,
  faqList = [],
  onBack,
  onSaveItem,
  onBulkSaveItems,
  onDeleteItem,
  onShowToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchInput, setShowSearchInput] = useState(false);
  const [hideEmptyKeterangan, setHideEmptyKeterangan] = useState(false);
  const [filterMode, setFilterMode] = useState<TentangFilterMode>('all');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TentangFaqItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TentangFaqItem | null>(null);

  const [formTentang, setFormTentang] = useState('');
  const [formKeterangan, setFormKeterangan] = useState('-');
  const [error, setError] = useState('');

  const menuRef = useRef<HTMLDivElement | null>(null);
  const filterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setIsFilterOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hygieneDigest = useMemo(
    () => evaluateTentangFaqHygiene(items, faqList),
    [items, faqList]
  );

  const flaggedIdSet = useMemo(
    () => new Set(hygieneDigest.flaggedIds),
    [hygieneDigest.flaggedIds]
  );
  const duplicateIdSet = useMemo(
    () => new Set(hygieneDigest.duplicateIds),
    [hygieneDigest.duplicateIds]
  );
  const casingDriftIdSet = useMemo(
    () => new Set(hygieneDigest.casingDriftIds),
    [hygieneDigest.casingDriftIds]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (hideEmptyKeterangan && isEmptyTentangKeterangan(it.keterangan)) {
        return false;
      }
      if (filterMode === 'with_keterangan' && isEmptyTentangKeterangan(it.keterangan)) {
        return false;
      }
      if (filterMode === 'empty_keterangan' && !isEmptyTentangKeterangan(it.keterangan)) {
        return false;
      }
      const norm = normalizeTentangCategoryName(it.tentang);
      const usageCount = hygieneDigest.usageCountByKey[norm] || 0;
      if (filterMode === 'unused' && usageCount > 0) {
        return false;
      }
      if (filterMode === 'flagged' && !flaggedIdSet.has(it.id)) {
        return false;
      }
      if (!q) return true;
      return (
        it.tentang.toLowerCase().includes(q) ||
        (it.keterangan && it.keterangan.toLowerCase().includes(q))
      );
    });
  }, [items, searchQuery, hideEmptyKeterangan, filterMode, hygieneDigest.usageCountByKey, flaggedIdSet]);

  const handleOpenAdd = () => {
    setEditingItem(null);
    setFormTentang('');
    setFormKeterangan('-');
    setError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (it: TentangFaqItem) => {
    setEditingItem(it);
    setFormTentang(it.tentang);
    setFormKeterangan(it.keterangan || '-');
    setError('');
    setIsModalOpen(true);
  };

  const handleSubmitModal = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedName = normalizeTentangCategoryName(formTentang);
    if (!normalizedName) {
      setError('Tentang wajib diisi.');
      return;
    }

    const duplicate = items.find(
      (it) =>
        it.id !== editingItem?.id &&
        normalizeTentangCategoryName(it.tentang) === normalizedName
    );
    if (duplicate) {
      setError(`Kategori "${normalizedName}" sudah ada. Gunakan nama kategori lain.`);
      return;
    }

    const cleanKet = formKeterangan.trim().replace(/\s+/g, ' ') || '-';
    const itemToSave: TentangFaqItem = {
      id: editingItem ? editingItem.id : `tf-${Date.now()}`,
      tentang: normalizedName,
      keterangan: cleanKet,
    };

    onSaveItem(itemToSave);
    onShowToast(
      `Tentang FAQ "${itemToSave.tentang}" berhasil ${
        editingItem ? 'diperbarui' : 'ditambahkan'
      }`
    );
    setIsModalOpen(false);
  };

  const handleNormalizeFormatting = () => {
    const res = executeOneClickNormalizeTentangFaq({
      items,
      onBulkSaveItems,
    });
    if (res.normalizedCount > 0) {
      onShowToast(
        `${res.normalizedCount} kategori Tentang FAQ berhasil dirapikan ke huruf kapital & spasi tunggal.`
      );
    } else {
      onShowToast('Seluruh kategori Tentang FAQ sudah rapi.');
    }
  };

  const deleteTargetUsageCount = useMemo(() => {
    if (!deleteTarget) return 0;
    const norm = normalizeTentangCategoryName(deleteTarget.tentang);
    return hygieneDigest.usageCountByKey[norm] || 0;
  }, [deleteTarget, hygieneDigest.usageCountByKey]);

  return (
    <div className="w-full flex flex-col gap-5 text-slate-800 dark:text-slate-100 animate-in fade-in duration-200">
      {/* Top Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 relative">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#008d91] dark:hover:text-[#2dd4bf] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Kembali ke List FAQ</span>
        </button>

        <div className="flex items-center justify-end gap-2 sm:gap-3 relative">
          {showSearchInput && (
            <div className="relative animate-in fade-in slide-in-from-right-3 duration-200">
              <input
                type="text"
                autoFocus
                placeholder="Cari Tentang FAQ..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl px-3 pr-8 py-1.5 w-44 sm:w-60 outline-none focus:border-[#008d91] transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  aria-label="Hapus pencarian"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={() => setHideEmptyKeterangan((prev) => !prev)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              hideEmptyKeterangan
                ? 'text-[#008d91] dark:text-[#2dd4bf] bg-teal-50 dark:bg-teal-950/60'
                : 'text-slate-400 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title={
              hideEmptyKeterangan
                ? "Tampilkan kembali baris keterangan '-'"
                : "Sembunyikan baris dengan keterangan kosong / '-'"
            }
            aria-label={
              hideEmptyKeterangan
                ? "Tampilkan baris keterangan kosong"
                : "Sembunyikan baris keterangan kosong"
            }
          >
            {hideEmptyKeterangan ? (
              <Eye className="w-5 h-5 stroke-[1.8]" />
            ) : (
              <EyeOff className="w-5 h-5 stroke-[1.8]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowSearchInput((prev) => !prev)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              showSearchInput
                ? 'text-[#008d91] dark:text-[#2dd4bf] bg-teal-50 dark:bg-teal-950/60'
                : 'text-slate-400 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="Cari kategori Tentang FAQ"
            aria-label="Cari kategori Tentang FAQ"
          >
            <Search className="w-5 h-5 stroke-[1.8]" />
          </button>

          <div className="relative" ref={filterRef}>
            <button
              type="button"
              onClick={() => setIsFilterOpen((prev) => !prev)}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                filterMode !== 'all' || isFilterOpen
                  ? 'text-[#008d91] dark:text-[#2dd4bf] bg-teal-50 dark:bg-teal-950/60'
                  : 'text-slate-400 dark:text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Filter kelengkapan kategori"
              aria-label="Filter kelengkapan kategori"
            >
              <SlidersHorizontal className="w-5 h-5 stroke-[1.8]" />
            </button>

            {isFilterOpen && (
              <div className="absolute right-0 mt-1.5 w-52 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 py-1.5 z-40">
                {FILTER_LABELS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setFilterMode(opt.id);
                      setIsFilterOpen(false);
                    }}
                    className={`w-full text-left px-3.5 py-2 text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      filterMode === opt.id
                        ? 'bg-teal-50 dark:bg-teal-950/50 text-[#008d91] dark:text-[#2dd4bf] font-semibold'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {filterMode === opt.id && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 bg-[#008d91] hover:bg-[#05828e] text-white font-medium text-sm px-4 py-2 rounded-xl shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>Add</span>
          </button>
        </div>
      </div>

      {/* Category Hygiene & 1-Click Formatting Control Panel */}
      <AuthIdentitasFaqControlPanel
        mode="tentangFaq"
        digest={hygieneDigest}
        onlyFlaggedActive={filterMode === 'flagged'}
        onToggleOnlyFlagged={() =>
          setFilterMode((prev) => (prev === 'flagged' ? 'all' : 'flagged'))
        }
        onNormalizeFormatting={handleNormalizeFormatting}
      />

      {/* Main Card Container */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden flex flex-col p-4 sm:p-6 min-h-[480px] justify-between">
        <div>
          {(hideEmptyKeterangan || filterMode !== 'all') && (
            <div className="mb-3 pb-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                Menampilkan {filteredItems.length} dari {items.length} kategori
                {hideEmptyKeterangan ? " (keterangan '-' disembunyikan)" : ''}
                {filterMode !== 'all'
                  ? ` · Filter: ${FILTER_LABELS.find((f) => f.id === filterMode)?.label}`
                  : ''}
              </span>
              <button
                type="button"
                onClick={() => {
                  setHideEmptyKeterangan(false);
                  setFilterMode('all');
                }}
                className="font-semibold text-[#008d91] dark:text-[#2dd4bf] hover:underline cursor-pointer whitespace-nowrap"
              >
                Reset Filter
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse max-w-3xl">
              <thead>
                <tr className="border-b border-slate-200/90 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold tracking-wide">
                  <th className="py-4 pl-2 pr-6 font-semibold">Tentang</th>
                  <th className="py-4 px-6 font-semibold">Keterangan</th>
                  <th className="py-4 px-4 font-semibold text-right whitespace-nowrap">
                    Dipakai FAQ
                  </th>
                  <th className="py-4 pr-2 w-10 text-right"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs sm:text-sm"
                    >
                      Tidak ada kategori Tentang FAQ yang sesuai filter saat ini.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((it) => {
                    const norm = normalizeTentangCategoryName(it.tentang);
                    const usageCount = hygieneDigest.usageCountByKey[norm] || 0;
                    const isDup = duplicateIdSet.has(it.id);
                    const hasDrift = casingDriftIdSet.has(it.id);

                    return (
                      <tr
                        key={it.id}
                        className="hover:bg-slate-50/60 dark:hover:bg-slate-800/50 transition-colors group align-middle"
                      >
                        <td className="py-4 pl-2 pr-6 text-xs sm:text-sm text-slate-800 dark:text-slate-100 font-medium">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span>{it.tentang}</span>
                            {isDup && (
                              <span className="text-[11px] font-mono font-semibold text-rose-600 dark:text-rose-400">
                                · Duplikat
                              </span>
                            )}
                            {!isDup && hasDrift && (
                              <span className="text-[11px] font-mono font-semibold text-amber-600 dark:text-amber-400">
                                · Perlu rapikan format
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-4 px-6 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                          {it.keterangan || '-'}
                        </td>

                        <td className="py-4 px-4 text-right font-mono tabular-nums text-xs sm:text-sm whitespace-nowrap">
                          <span
                            className={
                              usageCount === 0
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'font-semibold text-[#008d91] dark:text-[#2dd4bf]'
                            }
                          >
                            {usageCount}
                          </span>
                        </td>

                        <td className="py-4 pr-2 text-right relative">
                          <div className="relative inline-block text-left">
                            <button
                              type="button"
                              onClick={() =>
                                setOpenMenuId(openMenuId === it.id ? null : it.id)
                              }
                              aria-label={`Menu aksi untuk ${it.tentang}`}
                              className="p-1.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>

                            {openMenuId === it.id && (
                              <div
                                ref={menuRef}
                                className="absolute right-0 mt-1 w-36 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 py-1.5 z-40 animate-in fade-in zoom-in-95 duration-100"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    handleOpenEdit(it);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-slate-400" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setDeleteTarget(it);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" />
                                  <span>Hapus</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Modal Add / Edit Tentang */}
        {isModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-7 max-w-md w-full shadow-2xl animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                  {editingItem ? 'Edit Tentang FAQ' : 'Tambah Tentang FAQ'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  aria-label="Tutup modal"
                  className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {error && (
                <div className="mt-3 p-2.5 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-300 rounded-xl text-xs font-semibold">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmitModal} className="mt-4 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Tentang <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formTentang}
                    onChange={(e) => {
                      setFormTentang(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder="Contoh: LAMRIM, YPPLN..."
                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-[#008d91]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Keterangan
                  </label>
                  <input
                    type="text"
                    value={formKeterangan}
                    onChange={(e) => setFormKeterangan(e.target.value)}
                    placeholder="Keterangan singkat kategori..."
                    className="w-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3.5 py-2 text-xs sm:text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:border-[#008d91]"
                  />
                </div>

                <div className="pt-4 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="px-4 py-2 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl text-xs font-medium cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-[#008d91] hover:bg-[#007a7e] text-white rounded-xl text-xs font-bold cursor-pointer shadow-xs"
                  >
                    Simpan
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* In-App Safe Delete Confirmation Modal */}
        {deleteTarget && (
          <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-2xs flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    Hapus kategori &ldquo;{deleteTarget.tentang}&rdquo;?
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {deleteTargetUsageCount > 0 ? (
                      <>
                        Perhatian: kategori ini masih dirujuk oleh{' '}
                        <span className="font-mono font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
                          {deleteTargetUsageCount}
                        </span>{' '}
                        pertanyaan di List FAQ. Pastikan rujukan sudah dipindahkan bila perlu.
                      </>
                    ) : (
                      'Kategori ini belum digunakan pada pertanyaan FAQ mana pun dan aman untuk dihapus.'
                    )}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteItem(deleteTarget.id);
                    setDeleteTarget(null);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Ya, Hapus Kategori
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
