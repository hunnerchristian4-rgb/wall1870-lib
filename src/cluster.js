/**
 * Age/sex cluster matching: the heart of the 1870 Wall method.
 *
 * The 1860 slave schedules almost never name the people they list — just
 * age and sex, grouped under an enslaver's name. So a single person can
 * rarely be matched, but a whole 1870 household can: project every member
 * back ten years and ask whether the candidate's 1860 schedule contains
 * that same pattern of ages and sexes.
 *
 * Census ages are noisy (rounding, guessing, deliberate misstatement), so
 * pair quality decays with age difference instead of demanding equality.
 */

import { ageInYear, assertAge, normalizeSex } from './normalize.js';

/** Age-difference (years) -> pair quality. Beyond 5 years: incompatible. */
const AGE_QUALITY = [1, 1, 0.9, 0.75, 0.55, 0.35];

/**
 * Quality (0-1) of pairing an 1870 member (projected back to 1860) with
 * one 1860 schedule entry. 0 means the pairing is impossible.
 */
export function pairQuality(expectedAge1860, sex1870, entryAge1860, entrySex) {
  if (expectedAge1860 == null || entryAge1860 == null) return 0;
  const diff = Math.abs(expectedAge1860 - entryAge1860);
  if (diff >= AGE_QUALITY.length) return 0;
  // Sex mismatch is disqualifying for the pair; unknown sex only discounts.
  if (sex1870 && entrySex && sex1870 !== entrySex) return 0;
  let quality = AGE_QUALITY[diff];
  if (!sex1870 || !entrySex) quality *= 0.85;
  return quality;
}

/**
 * Optimal assignment of 1870 members to 1860 entries maximizing total
 * quality (DP over subsets). Falls back to greedy for very large
 * schedules, where exactness stops mattering.
 */
function assign(quality) {
  const n = quality.length; // 1870 members
  const m = n > 0 ? quality[0].length : 0; // 1860 entries
  if (n === 0 || m === 0) return [];

  if (m > 16) {
    const pairs = [];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < m; j++) {
        if (quality[i][j] > 0) pairs.push([quality[i][j], i, j]);
      }
    }
    pairs.sort((a, b) => b[0] - a[0]);
    const usedI = new Set();
    const usedJ = new Set();
    const chosen = [];
    for (const [q, i, j] of pairs) {
      if (usedI.has(i) || usedJ.has(j)) continue;
      usedI.add(i);
      usedJ.add(j);
      chosen.push({ memberIndex: i, entryIndex: j, quality: q });
    }
    return chosen;
  }

  // dp[i][mask] = best total quality assigning members i..n-1 with the
  // set of already-used entries encoded in mask.
  const memo = new Map();
  function solve(i, mask) {
    if (i === n) return { total: 0, pairs: [] };
    const key = `${i}:${mask}`;
    if (memo.has(key)) return memo.get(key);
    // Option 1: leave member i unmatched.
    let best = solve(i + 1, mask);
    // Option 2: match member i with a free compatible entry.
    for (let j = 0; j < m; j++) {
      if (mask & (1 << j)) continue;
      const q = quality[i][j];
      if (q <= 0) continue;
      const rest = solve(i + 1, mask | (1 << j));
      if (q + rest.total > best.total) {
        best = {
          total: q + rest.total,
          pairs: [{ memberIndex: i, entryIndex: j, quality: q }, ...rest.pairs],
        };
      }
    }
    memo.set(key, best);
    return best;
  }
  return solve(0, 0).pairs;
}

/**
 * Match an 1870 household against a candidate's 1860 schedule entries.
 *
 * Members born after 1860 (under 10 in 1870) cannot appear in the 1860
 * schedule and are excluded — never counted against the candidate.
 * Members with unknown age are also excluded, with a warning.
 *
 * Returns { score|null, matched, unmatched, excluded, eligibleCount,
 *           entryCount, warnings } where score is null when there is
 * nothing to compare (unknown, not zero).
 */
export function matchCluster(members1870, entries1860) {
  const warnings = [];
  const eligible = [];
  const excluded = [];

  members1870.forEach((member, index) => {
    const age1870 = ageInYear(member, 1870);
    assertAge(age1870, `household1870.members[${index}]`);
    const expectedAge1860 = age1870 == null ? null : age1870 - 10;
    const record = { member, index, age1870, expectedAge1860, sex: normalizeSex(member?.sex) };
    if (age1870 == null) {
      excluded.push({ ...record, reason: 'age unknown' });
      warnings.push(
        `1870 member ${member?.name ?? `#${index + 1}`} has no age/birthYear and was excluded from cluster matching.`,
      );
    } else if (expectedAge1860 < 0) {
      excluded.push({ ...record, reason: 'born after 1860' });
    } else {
      eligible.push(record);
    }
  });

  const entries = (entries1860 ?? []).map((entry, index) => {
    const age1860 = ageInYear(entry, 1860);
    assertAge(age1860, `candidate1860 schedule entry ${index}`);
    return { entry, index, age1860, sex: normalizeSex(entry?.sex) };
  });

  if (eligible.length === 0 || entries1860 == null) {
    return {
      score: null,
      matched: [],
      unmatched: eligible,
      excluded,
      eligibleCount: eligible.length,
      entryCount: entries.length,
      warnings,
    };
  }

  if (entries.length === 0) {
    // An explicitly empty schedule is evidence, not missing data.
    return {
      score: 0,
      matched: [],
      unmatched: eligible,
      excluded,
      eligibleCount: eligible.length,
      entryCount: 0,
      warnings,
    };
  }

  const quality = eligible.map((rec) =>
    entries.map((e) => pairQuality(rec.expectedAge1860, rec.sex, e.age1860, e.sex)),
  );
  const pairs = assign(quality);

  const matched = pairs.map(({ memberIndex, entryIndex, quality: q }) => {
    const rec = eligible[memberIndex];
    const e = entries[entryIndex];
    return {
      member1870: rec.member,
      candidateEntry: e.entry,
      age1870: rec.age1870,
      expectedAge1860: rec.expectedAge1860,
      entryAge1860: e.age1860,
      ageDifference: Math.abs(rec.expectedAge1860 - e.age1860),
      sex: rec.sex ?? e.sex,
      quality: Math.round(q * 1000) / 1000,
    };
  });
  const matchedMembers = new Set(pairs.map((p) => p.memberIndex));
  const unmatched = eligible.filter((_, i) => !matchedMembers.has(i));

  // Recall: how much of the 1870 household pattern the schedule explains.
  const recall = matched.reduce((sum, p) => sum + p.quality, 0) / eligible.length;
  // Specificity: a huge schedule matches any pattern by chance, so extra
  // unmatched entries discount the score — mildly, because households
  // also split, and other people on the schedule are expected.
  const precision = matched.length / entries.length;
  const score = recall * (0.85 + 0.15 * precision);

  return {
    score: Math.round(score * 1000) / 1000,
    recall: Math.round(recall * 1000) / 1000,
    matched,
    unmatched,
    excluded,
    eligibleCount: eligible.length,
    entryCount: entries.length,
    warnings,
  };
}
