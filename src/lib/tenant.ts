import { supabase } from '@/lib/supabase'

/**
 * Resolusi tenant (perumahan).
 *
 * Satu deployment melayani banyak perumahan. Perumahan aktif ditentukan
 * dengan urutan:
 *   1. query string  ?p=<slug>   (tautan undangan dari pengurus)
 *   2. localStorage              (pilihan terakhir pengguna)
 *   3. env VITE_PERUMAHAN_SLUG   (deployment khusus satu perumahan)
 *
 * Nanti, kalau sudah pakai subdomain, cukup ganti getPerumahanSlug()
 * untuk membaca window.location.hostname.
 */

const STORAGE_KEY = 'ec:perumahan_slug'

export interface PerumahanPublic {
  id: string
  slug: string
  nama: string
  alamat: string | null
  status_langganan?: string
}

export function getPerumahanSlug(): string | null {
  if (typeof window === 'undefined') return null

  try {
    const fromQuery = new URL(window.location.href).searchParams.get('p')
    if (fromQuery) {
      localStorage.setItem(STORAGE_KEY, fromQuery)
      return fromQuery
    }

    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored) return stored
  } catch {
    // localStorage bisa diblokir (mode privat) — abaikan.
  }

  const fromEnv = import.meta.env.VITE_PERUMAHAN_SLUG
  return fromEnv ? String(fromEnv) : null
}

export function setPerumahanSlug(slug: string) {
  try {
    localStorage.setItem(STORAGE_KEY, slug)
  } catch {
    // ignore
  }
}

export function clearPerumahanSlug() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore
  }
}

function firstRow<T>(data: T | T[] | null): T | null {
  if (!data) return null
  return Array.isArray(data) ? (data[0] ?? null) : data
}

/** Ambil identitas perumahan berdasarkan slug (boleh null = perumahan pertama). */
export async function fetchPerumahanBySlug(
  slug: string | null
): Promise<PerumahanPublic | null> {
  const { data, error } = await supabase.rpc('get_public_perumahan', { p_slug: slug })
  if (error) {
    console.error('Gagal memuat data perumahan:', error.message)
    return null
  }
  return firstRow<PerumahanPublic>(data)
}

/**
 * Petakan kode undangan → perumahan.
 * Kode ini yang dibagikan pengurus RT ke warganya saat pendaftaran.
 */
export async function resolvePerumahanByKode(
  kode: string
): Promise<PerumahanPublic | null> {
  const clean = kode.trim()
  if (!clean) return null

  const { data, error } = await supabase.rpc('get_perumahan_by_kode', { p_kode: clean })
  if (error) {
    console.error('Gagal memvalidasi kode undangan:', error.message)
    return null
  }
  return firstRow<PerumahanPublic>(data)
}
