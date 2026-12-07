-- ============================================================
-- 029: Modul Super Admin (Kelola Multi-Tenant RT / Perumahan)
-- ------------------------------------------------------------
-- Menambah RPC khusus `super_admin` untuk:
--   1. Melihat seluruh perumahan/RT beserta statistik warga & rumah.
--   2. Menambah RT/perumahan baru + generate blok & nomor rumah sekaligus.
--   3. Menambah blok rumah baru ke RT yang sudah ada.
--   4. Mengubah nama, alamat, kode undangan, & status langganan.
--   5. Melihat pendaftar pada RT tertentu & mengangkat Ketua RT pertama.
-- ============================================================

-- 1. Daftar seluruh perumahan + statistik
CREATE OR REPLACE FUNCTION public.admin_list_perumahan()
RETURNS TABLE (
  id                UUID,
  slug              TEXT,
  nama              TEXT,
  alamat            TEXT,
  kode_undangan     TEXT,
  status_langganan  TEXT,
  created_at        TIMESTAMPTZ,
  total_warga       BIGINT,
  total_rumah       BIGINT,
  ketua_rt_nama     TEXT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengakses daftar seluruh perumahan';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.slug,
    r.nama,
    r.alamat,
    r.kode_undangan,
    r.status_langganan,
    r.created_at,
    (SELECT COUNT(*) FROM public.profiles p WHERE p.perumahan_id = r.id AND p.role <> 'super_admin') AS total_warga,
    (SELECT COUNT(*) FROM public.houses h WHERE h.perumahan_id = r.id) AS total_rumah,
    (
      SELECT p.nama_lengkap
      FROM public.profiles p
      WHERE p.perumahan_id = r.id AND p.role = 'ketua_rt' AND p.status_warga = 'aktif'
      ORDER BY p.created_at ASC
      LIMIT 1
    ) AS ketua_rt_nama
  FROM public.perumahan r
  ORDER BY r.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_perumahan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_perumahan() TO authenticated;

-- 2. Tambah RT / perumahan baru + generate blok rumah otomatis
--    p_bloks format: [{"blok": "A", "dari": 1, "sampai": 40}, ...]
CREATE OR REPLACE FUNCTION public.admin_create_perumahan(
  p_slug             TEXT,
  p_nama             TEXT,
  p_alamat           TEXT DEFAULT '',
  p_kode_undangan    TEXT DEFAULT '',
  p_status_langganan TEXT DEFAULT 'trial',
  p_bloks            JSONB DEFAULT '[]'::jsonb
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug   TEXT := LOWER(REGEXP_REPLACE(TRIM(COALESCE(p_slug, '')), '[^a-z0-9-]+', '-', 'g'));
  v_nama   TEXT := TRIM(COALESCE(p_nama, ''));
  v_kode   TEXT := UPPER(TRIM(COALESCE(p_kode_undangan, '')));
  v_status TEXT := LOWER(TRIM(COALESCE(p_status_langganan, 'trial')));
  v_id     UUID;
  v_item   JSONB;
  v_blok   TEXT;
  v_dari   INTEGER;
  v_sampai INTEGER;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat menambah RT/perumahan baru';
  END IF;

  IF LENGTH(v_slug) < 2 THEN
    RAISE EXCEPTION 'Slug minimal 2 karakter (huruf kecil, angka, tanda hubung)';
  END IF;
  IF LENGTH(v_nama) < 3 THEN
    RAISE EXCEPTION 'Nama RT/perumahan minimal 3 karakter';
  END IF;
  IF LENGTH(v_kode) < 4 THEN
    RAISE EXCEPTION 'Kode undangan minimal 4 karakter';
  END IF;
  IF v_status NOT IN ('trial', 'aktif', 'nonaktif') THEN
    v_status := 'trial';
  END IF;

  INSERT INTO public.perumahan (slug, nama, alamat, kode_undangan, status_langganan)
  VALUES (v_slug, v_nama, NULLIF(TRIM(COALESCE(p_alamat, '')), ''), v_kode, v_status)
  RETURNING id INTO v_id;

  -- Simpan juga ke app_settings agar kompatibel dengan halaman Konfigurasi
  INSERT INTO public.app_settings (perumahan_id, key, value)
  VALUES
    (v_id, 'nama_perumahan', v_nama),
    (v_id, 'alamat_perumahan', COALESCE(TRIM(p_alamat), ''))
  ON CONFLICT (perumahan_id, key) DO NOTHING;

  -- Generate blok rumah jika diisi
  IF jsonb_typeof(p_bloks) = 'array' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(p_bloks)
    LOOP
      v_blok   := UPPER(TRIM(COALESCE(v_item->>'blok', '')));
      v_dari   := COALESCE((v_item->>'dari')::INTEGER, 1);
      v_sampai := COALESCE((v_item->>'sampai')::INTEGER, 0);

      IF v_blok <> '' AND v_dari >= 1 AND v_sampai >= v_dari AND (v_sampai - v_dari) <= 500 THEN
        INSERT INTO public.houses (perumahan_id, blok_rumah, no_rumah, status_tinggal)
        SELECT v_id, v_blok, n::TEXT, 'tetap'
        FROM generate_series(v_dari, v_sampai) AS n
        ON CONFLICT (perumahan_id, blok_rumah, no_rumah) DO NOTHING;
      END IF;
    END LOOP;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_create_perumahan(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_create_perumahan(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated;

-- 3. Update info & status langganan perumahan
CREATE OR REPLACE FUNCTION public.admin_update_perumahan(
  p_perumahan_id     UUID,
  p_nama             TEXT,
  p_alamat           TEXT DEFAULT '',
  p_kode_undangan    TEXT DEFAULT '',
  p_status_langganan TEXT DEFAULT 'aktif'
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_kode TEXT := UPPER(TRIM(COALESCE(p_kode_undangan, '')));
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengubah data perumahan';
  END IF;
  IF LENGTH(v_kode) < 4 THEN
    RAISE EXCEPTION 'Kode undangan minimal 4 karakter';
  END IF;
  IF p_status_langganan NOT IN ('trial', 'aktif', 'nonaktif') THEN
    RAISE EXCEPTION 'Status langganan tidak valid';
  END IF;

  UPDATE public.perumahan
  SET
    nama = TRIM(p_nama),
    alamat = NULLIF(TRIM(COALESCE(p_alamat, '')), ''),
    kode_undangan = v_kode,
    status_langganan = p_status_langganan,
    updated_at = NOW()
  WHERE id = p_perumahan_id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_perumahan(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_perumahan(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 4. Tambah blok & rentang nomor rumah ke perumahan yang sudah ada
CREATE OR REPLACE FUNCTION public.admin_add_blok_rumah(
  p_perumahan_id UUID,
  p_blok         TEXT,
  p_dari         INTEGER,
  p_sampai       INTEGER
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_blok     TEXT := UPPER(TRIM(COALESCE(p_blok, '')));
  v_inserted INTEGER := 0;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat menambah blok rumah';
  END IF;
  IF v_blok = '' OR p_dari < 1 OR p_sampai < p_dari OR (p_sampai - p_dari) > 500 THEN
    RAISE EXCEPTION 'Rentang blok/nomor rumah tidak valid (maksimal 500 rumah sekali generate)';
  END IF;

  INSERT INTO public.houses (perumahan_id, blok_rumah, no_rumah, status_tinggal)
  SELECT p_perumahan_id, v_blok, n::TEXT, 'tetap'
  FROM generate_series(p_dari, p_sampai) AS n
  ON CONFLICT (perumahan_id, blok_rumah, no_rumah) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_add_blok_rumah(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_add_blok_rumah(UUID, TEXT, INTEGER, INTEGER) TO authenticated;

-- 5. Lihat daftar akun pendaftar/warga di suatu perumahan (untuk angkat Ketua RT)
CREATE OR REPLACE FUNCTION public.admin_list_tenant_users(p_perumahan_id UUID)
RETURNS TABLE (
  id            UUID,
  nama_lengkap  TEXT,
  no_hp         TEXT,
  role          TEXT,
  status_warga  TEXT,
  created_at    TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat melihat daftar akun tenant';
  END IF;

  RETURN QUERY
  SELECT p.id, p.nama_lengkap, p.no_hp, p.role, p.status_warga, p.created_at
  FROM public.profiles p
  WHERE p.perumahan_id = p_perumahan_id
    AND p.role <> 'super_admin'
  ORDER BY
    (p.role = 'ketua_rt') DESC,
    p.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_tenant_users(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_tenant_users(UUID) TO authenticated;

-- 6. Angkat user menjadi Ketua RT aktif pada perumahannya
CREATE OR REPLACE FUNCTION public.admin_promote_ketua_rt(p_profile_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat mengangkat Ketua RT';
  END IF;

  UPDATE public.profiles
  SET role = 'ketua_rt',
      status_warga = 'aktif',
      updated_at = NOW()
  WHERE id = p_profile_id
    AND role <> 'super_admin';
END;
$$;

REVOKE ALL ON FUNCTION public.admin_promote_ketua_rt(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_promote_ketua_rt(UUID) TO authenticated;
