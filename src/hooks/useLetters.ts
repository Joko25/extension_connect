import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Letter, LetterDataPayload, StatusSurat } from '@/types/database.types'
import type { SuratConfig } from '@/modules/letters/config'
import { generateLetterPdfBlob } from '@/modules/letters/generatePdf'
import { sendNotification } from '@/hooks/useNotifications'

export const GENERATED_PDF_BUCKET = 'generated-pdfs'

export const JENIS_SURAT_LIST = [
  'Surat Keterangan Domisili',
  'Surat Pengantar KTP',
  'Surat Keterangan Usaha (SKU)',
  'Surat Keterangan Kematian',
  'Surat Keterangan Pindah',
  'Surat Pengantar Nikah',
  'Surat Keterangan Tidak Mampu',
  'Lainnya',
] as const

export const JENIS_SURAT_PENGURUS = 'Surat Himbauan / Edaran'

// ─── Query Keys ──────────────────────────────────────────────────────────────

export const letterKeys = {
  all: ['letters'] as const,
  mine: (profileId: string) => [...letterKeys.all, 'mine', profileId] as const,
  list: () => [...letterKeys.all, 'list'] as const,
  pdfUrl: (path: string) => [...letterKeys.all, 'pdf', path] as const,
}

// ─── Types ───────────────────────────────────────────────────────────────────

export interface LetterWithProfile extends Letter {
  profile: { nama_lengkap: string; nik: string; user_id: string }
}

export interface CreateLetterPayload {
  profileId: string
  jenisSurat: string
  keterangan: string
  dataSurat?: LetterDataPayload
  butuhRw?: boolean
}

export interface UpdateLetterStatusPayload {
  letterId: string
  status: StatusSurat
  reviewerId: string
  pdfUrl?: string | null
  catatanPenolakan?: string | null
}

export interface ApproveLetterStagePayload {
  letter: LetterWithProfile
  reviewerId: string
  config: SuratConfig
  butuhRw?: boolean
  manualNomorSurat?: string
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

export function useMyLetters(profileId: string | null | undefined) {
  return useQuery({
    queryKey: letterKeys.mine(profileId ?? ''),
    queryFn: async (): Promise<Letter[]> => {
      const { data, error } = await supabase
        .from('letters')
        .select('*')
        .eq('profile_id', profileId!)
        .order('created_at', { ascending: false })

      if (error) throw new Error(error.message)
      return (data ?? []) as Letter[]
    },
    enabled: !!profileId,
    staleTime: 1000 * 15,
  })
}

export function useAllLetters(status?: StatusSurat) {
  return useQuery({
    queryKey: [...letterKeys.list(), status ?? 'all'],
    queryFn: async (): Promise<LetterWithProfile[]> => {
      let query = supabase
        .from('letters')
        .select(`
          *,
          profile:profiles!letters_profile_id_fkey (
            nama_lengkap,
            nik,
            user_id
          )
        `)
        .order('created_at', { ascending: false })

      if (status) query = query.eq('status', status)

      const { data, error } = await query
      if (error) throw new Error(error.message)
      return (data ?? []) as LetterWithProfile[]
    },
    staleTime: 1000 * 15,
  })
}

export function useLetterPdfUrl(path: string | null | undefined) {
  return useQuery({
    queryKey: letterKeys.pdfUrl(path ?? ''),
    queryFn: async (): Promise<string> => {
      const { data, error } = await supabase.storage
        .from(GENERATED_PDF_BUCKET)
        .createSignedUrl(path!, 60 * 60)

      if (error) throw new Error(error.message)
      return data.signedUrl
    },
    enabled: !!path,
    staleTime: 1000 * 50 * 60,
    gcTime: 1000 * 60 * 60,
  })
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useCreateLetter() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      profileId,
      jenisSurat,
      keterangan,
      dataSurat,
      butuhRw = true,
    }: CreateLetterPayload) => {
      const { error } = await supabase.from('letters').insert({
        profile_id: profileId,
        jenis_surat: jenisSurat,
        keterangan,
        data_surat: dataSurat ?? {},
        butuh_rw: butuhRw,
        status: 'pending',
      })
      if (error) throw new Error(error.message)
    },
    onSuccess: (_data, vars) => {
      qc.invalidateQueries({ queryKey: letterKeys.mine(vars.profileId) })
      qc.invalidateQueries({ queryKey: letterKeys.list() })
      sendNotification({
        title: `Permohonan ${vars.jenisSurat}`,
        body: vars.keterangan,
        url: '/admin/surat',
        type: 'surat',
        roles: ['sekretaris', 'ketua_rt'],
      })
    },
  })
}

/**
 * Tahap 1: Approval RT (Ketua RT / Sekretaris)
 * - Menerbitkan nomor surat otomatis lewat RPC `next_nomor_surat` (reset bulanan/tahunan)
 * - Generate PDF otomatis dengan TTD & Stempel RT
 * - Jika butuhRw = true → status `approved_rt` (menunggu RW); jika false → langsung `approved`
 */
export function useApproveLetterRt() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      letter,
      reviewerId,
      config,
      butuhRw = true,
      manualNomorSurat,
    }: ApproveLetterStagePayload) => {
      let nomorSurat = manualNomorSurat?.trim() || letter.nomor_surat || ''

      if (!nomorSurat) {
        const { data: generatedNo, error: rpcErr } = await supabase.rpc('next_nomor_surat', {
          p_format: config.format_nomor,
          p_kode_rt: config.kode_rt,
          p_reset: config.reset_nomor,
        })
        if (rpcErr) throw new Error(`Gagal membuat nomor surat: ${rpcErr.message}`)
        nomorSurat = String(generatedNo)
      }

      const blob = await generateLetterPdfBlob({
        jenisSurat: letter.jenis_surat,
        keterangan: letter.keterangan,
        nomorSurat,
        tanggalSurat: new Date(),
        namaWarga: letter.profile.nama_lengkap,
        nikWarga: letter.profile.nik,
        data: letter.data_surat ?? {},
        config,
        showRtSignature: true,
        showRwSignature: false,
        butuhRw,
      })

      const pdfPath = `${letter.profile.user_id}/${letter.id}.pdf`
      const { error: upErr } = await supabase.storage
        .from(GENERATED_PDF_BUCKET)
        .upload(pdfPath, blob, { upsert: true, contentType: 'application/pdf' })
      if (upErr) throw new Error(`Gagal mengunggah PDF: ${upErr.message}`)

      const nextStatus: StatusSurat = butuhRw ? 'approved_rt' : 'approved'
      const now = new Date().toISOString()

      const { error: dbErr } = await supabase
        .from('letters')
        .update({
          status: nextStatus,
          nomor_surat: nomorSurat,
          butuh_rw: butuhRw,
          rt_approved_by: reviewerId,
          rt_approved_at: now,
          reviewed_by: reviewerId,
          pdf_url: pdfPath,
        })
        .eq('id', letter.id)

      if (dbErr) throw new Error(dbErr.message)
      return { nomorSurat, pdfPath, status: nextStatus }
    },
    onSuccess: (res, vars) => {
      qc.invalidateQueries({ queryKey: letterKeys.all })
      if (vars.butuhRw !== false) {
        sendNotification({
          title: `Menunggu Approval RW: ${vars.letter.jenis_surat}`,
          body: `Surat No. ${res.nomorSurat} atas nama ${vars.letter.profile.nama_lengkap} telah disetujui RT.`,
          url: '/admin/surat',
          type: 'approval',
          roles: ['ketua_rw'],
        })
      }
      sendNotification({
        title: vars.butuhRw !== false ? 'Surat Disetujui RT' : 'Surat Anda Sudah Selesai!',
        body:
          vars.butuhRw !== false
            ? `${vars.letter.jenis_surat} (${res.nomorSurat}) disetujui RT dan sedang menunggu persetujuan Ketua RW.`
            : `${vars.letter.jenis_surat} (${res.nomorSurat}) sudah selesai dan PDF siap diunduh.`,
        url: '/surat',
        type: 'surat',
        profileIds: [vars.letter.profile_id],
      })
    },
  })
}

/**
 * Tahap 2: Approval RW (Ketua RW / Ketua RT)
 * - Regenerate PDF final dengan TTD & Stempel RT + TTD & Stempel RW
 * - Status berubah menjadi `approved` (selesai & siap diunduh warga)
 */
export function useApproveLetterRw() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ letter, reviewerId, config }: ApproveLetterStagePayload) => {
      const nomorSurat = letter.nomor_surat || ''
      const tanggalSurat = letter.rt_approved_at ? new Date(letter.rt_approved_at) : new Date()

      const blob = await generateLetterPdfBlob({
        jenisSurat: letter.jenis_surat,
        keterangan: letter.keterangan,
        nomorSurat,
        tanggalSurat,
        namaWarga: letter.profile.nama_lengkap,
        nikWarga: letter.profile.nik,
        data: letter.data_surat ?? {},
        config,
        showRtSignature: true,
        showRwSignature: true,
        butuhRw: true,
      })

      const pdfPath = `${letter.profile.user_id}/${letter.id}.pdf`
      const { error: upErr } = await supabase.storage
        .from(GENERATED_PDF_BUCKET)
        .upload(pdfPath, blob, { upsert: true, contentType: 'application/pdf' })
      if (upErr) throw new Error(`Gagal mengunggah PDF final: ${upErr.message}`)

      const now = new Date().toISOString()
      const { error: dbErr } = await supabase
        .from('letters')
        .update({
          status: 'approved',
          rw_approved_by: reviewerId,
          rw_approved_at: now,
          reviewed_by: reviewerId,
          pdf_url: pdfPath,
        })
        .eq('id', letter.id)

      if (dbErr) throw new Error(dbErr.message)
      return { pdfPath }
    },
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: letterKeys.all })
      sendNotification({
        title: 'Surat Resmi Siap Diunduh!',
        body: `${vars.letter.jenis_surat} (${vars.letter.nomor_surat ?? ''}) telah disetujui Ketua RT & RW.`,
        url: '/surat',
        type: 'approval',
        profileIds: [vars.letter.profile_id],
      })
    },
  })
}

/**
 * Generate ulang PDF untuk surat yang sudah di-approve (RT / Final)
 * tanpa perlu membuat permohonan surat baru — berguna setelah update logo/kop/TTD/stempel.
 */
export function useRegenerateLetterPdf() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      letter,
      config,
    }: {
      letter: LetterWithProfile
      config: SuratConfig
    }) => {
      const showRtSignature = letter.status === 'approved_rt' || letter.status === 'approved'
      const showRwSignature = letter.status === 'approved' && letter.butuh_rw !== false
      const tanggalSurat = letter.rt_approved_at ? new Date(letter.rt_approved_at) : new Date(letter.created_at)

      const blob = await generateLetterPdfBlob({
        jenisSurat: letter.jenis_surat,
        keterangan: letter.keterangan,
        nomorSurat: letter.nomor_surat || '',
        tanggalSurat,
        namaWarga: letter.profile.nama_lengkap,
        nikWarga: letter.profile.nik,
        data: letter.data_surat ?? {},
        config,
        showRtSignature,
        showRwSignature,
        butuhRw: letter.butuh_rw !== false,
      })

      const pdfPath = `${letter.profile.user_id}/${letter.id}.pdf`
      const { error: upErr } = await supabase.storage
        .from(GENERATED_PDF_BUCKET)
        .upload(pdfPath, blob, { upsert: true, contentType: 'application/pdf' })
      if (upErr) throw new Error(`Gagal mengunggah PDF ulang: ${upErr.message}`)

      if (!letter.pdf_url) {
        await supabase.from('letters').update({ pdf_url: pdfPath }).eq('id', letter.id)
      }
      return { pdfPath }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: letterKeys.all })
    },
  })
}

export function useUpdateLetterStatus() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      letterId,
      status,
      reviewerId,
      pdfUrl,
      catatanPenolakan,
    }: UpdateLetterStatusPayload) => {
      const { error } = await supabase
        .from('letters')
        .update({
          status,
          reviewed_by: reviewerId,
          ...(pdfUrl !== undefined ? { pdf_url: pdfUrl } : {}),
          ...(catatanPenolakan !== undefined ? { catatan_penolakan: catatanPenolakan } : {}),
        })
        .eq('id', letterId)

      if (error) throw new Error(error.message)
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: letterKeys.all })
    },
  })
}
