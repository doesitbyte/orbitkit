// Simulation units: length = AU, mass = solar masses (M☉), time = days.

/** Gravitational constant in AU³ / (M☉ · day²) — the square of the Gaussian constant. */
export const G = 2.9591220828559115e-4

export const AU_KM = 149_597_870.7
export const DAY_S = 86_400
export const YEAR_DAYS = 365.25
export const SOLAR_MASS_KG = 1.98847e30
export const EARTH_MASS = 3.0034896e-6 // in M☉
export const KM_PER_S_PER_AU_PER_DAY = AU_KM / DAY_S
/** Speed of light in AU/day. */
export const C_AU_PER_DAY = 173.1446327

/** Mass above which a non-stellar body ignites into a star. */
export const STAR_THRESHOLD = 0.08
/** Mass above which a star collapses into a black hole (a fun rule, not stellar physics). */
export const BLACK_HOLE_THRESHOLD = 20
/** Black holes are drawn and collide at this multiple of their Schwarzschild radius. */
export const BLACK_HOLE_RADIUS_BOOST = 2000
/** Black holes swallow anything within this multiple of their radius. */
export const BLACK_HOLE_CAPTURE = 3

/** Softening length as a fraction of the pair's summed radii. */
export const SOFTENING = 0.1
/** Step-size factor: fraction of the tightest pair's dynamical time per step. */
export const ETA = 0.02
/** Hard upper bound for a single physics step, in days. */
export const MAX_DT = 5
/** Lower bound so a near-collision can't freeze the sim. */
export const MIN_DT = 1e-7

export const MAX_BODIES = 1000
