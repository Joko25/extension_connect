import { useQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { resolvePerumahanByKode, type PerumahanPublic } from '@/lib/tenant'

export interface BlokInfo {
  blok: string
  min: number
  max: number
}

export interface PendaftaranInfo {
  perumahan: PerumahanPublic
  blok: BlokInfo[]
}

/**
 * Validasi kode undangan sekaligus mengambil struktur blok rumah
 * milik perumahan tersebut. Dipakai halaman /daftar.
 *
 * Blok diambil dari tabel houses milik tenant — bukan hardcode —
 * supaya perumahan mana pun bisa dipakai tanpa ubah kode.
 */
export function usePendaftaranInfo(kode: string) {
  const clean = kode.trim()

  return useQuery({
    queryKey: ['pendaftaran-info', clean.toUpperCase()],
    enabled: clean.length >= 4,
    staleTime: 1000 * 60,
    queryFn: async (): Promise<PendaftaranInfo | null> => {
      const perumahan = await resolvePerumahanByKode(clean)
      if (!perumahan) return null

      const { data, error } = await supabase.rpc('get_blok_rumah', {
        p_kode_undangan: clean,
      })
      if (error) {
        console.error('Gagal memuat blok rumah:', error.message)
        return { perumahan, blok: [] }
      }

      const rows = (data ?? []) as Array<{
        blok_rumah: string
        no_rumah_min: number | null
        no_rumah_max: number | null
      }>

      return {
        perumahan,
        blok: rows.map((r) => ({
          blok: r.blok_rumah,
          min: r.no_rumah_min ?? 1,
          max: r.no_rumah_max ?? 999,
        })),
      }
    },
  })
}

/**
 * Validasi blok + nomor rumah terhadap struktur tenant.
 * Bila tenant belum punya data rumah, semua blok/nomor diterima
 * (pengurus akan menetapkan rumahnya saat verifikasi).
 */
export function validateBlokDanNo(
  daftarBlok: BlokInfo[],
  blok: string,
  noRumah: string
): string | null {
  const blokUpper = blok.trim().toUpperCase()
  if (!blokUpper) return 'Blok rumah wajib diisi'

  if (daftarBlok.length === 0) return null

  const found = daftarBlok.find((b) => b.blok.toUpperCase() === blokUpper)
  if (!found) {
    return `Blok ${blokUpper} tidak terdaftar. Pilihan: ${daftarBlok
      .map((b) => b.blok)
      .join(', ')}`
  }

  const n = Number(noRumah)
  if (!Number.isInteger(n) || n < found.min || n > found.max) {
    return `Nomor rumah blok ${found.blok} berkisar ${found.min}-${found.max}`
  }

  return null
}
