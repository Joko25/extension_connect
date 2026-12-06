import { useEffect } from 'react'
import { usePublicPerumahan } from '@/hooks/useSettings'
import { BRAND } from '@/config/brand'

/**
 * Menyesuaikan judul tab dengan perumahan yang sedang dibuka.
 * Warga melihat nama perumahannya sendiri — bukan nama vendor.
 */
export function BrandTitle() {
  const { data: perumahan } = usePublicPerumahan()

  useEffect(() => {
    document.title = perumahan?.nama
      ? `${perumahan.nama} — ${BRAND.name}`
      : `${BRAND.name} — ${BRAND.tagline}`
  }, [perumahan?.nama])

  return null
}
