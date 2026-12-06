export type Role = 'warga' | 'bendahara' | 'sekretaris' | 'humas' | 'ketua_rt' | 'ketua_rw' | 'security' | 'super_admin'
export type StatusWarga = 'pending' | 'aktif' | 'menolak' | 'pindah'
export type StatusTinggal = 'tetap' | 'kontrak'
export type StatusPembayaran = 'pending' | 'approved' | 'rejected'
export type StatusSurat = 'pending' | 'approved_rt' | 'approved' | 'rejected'
export type TipeCashflow = 'masuk' | 'keluar'
export type StatusLangganan = 'trial' | 'aktif' | 'nonaktif'

/**
 * Tenant. Satu database melayani banyak perumahan; setiap baris data
 * selalu terikat ke salah satu perumahan lewat `perumahan_id`.
 */
export interface Perumahan {
  id: string
  slug: string
  nama: string
  alamat: string | null
  kode_undangan: string
  status_langganan: StatusLangganan
  created_at: string
  updated_at: string
}

export interface Profile {
  id: string
  perumahan_id: string
  user_id: string
  nama_lengkap: string
  nik: string
  no_kk: string
  no_hp: string
  ktp_url: string | null
  kk_url: string | null
  role: Role
  status_warga: StatusWarga
  created_at: string
  updated_at: string
}

export interface House {
  id: string
  perumahan_id: string
  blok_rumah: string
  no_rumah: string
  status_tinggal: StatusTinggal
  profile_id: string | null
  nama_pemilik?: string | null
  no_hp_pemilik?: string | null
  created_at: string
  updated_at: string
}

export interface Contribution {
  id: string
  perumahan_id: string
  profile_id: string
  bulan_tahun: string // format: YYYY-MM
  nominal: number
  status_pembayaran: StatusPembayaran
  proof_url: string | null
  reviewed_by: string | null
  catatan: string | null
  created_at: string
  updated_at: string
}

export interface Cashflow {
  id: string
  perumahan_id: string
  tipe: TipeCashflow
  nominal: number
  keterangan: string
  tanggal: string // format: YYYY-MM-DD
  created_by: string
  created_at: string
}

export interface LetterDataPayload {
  tempat_lahir?: string
  tanggal_lahir?: string
  jenis_kelamin?: 'Laki-Laki' | 'Perempuan' | string
  agama?: string
  kewarganegaraan?: string
  alamat_ktp?: string
  pekerjaan?: string
  blok_rumah?: string
  no_rumah?: string
  // Khusus SKU
  nama_usaha?: string
  // Khusus Keterangan Kematian
  hari_meninggal?: string
  sebab_meninggal?: string
  tempat_meninggal?: string
  // Khusus Keterangan Pindah
  alamat_tujuan?: string
  alasan_pindah?: string
  jumlah_pengikut?: string
  // Khusus Surat Himbauan / Edaran
  perihal?: string
  kepada?: string
  isi_surat?: string
}

export interface Letter {
  id: string
  perumahan_id: string
  profile_id: string
  jenis_surat: string
  keterangan: string
  status: StatusSurat
  pdf_url: string | null
  reviewed_by: string | null
  nomor_surat?: string | null
  data_surat?: LetterDataPayload | null
  butuh_rw?: boolean
  rt_approved_by?: string | null
  rt_approved_at?: string | null
  rw_approved_by?: string | null
  rw_approved_at?: string | null
  catatan_penolakan?: string | null
  created_at: string
  updated_at: string
}

export type ThreadKategori = 'umum' | 'informasi' | 'diskusi' | 'keluhan' | 'security' | 'lainnya'

export interface Thread {
  id: string
  perumahan_id: string
  author_id: string
  konten: string
  kategori: string
  file_url: string | null
  file_name: string | null
  created_at: string
  updated_at: string
}

export interface Announcement {
  id: string
  perumahan_id: string
  judul: string
  isi: string
  kategori: string
  flyer_url: string | null
  created_by: string
  created_at: string
  updated_at: string
}

// Join types untuk query dengan relasi
export interface ContributionWithProfile extends Contribution {
  profile: Pick<Profile, 'nama_lengkap' | 'no_hp'>
}

export interface LetterWithProfile extends Letter {
  profile: Pick<Profile, 'nama_lengkap' | 'nik'>
}

export interface ThreadWithAuthor extends Thread {
  author: Pick<Profile, 'nama_lengkap' | 'no_hp'>
  likes: ThreadLike[] | null
  comments: ThreadCommentWithAuthor[] | null
}

export interface ThreadLike {
  thread_id: string
  profile_id: string
  perumahan_id: string
  created_at: string
}

export interface ThreadComment {
  id: string
  perumahan_id: string
  thread_id: string
  author_id: string
  konten: string
  created_at: string
}

export interface ThreadCommentWithAuthor extends ThreadComment {
  author: Pick<Profile, 'nama_lengkap'> | null
}

export interface HouseWithProfile extends House {
  profile: Pick<Profile, 'nama_lengkap' | 'no_hp'> | null
}
