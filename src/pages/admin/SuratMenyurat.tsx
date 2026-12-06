import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FileText,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  Settings,
  Stamp,
  Plus,
  Sparkles,
  Search,
  Download,
  RefreshCw,
} from 'lucide-react'
import { toast } from '@/hooks/useToast'
import { useAuth } from '@/context/AuthContext'
import { useSuratConfig } from '@/hooks/useSettings'
import { previewNomorSurat } from '@/modules/letters/config'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  useAllLetters,
  useApproveLetterRt,
  useApproveLetterRw,
  useRegenerateLetterPdf,
  useUpdateLetterStatus,
  useCreateLetter,
  useLetterPdfUrl,
  JENIS_SURAT_LIST,
  JENIS_SURAT_PENGURUS,
  type LetterWithProfile,
} from '@/hooks/useLetters'
import type { StatusSurat } from '@/types/database.types'

const STATUS_META: Record<StatusSurat, { label: string; class: string }> = {
  pending: { label: 'Menunggu RT', class: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved_rt: { label: 'Menunggu RW', class: 'bg-blue-50 text-blue-700 border-blue-200' },
  approved: { label: 'Selesai (RT & RW)', class: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Ditolak', class: 'bg-red-50 text-red-700 border-red-200' },
}

const TABS: { key: StatusSurat | 'all'; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'pending', label: 'Menunggu RT' },
  { key: 'approved_rt', label: 'Menunggu RW' },
  { key: 'approved', label: 'Selesai' },
  { key: 'rejected', label: 'Ditolak' },
]

function PdfLink({ path, label = 'Lihat PDF' }: { path: string | null; label?: string }) {
  const { data: url, isLoading } = useLetterPdfUrl(path)
  if (!path) return null
  if (isLoading) return <Skeleton className="h-5 w-20 bg-slate-100" />
  if (!url) return <span className="text-red-600 text-xs">Gagal</span>
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 text-xs font-semibold"
    >
      <ExternalLink className="w-3.5 h-3.5" /> {label}
    </a>
  )
}

function ApproveRtDialog({
  letter,
  onClose,
}: {
  letter: LetterWithProfile | null
  onClose: () => void
}) {
  const { profile } = useAuth()
  const suratConfig = useSuratConfig()
  const approveRt = useApproveLetterRt()
  const [butuhRw, setButuhRw] = useState(true)
  const [manualNomor, setManualNomor] = useState('')

  async function handleApproveRt() {
    if (!letter || !profile) return
    try {
      const res = await approveRt.mutateAsync({
        letter,
        reviewerId: profile.id,
        config: suratConfig,
        butuhRw,
        manualNomorSurat: manualNomor.trim() || undefined,
      })
      toast({
        title: butuhRw ? 'Disetujui RT — Menunggu RW' : 'Surat Selesai & PDF Terbit',
        description: `Nomor surat ${res.nomorSurat} berhasil diterbitkan dengan TTD & Stempel RT.`,
      })
      setManualNomor('')
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal menyetujui surat',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={!!letter} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-md">
        <DialogHeader>
          <DialogTitle>Approval RT &amp; Generate PDF Otomatis</DialogTitle>
          <DialogDescription className="text-slate-500">
            {letter?.jenis_surat} — {letter?.profile.nama_lengkap}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-sm text-slate-700">
            {letter?.keterangan}
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs">Nomor Surat (kosongkan untuk nomor otomatis)</Label>
            <Input
              value={manualNomor}
              onChange={(e) => setManualNomor(e.target.value)}
              placeholder={`Otomatis: ${previewNomorSurat(suratConfig, 1)}`}
            />
            <p className="text-[11px] text-slate-500">
              Nomor urut otomatis reset {suratConfig.reset_nomor === 'bulanan' ? 'setiap bulan' : 'setiap tahun'}.
            </p>
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-blue-50/50 p-3 cursor-pointer">
            <input
              type="checkbox"
              checked={butuhRw}
              onChange={(e) => setButuhRw(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600"
            />
            <div className="text-xs">
              <p className="font-semibold text-slate-900">Lanjutkan ke Approval Ketua RW</p>
              <p className="text-slate-500 mt-0.5">
                TTD &amp; Stempel RT akan langsung muncul di PDF, lalu surat masuk antrean Ketua RW untuk TTD &amp; Stempel RW.
              </p>
            </div>
          </label>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            onClick={handleApproveRt}
            disabled={approveRt.isPending}
            className="bg-emerald-600 hover:bg-emerald-500 text-white"
          >
            {approveRt.isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                Membuat PDF...
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 mr-1.5" />
                Setujui RT &amp; Buat PDF
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ApproveRwDialog({
  letter,
  onClose,
}: {
  letter: LetterWithProfile | null
  onClose: () => void
}) {
  const { profile } = useAuth()
  const suratConfig = useSuratConfig()
  const approveRw = useApproveLetterRw()

  async function handleApproveRw() {
    if (!letter || !profile) return
    try {
      await approveRw.mutateAsync({
        letter,
        reviewerId: profile.id,
        config: suratConfig,
      })
      toast({
        title: 'Surat Disetujui RW & Selesai!',
        description: `PDF final (${letter.nomor_surat}) kini menampilkan TTD & Stempel RT + RW.`,
      })
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal menyetujui surat',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={!!letter} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-md">
        <DialogHeader>
          <DialogTitle>Approval Ketua RW (Final)</DialogTitle>
          <DialogDescription className="text-slate-500">
            {letter?.jenis_surat} — {letter?.profile.nama_lengkap}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1 text-sm">
          {letter?.nomor_surat && (
            <div className="flex items-center justify-between rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2">
              <span className="text-slate-500 text-xs">Nomor Surat</span>
              <span className="font-mono font-semibold text-slate-900">{letter.nomor_surat}</span>
            </div>
          )}
          <div className="rounded-xl bg-blue-50 border border-blue-200 p-3 text-xs text-blue-900">
            Menyetujui surat ini akan otomatis menempelkan <strong>Tanda Tangan &amp; Stempel Ketua RW</strong> pada PDF final dan menandai surat sebagai <strong>Selesai</strong>.
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            onClick={handleApproveRw}
            disabled={approveRw.isPending}
            className="bg-blue-600 hover:bg-blue-500 text-white"
          >
            {approveRw.isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                Menerbitkan PDF Final...
              </>
            ) : (
              <>
                <Stamp className="w-4 h-4 mr-1.5" />
                Approve RW &amp; Terbitkan Final
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CreateHimbauanDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { profile } = useAuth()
  const createLetter = useCreateLetter()
  const [perihal, setPerihal] = useState('')
  const [kepada, setKepada] = useState('')
  const [isiSurat, setIsiSurat] = useState('')

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!profile || !perihal.trim() || !isiSurat.trim()) return
    try {
      await createLetter.mutateAsync({
        profileId: profile.id,
        jenisSurat: JENIS_SURAT_PENGURUS,
        keterangan: perihal.trim(),
        dataSurat: {
          perihal: perihal.trim(),
          kepada: kepada.trim() || undefined,
          isi_surat: isiSurat.trim(),
        },
        butuhRw: true,
      })
      toast({
        title: 'Draft surat himbauan dibuat',
        description: 'Silakan lakukan Approve RT lalu Approve RW untuk menerbitkan PDF.',
      })
      setPerihal('')
      setKepada('')
      setIsiSurat('')
      onClose()
    } catch {
      toast({ title: 'Gagal membuat surat himbauan', variant: 'destructive' })
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-lg">
        <DialogHeader>
          <DialogTitle>Buat Surat Himbauan / Edaran</DialogTitle>
          <DialogDescription className="text-slate-500">
            Contoh: Himbauan Peringatan HUT RI, Kerja Bakti, atau Edaran Keamanan.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-1">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Perihal *</Label>
            <Input
              value={perihal}
              onChange={(e) => setPerihal(e.target.value)}
              placeholder="Contoh: Himbauan Peringatan HUT RI Ke-81"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Kepada (opsional)</Label>
            <Input
              value={kepada}
              onChange={(e) => setKepada(e.target.value)}
              placeholder="Default: Yth. Bapak/Ibu Warga RT/RW"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Isi Surat * (pisahkan paragraf dengan baris kosong)</Label>
            <Textarea
              rows={6}
              value={isiSurat}
              onChange={(e) => setIsiSurat(e.target.value)}
              placeholder="Tulis isi himbauan atau poin-poin edaran di sini..."
              required
            />
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button type="submit" disabled={createLetter.isPending} className="bg-blue-600 hover:bg-blue-500 text-white">
              {createLetter.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Simpan Draft Surat'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function exportLettersCsv(rows: LetterWithProfile[]) {
  const headers = [
    'Nomor Surat',
    'Tanggal Pengajuan',
    'Jenis Surat',
    'Nama Pemohon',
    'NIK',
    'Keterangan / Keperluan',
    'Status',
    'Approve RT',
    'Approve RW',
  ]
  const esc = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`
  const fmtDate = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleDateString('id-ID') : '-'

  const lines = [
    headers.map(esc).join(','),
    ...rows.map((l) =>
      [
        l.nomor_surat || '-',
        fmtDate(l.created_at),
        l.jenis_surat,
        l.profile?.nama_lengkap ?? '-',
        l.profile?.nik ? `'${l.profile.nik}` : '-',
        l.keterangan,
        STATUS_META[l.status]?.label ?? l.status,
        fmtDate(l.rt_approved_at),
        fmtDate(l.rw_approved_at),
      ]
        .map(esc)
        .join(',')
    ),
  ]

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `arsip-surat-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export default function SuratMenyurat() {
  const { profile } = useAuth()
  const [tab, setTab] = useState<StatusSurat | 'all'>('all')
  const [search, setSearch] = useState('')
  const [jenisFilter, setJenisFilter] = useState<string>('all')
  const [bulanFilter, setBulanFilter] = useState<string>('')
  const [approveRtTarget, setApproveRtTarget] = useState<LetterWithProfile | null>(null)
  const [approveRwTarget, setApproveRwTarget] = useState<LetterWithProfile | null>(null)
  const [rejectTarget, setRejectTarget] = useState<LetterWithProfile | null>(null)
  const [rejectReason, setRejectReason] = useState('')
  const [openHimbauan, setOpenHimbauan] = useState(false)

  const { data: allLetters = [], isLoading } = useAllLetters()
  const suratConfig = useSuratConfig()
  const updateStatus = useUpdateLetterStatus()
  const regeneratePdf = useRegenerateLetterPdf()
  const [regenId, setRegenId] = useState<string | null>(null)

  async function handleRegenerate(letter: LetterWithProfile) {
    setRegenId(letter.id)
    try {
      await regeneratePdf.mutateAsync({ letter, config: suratConfig })
      toast({
        title: 'PDF berhasil diperbarui',
        description: 'Logo, kop surat, TTD, dan stempel terbaru sudah diterapkan ke PDF.',
      })
    } catch (err) {
      toast({
        title: 'Gagal memperbarui PDF',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    } finally {
      setRegenId(null)
    }
  }

  const role = profile?.role
  const canApproveRt = role === 'sekretaris' || role === 'ketua_rt' || role === 'super_admin'
  const canApproveRw = role === 'ketua_rw' || role === 'ketua_rt' || role === 'super_admin'

  const stats = useMemo(() => {
    return {
      total: allLetters.length,
      pending: allLetters.filter((l) => l.status === 'pending').length,
      approvedRt: allLetters.filter((l) => l.status === 'approved_rt').length,
      approved: allLetters.filter((l) => l.status === 'approved').length,
    }
  }, [allLetters])

  const letters = useMemo(() => {
    const q = search.trim().toLowerCase()
    return allLetters.filter((l) => {
      if (tab !== 'all' && l.status !== tab) return false
      if (jenisFilter !== 'all' && l.jenis_surat !== jenisFilter) return false
      if (bulanFilter && !l.created_at.startsWith(bulanFilter)) return false
      if (q) {
        const hay = [
          l.nomor_surat ?? '',
          l.jenis_surat,
          l.keterangan,
          l.profile?.nama_lengkap ?? '',
          l.profile?.nik ?? '',
        ]
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allLetters, tab, jenisFilter, bulanFilter, search])

  async function handleReject() {
    if (!rejectTarget || !profile) return
    try {
      await updateStatus.mutateAsync({
        letterId: rejectTarget.id,
        status: 'rejected',
        reviewerId: profile.id,
        catatanPenolakan: rejectReason.trim() || null,
      })
      toast({ title: 'Permohonan ditolak' })
      setRejectTarget(null)
      setRejectReason('')
    } catch {
      toast({ title: 'Gagal menolak permohonan', variant: 'destructive' })
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 sm:py-5">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-100 rounded-lg flex items-center justify-center">
              <FileText className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">Arsip &amp; Surat Menyurat</h1>
              <p className="text-slate-500 text-xs sm:text-sm">
                Master list arsip buku agenda surat &amp; approval 2 tahap (RT → RW)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={letters.length === 0}
              onClick={() => exportLettersCsv(letters)}
              className="border-emerald-300 text-emerald-700 hover:bg-emerald-50"
            >
              <Download className="w-4 h-4 mr-1.5" />
              Export Arsip CSV
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setOpenHimbauan(true)}
              className="border-slate-300 text-slate-700"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Surat Himbauan
            </Button>
            <Link to="/admin/surat-config">
              <Button size="sm" className="bg-blue-600 hover:bg-blue-500 text-white">
                <Settings className="w-4 h-4 mr-1.5" />
                Konfigurasi Kop &amp; TTD
              </Button>
            </Link>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
        {/* Statistik Arsip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs text-slate-500">Total Arsip Surat</p>
            <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
          </div>
          <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4">
            <p className="text-xs text-amber-700">Menunggu Approve RT</p>
            <p className="text-2xl font-bold text-amber-800 mt-1">{stats.pending}</p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4">
            <p className="text-xs text-blue-700">Menunggu Approve RW</p>
            <p className="text-2xl font-bold text-blue-800 mt-1">{stats.approvedRt}</p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
            <p className="text-xs text-emerald-700">Selesai / Terbit PDF</p>
            <p className="text-2xl font-bold text-emerald-800 mt-1">{stats.approved}</p>
          </div>
        </div>

        {/* Filter Bar Arsip */}
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nomor surat, nama pemohon, NIK, atau keperluan..."
              className="pl-9 bg-white border-slate-200"
            />
          </div>
          <Select value={jenisFilter} onValueChange={setJenisFilter}>
            <SelectTrigger className="w-full md:w-56 bg-white border-slate-200">
              <SelectValue placeholder="Semua Jenis Surat" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua Jenis Surat</SelectItem>
              {[...JENIS_SURAT_LIST, JENIS_SURAT_PENGURUS].map((j) => (
                <SelectItem key={j} value={j}>
                  {j}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input
            type="month"
            value={bulanFilter}
            onChange={(e) => setBulanFilter(e.target.value)}
            className="w-full md:w-44 bg-white border-slate-200"
            aria-label="Filter bulan arsip"
          />
          {(search || jenisFilter !== 'all' || bulanFilter) && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch('')
                setJenisFilter('all')
                setBulanFilter('')
              }}
              className="text-blue-600 hover:text-blue-700"
            >
              Reset
            </Button>
          )}
        </div>

        {/* Filter Tabs */}
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                tab === t.key
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* List */}
        {isLoading ? (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5">
                <Skeleton className="h-4 w-56 bg-slate-100 mb-2" />
                <Skeleton className="h-3 w-80 bg-slate-50" />
              </div>
            ))}
          </div>
        ) : letters.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center space-y-2">
            <Clock className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-slate-900 font-medium">Tidak ada permohonan surat</p>
            <p className="text-slate-500 text-sm">Belum ada data surat pada filter ini.</p>
          </div>
        ) : (
          <div className="space-y-3">
            {letters.map((l) => {
              const meta = STATUS_META[l.status] ?? STATUS_META.pending
              return (
                <div key={l.id} className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">{l.jenis_surat}</h3>
                        <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${meta.class}`}>
                          {meta.label}
                        </span>
                        {l.nomor_surat && (
                          <span className="font-mono text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded border border-slate-200">
                            {l.nomor_surat}
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-slate-700 font-medium">
                        Pemohon: {l.profile?.nama_lengkap} · NIK: {l.profile?.nik}
                      </p>
                      <p className="text-sm text-slate-500">{l.keterangan}</p>
                      <p className="text-xs text-slate-400">
                        Diajukan{' '}
                        {new Date(l.created_at).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric',
                        })}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {l.pdf_url && <PdfLink path={l.pdf_url} label="Lihat PDF" />}

                      {(l.status === 'approved_rt' || l.status === 'approved') && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={regenId === l.id}
                          onClick={() => handleRegenerate(l)}
                          className="border-slate-300 text-slate-700 hover:bg-slate-100"
                          title="Buat ulang PDF dengan kop, logo, TTD, & stempel terbaru"
                        >
                          {regenId === l.id ? (
                            <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                          ) : (
                            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                          )}
                          Generate Ulang
                        </Button>
                      )}

                      {l.status === 'pending' && canApproveRt && (
                        <Button
                          size="sm"
                          onClick={() => setApproveRtTarget(l)}
                          className="bg-emerald-600 hover:bg-emerald-500 text-white"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                          Approve RT
                        </Button>
                      )}

                      {l.status === 'approved_rt' && canApproveRw && (
                        <Button
                          size="sm"
                          onClick={() => setApproveRwTarget(l)}
                          className="bg-blue-600 hover:bg-blue-500 text-white"
                        >
                          <Stamp className="w-3.5 h-3.5 mr-1.5" />
                          Approve RW
                        </Button>
                      )}

                      {(l.status === 'pending' || l.status === 'approved_rt') && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setRejectTarget(l)}
                          className="border-red-200 text-red-600 hover:bg-red-50"
                        >
                          <XCircle className="w-3.5 h-3.5 mr-1.5" />
                          Tolak
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Dialogs */}
      <ApproveRtDialog letter={approveRtTarget} onClose={() => setApproveRtTarget(null)} />
      <ApproveRwDialog letter={approveRwTarget} onClose={() => setApproveRwTarget(null)} />
      <CreateHimbauanDialog open={openHimbauan} onClose={() => setOpenHimbauan(false)} />

      {/* Reject Dialog */}
      <Dialog open={!!rejectTarget} onOpenChange={(v) => !v && setRejectTarget(null)}>
        <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-sm">
          <DialogHeader>
            <DialogTitle>Tolak Permohonan Surat</DialogTitle>
            <DialogDescription className="text-slate-500">
              {rejectTarget?.jenis_surat} — {rejectTarget?.profile.nama_lengkap}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label className="text-xs">Alasan Penolakan (opsional)</Label>
            <Textarea
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Contoh: Biodata belum lengkap / NIK tidak sesuai"
            />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Batal
            </Button>
            <Button
              onClick={handleReject}
              disabled={updateStatus.isPending}
              className="bg-red-600 hover:bg-red-500 text-white"
            >
              Tolak Permohonan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
