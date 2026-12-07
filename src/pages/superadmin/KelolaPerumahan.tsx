import { useMemo, useState } from 'react'
import {
  Building2,
  Plus,
  Search,
  Copy,
  Link2,
  Users,
  Home,
  ShieldCheck,
  Pencil,
  Loader2,
  Trash2,
  Crown,
} from 'lucide-react'
import { toast } from '@/hooks/useToast'
import {
  useSuperAdminPerumahanList,
  useCreatePerumahan,
  useUpdatePerumahan,
  useAddBlokRumah,
  useTenantUsers,
  usePromoteKetuaRt,
  type BlokRangeInput,
  type TenantSummary,
} from '@/hooks/useSuperAdmin'
import type { StatusLangganan } from '@/types/database.types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const STATUS_STYLE: Record<StatusLangganan, { label: string; class: string }> = {
  aktif: { label: 'Aktif', class: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  trial: { label: 'Trial', class: 'bg-amber-50 text-amber-700 border-amber-200' },
  nonaktif: { label: 'Non-Aktif', class: 'bg-red-50 text-red-700 border-red-200' },
}

function toSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
}

function toKode(text: string): string {
  const clean = text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)
  return clean.length >= 4 ? `${clean}26` : `${clean}RT26`
}

// ─── Modal Tambah RT / Perumahan Baru ────────────────────────────────────────

function ModalTambahPerumahan({ open, onClose }: { open: boolean; onClose: () => void }) {
  const createMutation = useCreatePerumahan()
  const [nama, setNama] = useState('')
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [alamat, setAlamat] = useState('')
  const [kodeUndangan, setKodeUndangan] = useState('')
  const [kodeTouched, setKodeTouched] = useState(false)
  const [status, setStatus] = useState<StatusLangganan>('trial')
  const [bloks, setBloks] = useState<BlokRangeInput[]>([
    { blok: 'A', dari: 1, sampai: 20 },
  ])

  function handleNamaChange(val: string) {
    setNama(val)
    if (!slugTouched) setSlug(toSlug(val))
    if (!kodeTouched) setKodeUndangan(toKode(val))
  }

  function updateBlok(idx: number, patch: Partial<BlokRangeInput>) {
    setBloks((prev) => prev.map((b, i) => (i === idx ? { ...b, ...patch } : b)))
  }

  function addBlokRow() {
    setBloks((prev) => [...prev, { blok: '', dari: 1, sampai: 20 }])
  }

  function removeBlokRow(idx: number) {
    setBloks((prev) => prev.filter((_, i) => i !== idx))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const validBloks = bloks.filter((b) => b.blok.trim() !== '' && b.sampai >= b.dari)
    try {
      await createMutation.mutateAsync({
        nama: nama.trim(),
        slug: slug.trim(),
        alamat: alamat.trim(),
        kodeUndangan: kodeUndangan.trim().toUpperCase(),
        statusLangganan: status,
        bloks: validBloks.map((b) => ({
          blok: b.blok.trim().toUpperCase(),
          dari: Number(b.dari),
          sampai: Number(b.sampai),
        })),
      })
      toast({
        title: 'RT / Perumahan baru berhasil dibuat!',
        description: `Kode undangan: ${kodeUndangan.trim().toUpperCase()}. Bagikan link daftar ke Ketua RT baru.`,
      })
      setNama('')
      setSlug('')
      setSlugTouched(false)
      setAlamat('')
      setKodeUndangan('')
      setKodeTouched(false)
      setStatus('trial')
      setBloks([{ blok: 'A', dari: 1, sampai: 20 }])
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal menambah RT / Perumahan',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Tambah RT / Perumahan Baru</DialogTitle>
          <DialogDescription className="text-slate-500">
            Buat tenant baru beserta struktur blok rumahnya secara otomatis.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-1">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Nama RT / Perumahan *</Label>
              <Input
                value={nama}
                onChange={(e) => handleNamaChange(e.target.value)}
                placeholder="Contoh: RT 02 RW 12 Flowerville"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Slug URL *</Label>
              <Input
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true)
                  setSlug(e.target.value)
                }}
                placeholder="rt02-flowerville"
                className="font-mono text-sm"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Alamat Lengkap</Label>
            <Input
              value={alamat}
              onChange={(e) => setAlamat(e.target.value)}
              placeholder="Desa Ragemanunggal, Kec. Setu, Kab. Bekasi"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Kode Undangan *</Label>
              <Input
                value={kodeUndangan}
                onChange={(e) => {
                  setKodeTouched(true)
                  setKodeUndangan(e.target.value.toUpperCase())
                }}
                placeholder="RT02FLOWER"
                className="font-mono font-bold uppercase"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Status Langganan</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as StatusLangganan)}>
                <SelectTrigger className="bg-white border-slate-300">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="trial">Trial</SelectItem>
                  <SelectItem value="aktif">Aktif</SelectItem>
                  <SelectItem value="nonaktif">Non-Aktif</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Generator Blok Rumah */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-900">Struktur Blok &amp; Nomor Rumah (Opsional)</p>
                <p className="text-[11px] text-slate-500">Otomatis mengisi dropdown blok saat warga mendaftar.</p>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={addBlokRow} className="h-7 text-xs">
                <Plus className="w-3.5 h-3.5 mr-1" /> Blok
              </Button>
            </div>

            {bloks.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-4">
                  <Input
                    value={row.blok}
                    onChange={(e) => updateBlok(idx, { blok: e.target.value.toUpperCase() })}
                    placeholder="Blok (mis. HC)"
                    className="bg-white h-8 text-xs font-semibold uppercase"
                  />
                </div>
                <div className="col-span-3">
                  <Input
                    type="number"
                    min={1}
                    value={row.dari}
                    onChange={(e) => updateBlok(idx, { dari: Number(e.target.value) })}
                    placeholder="Dari"
                    className="bg-white h-8 text-xs"
                  />
                </div>
                <div className="col-span-1 text-center text-xs text-slate-400">s/d</div>
                <div className="col-span-3">
                  <Input
                    type="number"
                    min={1}
                    value={row.sampai}
                    onChange={(e) => updateBlok(idx, { sampai: Number(e.target.value) })}
                    placeholder="Sampai"
                    className="bg-white h-8 text-xs"
                  />
                </div>
                <div className="col-span-1 text-right">
                  <button
                    type="button"
                    onClick={() => removeBlokRow(idx)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    title="Hapus baris"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button
              type="submit"
              disabled={createMutation.isPending}
              className="bg-blue-600 hover:bg-blue-500 text-white"
            >
              {createMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Membuat...
                </>
              ) : (
                'Simpan RT / Perumahan'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── Modal Edit Tenant ───────────────────────────────────────────────────────

function ModalEditPerumahan({
  tenant,
  onClose,
}: {
  tenant: TenantSummary | null
  onClose: () => void
}) {
  const updateMutation = useUpdatePerumahan()
  const [nama, setNama] = useState(tenant?.nama ?? '')
  const [alamat, setAlamat] = useState(tenant?.alamat ?? '')
  const [kode, setKode] = useState(tenant?.kode_undangan ?? '')
  const [status, setStatus] = useState<StatusLangganan>(tenant?.status_langganan ?? 'aktif')

  // Sync saat tenant berubah
  useMemo(() => {
    if (tenant) {
      setNama(tenant.nama)
      setAlamat(tenant.alamat ?? '')
      setKode(tenant.kode_undangan)
      setStatus(tenant.status_langganan)
    }
  }, [tenant])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (!tenant) return
    try {
      await updateMutation.mutateAsync({
        perumahanId: tenant.id,
        nama,
        alamat,
        kodeUndangan: kode,
        statusLangganan: status,
      })
      toast({ title: 'Data RT / Perumahan diperbarui' })
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal memperbarui',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={!!tenant} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-md">
        <DialogHeader>
          <DialogTitle>Edit RT / Perumahan</DialogTitle>
          <DialogDescription className="text-slate-500">Slug: {tenant?.slug}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-3.5 py-1">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Nama RT / Perumahan</Label>
            <Input value={nama} onChange={(e) => setNama(e.target.value)} required />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Alamat</Label>
            <Input value={alamat} onChange={(e) => setAlamat(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Kode Undangan</Label>
              <Input
                value={kode}
                onChange={(e) => setKode(e.target.value.toUpperCase())}
                className="font-mono font-bold uppercase"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Status Langganan</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as StatusLangganan)}>
                <SelectTrigger className="bg-white border-slate-300">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="trial">Trial</SelectItem>
                  <SelectItem value="aktif">Aktif</SelectItem>
                  <SelectItem value="nonaktif">Non-Aktif</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
            <Button type="submit" disabled={updateMutation.isPending} className="bg-blue-600 hover:bg-blue-500 text-white">
              {updateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Simpan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── Modal Tambah Blok Rumah ─────────────────────────────────────────────────

function ModalTambahBlok({
  tenant,
  onClose,
}: {
  tenant: TenantSummary | null
  onClose: () => void
}) {
  const addBlok = useAddBlokRumah()
  const [blok, setBlok] = useState('')
  const [dari, setDari] = useState(1)
  const [sampai, setSampai] = useState(20)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!tenant) return
    try {
      const count = await addBlok.mutateAsync({
        perumahanId: tenant.id,
        blok: blok.trim().toUpperCase(),
        dari,
        sampai,
      })
      toast({
        title: `${count} rumah baru ditambahkan`,
        description: `Blok ${blok.trim().toUpperCase()} No. ${dari}–${sampai} pada ${tenant.nama}.`,
      })
      setBlok('')
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal menambah blok',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={!!tenant} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-sm">
        <DialogHeader>
          <DialogTitle>Tambah Blok Rumah</DialogTitle>
          <DialogDescription className="text-slate-500">{tenant?.nama}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-3.5 py-1">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Nama Blok *</Label>
            <Input
              value={blok}
              onChange={(e) => setBlok(e.target.value.toUpperCase())}
              placeholder="Contoh: HC atau A"
              className="uppercase font-semibold"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Dari Nomor</Label>
              <Input type="number" min={1} value={dari} onChange={(e) => setDari(Number(e.target.value))} required />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Sampai Nomor</Label>
              <Input type="number" min={1} value={sampai} onChange={(e) => setSampai(Number(e.target.value))} required />
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
            <Button type="submit" disabled={addBlok.isPending} className="bg-blue-600 hover:bg-blue-500 text-white">
              {addBlok.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Generate Rumah'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── Modal Angkat Ketua RT ───────────────────────────────────────────────────

function ModalAngkatKetuaRt({
  tenant,
  onClose,
}: {
  tenant: TenantSummary | null
  onClose: () => void
}) {
  const { data: users = [], isLoading } = useTenantUsers(tenant?.id ?? null)
  const promote = usePromoteKetuaRt()

  async function handlePromote(userId: string, nama: string) {
    try {
      await promote.mutateAsync(userId)
      toast({
        title: 'Ketua RT ditetapkan!',
        description: `${nama} kini aktif sebagai Ketua RT pada ${tenant?.nama}.`,
      })
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal mengangkat Ketua RT',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={!!tenant} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-md max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Angkat Ketua RT — {tenant?.nama}</DialogTitle>
          <DialogDescription className="text-slate-500">
            Minta calon Ketua RT mendaftar lewat link undangan, lalu pilih namanya di bawah ini.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-2">
          {isLoading ? (
            <Skeleton className="h-14 w-full bg-slate-100" />
          ) : users.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
              Belum ada pendaftar di RT ini. Salin &amp; kirimkan link daftar ke calon Ketua RT terlebih dahulu.
            </div>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 truncate">{u.nama_lengkap}</p>
                  <p className="text-xs text-slate-500">
                    {u.no_hp || '—'} · Role: <strong>{u.role}</strong> · Status: {u.status_warga}
                  </p>
                </div>
                {u.role === 'ketua_rt' && u.status_warga === 'aktif' ? (
                  <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-full shrink-0">
                    Ketua RT
                  </span>
                ) : (
                  <Button
                    size="sm"
                    disabled={promote.isPending}
                    onClick={() => handlePromote(u.id, u.nama_lengkap)}
                    className="bg-amber-600 hover:bg-amber-500 text-white h-8 text-xs shrink-0"
                  >
                    <Crown className="w-3.5 h-3.5 mr-1" />
                    Jadikan Ketua RT
                  </Button>
                )}
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function KelolaPerumahan() {
  const { data: tenants = [], isLoading, error } = useSuperAdminPerumahanList()
  const [search, setSearch] = useState('')
  const [openCreate, setOpenCreate] = useState(false)
  const [editTarget, setEditTarget] = useState<TenantSummary | null>(null)
  const [blokTarget, setBlokTarget] = useState<TenantSummary | null>(null)
  const [ketuaTarget, setKetuaTarget] = useState<TenantSummary | null>(null)

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return tenants
    return tenants.filter((t) =>
      [t.nama, t.slug, t.kode_undangan, t.alamat ?? ''].join(' ').toLowerCase().includes(q)
    )
  }, [tenants, search])

  const stats = useMemo(() => ({
    total: tenants.length,
    aktif: tenants.filter((t) => t.status_langganan === 'aktif').length,
    trial: tenants.filter((t) => t.status_langganan === 'trial').length,
    nonaktif: tenants.filter((t) => t.status_langganan === 'nonaktif').length,
  }), [tenants])

  function copyText(text: string, label: string) {
    navigator.clipboard.writeText(text)
    toast({ title: `${label} disalin`, description: text })
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 sm:py-5">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-slate-900 rounded-lg flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">Super Admin · Kelola RT &amp; Perumahan</h1>
              <p className="text-slate-500 text-xs sm:text-sm">
                Tambah RT/perumahan baru, generate blok rumah, atur langganan, &amp; angkat Ketua RT pertama
              </p>
            </div>
          </div>

          <Button onClick={() => setOpenCreate(true)} className="bg-blue-600 hover:bg-blue-500 text-white">
            <Plus className="w-4 h-4 mr-2" />
            Tambah RT / Perumahan
          </Button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Stat Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Total RT / Perumahan</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
            <p className="text-xs text-emerald-700">Aktif</p>
            <p className="text-2xl font-bold text-emerald-800 mt-1">{stats.aktif}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <p className="text-xs text-amber-700">Trial</p>
            <p className="text-2xl font-bold text-amber-800 mt-1">{stats.trial}</p>
          </div>
          <div className="rounded-xl border border-red-200 bg-red-50/60 p-4">
            <p className="text-xs text-red-700">Non-Aktif</p>
            <p className="text-2xl font-bold text-red-800 mt-1">{stats.nonaktif}</p>
          </div>
        </div>

        {/* Search */}
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama RT, slug, atau kode undangan..."
            className="pl-9 bg-white border-slate-200"
          />
        </div>

        {/* List */}
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-32 w-full rounded-2xl bg-white border border-slate-200" />
            ))}
          </div>
        ) : error ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
            Gagal memuat data perumahan: {error.message}. Pastikan migrasi SQL <code>029_super_admin_module.sql</code> sudah dijalankan.
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-400 text-sm">
            Belum ada RT / perumahan ditemukan.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filtered.map((t) => {
              const st = STATUS_STYLE[t.status_langganan] ?? STATUS_STYLE.trial
              const inviteParams = new URLSearchParams()
              if (t.slug !== 'default') inviteParams.set('p', t.slug)
              inviteParams.set('kode', t.kode_undangan)
              const inviteLink = `${window.location.origin}/daftar?${inviteParams.toString()}`

              return (
                <div key={t.id} className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Building2 className="w-4 h-4 text-blue-600 shrink-0" />
                        <h3 className="text-base font-bold text-slate-900 truncate">{t.nama}</h3>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${st.class}`}>
                          {st.label}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">{t.alamat || 'Alamat belum diisi'}</p>
                      <p className="text-[11px] text-slate-400 font-mono mt-0.5">slug: {t.slug}</p>
                    </div>
                  </div>

                  {/* Info statistik & kode */}
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                      <span className="text-slate-500 flex items-center gap-1"><Users className="w-3 h-3" /> Warga</span>
                      <p className="font-bold text-slate-900 text-sm mt-0.5">{t.total_warga}</p>
                    </div>
                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
                      <span className="text-slate-500 flex items-center gap-1"><Home className="w-3 h-3" /> Rumah</span>
                      <p className="font-bold text-slate-900 text-sm mt-0.5">{t.total_rumah}</p>
                    </div>
                    <div className="rounded-lg bg-blue-50 border border-blue-200 px-3 py-2">
                      <span className="text-blue-700">Kode Daftar</span>
                      <p className="font-mono font-bold text-blue-900 text-sm mt-0.5 truncate">{t.kode_undangan}</p>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">
                    Ketua RT aktif:{' '}
                    <strong className={t.ketua_rt_nama ? 'text-slate-900' : 'text-amber-700'}>
                      {t.ketua_rt_nama ?? 'Belum ditetapkan'}
                    </strong>
                  </p>

                  {/* Actions */}
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyText(t.kode_undangan, 'Kode undangan')}
                      className="h-8 text-xs border-slate-300"
                    >
                      <Copy className="w-3.5 h-3.5 mr-1" /> Kode
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyText(inviteLink, 'Link daftar')}
                      className="h-8 text-xs border-slate-300"
                    >
                      <Link2 className="w-3.5 h-3.5 mr-1" /> Link Daftar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setBlokTarget(t)}
                      className="h-8 text-xs border-slate-300"
                    >
                      <Home className="w-3.5 h-3.5 mr-1" /> + Blok
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setKetuaTarget(t)}
                      className="h-8 text-xs border-amber-300 text-amber-700 hover:bg-amber-50"
                    >
                      <Crown className="w-3.5 h-3.5 mr-1" /> Ketua RT
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditTarget(t)}
                      className="h-8 text-xs border-blue-300 text-blue-700 hover:bg-blue-50 ml-auto"
                    >
                      <Pencil className="w-3.5 h-3.5 mr-1" /> Edit
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      <ModalTambahPerumahan open={openCreate} onClose={() => setOpenCreate(false)} />
      <ModalEditPerumahan tenant={editTarget} onClose={() => setEditTarget(null)} />
      <ModalTambahBlok tenant={blokTarget} onClose={() => setBlokTarget(null)} />
      <ModalAngkatKetuaRt tenant={ketuaTarget} onClose={() => setKetuaTarget(null)} />
    </div>
  )
}
