# Terang

**Kas RT yang terang** — aplikasi pengelolaan perumahan: iuran, kas transparan, surat-menyurat, dan pengumuman warga dalam satu tempat.

Dibangun untuk pengurus RT/RW dan pengelola perumahan yang masih mencatat iuran di buku atau spreadsheet.

## Fitur

- **Iuran** — warga unggah bukti transfer, bendahara verifikasi, status terlihat jelas.
- **Kas** — pemasukan/pengeluaran, grafik 6 bulan, dan **halaman kas publik** yang bisa dibuka tanpa login (transparansi).
- **Surat-menyurat** — permohonan surat dari warga, diproses sekretaris.
- **Pengumuman** — broadcast ke warga, dengan generator flyer.
- **Thread warga** — diskusi, keluhan, lampiran gambar.
- **Multi-role** — warga, bendahara, sekretaris, humas, ketua RT.
- **Multi-tenant** — satu database melayani banyak perumahan (lihat [MULTI_TENANT.md](./MULTI_TENANT.md)).

## Stack

React 19 · TypeScript · Vite · Tailwind v4 · TanStack Query · React Router · Supabase (Auth, Postgres + RLS, Storage, Edge Functions).

## Menjalankan

```bash
pnpm install
cp .env.example .env.local   # isi URL & anon key Supabase
pnpm dev
```

Migrasi database:

```bash
supabase db push
```

## Struktur

```
src/
  config/brand.ts        # identitas merek (nama, tagline, warna)
  components/brand/      # Logo, LogoMark, BrandTitle
  lib/tenant.ts          # resolusi perumahan (?p=slug)
  hooks/                 # data layer (TanStack Query)
  pages/                 # halaman per role
supabase/
  migrations/            # skema + RLS
  functions/             # edge functions (create-warga, generate-flyer)
public/                  # ikon & favicon
```

## Ganti nama merek

Seluruh teks UI membaca `src/config/brand.ts`. Untuk mengganti nama:

1. Ubah `BRAND.name` dan `BRAND.tagline` di `src/config/brand.ts`.
2. Ubah `<title>`, `og:title`, dan `meta description` di `index.html`.

## Lisensi

Proprietary.
