import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  CONFIDENCE_LABELS,
  DEFAULT_WEIGHTS,
  DISCLAIMER,
  scoreCandidate,
} from '../src/index.js';

// All people and places in these tests are invented.

const household1870 = {
  surname: 'Cole',
  location: { township: 'Mill Creek', county: 'Example', state: 'EX' },
  members: [
    { name: 'Henry Cole', age: 42, sex: 'M' },
    { name: 'Mabel Cole', age: 38, sex: 'F' },
    { name: 'Ruth Cole', age: 17, sex: 'F' },
    { name: 'Samuel Cole', age: 14, sex: 'M' },
    { name: 'Ada Cole', age: 6, sex: 'F' },
  ],
};

const strongCandidate = {
  id: 'a',
  headName: 'Josiah Cole',
  location: { township: 'Mill Creek', county: 'Example', state: 'EX' },
  enslaved: [
    { age: 32, sex: 'M' },
    { age: 29, sex: 'F' },
    { age: 7, sex: 'F' },
    { age: 4, sex: 'M' },
    { age: 61, sex: 'F' },
    { age: 19, sex: 'M' },
  ],
};

describe('scoreCandidate: headline behavior', () => {
  test('a well-documented matching candidate is a strong candidate', () => {
    const result = scoreCandidate(household1870, strongCandidate, {
      freedmensBureau: { laborContract: true },
      probate: { namedInInventory: true },
    });
    assert.equal(result.confidence, 'strong candidate');
    assert.ok(result.score >= 75);
    assert.equal(result.coverage, 1);
    assert.equal(result.matchedMembers.length, 4);
    assert.equal(result.excludedMembers.length, 1);
  });

  test('never claims a proven match, on any result', () => {
    const result = scoreCandidate(household1870, strongCandidate, {
      freedmensBureau: { laborContract: true },
      probate: { namedInWill: true },
    });
    assert.equal(result.isProvenMatch, false);
    assert.equal(result.disclaimer, DISCLAIMER);
    assert.match(result.disclaimer, /NOT a proven match/);
    assert.ok(CONFIDENCE_LABELS.includes(result.confidence));
    assert.ok(!/proven|confirmed|verified/i.test(result.confidence));
  });

  test('a candidate with no cluster overlap scores low', () => {
    const result = scoreCandidate(household1870, {
      headName: 'Walter Vane',
      location: { county: 'Faraway', state: 'EX' },
      enslaved: [
        { age: 50, sex: 'M' },
        { age: 48, sex: 'F' },
      ],
    });
    assert.equal(result.confidence, 'ruled out');
    assert.ok(result.score < 25);
  });

  test('default weights sum to 100 with cluster heaviest', () => {
    const values = Object.values(DEFAULT_WEIGHTS);
    assert.equal(values.reduce((a, b) => a + b, 0), 100);
    assert.equal(Math.max(...values), DEFAULT_WEIGHTS.cluster);
  });
});

describe('unknown vs negative evidence', () => {
  test('unchecked schedule leaves cluster unknown, not zero', () => {
    const { enslaved, ...unchecked } = strongCandidate;
    const result = scoreCandidate(household1870, unchecked);
    assert.equal(result.components.cluster.score, null);
    assert.equal(result.components.cluster.status, 'unknown');
    assert.ok(result.coverage < 1);
    assert.ok(result.warnings.some((w) => /cluster/i.test(w)));
  });

  test('checked-but-empty schedule is negative evidence', () => {
    const result = scoreCandidate(household1870, { ...strongCandidate, enslaved: [] });
    assert.equal(result.components.cluster.score, 0);
    assert.equal(result.components.cluster.status, 'negative');
  });

  test('thin evidence cannot be a strong candidate (coverage cap)', () => {
    // Surname + township only: perfect raw score, low coverage.
    const { enslaved, ...thin } = strongCandidate;
    const result = scoreCandidate(household1870, thin);
    assert.equal(result.rawScore, 100);
    assert.ok(result.score < result.rawScore);
    assert.notEqual(result.confidence, 'strong candidate');
  });

  test('searched-no-result differs from not-searched for Bureau/probate', () => {
    const searched = scoreCandidate(household1870, strongCandidate, {
      freedmensBureau: false,
      probate: { searched: true },
    });
    assert.equal(searched.components.freedmensBureau.score, 0.2);
    assert.equal(searched.components.probate.score, 0.2);

    const notSearched = scoreCandidate(household1870, strongCandidate);
    assert.equal(notSearched.components.freedmensBureau.score, null);
    assert.equal(notSearched.components.probate.score, null);
  });
});

describe('surname component', () => {
  const base = { location: { county: 'Example', state: 'EX' }, enslaved: [] };

  test('exact surname match scores 1', () => {
    const r = scoreCandidate(household1870, { ...base, headName: 'Josiah Cole' });
    assert.equal(r.components.surname.score, 1);
  });

  test('spelling variant scores between exact and different', () => {
    const r = scoreCandidate(household1870, { ...base, headName: 'Josiah Coale' });
    assert.equal(r.components.surname.score, 0.7);
  });

  test('different surname is weak evidence, never zero', () => {
    const r = scoreCandidate(household1870, { ...base, headName: 'Josiah Reed' });
    assert.equal(r.components.surname.score, 0.2);
    assert.match(r.components.surname.detail, /did not take/);
  });

  test('generational suffixes do not break surname extraction', () => {
    const r = scoreCandidate(household1870, { ...base, headName: 'Josiah Cole Jr' });
    assert.equal(r.components.surname.score, 1);
  });

  test('explicit surname evidence overrides derivation', () => {
    const r = scoreCandidate(
      household1870,
      { ...base, headName: 'Josiah Reed' },
      { surname: { match: 'variant', detail: 'Family later recorded as Reed.' } },
    );
    assert.equal(r.components.surname.score, 0.7);
    assert.match(r.components.surname.detail, /later recorded/);
  });
});

describe('proximity component', () => {
  const base = { headName: 'Josiah Cole', enslaved: [] };

  test('same township beats same county beats adjacent beats far', () => {
    const township = scoreCandidate(household1870, {
      ...base,
      location: { township: 'Mill Creek', county: 'Example', state: 'EX' },
    });
    const county = scoreCandidate(household1870, {
      ...base,
      location: { county: 'Example', state: 'EX' },
    });
    const adjacent = scoreCandidate(
      household1870,
      { ...base, location: { county: 'Neighbor', state: 'EX' } },
      { proximity: { adjacentCounty: true } },
    );
    const otherState = scoreCandidate(household1870, {
      ...base,
      location: { county: 'Elsewhere', state: 'ZZ' },
    });
    assert.equal(township.components.proximity.score, 1);
    assert.equal(county.components.proximity.score, 0.85);
    assert.equal(adjacent.components.proximity.score, 0.45);
    assert.equal(otherState.components.proximity.score, 0.1);
  });

  test('distance in miles decays by band', () => {
    const near = scoreCandidate(household1870, base, { proximity: { distanceMiles: 1 } });
    const mid = scoreCandidate(household1870, base, { proximity: { distanceMiles: 20 } });
    const far = scoreCandidate(household1870, base, { proximity: { distanceMiles: 300 } });
    assert.equal(near.components.proximity.score, 1);
    assert.equal(mid.components.proximity.score, 0.5);
    assert.equal(far.components.proximity.score, 0.05);
  });

  test('coordinates are converted to distance', () => {
    const home = { ...household1870, location: { lat: 35.0, lon: -81.0 } };
    const r = scoreCandidate(home, { ...base, location: { lat: 35.05, lon: -81.0 } });
    assert.ok(r.components.proximity.distanceMiles > 3);
    assert.ok(r.components.proximity.distanceMiles < 4);
    assert.equal(r.components.proximity.score, 0.9);
  });

  test('string locations parse as "County, ST"', () => {
    const home = { ...household1870, location: 'Example County, EX' };
    const r = scoreCandidate(home, { ...base, location: 'Example County, EX' });
    assert.equal(r.components.proximity.score, 0.85);
  });

  test('missing location is unknown', () => {
    const r = scoreCandidate({ members: household1870.members }, base);
    assert.equal(r.components.proximity.score, null);
  });
});

describe('documentary evidence (Bureau / probate)', () => {
  test('strongest signal sets the base; corroboration adds a little', () => {
    const one = scoreCandidate(household1870, strongCandidate, {
      freedmensBureau: { rationRecord: true },
    });
    const two = scoreCandidate(household1870, strongCandidate, {
      freedmensBureau: { rationRecord: true, mentioned: true },
    });
    assert.equal(one.components.freedmensBureau.score, 0.6);
    assert.equal(two.components.freedmensBureau.score, 0.65);
  });

  test('signals array form works', () => {
    const r = scoreCandidate(household1870, strongCandidate, {
      probate: { signals: ['namedInWill'] },
    });
    assert.equal(r.components.probate.score, 1);
    assert.deepEqual(r.components.probate.signalsFound, ['namedInWill']);
  });

  test('unknown signal names throw instead of being silently ignored', () => {
    assert.throws(
      () =>
        scoreCandidate(household1870, strongCandidate, {
          freedmensBureau: { signals: ['telepathy'] },
        }),
      TypeError,
    );
  });
});

describe('negative evidence', () => {
  const evidence = {
    freedmensBureau: { laborContract: true },
    probate: { namedInInventory: true },
  };

  test('minor and major items subtract points', () => {
    const clean = scoreCandidate(household1870, strongCandidate, evidence);
    const minor = scoreCandidate(household1870, strongCandidate, {
      ...evidence,
      negative: [{ severity: 'minor', detail: 'Age drift in one record.' }],
    });
    const major = scoreCandidate(household1870, strongCandidate, {
      ...evidence,
      negative: [{ severity: 'major', detail: 'Household appears intact elsewhere in 1865.' }],
    });
    assert.equal(minor.score, clean.score - 5);
    assert.equal(major.score, clean.score - 15);
    assert.equal(major.penalty, 15);
  });

  test('plain strings count as minor negative evidence', () => {
    const r = scoreCandidate(household1870, strongCandidate, {
      ...evidence,
      negative: ['One age is inconsistent across records.'],
    });
    assert.equal(r.penalty, 5);
    assert.equal(r.negativeEvidence[0].severity, 'minor');
  });

  test('disqualifying evidence vetoes even a perfect candidate', () => {
    const r = scoreCandidate(household1870, strongCandidate, {
      ...evidence,
      negative: [
        {
          severity: 'disqualifying',
          detail: 'Documented intact in another state in 1870.',
        },
      ],
    });
    assert.equal(r.confidence, 'ruled out');
    assert.ok(r.score <= 10);
    assert.equal(r.isProvenMatch, false);
  });

  test('penalty is capped and score never goes below zero', () => {
    const r = scoreCandidate(household1870, strongCandidate, {
      negative: Array.from({ length: 10 }, () => ({
        severity: 'major',
        detail: 'Problem.',
      })),
    });
    assert.equal(r.penalty, 40);
    assert.ok(r.score >= 0);
  });

  test('invalid severity throws', () => {
    assert.throws(
      () =>
        scoreCandidate(household1870, strongCandidate, {
          negative: [{ severity: 'fatal', detail: 'x' }],
        }),
      TypeError,
    );
  });
});

describe('custom weights and validation', () => {
  test('custom weights are normalized to 100', () => {
    const r = scoreCandidate(household1870, strongCandidate, {}, {
      weights: { cluster: 1, proximity: 1, surname: 1, freedmensBureau: 1, probate: 1 },
    });
    for (const component of Object.values(r.components)) {
      assert.equal(component.maxPoints, 20);
    }
  });

  test('zeroing a component removes it from coverage', () => {
    const r = scoreCandidate(household1870, strongCandidate, {}, {
      weights: { freedmensBureau: 0, probate: 0 },
    });
    assert.equal(r.coverage, 1);
  });

  test('unknown or negative weights throw', () => {
    assert.throws(
      () => scoreCandidate(household1870, strongCandidate, {}, { weights: { vibes: 10 } }),
      TypeError,
    );
    assert.throws(
      () => scoreCandidate(household1870, strongCandidate, {}, { weights: { cluster: -1 } }),
      RangeError,
    );
  });

  test('malformed inputs throw TypeError with a useful message', () => {
    assert.throws(() => scoreCandidate(null, strongCandidate), TypeError);
    assert.throws(() => scoreCandidate(household1870, null), TypeError);
    assert.throws(
      () => scoreCandidate({ members: 'nope' }, strongCandidate),
      /members must be an array/,
    );
    assert.throws(
      () => scoreCandidate(household1870, { enslaved: 'nope' }),
      /must be an array/,
    );
  });

  test('inputs are not mutated', () => {
    const household = structuredClone(household1870);
    const candidate = structuredClone(strongCandidate);
    const evidence = { negative: [{ severity: 'minor', detail: 'x' }] };
    const before = JSON.stringify({ household, candidate, evidence });
    scoreCandidate(household, candidate, evidence);
    assert.equal(JSON.stringify({ household, candidate, evidence }), before);
  });
});
