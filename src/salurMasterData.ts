import {
  JenisItemSalurItem,
  SubJenisItemSalurItem,
  JenisKategoriItemSalurItem,
  KategoriItemSalurItem,
} from './types';

export const JENIS_ITEM_SALUR_STORAGE_KEY = 'master_jenis_item_salur_v1';
export const SUB_JENIS_ITEM_SALUR_STORAGE_KEY = 'master_sub_jenis_item_salur_v1';
export const JENIS_KATEGORI_SALUR_STORAGE_KEY = 'master_jenis_kategori_salur_v1';
export const KATEGORI_ITEM_SALUR_STORAGE_KEY = 'master_kategori_item_salur_v1';

export const INITIAL_JENIS_ITEM_SALUR: JenisItemSalurItem[] = [
  {
    id: 'jis-1',
    namaJenis: 'Buku',
    kode: 'Buku',
    iconLetter: 'B',
    iconBg: '#008d91',
    keterangan: 'Koleksi buku terbitan dan distribusi YPPLN',
  },
  {
    id: 'jis-2',
    namaJenis: 'Merchandise',
    kode: 'Merch',
    iconLetter: 'M',
    iconBg: '#8e44ad',
    keterangan: 'Barang cinderamata dan merchandise resmi',
  },
  {
    id: 'jis-3',
    namaJenis: 'Lain-lain',
    kode: 'Lain',
    iconLetter: 'L',
    iconBg: '#c0392b',
    keterangan: 'Barang dan keperluan lainnya',
  },
];

export const INITIAL_SUB_JENIS_ITEM_SALUR: SubJenisItemSalurItem[] = [
  {
    id: 'sjis-1',
    namaSubJenis: 'Buku Berbayar',
    namaJenis: 'Buku',
    kode: 'BB',
    iconLetter: 'B',
    iconBg: '#008d91',
    iconType: 'book',
    keterangan: 'Buku berbayar terbitan YPPLN',
  },
  {
    id: 'sjis-2',
    namaSubJenis: 'Buku Tidak Berbayar',
    namaJenis: 'Buku',
    kode: 'BTB',
    iconLetter: 'B',
    iconBg: '#008d91',
    iconType: 'globe',
    keterangan: 'Buku bebas biaya (free distribution)',
  },
  {
    id: 'sjis-3',
    namaSubJenis: 'Buku Non-YPPLN',
    namaJenis: 'Buku',
    kode: 'BNY',
    iconLetter: 'B',
    iconBg: '#0284c7',
    iconType: 'book-open',
    keterangan: 'Buku dari penerbit rekanan',
  },
  {
    id: 'sjis-4',
    namaSubJenis: 'Google Books',
    namaJenis: 'Buku',
    kode: 'GBO',
    iconLetter: 'G',
    iconBg: '#f39c12',
    iconType: 'tablet',
    keterangan: 'Versi digital di Google Play Books',
  },
  {
    id: 'sjis-5',
    namaSubJenis: 'T-Shirt',
    namaJenis: 'Merchandise',
    kode: 'TSH',
    iconLetter: 'T',
    iconBg: '#e91e63',
    iconType: 'shirt',
    keterangan: 'Kaos bertema Dharma',
  },
  {
    id: 'sjis-6',
    namaSubJenis: 'Note Book',
    namaJenis: 'Merchandise',
    kode: 'NOB',
    iconLetter: 'N',
    iconBg: '#5e35b1',
    iconType: 'notebook',
    keterangan: 'Buku catatan bersampul eksklusif',
  },
  {
    id: 'sjis-7',
    namaSubJenis: 'Lain-lain Non-YPPLN',
    namaJenis: 'Lain-lain',
    kode: 'LNY',
    iconLetter: 'L',
    iconBg: '#c0392b',
    iconType: 'boxes',
    keterangan: 'Item non-YPPLN lainnya',
  },
];

export const INITIAL_JENIS_KATEGORI_ITEM_SALUR: JenisKategoriItemSalurItem[] = [
  {
    id: 'jkis-1',
    namaJenisKategori: 'Umur',
    isPrimary: true,
    keterangan: 'Target kelompok usia pembaca',
  },
  {
    id: 'jkis-2',
    namaJenisKategori: 'Isi?',
    isPrimary: true,
    keterangan: 'Topik dan konten materi ajaran',
  },
  {
    id: 'jkis-3',
    namaJenisKategori: 'Triyana',
    isPrimary: false,
    keterangan: 'Tradisi atau aliran Buddhis',
  },
  {
    id: 'jkis-4',
    namaJenisKategori: 'Bahasa',
    isPrimary: false,
    keterangan: 'Bahasa pengantar isi item',
  },
];

export const INITIAL_KATEGORI_ITEM_SALUR: KategoriItemSalurItem[] = [
  // Umur
  {
    id: 'kis-1',
    namaKategori: 'Dewasa',
    namaJenisKategori: 'Umur',
    kode: 'DWS',
    isPrimary: true,
    keterangan: 'Pembaca dewasa',
  },
  {
    id: 'kis-2',
    namaKategori: 'Remaja',
    namaJenisKategori: 'Umur',
    kode: 'RMJ',
    isPrimary: false,
    keterangan: 'Pembaca usia remaja',
  },
  {
    id: 'kis-3',
    namaKategori: 'Anak-anak',
    namaJenisKategori: 'Umur',
    kode: 'ANK',
    isPrimary: false,
    keterangan: 'Pembaca usia dini dan anak-anak',
  },
  {
    id: 'kis-4',
    namaKategori: 'Umum',
    namaJenisKategori: 'Umur',
    kode: 'UMM',
    isPrimary: false,
    keterangan: 'Segala usia',
  },
  // Isi?
  {
    id: 'kis-5',
    namaKategori: 'Lamrim',
    namaJenisKategori: 'Isi?',
    kode: 'LMR',
    isPrimary: true,
    keterangan: 'Tahapan jalan menuju pencerahan',
  },
  {
    id: 'kis-6',
    namaKategori: 'TJMP',
    namaJenisKategori: 'Isi?',
    kode: 'TJMP',
    isPrimary: true,
    keterangan: 'Transformasi Jiwa Menuju Pencerahan',
  },
  {
    id: 'kis-7',
    namaKategori: 'Welas Asih',
    namaJenisKategori: 'Isi?',
    kode: 'WA',
    isPrimary: false,
    keterangan: 'Bodhicitta dan belas kasih',
  },
  {
    id: 'kis-8',
    namaKategori: 'Filsafat',
    namaJenisKategori: 'Isi?',
    kode: 'FLS',
    isPrimary: false,
    keterangan: 'Filsafat dan logika Buddhis',
  },
  {
    id: 'kis-9',
    namaKategori: 'Meditasi',
    namaJenisKategori: 'Isi?',
    kode: 'MDT',
    isPrimary: false,
    keterangan: 'Praktik Samatha dan Vipassana',
  },
  {
    id: 'kis-10',
    namaKategori: 'Tantra',
    namaJenisKategori: 'Isi?',
    kode: 'TNT',
    isPrimary: false,
    keterangan: 'Vajrayana dan meditasi esoterik',
  },
  // Triyana
  {
    id: 'kis-11',
    namaKategori: 'Mahayana',
    namaJenisKategori: 'Triyana',
    kode: 'MHY',
    isPrimary: false,
    keterangan: 'Tradisi Mahayana',
  },
  {
    id: 'kis-12',
    namaKategori: 'Theravada',
    namaJenisKategori: 'Triyana',
    kode: 'THV',
    isPrimary: false,
    keterangan: 'Tradisi Theravada',
  },
  {
    id: 'kis-13',
    namaKategori: 'Vajrayana',
    namaJenisKategori: 'Triyana',
    kode: 'VJR',
    isPrimary: false,
    keterangan: 'Tradisi Vajrayana / Tibetan',
  },
];
