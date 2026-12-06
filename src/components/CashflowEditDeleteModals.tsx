import { useEffect, useState } from 'react'
import { ArrowUpRight, ArrowDownRight, Loader2, Trash2 } from 'lucide-react'
import { useDeleteCashflow, useUpdateCashflow } from '@/hooks/useCashflow'
import { formatRupiahInput, parseRupiahInput } from '@/lib/utils'
import { toast } from '@/hooks/useToast'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Cashflow, TipeCashflow } from '@/types/database.types'

export function EditCashflowModal({
  item,
  onClose,
}: {
  item: Cashflow | null
  onClose: () => void
}) {
  const [tipe, setTipe] = useState<TipeCashflow>('keluar')
  const [nominal, setNominal] = useState('')
  const [keterangan, setKeterangan] = useState('')
  const [tanggal, setTanggal] = useState('')

  const updateMutation = useUpdateCashflow()

  useEffect(() => {
    if (item) {
      setTipe(item.tipe)
      setNominal(String(Math.round(Number(item.nominal) || 0)))
      setKeterangan(item.keterangan)
      setTanggal(item.tanggal.slice(0, 10))
    }
  }, [item])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!item) return
    const numNominal = Number(nominal)
    if (isNaN(numNominal) || numNominal <= 0) {
      toast({ title: 'Nominal tidak valid', variant: 'destructive' })
      return
    }
    if (!keterangan.trim()) {
      toast({ title: 'Keterangan wajib diisi', variant: 'destructive' })
      return
    }

    try {
      await updateMutation.mutateAsync({
        id: item.id,
        tipe,
        nominal: numNominal,
        keterangan: keterangan.trim(),
        tanggal,
      })
      toast({
        title: 'Transaksi diperbarui',
        description: `Data kas sebesar Rp ${numNominal.toLocaleString('id-ID')} berhasil disimpan.`,
      })
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal memperbarui transaksi',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={!!item} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Transaksi Kas</DialogTitle>
          <DialogDescription className="text-slate-500">
            Perbarui jenis, nominal, keterangan, atau tanggal transaksi.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-1">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Jenis Transaksi</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTipe('masuk')}
                className={`py-2 px-3 rounded-lg text-sm font-medium border flex items-center justify-center gap-1.5 transition-all ${
                  tipe === 'masuk'
                    ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                }`}
              >
                <ArrowUpRight className="w-4 h-4" />
                Pemasukan
              </button>
              <button
                type="button"
                onClick={() => setTipe('keluar')}
                className={`py-2 px-3 rounded-lg text-sm font-medium border flex items-center justify-center gap-1.5 transition-all ${
                  tipe === 'keluar'
                    ? 'bg-rose-500/15 border-rose-500/50 text-rose-700 font-semibold'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:bg-slate-100'
                }`}
              >
                <ArrowDownRight className="w-4 h-4" />
                Pengeluaran
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Nominal (Rp)</Label>
            <Input
              inputMode="numeric"
              value={formatRupiahInput(nominal)}
              onChange={(e) => setNominal(parseRupiahInput(e.target.value))}
              className="bg-slate-50 border-slate-300 font-semibold"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Keterangan</Label>
            <Input
              value={keterangan}
              onChange={(e) => setKeterangan(e.target.value)}
              className="bg-slate-50 border-slate-300"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Tanggal</Label>
            <Input
              type="date"
              value={tanggal}
              onChange={(e) => setTanggal(e.target.value)}
              className="bg-slate-50 border-slate-300"
            />
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Batal
            </Button>
            <Button
              type="submit"
              disabled={updateMutation.isPending}
              className="bg-blue-600 hover:bg-blue-500 text-white"
            >
              {updateMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                'Simpan Perubahan'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function DeleteCashflowModal({
  item,
  onClose,
}: {
  item: Cashflow | null
  onClose: () => void
}) {
  const deleteMutation = useDeleteCashflow()

  async function handleDelete() {
    if (!item) return
    try {
      await deleteMutation.mutateAsync(item.id)
      toast({
        title: 'Transaksi dihapus',
        description: `"${item.keterangan}" telah dihapus dari catatan kas.`,
      })
      onClose()
    } catch (err) {
      toast({
        title: 'Gagal menghapus transaksi',
        description: err instanceof Error ? err.message : 'Terjadi kesalahan',
        variant: 'destructive',
      })
    }
  }

  return (
    <Dialog open={!!item} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-white border-slate-200 text-slate-900 max-w-sm">
        <DialogHeader>
          <DialogTitle>Hapus Transaksi Kas?</DialogTitle>
          <DialogDescription className="text-slate-500">
            Tindakan ini akan menghapus catatan transaksi dari kas dan memperbarui total saldo secara otomatis.
          </DialogDescription>
        </DialogHeader>

        {item && (
          <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm space-y-1">
            <p className="font-semibold text-slate-900">{item.keterangan}</p>
            <p className="text-xs text-slate-600">
              {item.tipe === 'masuk' ? 'Pemasukan' : 'Pengeluaran'} ·{' '}
              <span className="font-mono font-bold">
                Rp {Number(item.nominal).toLocaleString('id-ID')}
              </span>
            </p>
          </div>
        )}

        <DialogFooter className="gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="button"
            disabled={deleteMutation.isPending}
            onClick={handleDelete}
            className="bg-red-600 hover:bg-red-500 text-white"
          >
            {deleteMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <Trash2 className="w-4 h-4 mr-1.5" />
                Hapus Transaksi
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
