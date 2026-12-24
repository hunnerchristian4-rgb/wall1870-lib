# wall1870-lib

**Score candidate enslaver households for an 1870 formerly-enslaved household — and know exactly why each one ranks where it does.**

Zero dependencies. Node ≥ 18. ESM, with TypeScript types.

> **This library never claims a proven match.** Every result carries
> `isProvenMatch: false` and a disclaimer. Scores rank candidates for
> further research; only documentary evidence naming the people involved
> can establish an identification.

## The 1870 wall

The 1870 census is the first to name formerly enslaved people in family
households. The 1860 slave schedules, by contrast, list enslaved people
only as age/sex tallies under an enslaver's name — no names at all.

That gap is the wall every descendant researcher hits: *which* 1860
household held this family?

You can't match a person. But you can match a **pattern**. Project the
whole 1870 household back ten years — a 42-year-old father, a 38-year-old
mother, a 17-year-old daughter, a 14-year-old son become 32M, 28F, 7F, 4M —
and ask which candidate's 1860 schedule contains that same cluster. Then
layer on proximity, surname, Freedmen's Bureau records, and probate
evidence, subtract for negative evidence, and rank.

That's the 1870 Wall method. This library implements it, transparently.

## Demo

All demo data is **synthetic** — invented people, invented county
(`examples/synthetic-data.mjs`). Run it with `npm run demo`:

```text
1870 household (synthetic): Henry & Mabel Cole, Example County
Ranked candidate 1860 households — research priority, NOT proven matches:

  #1 Josiah Cole     97.5/100  strong candidate
  #2 Thomas Reed     41.6/100  weak
  #3 Walter Vane      9.5/100  ruled out
  #4 Elias Cole        10/100  ruled out

--- Why the top candidate ranks first ---

#1 Josiah Cole — 97.5/100 (strong candidate)
Evidence coverage: 100% of components assessed

Age/sex cluster (1870 household projected back to 1860): [##########] 95% (38/40 pts, supporting)
  4 of 4 eligible 1870 member(s) match an 1860 schedule entry by age/sex (schedule lists 6 people). 1 member(s) born after 1860 excluded, not counted against the candidate.
Proximity: [##########] 100% (20/20 pts, supporting)
  Same township/district in 1860 and 1870.
Surname: [##########] 100% (15/15 pts, supporting)
  1870 surname "cole" exactly matches the candidate's surname.
Freedmen's Bureau: [##########] 100% (15/15 pts, supporting)
  Freedmen's Bureau: labor contract naming the candidate as employer.
Probate: [##########] 95% (9.5/10 pts, supporting)
  Probate: matching people named in the estate inventory.

Cluster matches (1870 member -> expected 1860 age vs schedule entry):
  - Henry Cole, age 42 in 1870 (expected 32 in 1860) -> schedule entry age 32, sex M (age difference 0)
  - Mabel Cole, age 38 in 1870 (expected 28 in 1860) -> schedule entry age 29, sex F (age difference 1)
  - Ruth Cole, age 17 in 1870 (expected 7 in 1860) -> schedule entry age 7, sex F (age difference 0)
  - Samuel Cole, age 14 in 1870 (expected 4 in 1860) -> schedule entry age 4, sex M (age difference 0)
Excluded from cluster (not counted against candidate): Ada Cole (born after 1860)

Disclaimer: This score ranks a candidate for further research. It is NOT a proven match, ...
```

Note candidate #4: a *perfect* cluster and matching surname — ruled out
anyway, because disqualifying negative evidence vetoes the score. That's
the point. A pretty pattern is not proof, and contrary documents win.

## Install

Not yet published to npm. Clone the repository and install from the local
path, or vendor the `src/` folder — there are no dependencies to fetch:

```bash
npm install ./wall1870-lib
```

## Quickstart

```js
import { rankCandidates, explain } from 'wall1870-lib';

const household1870 = {
  surname: 'Cole',
  location: { township: 'Mill Creek', county: 'Example', state: 'EX' },
  members: [
    { name: 'Henry Cole', age: 42, sex: 'M' },
    { name: 'Mabel Cole', age: 38, sex: 'F' },
    { name: 'Ruth Cole', age: 17, sex: 'F' },
    { name: 'Samuel Cole', age: 14, sex: 'M' },
    { name: 'Ada Cole', age: 6, sex: 'F' }, // born after 1860: excluded, not penalized
  ],
};

const candidates = [
  {
    candidate: {
      id: 'a',
      headName: 'Josiah Cole',
      location: { township: 'Mill Creek', county: 'Example', state: 'EX' },
      // 1860 slave schedule entries: age/sex only, as in the real records.
      enslaved: [
        { age: 32, sex: 'M' }, { age: 29, sex: 'F' },
        { age: 7, sex: 'F' }, { age: 4, sex: 'M' },
        { age: 61, sex: 'F' }, { age: 19, sex: 'M' },
      ],
    },
    evidence: {
      freedmensBureau: { laborContract: true },
      probate: { namedInInventory: true },
    },
  },
  // ...more candidates
];

const ranked = rankCandidates(household1870, candidates);
console.log(ranked[0].score, ranked[0].confidence, ranked[0].isProvenMatch);
// 97.5 'strong candidate' false
console.log(explain(ranked[0]));
```

## How scoring works

Five weighted components, each scored 0–1 or left **unknown**:

| Component | Weight | What it measures |
| --- | ---: | --- |
| Age/sex cluster | 40 | Optimal assignment of the 1870 household (projected back 10 years) onto the candidate's 1860 schedule entries. Census age noise is tolerated (quality decays over a ±5-year window); sex mismatch is incompatible; children born after 1860 are excluded, never penalized; very large schedules get a mild specificity discount. |
| Proximity | 20 | Same township > same county > adjacent county > same state > different state, or a distance decay curve when miles/coordinates are known. |
| Surname | 15 | Exact match, spelling variant (edit distance / Soundex), or different. A different surname scores 0.2, **never zero** — many formerly enslaved families did not take an enslaver's surname. |
| Freedmen's Bureau | 15 | Labor contract naming the candidate as employer, employer match, complaint, marriage/cohabitation record, Freedman's Bank record, ration record, mention. |
| Probate | 10 | Named in will, matching people in estate inventory/division, bequest, mention. |

Three design rules keep the score honest:

1. **Unknown is not zero.** If you haven't checked the Bureau records,
   that component is `null`, not 0. It lowers `coverage`, and the headline
   score is coverage-adjusted (`rawScore × (0.55 + 0.45 × coverage)`), so
   thin-but-perfect evidence can't outrank well-documented evidence.
   "Searched, nothing found" is different from "not searched" — it scores
   a low 0.2, because record survival is patchy.
2. **Negative evidence counts.** Minor items subtract 5 points, major
   items 15 (capped at 40). A `disqualifying` item — e.g. documents
   showing the candidate's enslaved household intact somewhere else in
   1870 — vetoes the candidate outright: label `ruled out`, ranked last,
   whatever the pattern looked like.
3. **Labels are capped by evidence quality.** No cluster assessment, no
   "strong candidate". Low coverage caps at "weak". A poor cluster match
   can't be rescued by paperwork alone.

### Confidence labels

| Label | Meaning |
| --- | --- |
| `strong candidate` | Score ≥ 75 with solid coverage and a real cluster match. Dig here first. Still not proof. |
| `candidate` | Score ≥ 50. Worth serious work. |
| `weak` | Score ≥ 25, or capped by thin evidence. Keep on the list, deprioritized. |
| `ruled out` | Score < 25 on current evidence, or vetoed by disqualifying evidence. "Ruled out" means *on the evidence supplied* — new records can reopen any candidate. |

## API

### `scoreCandidate(household1870, candidate1860, evidence?, options?)`

Scores one candidate. Returns:

```js
{
  candidateId, candidateName,
  score,          // 0-100, coverage-adjusted, penalties applied
  rawScore,       // 0-100 over assessed components only
  coverage,       // 0-1 fraction of weight assessed
  confidence,     // 'strong candidate' | 'candidate' | 'weak' | 'ruled out'
  isProvenMatch,  // always false
  disclaimer,     // always present
  components: { cluster, proximity, surname, freedmensBureau, probate },
  //   each: { score|null, weight, points|null, maxPoints, status, detail }
  matchedMembers, unmatchedMembers, excludedMembers,
  negativeEvidence, penalty, reasons, warnings,
}
```

### `rankCandidates(household1870, candidates, options?)`

Scores and sorts candidates (ruled-out last, vetoed candidates below even
those; deterministic tie-breaks). Each entry is a candidate object —
optionally with its own `evidence` property — or a `{ candidate, evidence }`
wrapper. Results gain a 1-based `rank`.

### `explain(result)`

Plain-text breakdown of a result: component bars, cluster matches,
negative evidence, warnings, and the disclaimer. Safe to paste into
research notes without overstating the case.

### Options

`options.weights` overrides any subset of the component weights (they are
normalized to 100). `options.evidenceById` supplies evidence keyed by
candidate `id` in `rankCandidates`.

### Evidence shape

```js
evidence = {
  surname: 'exact' | 'variant' | 'different' | { match, detail },
  proximity: { distanceMiles } | { sameTownship } | { sameCounty } | { adjacentCounty },
  freedmensBureau: true | false | { laborContract, employerMatch, complaint,
                                    marriageRecord, bankRecord, rationRecord,
                                    mentioned, searched, detail },
  probate: true | false | { namedInWill, namedInInventory, bequest,
                            estateDivision, mentioned, searched, detail },
  negative: [
    'a plain string counts as minor',
    { severity: 'minor' | 'major' | 'disqualifying', type, detail },
  ],
}
```

For Bureau/probate, `true` means "present, unspecified" and `false` means
"searched, no link found". Omit the field entirely for "not searched".

### Data notes

- Ages may be given as `age` (in the census year) or `birthYear`, on both
  sides. Sex accepts `M`/`F`/`male`/`female` and similar.
- Locations accept `{ county, state, township, lat, lon }` or a
  `"County, ST"` string.
- **Omit `candidate.enslaved`** when the 1860 schedule hasn't been checked
  (cluster unknown); pass **`[]`** when it was checked and lists nobody
  (evidence against). The distinction matters and the library preserves it.
- Inputs are never mutated. Malformed inputs throw `TypeError`/`RangeError`
  with specific messages rather than scoring garbage.

## Limitations — read before citing a score

- **A score is a research priority, not a probability and not proof.**
  There is no validated ground-truth dataset behind these weights; they
  encode research judgment, and you can override them.
- Census ages were rounded, guessed, and sometimes deliberately misstated.
  The ±5-year tolerance helps, but a real family can score poorly and a
  coincidental cluster can score well — especially in large schedules.
- Families were split by sale, death, and forced migration. A partial
  cluster match may be the true household; a complete one may not be.
- Surname evidence cuts both ways and is deliberately weak. Treat a match
  as a hint, a mismatch as almost no information.
- Record survival is uneven by county, race, and wealth. Absence of
  Bureau or probate evidence often says more about archives than families.
- Keep living people private, and don't contact descendants or DNA matches
  on the strength of a score. A ranked candidate is a question, not an answer.

## Development

```bash
npm test        # node --test, 58 tests
npm run demo    # synthetic-data demo
```

## License

MIT © 2026 Hunter Christian Smith. See [LICENSE](LICENSE).
