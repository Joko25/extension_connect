import { jsPDF } from 'jspdf'
import { loadLetterAssetDataUrl } from './config'
import {
  buildLetterContent,
  formatTanggalIndonesia,
  type LetterRenderInput,
} from './templates'

export interface GenerateLetterPdfOptions extends LetterRenderInput {
  /** Tampilkan TTD & Stempel RT (true setelah approve RT) */
  showRtSignature: boolean
  /** Tampilkan TTD & Stempel RW (true setelah approve RW) */
  showRwSignature: boolean
  /** Apakah blok Mengetahui Ketua RW ditampilkan */
  butuhRw?: boolean
}

function getImageFormat(dataUrl: string): 'PNG' | 'JPEG' {
  return dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')
    ? 'JPEG'
    : 'PNG'
}

/**
 * Menghasilkan file PDF A4 resmi sesuai contoh Kop Surat RT01 & contoh surat di src/assets/example.
 * Mengembalikan Blob siap unggah ke Supabase Storage (`generated-pdfs`) atau unduh langsung.
 */
export async function generateLetterPdfBlob(
  options: GenerateLetterPdfOptions
): Promise<Blob> {
  const { config, nomorSurat, tanggalSurat, showRtSignature, showRwSignature, butuhRw = true } = options
  const content = buildLetterContent(options)

  // Muat aset gambar secara paralel
  const [
    logoKab,
    logoPerum,
    ttdRt,
    stempelRt,
    ttdRw,
    stempelRw,
  ] = await Promise.all([
    loadLetterAssetDataUrl(config.logo_kabupaten_path),
    loadLetterAssetDataUrl(config.logo_perumahan_path),
    showRtSignature ? loadLetterAssetDataUrl(config.ttd_rt_path) : Promise.resolve(null),
    showRtSignature ? loadLetterAssetDataUrl(config.stempel_rt_path) : Promise.resolve(null),
    showRwSignature && butuhRw ? loadLetterAssetDataUrl(config.ttd_rw_path) : Promise.resolve(null),
    showRwSignature && butuhRw ? loadLetterAssetDataUrl(config.stempel_rw_path) : Promise.resolve(null),
  ])

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const pageWidth = 210
  const marginX = 22
  const contentWidth = pageWidth - marginX * 2
  let y = 14

  // ─── 1. KOP SURAT ──────────────────────────────────────────
  if (logoKab) {
    try {
      doc.addImage(logoKab, getImageFormat(logoKab), marginX, y, 22, 22, undefined, 'FAST')
    } catch { /* abaikan gambar rusak */ }
  }

  if (logoPerum) {
    try {
      doc.addImage(logoPerum, getImageFormat(logoPerum), pageWidth - marginX - 28, y, 28, 22, undefined, 'FAST')
    } catch { /* abaikan gambar rusak */ }
  }

  const centerX = pageWidth / 2
  doc.setTextColor(15, 23, 42)
  doc.setFont('times', 'bold')
  doc.setFontSize(14)
  doc.text(config.kop_baris1 || 'PENGURUS RT 01 RW 12', centerX, y + 6, { align: 'center' })

  doc.setTextColor(22, 101, 52) // hijau gelap seperti contoh Kop Surat RT01
  doc.setFont('times', 'bolditalic')
  doc.setFontSize(9.5)
  doc.text(config.kop_baris2 || '', centerX, y + 11.5, { align: 'center' })

  doc.setTextColor(15, 23, 42)
  doc.setFont('times', 'italic')
  doc.setFontSize(9.5)
  if (config.kop_baris3) {
    doc.text(config.kop_baris3, centerX, y + 16.5, { align: 'center' })
  }
  if (config.kop_baris4) {
    doc.text(config.kop_baris4, centerX, y + 21, { align: 'center' })
  }

  y += 26
  doc.setDrawColor(30, 41, 59)
  doc.setLineWidth(0.5)
  doc.line(marginX, y, pageWidth - marginX, y)
  doc.setLineWidth(0.2)
  doc.line(marginX, y + 1, pageWidth - marginX, y + 1)

  y += 11

  const tanggalStr = `${config.kota || 'Bekasi'}, ${formatTanggalIndonesia(tanggalSurat)}`

  // ─── 2. HEADER SURAT (GAYA TENGAH vs GAYA FORMAL) ──────────
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(15, 23, 42)

  if (content.style === 'centered') {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    const judul = content.judul || 'SURAT PENGANTAR'
    doc.text(judul, centerX, y, { align: 'center' })
    const judulW = doc.getTextWidth(judul)
    doc.setLineWidth(0.4)
    doc.line(centerX - judulW / 2, y + 1.2, centerX + judulW / 2, y + 1.2)

    y += 6
    doc.setFontSize(10.5)
    doc.text(nomorSurat || 'DRAFT / BELUM BERNOMOR', centerX, y, { align: 'center' })

    y += 10
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.text(tanggalStr, pageWidth - marginX, y, { align: 'right' })
    y += 8
  } else {
    // Gaya Formal (SKU / Himbauan)
    doc.setFontSize(10)
    doc.text(tanggalStr, pageWidth - marginX, y, { align: 'right' })
    y += 7

    const metaLabelX = marginX
    const metaColonX = marginX + 24
    const metaValX = marginX + 28

    doc.text('No', metaLabelX, y)
    doc.text(':', metaColonX, y)
    doc.text(nomorSurat || 'DRAFT / BELUM BERNOMOR', metaValX, y)
    y += 6

    doc.text('Perihal', metaLabelX, y)
    doc.text(':', metaColonX, y)
    doc.setFont('helvetica', 'bold')
    const perihal = content.perihal || options.jenisSurat
    const perihalLines = doc.splitTextToSize(perihal, contentWidth - 28)
    doc.text(perihalLines, metaValX, y)
    y += perihalLines.length * 5.2 + 5

    doc.setFont('helvetica', 'normal')
    if (content.kepada) {
      doc.text('Kepada :', marginX, y)
      y += 5.5
      doc.setFont('helvetica', 'bold')
      doc.text(content.kepada, marginX, y)
      doc.setFont('helvetica', 'normal')
      y += 9
    }

    if (content.salamPembuka) {
      doc.text(content.salamPembuka, marginX, y)
      y += 8
    }
  }

  // ─── 3. PEMBUKA ────────────────────────────────────────────
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  if (content.pembuka) {
    const pembukaLines = doc.splitTextToSize(content.pembuka, contentWidth)
    doc.text(pembukaLines, marginX, y)
    y += pembukaLines.length * 5.5 + 4
  }

  // ─── 4. BIODATA WARGA ──────────────────────────────────────
  const labelW = 42
  if (content.biodata.length > 0) {
    for (const row of content.biodata) {
      const valLines = doc.splitTextToSize(row.value || '-', contentWidth - labelW - 5)
      doc.text(row.label, marginX, y)
      doc.text(':', marginX + labelW, y)
      doc.text(valLines, marginX + labelW + 4, y)
      y += Math.max(valLines.length * 5.2, 6)
    }
    y += 5
  }

  // ─── 5. PARAGRAF ISI ───────────────────────────────────────
  for (const para of content.isiParagraf) {
    const lines = doc.splitTextToSize(para, contentWidth)
    doc.text(lines, marginX, y)
    y += lines.length * 5.4 + 4
  }

  // ─── 6. DETAIL TAMBAHAN (Kematian / Pindah) ────────────────
  if (content.detailTambahan && content.detailTambahan.length > 0) {
    y += 1
    for (const row of content.detailTambahan) {
      const valLines = doc.splitTextToSize(row.value || '-', contentWidth - labelW - 5)
      doc.text(row.label, marginX, y)
      doc.text(':', marginX + labelW, y)
      doc.text(valLines, marginX + labelW + 4, y)
      y += Math.max(valLines.length * 5.2, 6)
    }
    y += 5
  }

  // ─── 7. PENUTUP ────────────────────────────────────────────
  if (content.penutup) {
    const penutupLines = doc.splitTextToSize(content.penutup, contentWidth)
    doc.text(penutupLines, marginX, y)
    y += penutupLines.length * 5.4 + 12
  }

  // Pastikan blok TTD tidak terpotong di batas halaman
  if (y > 235) {
    doc.addPage()
    y = 25
  }

  // ─── 8. BLOK TANDA TANGAN & STEMPEL RT / RW ────────────────
  const leftCenterX = marginX + 32
  const rightCenterX = pageWidth - marginX - 32
  const sigTopY = y + 2

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.text('Hormat kami,', leftCenterX, sigTopY, { align: 'center' })
  if (butuhRw) {
    doc.text('Mengetahui,', rightCenterX, sigTopY, { align: 'center' })
  }

  // Overlay Stempel & TTD RT (muncul setelah approve RT)
  if (stempelRt) {
    try {
      doc.addImage(stempelRt, getImageFormat(stempelRt), leftCenterX - 24, sigTopY + 3, 44, 19, undefined, 'FAST')
    } catch { /* ignore */ }
  }
  if (ttdRt) {
    try {
      doc.addImage(ttdRt, getImageFormat(ttdRt), leftCenterX - 18, sigTopY + 2, 36, 20, undefined, 'FAST')
    } catch { /* ignore */ }
  }

  // Overlay Stempel & TTD RW (muncul setelah approve RW)
  if (butuhRw) {
    if (stempelRw) {
      try {
        doc.addImage(stempelRw, getImageFormat(stempelRw), rightCenterX - 24, sigTopY + 3, 44, 19, undefined, 'FAST')
      } catch { /* ignore */ }
    }
    if (ttdRw) {
      try {
        doc.addImage(ttdRw, getImageFormat(ttdRw), rightCenterX - 18, sigTopY + 2, 36, 20, undefined, 'FAST')
      } catch { /* ignore */ }
    }
  }

  const nameY = sigTopY + 26
  doc.setFont('helvetica', 'bold')
  doc.text(config.nama_ketua_rt || 'Ketua RT', leftCenterX, nameY, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.text(config.jabatan_ketua_rt || `Ketua RT ${config.rt}`, leftCenterX, nameY + 5, { align: 'center' })

  if (butuhRw) {
    doc.setFont('helvetica', 'bold')
    doc.text(config.nama_ketua_rw || 'Ketua RW', rightCenterX, nameY, { align: 'center' })
    doc.setFont('helvetica', 'normal')
    doc.text(config.jabatan_ketua_rw || `Ketua RW ${config.rw}`, rightCenterX, nameY + 5, { align: 'center' })
  }

  return doc.output('blob')
}
