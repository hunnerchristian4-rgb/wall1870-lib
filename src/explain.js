/**
 * Human-readable explanation of a score result.
 *
 * Written for a researcher deciding where to dig next — and worded so it
 * can be pasted into notes or a report without overstating the case.
 */

import { DISCLAIMER } from './constants.js';

const COMPONENT_TITLES = {
  cluster: 'Age/sex cluster (1870 household projected back to 1860)',
  proximity: 'Proximity',
  surname: 'Surname',
  freedmensBureau: "Freedmen's Bureau",
  probate: 'Probate',
};

function bar(score) {
  if (score == null) return '[----------] not assessed';
  const filled = Math.round(score * 10);
  return `[${'#'.repeat(filled)}${'-'.repeat(10 - filled)}] ${Math.round(score * 100)}%`;
}

function memberLabel(member) {
  if (!member) return '(unnamed)';
  return member.name ?? '(unnamed)';
}

/**
 * Explain a result from scoreCandidate() or rankCandidates().
 * @param {object} result
 * @returns {string} multi-line plain-text breakdown, disclaimer included.
 */
export function explain(result) {
  if (!result || typeof result !== 'object' || !result.components) {
    throw new TypeError('explain() expects a result from scoreCandidate() or rankCandidates()');
  }

  const lines = [];
  const title = result.candidateName ?? result.candidateId ?? 'Unnamed candidate';
  const rankPrefix = result.rank ? `#${result.rank} ` : '';
  lines.push(`${rankPrefix}${title} — ${result.score}/100 (${result.confidence})`);
  lines.push(
    `Evidence coverage: ${Math.round(result.coverage * 100)}% of components assessed` +
      (result.penalty ? `; negative-evidence penalty: -${result.penalty} points` : ''),
  );
  lines.push('');

  for (const [key, component] of Object.entries(result.components)) {
    const points =
      component.points == null
        ? `0/${component.maxPoints} pts (unknown)`
        : `${component.points}/${component.maxPoints} pts`;
    lines.push(`${COMPONENT_TITLES[key] ?? key}: ${bar(component.score)} (${points}, ${component.status})`);
    lines.push(`  ${component.detail}`);
  }

  if (result.matchedMembers?.length > 0) {
    lines.push('');
    lines.push('Cluster matches (1870 member -> expected 1860 age vs schedule entry):');
    for (const match of result.matchedMembers) {
      lines.push(
        `  - ${memberLabel(match.member1870)}, age ${match.age1870} in 1870 ` +
          `(expected ${match.expectedAge1860} in 1860) -> schedule entry age ` +
          `${match.entryAge1860}${match.sex ? `, sex ${match.sex}` : ''} ` +
          `(age difference ${match.ageDifference})`,
      );
    }
  }
  if (result.unmatchedMembers?.length > 0) {
    lines.push(
      `Unmatched eligible member(s): ${result.unmatchedMembers.map(memberLabel).join(', ')}`,
    );
  }
  if (result.excludedMembers?.length > 0) {
    lines.push(
      `Excluded from cluster (not counted against candidate): ` +
        result.excludedMembers
          .map((e) => `${memberLabel(e.member)} (${e.reason})`)
          .join(', '),
    );
  }

  if (result.negativeEvidence?.length > 0) {
    lines.push('');
    lines.push('Negative evidence:');
    for (const item of result.negativeEvidence) {
      lines.push(`  - [${item.severity}] ${item.detail}`);
    }
  }

  if (result.warnings?.length > 0) {
    lines.push('');
    lines.push('Warnings:');
    for (const warning of result.warnings) lines.push(`  - ${warning}`);
  }

  lines.push('');
  lines.push(`Disclaimer: ${result.disclaimer ?? DISCLAIMER}`);
  return lines.join('\n');
}
