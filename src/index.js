/**
 * wall1870-lib — candidate enslaver-household scoring for an 1870
 * formerly-enslaved household (the 1870 Wall method).
 *
 * The 1870 census is the first to name formerly enslaved people in
 * family households; the 1860 slave schedules list enslaved people only
 * as age/sex tallies under an enslaver's name. That gap is the "1870
 * wall". This library scores candidate 1860 households against an 1870
 * household — age/sex cluster, proximity, surname, Freedmen's Bureau
 * evidence, probate evidence — ranks them with confidence labels, and
 * accounts for negative evidence.
 *
 * It NEVER claims a proven match. Scores prioritize research; only
 * documentary evidence naming the people involved can establish an
 * identification. See DISCLAIMER, carried on every result.
 *
 * Zero dependencies. Node >= 18. ESM.
 */

export { scoreCandidate, rankCandidates } from './score.js';
export { explain } from './explain.js';
export { matchCluster, pairQuality } from './cluster.js';
export {
  CONFIDENCE_LABELS,
  CONFIDENCE_THRESHOLDS,
  DEFAULT_WEIGHTS,
  DISCLAIMER,
  NEGATIVE_PENALTIES,
} from './constants.js';
