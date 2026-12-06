import { supabase } from '@/lib/supabase'

export const LETTER_ASSETS_BUCKET = 'letter-assets'

export interface SuratConfig {
  // Kop Surat (4 baris seperti contoh Kop Surat RT01.pdf)
  kop_baris1: string
  kop_baris2: string
  kop_baris3: string
  kop_baris4: string
  // Detail wilayah untuk isi paragraf surat & tanggal
  kota: string
  desa_kelurahan: string
  kecamatan: string
  kabupaten: string
  nama_perumahan_lengkap: string
  rt: string
  rw: string
  // Penomoran surat otomatis
  kode_rt: string
  format_nomor: string
  reset_nomor: 'bulanan' | 'tahunan'
  // Penandatangan
  nama_ketua_rt: string
  jabatan_ketua_rt: string
  nama_ketua_rw: string
  jabatan_ketua_rw: string
  // Path file PNG di bucket `letter-assets`
  logo_kabupaten_path: string
  logo_perumahan_path: string
  ttd_rt_path: string
  stempel_rt_path: string
  ttd_rw_path: string
  stempel_rw_path: string
}

export const DEFAULT_SURAT_CONFIG: SuratConfig = {
  kop_baris1: 'PENGURUS RT 01 RW 12',
  kop_baris2: 'CLUSTER FLOWERVILLE EXTENSION - RELIFE GREENVILLE',
  kop_baris3: 'Desa Ragemanunggal Kec. Setu - Kab. Bekasi',
  kop_baris4: 'Jawa Barat 17320',
  kota: 'Bekasi',
  desa_kelurahan: 'Ragemanunggal',
  kecamatan: 'Setu',
  kabupaten: 'Bekasi',
  nama_perumahan_lengkap: 'Relife Greenville Cileungsi Cluster Flowerville Extension',
  rt: '01',
  rw: '12',
  kode_rt: 'RT01',
  format_nomor: '{NO}/{KODE_RT}/{ROMAWI}/{TAHUN}',
  reset_nomor: 'bulanan',
  nama_ketua_rt: 'Rizki Febriansyah',
  jabatan_ketua_rt: 'Ketua RT 01',
  nama_ketua_rw: 'Masyhuri',
  jabatan_ketua_rw: 'Ketua RW 12',
  logo_kabupaten_path: '',
  logo_perumahan_path: '',
  ttd_rt_path: '',
  stempel_rt_path: '',
  ttd_rw_path: '',
  stempel_rw_path: '',
}

export function parseSuratConfig(raw: string | undefined | null): SuratConfig {
  if (!raw) return { ...DEFAULT_SURAT_CONFIG }
  try {
    const parsed = JSON.parse(raw) as Partial<SuratConfig>
    return { ...DEFAULT_SURAT_CONFIG, ...parsed }
  } catch {
    return { ...DEFAULT_SURAT_CONFIG }
  }
}

const ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']

/** Preview contoh hasil format nomor surat di UI config */
export function previewNomorSurat(cfg: Pick<SuratConfig, 'format_nomor' | 'kode_rt'>, seq = 1, date = new Date()): string {
  const no = String(seq).padStart(3, '0')
  const bulan = String(date.getMonth() + 1).padStart(2, '0')
  const romawi = ROMAWI[date.getMonth()]
  const tahun = String(date.getFullYear())
  return (cfg.format_nomor || '{NO}/{KODE_RT}/{ROMAWI}/{TAHUN}')
    .replaceAll('{NO}', no)
    .replaceAll('{KODE_RT}', cfg.kode_rt || 'RT01')
    .replaceAll('{ROMAWI}', romawi)
    .replaceAll('{BULAN}', bulan)
    .replaceAll('{TAHUN}', tahun)
}

export type LetterAssetKey =
  | 'logo_kabupaten'
  | 'logo_perumahan'
  | 'ttd_rt'
  | 'stempel_rt'
  | 'ttd_rw'
  | 'stempel_rw'

/** Upload PNG/JPG logo, TTD, atau stempel ke bucket privat `letter-assets` */
export async function uploadLetterAsset(
  perumahanId: string,
  assetKey: LetterAssetKey,
  file: File
): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
  const path = `${perumahanId}/${assetKey}-${Date.now()}.${ext}`
  const { error } = await supabase.storage
    .from(LETTER_ASSETS_BUCKET)
    .upload(path, file, { upsert: true, contentType: file.type })
  if (error) throw new Error(error.message)
  return path
}

/** Ambil signed URL sementara (1 jam) untuk aset surat */
export async function getLetterAssetSignedUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null
  const { data, error } = await supabase.storage
    .from(LETTER_ASSETS_BUCKET)
    .createSignedUrl(path, 3600)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}

/** Konversi gambar dari path storage menjadi Data URL untuk disematkan ke jsPDF */
export async function loadLetterAssetDataUrl(path: string | null | undefined): Promise<string | null> {
  const url = await getLetterAssetSignedUrl(path)
  if (!url) return null
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    const blob = await res.blob()
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(String(reader.result))
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}
