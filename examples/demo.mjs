/**
 * Demo on synthetic data only (see synthetic-data.mjs).
 * Run: npm run demo
 */
import { explain, rankCandidates } from '../src/index.js';
import { candidates, household1870 } from './synthetic-data.mjs';

const ranked = rankCandidates(household1870, candidates);

console.log('1870 household (synthetic): Henry & Mabel Cole, Example County');
console.log('Ranked candidate 1860 households — research priority, NOT proven matches:\n');

for (const result of ranked) {
  console.log(
    `  #${result.rank} ${result.candidateName.padEnd(14)} ` +
      `${String(result.score).padStart(5)}/100  ${result.confidence}`,
  );
}

console.log('\n--- Why the top candidate ranks first ---\n');
console.log(explain(ranked[0]));

console.log('\n--- Why a good-looking candidate was ruled out ---\n');
console.log(explain(ranked[ranked.length - 1]));
