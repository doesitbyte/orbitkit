import { AU_KM, EARTH_MASS, KM_PER_S_PER_AU_PER_DAY, SOLAR_MASS_KG, YEAR_DAYS } from '../sim/constants'
import type { Units } from '../store/ui'

export function fmtNum(v: number, digits = 3): string {
  if (!Number.isFinite(v)) return '∞'
  if (v === 0) return '0'
  const a = Math.abs(v)
  if (a >= 1e6 || a < 1e-3) return v.toExponential(digits - 1).replace('e+', 'e')
  return Number(v.toPrecision(digits)).toLocaleString('en-US', { maximumFractionDigits: 6 })
}

export function fmtSimTime(days: number): string {
  const year = Math.floor(days / YEAR_DAYS)
  const day = Math.floor(days - year * YEAR_DAYS)
  return `Year ${year} · Day ${day}`
}

export function fmtSpeed(daysPerSec: number): string {
  if (daysPerSec >= YEAR_DAYS) return `${fmtNum(daysPerSec / YEAR_DAYS, 2)} yr/s`
  if (daysPerSec >= 1) return `${fmtNum(daysPerSec, 2)} days/s`
  return `${fmtNum(daysPerSec * 24, 2)} h/s`
}

export function fmtDuration(days: number, units: Units): string {
  if (!Number.isFinite(days)) return '∞'
  if (units === 'si') return `${fmtNum(days * 86400)} s`
  if (days >= YEAR_DAYS) return `${fmtNum(days / YEAR_DAYS)} yr`
  if (days >= 1) return `${fmtNum(days)} days`
  return `${fmtNum(days * 24)} h`
}

export function fmtMass(mSun: number, units: Units): string {
  if (units === 'si') return `${fmtNum(mSun * SOLAR_MASS_KG)} kg`
  if (mSun >= 0.01) return `${fmtNum(mSun)} M☉`
  return `${fmtNum(mSun / EARTH_MASS)} M⊕`
}

export function fmtDistance(au: number, units: Units): string {
  if (!Number.isFinite(au)) return '∞'
  if (units === 'si') return `${fmtNum(au * AU_KM * 1000)} m`
  if (au >= 0.01) return `${fmtNum(au)} AU`
  return `${fmtNum(au * AU_KM)} km`
}

export function fmtSpeedKms(auPerDay: number, units: Units): string {
  const kms = auPerDay * KM_PER_S_PER_AU_PER_DAY
  return units === 'si' ? `${fmtNum(kms * 1000)} m/s` : `${fmtNum(kms)} km/s`
}

export function fmtAngle(rad: number): string {
  return `${fmtNum((rad * 180) / Math.PI, 3)}°`
}

/** Unit conversion for editable fields: display value ↔ simulation value. */
export interface FieldUnit {
  label: string
  toDisplay: (sim: number) => number
  fromDisplay: (display: number) => number
}

export const massUnit = (units: Units, mSun: number): FieldUnit => {
  if (units === 'si') return { label: 'kg', toDisplay: (m) => m * SOLAR_MASS_KG, fromDisplay: (d) => d / SOLAR_MASS_KG }
  if (mSun >= 0.01) return { label: 'M☉', toDisplay: (m) => m, fromDisplay: (d) => d }
  return { label: 'M⊕', toDisplay: (m) => m / EARTH_MASS, fromDisplay: (d) => d * EARTH_MASS }
}

export const radiusUnit = (units: Units): FieldUnit =>
  units === 'si'
    ? { label: 'm', toDisplay: (r) => r * AU_KM * 1000, fromDisplay: (d) => d / (AU_KM * 1000) }
    : { label: 'km', toDisplay: (r) => r * AU_KM, fromDisplay: (d) => d / AU_KM }

export const positionUnit = (units: Units, magnitudeAU = 1): FieldUnit => {
  if (units === 'si') return { label: 'm', toDisplay: (r) => r * AU_KM * 1000, fromDisplay: (d) => d / (AU_KM * 1000) }
  if (magnitudeAU < 0.01) return { label: 'km', toDisplay: (r) => r * AU_KM, fromDisplay: (d) => d / AU_KM }
  return { label: 'AU', toDisplay: (r) => r, fromDisplay: (d) => d }
}

export const velocityUnit = (units: Units): FieldUnit =>
  units === 'si'
    ? { label: 'm/s', toDisplay: (v) => v * KM_PER_S_PER_AU_PER_DAY * 1000, fromDisplay: (d) => d / (KM_PER_S_PER_AU_PER_DAY * 1000) }
    : { label: 'km/s', toDisplay: (v) => v * KM_PER_S_PER_AU_PER_DAY, fromDisplay: (d) => d / KM_PER_S_PER_AU_PER_DAY }
