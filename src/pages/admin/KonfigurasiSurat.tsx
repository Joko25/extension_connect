import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  FileText,
  Save,
  Upload,
  Loader2,
  Image as ImageIcon,
  ArrowLeft,
  CheckCircle2,
  Hash,
  Stamp,
  Building2,
} from 'lucide-react'
import { toast } from '@/hooks/useToast'
import { useAuth } from '@/context/AuthContext'
import { SETTING_KEYS, useSaveSettings, useSettings, useSuratConfig } from '@/hooks/useSettings'
import {
  getLetterAssetSignedUrl,
  previewNomorSurat,
  uploadLetterAsset,
  type LetterAssetKey,
  type SuratConfig,
} from '@/modules/letters/config'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

interface AssetUploaderProps {
  label: string
  hint: string
  assetKey: LetterAssetKey
  path: string
  perumahanId: string
  onUploaded: (newPath: string) => void
}

function AssetUploader({
  label,
  hint,
  assetKey,
  path,
  perumahanId,
  onUploaded,
}: AssetUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    if (!path) {
      setPreviewUrl(null)
      return
    }
    getLetterAssetSignedUrl(path).then((url) => {
      if (active) setPreviewUrl(url)
    })
    return () => {
      active = false
    }
  }, [path])

  async function handleFileChange(file: File | null) {
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      toast({ title: 'Format tidak didukung', description: 'Gunakan gambar PNG (disarankan transparan) atau JPG.', variant: 'destructive' })
      return
    }
    if (file.size > 3 * 1024 * 1024) {
      toast({ title: 'File terlalu besar', description: 'Maksimal ukuran file 3 MB.', variant: 'destructive' })
      return
    }
    setUploading(true)
    try {
      const newPath = await uploadLetterAsset(perumahanId, assetKey, file)
      onUploaded(newPath)
      toast({ title: `${label} berhasil diunggah`, description: 'Jangan lupa klik Simpan Konfigurasi.' })
    } catch (err) {
      toast({
        title: `Gagal mengunggah ${label}`,
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col justify-between gap-3">
      <div>
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-900">{label}</p>
          {path && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
              <CheckCircle2 className="w-3 h-3" /> Terpasang
            </span>
          )}
        </div>
        <p className="text-xs text-slate-500 mt-0.5">{hint}</p>
      </div>

      <div className="h-24 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden p-2">
        {previewUrl ? (
          <img src={previewUrl} alt={label} className="max-h-20 max-w-full object-contain" />
        ) : (
          <div className="text-center text-slate-400">
            <ImageIcon className="w-6 h-6 mx-auto mb-1 opacity-60" />
            <span className="text-[11px]">Belum ada gambar</span>
          </div>
        )}
      </div>

      <div>
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading || !perumahanId}
          onClick={() => inputRef.current?.click()}
          className="w-full border-slate-300 text-slate-700 hover:bg-slate-100"
        >
          {uploading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              Mengunggah...
            </>
          ) : (
            <>
              <Upload className="w-3.5 h-3.5 mr-1.5" />
              {path ? 'Ganti Gambar' : 'Unggah PNG'}
            </>
          )}
        </Button>
      </div>
    </div>
  )
}

export default function KonfigurasiSurat() {
  const { profile } = useAuth()
  const { isSuccess: settingsLoaded } = useSettings()
  const savedConfig = useSuratConfig()
  const saveSettings = useSaveSettings()

  const [form, setForm] = useState<SuratConfig>(savedConfig)
  const [initialized, setInitialized] = useState(false)

  useEffect(() => {
    if (!initialized && settingsLoaded) {
      setForm(savedConfig)
      setInitialized(true)
    }
  }, [savedConfig, settingsLoaded, initialized])

  function updateField<K extends keyof SuratConfig>(key: K, value: SuratConfig[K]) {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    try {
      await saveSettings.mutateAsync({
        updates: [{ key: SETTING_KEYS.SURAT_CONFIG, value: JSON.stringify(form) }],
      })
      toast({
        title: 'Konfigurasi surat disimpan',
        description: 'Kop surat, format penomoran, TTD, dan stempel siap digunakan untuk PDF otomatis.',
      })
    } catch (err) {
      toast({
        title: 'Gagal menyimpan konfigurasi',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  const contohNomor = previewNomorSurat(form, 1)

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-4 sm:py-5">
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-blue-100 rounded-lg flex items-center justify-center">
              <FileText className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900">Konfigurasi Surat Menyurat</h1>
              <p className="text-slate-500 text-xs sm:text-sm">
                Atur kop surat, format penomoran otomatis, logo, tanda tangan, dan stempel RT/RW
              </p>
            </div>
          </div>
          <Link to="/admin/surat">
            <Button variant="outline" size="sm" className="border-slate-300 text-slate-700">
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Kembali ke Surat Menyurat
            </Button>
          </Link>
        </div>
      </div>

      <form onSubmit={handleSave} className="max-w-5xl mx-auto p-4 sm:p-6 space-y-6">
        {/* 1. Kop Surat & Identitas Wilayah */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Kop Surat &amp; Identitas Wilayah</h2>
              <p className="text-xs text-slate-500">Tampil di bagian atas setiap surat resmi PDF</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Baris 1 (Judul Kop)</Label>
              <Input
                value={form.kop_baris1}
                onChange={(e) => updateField('kop_baris1', e.target.value)}
                placeholder="PENGURUS RT 01 RW 12"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Baris 2 (Nama Cluster / Perumahan)</Label>
              <Input
                value={form.kop_baris2}
                onChange={(e) => updateField('kop_baris2', e.target.value)}
                placeholder="CLUSTER FLOWERVILLE EXTENSION - RELIFE GREENVILLE"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Baris 3 (Desa / Kecamatan / Kabupaten)</Label>
              <Input
                value={form.kop_baris3}
                onChange={(e) => updateField('kop_baris3', e.target.value)}
                placeholder="Desa Ragemanunggal Kec. Setu - Kab. Bekasi"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Baris 4 (Provinsi &amp; Kode Pos)</Label>
              <Input
                value={form.kop_baris4}
                onChange={(e) => updateField('kop_baris4', e.target.value)}
                placeholder="Jawa Barat 17320"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
            <div className="space-y-1.5">
              <Label className="text-xs">Nomor RT</Label>
              <Input value={form.rt} onChange={(e) => updateField('rt', e.target.value)} placeholder="01" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Nomor RW</Label>
              <Input value={form.rw} onChange={(e) => updateField('rw', e.target.value)} placeholder="12" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Kota Penanggalan</Label>
              <Input value={form.kota} onChange={(e) => updateField('kota', e.target.value)} placeholder="Bekasi" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Desa / Kelurahan</Label>
              <Input
                value={form.desa_kelurahan}
                onChange={(e) => updateField('desa_kelurahan', e.target.value)}
                placeholder="Ragemanunggal"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Kecamatan</Label>
              <Input value={form.kecamatan} onChange={(e) => updateField('kecamatan', e.target.value)} placeholder="Setu" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Kabupaten / Kota</Label>
              <Input value={form.kabupaten} onChange={(e) => updateField('kabupaten', e.target.value)} placeholder="Bekasi" />
            </div>
            <div className="space-y-1.5 col-span-2">
              <Label className="text-xs">Nama Perumahan Lengkap (untuk isi paragraf)</Label>
              <Input
                value={form.nama_perumahan_lengkap}
                onChange={(e) => updateField('nama_perumahan_lengkap', e.target.value)}
                placeholder="Relife Greenville Cileungsi Cluster Flowerville Extension"
              />
            </div>
          </div>
        </section>

        {/* 2. Format Penomoran Surat Otomatis */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Hash className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Format Penomoran Surat Otomatis</h2>
              <p className="text-xs text-slate-500">
                Placeholder tersedia: <code>{'{NO}'}</code>, <code>{'{KODE_RT}'}</code>, <code>{'{ROMAWI}'}</code>, <code>{'{BULAN}'}</code>, <code>{'{TAHUN}'}</code>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Kode RT</Label>
              <Input
                value={form.kode_rt}
                onChange={(e) => updateField('kode_rt', e.target.value)}
                placeholder="RT01"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Template Nomor Surat</Label>
              <Input
                value={form.format_nomor}
                onChange={(e) => updateField('format_nomor', e.target.value)}
                placeholder="{NO}/{KODE_RT}/{ROMAWI}/{TAHUN}"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Reset Nomor Urut</Label>
              <Select
                value={form.reset_nomor}
                onValueChange={(v) => updateField('reset_nomor', v as 'bulanan' | 'tahunan')}
              >
                <SelectTrigger className="bg-white border-slate-300">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bulanan">Reset Setiap Bulan (001 tiap awal bulan)</SelectItem>
                  <SelectItem value="tahunan">Reset Setiap Tahun (001 tiap awal tahun)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 flex items-center justify-between">
            <span className="text-xs text-blue-800 font-medium">Preview Hasil Nomor Surat:</span>
            <span className="font-mono text-sm font-bold text-blue-900">{contohNomor}</span>
          </div>
        </section>

        {/* 3. Penandatangan & Aset Gambar (Logo, TTD, Stempel) */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2.5">
            <Stamp className="w-5 h-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-900">Logo, Tanda Tangan &amp; Stempel RT/RW</h2>
              <p className="text-xs text-slate-500">
                Gunakan gambar <strong>PNG transparan</strong> agar TTD dan stempel dapat bertumpuk rapi di PDF.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label className="text-xs">Nama Ketua RT</Label>
              <Input
                value={form.nama_ketua_rt}
                onChange={(e) => updateField('nama_ketua_rt', e.target.value)}
                placeholder="Rizki Febriansyah"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Jabatan Ketua RT</Label>
              <Input
                value={form.jabatan_ketua_rt}
                onChange={(e) => updateField('jabatan_ketua_rt', e.target.value)}
                placeholder="Ketua RT 01"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Nama Ketua RW</Label>
              <Input
                value={form.nama_ketua_rw}
                onChange={(e) => updateField('nama_ketua_rw', e.target.value)}
                placeholder="Masyhuri"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Jabatan Ketua RW</Label>
              <Input
                value={form.jabatan_ketua_rw}
                onChange={(e) => updateField('jabatan_ketua_rw', e.target.value)}
                placeholder="Ketua RW 12"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            <AssetUploader
              label="Logo Kabupaten / Kota"
              hint="Tampil di sudut kiri kop surat"
              assetKey="logo_kabupaten"
              path={form.logo_kabupaten_path}
              perumahanId={profile?.perumahan_id ?? ''}
              onUploaded={(p) => updateField('logo_kabupaten_path', p)}
            />
            <AssetUploader
              label="Logo Perumahan / Cluster"
              hint="Tampil di sudut kanan kop surat"
              assetKey="logo_perumahan"
              path={form.logo_perumahan_path}
              perumahanId={profile?.perumahan_id ?? ''}
              onUploaded={(p) => updateField('logo_perumahan_path', p)}
            />
            <AssetUploader
              label="Tanda Tangan Ketua RT"
              hint="Muncul otomatis setelah Approve RT"
              assetKey="ttd_rt"
              path={form.ttd_rt_path}
              perumahanId={profile?.perumahan_id ?? ''}
              onUploaded={(p) => updateField('ttd_rt_path', p)}
            />
            <AssetUploader
              label="Stempel RT"
              hint="Muncul bersama TTD RT saat Approve RT"
              assetKey="stempel_rt"
              path={form.stempel_rt_path}
              perumahanId={profile?.perumahan_id ?? ''}
              onUploaded={(p) => updateField('stempel_rt_path', p)}
            />
            <AssetUploader
              label="Tanda Tangan Ketua RW"
              hint="Muncul otomatis setelah Approve RW"
              assetKey="ttd_rw"
              path={form.ttd_rw_path}
              perumahanId={profile?.perumahan_id ?? ''}
              onUploaded={(p) => updateField('ttd_rw_path', p)}
            />
            <AssetUploader
              label="Stempel RW"
              hint="Muncul bersama TTD RW saat Approve RW"
              assetKey="stempel_rw"
              path={form.stempel_rw_path}
              perumahanId={profile?.perumahan_id ?? ''}
              onUploaded={(p) => updateField('stempel_rw_path', p)}
            />
          </div>
        </section>

        <div className="flex justify-end">
          <Button
            type="submit"
            disabled={saveSettings.isPending}
            className="bg-blue-600 hover:bg-blue-500 text-white px-6"
          >
            {saveSettings.isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Menyimpan...
              </>
            ) : (
              <>
                <Save className="w-4 h-4 mr-2" />
                Simpan Konfigurasi Surat
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
