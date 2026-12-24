/**
 * wall1870-lib — candidate enslaver-household scoring for an 1870
 * formerly-enslaved household (the 1870 Wall method).
 *
 * Scores rank candidates for further research. They never prove a match:
 * `isProvenMatch` is always `false` and every result carries a disclaimer.
 */

export type Sex = 'M' | 'F' | 'male' | 'female' | string;

export interface Person1870 {
  name?: string;
  /** Age in the 1870 census. Alternatively provide `birthYear`. */
  age?: number;
  birthYear?: number;
  sex?: Sex;
  relation?: string;
  [key: string]: unknown;
}

export interface ScheduleEntry1860 {
  /** Age in the 1860 slave schedule. Alternatively provide `birthYear`. */
  age?: number;
  birthYear?: number;
  sex?: Sex;
  /** Rarely present on slave schedules; kept for other record types. */
  name?: string;
  [key: string]: unknown;
}

export interface Location {
  county?: string;
  state?: string;
  township?: string;
  district?: string;
  lat?: number;
  lon?: number;
  [key: string]: unknown;
}

export interface Household1870 {
  id?: string;
  surname?: string;
  /** Object or "County, ST" string. */
  location?: Location | string;
  members: Person1870[];
  [key: string]: unknown;
}

export interface Candidate1860 {
  id?: string;
  headName?: string;
  name?: string;
  surname?: string;
  location?: Location | string;
  /**
   * 1860 slave-schedule entries. Omit when the schedule has not been
   * checked (cluster = unknown); pass `[]` when it was checked and
   * lists nobody (evidence against the candidate).
   */
  enslaved?: ScheduleEntry1860[];
  evidence?: Evidence;
  [key: string]: unknown;
}

export type BureauSignal =
  | 'laborContract'
  | 'employerMatch'
  | 'complaint'
  | 'marriageRecord'
  | 'bankRecord'
  | 'rationRecord'
  | 'mentioned';

export type ProbateSignal =
  | 'namedInWill'
  | 'namedInInventory'
  | 'bequest'
  | 'estateDivision'
  | 'mentioned';

export interface DocumentaryEvidence<Signal extends string> {
  signals?: Signal[];
  /** Searched and found no link (weak negative, not zero). */
  searched?: boolean;
  searchedNoResult?: boolean;
  found?: boolean;
  detail?: string;
  [signal: string]: unknown;
}

export interface NegativeEvidenceItem {
  type?: string;
  severity?: 'minor' | 'major' | 'disqualifying';
  detail?: string;
  description?: string;
}

export interface Evidence {
  surname?:
    | boolean
    | 'exact'
    | 'variant'
    | 'none'
    | 'different'
    | { match: boolean | 'exact' | 'variant' | 'none' | 'different'; detail?: string };
  proximity?:
    | number
    | {
        distanceMiles?: number;
        sameTownship?: boolean;
        sameCounty?: boolean;
        adjacentCounty?: boolean;
      };
  /** `true` = present (unspecified); `false` = searched, no link found. */
  freedmensBureau?: boolean | DocumentaryEvidence<BureauSignal>;
  probate?: boolean | DocumentaryEvidence<ProbateSignal>;
  negative?: Array<string | NegativeEvidenceItem>;
  [key: string]: unknown;
}

export interface Weights {
  cluster: number;
  proximity: number;
  surname: number;
  freedmensBureau: number;
  probate: number;
}

export interface ScoreOptions {
  weights?: Partial<Weights>;
  evidenceById?: Record<string, Evidence>;
}

export type ConfidenceLabel =
  | 'strong candidate'
  | 'candidate'
  | 'weak'
  | 'ruled out';

export type ComponentStatus = 'supporting' | 'neutral' | 'negative' | 'unknown';

export interface ComponentResult {
  /** 0-1, or null when not assessed (unknown is not zero). */
  score: number | null;
  weight: number;
  points: number | null;
  maxPoints: number;
  status: ComponentStatus;
  detail: string;
  distanceMiles?: number | null;
  householdSurname?: string | null;
  candidateSurname?: string | null;
  signalsFound?: string[];
}

export interface ClusterMatch {
  member1870: Person1870;
  candidateEntry: ScheduleEntry1860;
  age1870: number;
  expectedAge1860: number;
  entryAge1860: number;
  ageDifference: number;
  sex: 'M' | 'F' | null;
  quality: number;
}

export interface ScoreResult {
  candidateId: string | null;
  candidateName: string | null;
  /** Coverage-adjusted score, 0-100. Ranks research priority only. */
  score: number;
  /** Weighted mean over assessed components only, 0-100. */
  rawScore: number;
  /** Fraction (0-1) of total weight that was assessed. */
  coverage: number;
  confidence: ConfidenceLabel;
  label: ConfidenceLabel;
  /** Always false. This library cannot prove a match. */
  isProvenMatch: false;
  disclaimer: string;
  components: {
    cluster: ComponentResult;
    proximity: ComponentResult;
    surname: ComponentResult;
    freedmensBureau: ComponentResult;
    probate: ComponentResult;
  };
  matchedMembers: ClusterMatch[];
  unmatchedMembers: Person1870[];
  excludedMembers: Array<{ member: Person1870; reason: string }>;
  negativeEvidence: Array<{
    type: string;
    severity: 'minor' | 'major' | 'disqualifying';
    detail: string;
    penalty: number;
  }>;
  penalty: number;
  reasons: string[];
  warnings: string[];
  /** Present on results from rankCandidates(). */
  rank?: number;
}

export declare const DISCLAIMER: string;
export declare const CONFIDENCE_LABELS: readonly ConfidenceLabel[];
export declare const DEFAULT_WEIGHTS: Readonly<Weights>;
export declare const CONFIDENCE_THRESHOLDS: Readonly<{
  strongCandidate: number;
  candidate: number;
  weak: number;
}>;
export declare const NEGATIVE_PENALTIES: Readonly<{
  minor: number;
  major: number;
  disqualifying: number;
}>;

export declare function scoreCandidate(
  household1870: Household1870,
  candidate1860: Candidate1860,
  evidence?: Evidence,
  options?: ScoreOptions,
): ScoreResult;

export declare function rankCandidates(
  household1870: Household1870,
  candidates: Array<Candidate1860 | { candidate: Candidate1860; evidence?: Evidence }>,
  options?: ScoreOptions,
): ScoreResult[];

/** Human-readable breakdown of a score result, disclaimer included. */
export declare function explain(result: ScoreResult): string;

/** Low-level age/sex cluster match (1870 members vs 1860 entries). */
export declare function matchCluster(
  members1870: Person1870[],
  entries1860: ScheduleEntry1860[] | null,
): {
  score: number | null;
  matched: ClusterMatch[];
  unmatched: unknown[];
  excluded: unknown[];
  eligibleCount: number;
  entryCount: number;
  warnings: string[];
};

/** Quality (0-1) of one projected-1860 pairing; 0 = impossible. */
export declare function pairQuality(
  expectedAge1860: number,
  sex1870: 'M' | 'F' | null,
  entryAge1860: number,
  entrySex: 'M' | 'F' | null,
): number;
