import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { matchCluster, pairQuality } from '../src/index.js';

// All people in these tests are invented.

describe('pairQuality', () => {
  test('exact age and sex is a perfect pair', () => {
    assert.equal(pairQuality(32, 'M', 32, 'M'), 1);
  });

  test('quality decays with census age noise', () => {
    assert.equal(pairQuality(32, 'M', 33, 'M'), 1);
    assert.equal(pairQuality(32, 'M', 34, 'M'), 0.9);
    assert.equal(pairQuality(32, 'M', 35, 'M'), 0.75);
    assert.equal(pairQuality(32, 'M', 37, 'M'), 0.35);
  });

  test('age difference beyond five years is incompatible', () => {
    assert.equal(pairQuality(32, 'M', 38, 'M'), 0);
    assert.equal(pairQuality(32, 'M', 26, 'M'), 0);
  });

  test('sex mismatch is incompatible, unknown sex only discounts', () => {
    assert.equal(pairQuality(32, 'M', 32, 'F'), 0);
    assert.equal(pairQuality(32, null, 32, 'M'), 0.85);
    assert.equal(pairQuality(32, 'M', 32, null), 0.85);
  });
});

describe('matchCluster', () => {
  const household = [
    { name: 'Henry Example', age: 42, sex: 'M' },
    { name: 'Mabel Example', age: 38, sex: 'F' },
    { name: 'Ruth Example', age: 17, sex: 'F' },
  ];

  test('projects 1870 ages back ten years', () => {
    const result = matchCluster(household, [
      { age: 32, sex: 'M' },
      { age: 28, sex: 'F' },
      { age: 7, sex: 'F' },
    ]);
    assert.equal(result.matched.length, 3);
    assert.equal(result.score, 1);
    assert.equal(result.matched[0].expectedAge1860, 32);
  });

  test('children born after 1860 are excluded, not penalized', () => {
    const withChild = [...household, { name: 'Ada Example', age: 6, sex: 'F' }];
    const result = matchCluster(withChild, [
      { age: 32, sex: 'M' },
      { age: 28, sex: 'F' },
      { age: 7, sex: 'F' },
    ]);
    assert.equal(result.score, 1);
    assert.equal(result.eligibleCount, 3);
    assert.equal(result.excluded.length, 1);
    assert.equal(result.excluded[0].reason, 'born after 1860');
  });

  test('a member exactly 10 in 1870 was an infant in 1860 and is eligible', () => {
    const result = matchCluster(
      [{ name: 'Infant Example', age: 10, sex: 'F' }],
      [{ age: 0, sex: 'F' }],
    );
    assert.equal(result.eligibleCount, 1);
    assert.equal(result.matched.length, 1);
  });

  test('birthYear works in place of age on both sides', () => {
    const result = matchCluster(
      [{ name: 'Henry Example', birthYear: 1828, sex: 'male' }],
      [{ birthYear: 1828, sex: 'M' }],
    );
    assert.equal(result.matched.length, 1);
    assert.equal(result.matched[0].age1870, 42);
  });

  test('unknown schedule (null) is unknown, empty schedule is evidence', () => {
    assert.equal(matchCluster(household, null).score, null);
    const empty = matchCluster(household, []);
    assert.equal(empty.score, 0);
    assert.equal(empty.unmatched.length, 3);
  });

  test('no eligible members means unknown, not zero', () => {
    const result = matchCluster([{ name: 'Kid Example', age: 4, sex: 'M' }], [
      { age: 30, sex: 'M' },
    ]);
    assert.equal(result.score, null);
  });

  test('members without ages are excluded with a warning', () => {
    const result = matchCluster(
      [{ name: 'No Age Example', sex: 'F' }, ...household],
      [
        { age: 32, sex: 'M' },
        { age: 28, sex: 'F' },
        { age: 7, sex: 'F' },
      ],
    );
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /No Age Example/);
    assert.equal(result.score, 1);
  });

  test('assignment is optimal, not greedy', () => {
    // Greedy by best pair could strand a member; the optimum matches both.
    // A (expected 20M) fits entries 20 (1.0) and 24 (0.55);
    // B (expected 21M) fits 20 (1.0) but not 24 well (0.75)... optimum
    // pairs A->24, B->20 only if that beats A->20, B->24 (1.75 vs 1.55):
    // it does not, so instead verify total quality is the true optimum
    // on a case where greedy fails: A fits 20 (1.0) and 25 (0.35),
    // B fits only 20 (1.0) (26 is out of range for B at 20... use ages:)
    const members = [
      { name: 'A Example', age: 30, sex: 'M' }, // expected 20
      { name: 'B Example', age: 29, sex: 'M' }, // expected 19
    ];
    const entries = [
      { age: 20, sex: 'M' }, // A:1.0  B:1.0
      { age: 25, sex: 'M' }, // A:0.35 B:0 (diff 6)
    ];
    const result = matchCluster(members, entries);
    // Optimum matches both (A->25, B->20); greedy taking A->20 strands B.
    assert.equal(result.matched.length, 2);
  });

  test('a huge schedule discounts specificity, mildly', () => {
    const exact = matchCluster(household, [
      { age: 32, sex: 'M' },
      { age: 28, sex: 'F' },
      { age: 7, sex: 'F' },
    ]);
    const huge = matchCluster(household, [
      { age: 32, sex: 'M' },
      { age: 28, sex: 'F' },
      { age: 7, sex: 'F' },
      ...Array.from({ length: 47 }, (_, i) => ({ age: 20 + (i % 30), sex: i % 2 ? 'F' : 'M' })),
    ]);
    assert.ok(huge.score < exact.score);
    assert.ok(huge.score > 0.8, 'discount stays mild: households split');
  });

  test('partial cluster scores proportionally', () => {
    const result = matchCluster(household, [{ age: 32, sex: 'M' }]);
    assert.equal(result.matched.length, 1);
    assert.ok(result.score > 0.3 && result.score < 0.4);
  });

  test('implausible ages throw', () => {
    assert.throws(
      () => matchCluster([{ name: 'X', age: 200, sex: 'M' }], []),
      RangeError,
    );
  });
});
