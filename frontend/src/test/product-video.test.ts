import { describe, it, expect } from 'vitest';
import { parseProductVideoUrl, productVideoEmbedUrl } from '@/lib/productVideo';

describe('product video', () => {
  it('recognises YouTube Shorts links', () => {
    expect(parseProductVideoUrl('https://youtube.com/shorts/6-RZAskNSSE?si=KGLI24wuCQXGp9HA')).toEqual({ type: 'youtube', id: '6-RZAskNSSE' });
  });

  it('recognises Facebook share links instead of treating them as a video file', () => {
    expect(parseProductVideoUrl('https://www.facebook.com/share/r/17ajMvVhN4/').type).toBe('facebook');
  });

  it('starts YouTube with sound (not muted)', () => {
    const url = productVideoEmbedUrl(parseProductVideoUrl('https://youtu.be/xBgmwRarQtc'), true)!;
    expect(url).toContain('mute=0');
    expect(url).not.toContain('mute=1');
  });

  it('starts Vimeo and Facebook with sound', () => {
    expect(productVideoEmbedUrl(parseProductVideoUrl('https://vimeo.com/123456'), true)).toContain('muted=0');
    expect(productVideoEmbedUrl(parseProductVideoUrl('https://www.facebook.com/share/v/1B67Y6o6Jw/'), true)).toContain('mute=0');
  });
});
