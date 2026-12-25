import { describe, it, expect } from 'vitest';
import { abConfidence, abHasEnoughData, abVerdict } from '@/components/landing-pages/abConfidence';

// Phase 8 (ধাপ ৮ -- Performance/A-B statistical rigor): the existing A/B panel showed only raw
// per-variant conversion numbers with no significance measure at all (confirmed by reading
// backend/app/Functions/LandingPages.php's abTestOut() and the Performance page before this
// change). Zabely's reference AbTests.tsx has exactly this: a two-proportion z-test `confidence()`
// plus a minimum-sample-size gate (>=100 views each variant, >=10 orders combined) before ever
// declaring a winner, with a 95% confidence bar. These tests pin abConfidence's math against
// hand-computable z/p-value pairs so a future refactor can't silently break the significance math.

describe('abConfidence -- two-proportion z-test', () => {
  it('returns 0 when either variant has no views (undefined otherwise)', () => {
    expect(abConfidence(0, 0, 5, 100)).toBe(0);
    expect(abConfidence(5, 100, 0, 0)).toBe(0);
  });

  it('returns 0 for identical conversion rates (z = 0, two-tailed p = 1, confidence = 0)', () => {
    expect(abConfidence(10, 200, 10, 200)).toBe(0);
  });

  it('matches a hand-computed z-test for a clear, large difference (z ~ 4.4 -> ~99% confidence)', () => {
    // pa = 50/200 = 0.25, pb = 20/200 = 0.10, pooled = 70/400 = 0.175
    // se = sqrt(0.175*0.825*(1/200+1/200)) ~= 0.02691
    // z = |0.25-0.10| / 0.02691 ~= 5.575 -> essentially certain, clamped to 99
    const conf = abConfidence(50, 200, 20, 200);
    expect(conf).toBeGreaterThanOrEqual(99);
  });

  it('matches a hand-computed z-test for a small, inconclusive difference (z well under 1.96 -> well under 95%)', () => {
    // pa = 11/200 = 0.055, pb = 9/200 = 0.045, pooled = 20/400 = 0.05
    // se = sqrt(0.05*0.95*(1/200+1/200)) ~= 0.01541, z ~= 0.649 -- nowhere near the 1.96 bar,
    // so this must land well below 95% confidence (actual two-tailed-normal value: 35%).
    const conf = abConfidence(11, 200, 9, 200);
    expect(conf).toBeGreaterThanOrEqual(20);
    expect(conf).toBeLessThanOrEqual(56);
  });

  it('crosses the classic 95%-confidence bar right around z ~= 1.96 (the standard two-tailed 0.05 threshold)', () => {
    // pa = 60/500 = 0.12, pb = 40/500 = 0.08, pooled = 100/1000 = 0.10
    // se = sqrt(0.10*0.90*(1/500+1/500)) ~= 0.01897
    // z = 0.04 / 0.01897 ~= 2.108 -> just past 1.96 -> confidence should be >= 95
    const conf = abConfidence(60, 500, 40, 500);
    expect(conf).toBeGreaterThanOrEqual(95);
  });

  it('is symmetric in which variant is "A" vs "B"', () => {
    expect(abConfidence(50, 200, 20, 200)).toBe(abConfidence(20, 200, 50, 200));
  });

  it('never exceeds 99', () => {
    expect(abConfidence(1000, 1000, 0, 1000)).toBeLessThanOrEqual(99);
  });
});

describe('abHasEnoughData -- minimum-sample-size gate', () => {
  it('requires at least 100 views on EACH variant', () => {
    expect(abHasEnoughData(99, 500, 5, 10)).toBe(false);
    expect(abHasEnoughData(500, 99, 5, 10)).toBe(false);
    expect(abHasEnoughData(100, 100, 5, 5)).toBe(true);
  });

  it('requires at least 10 combined orders', () => {
    expect(abHasEnoughData(500, 500, 4, 5)).toBe(false); // 9 total
    expect(abHasEnoughData(500, 500, 5, 5)).toBe(true); // 10 total
  });
});

describe('abVerdict -- combined verdict used by the Performance UI', () => {
  it('never claims a winner before the sample-size gate is met, even with extreme rates', () => {
    const v = abVerdict(20, 50, 1, 50); // huge rate gap but only 50 views each, 21 orders... still fails the views>=100 gate
    expect(v.enoughData).toBe(false);
    expect(v.hasWinner).toBe(false);
  });

  it('declares a winner only once BOTH enough data and >=95% confidence are true', () => {
    const v = abVerdict(60, 500, 40, 500);
    expect(v.enoughData).toBe(true);
    expect(v.confidence).toBeGreaterThanOrEqual(95);
    expect(v.leading).toBe('a');
    expect(v.hasWinner).toBe(true);
  });

  it('withholds a winner when data is sufficient but the gap is not significant', () => {
    const v = abVerdict(105, 1000, 95, 1000);
    expect(v.enoughData).toBe(true);
    expect(v.hasWinner).toBe(false);
  });

  it('reports leading=null for a tie, and never a winner for a tie', () => {
    const v = abVerdict(50, 500, 50, 500);
    expect(v.leading).toBeNull();
    expect(v.hasWinner).toBe(false);
  });
});
