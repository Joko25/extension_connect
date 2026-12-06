# Multi-Tenant: Terang

Dokumen ini menjelaskan perubahan arsitektur di migrasi `022_multi_tenant.sql`
dan langkah operasional untuk menambah perumahan baru.

## Ringkasan

Sebelumnya aplikasi mengasumsikan **satu perumahan per database**:

- `app_settings` ber-PK tunggal `key` → hanya ada satu nama perumahan, satu rekening.
- `houses` punya `UNIQUE (blok_rumah, no_rumah)` **global** → perumahan kedua bentrok.
- Daftar blok rumah (`HA`/`HB`) di-hardcode di frontend.

Setelah migrasi:

- Tabel baru `perumahan` (tenant): `slug`, `nama`, `alamat`, `kode_undangan`, `status_langganan`.
- Semua tabel data punya `perumahan_id` (NOT NULL).
- Semua RLS memakai satu gate: `public.can_access_tenant(perumahan_id)`.
- `app_settings` ber-PK komposit `(perumahan_id, key)`.
- `houses` unik per tenant: `(perumahan_id, blok_rumah, no_rumah)`.
- NIK unik per tenant (orang yang sama boleh terdaftar di dua perumahan).
- Pendaftaran warga memakai **kode undangan**.
- Blok rumah diambil dinamis dari `houses` lewat RPC `get_blok_rumah`.
- Role baru `super_admin` untuk pengelola platform (lintas tenant).

## Sebelum menjalankan migrasi

**Backup dulu.** Migrasi ini mengubah primary key dan menambah constraint.

```bash
supabase db dump --data-only -f backup-$(date +%F).sql
```

Lalu jalankan:

```bash
supabase db push
```

Atau tempel isi `supabase/migrations/022_multi_tenant.sql` ke SQL Editor Supabase.

Setelah migrasi, seluruh data lama otomatis masuk ke satu perumahan `slug = 'default'`
yang dibentuk dari `app_settings` lama.

**Ambil kode undangan perumahan yang sudah ada** (kode dibuat acak saat migrasi):

```sql
SELECT slug, nama, kode_undangan, status_langganan FROM public.perumahan;
```

Kode inilah yang harus dibagikan ke warga agar mereka bisa mendaftar.

## Helper functions

| Fungsi | Kegunaan |
| --- | --- |
| `get_user_perumahan_id()` | Tenant milik user login |
| `get_user_profile_id()` | `profiles.id` milik user login |
| `get_user_role()` | Role user login |
| `get_user_is_aktif()` | Apakah warga aktif |
| `is_super_admin()` | Apakah pengelola platform |
| `can_access_tenant(uuid)` | Gate tunggal RLS |
| `get_public_perumahan(slug)` | Branding halaman login (anon) |
| `get_perumahan_by_kode(kode)` | Validasi kode undangan (anon) |
| `get_blok_rumah(kode)` | Struktur blok perumahan (anon) |

Semua `SECURITY DEFINER` agar tidak memicu rekursi RLS pada `profiles`.

## Trigger pengisi tenant

`set_perumahan_id()` dipasang `BEFORE INSERT` pada seluruh tabel data
(kecuali `profiles`). Fungsinya: kalau `perumahan_id` tidak dikirim client,
otomatis diisi dari profil user. Ini membuat kode frontend lama tetap jalan.

`profiles` dikecualikan karena saat signUp profil belum ada — tenant ditentukan
oleh trigger `handle_new_user` dari metadata `perumahan_id`.

## Alur pendaftaran warga

1. Pengurus membagikan **kode undangan** (mis. `GRIYA2026`) atau tautan
   `https://app.example.com/daftar?p=griya-asri`.
2. Warga membuka `/daftar`, mengisi kode undangan.
3. Frontend memanggil `get_perumahan_by_kode` → dapat `perumahan_id`.
4. Frontend memanggil `get_blok_rumah` → dropdown blok terisi sesuai perumahan.
5. `signUp` mengirim `perumahan_id` di `raw_user_meta_data`.
6. Trigger `handle_new_user` membuat profil di tenant yang benar, status `pending`.
7. Sekretaris/ketua RT memverifikasi lewat `/admin/verifikasi`.

Kalau tenant belum punya data `houses`, form blok berubah jadi input bebas dan
validasi nomor rumah dilewati — pengurus menetapkan rumah saat verifikasi.

## Menambah perumahan baru (runbook)

**1. Buat pengelola platform** (sekali saja):

```sql
UPDATE public.profiles
SET role = 'super_admin'
WHERE user_id = '<uuid auth user pengelola>';
```

**2. Buat perumahan:**

```sql
INSERT INTO public.perumahan (slug, nama, alamat, kode_undangan, status_langganan)
VALUES (
  'griya-asri',
  'Perumahan Griya Asri',
  'Jl. Melati No. 1, Depok',
  'GRIYA2026',
  'trial'          -- trial | aktif | nonaktif
)
RETURNING id, slug, kode_undangan;
```

**3. Isi struktur rumah:**

```sql
INSERT INTO public.houses (perumahan_id, blok_rumah, no_rumah, status_tinggal)
SELECT p.id, b.blok, n::text, 'tetap'
FROM public.perumahan p
CROSS JOIN (
  SELECT 'A' AS blok, generate_series(1, 40) AS n
  UNION ALL
  SELECT 'B', generate_series(1, 25)
) b
WHERE p.slug = 'griya-asri';
```

**4. Buat akun ketua RT pertama.** Daftarkan lewat `/daftar` dengan kode undangan
perumahan tersebut, lalu angkat role-nya:

```sql
UPDATE public.profiles p
SET role = 'ketua_rt', status_warga = 'aktif'
FROM public.perumahan r
WHERE p.perumahan_id = r.id
  AND r.slug = 'griya-asri'
  AND p.user_id = '<uuid auth ketua RT>';
```

**5. Serahkan kode undangan** ke ketua RT untuk dibagikan ke warganya.

## Model deployment

Dua pilihan, keduanya memakai database yang sama:

| Model | Cara | Cocok untuk |
| --- | --- | --- |
| Satu deployment, banyak perumahan | `VITE_PERUMAHAN_SLUG` kosong; warga masuk lewat `?p=<slug>` (disimpan di localStorage) | Skala, satu domain, biaya murah |
| Satu deployment per pelanggan | `VITE_PERUMAHAN_SLUG=<slug>` | Pelanggan yang minta domain/white-label sendiri |

Resolusi tenant ada di `src/lib/tenant.ts` → `getPerumahanSlug()`.
Kalau nanti pindah ke subdomain, cukup ubah satu fungsi itu.

## Verifikasi isolasi

Jalankan sebagai dua user berbeda perumahan:

```sql
-- 1. Pastikan setiap baris punya tenant
SELECT count(*) FROM public.profiles        WHERE perumahan_id IS NULL; -- harus 0
SELECT count(*) FROM public.houses          WHERE perumahan_id IS NULL; -- harus 0
SELECT count(*) FROM public.contributions   WHERE perumahan_id IS NULL; -- harus 0
SELECT count(*) FROM public.app_settings    WHERE perumahan_id IS NULL; -- harus 0

-- 2. Pastikan tidak ada data lintas tenant yang terbaca
--    (jalankan dari aplikasi sebagai user perumahan A; harusnya 0)
SELECT count(*) FROM public.houses
WHERE perumahan_id <> public.get_user_perumahan_id();
```

## Yang sengaja belum dikerjakan

Urut dari yang paling penting:

1. **Halaman super-admin.** Saat ini perumahan baru dibuat lewat SQL. Dibutuhkan
   UI untuk membuat tenant, melihat status langganan, dan regenerate kode undangan.
2. **Billing.** Belum ada tabel langganan/invoice. Untuk 10 pelanggan pertama,
   aktivasi manual sudah cukup (`status_langganan = 'aktif'`).
3. **Master Data Warga masih memakai daftar blok hardcoded** (`src/lib/blokRumah.ts`).
   Warga bisa mendaftar dengan blok dinamis, tetapi admin belum. Perlu diseragamkan
   memakai `useBlokRumah`.
4. **Path storage belum ber-prefix tenant.** Folder masih `userId/...` dan
   `profileId/...`. Isolasi sudah dijaga lewat validasi profil di policy, tetapi
   sebaiknya path diubah menjadi `perumahanId/userId/...`.
5. **Pembersihan role `super_admin`** belum ada UI; masih lewat SQL.

## Catatan keamanan

- `ketua_rt` dan `sekretaris` **tidak bisa** menaikkan role siapa pun menjadi
  `super_admin` — dijaga `WITH CHECK ... role <> 'super_admin'` pada policy UPDATE
  dan INSERT manual.
- `reset_app_data()` sekarang hanya menghapus data tenant pemanggil. Sebelumnya
  fungsi ini menghapus **semua** `auth.users` di database — berbahaya begitu ada
  lebih dari satu perumahan.
- Data KTP/KK/NIK tetap sensitif. Untuk segmen pengelola perumahan, siapkan
  jawaban soal UU PDP: dasar pemrosesan, retensi, dan siapa yang bisa mengakses.
