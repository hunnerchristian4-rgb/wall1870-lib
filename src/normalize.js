/**
 * Input normalization helpers: sexes, surnames, locations, ages.
 * Everything here is pure and defensive — historical records are messy,
 * so the library accepts the shapes researchers actually have.
 */

const MALE = new Set(['m', 'male', 'man', 'boy', 'son', 'husband', 'father']);
const FEMALE = new Set([
  'f',
  'female',
  'woman',
  'girl',
  'daughter',
  'wife',
  'mother',
]);

/** Normalize a sex value to 'M' | 'F' | null (unknown). */
export function normalizeSex(value) {
  if (value == null) return null;
  const v = String(value).trim().toLowerCase();
  if (MALE.has(v)) return 'M';
  if (FEMALE.has(v)) return 'F';
  return null;
}

/**
 * Age of a person in a given census year. Accepts an explicit `age`
 * (assumed to be the age in `censusYear`) or a `birthYear`.
 * Returns null when neither is usable.
 */
export function ageInYear(person, censusYear) {
  if (person == null || typeof person !== 'object') return null;
  if (Number.isFinite(person.age)) return person.age;
  if (Number.isFinite(person.birthYear)) return censusYear - person.birthYear;
  return null;
}

export function assertAge(age, context) {
  if (age != null && (age < 0 || age > 120)) {
    throw new RangeError(`${context}: age ${age} is outside 0-120`);
  }
}

/** Last whitespace-separated token of a name, lowercased, punctuation stripped. */
export function surnameOf(name) {
  if (!name) return null;
  const tokens = String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return null;
  // Drop generational suffixes so "John Cole Jr" -> "cole".
  const suffixes = new Set(['jr', 'sr', 'ii', 'iii', 'iv', 'md', 'esq']);
  while (tokens.length > 1 && suffixes.has(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  return tokens[tokens.length - 1];
}

/** Classic American Soundex, for surname-variant detection. */
export function soundex(word) {
  if (!word) return null;
  const letters = String(word).toUpperCase().replace(/[^A-Z]/g, '');
  if (!letters) return null;
  const codes = {
    B: '1', F: '1', P: '1', V: '1',
    C: '2', G: '2', J: '2', K: '2', Q: '2', S: '2', X: '2', Z: '2',
    D: '3', T: '3',
    L: '4',
    M: '5', N: '5',
    R: '6',
  };
  let result = letters[0];
  let prev = codes[letters[0]] ?? '';
  for (let i = 1; i < letters.length && result.length < 4; i++) {
    const code = codes[letters[i]] ?? '';
    // H and W do not break adjacency; vowels do.
    if (code && code !== prev) result += code;
    if (letters[i] !== 'H' && letters[i] !== 'W') prev = code;
  }
  return result.padEnd(4, '0');
}

/** Levenshtein edit distance (small strings only: surnames). */
export function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[n];
}

function cleanPlace(value) {
  if (!value) return null;
  const v = String(value)
    .trim()
    .toLowerCase()
    .replace(/\b(county|parish|co\.?|township|twp\.?|district|beat|precinct)\b/g, '')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return v || null;
}

/**
 * Normalize a location given as an object
 * ({ county, state, township, lat, lon }) or a string ("Example County, EX").
 * Returns { county, state, township, lat, lon } with nulls for unknowns.
 */
export function normalizeLocation(location) {
  const empty = { county: null, state: null, township: null, lat: null, lon: null };
  if (!location) return empty;
  if (typeof location === 'string') {
    const parts = location.split(',').map((p) => p.trim()).filter(Boolean);
    return {
      ...empty,
      county: cleanPlace(parts[0]),
      state: parts.length > 1 ? cleanPlace(parts[parts.length - 1]) : null,
    };
  }
  if (typeof location === 'object') {
    const lat = location.lat ?? location.latitude;
    const lon = location.lon ?? location.lng ?? location.longitude;
    return {
      county: cleanPlace(location.county ?? location.parish),
      state: cleanPlace(location.state),
      township: cleanPlace(location.township ?? location.district ?? location.beat),
      lat: Number.isFinite(lat) ? lat : null,
      lon: Number.isFinite(lon) ? lon : null,
    };
  }
  return empty;
}

/** Great-circle distance in miles between two {lat, lon} points. */
export function haversineMiles(a, b) {
  const R = 3958.8;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function round(value, places = 1) {
  if (value == null || !Number.isFinite(value)) return value;
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}
