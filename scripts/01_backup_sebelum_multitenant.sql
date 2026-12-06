-- ============================================================
-- LANGKAH 1 — BACKUP CEPAT SEBELUM MIGRASI MULTI-TENANT
-- ------------------------------------------------------------
-- Tempel seluruh isi file ini ke Supabase SQL Editor, lalu Run.
-- Script ini HANYA MENYALIN data ke schema `backup_pre_multitenant`.
-- Tidak mengubah tabel asli sama sekali.
--
-- Setelah selesai, lanjut ke 02_apply_multi_tenant.sql.
-- ============================================================

CREATE SCHEMA IF NOT EXISTS backup_pre_multitenant;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'houses', 'contributions', 'cashflows', 'letters',
    'announcements', 'threads', 'thread_likes', 'thread_comments', 'app_settings'
  ]
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format(
        'CREATE TABLE IF NOT EXISTS backup_pre_multitenant.%I AS SELECT * FROM public.%I',
        t, t
      );
    END IF;
  END LOOP;
END;
$$;

-- Ringkasan isi backup
SELECT
  (SELECT count(*) FROM backup_pre_multitenant.profiles)    AS profil,
  (SELECT count(*) FROM backup_pre_multitenant.houses)      AS rumah,
  (SELECT count(*) FROM backup_pre_multitenant.contributions) AS iuran,
  (SELECT count(*) FROM backup_pre_multitenant.cashflows)   AS kas,
  (SELECT count(*) FROM backup_pre_multitenant.letters)     AS surat,
  (SELECT count(*) FROM backup_pre_multitenant.announcements) AS pengumuman,
  (SELECT count(*) FROM backup_pre_multitenant.threads)     AS thread,
  (SELECT count(*) FROM backup_pre_multitenant.app_settings) AS pengaturan;
