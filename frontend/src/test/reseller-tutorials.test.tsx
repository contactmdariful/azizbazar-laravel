import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseYouTubeVideoId, youtubeEmbedUrl, youtubeWatchUrl } from '@/lib/youtube';
import ResellerTutorials from '@/components/reseller/ResellerTutorials';

vi.mock('@/hooks/useResellerTutorials', () => ({
  useResellerTutorials: () => ({ data: [
    { id: 'lesson-1', title: 'Create your first order', youtube_video_id: 'dQw4w9WgXcQ', sort_order: 1, is_published: true },
    { id: 'lesson-2', title: 'Manage your wallet', youtube_video_id: 'aqz-KE-bpKQ', sort_order: 2, is_published: true },
  ], isLoading: false, isError: false }),
}));
afterEach(cleanup);

describe('YouTube video links', () => {
  it.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&feature=share',
    'https://youtu.be/dQw4w9WgXcQ?si=test',
    'https://youtube.com/shorts/dQw4w9WgXcQ',
    'https://m.youtube.com/live/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
  ])('accepts supported YouTube link %s', link => {
    expect(parseYouTubeVideoId(link)).toBe('dQw4w9WgXcQ');
  });
  it.each(['https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', 'https://youtu.be/short', 'https://youtube.com/playlist?list=123', 'not a URL'])('rejects invalid or unrelated link %s', link => {
    expect(parseYouTubeVideoId(link)).toBeNull();
  });
});

describe('reseller tutorial lessons', () => {
  it('opens a lesson from the title list with an embedded video and YouTube link', () => {
    render(<MemoryRouter initialEntries={['/reseller?section=tutorials']}><ResellerTutorials /></MemoryRouter>);
    fireEvent.click(screen.getByRole('link', { name: /Create your first order/ }));
    expect(screen.getByTitle('Create your first order')).toHaveAttribute('src', youtubeEmbedUrl('dQw4w9WgXcQ'));
    expect(screen.getByRole('link', { name: 'Open YouTube' })).toHaveAttribute('href', youtubeWatchUrl('dQw4w9WgXcQ'));
    fireEvent.click(screen.getByRole('link', { name: 'Next lesson' }));
    expect(screen.getByTitle('Manage your wallet')).toHaveAttribute('src', youtubeEmbedUrl('aqz-KE-bpKQ'));
    fireEvent.click(screen.getByRole('link', { name: 'All lessons' }));
    expect(screen.queryByTitle('Manage your wallet')).not.toBeInTheDocument();
  });
  it('does not display a video for an unavailable lesson', () => {
    render(<MemoryRouter initialEntries={['/reseller?section=tutorials&lesson=missing']}><ResellerTutorials /></MemoryRouter>);
    expect(screen.queryByRole('link', { name: 'Open YouTube' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All lessons' })).toHaveAttribute('href', '/reseller?section=tutorials');
  });
});