-- ============================================================
-- 023: RW + IPL (Iuran Pengelolaan Lingkungan)
-- ------------------------------------------------------------
-- Menambah:
--   1. Tabel `perumahan_rw` — satu perumahan bisa punya banyak RW.
--   2. Kolom `houses.rw_id` dan `houses.tipe_rumah`.
--   3. Role `pengelola` — mengurus IPL lintas RW dalam satu perumahan.
--   4. `ipl_tarif`  — tarif per tipe rumah, punya masa berlaku.
--   5. `ipl_tagihan` — satu baris per rumah per bulan.
--   6. RPC `generate_ipl_tagihan(periode)`.
--
-- Tanpa denda keterlambatan: status 'terlambat' tidak menambah nominal.
-- IPL terpisah dari iuran RT (kas RT) — tabel dan alurnya sendiri.
-- ============================================================

-- ============================================================
-- 1. Role baru: pengelola
-- ============================================================
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('warga', 'bendahara', 'sekretaris', 'humas', 'ketua_rt', 'super_admin', 'pengelola'));


-- ============================================================
-- 2. Tabel RW
-- ============================================================
CREATE TABLE IF NOT EXISTS public.perumahan_rw (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  perumahan_id  UUID NOT NULL REFERENCES public.perumahan(id) ON DELETE CASCADE,
  kode          TEXT NOT NULL,          -- contoh: '01', '02'
  nama          TEXT,                   -- contoh: 'RW 01'
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (perumahan_id, kode)
);

DROP TRIGGER IF EXISTS perumahan_rw_updated_at ON public.perumahan_rw;
CREATE TRIGGER perumahan_rw_updated_at
  BEFORE UPDATE ON public.perumahan_rw
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_perumahan_rw_tenant ON public.perumahan_rw(perumahan_id);


-- ============================================================
-- 3. Kolom baru pada houses
-- ============================================================
ALTER TABLE public.houses
  ADD COLUMN IF NOT EXISTS rw_id UUID REFERENCES public.perumahan_rw(id) ON DELETE SET NULL;

ALTER TABLE public.houses
  ADD COLUMN IF NOT EXISTS tipe_rumah TEXT;   -- contoh: '36', '45', '60'

CREATE INDEX IF NOT EXISTS idx_houses_rw    ON public.houses(rw_id);
CREATE INDEX IF NOT EXISTS idx_houses_tipe  ON public.houses(tipe_rumah);


-- ============================================================
-- 4. Tabel tarif IPL
-- `tipe_rumah = '*'` berarti berlaku untuk semua tipe (fallback).
-- Tarif berlaku sejak `berlaku_dari`; riwayat tarif tetap tersimpan
-- sehingga tagihan lama tidak berubah saat tarif dinaikkan.
-- ============================================================
CREATE TABLE IF NOT EXISTS public.ipl_tarif (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  perumahan_id  UUID NOT NULL REFERENCES public.perumahan(id) ON DELETE CASCADE,
  tipe_rumah    TEXT NOT NULL DEFAULT '*',
  nominal       NUMERIC(12, 2) NOT NULL CHECK (nominal >= 0),
  berlaku_dari  DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by    UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (perumahan_id, tipe_rumah, berlaku_dari)
);

DROP TRIGGER IF EXISTS ipl_tarif_updated_at ON public.ipl_tarif;
CREATE TRIGGER ipl_tarif_updated_at
  BEFORE UPDATE ON public.ipl_tarif
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_ipl_tarif_tenant ON public.ipl_tarif(perumahan_id, tipe_rumah, berlaku_dari DESC);


-- ============================================================
-- 5. Tabel tagihan IPL
-- ============================================================
CREATE TABLE IF NOT EXISTS public.ipl_tagihan (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  perumahan_id  UUID NOT NULL REFERENCES public.perumahan(id) ON DELETE CASCADE,
  rw_id         UUID REFERENCES public.perumahan_rw(id) ON DELETE SET NULL,
  house_id      UUID NOT NULL REFERENCES public.houses(id) ON DELETE CASCADE,
  periode       TEXT NOT NULL CHECK (periode ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  tipe_rumah    TEXT NOT NULL DEFAULT '*',
  nominal       NUMERIC(12, 2) NOT NULL CHECK (nominal >= 0),
  jatuh_tempo   DATE NOT NULL,
  status        TEXT NOT NULL DEFAULT 'belum'
                  CHECK (status IN ('belum', 'menunggu', 'lunas', 'dibebaskan')),
  proof_url     TEXT,
  paid_at       TIMESTAMPTZ,
  verified_by   UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  catatan       TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (house_id, periode)
);

DROP TRIGGER IF EXISTS ipl_tagihan_updated_at ON public.ipl_tagihan;
CREATE TRIGGER ipl_tagihan_updated_at
  BEFORE UPDATE ON public.ipl_tagihan
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE INDEX IF NOT EXISTS idx_ipl_tagihan_tenant  ON public.ipl_tagihan(perumahan_id, periode);
CREATE INDEX IF NOT EXISTS idx_ipl_tagihan_status  ON public.ipl_tagihan(perumahan_id, status);
CREATE INDEX IF NOT EXISTS idx_ipl_tagihan_house   ON public.ipl_tagihan(house_id);
CREATE INDEX IF NOT EXISTS idx_ipl_tagihan_rw      ON public.ipl_tagihan(rw_id);


-- ============================================================
-- 6. Trigger pengisi tenant
-- ============================================================
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['perumahan_rw', 'ipl_tarif', 'ipl_tagihan']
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
-- 7. Helper functions
-- ============================================================

-- Siapa yang boleh mengelola IPL.
CREATE OR REPLACE FUNCTION public.is_pengelola_ipl()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.get_user_role() IN ('pengelola', 'ketua_rt', 'super_admin'), FALSE);
$$;

-- Apakah rumah ini milik user yang login.
CREATE OR REPLACE FUNCTION public.user_owns_house(p_house_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.houses h
    WHERE h.id = p_house_id
      AND h.profile_id = public.get_user_profile_id()
  );
$$;


-- ============================================================
-- 8. RLS — PERUMAHAN_RW
-- ============================================================
ALTER TABLE public.perumahan_rw ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "perumahan_rw: select (aktif)" ON public.perumahan_rw;
CREATE POLICY "perumahan_rw: select (aktif)"
  ON public.perumahan_rw FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND (public.get_user_is_aktif() OR public.is_pengelola_ipl())
  );

DROP POLICY IF EXISTS "perumahan_rw: insert (pengelola)" ON public.perumahan_rw;
CREATE POLICY "perumahan_rw: insert (pengelola)"
  ON public.perumahan_rw FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );

DROP POLICY IF EXISTS "perumahan_rw: update (pengelola)" ON public.perumahan_rw;
CREATE POLICY "perumahan_rw: update (pengelola)"
  ON public.perumahan_rw FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );

DROP POLICY IF EXISTS "perumahan_rw: delete (pengelola)" ON public.perumahan_rw;
CREATE POLICY "perumahan_rw: delete (pengelola)"
  ON public.perumahan_rw FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );


-- ============================================================
-- 9. RLS — IPL_TARIF
-- ============================================================
ALTER TABLE public.ipl_tarif ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ipl_tarif: select (aktif)" ON public.ipl_tarif;
CREATE POLICY "ipl_tarif: select (aktif)"
  ON public.ipl_tarif FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND (public.get_user_is_aktif() OR public.is_pengelola_ipl())
  );

DROP POLICY IF EXISTS "ipl_tarif: insert (pengelola)" ON public.ipl_tarif;
CREATE POLICY "ipl_tarif: insert (pengelola)"
  ON public.ipl_tarif FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );

DROP POLICY IF EXISTS "ipl_tarif: update (pengelola)" ON public.ipl_tarif;
CREATE POLICY "ipl_tarif: update (pengelola)"
  ON public.ipl_tarif FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );

DROP POLICY IF EXISTS "ipl_tarif: delete (pengelola)" ON public.ipl_tarif;
CREATE POLICY "ipl_tarif: delete (pengelola)"
  ON public.ipl_tarif FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );


-- ============================================================
-- 10. RLS — IPL_TAGIHAN
-- ============================================================
ALTER TABLE public.ipl_tagihan ENABLE ROW LEVEL SECURITY;

-- Pengelola & ketua RT melihat seluruh tagihan perumahan.
DROP POLICY IF EXISTS "ipl_tagihan: select all (pengelola)" ON public.ipl_tagihan;
CREATE POLICY "ipl_tagihan: select all (pengelola)"
  ON public.ipl_tagihan FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('pengelola', 'ketua_rt', 'super_admin')
  );

-- Warga hanya melihat tagihan rumahnya sendiri.
DROP POLICY IF EXISTS "ipl_tagihan: select own house" ON public.ipl_tagihan;
CREATE POLICY "ipl_tagihan: select own house"
  ON public.ipl_tagihan FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.user_owns_house(house_id)
  );

DROP POLICY IF EXISTS "ipl_tagihan: insert (pengelola)" ON public.ipl_tagihan;
CREATE POLICY "ipl_tagihan: insert (pengelola)"
  ON public.ipl_tagihan FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );

-- Pengelola boleh mengubah tagihan apa pun (verifikasi / bebaskan).
DROP POLICY IF EXISTS "ipl_tagihan: update (pengelola)" ON public.ipl_tagihan;
CREATE POLICY "ipl_tagihan: update (pengelola)"
  ON public.ipl_tagihan FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );

-- Warga hanya boleh mengunggah bukti untuk rumahnya sendiri, dan
-- status wajib tetap di 'belum'/'menunggu' (tidak bisa melunaskan diri).
DROP POLICY IF EXISTS "ipl_tagihan: update own proof" ON public.ipl_tagihan;
CREATE POLICY "ipl_tagihan: update own proof"
  ON public.ipl_tagihan FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.user_owns_house(house_id)
    AND status IN ('belum', 'menunggu')
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.user_owns_house(house_id)
    AND status IN ('belum', 'menunggu')
  );

DROP POLICY IF EXISTS "ipl_tagihan: delete (pengelola)" ON public.ipl_tagihan;
CREATE POLICY "ipl_tagihan: delete (pengelola)"
  ON public.ipl_tagihan FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );


-- ============================================================
-- 11. Akses pengelola ke houses & profiles
-- Pengelola perlu melihat seluruh rumah (untuk menagih) dan nama
-- pemiliknya, tanpa harus menjadi sekretaris.
-- ============================================================
DROP POLICY IF EXISTS "houses: select all (pengelola)" ON public.houses;
CREATE POLICY "houses: select all (pengelola)"
  ON public.houses FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );

DROP POLICY IF EXISTS "houses: update (pengelola)" ON public.houses;
CREATE POLICY "houses: update (pengelola)"
  ON public.houses FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
  );

DROP POLICY IF EXISTS "profiles: select aktif (pengelola)" ON public.profiles;
CREATE POLICY "profiles: select aktif (pengelola)"
  ON public.profiles FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.is_pengelola_ipl()
    AND status_warga = 'aktif'
  );


-- ============================================================
-- 12. RPC: generate tagihan IPL untuk satu periode
-- ------------------------------------------------------------
-- Idempotent: tagihan yang sudah ada (termasuk yang sudah lunas)
-- tidak akan tertimpa. Aman diklik berkali-kali.
-- ============================================================
CREATE OR REPLACE FUNCTION public.generate_ipl_tagihan(p_periode TEXT)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_perumahan   UUID;
  v_start       DATE;
  v_jatuh_tempo DATE;
  v_inserted    INTEGER;
BEGIN
  IF NOT public.is_pengelola_ipl() THEN
    RAISE EXCEPTION 'Hanya pengelola yang dapat membuat tagihan IPL';
  END IF;

  IF p_periode !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
    RAISE EXCEPTION 'Format periode harus YYYY-MM, contoh 2026-11';
  END IF;

  v_perumahan   := public.get_user_perumahan_id();
  v_start       := (p_periode || '-01')::DATE;
  v_jatuh_tempo := v_start + INTERVAL '9 days';   -- jatuh tempo tanggal 10

  INSERT INTO public.ipl_tagihan (
    perumahan_id, rw_id, house_id, periode, tipe_rumah, nominal, jatuh_tempo
  )
  SELECT
    v_perumahan,
    h.rw_id,
    h.id,
    p_periode,
    COALESCE(NULLIF(h.tipe_rumah, ''), '*'),
    t.nominal,
    v_jatuh_tempo
  FROM public.houses h
  JOIN LATERAL (
    SELECT it.nominal
    FROM public.ipl_tarif it
    WHERE it.perumahan_id = v_perumahan
      AND it.tipe_rumah IN (COALESCE(NULLIF(h.tipe_rumah, ''), '*'), '*')
      AND it.berlaku_dari <= v_start
    ORDER BY
      (it.tipe_rumah = COALESCE(NULLIF(h.tipe_rumah, ''), '*')) DESC,
      it.berlaku_dari DESC
    LIMIT 1
  ) t ON TRUE
  WHERE h.perumahan_id = v_perumahan
  ON CONFLICT (house_id, periode) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.generate_ipl_tagihan(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.generate_ipl_tagihan(TEXT) TO authenticated;


-- ============================================================
-- 13. RPC: tandai lunas / bebaskan (sekali klik, tercatat siapa)
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_status_ipl(
  p_tagihan_id UUID,
  p_status     TEXT,
  p_catatan    TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tenant UUID;
BEGIN
  IF NOT public.is_pengelola_ipl() THEN
    RAISE EXCEPTION 'Hanya pengelola yang dapat mengubah status tagihan';
  END IF;

  IF p_status NOT IN ('belum', 'menunggu', 'lunas', 'dibebaskan') THEN
    RAISE EXCEPTION 'Status tidak dikenal: %', p_status;
  END IF;

  SELECT perumahan_id INTO v_tenant FROM public.ipl_tagihan WHERE id = p_tagihan_id;
  IF v_tenant IS NULL OR NOT public.can_access_tenant(v_tenant) THEN
    RAISE EXCEPTION 'Tagihan tidak ditemukan pada perumahan ini';
  END IF;

  UPDATE public.ipl_tagihan
  SET status      = p_status,
      catatan     = COALESCE(p_catatan, catatan),
      paid_at     = CASE WHEN p_status = 'lunas' THEN COALESCE(paid_at, NOW()) ELSE NULL END,
      verified_by = CASE WHEN p_status = 'lunas' THEN public.get_user_profile_id() ELSE NULL END
  WHERE id = p_tagihan_id;
END;
$$;

REVOKE ALL ON FUNCTION public.set_status_ipl(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_status_ipl(UUID, TEXT, TEXT) TO authenticated;
