-- ============================================================
-- 025: Role `security` & Kategori Thread `Laporan Security`
-- ------------------------------------------------------------
-- Menambah:
--   1. Role `security` pada `profiles` (khusus petugas keamanan).
--   2. Kategori `security` pada `threads` untuk Laporan Security
--      (patroli, tamu, kejadian keamanan, lampiran foto).
-- ============================================================

-- 1. Tambah role `security`
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN (
    'warga', 'bendahara', 'sekretaris', 'humas',
    'ketua_rt', 'ketua_rw', 'security', 'pengelola', 'super_admin'
  ));

-- 2. Tambah kategori `security` pada threads
ALTER TABLE public.threads DROP CONSTRAINT IF EXISTS threads_kategori_check;
ALTER TABLE public.threads
  ADD CONSTRAINT threads_kategori_check
  CHECK (kategori IN ('umum', 'informasi', 'diskusi', 'keluhan', 'security', 'lainnya'));
