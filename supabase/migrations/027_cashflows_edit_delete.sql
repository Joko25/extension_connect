-- ============================================================
-- 027: Izin Edit & Hapus Transaksi Kas (Bendahara & Ketua RT)
-- ------------------------------------------------------------
-- Menambah policy UPDATE dan memperluas policy DELETE pada
-- `public.cashflows` agar Bendahara dan Ketua RT dapat
-- mengoreksi atau menghapus transaksi pemasukan/pengeluaran
-- dalam perumahannya sendiri.
-- ============================================================

DROP POLICY IF EXISTS "cashflows: update (bendahara, ketua_rt)" ON public.cashflows;
CREATE POLICY "cashflows: update (bendahara, ketua_rt)"
  ON public.cashflows FOR UPDATE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  )
  WITH CHECK (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  );

DROP POLICY IF EXISTS "cashflows: delete (ketua_rt)" ON public.cashflows;
DROP POLICY IF EXISTS "cashflows: delete (bendahara, ketua_rt)" ON public.cashflows;
CREATE POLICY "cashflows: delete (bendahara, ketua_rt)"
  ON public.cashflows FOR DELETE
  USING (
    public.can_access_tenant(perumahan_id)
    AND public.get_user_role() IN ('bendahara', 'ketua_rt')
  );
