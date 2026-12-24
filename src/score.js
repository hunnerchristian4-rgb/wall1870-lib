/**
 * Candidate scoring and ranking.
 *
 * Five weighted components — age/sex cluster, proximity, surname,
 * Freedmen's Bureau evidence, probate evidence — each scored 0-1 or
 * left unknown (null) when the records simply have not been checked.
 * Unknown is never silently treated as zero: it lowers `coverage`, and
 * the headline score is coverage-adjusted so thin evidence cannot
 * outrank well-documented evidence. Negative evidence subtracts points,
 * and disqualifying negative evidence vetoes the candidate outright.
 *
 * No score from this module is, or can be presented as, a proven match.
 */

import {
  CONFIDENCE_THRESHOLDS,
  DEFAULT_WEIGHTS,
  DISCLAIMER,
  MAX_NEGATIVE_PENALTY,
  NEGATIVE_PENALTIES,
} from './constants.js';
import { matchCluster } from './cluster.js';
import {
  clamp01,
  haversineMiles,
  levenshtein,
  normalizeLocation,
  round,
  soundex,
  surnameOf,
} from './normalize.js';

/* ------------------------------------------------------------------ */
/* Input accessors (accept the aliases researchers actually use)       */
/* ------------------------------------------------------------------ */

function householdMembers(household1870) {
  const members = household1870?.members ?? household1870?.people ?? [];
  if (!Array.isArray(members)) {
    throw new TypeError('household1870.members must be an array');
  }
  return members;
}

function candidateSchedule(candidate1860) {
  // Distinguish "schedule not checked" (undefined -> unknown) from
  // "schedule checked, nobody listed" ([] -> evidence against).
  const schedule =
    candidate1860?.enslaved ??
    candidate1860?.enslavedMembers ??
    candidate1860?.schedule ??
    candidate1860?.members;
  if (schedule == null) return null;
  if (!Array.isArray(schedule)) {
    throw new TypeError(
      'candidate1860.enslaved (the 1860 schedule entries) must be an array',
    );
  }
  return schedule;
}

function candidateName(candidate1860) {
  return (
    candidate1860?.headName ??
    candidate1860?.name ??
    candidate1860?.enslaverName ??
    null
  );
}

function householdSurname(household1870, members) {
  if (household1870?.surname) return surnameOf(household1870.surname);
  const named = members.find((m) => m?.name);
  return named ? surnameOf(named.name) : null;
}

function candidateSurname(candidate1860) {
  if (candidate1860?.surname) return surnameOf(candidate1860.surname);
  const name = candidateName(candidate1860);
  return name ? surnameOf(name) : null;
}

function resolveWeights(options) {
  const weights = { ...DEFAULT_WEIGHTS, ...(options?.weights ?? {}) };
  for (const [key, value] of Object.entries(weights)) {
    if (!(key in DEFAULT_WEIGHTS)) {
      throw new TypeError(
        `unknown weight "${key}"; expected one of ${Object.keys(DEFAULT_WEIGHTS).join(', ')}`,
      );
    }
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`weights.${key} must be a non-negative number`);
    }
  }
  const total = Object.values(weights).reduce((a, b) => a + b, 0);
  if (total <= 0) throw new RangeError('weights must sum to more than zero');
  // Normalize to 100 points so custom weights stay comparable.
  for (const key of Object.keys(weights)) weights[key] = (weights[key] / total) * 100;
  return weights;
}

/* ------------------------------------------------------------------ */
/* Component scorers: each returns { score|null, status, detail }      */
/* ------------------------------------------------------------------ */

function statusFor(score) {
  if (score == null) return 'unknown';
  if (score >= 0.6) return 'supporting';
  if (score >= 0.35) return 'neutral';
  return 'negative';
}

function clusterComponent(household1870, candidate1860) {
  const members = householdMembers(household1870);
  const schedule = candidateSchedule(candidate1860);
  const result = matchCluster(members, schedule);

  let detail;
  if (result.score == null) {
    detail =
      schedule == null
        ? '1860 schedule not provided; cluster not assessed.'
        : 'No 1870 member was old enough (or had a known age) to project back to 1860; cluster not assessed.';
  } else if (result.entryCount === 0) {
    detail =
      'Candidate\'s 1860 schedule lists no enslaved people, so it cannot explain this household.';
  } else {
    detail =
      `${result.matched.length} of ${result.eligibleCount} eligible 1870 member(s) ` +
      `match an 1860 schedule entry by age/sex (schedule lists ${result.entryCount} ` +
      `${result.entryCount === 1 ? 'person' : 'people'}).`;
    if (result.excluded.length > 0) {
      const bornLater = result.excluded.filter((e) => e.reason === 'born after 1860').length;
      if (bornLater > 0) {
        detail += ` ${bornLater} member(s) born after 1860 excluded, not counted against the candidate.`;
      }
    }
  }
  return { ...result, detail };
}

function proximityComponent(household1870, candidate1860, evidence) {
  const hint = evidence?.proximity;
  let distanceMiles = null;
  if (Number.isFinite(hint?.distanceMiles)) distanceMiles = hint.distanceMiles;
  if (Number.isFinite(hint)) distanceMiles = hint;

  const home = normalizeLocation(household1870?.location);
  const there = normalizeLocation(candidate1860?.location);

  if (
    distanceMiles == null &&
    home.lat != null && home.lon != null &&
    there.lat != null && there.lon != null
  ) {
    distanceMiles = haversineMiles(home, there);
  }

  if (distanceMiles != null) {
    if (distanceMiles < 0) throw new RangeError('evidence.proximity.distanceMiles cannot be negative');
    const bands = [
      [2, 1], [5, 0.9], [10, 0.75], [25, 0.5], [50, 0.3], [100, 0.15],
    ];
    const band = bands.find(([max]) => distanceMiles <= max);
    const score = band ? band[1] : 0.05;
    return {
      score,
      distanceMiles: round(distanceMiles),
      detail: `About ${round(distanceMiles)} mile(s) between the 1870 household and the candidate's 1860 location.`,
    };
  }

  if (hint?.sameTownship || (home.township && home.township === there.township &&
      (!home.county || !there.county || home.county === there.county))) {
    return { score: 1, distanceMiles: null, detail: 'Same township/district in 1860 and 1870.' };
  }
  if (hint?.sameCounty || (home.county && home.county === there.county &&
      (!home.state || !there.state || home.state === there.state))) {
    return { score: 0.85, distanceMiles: null, detail: 'Same county in 1860 and 1870.' };
  }
  if (hint?.adjacentCounty) {
    return { score: 0.45, distanceMiles: null, detail: 'Adjacent county; plausible, especially near a county line.' };
  }
  if (home.county && there.county && home.county !== there.county) {
    if (home.state && there.state && home.state !== there.state) {
      return { score: 0.1, distanceMiles: null, detail: 'Different state in 1860 and 1870; migration is possible but needs explanation.' };
    }
    return { score: 0.25, distanceMiles: null, detail: 'Different county in the same state.' };
  }
  return { score: null, distanceMiles: null, detail: 'Location not provided for one or both households; proximity not assessed.' };
}

function surnameComponent(household1870, candidate1860, evidence, members) {
  const hint = evidence?.surname;
  const family = householdSurname(household1870, members);
  const candidate = candidateSurname(candidate1860);

  const describe = (score, detail) => ({
    score,
    householdSurname: family,
    candidateSurname: candidate,
    detail,
  });

  if (typeof hint === 'string' || typeof hint === 'boolean' || (hint && typeof hint === 'object')) {
    const kind = typeof hint === 'object' ? hint.match : hint;
    if (kind === true || kind === 'exact') {
      return describe(1, hint?.detail ?? 'Surname evidence recorded as an exact match.');
    }
    if (kind === 'variant') {
      return describe(0.7, hint?.detail ?? 'Surname evidence recorded as a spelling variant.');
    }
    if (kind === false || kind === 'none' || kind === 'different') {
      return describe(
        0.2,
        hint?.detail ??
          'Surnames differ. Weak evidence only: many formerly enslaved families did not take an enslaver\'s surname.',
      );
    }
  }

  if (!family || !candidate) {
    return describe(null, 'Surname missing for one or both households; surname not assessed.');
  }
  if (family === candidate) {
    return describe(1, `1870 surname "${family}" exactly matches the candidate's surname.`);
  }
  if (levenshtein(family, candidate) <= 1 || soundex(family) === soundex(candidate)) {
    return describe(
      0.7,
      `1870 surname "${family}" is a plausible spelling variant of "${candidate}" (edit distance / Soundex).`,
    );
  }
  return describe(
    0.2,
    `1870 surname "${family}" differs from the candidate's "${candidate}". Weak evidence only: ` +
      'many formerly enslaved families did not take an enslaver\'s surname.',
  );
}

/**
 * Shared scorer for documentary evidence (Freedmen's Bureau, probate).
 * `signals` maps signal name -> strength 0-1. The strongest signal sets
 * the base; each additional corroborating signal adds a little.
 * "Searched, nothing found" scores low-but-nonzero, because record
 * survival is patchy; "not searched" stays unknown.
 */
function documentaryComponent(raw, signals, labels) {
  if (raw == null) {
    return { score: null, signalsFound: [], detail: `${labels.name} evidence not provided; not assessed.` };
  }
  if (raw === true) {
    return { score: 0.8, signalsFound: ['present'], detail: `${labels.name} evidence reported present (unspecified).` };
  }
  if (raw === false) {
    return {
      score: 0.2,
      signalsFound: [],
      detail: `${labels.name} records searched with no link to this candidate found. Absence is weak evidence: survival is patchy.`,
    };
  }
  if (typeof raw !== 'object') {
    throw new TypeError(`${labels.key} evidence must be a boolean or an object`);
  }

  const found = [];
  if (Array.isArray(raw.signals)) {
    for (const signal of raw.signals) {
      if (!(signal in signals)) {
        throw new TypeError(
          `unknown ${labels.key} signal "${signal}"; expected one of ${Object.keys(signals).join(', ')}`,
        );
      }
      found.push(signal);
    }
  }
  for (const signal of Object.keys(signals)) {
    if (raw[signal] === true && !found.includes(signal)) found.push(signal);
  }

  if (found.length === 0) {
    if (raw.searched === true || raw.searchedNoResult === true || raw.found === false) {
      return {
        score: 0.2,
        signalsFound: [],
        detail: raw.detail ??
          `${labels.name} records searched with no link to this candidate found. Absence is weak evidence: survival is patchy.`,
      };
    }
    return { score: null, signalsFound: [], detail: `${labels.name} evidence not assessed.` };
  }

  const strengths = found.map((s) => signals[s]).sort((a, b) => b - a);
  const score = clamp01(strengths[0] + 0.05 * (strengths.length - 1));
  return {
    score: round(score, 3),
    signalsFound: found,
    detail: raw.detail ?? `${labels.name}: ${found.map((s) => labels.describe(s)).join('; ')}.`,
  };
}

const BUREAU_SIGNALS = {
  laborContract: 1, // contract naming candidate as employer
  employerMatch: 0.95,
  complaint: 0.85, // complaint against / involving the candidate
  marriageRecord: 0.8, // cohabitation/marriage record tying family to candidate/place
  bankRecord: 0.75, // Freedman's Bank record naming former enslaver/place
  rationRecord: 0.6,
  mentioned: 0.5,
};

const PROBATE_SIGNALS = {
  namedInWill: 1,
  namedInInventory: 0.95, // estate inventory listing matching people
  bequest: 0.9,
  estateDivision: 0.85,
  mentioned: 0.5,
};

/* ------------------------------------------------------------------ */
/* Negative evidence                                                   */
/* ------------------------------------------------------------------ */

function normalizeNegative(evidence) {
  const raw = evidence?.negative ?? evidence?.negativeEvidence ?? [];
  if (!Array.isArray(raw)) {
    throw new TypeError('evidence.negative must be an array');
  }
  return raw.map((item, index) => {
    if (typeof item === 'string') {
      return { type: 'unspecified', severity: 'minor', detail: item, penalty: NEGATIVE_PENALTIES.minor };
    }
    if (!item || typeof item !== 'object') {
      throw new TypeError(`evidence.negative[${index}] must be a string or an object`);
    }
    const severity = item.severity ?? 'minor';
    if (!(severity in NEGATIVE_PENALTIES)) {
      throw new TypeError(
        `evidence.negative[${index}].severity must be "minor", "major", or "disqualifying"`,
      );
    }
    return {
      type: item.type ?? 'unspecified',
      severity,
      detail: item.detail ?? item.description ?? 'Negative evidence recorded without detail.',
      penalty: NEGATIVE_PENALTIES[severity],
    };
  });
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Score one candidate 1860 enslaver household against an 1870
 * formerly-enslaved household.
 *
 * @param {object} household1870  { surname?, location?, members: [{name?, age|birthYear, sex?}] }
 * @param {object} candidate1860  { id?, headName?, surname?, location?, enslaved?: [{age|birthYear, sex?, name?}] }
 * @param {object} [evidence]     { surname?, proximity?, freedmensBureau?, probate?, negative? }
 * @param {object} [options]      { weights?: partial component weights }
 * @returns {object} Score result. `isProvenMatch` is always false.
 */
export function scoreCandidate(household1870, candidate1860, evidence = {}, options = {}) {
  if (!household1870 || typeof household1870 !== 'object') {
    throw new TypeError('household1870 must be an object with a members array');
  }
  if (!candidate1860 || typeof candidate1860 !== 'object') {
    throw new TypeError('candidate1860 must be an object');
  }
  if (evidence == null) evidence = {};
  if (typeof evidence !== 'object') throw new TypeError('evidence must be an object');

  const weights = resolveWeights(options);
  const members = householdMembers(household1870);
  const cluster = clusterComponent(household1870, candidate1860);

  const rawComponents = {
    cluster: { score: cluster.score, detail: cluster.detail },
    proximity: proximityComponent(household1870, candidate1860, evidence),
    surname: surnameComponent(household1870, candidate1860, evidence, members),
    freedmensBureau: documentaryComponent(
      evidence.freedmensBureau ?? evidence.bureau,
      BUREAU_SIGNALS,
      {
        key: 'freedmensBureau',
        name: "Freedmen's Bureau",
        describe: (s) =>
          ({
            laborContract: 'labor contract naming the candidate as employer',
            employerMatch: 'record naming the candidate as employer',
            complaint: 'complaint involving the candidate',
            marriageRecord: 'marriage/cohabitation record tying the family to the candidate or place',
            bankRecord: "Freedman's Bank record naming the former enslaver or place",
            rationRecord: 'ration record in the candidate\'s locality',
            mentioned: 'family or candidate mentioned',
          })[s],
      },
    ),
    probate: documentaryComponent(evidence.probate, PROBATE_SIGNALS, {
      key: 'probate',
      name: 'Probate',
      describe: (s) =>
        ({
          namedInWill: 'named in the candidate\'s will',
          namedInInventory: 'matching people named in the estate inventory',
          bequest: 'bequest involving the family',
          estateDivision: 'estate division listing matching people',
          mentioned: 'mentioned in probate records',
        })[s],
    }),
  };

  const components = {};
  let earned = 0;
  let knownWeight = 0;
  for (const [key, component] of Object.entries(rawComponents)) {
    const weight = round(weights[key]);
    const known = component.score != null;
    if (known) {
      earned += component.score * weights[key];
      knownWeight += weights[key];
    }
    components[key] = {
      score: known ? round(component.score, 3) : null,
      weight,
      points: known ? round(component.score * weights[key]) : null,
      maxPoints: weight,
      status: statusFor(component.score),
      detail: component.detail,
      ...(key === 'proximity' ? { distanceMiles: component.distanceMiles } : {}),
      ...(key === 'surname'
        ? { householdSurname: component.householdSurname, candidateSurname: component.candidateSurname }
        : {}),
      ...(component.signalsFound ? { signalsFound: component.signalsFound } : {}),
    };
  }

  const coverage = knownWeight / 100;
  const rawScore = knownWeight > 0 ? (earned / knownWeight) * 100 : 0;
  // Coverage adjustment: perfect-but-thin evidence (e.g. surname only)
  // must not outrank good evidence across most components.
  const coverageFactor = 0.55 + 0.45 * coverage;
  let score = rawScore * coverageFactor;

  const negativeEvidence = normalizeNegative(evidence);
  const disqualifying = negativeEvidence.some((n) => n.severity === 'disqualifying');
  const penalty = Math.min(
    MAX_NEGATIVE_PENALTY,
    negativeEvidence.reduce((sum, n) => sum + n.penalty, 0),
  );
  score = Math.max(0, score - penalty);
  if (disqualifying) score = Math.min(score, 10);

  const warnings = [...cluster.warnings];
  if (coverage < 0.4) {
    warnings.push(
      'Low evidence coverage: most components were not assessed, so this score is provisional.',
    );
  }
  if (cluster.score == null) {
    warnings.push('No age/sex cluster assessment; a candidate cannot be "strong" without one.');
  }

  let confidence;
  if (disqualifying || score < CONFIDENCE_THRESHOLDS.weak) {
    confidence = 'ruled out';
  } else if (score >= CONFIDENCE_THRESHOLDS.strongCandidate) {
    confidence = 'strong candidate';
  } else if (score >= CONFIDENCE_THRESHOLDS.candidate) {
    confidence = 'candidate';
  } else {
    confidence = 'weak';
  }
  // Caps: thin or cluster-free evidence cannot carry a strong label,
  // and a poor cluster match cannot be rescued by paperwork alone.
  if (confidence === 'strong candidate' && (coverage < 0.6 || cluster.score == null || cluster.score < 0.6)) {
    confidence = 'candidate';
  }
  if ((confidence === 'strong candidate' || confidence === 'candidate') && coverage < 0.4) {
    confidence = 'weak';
  }
  if (
    (confidence === 'strong candidate' || confidence === 'candidate') &&
    cluster.score != null && cluster.score < 0.3
  ) {
    confidence = 'weak';
  }

  const reasons = Object.entries(components)
    .filter(([, c]) => c.status === 'supporting')
    .map(([key, c]) => `${key}: ${c.detail}`);

  return {
    candidateId: candidate1860.id ?? null,
    candidateName: candidateName(candidate1860),
    score: round(score),
    rawScore: round(rawScore),
    coverage: round(coverage, 3),
    confidence,
    label: confidence,
    isProvenMatch: false,
    disclaimer: DISCLAIMER,
    components,
    matchedMembers: cluster.matched,
    unmatchedMembers: cluster.unmatched.map((u) => u.member),
    excludedMembers: cluster.excluded.map((e) => ({
      member: e.member,
      reason: e.reason,
    })),
    negativeEvidence,
    penalty,
    reasons,
    warnings,
  };
}

/**
 * Score and rank several candidates for one 1870 household.
 *
 * Each entry is either a candidate object (optionally carrying its own
 * `evidence` property) or a `{ candidate, evidence }` wrapper.
 * Ruled-out candidates always sort last; ties break deterministically
 * by coverage, cluster score, then candidate id/name.
 *
 * @returns {object[]} scoreCandidate results with a 1-based `rank`.
 */
export function rankCandidates(household1870, candidates, options = {}) {
  if (!Array.isArray(candidates)) {
    throw new TypeError('candidates must be an array');
  }
  const results = candidates.map((entry, index) => {
    if (!entry || typeof entry !== 'object') {
      throw new TypeError(`candidates[${index}] must be an object`);
    }
    const candidate = entry.candidate ?? entry;
    const evidence =
      entry.evidence ??
      candidate.evidence ??
      options.evidenceById?.[candidate.id] ??
      {};
    return scoreCandidate(household1870, candidate, evidence, options);
  });

  const tieKey = (r) => String(r.candidateId ?? r.candidateName ?? '');
  // Tier 2: vetoed by disqualifying evidence (always last).
  // Tier 1: ruled out on score. Tier 0: still in play.
  const tier = (r) =>
    r.negativeEvidence.some((n) => n.severity === 'disqualifying')
      ? 2
      : r.confidence === 'ruled out'
        ? 1
        : 0;
  results.sort((a, b) => {
    if (tier(a) !== tier(b)) return tier(a) - tier(b);
    if (b.score !== a.score) return b.score - a.score;
    if (b.coverage !== a.coverage) return b.coverage - a.coverage;
    const clusterDiff = (b.components.cluster.score ?? -1) - (a.components.cluster.score ?? -1);
    if (clusterDiff !== 0) return clusterDiff;
    return tieKey(a).localeCompare(tieKey(b));
  });

  results.forEach((result, index) => {
    result.rank = index + 1;
  });
  return results;
}
