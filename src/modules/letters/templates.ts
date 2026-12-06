import type { LetterDataPayload } from '@/types/database.types'
import type { SuratConfig } from './config'

export type LetterStyle = 'centered' | 'formal'

export interface LetterFieldRow {
  label: string
  value: string
}

export interface RenderedLetterContent {
  style: LetterStyle
  /** Judul besar di tengah untuk style === 'centered' */
  judul?: string
  /** Perihal & Kepada untuk style === 'formal' */
  perihal?: string
  kepada?: string
  salamPembuka?: string
  /** Paragraf pembuka sebelum biodata */
  pembuka: string
  /** Baris biodata (Nama, TTL, NIK, dll.) */
  biodata: LetterFieldRow[]
  /** Paragraf setelah biodata */
  isiParagraf: string[]
  /** Baris tambahan setelah isi (mis. detail kematian / pindah) */
  detailTambahan?: LetterFieldRow[]
  /** Paragraf penutup */
  penutup: string
}

export interface LetterRenderInput {
  jenisSurat: string
  keterangan: string
  nomorSurat: string
  tanggalSurat: Date
  namaWarga: string
  nikWarga: string
  data: LetterDataPayload
  config: SuratConfig
}

export function formatTanggalIndonesia(date: Date): string {
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}

function buildAlamatBlok(data: LetterDataPayload, cfg: SuratConfig): string {
  const blok = data.blok_rumah && data.no_rumah
    ? `Blok ${data.blok_rumah} No. ${data.no_rumah}`
    : data.blok_rumah || ''
  const parts = [
    cfg.nama_perumahan_lengkap,
    blok,
    `RT. ${cfg.rt}/RW. ${cfg.rw}`,
    cfg.desa_kelurahan ? `Desa/Kel. ${cfg.desa_kelurahan}` : '',
  ].filter(Boolean)
  return parts.join(' ')
}

function buildBiodataRows(input: LetterRenderInput, includeAlamat = true): LetterFieldRow[] {
  const d = input.data ?? {}
  const ttl = [d.tempat_lahir, d.tanggal_lahir].filter(Boolean).join(', ') || '-'
  const rows: LetterFieldRow[] = [
    { label: 'Nama', value: input.namaWarga || '-' },
    { label: 'Tempat/ Tgl. Lahir', value: ttl },
    { label: 'Jenis Kelamin', value: d.jenis_kelamin || '-' },
    { label: 'Agama', value: d.agama || '-' },
    { label: 'Kewarganegaraan', value: d.kewarganegaraan || 'Indonesia' },
    { label: 'NIK', value: input.nikWarga || '-' },
  ]
  if (includeAlamat) {
    rows.push({
      label: 'Alamat',
      value: d.alamat_ktp || buildAlamatBlok(d, input.config),
    })
  }
  rows.push({ label: 'Pekerjaan', value: d.pekerjaan || '-' })
  return rows
}

/**
 * Menghasilkan susunan teks surat resmi sesuai kategori dan contoh PDF di src/assets/example.
 */
export function buildLetterContent(input: LetterRenderInput): RenderedLetterContent {
  const { jenisSurat, keterangan, data, config } = input
  const alamatLingkungan = buildAlamatBlok(data ?? {}, config)
  const wilayah = `RT ${config.rt} / RW ${config.rw} Desa ${config.desa_kelurahan}, ${config.nama_perumahan_lengkap}, Kecamatan ${config.kecamatan}, Kabupaten ${config.kabupaten}`

  switch (jenisSurat) {
    case 'Surat Keterangan Domisili':
      return {
        style: 'centered',
        judul: 'SURAT PENGANTAR',
        pembuka: 'Dengan ini kami menerangkan bahwa:',
        biodata: buildBiodataRows(input, true),
        isiParagraf: [
          `Adalah benar yang bersangkutan merupakan warga yang berdomisili di ${alamatLingkungan}, dan dengan ini memerlukan Surat Pengantar Domisili${keterangan ? ` untuk keperluan ${keterangan}` : ''}.`,
        ],
        penutup:
          'Demikian surat pengantar ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
      }

    case 'Surat Pengantar KTP':
      return {
        style: 'centered',
        judul: 'SURAT PENGANTAR KTP',
        pembuka: `Yang bertanda tangan di bawah ini, Pengurus ${wilayah}, menerangkan bahwa:`,
        biodata: buildBiodataRows(input, true),
        isiParagraf: [
          `Adalah benar warga kami yang bertempat tinggal di ${alamatLingkungan}. Surat pengantar ini diberikan kepada yang bersangkutan sebagai kelengkapan administrasi pengurusan Kartu Tanda Penduduk (KTP) di tingkat Desa/Kelurahan dan Kecamatan${keterangan ? ` (${keterangan})` : ''}.`,
        ],
        penutup:
          'Demikian surat pengantar ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
      }

    case 'Surat Keterangan Usaha':
    case 'Surat Keterangan Usaha (SKU)': {
      const namaUsaha = data?.nama_usaha?.trim() || keterangan || '-'
      return {
        style: 'formal',
        perihal: 'Surat Pengantar Pembuatan Surat Keterangan Usaha (SKU)',
        kepada: `Yth. Kepala Desa ${config.desa_kelurahan}`,
        salamPembuka: 'Dengan Hormat,',
        pembuka: `Yang bertanda tangan di bawah ini, kami Pengurus ${wilayah}, menerangkan bahwa:`,
        biodata: buildBiodataRows(input, true),
        isiParagraf: [
          `Yang bersangkutan adalah benar memiliki usaha bernama "${namaUsaha}" yang berdomisili di ${alamatLingkungan}.`,
          'Surat pengantar ini diberikan sebagai kelengkapan administrasi untuk keperluan Pembuatan Surat Keterangan Usaha (SKU) di tingkat Desa/Kelurahan.',
        ],
        penutup:
          'Demikian surat pengantar ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya. Atas perhatian dan kerjasamanya kami ucapkan terima kasih.',
      }
    }

    case 'Surat Keterangan Kematian':
      return {
        style: 'centered',
        judul: 'SURAT KETERANGAN KEMATIAN',
        pembuka: `Yang bertanda tangan di bawah ini Ketua RT ${config.rt}/RW ${config.rw} ${config.nama_perumahan_lengkap} Desa ${config.desa_kelurahan} Kec. ${config.kecamatan} Kab. ${config.kabupaten} menerangkan bahwa:`,
        biodata: buildBiodataRows(input, false),
        isiParagraf: ['Adalah benar warga kami yang telah meninggal dunia pada:'],
        detailTambahan: [
          { label: 'Pada hari / tanggal', value: data?.hari_meninggal || '-' },
          { label: 'Sebab meninggal', value: data?.sebab_meninggal || keterangan || '-' },
          { label: 'Di', value: data?.tempat_meninggal || '-' },
        ],
        penutup:
          'Demikian surat keterangan kematian ini kami buat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
      }

    case 'Surat Keterangan Pindah':
      return {
        style: 'centered',
        judul: 'SURAT KETERANGAN PINDAH',
        pembuka: `Yang bertanda tangan di bawah ini, Pengurus ${wilayah}, menerangkan bahwa:`,
        biodata: buildBiodataRows(input, true),
        isiParagraf: [
          `Adalah benar warga kami yang sebelumnya berdomisili di ${alamatLingkungan}, dan bermaksud mengurus surat keterangan pindah tempat tinggal dengan rincian sebagai berikut:`,
        ],
        detailTambahan: [
          { label: 'Alamat Tujuan Pindah', value: data?.alamat_tujuan || '-' },
          { label: 'Alasan Pindah', value: data?.alasan_pindah || keterangan || '-' },
          { label: 'Jumlah Pengikut', value: data?.jumlah_pengikut || '0 orang' },
        ],
        penutup:
          'Demikian surat keterangan pindah ini dibuat dengan sebenarnya sebagai pengantar administrasi kependudukan di tingkat Desa/Kelurahan dan instansi terkait.',
      }

    case 'Surat Pengantar Nikah':
      return {
        style: 'centered',
        judul: 'SURAT PENGANTAR NIKAH',
        pembuka: `Yang bertanda tangan di bawah ini, Pengurus ${wilayah}, menerangkan bahwa:`,
        biodata: buildBiodataRows(input, true),
        isiParagraf: [
          `Adalah benar warga kami yang berdomisili di ${alamatLingkungan}. Surat pengantar ini diberikan kepada yang bersangkutan sebagai kelengkapan administrasi pengurusan berkas pernikahan (N1–N4) di tingkat Desa/Kelurahan dan Kantor Urusan Agama (KUA)${keterangan ? ` — ${keterangan}` : ''}.`,
        ],
        penutup:
          'Demikian surat pengantar nikah ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
      }

    case 'Surat Keterangan Tidak Mampu':
      return {
        style: 'centered',
        judul: 'SURAT KETERANGAN TIDAK MAMPU',
        pembuka: `Yang bertanda tangan di bawah ini, Pengurus ${wilayah}, menerangkan bahwa:`,
        biodata: buildBiodataRows(input, true),
        isiParagraf: [
          `Adalah benar warga kami yang berdomisili di ${alamatLingkungan} dan termasuk keluarga kurang mampu secara ekonomi.`,
          `Surat pengantar ini diberikan sebagai kelengkapan administrasi pembuatan Surat Keterangan Tidak Mampu (SKTM) di tingkat Desa/Kelurahan${keterangan ? ` untuk keperluan ${keterangan}` : ''}.`,
        ],
        penutup:
          'Demikian surat keterangan ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
      }

    case 'Surat Himbauan / Edaran': {
      const paragrafIsi = (data?.isi_surat || keterangan || '')
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
      return {
        style: 'formal',
        perihal: data?.perihal || keterangan || 'Himbauan Pengurus RT/RW',
        kepada: data?.kepada || `Yth. Bapak/Ibu Warga RT ${config.rt} RW ${config.rw} ${config.desa_kelurahan}`,
        salamPembuka: 'Dengan Hormat,',
        pembuka: '',
        biodata: [],
        isiParagraf: paragrafIsi.length > 0 ? paragrafIsi : [keterangan],
        penutup:
          'Atas perhatian dan kerjasama Bapak/Ibu/Saudara/i, kami ucapkan terima kasih.',
      }
    }

    default:
      return {
        style: 'centered',
        judul: 'SURAT PENGANTAR',
        pembuka: `Dengan ini kami Pengurus ${wilayah} menerangkan bahwa:`,
        biodata: buildBiodataRows(input, true),
        isiParagraf: [
          `Adalah benar yang bersangkutan merupakan warga ${alamatLingkungan}, dan memerlukan surat pengantar ini untuk keperluan: ${keterangan || jenisSurat}.`,
        ],
        penutup:
          'Demikian surat pengantar ini dibuat dengan sebenarnya untuk dapat dipergunakan sebagaimana mestinya.',
      }
  }
}
