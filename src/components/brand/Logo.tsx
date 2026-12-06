import { BRAND } from '@/config/brand'

interface LogoMarkProps {
  size?: number
  /** `color` untuk latar terang, `white` untuk latar berwarna. */
  variant?: 'color' | 'white'
  className?: string
}

/** Ikon saja — rumah dengan centang (kas terverifikasi). */
export function LogoMark({ size = 36, variant = 'color', className }: LogoMarkProps) {
  const src = variant === 'white' ? '/logo-mark-white.svg' : BRAND.logo.mark
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      className={className}
      style={{ width: size, height: size, display: 'block' }}
    />
  )
}

interface LogoProps {
  size?: number
  variant?: 'color' | 'white'
  /** Baris kedua di bawah nama. `null` untuk menyembunyikan. */
  subtitle?: string | null
  className?: string
}

/** Lockup: ikon + nama merek (+ tagline). */
export function Logo({ size = 36, variant = 'color', subtitle, className }: LogoProps) {
  const isWhite = variant === 'white'
  const sub = subtitle === undefined ? BRAND.tagline : subtitle

  return (
    <div className={`flex items-center gap-2.5 min-w-0 ${className ?? ''}`}>
      <LogoMark size={size} variant={variant} className="shrink-0" />
      <div className="min-w-0">
        <p
          className={`font-bold leading-tight truncate ${isWhite ? 'text-white' : 'text-slate-900'}`}
          style={{ fontSize: Math.round(size * 0.42) }}
        >
          {BRAND.name}
        </p>
        {sub && (
          <p
            className={`leading-tight truncate ${isWhite ? 'text-blue-100' : 'text-slate-500'}`}
            style={{ fontSize: Math.round(size * 0.28) }}
          >
            {sub}
          </p>
        )}
      </div>
    </div>
  )
}
