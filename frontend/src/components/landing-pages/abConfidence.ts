/**
 * Statistical-significance helpers for the Performance page's A/B test panel.
 *
 * Ported from Zabely's reference implementation
 * (frontend/src/components/landing/editor/AbTests.tsx — `confidence()`), which this effort has
 * been porting UI/UX from throughout. Zabely shows raw per-variant conversion numbers with no
 * significance measure at all — these functions add that missing layer: a standard two-proportion
 * z-test confidence level, plus the same minimum-sample-size gate Zabely applies before ever
 * declaring a winner (classic A/B-testing hygiene against early-peeking false positives).
 */

/**
 * How sure we can be that variant A's and B's true conversion rates actually differ, as an
 * integer percent 0-99 (two-proportion z-test against the normal distribution, Abramowitz–Stegun
 * approximation for the tail — matches Zabely's implementation exactly, verified against known
 * z/p-value pairs in the test suite).
 *
 * Returns 0 when either variant has fewer than 1 view (division by zero would otherwise occur).
 */
export function abConfidence(ordersA: number, viewsA: number, ordersB: number, viewsB: number): number {
  if (viewsA < 1 || viewsB < 1) return 0;
  const pa = ordersA / viewsA;
  const pb = ordersB / viewsB;
  const pooled = (ordersA + ordersB) / (viewsA + viewsB);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / viewsA + 1 / viewsB));
  if (!se) return 0;
  const z = Math.abs(pa - pb) / se;
  // Standard normal CDF, Abramowitz–Stegun formula 26.2.17 (same one Zabely uses).
  const t = 1 / (1 + 0.2316419 * z);
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const tail = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return Math.min(99, Math.round((1 - 2 * tail) * 100));
}

/** Minimum-sample-size gate: at least 100 visits on each variant and 10 orders combined — same thresholds Zabely uses. */
export function abHasEnoughData(viewsA: number, viewsB: number, ordersA: number, ordersB: number): boolean {
  return viewsA >= 100 && viewsB >= 100 && ordersA + ordersB >= 10;
}

export interface AbVerdict {
  /** Confidence level 0-99 that the two variants' conversion rates genuinely differ. */
  confidence: number;
  /** false until the minimum-sample-size gate is met — no winner should be declared before this. */
  enoughData: boolean;
  /** 'a' | 'b' | null — which variant currently has the higher raw conversion rate (null if tied or no data). */
  leading: 'a' | 'b' | null;
  /** true once enoughData is true AND confidence has crossed the 95% bar — i.e. a winner may be safely declared. */
  hasWinner: boolean;
}

const CONFIDENCE_BAR = 95;

/** Combines abConfidence + abHasEnoughData into the single verdict the UI needs to render its message. */
export function abVerdict(ordersA: number, viewsA: number, ordersB: number, viewsB: number): AbVerdict {
  const confidence = abConfidence(ordersA, viewsA, ordersB, viewsB);
  const enoughData = abHasEnoughData(viewsA, viewsB, ordersA, ordersB);
  const ra = viewsA > 0 ? ordersA / viewsA : 0;
  const rb = viewsB > 0 ? ordersB / viewsB : 0;
  const leading: 'a' | 'b' | null = ra === rb ? null : ra > rb ? 'a' : 'b';
  return { confidence, enoughData, leading, hasWinner: enoughData && confidence >= CONFIDENCE_BAR && leading !== null };
}
