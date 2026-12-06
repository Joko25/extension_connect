-- ============================================================
-- LANGKAH 3 — CEK HASIL (read-only, aman dijalankan kapan saja)
-- Tempel ke SQL Editor lalu Run. Tidak mengubah apa pun.
-- ============================================================

-- 1. Setiap tabel wajib punya tenant dan tidak ada baris NULL
SELECT 'profiles'        AS tabel, count(*) AS total, count(*) FILTER (WHERE perumahan_id IS NULL) AS tanpa_tenant FROM public.profiles
UNION ALL SELECT 'houses',        count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.houses
UNION ALL SELECT 'contributions', count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.contributions
UNION ALL SELECT 'cashflows',     count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.cashflows
UNION ALL SELECT 'letters',       count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.letters
UNION ALL SELECT 'announcements', count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.announcements
UNION ALL SELECT 'threads',       count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.threads
UNION ALL SELECT 'thread_likes',  count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.thread_likes
UNION ALL SELECT 'thread_comments', count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.thread_comments
UNION ALL SELECT 'app_settings',  count(*), count(*) FILTER (WHERE perumahan_id IS NULL) FROM public.app_settings
ORDER BY tabel;

-- 2. Perumahan + kode undangan (kode ini yang dibagikan ke warga)
SELECT slug, nama, kode_undangan, status_langganan, created_at
FROM public.perumahan
ORDER BY created_at;

-- 3. Jumlah data per perumahan
SELECT
  p.slug,
  p.nama,
  (SELECT count(*) FROM public.profiles      WHERE perumahan_id = p.id) AS profil,
  (SELECT count(*) FROM public.houses        WHERE perumahan_id = p.id) AS rumah,
  (SELECT count(*) FROM public.contributions WHERE perumahan_id = p.id) AS iuran,
  (SELECT count(*) FROM public.cashflows     WHERE perumahan_id = p.id) AS kas
FROM public.perumahan p
ORDER BY p.created_at;

-- 4. RLS harus aktif di semua tabel data
SELECT c.relname AS tabel, c.relrowsecurity AS rls_aktif
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
    'perumahan','profiles','houses','contributions','cashflows',
    'letters','announcements','threads','thread_likes','thread_comments','app_settings'
  )
ORDER BY c.relname;

-- 5. Fungsi baru harus ada
SELECT p.proname AS fungsi
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'get_user_perumahan_id','get_user_profile_id','get_user_role',
    'get_user_is_aktif','is_super_admin','can_access_tenant',
    'perumahan_is_open','get_public_perumahan','get_perumahan_by_kode',
    'get_blok_rumah','daftar_rumah','set_warga_docs','reset_app_data',
    'set_perumahan_id','guard_profile_columns','handle_new_user'
  )
ORDER BY p.proname;

-- 6. Riwayat migrasi (harus ada 001 sampai 022)
SELECT version, name
FROM supabase_migrations.schema_migrations
ORDER BY version;
