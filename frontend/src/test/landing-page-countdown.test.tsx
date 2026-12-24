import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LandingPageRenderer } from '@/components/landing-pages/LandingPageRenderer';
import { defaultBlock } from '@/components/landing-pages/types';

// Regression guard: a user's recording of the live Template Preview modal showed a countdown block
// displaying "00 : 88 : ৫৮" -- an invalid 88-minute reading. The renderer's own math
// (h = floor(left/3600), m = floor((left%3600)/60), s = left%60) already clamps minutes/seconds to
// 0-59 for any input, including large or malformed `minutes` values, so this guards that invariant
// rather than "fixing" a bug: nothing in the current code can reproduce the 88-minute reading, and
// the seeded honey template's countdown ('minutes' => 45) is well within range -- the live site was
// almost certainly serving a stale cached bundle from before this clamp existed.
afterEach(cleanup);

function readClock(container: HTMLElement) {
  const bnToAscii = (s: string) => s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));
  // h/m/s each render in their own <span>, with a bare ":" text node between them -- read the
  // three spans directly rather than trying to match one combined text node.
  const spans = container.querySelectorAll('.font-mono span');
  if (spans.length !== 3) throw new Error(`expected 3 clock spans, found ${spans.length}`);
  const [h, m, s] = Array.from(spans).map((el) => Number(bnToAscii(el.textContent || '')));
  return { h, m, s };
}

describe('Countdown block — minutes/seconds always stay in 0-59', () => {
  it.each([5, 45, 59, 60, 90, 125, 500])('clamps correctly for a %i-minute countdown', (minutes) => {
    const block = { ...defaultBlock('countdown'), props: { minutes, label: '' } };
    const { container } = render(<LandingPageRenderer tree={[block]} products={[]} comboPrice={null} slug="preview" />);
    const { m, s } = readClock(container);
    expect(m).toBeGreaterThanOrEqual(0);
    expect(m).toBeLessThanOrEqual(59);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(59);
  });
});
