export type ProductVideoType = 'youtube' | 'vimeo' | 'facebook' | 'direct';

export interface ParsedProductVideo {
  type: ProductVideoType;
  id: string;
}

const YOUTUBE_RE =
  /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/;
const VIMEO_RE = /vimeo\.com\/(?:video\/)?(\d+)/;
const FACEBOOK_RE = /^https?:\/\/(?:(?:www|m|web)\.)?(?:facebook\.com|fb\.watch)\//i;

export const parseProductVideoUrl = (url: string): ParsedProductVideo => {
  const trimmed = url.trim();
  const yt = trimmed.match(YOUTUBE_RE);
  if (yt) return { type: 'youtube', id: yt[1] };
  const vimeo = trimmed.match(VIMEO_RE);
  if (vimeo) return { type: 'vimeo', id: vimeo[1] };
  if (FACEBOOK_RE.test(trimmed)) return { type: 'facebook', id: trimmed };
  return { type: 'direct', id: trimmed };
};

/**
 * Embed URL for hosted players. Videos always ask to start WITH sound;
 * if the browser refuses sound-on autoplay the player stays paused and the
 * customer taps play (never silently muted).
 */
export const productVideoEmbedUrl = (video: ParsedProductVideo, autoPlay: boolean): string | null => {
  const ap = autoPlay ? 1 : 0;
  switch (video.type) {
    case 'youtube':
      return `https://www.youtube.com/embed/${video.id}?autoplay=${ap}&mute=0&playsinline=1&loop=1&playlist=${video.id}&controls=1&modestbranding=1&rel=0`;
    case 'vimeo':
      return `https://player.vimeo.com/video/${video.id}?autoplay=${ap}&muted=0&loop=1&playsinline=1`;
    case 'facebook':
      return `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(video.id)}&show_text=false&autoplay=${autoPlay}&mute=0&allowfullscreen=true`;
    default:
      return null;
  }
};

export const MAX_PRODUCT_VIDEO_MB = 50;
