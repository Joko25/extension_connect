import { useState, useCallback, useRef } from 'react'
import { Search, MoreHorizontal, Eye, Shield, Home, UserMinus, Loader2, ExternalLink, User, UserPlus, Users, Home as HomeIcon, CheckCircle2, Clock, MoveRight, FileText, X, ImagePlus } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { toast } from '@/hooks/useToast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Skeleton } from '@/components/ui/skeleton'
import { Separator } from '@/components/ui/separator'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  useWargaList,
  useSignedUrl,
  useUpdateWargaRole,
  useUpdateWargaStatus,
  useUpdateWargaHouse,
  useUnlinkWargaHouse,
  useBlokRumahList,
  useWargaStats,
  useAddWargaManual,
  useAddSecurityManual,
  type ProfileWithHouse,
} from '@/hooks/useWarga'
import type { Role, StatusTinggal } from '@/types/database.types'
import {
  BLOK_RUMAH_LIST, BLOK_RUMAH_RANGE, isValidBlokRumah, isValidNoRumah,
  type BlokRumah,
} from '@/lib/blokRumah'

// ─── Constants ───────────────────────────────────────────────────────────────

const ROLE_LABELS: Record<Role, string> = {
  warga: 'Warga',
  bendahara: 'Bendahara',
  sekretaris: 'Sekretaris',
  humas: 'Humas',
  ketua_rt: 'Ketua RT',
  ketua_rw: 'Ketua RW',
  security: 'Security',
  super_admin: 'Super Admin',
}

/** Role yang boleh diberikan pengurus RT (super_admin hanya via platform). */
type AssignableRole = Exclude<Role, 'super_admin'>

const ASSIGNABLE_ROLES: AssignableRole[] = [
  'warga', 'bendahara', 'sekretaris', 'humas', 'ketua_rt', 'ketua_rw', 'security',
]

const ROLE_BADGE_VARIANTS: Record<Role, string> = {
  warga: 'bg-slate-500/15 text-slate-400 border-slate-500/30',
  bendahara: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  sekretaris: 'bg-blue-500/15 text-blue-600 border-blue-200',
  humas: 'bg-purple-50 text-purple-700 border-purple-200',
  ketua_rt: 'bg-amber-50 text-amber-700 border-amber-200',
  ketua_rw: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  security: 'bg-orange-50 text-orange-700 border-orange-200',
  super_admin: 'bg-slate-900 text-white border-slate-900',
}

// ─── Sub-Components ───────────────────────────────────────────────────────────

// Badge Role
function RoleBadge({ role }: { role: Role }) {
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${ROLE_BADGE_VARIANTS[role]}`}
    >
      {ROLE_LABELS[role]}
    </span>
  )
}

// Signed URL display untuk dokumen private
function DocumentLink({ bucket, path, label }: { bucket: string; path: string | null; label: string }) {
  const { data: signedUrl, isLoading, error } = useSignedUrl(bucket, path)

  if (!path) {
    return <span className="text-slate-400 text-sm italic">Belum diunggah</span>
  }
  if (isLoading) {
    return <Skeleton className="h-6 w-32 bg-slate-100" />
  }
  if (error || !signedUrl) {
    return <span className="text-red-600 text-sm">Gagal memuat link</span>
  }
  return (
    <a
      href={signedUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 text-blue-600 hover:text-blue-700 text-sm font-medium transition-colors"
    >
      <ExternalLink className="w-3.5 h-3.5" />
      {label}
    </a>
  )
}

// ─── Modal: Detail Warga ──────────────────────────────────────────────────────

function ModalDetailWarga({
  warga,
  open,
  onClose,
}: {
  warga: ProfileWithHouse | null
  open: boolean
  onClose: () => void
}) {
  if (!warga) return null

  const inisial = warga.nama_lengkap
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-slate-900">Detail Warga</DialogTitle>
          <DialogDescription className="text-slate-500">
            Informasi lengkap data warga terdaftar
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          {/* Avatar + nama */}
          <div className="flex items-center gap-4">
            <Avatar className="w-14 h-14 bg-blue-600/30 border border-blue-200">
              <AvatarFallback className="bg-blue-600/30 text-blue-300 text-lg font-bold">
                {inisial}
              </AvatarFallback>
            </Avatar>
            <div>
              <h3 className="text-lg font-semibold text-slate-900">{warga.nama_lengkap}</h3>
              <div className="flex items-center gap-2 mt-1">
                <RoleBadge role={warga.role} />
              </div>
            </div>
          </div>

          <Separator className="bg-slate-100" />

          {/* Data diri */}
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'NIK', value: warga.nik },
              { label: 'No. KK', value: warga.no_kk },
              { label: 'No. HP', value: warga.no_hp || '—' },
              { label: 'Blok Rumah', value: warga.house ? `${warga.house.blok_rumah}-${warga.house.no_rumah}` : '—' },
              { label: 'Status Tinggal', value: warga.house?.status_tinggal === 'tetap' ? 'Tetap' : warga.house?.status_tinggal === 'kontrak' ? 'Kontrak' : '—' },
              { label: 'Terdaftar', value: new Date(warga.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) },
            ].map(({ label, value }) => (
              <div key={label}>
                <p className="text-slate-500 text-xs mb-0.5">{label}</p>
                <p className="text-slate-900 text-sm font-medium">{value}</p>
              </div>
            ))}
          </div>

          <Separator className="bg-slate-100" />

          {/* Dokumen KTP & KK */}
          <div>
            <p className="text-slate-600 text-xs font-medium uppercase tracking-wider mb-3">
              Dokumen Identitas
            </p>
            <div className="space-y-2">
              <div className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-3">
                <span className="text-slate-600 text-sm">KTP</span>
                <DocumentLink bucket="ktp-kk-docs" path={warga.ktp_url} label="Lihat KTP" />
              </div>
              <div className="flex items-center justify-between bg-slate-50 rounded-lg px-4 py-3">
                <span className="text-slate-600 text-sm">Kartu Keluarga</span>
                <DocumentLink bucket="ktp-kk-docs" path={warga.kk_url} label="Lihat KK" />
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            className="border-slate-300 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
          >
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Modal: Ubah Role ─────────────────────────────────────────────────────────

const roleSchema = z.object({
  role: z.enum(['warga', 'bendahara', 'sekretaris', 'humas', 'ketua_rt', 'ketua_rw', 'security']),
})

function ModalUbahRole({
  warga,
  open,
  onClose,
}: {
  warga: ProfileWithHouse | null
  open: boolean
  onClose: () => void
}) {
  const updateRole = useUpdateWargaRole()
  const { handleSubmit, setValue, watch, reset } = useForm<{ role: AssignableRole }>({
    resolver: zodResolver(roleSchema),
    defaultValues: {
      role: warga && warga.role !== 'super_admin' ? warga.role : 'warga',
    },
  })

  const currentRole = watch('role')

  async function onSubmit(data: { role: AssignableRole }) {
    if (!warga) return
    try {
      await updateRole.mutateAsync({ profileId: warga.id, role: data.role })
      toast({ title: 'Role berhasil diubah', description: `${warga.nama_lengkap} sekarang menjadi ${ROLE_LABELS[data.role]}` })
      onClose()
      reset()
    } catch (err) {
      toast({ title: 'Gagal mengubah role', variant: 'destructive' })
    }
  }

  if (!warga) return null

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { onClose(); reset() } }}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-slate-900">Ubah Role Warga</DialogTitle>
          <DialogDescription className="text-slate-500">
            Mengubah role <span className="text-slate-900 font-medium">{warga.nama_lengkap}</span>
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-2">
          <div className="space-y-2">
            <Label className="text-slate-800">Role Saat Ini</Label>
            <div className="px-3 py-2 bg-slate-50 rounded-lg">
              <RoleBadge role={warga.role} />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-slate-800">Role Baru</Label>
            <Select
              defaultValue={warga.role === 'super_admin' ? 'warga' : warga.role}
              onValueChange={(v) => setValue('role', v as AssignableRole)}
            >
              <SelectTrigger className="bg-slate-100 border-slate-300 text-slate-900">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-white border-slate-200">
                {ASSIGNABLE_ROLES.map((r) => (
                  <SelectItem key={r} value={r} className="text-slate-900 focus:bg-slate-100">
                    {ROLE_LABELS[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {currentRole === 'ketua_rt' && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg px-4 py-3">
              <p className="text-amber-600 text-sm">
                ⚠️ Menjadikan warga sebagai Ketua RT akan memberikan akses penuh ke seluruh sistem.
              </p>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => { onClose(); reset() }}
              className="border-slate-300 text-slate-700 hover:bg-slate-100"
              disabled={updateRole.isPending}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={updateRole.isPending || currentRole === warga.role}
              className="bg-blue-600 hover:bg-blue-500 text-white"
            >
              {updateRole.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Simpan
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── Modal: Edit Rumah ────────────────────────────────────────────────────────

const houseSchema = z
  .object({
    blok_rumah: z.string().min(1, 'Blok rumah wajib diisi'),
    no_rumah: z.string().min(1, 'Nomor rumah wajib diisi'),
    status_tinggal: z.enum(['tetap', 'kontrak']),
    nama_pemilik: z.string().optional(),
    no_hp_pemilik: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const blok = data.blok_rumah.toUpperCase()
    if (!isValidBlokRumah(blok)) {
      ctx.addIssue({ code: 'custom', path: ['blok_rumah'], message: 'Blok rumah hanya HA atau HB' })
      return
    }
    if (!isValidNoRumah(blok, data.no_rumah)) {
      const r = BLOK_RUMAH_RANGE[blok as BlokRumah]
      ctx.addIssue({ code: 'custom', path: ['no_rumah'], message: `Nomor rumah blok ${blok} berkisar ${r.min}-${r.max}` })
    }
  })
type HouseFormData = z.infer<typeof houseSchema>

function ModalEditRumah({
  warga,
  open,
  onClose,
}: {
  warga: ProfileWithHouse | null
  open: boolean
  onClose: () => void
}) {
  const updateHouse = useUpdateWargaHouse()
  const unlinkHouse = useUnlinkWargaHouse()
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<HouseFormData>({
    resolver: zodResolver(houseSchema),
    defaultValues: {
      blok_rumah: '',
      no_rumah: '',
      status_tinggal: 'tetap',
      nama_pemilik: '',
      no_hp_pemilik: '',
    },
  })

  const statusTinggal = watch('status_tinggal')

  async function onSubmit(data: HouseFormData) {
    if (!warga) return
    try {
      await updateHouse.mutateAsync({
        profileId: warga.id,
        oldHouseId: null, // tambah/tautkan rumah baru (mendukung multi-rumah per warga)
        blokRumah: data.blok_rumah.toUpperCase(),
        noRumah: data.no_rumah,
        statusTinggal: data.status_tinggal,
        namaPemilik: data.nama_pemilik,
        noHpPemilik: data.no_hp_pemilik,
      })
      toast({
        title: 'Rumah berhasil ditautkan',
        description: `Blok ${data.blok_rumah.toUpperCase()}-${data.no_rumah} (${data.status_tinggal})`,
      })
      reset()
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal menyimpan data rumah',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  async function handleUnlink(houseId: string, label: string) {
    try {
      await unlinkHouse.mutateAsync(houseId)
      toast({ title: 'Rumah dilepas', description: `Blok ${label} telah dilepas dari profil ini.` })
    } catch (err) {
      toast({
        title: 'Gagal melepas rumah',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  if (!warga) return null

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { onClose(); reset() } }}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-slate-900">Kelola Rumah Warga</DialogTitle>
          <DialogDescription className="text-slate-500">
            Satu warga dapat memiliki atau menempati lebih dari satu rumah —{' '}
            <span className="text-slate-900 font-medium">{warga.nama_lengkap}</span>
          </DialogDescription>
        </DialogHeader>

        {/* Daftar rumah aktif */}
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-700">
            Rumah Terdaftar ({warga.houses.length})
          </p>
          {warga.houses.length === 0 ? (
            <p className="text-xs text-slate-400 italic bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
              Belum ada rumah yang ditautkan.
            </p>
          ) : (
            <div className="space-y-1.5">
              {warga.houses.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      Blok {h.blok_rumah}-{h.no_rumah}
                    </span>{' '}
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${
                        h.status_tinggal === 'kontrak'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {h.status_tinggal === 'kontrak' ? 'Kontrak' : 'Tetap'}
                    </span>
                    {h.status_tinggal === 'kontrak' && (h.nama_pemilik || h.no_hp_pemilik) && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Pemilik: {h.nama_pemilik || '-'} {h.no_hp_pemilik ? `(${h.no_hp_pemilik})` : ''}
                      </p>
                    )}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={unlinkHouse.isPending}
                    onClick={() => handleUnlink(h.id, `${h.blok_rumah}-${h.no_rumah}`)}
                    className="h-7 px-2 text-red-600 hover:text-red-700 hover:bg-red-50 text-xs"
                  >
                    Lepas
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 pt-3 border-t border-slate-200">
          <p className="text-xs font-semibold text-slate-700">Tambah / Tautkan Rumah Baru</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-slate-800 text-xs">Blok Rumah</Label>
              <Select
                value={watch('blok_rumah')?.toUpperCase() || ''}
                onValueChange={(v) => setValue('blok_rumah', v, { shouldValidate: true })}
              >
                <SelectTrigger className="bg-slate-100 border-slate-300 text-slate-900">
                  <SelectValue placeholder="Pilih blok" />
                </SelectTrigger>
                <SelectContent className="bg-white border-slate-200">
                  {BLOK_RUMAH_LIST.map((b) => (
                    <SelectItem key={b} value={b} className="text-slate-900 focus:bg-slate-100">{b}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.blok_rumah && <p className="text-red-600 text-xs">{errors.blok_rumah.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-slate-800 text-xs">No. Rumah</Label>
              <Input
                {...register('no_rumah')}
                placeholder="01"
                className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400"
              />
              {errors.no_rumah && <p className="text-red-600 text-xs">{errors.no_rumah.message}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-slate-800 text-xs">Status Tinggal</Label>
            <Select
              value={statusTinggal}
              onValueChange={(v) => setValue('status_tinggal', v as StatusTinggal)}
            >
              <SelectTrigger className="bg-slate-100 border-slate-300 text-slate-900">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-white border-slate-200">
                <SelectItem value="tetap" className="text-slate-900 focus:bg-slate-100">Tetap (Pemilik Sendiri)</SelectItem>
                <SelectItem value="kontrak" className="text-slate-900 focus:bg-slate-100">Kontrak (Penyewa)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {statusTinggal === 'kontrak' && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-3">
              <p className="text-xs font-semibold text-amber-900">
                Data Pemilik Rumah Asli (Opsional)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-amber-900">Nama Pemilik</Label>
                  <Input
                    {...register('nama_pemilik')}
                    placeholder="Contoh: Bpk. Budi"
                    className="bg-white border-amber-200"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-amber-900">No. HP / WA Pemilik</Label>
                  <Input
                    {...register('no_hp_pemilik')}
                    placeholder="08xxxxxxxxxx"
                    className="bg-white border-amber-200"
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => { onClose(); reset() }}
              className="border-slate-300 text-slate-700 hover:bg-slate-100"
              disabled={updateHouse.isPending}
            >
              Tutup
            </Button>
            <Button
              type="submit"
              disabled={updateHouse.isPending}
              className="bg-blue-600 hover:bg-blue-500 text-white"
            >
              {updateHouse.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Tambahkan Rumah
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── Modal: Set Non-Aktif ─────────────────────────────────────────────────────

function ModalSetNonAktif({
  warga,
  open,
  onClose,
}: {
  warga: ProfileWithHouse | null
  open: boolean
  onClose: () => void
}) {
  const updateStatus = useUpdateWargaStatus()
  const [mode, setMode] = useState<'menolak' | 'pindah'>('menolak')

  async function handleConfirm() {
    if (!warga) return
    try {
      await updateStatus.mutateAsync({ profileId: warga.id, status: mode })
      toast({
        title: mode === 'pindah' ? 'Status warga diubah ke Pindah' : 'Warga dinonaktifkan',
        description:
          mode === 'pindah'
            ? `${warga.nama_lengkap} ditandai sebagai warga yang pindah`
            : `${warga.nama_lengkap} tidak lagi tercatat sebagai warga aktif`,
      })
      onClose()
    } catch {
      toast({ title: 'Gagal mengubah status', variant: 'destructive' })
    }
  }

  if (!warga) return null

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-sm">
        <DialogHeader>
          <DialogTitle className="text-slate-900">Set Non-Aktif / Pindah</DialogTitle>
          <DialogDescription className="text-slate-500">
            Pilih status baru untuk warga ini
          </DialogDescription>
        </DialogHeader>

        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-4 space-y-2 my-2">
          <p className="text-slate-900 font-medium">{warga.nama_lengkap}</p>
          <p className="text-slate-500 text-sm">NIK: {warga.nik}</p>
          {warga.house && (
            <p className="text-slate-500 text-sm">
              Blok {warga.house.blok_rumah}-{warga.house.no_rumah}
            </p>
          )}
        </div>

        {/* Pilihan status */}
        <div className="space-y-2 my-1">
          <button
            type="button"
            onClick={() => setMode('menolak')}
            className={`w-full text-left p-3 rounded-xl border transition-all ${
              mode === 'menolak'
                ? 'border-red-500/50 bg-red-500/10'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
          >
            <p className="text-sm font-medium text-slate-900">Non-Aktif</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Warga tidak bisa mengakses portal, namun masih tercatat di RT
            </p>
          </button>
          <button
            type="button"
            onClick={() => setMode('pindah')}
            className={`w-full text-left p-3 rounded-xl border transition-all ${
              mode === 'pindah'
                ? 'border-slate-500/50 bg-slate-100'
                : 'border-slate-200 bg-slate-50 hover:bg-slate-100'
            }`}
          >
            <p className="text-sm font-medium text-slate-900">Pindah</p>
            <p className="text-xs text-slate-500 mt-0.5">
              Warga telah pindah keluar dari lingkungan RT
            </p>
          </button>
        </div>

        <DialogFooter className="gap-2">
          <Button
            variant="outline"
            onClick={onClose}
            className="border-slate-300 text-slate-700 hover:bg-slate-100"
            disabled={updateStatus.isPending}
          >
            Batal
          </Button>
          <Button
            variant="destructive"
            onClick={handleConfirm}
            disabled={updateStatus.isPending}
            className="bg-red-600 hover:bg-red-500"
          >
            {updateStatus.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {mode === 'pindah' ? 'Konfirmasi Pindah' : 'Konfirmasi Non-Aktif'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Modal: Tambah Warga Manual ───────────────────────────────────────────────

const addWargaSchema = z
  .object({
    email: z.string().email('Format email tidak valid'),
    password: z.string().min(6, 'Password minimal 6 karakter'),
    konfirmasi_password: z.string().min(6, 'Konfirmasi password wajib diisi'),
    nama_lengkap: z.string().min(3, 'Nama lengkap minimal 3 karakter'),
    nik: z.string().regex(/^\d{16}$/, 'NIK harus 16 digit angka'),
    no_kk: z.string().min(1, 'Nomor KK wajib diisi'),
    no_hp: z.string().regex(/^08\d{8,12}$/, 'Format nomor HP tidak valid (08...)'),
    blok_rumah: z.string().min(1, 'Blok rumah wajib diisi'),
    no_rumah: z.string().min(1, 'Nomor rumah wajib diisi'),
    status_tinggal: z.enum(['tetap', 'kontrak']),
  })
  .superRefine((data, ctx) => {
    const blok = data.blok_rumah.toUpperCase()
    if (!isValidBlokRumah(blok)) {
      ctx.addIssue({ code: 'custom', path: ['blok_rumah'], message: 'Blok rumah hanya HA atau HB' })
      return
    }
    if (!isValidNoRumah(blok, data.no_rumah)) {
      const r = BLOK_RUMAH_RANGE[blok as BlokRumah]
      ctx.addIssue({ code: 'custom', path: ['no_rumah'], message: `Nomor rumah blok ${blok} berkisar ${r.min}-${r.max}` })
    }
  })
  .refine((d) => d.password === d.konfirmasi_password, {
    message: 'Password tidak sama',
    path: ['konfirmasi_password'],
  })
type AddWargaFormData = z.infer<typeof addWargaSchema>

// ─── Field unggah file (KTP / KK) — mengikuti form Daftar Warga ──────────────

function FileField({
  label,
  icon,
  file,
  onChange,
  inputId,
}: {
  label: string
  icon: React.ReactNode
  file: File | null
  onChange: (f: File | null) => void
  inputId: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={`w-full border-2 border-dashed rounded-xl px-3 py-4 text-left transition-colors ${
          file
            ? 'border-emerald-300 bg-emerald-50'
            : 'border-slate-300 bg-slate-50 hover:border-blue-400 hover:bg-blue-50'
        }`}
      >
        {file ? (
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900 truncate">{file.name}</p>
              <p className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB</p>
            </div>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onChange(null); if (inputRef.current) inputRef.current.value = '' }}
              className="text-slate-400 hover:text-red-600 p-1 rounded hover:bg-red-50"
              aria-label={`Hapus ${label}`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="text-blue-500">{icon}</span>
            <div>
              <p className="text-sm font-medium text-slate-700">{label}</p>
              <p className="text-xs text-slate-400">Ketuk untuk unggah</p>
            </div>
          </div>
        )}
      </button>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,application/pdf"
        className="hidden"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />
    </div>
  )
}

function ModalTambahWarga({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const addWarga = useAddWargaManual()
  const [ktpFile, setKtpFile] = useState<File | null>(null)
  const [kkFile, setKkFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const { register, handleSubmit, setValue, watch, reset, formState: { errors } } =
    useForm<AddWargaFormData>({
      resolver: zodResolver(addWargaSchema),
      defaultValues: { status_tinggal: 'tetap' },
    })

  const statusTinggal = watch('status_tinggal')
  const blokRumah = watch('blok_rumah')
  const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5 MB

  function validateFile(file: File | null): string | null {
    if (!file) return null
    if (file.size > MAX_FILE_SIZE) return 'Ukuran file maksimal 5 MB'
    if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type)) {
      return 'Format harus JPG, PNG, atau PDF'
    }
    return null
  }

  async function onSubmit(data: AddWargaFormData) {
    setFileError(null)
    const ktpErr = validateFile(ktpFile)
    const kkErr = validateFile(kkFile)
    if (ktpErr || kkErr) {
      setFileError(ktpErr || kkErr)
      return
    }
    try {
      await addWarga.mutateAsync({
        email: data.email,
        password: data.password,
        nama_lengkap: data.nama_lengkap,
        nik: data.nik,
        no_kk: data.no_kk,
        no_hp: data.no_hp,
        blokRumah: data.blok_rumah.toUpperCase(),
        noRumah: data.no_rumah,
        statusTinggal: data.status_tinggal,
        ktpFile,
        kkFile,
      })
      toast({
        title: 'Warga berhasil disimpan',
        description: `${data.nama_lengkap} ditautkan ke Blok ${data.blok_rumah.toUpperCase()}-${data.no_rumah}`,
      })
      onClose()
      reset()
      setKtpFile(null)
      setKkFile(null)
      setFileError(null)
    } catch (err) {
      toast({
        title: 'Gagal menambahkan warga',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { onClose(); reset(); setKtpFile(null); setKkFile(null); setFileError(null) } }}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-lg w-[calc(100%-2rem)] max-h-[calc(100dvh-2rem)] overflow-y-auto top-4 bottom-4 left-4 right-4 translate-x-0 translate-y-0 sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2">
        <DialogHeader>
          <DialogTitle className="text-slate-900">Tambah Warga Manual</DialogTitle>
          <DialogDescription className="text-slate-500">
            Buat profil warga baru dan tautkan ke rumahnya
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-5 py-2">
          {/* Data Diri */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Data Diri</h3>
              <p className="text-slate-500 text-xs mt-0.5">Lengkapi data sesuai KTP. Akun dibuat otomatis.</p>
            </div>
            <div className="space-y-2">
              <Label className="text-slate-800">Nama Lengkap</Label>
              <Input
                {...register('nama_lengkap')}
                placeholder="Nama sesuai KTP"
                className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400"
              />
              {errors.nama_lengkap && <p className="text-red-600 text-xs">{errors.nama_lengkap.message}</p>}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-slate-800">NIK</Label>
                <Input
                  {...register('nik')}
                  inputMode="numeric"
                  placeholder="16 digit"
                  className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400 font-mono"
                />
                {errors.nik && <p className="text-red-600 text-xs">{errors.nik.message}</p>}
              </div>
              <div className="space-y-2">
                <Label className="text-slate-800">No. KK</Label>
                <Input
                  {...register('no_kk')}
                  placeholder="Nomor Kartu Keluarga"
                  className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400 font-mono"
                />
                {errors.no_kk && <p className="text-red-600 text-xs">{errors.no_kk.message}</p>}
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-slate-800">No. HP</Label>
              <Input
                {...register('no_hp')}
                inputMode="tel"
                placeholder="08xxxxxxxxxx"
                className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400"
              />
              {errors.no_hp && <p className="text-red-600 text-xs">{errors.no_hp.message}</p>}
            </div>
          </div>

          {/* Akun Login (otomatis) */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Akun Login</h3>
              <p className="text-slate-500 text-xs mt-0.5">
                UUID akun dibuat otomatis. Warga masuk menggunakan email & password ini.
              </p>
            </div>
            <div className="space-y-2">
              <Label className="text-slate-800">Email</Label>
              <Input
                type="email"
                placeholder="contoh@email.com"
                autoComplete="email"
                className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400"
                {...register('email')}
              />
              {errors.email && <p className="text-red-600 text-xs">{errors.email.message}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-slate-800">Password</Label>
                <Input
                  type="password"
                  placeholder="Min. 6 karakter"
                  autoComplete="new-password"
                  className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400"
                  {...register('password')}
                />
                {errors.password && <p className="text-red-600 text-xs">{errors.password.message}</p>}
              </div>
              <div className="space-y-2">
                <Label className="text-slate-800">Ulangi Password</Label>
                <Input
                  type="password"
                  placeholder="Ulangi"
                  autoComplete="new-password"
                  className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400"
                  {...register('konfirmasi_password')}
                />
                {errors.konfirmasi_password && <p className="text-red-600 text-xs">{errors.konfirmasi_password.message}</p>}
              </div>
            </div>
          </div>

          {/* Dokumen Identitas */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Dokumen Identitas (Opsional)</h3>
              <p className="text-slate-500 text-xs mt-0.5">
                Foto/scan KTP & KK (JPG, PNG, atau PDF, maks. 5 MB).
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FileField
                label="KTP"
                icon={<FileText className="w-4 h-4" />}
                file={ktpFile}
                onChange={setKtpFile}
                inputId="ktp-manual"
              />
              <FileField
                label="Kartu Keluarga"
                icon={<ImagePlus className="w-4 h-4" />}
                file={kkFile}
                onChange={setKkFile}
                inputId="kk-manual"
              />
            </div>
            {fileError && <p className="text-red-600 text-xs">{fileError}</p>}
          </div>

          {/* Data Rumah */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Data Rumah</h3>
              <p className="text-slate-500 text-xs mt-0.5">Blok dan nomor rumah tempat tinggal warga.</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-2">
                <Label className="text-slate-800">Blok</Label>
                <Select
                  value={blokRumah?.toUpperCase() || ''}
                  onValueChange={(v) => setValue('blok_rumah', v, { shouldValidate: true })}
                >
                  <SelectTrigger className="bg-slate-100 border-slate-300 text-slate-900">
                    <SelectValue placeholder="Pilih blok" />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-slate-200">
                    {BLOK_RUMAH_LIST.map((b) => (
                      <SelectItem key={b} value={b} className="text-slate-900 focus:bg-slate-100">{b}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {errors.blok_rumah && <p className="text-red-600 text-xs">{errors.blok_rumah.message}</p>}
              </div>
              <div className="space-y-2">
                <Label className="text-slate-800">No. Rumah</Label>
                <Input
                  {...register('no_rumah')}
                  inputMode="numeric"
                  placeholder={blokRumah ? `1-${BLOK_RUMAH_RANGE[blokRumah.toUpperCase() as BlokRumah]?.max ?? 38}` : '01'}
                  className="bg-slate-100 border-slate-300 text-slate-900 placeholder:text-slate-400"
                />
                {errors.no_rumah && <p className="text-red-600 text-xs">{errors.no_rumah.message}</p>}
              </div>
              <div className="space-y-2">
                <Label className="text-slate-800">Status Tinggal</Label>
                <Select
                  value={statusTinggal}
                  onValueChange={(v) => setValue('status_tinggal', v as 'tetap' | 'kontrak')}
                >
                  <SelectTrigger className="bg-slate-100 border-slate-300 text-slate-900">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-white border-slate-200">
                    <SelectItem value="tetap" className="text-slate-900 focus:bg-slate-100">Tetap</SelectItem>
                    <SelectItem value="kontrak" className="text-slate-900 focus:bg-slate-100">Kontrak</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => { onClose(); reset(); setKtpFile(null); setKkFile(null); setFileError(null) }}
              className="border-slate-300 text-slate-700 hover:bg-slate-100"
              disabled={addWarga.isPending}
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={addWarga.isPending}
              className="bg-blue-600 hover:bg-blue-500 text-white"
            >
              {addWarga.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Simpan Warga
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// ─── Main Page Component ──────────────────────────────────────────────────────

type ActiveModal = 'detail' | 'role' | 'rumah' | 'nonaktif' | null

const addSecuritySchema = z.object({
  nama_lengkap: z.string().min(3, 'Nama minimal 3 karakter'),
  nik: z.string().regex(/^\d{16}$/, 'NIK harus 16 digit angka'),
  no_hp: z.string().optional(),
  email: z.string().email('Format email tidak valid'),
  password: z.string().min(6, 'Password minimal 6 karakter'),
})

type AddSecurityFormData = z.infer<typeof addSecuritySchema>

function ModalTambahSecurity({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const addSecurity = useAddSecurityManual()
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AddSecurityFormData>({
    resolver: zodResolver(addSecuritySchema),
  })

  async function onSubmit(data: AddSecurityFormData) {
    try {
      await addSecurity.mutateAsync(data)
      toast({
        title: 'Petugas Security berhasil ditambahkan',
        description: `${data.nama_lengkap} kini bisa login untuk mengirim Laporan Security.`,
      })
      reset()
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal menambahkan petugas security',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) { reset(); onClose() } }}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-md">
        <DialogHeader>
          <DialogTitle className="text-slate-900">Tambah Petugas Security</DialogTitle>
          <DialogDescription className="text-slate-500">
            Buat akun khusus petugas keamanan tanpa perlu menautkan blok/nomor rumah.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-1">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Nama Lengkap *</Label>
            <Input placeholder="Contoh: Bpk. Agus (Danru)" {...register('nama_lengkap')} />
            {errors.nama_lengkap && <p className="text-xs text-red-600">{errors.nama_lengkap.message}</p>}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">NIK (16 digit) *</Label>
              <Input placeholder="3216xxxxxxxxxxxx" maxLength={16} {...register('nik')} />
              {errors.nik && <p className="text-xs text-red-600">{errors.nik.message}</p>}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">No. HP / WhatsApp</Label>
              <Input placeholder="08xxxxxxxxxx" {...register('no_hp')} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Email Login *</Label>
            <Input type="email" placeholder="security1@perumahan.com" {...register('email')} />
            {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Password Awal *</Label>
            <Input type="password" placeholder="Minimal 6 karakter" {...register('password')} />
            {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button
              type="submit"
              disabled={addSecurity.isPending}
              className="bg-orange-600 hover:bg-orange-500 text-white"
            >
              {addSecurity.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <Shield className="w-4 h-4 mr-1.5" />
                  Simpan Petugas Security
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function MasterDataWarga() {
  const [activeTab, setActiveTab] = useState<'warga' | 'security'>('warga')
  const [search, setSearch] = useState('')
  const [blokFilter, setBlokFilter] = useState<string>('')
  const [statusTinggalFilter, setStatusTinggalFilter] = useState<string>('')
  const [selectedWarga, setSelectedWarga] = useState<ProfileWithHouse | null>(null)
  const [activeModal, setActiveModal] = useState<ActiveModal>(null)
  const [tambahOpen, setTambahOpen] = useState(false)
  const [tambahSecurityOpen, setTambahSecurityOpen] = useState(false)

  const { data: wargaList = [], isLoading, error } = useWargaList({
    search,
    blokRumah: activeTab === 'warga' ? (blokFilter || undefined) : undefined,
    statusTinggal: activeTab === 'warga' ? (statusTinggalFilter || undefined) : undefined,
  })

  const wargaOnlyList = wargaList.filter((w) => w.role !== 'security')
  const securityOnlyList = wargaList.filter((w) => w.role === 'security')
  const displayedList = activeTab === 'security' ? securityOnlyList : wargaOnlyList

  const { data: blokList = [] } = useBlokRumahList()
  const { data: stats } = useWargaStats()

  const openModal = useCallback((warga: ProfileWithHouse, modal: ActiveModal) => {
    setSelectedWarga(warga)
    setActiveModal(modal)
  }, [])

  const closeModal = useCallback(() => {
    setActiveModal(null)
    // Jangan langsung null-kan selectedWarga agar closing animation tidak flicker
    setTimeout(() => setSelectedWarga(null), 200)
  }, [])

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 sm:py-5">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center shrink-0">
                <User className="w-4 h-4 text-blue-600" />
              </div>
              <div>
                <h1 className="text-lg sm:text-xl font-bold text-slate-900">Master Data Warga</h1>
                <p className="text-slate-500 text-xs sm:text-sm">
                  Kelola data warga aktif di lingkungan RT
                </p>
              </div>
            </div>
            {activeTab === 'security' ? (
              <Button
                onClick={() => setTambahSecurityOpen(true)}
                className="w-full sm:w-auto bg-orange-600 hover:bg-orange-500 text-white shadow-lg shadow-orange-600/25"
              >
                <Shield className="w-4 h-4 mr-2" />
                Tambah Security
              </Button>
            ) : (
              <Button
                onClick={() => setTambahOpen(true)}
                className="w-full sm:w-auto bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/25"
              >
                <UserPlus className="w-4 h-4 mr-2" />
                Tambah Warga Manual
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-6 space-y-6">
        {/* Stat Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-slate-500 text-xs">Total Warga</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {stats?.total ?? <Skeleton className="h-7 w-12 bg-slate-100" />}
                </p>
              </div>
              <div className="w-10 h-10 bg-blue-500/15 rounded-xl flex items-center justify-center">
                <Users className="w-5 h-5 text-blue-600" />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-slate-500 text-xs">Warga Tetap</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {stats?.tetap ?? <Skeleton className="h-7 w-12 bg-slate-100" />}
                </p>
              </div>
              <div className="w-10 h-10 bg-emerald-500/15 rounded-xl flex items-center justify-center">
                <HomeIcon className="w-5 h-5 text-emerald-600" />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-slate-500 text-xs">Warga Kontrak</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {stats?.kontrak ?? <Skeleton className="h-7 w-12 bg-slate-100" />}
                </p>
              </div>
              <div className="w-10 h-10 bg-orange-500/15 rounded-xl flex items-center justify-center">
                <Home className="w-5 h-5 text-orange-600" />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-slate-500 text-xs">Menunggu Verifikasi</p>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {stats?.pending ?? <Skeleton className="h-7 w-12 bg-slate-100" />}
                </p>
              </div>
              <div className="w-10 h-10 bg-amber-500/15 rounded-xl flex items-center justify-center">
                <Clock className="w-5 h-5 text-amber-600" />
              </div>
            </div>
          </div>
        </div>
        {/* Tabs: Warga vs Petugas Security */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('warga')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === 'warga'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Users className="w-4 h-4" />
            Warga &amp; Pengurus
            <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeTab === 'warga' ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'}`}>
              {wargaOnlyList.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('security')
              setBlokFilter('')
              setStatusTinggalFilter('')
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors ${
              activeTab === 'security'
                ? 'bg-orange-600 text-white shadow-sm'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Shield className="w-4 h-4" />
            Petugas Security
            <span className={`text-xs px-1.5 py-0.5 rounded-full ${activeTab === 'security' ? 'bg-white/20 text-white' : 'bg-orange-50 text-orange-700'}`}>
              {securityOnlyList.length}
            </span>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <Input
              placeholder={activeTab === 'security' ? 'Cari nama atau NIK petugas security...' : 'Cari nama atau NIK...'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 bg-slate-50 border-slate-200 text-slate-900 placeholder:text-slate-400 focus:border-blue-500/50 h-10"
            />
          </div>

          {activeTab === 'warga' && (
            <>
              {/* Filter Blok */}
              <Select value={blokFilter} onValueChange={setBlokFilter}>
                <SelectTrigger className="w-[160px] bg-slate-50 border-slate-200 text-slate-900 h-10">
                  <SelectValue placeholder="Semua Blok" />
                </SelectTrigger>
                <SelectContent className="bg-white border-slate-200">
                  <SelectItem value="" className="text-slate-900 focus:bg-slate-100">Semua Blok</SelectItem>
                  {blokList.map((blok) => (
                    <SelectItem key={blok} value={blok} className="text-slate-900 focus:bg-slate-100">
                      Blok {blok}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Filter Status Tinggal */}
              <Select value={statusTinggalFilter} onValueChange={setStatusTinggalFilter}>
                <SelectTrigger className="w-[180px] bg-slate-50 border-slate-200 text-slate-900 h-10">
                  <SelectValue placeholder="Status Tinggal" />
                </SelectTrigger>
                <SelectContent className="bg-white border-slate-200">
                  <SelectItem value="" className="text-slate-900 focus:bg-slate-100">Semua Status</SelectItem>
                  <SelectItem value="tetap" className="text-slate-900 focus:bg-slate-100">Tetap</SelectItem>
                  <SelectItem value="kontrak" className="text-slate-900 focus:bg-slate-100">Kontrak</SelectItem>
                </SelectContent>
              </Select>
            </>
          )}
        </div>

        {/* Stats summary */}
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <span>
            {isLoading
              ? 'Memuat...'
              : `${displayedList.length} ${activeTab === 'security' ? 'petugas security' : 'warga'} ditemukan`}
          </span>
          {(search || blokFilter || statusTinggalFilter) && (
            <button
              onClick={() => { setSearch(''); setBlokFilter(''); setStatusTinggalFilter('') }}
              className="text-blue-600 hover:text-blue-700 transition-colors"
            >
              Reset filter
            </button>
          )}
        </div>

        {/* Table */}
        <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
          <Table>
            <TableHeader>
              <TableRow className="border-slate-200 hover:bg-transparent">
                <TableHead className="text-slate-500 font-medium">Warga</TableHead>
                <TableHead className="text-slate-500 font-medium">NIK</TableHead>
                <TableHead className="text-slate-500 font-medium">Blok & Rumah</TableHead>
                <TableHead className="text-slate-500 font-medium">Status Tinggal</TableHead>
                <TableHead className="text-slate-500 font-medium">Status Warga</TableHead>
                <TableHead className="text-slate-500 font-medium">Role</TableHead>
                <TableHead className="text-slate-500 font-medium">Terdaftar</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                // Skeleton rows
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={i} className="border-slate-100">
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Skeleton className="w-9 h-9 rounded-full bg-slate-100" />
                        <div className="space-y-1.5">
                          <Skeleton className="h-3.5 w-32 bg-slate-100" />
                          <Skeleton className="h-3 w-24 bg-slate-50" />
                        </div>
                      </div>
                    </TableCell>
                    <TableCell><Skeleton className="h-3.5 w-36 bg-slate-100" /></TableCell>
                    <TableCell><Skeleton className="h-3.5 w-16 bg-slate-100" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16 rounded-full bg-slate-100" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16 rounded-full bg-slate-100" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-20 rounded-full bg-slate-100" /></TableCell>
                    <TableCell><Skeleton className="h-3.5 w-24 bg-slate-100" /></TableCell>
                    <TableCell />
                  </TableRow>
                ))
              ) : error ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-16 text-red-600">
                    Gagal memuat data. Coba refresh halaman.
                  </TableCell>
                </TableRow>
              ) : displayedList.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center py-16">
                    <div className="space-y-2">
                      <User className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-slate-400">
                        {activeTab === 'security' ? 'Belum ada petugas security terdaftar' : 'Tidak ada warga ditemukan'}
                      </p>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                displayedList.map((warga) => {
                  const inisial = warga.nama_lengkap
                    .split(' ')
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join('')
                    .toUpperCase()

                  return (
                    <TableRow
                      key={warga.id}
                      className="border-slate-100 hover:bg-slate-50 cursor-default transition-colors"
                    >
                      {/* Nama + HP */}
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="w-9 h-9 shrink-0">
                            <AvatarFallback className="bg-blue-100 text-blue-700 text-xs font-bold border border-blue-500/20">
                              {inisial}
                            </AvatarFallback>
                          </Avatar>
                          <div>
                            <p className="text-slate-900 font-medium text-sm leading-tight">
                              {warga.nama_lengkap}
                            </p>
                            <p className="text-slate-500 text-xs">{warga.no_hp || '—'}</p>
                          </div>
                        </div>
                      </TableCell>

                      {/* NIK */}
                      <TableCell className="text-slate-600 text-sm font-mono">
                        {warga.nik}
                      </TableCell>

                      {/* Blok & Rumah (mendukung multi-rumah & info pemilik kontrak) */}
                      <TableCell>
                        {warga.houses.length > 0 ? (
                          <div className="space-y-1">
                            <div className="flex flex-wrap gap-1">
                              {warga.houses.map((h) => (
                                <span
                                  key={h.id}
                                  className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-900 font-medium text-xs"
                                >
                                  {h.blok_rumah}-{h.no_rumah}
                                </span>
                              ))}
                            </div>
                            {warga.houses.some((h) => h.status_tinggal === 'kontrak' && h.nama_pemilik) && (
                              <p className="text-[11px] text-amber-700">
                                Pemilik:{' '}
                                {warga.houses
                                  .filter((h) => h.status_tinggal === 'kontrak' && h.nama_pemilik)
                                  .map((h) => `${h.nama_pemilik}${h.no_hp_pemilik ? ` (${h.no_hp_pemilik})` : ''}`)
                                  .join(', ')}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400 text-sm italic">
                            {warga.role === 'security' ? '—' : 'Belum ditetapkan'}
                          </span>
                        )}
                      </TableCell>

                      {/* Status Tinggal */}
                      <TableCell>
                        {warga.house ? (
                          <Badge
                            variant="outline"
                            className={
                              warga.house.status_tinggal === 'tetap'
                                ? 'border-green-500/30 text-green-600 bg-green-500/10'
                                : 'border-orange-500/30 text-orange-600 bg-orange-500/10'
                            }
                          >
                            {warga.house.status_tinggal === 'tetap' ? 'Tetap' : 'Kontrak'}
                          </Badge>
                        ) : (
                          <span className="text-slate-400 text-sm">—</span>
                        )}
                      </TableCell>

                      {/* Status Warga */}
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            warga.status_warga === 'aktif'
                              ? 'border-green-500/30 text-green-600 bg-green-500/10'
                              : warga.status_warga === 'pending'
                                ? 'border-amber-500/30 text-amber-600 bg-amber-500/10'
                                : warga.status_warga === 'pindah'
                                  ? 'border-slate-500/30 text-slate-600 bg-slate-500/10'
                                  : 'border-red-500/30 text-red-600 bg-red-500/10'
                          }
                        >
                          {warga.status_warga === 'aktif'
                            ? <CheckCircle2 className="w-3 h-3 mr-1" />
                            : warga.status_warga === 'pending'
                              ? <Clock className="w-3 h-3 mr-1" />
                              : warga.status_warga === 'pindah'
                                ? <MoveRight className="w-3 h-3 mr-1" />
                                : null}
                          {warga.status_warga === 'aktif'
                            ? 'Aktif'
                            : warga.status_warga === 'pending'
                              ? 'Pending'
                              : warga.status_warga === 'pindah'
                                ? 'Pindah'
                                : 'Non-Aktif'}
                        </Badge>
                      </TableCell>

                      {/* Role */}
                      <TableCell>
                        <RoleBadge role={warga.role} />
                      </TableCell>

                      {/* Tanggal daftar */}
                      <TableCell className="text-slate-500 text-sm">
                        {new Date(warga.created_at).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </TableCell>

                      {/* Action Menu */}
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="w-8 h-8 text-slate-400 hover:text-slate-900 hover:bg-slate-100"
                            >
                              <MoreHorizontal className="w-4 h-4" />
                              <span className="sr-only">Menu aksi</span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent
                            align="end"
                            className="bg-white border-slate-200 text-slate-900 w-52"
                          >
                            <DropdownMenuLabel className="text-slate-500 text-xs">
                              {warga.nama_lengkap}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator className="bg-slate-100" />
                            <DropdownMenuItem
                              onClick={() => openModal(warga, 'detail')}
                              className="focus:bg-slate-100 cursor-pointer gap-2"
                            >
                              <Eye className="w-4 h-4 text-slate-500" />
                              Lihat Detail
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => openModal(warga, 'role')}
                              className="focus:bg-slate-100 cursor-pointer gap-2"
                            >
                              <Shield className="w-4 h-4 text-slate-500" />
                              Ubah Role
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => openModal(warga, 'rumah')}
                              className="focus:bg-slate-100 cursor-pointer gap-2"
                            >
                              <Home className="w-4 h-4 text-slate-500" />
                              Edit Data Rumah
                            </DropdownMenuItem>
                            <DropdownMenuSeparator className="bg-slate-100" />
                            <DropdownMenuItem
                              onClick={() => openModal(warga, 'nonaktif')}
                              className="focus:bg-red-500/20 text-red-600 cursor-pointer gap-2"
                            >
                              <UserMinus className="w-4 h-4" />
                              Set Non-Aktif / Pindah
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {/* Modals */}
      <ModalDetailWarga
        warga={selectedWarga}
        open={activeModal === 'detail'}
        onClose={closeModal}
      />
      <ModalUbahRole
        warga={selectedWarga}
        open={activeModal === 'role'}
        onClose={closeModal}
      />
      <ModalEditRumah
        warga={selectedWarga}
        open={activeModal === 'rumah'}
        onClose={closeModal}
      />
      <ModalSetNonAktif
        warga={selectedWarga}
        open={activeModal === 'nonaktif'}
        onClose={closeModal}
      />
      <ModalTambahWarga
        open={tambahOpen}
        onClose={() => setTambahOpen(false)}
      />
      <ModalTambahSecurity
        open={tambahSecurityOpen}
        onClose={() => setTambahSecurityOpen(false)}
      />
    </div>
  )
}
