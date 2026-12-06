-- ============================================================
-- LANGKAH 2 — TERAPKAN MULTI-TENANT (Terang)
-- ------------------------------------------------------------
-- Tempel SELURUH isi file ini ke Supabase SQL Editor, lalu Run.
--
-- Seluruh file berjalan dalam SATU transaksi. Kalau ada satu saja
-- error, tidak ada perubahan yang tersimpan (rollback otomatis).
--
-- Sebelum ini, jalankan dulu 01_backup_sebelum_multitenant.sql.
-- ============================================================

BEGIN;

-- ============================================================
-- A. PREFLIGHT — pastikan kondisi database sesuai harapan
-- ============================================================
DO $$
DECLARE
  t TEXT;
  v_missing TEXT := '';
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'houses', 'contributions', 'cashflows',
    'letters', 'announcements', 'threads', 'app_settings'
  ]
  LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      v_missing := v_missing || t || ' ';
    END IF;
  END LOOP;

  IF v_missing <> '' THEN
    RAISE EXCEPTION
      'Tabel berikut belum ada: %. Skema dasar (migrasi 001-021) belum diterapkan di database ini.',
      v_missing;
  END IF;

  IF to_regclass('public.perumahan') IS NOT NULL THEN
    RAISE EXCEPTION
      'Tabel public.perumahan sudah ada. Migrasi multi-tenant tampaknya SUDAH diterapkan. Tidak ada yang diubah.';
  END IF;
END;
$$;


-- ============================================================
-- 022: MULTI-TENANT
-- ------------------------------------------------------------
-- Sebelum migrasi ini, aplikasi hanya bisa melayani SATU perumahan
-- (app_settings ber-PK tunggal `key`, houses UNIQUE global).
--
-- Setelah migrasi ini:
--   * Ada tabel `perumahan` (tenant).
--   * Semua tabel data punya `perumahan_id`.
--   * Seluruh RLS di-scope ke tenant pemanggil.
--   * Warga mendaftar dengan `kode_undangan` milik perumahannya.
--   * Satu deployment + satu database bisa melayani banyak perumahan.
--
-- Aman dijalankan pada database yang sudah berisi data: seluruh baris
-- lama di-backfill ke satu perumahan "default".
-- ============================================================


-- ============================================================
-- 1. TABEL: perumahan (tenant)
-- ============================================================
CREATE TABLE IF NOT EXISTS public.perumahan (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              TEXT NOT NULL UNIQUE,
  nama              TEXT NOT NULL,
  alamat            TEXT,
  kode_undangan     TEXT NOT NULL UNIQUE,
  status_langganan  TEXT NOT NULL DEFAULT 'aktif'
                      CHECK (status_langganan IN ('trial', 'aktif', 'nonaktif')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS perumahan_updated_at ON public.perumahan;
CREATE TRIGGER perumahan_updated_at
  BEFORE UPDATE ON public.perumahan
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Seed perumahan pertama dari app_settings lama (idempotent).
INSERT INTO public.perumahan (slug, nama, alamat, kode_undangan)
SELECT
  'default',
  COALESCE(
    NULLIF((SELECT value FROM public.app_settings WHERE key = 'nama_perumahan'), ''),
    'Perumahan'
  ),
  NULLIF((SELECT value FROM public.app_settings WHERE key = 'alamat_perumahan'), ''),
  UPPER(SUBSTRING(MD5(RANDOM()::TEXT) FROM 1 FOR 8))
WHERE NOT EXISTS (SELECT 1 FROM public.perumahan);


-- ============================================================
-- 2. TAMBAH KOLOM perumahan_id
-- ============================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;
ALTER TABLE public.houses
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;
ALTER TABLE public.contributions
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;
ALTER TABLE public.cashflows
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;
ALTER TABLE public.letters
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;
ALTER TABLE public.announcements
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;
ALTER TABLE public.threads
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;
ALTER TABLE public.thread_likes
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;
ALTER TABLE public.thread_comments
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;

-- app_settings: tabel pengaturan per tenant.
ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS perumahan_id UUID REFERENCES public.perumahan(id) ON DELETE CASCADE;


-- ============================================================
-- 3. BACKFILL data lama ke perumahan default
-- ============================================================
DO $$
DECLARE
  v_default UUID;
BEGIN
  SELECT id INTO v_default FROM public.perumahan ORDER BY created_at LIMIT 1;

  IF v_default IS NULL THEN
    RAISE EXCEPTION 'Tidak ada baris di tabel perumahan; migrasi dibatalkan';
  END IF;

  UPDATE public.profiles        SET perumahan_id = v_default WHERE perumahan_id IS NULL;
  UPDATE public.houses          SET perumahan_id = v_default WHERE perumahan_id IS NULL;
  UPDATE public.contributions   SET perumahan_id = v_default WHERE perumahan_id IS NULL;
  UPDATE public.cashflows       SET perumahan_id = v_default WHERE perumahan_id IS NULL;
  UPDATE public.letters         SET perumahan_id = v_default WHERE perumahan_id IS NULL;
  UPDATE public.announcements   SET perumahan_id = v_default WHERE perumahan_id IS NULL;
  UPDATE public.threads         SET perumahan_id = v_default WHERE perumahan_id IS NULL;
  UPDATE public.thread_comments SET perumahan_id = v_default WHERE perumahan_id IS NULL;
  UPDATE public.app_settings    SET perumahan_id = v_default WHERE perumahan_id IS NULL;

  UPDATE public.thread_likes tl
  SET perumahan_id = COALESCE(
    (SELECT t.perumahan_id FROM public.threads t WHERE t.id = tl.thread_id),
    v_default
  )
  WHERE tl.perumahan_id IS NULL;
END;
$$;

-- Sekarang semua baris pasti punya tenant.
ALTER TABLE public.profiles        ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.houses          ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.contributions   ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.cashflows       ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.letters         ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.announcements   ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.threads         ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.thread_likes    ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.thread_comments ALTER COLUMN perumahan_id SET NOT NULL;
ALTER TABLE public.app_settings    ALTER COLUMN perumahan_id SET NOT NULL;


-- ============================================================
-- 4. PK app_settings jadi (perumahan_id, key)
-- ============================================================
ALTER TABLE public.app_settings DROP CONSTRAINT IF EXISTS app_settings_pkey;
ALTER TABLE public.app_settings
  ADD CONSTRAINT app_settings_pkey PRIMARY KEY (perumahan_id, key);


-- ============================================================
-- 5. Unique constraint yang sebelumnya global → per tenant
-- ============================================================
ALTER TABLE public.houses DROP CONSTRAINT IF EXISTS houses_blok_rumah_no_rumah_key;
ALTER TABLE public.houses
  ADD CONSTRAINT houses_perumahan_blok_no_key UNIQUE (perumahan_id, blok_rumah, no_rumah);

-- NIK: unik per perumahan (orang yang sama boleh terdaftar di dua
-- perumahan berbeda, mis. pemilik dua rumah). NIK kosong dikecualikan.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_nik_key;
DROP INDEX IF EXISTS public.profiles_perumahan_nik_key;
CREATE UNIQUE INDEX profiles_perumahan_nik_key
  ON public.profiles (perumahan_id, nik)
  WHERE nik <> '';


-- ============================================================
-- 6. Role baru: super_admin (pengelola platform, lintas tenant)
-- ============================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('warga', 'bendahara', 'sekretaris', 'humas', 'ketua_rt', 'super_admin'));


-- ============================================================
-- 7. INDEX per tenant
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_profiles_perumahan        ON public.profiles(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_houses_perumahan          ON public.houses(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_contributions_perumahan   ON public.contributions(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_cashflows_perumahan       ON public.cashflows(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_letters_perumahan         ON public.letters(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_announcements_perumahan   ON public.announcements(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_threads_perumahan         ON public.threads(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_thread_comments_perumahan ON public.thread_comments(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_thread_likes_perumahan    ON public.thread_likes(perumahan_id);
CREATE INDEX IF NOT EXISTS idx_perumahan_slug            ON public.perumahan(slug);
CREATE INDEX IF NOT EXISTS idx_perumahan_kode_undangan   ON public.perumahan(kode_undangan);


-- ============================================================
-- 8. HELPER FUNCTIONS
-- Semua SECURITY DEFINER agar tidak memicu rekursi RLS pada profiles.
-- ============================================================

-- Tenant milik user yang sedang login.
CREATE OR REPLACE FUNCTION public.get_user_perumahan_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT perumahan_id
  FROM public.profiles
  WHERE user_id = auth.uid()
  LIMIT 1;
$$;

-- profile.id milik user yang sedang login.
CREATE OR REPLACE FUNCTION public.get_user_profile_id()
RETURNS UUID
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.profiles
  WHERE user_id = auth.uid()
  LIMIT 1;
$$;

-- Role user yang sedang login (tetap kompatibel dengan kode lama).
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role::text
  FROM public.profiles
  WHERE user_id = auth.uid()
  LIMIT 1;
$$;

-- Apakah user login adalah warga aktif.
CREATE OR REPLACE FUNCTION public.get_user_is_aktif()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid() AND status_warga = 'aktif'
  );
$$;

-- Apakah user login adalah pengelola platform.
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = auth.uid() AND role = 'super_admin'
  );
$$;

-- Inti isolasi tenant: satu-satunya cara tabel boleh saling lihat.
CREATE OR REPLACE FUNCTION public.can_access_tenant(p_perumahan_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin()
      OR p_perumahan_id = public.get_user_perumahan_id();
$$;

-- Dipakai policy INSERT profil: user yang baru signUp BELUM punya profil,
-- sehingga tidak bisa membaca tabel perumahan lewat RLS. Fungsi ini
-- memeriksa langsung (bypass RLS) apakah tenant ada dan masih aktif.
CREATE OR REPLACE FUNCTION public.perumahan_is_open(p_perumahan_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.perumahan
    WHERE id = p_perumahan_id
      AND status_langganan IN ('trial', 'aktif')
  );
$$;


-- ============================================================
-- 8b. TRIGGER pengisi perumahan_id otomatis
-- Supaya seluruh kode frontend lama (yang belum mengirim perumahan_id)
-- tetap bisa INSERT tanpa perubahan.
-- Catatan: tabel `profiles` TIDAK memakai trigger ini — saat signUp,
-- profil belum ada sehingga tenant tidak bisa ditentukan dari auth.uid().
-- Profil baru diisi oleh trigger handle_new_user (bagian 20).
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_perumahan_id()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.perumahan_id IS NULL THEN
    NEW.perumahan_id := public.get_user_perumahan_id();
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'houses', 'contributions', 'cashflows', 'letters',
    'announcements', 'threads', 'thread_likes', 'thread_comments', 'app_settings'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_perumahan_id ON public.%I', t);
    EXECUTE format(
      'CREATE TRIGGER set_perumahan_id BEFORE INSERT ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.set_perumahan_id()', t
    );
  END LOOP;
END;
$$;


-- ============================================================
-- 9. RLS — PERUMAHAN
-- ============================================================
ALTER TABLE public.perumahan ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "perumahan: select tenant" ON public.perumahan;
CREATE POLICY "perumahan: select tenant"
  ON public.perumahan FOR SELECT
  USING (public.can_access_tenant(id));

DROP POLICY IF EXISTS "perumahan: update (ketua_rt)" ON public.perumahan;
CREATE POLICY "perumahan: update (ketua_rt)"
  ON public.perumahan FOR UPDATE
  USING (public.can_access_tenant(id) AND public.get_user_role() = 'ketua_rt')
  WITH CHECK (public.can_access_tenant(id) AND public.get_user_role() = 'ketua_rt');

DROP POLICY IF EXISTS "perumahan: all (super_admin)" ON public.perumahan;
CREATE POLICY "perumahan: all (super_admin)"
  ON public.perumahan FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());


-- ============================================================
-- 10. RLS — PROFILES
-- ============================================================
DROP POLICY IF EXISTS "profiles: select own" ON public.profiles;
CREATE POLICY "profiles: select own"
  ON public.profiles FOR SELECT
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "profiles: select all (sekretaris, ketua_rt)" ON public.profiles;
CREATE POLICY "profiles: select all (sekretaris, ketua_rt)"
  ON public.profiles FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
  );

DROP POLICY IF EXISTS "profiles: select aktif (bendahara)" ON public.profiles;
CREATE POLICY "profiles: select aktif (bendahara)"
  ON public.profiles FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'bendahara'
    AND status_warga = 'aktif'
  );

DROP POLICY IF EXISTS "profiles: select all aktif (semua warga)" ON public.profiles;
CREATE POLICY "profiles: select all aktif (semua warga)"
  ON public.profiles FOR SELECT
  USING (
    status_warga = 'aktif'
    AND public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "profiles: update own" ON public.profiles;
CREATE POLICY "profiles: update own"
  ON public.profiles FOR UPDATE
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    -- cegah pindah tenant: nilai baru harus sama dengan tenant lama
    AND perumahan_id = public.get_user_perumahan_id()
  );

-- Dengan WITH CHECK ini, pengurus RT tidak bisa menaikkan siapa pun
-- (termasuk dirinya) menjadi super_admin — mencegah eskalasi lintas tenant.
DROP POLICY IF EXISTS "profiles: update all (ketua_rt)" ON public.profiles;
CREATE POLICY "profiles: update all (ketua_rt)"
  ON public.profiles FOR UPDATE
  USING (public.can_access_tenant(perumahan_id) AND public.get_user_role() = 'ketua_rt')
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'ketua_rt'
    AND (role <> 'super_admin' OR public.is_super_admin())
  );

DROP POLICY IF EXISTS "profiles: update status (sekretaris)" ON public.profiles;
CREATE POLICY "profiles: update status (sekretaris)"
  ON public.profiles FOR UPDATE
  USING (public.can_access_tenant(perumahan_id) AND public.get_user_role() = 'sekretaris')
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'sekretaris'
    AND (role <> 'super_admin' OR public.is_super_admin())
  );

-- Self-insert hanya sebagai fallback bila trigger handle_new_user tidak jalan.
-- Tenant divalidasi lewat kode undangan saat signUp; di sini cukup pastikan
-- perumahannya ada dan aktif.
DROP POLICY IF EXISTS "profiles: insert own" ON public.profiles;
CREATE POLICY "profiles: insert own"
  ON public.profiles FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND public.perumahan_is_open(perumahan_id)
  );

DROP POLICY IF EXISTS "profiles: insert manual (sekretaris, ketua_rt)" ON public.profiles;
CREATE POLICY "profiles: insert manual (sekretaris, ketua_rt)"
  ON public.profiles FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
    AND role <> 'super_admin'
  );


-- ============================================================
-- 10b. GUARD: kolom sensitif profiles tidak boleh diubah sendiri
-- RLS tidak bisa membatasi per-kolom, jadi dipakai trigger.
-- Tanpa ini, seorang warga bisa melakukan UPDATE profiles miliknya
-- sendiri dan menaikkan role menjadi ketua_rt — eskalasi hak akses.
-- ============================================================
CREATE OR REPLACE FUNCTION public.guard_profile_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role TEXT;
BEGIN
  -- service_role / maintenance (tanpa JWT) boleh apa saja.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.perumahan_id IS DISTINCT FROM OLD.perumahan_id THEN
    RAISE EXCEPTION 'Kolom perumahan_id tidak boleh diubah';
  END IF;

  v_actor_role := public.get_user_role();

  IF NEW.role IS DISTINCT FROM OLD.role
     AND v_actor_role NOT IN ('ketua_rt', 'sekretaris', 'super_admin') THEN
    RAISE EXCEPTION 'Hanya pengurus yang dapat mengubah role';
  END IF;

  IF NEW.status_warga IS DISTINCT FROM OLD.status_warga
     AND v_actor_role NOT IN ('ketua_rt', 'sekretaris', 'super_admin') THEN
    RAISE EXCEPTION 'Hanya pengurus yang dapat mengubah status warga';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS guard_profile_columns ON public.profiles;
CREATE TRIGGER guard_profile_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_columns();


-- ============================================================
-- 11. RLS — HOUSES
-- ============================================================
DROP POLICY IF EXISTS "houses: select own" ON public.houses;
CREATE POLICY "houses: select own"
  ON public.houses FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "houses: select all (sekretaris, ketua_rt)" ON public.houses;
CREATE POLICY "houses: select all (sekretaris, ketua_rt)"
  ON public.houses FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
  );

DROP POLICY IF EXISTS "houses: insert (sekretaris, ketua_rt)" ON public.houses;
CREATE POLICY "houses: insert (sekretaris, ketua_rt)"
  ON public.houses FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
  );

DROP POLICY IF EXISTS "houses: update (sekretaris, ketua_rt)" ON public.houses;
CREATE POLICY "houses: update (sekretaris, ketua_rt)"
  ON public.houses FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
  );

DROP POLICY IF EXISTS "houses: delete (ketua_rt)" ON public.houses;
CREATE POLICY "houses: delete (ketua_rt)"
  ON public.houses FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'ketua_rt'
  );


-- ============================================================
-- 12. RLS — CONTRIBUTIONS (iuran)
-- ============================================================
DROP POLICY IF EXISTS "contributions: select own" ON public.contributions;
CREATE POLICY "contributions: select own"
  ON public.contributions FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
  );

DROP POLICY IF EXISTS "contributions: select all (bendahara, ketua_rt)" ON public.contributions;
CREATE POLICY "contributions: select all (bendahara, ketua_rt)"
  ON public.contributions FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  );

DROP POLICY IF EXISTS "contributions: select all (semua warga aktif)" ON public.contributions;
CREATE POLICY "contributions: select all (semua warga aktif)"
  ON public.contributions FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "contributions: insert own" ON public.contributions;
CREATE POLICY "contributions: insert own"
  ON public.contributions FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "contributions: insert (bendahara, ketua_rt)" ON public.contributions;
CREATE POLICY "contributions: insert (bendahara, ketua_rt)"
  ON public.contributions FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  );

DROP POLICY IF EXISTS "contributions: update own proof" ON public.contributions;
CREATE POLICY "contributions: update own proof"
  ON public.contributions FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
    AND status_pembayaran = 'pending'
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
  );

DROP POLICY IF EXISTS "contributions: update status (bendahara, ketua_rt)" ON public.contributions;
CREATE POLICY "contributions: update status (bendahara, ketua_rt)"
  ON public.contributions FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  );


-- ============================================================
-- 13. RLS — CASHFLOWS
-- ============================================================
DROP POLICY IF EXISTS "cashflows: select (all aktif)" ON public.cashflows;
CREATE POLICY "cashflows: select (all aktif)"
  ON public.cashflows FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "cashflows: insert (bendahara, ketua_rt)" ON public.cashflows;
CREATE POLICY "cashflows: insert (bendahara, ketua_rt)"
  ON public.cashflows FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
    AND created_by = public.get_user_profile_id()
  );

DROP POLICY IF EXISTS "cashflows: delete (ketua_rt)" ON public.cashflows;
CREATE POLICY "cashflows: delete (ketua_rt)"
  ON public.cashflows FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'ketua_rt'
  );


-- ============================================================
-- 14. RLS — LETTERS (surat menyurat)
-- ============================================================
DROP POLICY IF EXISTS "letters: select own" ON public.letters;
CREATE POLICY "letters: select own"
  ON public.letters FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
  );

DROP POLICY IF EXISTS "letters: select all (sekretaris, ketua_rt)" ON public.letters;
CREATE POLICY "letters: select all (sekretaris, ketua_rt)"
  ON public.letters FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
  );

DROP POLICY IF EXISTS "letters: insert own" ON public.letters;
CREATE POLICY "letters: insert own"
  ON public.letters FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "letters: update status (sekretaris, ketua_rt)" ON public.letters;
CREATE POLICY "letters: update status (sekretaris, ketua_rt)"
  ON public.letters FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
  );


-- ============================================================
-- 15. RLS — ANNOUNCEMENTS
-- ============================================================
DROP POLICY IF EXISTS "announcements: select (all aktif)" ON public.announcements;
CREATE POLICY "announcements: select (all aktif)"
  ON public.announcements FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "announcements: insert (humas, ketua_rt)" ON public.announcements;
CREATE POLICY "announcements: insert (humas, ketua_rt)"
  ON public.announcements FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('humas', 'ketua_rt')
    AND created_by = public.get_user_profile_id()
  );

DROP POLICY IF EXISTS "announcements: update own (humas)" ON public.announcements;
CREATE POLICY "announcements: update own (humas)"
  ON public.announcements FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'humas'
    AND created_by = public.get_user_profile_id()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND created_by = public.get_user_profile_id()
  );

DROP POLICY IF EXISTS "announcements: update all (ketua_rt)" ON public.announcements;
CREATE POLICY "announcements: update all (ketua_rt)"
  ON public.announcements FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'ketua_rt'
  )
  WITH CHECK (public.can_access_tenant(perumahan_id));

DROP POLICY IF EXISTS "announcements: delete (ketua_rt)" ON public.announcements;
CREATE POLICY "announcements: delete (ketua_rt)"
  ON public.announcements FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() = 'ketua_rt'
  );


-- ============================================================
-- 16. RLS — THREADS
-- ============================================================
DROP POLICY IF EXISTS "threads: select (all aktif)" ON public.threads;
CREATE POLICY "threads: select (all aktif)"
  ON public.threads FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "threads: insert own" ON public.threads;
CREATE POLICY "threads: insert own"
  ON public.threads FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND author_id = public.get_user_profile_id()
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "threads: update own" ON public.threads;
CREATE POLICY "threads: update own"
  ON public.threads FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND author_id = public.get_user_profile_id()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND author_id = public.get_user_profile_id()
  );

DROP POLICY IF EXISTS "threads: delete own" ON public.threads;
CREATE POLICY "threads: delete own"
  ON public.threads FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND author_id = public.get_user_profile_id()
  );


-- ============================================================
-- 17. RLS — THREAD LIKES
-- ============================================================
DROP POLICY IF EXISTS "thread_likes: select (all aktif)" ON public.thread_likes;
CREATE POLICY "thread_likes: select (all aktif)"
  ON public.thread_likes FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "thread_likes: insert own" ON public.thread_likes;
CREATE POLICY "thread_likes: insert own"
  ON public.thread_likes FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "thread_likes: delete own" ON public.thread_likes;
CREATE POLICY "thread_likes: delete own"
  ON public.thread_likes FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
  );


-- ============================================================
-- 18. RLS — THREAD COMMENTS
-- ============================================================
DROP POLICY IF EXISTS "thread_comments: select (all aktif)" ON public.thread_comments;
CREATE POLICY "thread_comments: select (all aktif)"
  ON public.thread_comments FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "thread_comments: insert own" ON public.thread_comments;
CREATE POLICY "thread_comments: insert own"
  ON public.thread_comments FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND author_id = public.get_user_profile_id()
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "thread_comments: delete own" ON public.thread_comments;
CREATE POLICY "thread_comments: delete own"
  ON public.thread_comments FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND author_id = public.get_user_profile_id()
  );


-- ============================================================
-- 19. RLS — APP_SETTINGS
-- ============================================================
DROP POLICY IF EXISTS "app_settings: select (all aktif)" ON public.app_settings;
CREATE POLICY "app_settings: select (all aktif)"
  ON public.app_settings FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

DROP POLICY IF EXISTS "app_settings: insert (bendahara, ketua_rt)" ON public.app_settings;
CREATE POLICY "app_settings: insert (bendahara, ketua_rt)"
  ON public.app_settings FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  );

DROP POLICY IF EXISTS "app_settings: update (bendahara, ketua_rt)" ON public.app_settings;
CREATE POLICY "app_settings: update (bendahara, ketua_rt)"
  ON public.app_settings FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  );


-- ============================================================
-- 20. TRIGGER handle_new_user — profil baru ikut tenant
-- perumahan_id diambil dari metadata signUp (hasil validasi kode
-- undangan). Bila kosong, jatuh ke perumahan pertama.
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_perumahan UUID;
BEGIN
  v_perumahan := NULLIF(NEW.raw_user_meta_data->>'perumahan_id', '')::UUID;

  IF v_perumahan IS NULL THEN
    SELECT id INTO v_perumahan FROM public.perumahan ORDER BY created_at LIMIT 1;
  END IF;

  IF v_perumahan IS NULL THEN
    RAISE EXCEPTION 'Tidak ada perumahan yang tersedia untuk pendaftaran';
  END IF;

  INSERT INTO public.profiles (user_id, perumahan_id, nama_lengkap, nik, no_kk, no_hp)
  VALUES (
    NEW.id,
    v_perumahan,
    COALESCE(NEW.raw_user_meta_data->>'nama_lengkap', 'Belum diisi'),
    COALESCE(NEW.raw_user_meta_data->>'nik', ''),
    COALESCE(NEW.raw_user_meta_data->>'no_kk', ''),
    COALESCE(NEW.raw_user_meta_data->>'no_hp', '')
  );

  RETURN NEW;
END;
$$;


-- ============================================================
-- 21. get_public_perumahan(slug) — branding halaman login
-- ============================================================
DROP FUNCTION IF EXISTS public.get_public_perumahan();

CREATE OR REPLACE FUNCTION public.get_public_perumahan(p_slug TEXT DEFAULT NULL)
RETURNS TABLE(id UUID, slug TEXT, nama TEXT, alamat TEXT, status_langganan TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.id, p.slug, p.nama, p.alamat, p.status_langganan
  FROM public.perumahan p
  WHERE (p_slug IS NULL OR p.slug = p_slug)
    AND p.status_langganan IN ('trial', 'aktif')
  ORDER BY p.created_at
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_public_perumahan(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_perumahan(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.get_public_perumahan(TEXT) TO authenticated;


-- ============================================================
-- 21b. get_perumahan_by_kode(kode) — validasi kode undangan saat daftar
-- Dipakai halaman /daftar untuk memetakan kode undangan → perumahan_id.
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_perumahan_by_kode(p_kode TEXT)
RETURNS TABLE(id UUID, slug TEXT, nama TEXT, alamat TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.id, p.slug, p.nama, p.alamat
  FROM public.perumahan p
  WHERE UPPER(TRIM(p.kode_undangan)) = UPPER(TRIM(p_kode))
    AND p.status_langganan IN ('trial', 'aktif')
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_perumahan_by_kode(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_perumahan_by_kode(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.get_perumahan_by_kode(TEXT) TO authenticated;


-- ============================================================
-- 21c. get_blok_rumah(kode) — struktur blok per perumahan
-- Sebelumnya daftar blok di-hardcode (HA/HB) di frontend sehingga
-- perumahan lain tidak bisa dipakai. Sekarang diturunkan dari tabel
-- houses milik tenant masing-masing.
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_blok_rumah(p_kode_undangan TEXT)
RETURNS TABLE(blok_rumah TEXT, no_rumah_min INT, no_rumah_max INT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT
    h.blok_rumah,
    MIN(NULLIF(REGEXP_REPLACE(h.no_rumah, '[^0-9]', '', 'g'), '')::INT),
    MAX(NULLIF(REGEXP_REPLACE(h.no_rumah, '[^0-9]', '', 'g'), '')::INT)
  FROM public.houses h
  JOIN public.perumahan p ON p.id = h.perumahan_id
  WHERE UPPER(TRIM(p.kode_undangan)) = UPPER(TRIM(p_kode_undangan))
  GROUP BY h.blok_rumah
  ORDER BY h.blok_rumah;
$$;

REVOKE ALL ON FUNCTION public.get_blok_rumah(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_blok_rumah(TEXT) TO anon;
GRANT EXECUTE ON FUNCTION public.get_blok_rumah(TEXT) TO authenticated;


-- ============================================================
-- 22. daftar_rumah — cari rumah di tenant pemanggil saja
-- ============================================================
CREATE OR REPLACE FUNCTION public.daftar_rumah(
  p_blok_rumah TEXT,
  p_no_rumah   TEXT,
  p_status_tinggal TEXT DEFAULT 'tetap'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_house   public.houses%ROWTYPE;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE user_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil tidak ditemukan untuk akun ini';
  END IF;

  SELECT * INTO v_house
  FROM public.houses
  WHERE perumahan_id = v_profile.perumahan_id
    AND blok_rumah = UPPER(p_blok_rumah)
    AND no_rumah   = p_no_rumah;

  IF FOUND THEN
    IF v_house.profile_id IS NOT NULL AND v_house.profile_id <> v_profile.id THEN
      RAISE EXCEPTION 'Rumah Blok %-% sudah ditempati warga lain', UPPER(p_blok_rumah), p_no_rumah;
    END IF;

    UPDATE public.houses
    SET profile_id      = v_profile.id,
        status_tinggal  = p_status_tinggal
    WHERE id = v_house.id;

    RETURN v_house.id;
  ELSE
    INSERT INTO public.houses (perumahan_id, blok_rumah, no_rumah, status_tinggal, profile_id)
    VALUES (v_profile.perumahan_id, UPPER(p_blok_rumah), p_no_rumah, p_status_tinggal, v_profile.id)
    RETURNING id INTO v_house.id;

    RETURN v_house.id;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.daftar_rumah(TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.daftar_rumah(TEXT, TEXT, TEXT) TO service_role;


-- ============================================================
-- 23. set_warga_docs — hanya untuk warga di tenant yang sama
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_warga_docs(
  p_profile_id UUID,
  p_ktp_path TEXT,
  p_kk_path TEXT
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target_tenant UUID;
BEGIN
  IF public.get_user_role() NOT IN ('sekretaris', 'ketua_rt') THEN
    RAISE EXCEPTION 'Unauthorized: hanya admin yang dapat mengubah dokumen warga';
  END IF;

  SELECT perumahan_id INTO v_target_tenant
  FROM public.profiles WHERE id = p_profile_id;

  IF v_target_tenant IS NULL OR NOT public.can_access_tenant(v_target_tenant) THEN
    RAISE EXCEPTION 'Warga tidak ditemukan pada perumahan ini';
  END IF;

  UPDATE public.profiles
  SET ktp_url = NULLIF(p_ktp_path, ''),
      kk_url  = NULLIF(p_kk_path, '')
  WHERE id = p_profile_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_warga_docs(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_warga_docs(UUID, TEXT, TEXT) TO authenticated;


-- ============================================================
-- 24. reset_app_data — hanya menghapus data tenant sendiri
-- ============================================================
CREATE OR REPLACE FUNCTION public.reset_app_data()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_perumahan UUID;
  v_ketua_uid UUID;
BEGIN
  IF public.get_user_role() <> 'ketua_rt' THEN
    RAISE EXCEPTION 'Hanya Ketua RT yang dapat melakukan reset data';
  END IF;

  v_perumahan := public.get_user_perumahan_id();

  SELECT user_id INTO v_ketua_uid
  FROM public.profiles
  WHERE perumahan_id = v_perumahan AND role = 'ketua_rt'
  LIMIT 1;

  IF v_ketua_uid IS NULL THEN
    RAISE EXCEPTION 'Akun Ketua RT tidak ditemukan';
  END IF;

  DELETE FROM public.announcements WHERE perumahan_id = v_perumahan;
  DELETE FROM public.cashflows     WHERE perumahan_id = v_perumahan;

  UPDATE public.houses SET profile_id = NULL WHERE perumahan_id = v_perumahan;

  -- Hapus akun auth warga LEBIH DULU: cascade ke profiles (lalu ke
  -- contributions, letters, threads, likes, komentar). Kalau profiles
  -- dihapus lebih dulu, subquery di bawah tidak menemukan user_id apa pun.
  DELETE FROM auth.users
  WHERE id IN (
    SELECT p.user_id FROM public.profiles p
    WHERE p.perumahan_id = v_perumahan AND p.role <> 'ketua_rt'
  )
  AND id <> v_ketua_uid;

  -- Sisa profil yang tidak punya akun auth (mis. dibuat manual).
  DELETE FROM public.profiles
  WHERE perumahan_id = v_perumahan AND role <> 'ketua_rt';

  DELETE FROM public.app_settings WHERE perumahan_id = v_perumahan;
END;
$$;

REVOKE ALL ON FUNCTION public.reset_app_data() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_app_data() TO authenticated;


-- ============================================================
-- 25. STORAGE — validasi tenant pada bucket privat
-- Path tetap memakai profile.id / user id sebagai folder pertama;
-- tenant diverifikasi lewat join ke profiles.
-- ============================================================
DROP POLICY IF EXISTS "payment-proofs: upload own" ON storage.objects;
CREATE POLICY "payment-proofs: upload own"
  ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'payment-proofs'
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.status_warga = 'aktif'
        AND p.id::text = (storage.foldername(name))[1]
    )
  );

DROP POLICY IF EXISTS "payment-proofs: read own" ON storage.objects;
CREATE POLICY "payment-proofs: read own"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'payment-proofs'
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.user_id = auth.uid()
          AND p.id::text = (storage.foldername(name))[1]
      )
      OR (
        public.get_user_role() IN ('bendahara', 'ketua_rt')
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.id::text = (storage.foldername(name))[1]
            AND public.can_access_tenant(p.perumahan_id)
        )
      )
    )
  );

DROP POLICY IF EXISTS "ktp-kk: read (sekretaris, ketua_rt)" ON storage.objects;
CREATE POLICY "ktp-kk: read (sekretaris, ketua_rt)"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'ktp-kk-docs'
    AND public.get_user_role() IN ('sekretaris', 'ketua_rt')
    AND EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.user_id::text = (storage.foldername(name))[1]
        AND public.can_access_tenant(p.perumahan_id)
    )
  );

DROP POLICY IF EXISTS "generated-pdfs: read" ON storage.objects;
CREATE POLICY "generated-pdfs: read"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'generated-pdfs'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR (
        public.get_user_role() IN ('sekretaris', 'ketua_rt')
        AND EXISTS (
          SELECT 1 FROM public.profiles p
          WHERE p.user_id::text = (storage.foldername(name))[1]
            AND public.can_access_tenant(p.perumahan_id)
        )
      )
    )
  );


-- ============================================================
-- C. CATAT RIWAYAT MIGRASI
-- Supaya `supabase db push` di kemudian hari tidak menjalankan
-- ulang migrasi 001-022 (yang bisa gagal karena sudah pernah jalan).
-- ============================================================
CREATE SCHEMA IF NOT EXISTS supabase_migrations;

CREATE TABLE IF NOT EXISTS supabase_migrations.schema_migrations (
  version        TEXT PRIMARY KEY,
  statements     TEXT[],
  name           TEXT,
  created_by     TEXT,
  idempotency_key TEXT UNIQUE,
  rollback       TEXT[]
);

ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS statements TEXT[];
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS name TEXT;
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS created_by TEXT;
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS idempotency_key TEXT;
ALTER TABLE supabase_migrations.schema_migrations ADD COLUMN IF NOT EXISTS rollback TEXT[];

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES
  ('001', 'initial_schema'),
  ('002', 'flyer_storage_policy'),
  ('003', 'add_warga_insert_policy'),
  ('004', 'threads'),
  ('005', 'thread_attachments'),
  ('006', 'daftar_rumah_function'),
  ('007', 'storage_buckets'),
  ('008', 'backfill_no_hp'),
  ('009', 'thread_likes_comments'),
  ('010', 'fix_payment_proofs_policy'),
  ('011', 'app_settings'),
  ('012', 'status_warga_pindah'),
  ('013', 'reset_app_data'),
  ('014', 'public_perumahan'),
  ('015', 'cashflow_warga_all'),
  ('016', 'fix_cashflow_rls'),
  ('017', 'manual_warga_kas'),
  ('018', 'seed_rumah_ha_hb'),
  ('019', 'fix_reset_app_data'),
  ('020', 'reseed_rumah_ha_hb'),
  ('021', 'reseed_fix_reset'),
  ('022', 'multi_tenant')
ON CONFLICT (version) DO NOTHING;


-- ============================================================
-- D. VERIFIKASI — kalau ada yang tidak beres, seluruh migrasi dibatalkan
-- ============================================================
DO $$
DECLARE
  t TEXT;
  v_n BIGINT;
  v_null TEXT := '';
  v_rls BOOLEAN;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'houses', 'contributions', 'cashflows', 'letters',
    'announcements', 'threads', 'thread_likes', 'thread_comments', 'app_settings'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'perumahan_id'
    ) THEN
      RAISE EXCEPTION 'Kolom perumahan_id tidak ada di tabel %', t;
    END IF;

    EXECUTE format('SELECT count(*) FROM public.%I WHERE perumahan_id IS NULL', t) INTO v_n;
    IF v_n > 0 THEN
      v_null := v_null || format('%s(%s) ', t, v_n);
    END IF;
  END LOOP;

  IF v_null <> '' THEN
    RAISE EXCEPTION 'Masih ada baris tanpa tenant: %', v_null;
  END IF;

  SELECT relrowsecurity INTO v_rls FROM pg_class WHERE oid = 'public.perumahan'::regclass;
  IF NOT v_rls THEN
    RAISE EXCEPTION 'RLS belum aktif pada tabel perumahan';
  END IF;

  SELECT count(*) INTO v_n FROM public.perumahan;
  IF v_n = 0 THEN
    RAISE EXCEPTION 'Tabel perumahan kosong';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'app_settings_pkey'
      AND pg_get_constraintdef(oid) LIKE '%perumahan_id%'
  ) THEN
    RAISE EXCEPTION 'Primary key app_settings belum menjadi (perumahan_id, key)';
  END IF;
END;
$$;

COMMIT;


-- ============================================================
-- E. HASIL — catat kode undangan ini!
-- ============================================================
SELECT
  p.slug,
  p.nama,
  p.kode_undangan,
  p.status_langganan,
  (SELECT count(*) FROM public.profiles      WHERE perumahan_id = p.id) AS jumlah_profil,
  (SELECT count(*) FROM public.houses        WHERE perumahan_id = p.id) AS jumlah_rumah,
  (SELECT count(*) FROM public.contributions WHERE perumahan_id = p.id) AS jumlah_iuran
FROM public.perumahan p
ORDER BY p.created_at;
