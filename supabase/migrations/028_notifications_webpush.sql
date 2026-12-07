-- ============================================================
-- 028: Notifikasi In-App (Realtime), Web Push Subscriptions
--      & Pengaturan Kode Undangan Perumahan
-- ============================================================

-- 1. Tabel notifikasi in-app (riwayat + realtime bell)
CREATE TABLE IF NOT EXISTS public.notifications (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  perumahan_id         UUID NOT NULL REFERENCES public.perumahan(id) ON DELETE CASCADE,
  recipient_profile_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title                TEXT NOT NULL,
  body                 TEXT NOT NULL,
  url                  TEXT NOT NULL DEFAULT '/',
  type                 TEXT NOT NULL DEFAULT 'info',
  is_read              BOOLEAN NOT NULL DEFAULT FALSE,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON public.notifications(recipient_profile_id, is_read, created_at DESC);

DROP TRIGGER IF EXISTS set_perumahan_id ON public.notifications;
CREATE TRIGGER set_perumahan_id
  BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.set_perumahan_id();

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notifications: select own" ON public.notifications;
CREATE POLICY "notifications: select own"
  ON public.notifications FOR SELECT
  USING (
    public.can_access_tenant(perumahan_id)
    AND recipient_profile_id = public.get_user_profile_id()
  );

DROP POLICY IF EXISTS "notifications: update own" ON public.notifications;
CREATE POLICY "notifications: update own"
  ON public.notifications FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND recipient_profile_id = public.get_user_profile_id()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND recipient_profile_id = public.get_user_profile_id()
  );

-- User aktif dalam tenant yang sama bisa mengirim notifikasi (mis. warga → pengurus / pengurus → warga)
DROP POLICY IF EXISTS "notifications: insert tenant" ON public.notifications;
CREATE POLICY "notifications: insert tenant"
  ON public.notifications FOR INSERT
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_is_aktif()
  );

-- 2. Tabel langganan Web Push (per perangkat user)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  perumahan_id UUID NOT NULL REFERENCES public.perumahan(id) ON DELETE CASCADE,
  profile_id   UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint     TEXT NOT NULL,
  p256dh       TEXT NOT NULL,
  auth         TEXT NOT NULL,
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, endpoint)
);

CREATE INDEX IF NOT EXISTS idx_push_subs_profile ON public.push_subscriptions(profile_id);

DROP TRIGGER IF EXISTS set_perumahan_id ON public.push_subscriptions;
CREATE TRIGGER set_perumahan_id
  BEFORE INSERT ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.set_perumahan_id();

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions: manage own" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions: manage own"
  ON public.push_subscriptions FOR ALL
  USING (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND profile_id = public.get_user_profile_id()
  );

-- 3. RPC aman untuk membuat notifikasi in-app lintas role dalam 1 perumahan
--    (Fallback langsung jika Edge Function send-push belum di-deploy)
CREATE OR REPLACE FUNCTION public.dispatch_in_app_notification(
  p_title          TEXT,
  p_body           TEXT,
  p_url            TEXT DEFAULT '/',
  p_type           TEXT DEFAULT 'info',
  p_roles          TEXT[] DEFAULT NULL,
  p_profile_ids    UUID[] DEFAULT NULL,
  p_all_warga      BOOLEAN DEFAULT FALSE
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_perumahan UUID := public.get_user_perumahan_id();
  v_sender    UUID := public.get_user_profile_id();
  v_count     INTEGER := 0;
BEGIN
  IF v_perumahan IS NULL OR NOT public.get_user_is_aktif() THEN
    RETURN 0;
  END IF;

  INSERT INTO public.notifications (
    perumahan_id, recipient_profile_id, title, body, url, type
  )
  SELECT DISTINCT
    v_perumahan,
    p.id,
    p_title,
    p_body,
    COALESCE(NULLIF(p_url, ''), '/'),
    COALESCE(NULLIF(p_type, ''), 'info')
  FROM public.profiles p
  WHERE p.perumahan_id = v_perumahan
    AND p.status_warga = 'aktif'
    AND p.id <> v_sender
    AND (
      p_all_warga = TRUE
      OR (p_roles IS NOT NULL AND p.role = ANY(p_roles))
      OR (p_profile_ids IS NOT NULL AND p.id = ANY(p_profile_ids))
    );

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.dispatch_in_app_notification(TEXT, TEXT, TEXT, TEXT, TEXT[], UUID[], BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.dispatch_in_app_notification(TEXT, TEXT, TEXT, TEXT, TEXT[], UUID[], BOOLEAN) TO authenticated;

-- 4. RPC untuk melihat & mengubah kode undangan perumahan (Ketua RT / Sekretaris / Bendahara)
CREATE OR REPLACE FUNCTION public.get_my_perumahan_invite()
RETURNS TABLE (slug TEXT, nama TEXT, kode_undangan TEXT)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.slug, r.nama, r.kode_undangan
  FROM public.perumahan r
  WHERE r.id = public.get_user_perumahan_id()
    AND public.get_user_role() IN ('ketua_rt', 'ketua_rw', 'sekretaris', 'bendahara', 'humas', 'super_admin')
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.get_my_perumahan_invite() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_perumahan_invite() TO authenticated;

CREATE OR REPLACE FUNCTION public.update_my_kode_undangan(p_kode TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := UPPER(TRIM(COALESCE(p_kode, '')));
  v_tenant UUID := public.get_user_perumahan_id();
BEGIN
  IF public.get_user_role() NOT IN ('ketua_rt', 'sekretaris', 'bendahara', 'super_admin') THEN
    RAISE EXCEPTION 'Hanya pengurus yang dapat mengubah kode undangan';
  END IF;

  IF LENGTH(v_clean) < 4 THEN
    RAISE EXCEPTION 'Kode undangan minimal 4 karakter';
  END IF;

  UPDATE public.perumahan
  SET kode_undangan = v_clean,
      updated_at = NOW()
  WHERE id = v_tenant;

  RETURN v_clean;
END;
$$;

REVOKE ALL ON FUNCTION public.update_my_kode_undangan(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.update_my_kode_undangan(TEXT) TO authenticated;

-- 5. Aktifkan Realtime pada tabel notifications (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
  END IF;
END;
$$;
