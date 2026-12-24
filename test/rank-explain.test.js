import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { explain, rankCandidates } from '../src/index.js';
import { candidates, household1870 } from '../examples/synthetic-data.mjs';

describe('rankCandidates', () => {
  test('ranks the synthetic demo candidates sensibly', () => {
    const ranked = rankCandidates(household1870, candidates);
    assert.equal(ranked.length, 4);
    assert.equal(ranked[0].candidateName, 'Josiah Cole');
    assert.equal(ranked[0].confidence, 'strong candidate');
    assert.equal(ranked[0].rank, 1);
    // Disqualifying negative evidence sinks Elias Cole to last,
    // below even the low-scoring Walter Vane.
    assert.equal(ranked[ranked.length - 1].candidateName, 'Elias Cole');
    assert.equal(ranked[ranked.length - 1].confidence, 'ruled out');
    assert.deepEqual(
      ranked.map((r) => r.rank),
      [1, 2, 3, 4],
    );
  });

  test('every ranked result carries the disclaimer and isProvenMatch=false', () => {
    for (const result of rankCandidates(household1870, candidates)) {
      assert.equal(result.isProvenMatch, false);
      assert.match(result.disclaimer, /NOT a proven match/);
    }
  });

  test('accepts bare candidates with embedded evidence', () => {
    const ranked = rankCandidates(household1870, [
      {
        id: 'x',
        headName: 'Josiah Cole',
        location: { county: 'Example', state: 'EX' },
        enslaved: [
          { age: 32, sex: 'M' },
          { age: 28, sex: 'F' },
          { age: 7, sex: 'F' },
          { age: 4, sex: 'M' },
        ],
        evidence: { freedmensBureau: { laborContract: true } },
      },
    ]);
    assert.equal(ranked[0].components.freedmensBureau.score, 1);
  });

  test('evidenceById supplies evidence for bare candidates', () => {
    const ranked = rankCandidates(
      household1870,
      [{ id: 'x', headName: 'Josiah Cole', enslaved: [] }],
      { evidenceById: { x: { probate: { namedInWill: true } } } },
    );
    assert.equal(ranked[0].components.probate.score, 1);
  });

  test('ties break deterministically regardless of input order', () => {
    const make = (id) => ({
      id,
      headName: 'Same Name',
      location: { county: 'Example', state: 'EX' },
      enslaved: [{ age: 32, sex: 'M' }],
    });
    const forward = rankCandidates(household1870, [make('b'), make('a'), make('c')]);
    const reverse = rankCandidates(household1870, [make('c'), make('a'), make('b')]);
    assert.deepEqual(
      forward.map((r) => r.candidateId),
      reverse.map((r) => r.candidateId),
    );
    assert.deepEqual(
      forward.map((r) => r.candidateId),
      ['a', 'b', 'c'],
    );
  });

  test('empty candidate list ranks to an empty list', () => {
    assert.deepEqual(rankCandidates(household1870, []), []);
  });

  test('non-array candidates throw', () => {
    assert.throws(() => rankCandidates(household1870, 'nope'), TypeError);
    assert.throws(() => rankCandidates(household1870, [null]), TypeError);
  });
});

describe('explain', () => {
  const ranked = rankCandidates(household1870, candidates);

  test('explains the top candidate with components and matches', () => {
    const text = explain(ranked[0]);
    assert.match(text, /#1 Josiah Cole/);
    assert.match(text, /strong candidate/);
    assert.match(text, /Age\/sex cluster/);
    assert.match(text, /Henry Cole, age 42 in 1870 \(expected 32 in 1860\)/);
    assert.match(text, /Ada Cole \(born after 1860\)/);
    assert.match(text, /Freedmen's Bureau/);
  });

  test('always includes the not-a-proven-match disclaimer', () => {
    for (const result of ranked) {
      assert.match(explain(result), /NOT a proven match/);
    }
  });

  test('shows negative evidence and its severity', () => {
    const ruledOut = ranked[ranked.length - 1];
    const text = explain(ruledOut);
    assert.match(text, /Negative evidence:/);
    assert.match(text, /\[disqualifying\]/);
    assert.match(text, /ruled out/);
  });

  test('marks unassessed components instead of inventing a score', () => {
    const vane = ranked.find((r) => r.candidateName === 'Walter Vane');
    assert.match(explain(vane), /not assessed/);
  });

  test('rejects non-results', () => {
    assert.throws(() => explain(null), TypeError);
    assert.throws(() => explain({}), TypeError);
    assert.throws(() => explain('Josiah Cole'), TypeError);
  });
});
