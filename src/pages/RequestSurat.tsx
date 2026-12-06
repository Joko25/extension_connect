import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import {
  FileText,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  Plus,
  Stamp,
} from 'lucide-react'
import { toast } from '@/hooks/useToast'
import { useAuth } from '@/context/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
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
import {
  useMyLetters,
  useCreateLetter,
  useLetterPdfUrl,
  JENIS_SURAT_LIST,
} from '@/hooks/useLetters'
import type { LetterDataPayload, StatusSurat } from '@/types/database.types'

const STATUS_META: Record<StatusSurat, { label: string; class: string; icon: typeof Clock }> = {
  pending: { label: 'Menunggu RT', class: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock },
  approved_rt: { label: 'Disetujui RT · Menunggu RW', class: 'bg-blue-50 text-blue-700 border-blue-200', icon: Stamp },
  approved: { label: 'Selesai (Disetujui)', class: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  rejected: { label: 'Ditolak', class: 'bg-red-50 text-red-700 border-red-200', icon: XCircle },
}

const schema = z.object({
  jenis_surat: z.string().min(1, 'Pilih jenis surat'),
  tempat_lahir: z.string().min(2, 'Tempat lahir wajib diisi'),
  tanggal_lahir: z.string().min(4, 'Tanggal lahir wajib diisi'),
  jenis_kelamin: z.enum(['Laki-Laki', 'Perempuan']),
  agama: z.string().min(2, 'Agama wajib diisi'),
  kewarganegaraan: z.string().min(2, 'Kewarganegaraan wajib diisi'),
  pekerjaan: z.string().min(2, 'Pekerjaan wajib diisi'),
  alamat_ktp: z.string().optional(),
  blok_rumah: z.string().optional(),
  no_rumah: z.string().optional(),
  // Khusus SKU
  nama_usaha: z.string().optional(),
  // Khusus Kematian
  hari_meninggal: z.string().optional(),
  sebab_meninggal: z.string().optional(),
  tempat_meninggal: z.string().optional(),
  // Khusus Pindah
  alamat_tujuan: z.string().optional(),
  alasan_pindah: z.string().optional(),
  jumlah_pengikut: z.string().optional(),
  keterangan: z.string().min(3, 'Keterangan keperluan minimal 3 karakter').max(500, 'Maksimal 500 karakter'),
})

type FormData = z.infer<typeof schema>

function StatusBadge({ status }: { status: StatusSurat }) {
  const m = STATUS_META[status] ?? STATUS_META.pending
  const Icon = m.icon
  return (
    <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${m.class}`}>
      <Icon className="w-3 h-3" />
      {m.label}
    </span>
  )
}

function PdfLink({ path, label }: { path: string | null; label: string }) {
  const { data: url, isLoading, error } = useLetterPdfUrl(path)
  if (!path) return null
  if (isLoading) return <Skeleton className="h-5 w-32 bg-slate-100" />
  if (error || !url) return <span className="text-red-600 text-sm">Gagal memuat</span>
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold border border-blue-200 transition-colors"
    >
      <ExternalLink className="w-3.5 h-3.5" />
      {label}
    </a>
  )
}

export default function RequestSurat() {
  const { profile } = useAuth()
  const [open, setOpen] = useState(false)
  const { data: letters = [], isLoading } = useMyLetters(profile?.id)
  const createLetter = useCreateLetter()

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      jenis_kelamin: 'Laki-Laki',
      agama: 'Islam',
      kewarganegaraan: 'Indonesia',
    },
  })

  const jenis = watch('jenis_surat')
  const jenisKelamin = watch('jenis_kelamin')

  async function onSubmit(data: FormData) {
    if (!profile) return

    const dataSurat: LetterDataPayload = {
      tempat_lahir: data.tempat_lahir,
      tanggal_lahir: data.tanggal_lahir,
      jenis_kelamin: data.jenis_kelamin,
      agama: data.agama,
      kewarganegaraan: data.kewarganegaraan,
      pekerjaan: data.pekerjaan,
      alamat_ktp: data.alamat_ktp || undefined,
      blok_rumah: data.blok_rumah || undefined,
      no_rumah: data.no_rumah || undefined,
      nama_usaha: data.nama_usaha || undefined,
      hari_meninggal: data.hari_meninggal || undefined,
      sebab_meninggal: data.sebab_meninggal || undefined,
      tempat_meninggal: data.tempat_meninggal || undefined,
      alamat_tujuan: data.alamat_tujuan || undefined,
      alasan_pindah: data.alasan_pindah || undefined,
      jumlah_pengikut: data.jumlah_pengikut || undefined,
    }

    try {
      await createLetter.mutateAsync({
        profileId: profile.id,
        jenisSurat: data.jenis_surat,
        keterangan: data.keterangan,
        dataSurat,
        butuhRw: true,
      })
      toast({
        title: 'Permohonan surat terkirim',
        description: 'Pengurus RT dan RW akan memverifikasi dan menerbitkan PDF surat Anda.',
      })
      setOpen(false)
      reset()
    } catch {
      toast({ title: 'Gagal mengirim permohonan', variant: 'destructive' })
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 sm:py-5">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
              <FileText className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">Request Surat</h1>
              <p className="text-slate-500 text-xs sm:text-sm">
                Ajukan surat pengantar / keterangan — PDF resmi otomatis terbit setelah disetujui RT &amp; RW
              </p>
            </div>
          </div>
          <Button onClick={() => setOpen(true)} className="w-full sm:w-auto bg-blue-600 hover:bg-blue-500 text-white">
            <Plus className="w-4 h-4 mr-2" />
            Ajukan Surat
          </Button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-4 sm:p-6">
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5">
                <Skeleton className="h-4 w-48 bg-slate-100 mb-2" />
                <Skeleton className="h-3 w-72 bg-slate-50" />
              </div>
            ))}
          </div>
        ) : letters.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center space-y-3">
            <div className="inline-flex items-center justify-center w-16 h-16 bg-blue-50 rounded-full">
              <FileText className="w-8 h-8 text-blue-600" />
            </div>
            <p className="text-slate-900 font-medium">Belum ada permohonan surat</p>
            <p className="text-slate-500 text-sm">
              Klik "Ajukan Surat" untuk membuat permohonan baru.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {letters.map((l) => (
              <div key={l.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{l.jenis_surat}</h3>
                      <StatusBadge status={l.status} />
                      {l.nomor_surat && (
                        <span className="font-mono text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                          No: {l.nomor_surat}
                        </span>
                      )}
                    </div>
                    <p className="text-slate-600 text-sm mt-1.5">{l.keterangan}</p>
                    {l.status === 'rejected' && l.catatan_penolakan && (
                      <p className="text-red-600 text-xs mt-1.5 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5">
                        Alasan penolakan: {l.catatan_penolakan}
                      </p>
                    )}
                    <p className="text-slate-400 text-xs mt-2">
                      Diajukan{' '}
                      {new Date(l.created_at).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                  {(l.status === 'approved' || l.status === 'approved_rt') && l.pdf_url && (
                    <div className="shrink-0">
                      <PdfLink
                        path={l.pdf_url}
                        label={l.status === 'approved' ? 'Unduh PDF Resmi' : 'Preview PDF (TTD RT)'}
                      />
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Modal Ajukan Surat */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Ajukan Permohonan Surat</DialogTitle>
            <DialogDescription className="text-slate-500">
              Lengkapi biodata di bawah agar surat resmi dapat dibuat otomatis oleh sistem.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Jenis Surat *</Label>
              <Select value={jenis} onValueChange={(v) => setValue('jenis_surat', v, { shouldValidate: true })}>
                <SelectTrigger className="bg-white border-slate-300">
                  <SelectValue placeholder="Pilih kategori surat..." />
                </SelectTrigger>
                <SelectContent>
                  {JENIS_SURAT_LIST.map((item) => (
                    <SelectItem key={item} value={item}>
                      {item}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.jenis_surat && <p className="text-xs text-red-600">{errors.jenis_surat.message}</p>}
            </div>

            {/* Biodata standar sesuai template surat */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Tempat Lahir *</Label>
                <Input placeholder="Contoh: Jakarta" {...register('tempat_lahir')} />
                {errors.tempat_lahir && <p className="text-xs text-red-600">{errors.tempat_lahir.message}</p>}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tanggal Lahir *</Label>
                <Input placeholder="Contoh: 01 April 1981" {...register('tanggal_lahir')} />
                {errors.tanggal_lahir && <p className="text-xs text-red-600">{errors.tanggal_lahir.message}</p>}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Jenis Kelamin *</Label>
                <Select
                  value={jenisKelamin}
                  onValueChange={(v) => setValue('jenis_kelamin', v as 'Laki-Laki' | 'Perempuan')}
                >
                  <SelectTrigger className="bg-white border-slate-300">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Laki-Laki">Laki-Laki</SelectItem>
                    <SelectItem value="Perempuan">Perempuan</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Agama *</Label>
                <Input placeholder="Islam / Kristen / Katolik / dll." {...register('agama')} />
                {errors.agama && <p className="text-xs text-red-600">{errors.agama.message}</p>}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Kewarganegaraan *</Label>
                <Input placeholder="Indonesia" {...register('kewarganegaraan')} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Pekerjaan *</Label>
                <Input placeholder="Contoh: Karyawan Swasta / Wiraswasta" {...register('pekerjaan')} />
                {errors.pekerjaan && <p className="text-xs text-red-600">{errors.pekerjaan.message}</p>}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Blok Rumah</Label>
                <Input placeholder="Contoh: HA / HB" {...register('blok_rumah')} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nomor Rumah</Label>
                <Input placeholder="Contoh: 35" {...register('no_rumah')} />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Alamat Sesuai KTP (opsional jika sama dengan alamat perumahan)</Label>
              <Input
                placeholder="Kosongkan jika sama dengan alamat perumahan"
                {...register('alamat_ktp')}
              />
            </div>

            {/* Field khusus SKU */}
            {jenis === 'Surat Keterangan Usaha (SKU)' && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5 space-y-1.5">
                <Label className="text-xs font-semibold text-blue-900">Nama Usaha *</Label>
                <Input
                  className="bg-white"
                  placeholder="Contoh: Kaikeen Laundry / Warung Sembako Maju"
                  {...register('nama_usaha')}
                />
              </div>
            )}

            {/* Field khusus Keterangan Kematian */}
            {jenis === 'Surat Keterangan Kematian' && (
              <div className="rounded-xl bg-slate-100 border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Hari / Tanggal Meninggal</Label>
                  <Input className="bg-white" placeholder="Senin, 18 September 2023" {...register('hari_meninggal')} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Sebab Meninggal</Label>
                  <Input className="bg-white" placeholder="Sakit / Usia lanjut" {...register('sebab_meninggal')} />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Tempat Meninggal</Label>
                  <Input className="bg-white" placeholder="RS MH Thamrin Cileungsi" {...register('tempat_meninggal')} />
                </div>
              </div>
            )}

            {/* Field khusus Keterangan Pindah */}
            {jenis === 'Surat Keterangan Pindah' && (
              <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-amber-900">Alamat Tujuan Pindah</Label>
                  <Input className="bg-white" placeholder="Jl. ... Kel. ... Kec. ... Kota/Kab." {...register('alamat_tujuan')} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-amber-900">Alasan Pindah</Label>
                    <Input className="bg-white" placeholder="Pekerjaan / Pindah rumah sendiri" {...register('alasan_pindah')} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-amber-900">Jumlah Pengikut</Label>
                    <Input className="bg-white" placeholder="Contoh: 3 orang (istri & 2 anak)" {...register('jumlah_pengikut')} />
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Keterangan / Keperluan Surat *</Label>
              <Textarea
                rows={3}
                placeholder="Jelaskan keperluan surat (mis. pendaftaran sekolah anak, persyaratan bank, dll.)"
                {...register('keterangan')}
              />
              {errors.keterangan && <p className="text-xs text-red-600">{errors.keterangan.message}</p>}
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                disabled={createLetter.isPending}
                className="bg-blue-600 hover:bg-blue-500 text-white"
              >
                {createLetter.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                    Mengirim...
                  </>
                ) : (
                  'Kirim Permohonan'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
