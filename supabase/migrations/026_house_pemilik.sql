-- ============================================================
-- 026: Data Pemilik Rumah (untuk rumah berstatus kontrak)
-- ------------------------------------------------------------
-- Menambah kolom opsional `nama_pemilik` dan `no_hp_pemilik`
-- pada tabel `houses` agar saat rumah ditempati penyewa
-- (`status_tinggal = 'kontrak'`), pengurus tetap menyimpan
-- data kontak pemilik rumah aslinya.
--
-- Catatan: 1 orang (`profile_id`) sudah bisa memiliki/menempati
-- beberapa baris `houses` sekaligus karena `profile_id` tidak UNIQUE.
-- ============================================================

ALTER TABLE public.houses
  ADD COLUMN IF NOT EXISTS nama_pemilik TEXT,
  ADD COLUMN IF NOT EXISTS no_hp_pemilik TEXT;
