import { describe, expect, it } from 'vitest';
import { extraBrowserPixels } from './useMetaTrackingConfig';

describe('additional Meta Pixels in the browser', () => {
  it('keeps valid browser Pixels, never the main one, no duplicates, at most 5', () => {
    expect(extraBrowserPixels([{ id: '222222222' }, { id: 'bad' }, { id: '111111111' }, { id: '333333333', browser: false }, { id: '222222222' }], '111111111')).toEqual(['222222222']);
    expect(extraBrowserPixels(Array.from({ length: 8 }, (_, i) => ({ id: `90000000${i}` })), '1')).toHaveLength(5);
    expect(extraBrowserPixels(null, '1')).toEqual([]);
  });
});
