-- ============================================================
-- 024: Surat Otomatis, Konfigurasi Kop/TTD/Stempel & Approval RT → RW
-- ------------------------------------------------------------
-- Menambah:
--   1. Role `ketua_rw` pada `profiles`.
--   2. Kolom baru pada `letters`: nomor_surat, data_surat (JSONB),
--      butuh_rw, rt_approved_by/at, rw_approved_by/at, catatan_penolakan.
--   3. Status baru `approved_rt` (sudah di-approve RT, menunggu RW).
--   4. Tabel `letter_counters` + RPC `next_nomor_surat()` dengan
--      reset otomatis bulanan atau tahunan per perumahan.
--   5. Bucket `letter-assets` (privat) untuk logo, TTD, & stempel RT/RW.
--   6. Policy RLS untuk role `ketua_rt`, `ketua_rw`, dan `sekretaris`.
-- ============================================================

-- ============================================================
-- 1. Tambah role `ketua_rw`
-- ============================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN (
    'warga', 'bendahara', 'sekretaris', 'humas',
    'ketua_rt', 'ketua_rw', 'pengelola', 'super_admin'
  ));

-- Helper pengurus surat (hanya Ketua RT, Ketua RW, Sekretaris, dan Super Admin)
CREATE OR REPLACE FUNCTION public.is_pengurus_surat()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.get_user_role() IN ('sekretaris', 'ketua_rt', 'ketua_rw', 'super_admin'),
    FALSE
  );
$$;

-- ============================================================
-- 2. Perluas tabel `letters`
-- ============================================================
ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS nomor_surat TEXT,
  ADD COLUMN IF NOT EXISTS data_surat JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS butuh_rw BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS rt_approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rt_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rw_approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS rw_approved_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS catatan_penolakan TEXT;

ALTER TABLE public.letters DROP CONSTRAINT IF EXISTS letters_status_check;
ALTER TABLE public.letters
  ADD CONSTRAINT letters_status_check
  CHECK (status IN ('pending', 'approved_rt', 'approved', 'rejected'));

CREATE INDEX IF NOT EXISTS idx_letters_nomor ON public.letters(perumahan_id, nomor_surat);

-- ============================================================
-- 3. Counter penomoran surat per perumahan (reset bulanan/tahunan)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.letter_counters (
  perumahan_id UUID NOT NULL REFERENCES public.perumahan(id) ON DELETE CASCADE,
  periode_key  TEXT NOT NULL,          -- 'YYYY-MM' (bulanan) atau 'YYYY' (tahunan)
  last_number  INTEGER NOT NULL DEFAULT 0,
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (perumahan_id, periode_key)
);

ALTER TABLE public.letter_counters ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "letter_counters: select (pengurus surat)" ON public.letter_counters;
CREATE POLICY "letter_counters: select (pengurus surat)"
  ON public.letter_counters FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengurus_surat()
  );

-- RPC atomik untuk menghasilkan nomor surat berikutnya
CREATE OR REPLACE FUNCTION public.next_nomor_surat(
  p_format  TEXT DEFAULT '{NO}/{KODE_RT}/{ROMAWI}/{TAHUN}',
  p_kode_rt TEXT DEFAULT 'RT01',
  p_reset   TEXT DEFAULT 'bulanan'
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_perumahan UUID;
  v_now       TIMESTAMPTZ := NOW() AT TIME ZONE 'Asia/Jakarta';
  v_year      TEXT := TO_CHAR(v_now, 'YYYY');
  v_month_num INTEGER := EXTRACT(MONTH FROM v_now)::INTEGER;
  v_romawi    TEXT;
  v_periode   TEXT;
  v_next      INTEGER;
  v_no_pad    TEXT;
  v_result    TEXT;
  v_romawi_arr TEXT[] := ARRAY['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
BEGIN
  IF NOT public.is_pengurus_surat() THEN
    RAISE EXCEPTION 'Hanya Ketua RT, Ketua RW, atau Sekretaris yang dapat menerbitkan nomor surat';
  END IF;

  v_perumahan := public.get_user_perumahan_id();
  IF v_perumahan IS NULL THEN
    RAISE EXCEPTION 'Perumahan pengguna tidak ditemukan';
  END IF;

  v_romawi := v_romawi_arr[v_month_num];
  v_periode := CASE
    WHEN p_reset = 'tahunan' THEN v_year
    ELSE TO_CHAR(v_now, 'YYYY-MM')
  END;

  INSERT INTO public.letter_counters (perumahan_id, periode_key, last_number, updated_at)
  VALUES (v_perumahan, v_periode, 1, NOW())
  ON CONFLICT (perumahan_id, periode_key)
  DO UPDATE SET
    last_number = public.letter_counters.last_number + 1,
    updated_at  = NOW()
  RETURNING last_number INTO v_next;

  v_no_pad := LPAD(v_next::TEXT, 3, '0');

  v_result := COALESCE(NULLIF(TRIM(p_format), ''), '{NO}/{KODE_RT}/{ROMAWI}/{TAHUN}');
  v_result := REPLACE(v_result, '{NO}', v_no_pad);
  v_result := REPLACE(v_result, '{KODE_RT}', COALESCE(NULLIF(TRIM(p_kode_rt), ''), 'RT01'));
  v_result := REPLACE(v_result, '{ROMAWI}', v_romawi);
  v_result := REPLACE(v_result, '{BULAN}', LPAD(v_month_num::TEXT, 2, '0'));
  v_result := REPLACE(v_result, '{TAHUN}', v_year);

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.next_nomor_surat(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.next_nomor_surat(TEXT, TEXT, TEXT) TO authenticated;

-- ============================================================
-- 4. RLS tambahan untuk Ketua RT, Ketua RW & Sekretaris
-- ============================================================

-- Letters: pengurus surat bisa melihat dan memperbarui semua surat di tenant-nya
DROP POLICY IF EXISTS "letters: select (pengurus surat)" ON public.letters;
CREATE POLICY "letters: select (pengurus surat)"
  ON public.letters FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengurus_surat()
  );

DROP POLICY IF EXISTS "letters: update (pengurus surat)" ON public.letters;
CREATE POLICY "letters: update (pengurus surat)"
  ON public.letters FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengurus_surat()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengurus_surat()
  );

DROP POLICY IF EXISTS "letters: insert (pengurus surat)" ON public.letters;
CREATE POLICY "letters: insert (pengurus surat)"
  ON public.letters FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengurus_surat()
  );

-- Profiles: ketua_rw perlu membaca profil warga di tenant-nya untuk data surat
DROP POLICY IF EXISTS "profiles: select (ketua_rw)" ON public.profiles;
CREATE POLICY "profiles: select (ketua_rw)"
  ON public.profiles FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'ketua_rw'
  );

-- Houses: ketua_rw perlu membaca blok/no rumah warga untuk isi surat
DROP POLICY IF EXISTS "houses: select (ketua_rw)" ON public.houses;
CREATE POLICY "houses: select (ketua_rw)"
  ON public.houses FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'ketua_rw'
  );

-- App settings: pengurus surat (ketua_rt, ketua_rw, sekretaris) boleh simpan `surat_config`
DROP POLICY IF EXISTS "app_settings: insert surat_config" ON public.app_settings;
CREATE POLICY "app_settings: insert surat_config"
  ON public.app_settings FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengurus_surat()
    AND key = 'surat_config'
  );

DROP POLICY IF EXISTS "app_settings: update surat_config" ON public.app_settings;
CREATE POLICY "app_settings: update surat_config"
  ON public.app_settings FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengurus_surat()
    AND key = 'surat_config'
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengurus_surat()
    AND key = 'surat_config'
  );

-- ============================================================
-- 5. Storage bucket `letter-assets` (privat: logo, TTD, stempel)
--    + perluasan policy `generated-pdfs` untuk ketua_rw
-- ============================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('letter-assets', 'letter-assets', false)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "letter-assets: manage (pengurus surat)" ON storage.objects;
CREATE POLICY "letter-assets: manage (pengurus surat)"
  ON storage.objects FOR ALL
  USING (
    bucket_id = 'letter-assets'
    AND public.is_pengurus_surat()
  )
  WITH CHECK (
    bucket_id = 'letter-assets'
    AND public.is_pengurus_surat()
  );

DROP POLICY IF EXISTS "generated-pdfs: upload (pengurus surat)" ON storage.objects;
CREATE POLICY "generated-pdfs: upload (pengurus surat)"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'generated-pdfs'
    AND public.is_pengurus_surat()
  );

DROP POLICY IF EXISTS "generated-pdfs: update (pengurus surat)" ON storage.objects;
CREATE POLICY "generated-pdfs: update (pengurus surat)"
  ON storage.objects FOR UPDATE
  USING (
    bucket_id = 'generated-pdfs'
    AND public.is_pengurus_surat()
  )
  WITH CHECK (
    bucket_id = 'generated-pdfs'
    AND public.is_pengurus_surat()
  );

DROP POLICY IF EXISTS "generated-pdfs: read (pengurus surat)" ON storage.objects;
CREATE POLICY "generated-pdfs: read (pengurus surat)"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'generated-pdfs'
    AND public.is_pengurus_surat()
  );
