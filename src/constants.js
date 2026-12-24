/**
 * Shared constants for wall1870-lib.
 *
 * The disclaimer is part of the API on purpose: every score result carries
 * it, so a consumer cannot accidentally present a ranked candidate as a
 * proven identification.
 */

export const DISCLAIMER =
  'This score ranks a candidate for further research. It is NOT a proven ' +
  'match, and a low score does not prove a candidate is wrong. Census ages, ' +
  'surnames, and surviving records are incomplete and error-prone; only ' +
  'documentary evidence naming the people involved can establish an ' +
  'identification.';

export const CONFIDENCE_LABELS = Object.freeze([
  'strong candidate',
  'candidate',
  'weak',
  'ruled out',
]);

/**
 * Default component weights (points out of 100 before normalization).
 * The age/sex cluster carries the most weight because a whole household
 * pattern is far more distinctive than any single name or place signal.
 */
export const DEFAULT_WEIGHTS = Object.freeze({
  cluster: 40,
  proximity: 20,
  surname: 15,
  freedmensBureau: 15,
  probate: 10,
});

/** Score bands (coverage-adjusted, 0-100) before caps and vetoes. */
export const CONFIDENCE_THRESHOLDS = Object.freeze({
  strongCandidate: 75,
  candidate: 50,
  weak: 25,
});

/** Points subtracted for each item of negative evidence, by severity. */
export const NEGATIVE_PENALTIES = Object.freeze({
  minor: 5,
  major: 15,
  disqualifying: 0, // handled as a veto, not a points deduction
});

/** Total minor/major penalty cap, so a long list cannot go below zero twice. */
export const MAX_NEGATIVE_PENALTY = 40;
