/**
 * SYNTHETIC EXAMPLE DATA ONLY.
 *
 * Every person, place, and record below is invented for demonstration.
 * Any resemblance to real families is coincidental. Do not use this
 * data for research.
 */

export const household1870 = {
  id: 'synthetic-household-1870',
  surname: 'Cole',
  location: { township: 'Mill Creek', county: 'Example', state: 'EX' },
  members: [
    { name: 'Henry Cole', age: 42, sex: 'M', relation: 'head' },
    { name: 'Mabel Cole', age: 38, sex: 'F', relation: 'wife' },
    { name: 'Ruth Cole', age: 17, sex: 'F', relation: 'daughter' },
    { name: 'Samuel Cole', age: 14, sex: 'M', relation: 'son' },
    // Born after 1860: cannot appear in the 1860 schedule, and the
    // library excludes her instead of counting her against candidates.
    { name: 'Ada Cole', age: 6, sex: 'F', relation: 'daughter' },
  ],
};

export const candidates = [
  {
    candidate: {
      id: 'synthetic-a',
      headName: 'Josiah Cole',
      location: { township: 'Mill Creek', county: 'Example', state: 'EX' },
      // 1860 slave schedule: age/sex only, no names — as in the real records.
      enslaved: [
        { age: 32, sex: 'M' },
        { age: 29, sex: 'F' },
        { age: 7, sex: 'F' },
        { age: 4, sex: 'M' },
        { age: 61, sex: 'F' },
        { age: 19, sex: 'M' },
      ],
    },
    evidence: {
      freedmensBureau: { laborContract: true },
      probate: { namedInInventory: true },
    },
  },
  {
    candidate: {
      id: 'synthetic-b',
      headName: 'Thomas Reed',
      location: { county: 'Example', state: 'EX' },
      enslaved: [
        { age: 31, sex: 'M' },
        { age: 25, sex: 'F' },
        { age: 12, sex: 'M' },
        { age: 45, sex: 'F' },
      ],
    },
    evidence: {
      freedmensBureau: false, // searched, no link found
    },
  },
  {
    candidate: {
      id: 'synthetic-c',
      headName: 'Elias Cole',
      location: { county: 'Example', state: 'EX' },
      enslaved: [
        { age: 33, sex: 'M' },
        { age: 28, sex: 'F' },
        { age: 8, sex: 'F' },
        { age: 5, sex: 'M' },
      ],
    },
    evidence: {
      freedmensBureau: { mentioned: true },
      negative: [
        {
          type: 'documented-elsewhere',
          severity: 'disqualifying',
          detail:
            'Synthetic example: an 1864 record documents this candidate\'s ' +
            'enslaved household, with matching ages, still intact in another ' +
            'state in 1870 under different names.',
        },
      ],
    },
  },
  {
    candidate: {
      id: 'synthetic-d',
      headName: 'Walter Vane',
      location: { county: 'Faraway', state: 'EX' },
      enslaved: [
        { age: 50, sex: 'M' },
        { age: 48, sex: 'F' },
      ],
    },
    evidence: {},
  },
];
