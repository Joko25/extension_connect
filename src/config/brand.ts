/**
 * Identitas merek — SATU sumber kebenaran.
 *
 * Ganti nama produk cukup di file ini (+ `<title>` di index.html).
 * Semua teks UI memakai konstanta ini agar konsisten.
 */

export const BRAND = {
  /** Nama pendek yang tampil di UI. */
  name: 'Terang',
  /** Nama lengkap untuk halaman legal / meta. */
  fullName: 'Terang',
  /** Satu kalimat yang menjual: masalah + hasil. */
  tagline: 'Kas RT yang terang',
  description:
    'Aplikasi pengelolaan perumahan: iuran, kas transparan, surat-menyurat, dan pengumuman warga dalam satu tempat.',
  /** Dipakai di footer. */
  company: 'Terang',
  /** Warna merek. */
  color: {
    primary: '#2563EB',
    primaryHex: '#3B82F6',
    accent: '#4338CA',
    gradientFrom: '#3B82F6',
    gradientTo: '#4338CA',
  },
  /** Aset logo di /public */
  logo: {
    mark: '/favicon.svg',
    icon192: '/icon-192.png',
    icon512: '/icon-512.png',
    appleTouchIcon: '/apple-touch-icon.png',
  },
} as const

export type Brand = typeof BRAND
