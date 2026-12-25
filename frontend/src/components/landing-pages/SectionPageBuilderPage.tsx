// The page component that wires SectionPageBuilder (the Section-model editor) to a real
// `landing_pages` row, mirroring LandingPageBuilder.tsx's own fetch/save/publish pattern for the
// v1 (Block[]) editor. A `builder2`-mode page stores its content in the SAME `tree` column as a
// v1 page -- `mode` alone tells every reader (this page, LandingPagePublic.tsx, the Laravel
// backend) which shape to expect (see LandingPages.php's VALID_MODES comment).
import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, ExternalLink } from 'lucide-react';
import SectionPageBuilder from './SectionPageBuilder';
import { isSectionContent } from './sectionModel';
import type { SectionPageContent } from './sectionModel';
import { freshSectionPage } from './sectionPresets';

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export function SectionPageBuilderPage({ pageId, onBack }: { pageId: string; onBack: () => void }) {
  const { data, isLoading, refetch } = useQuery({ queryKey: ['landing-page-v2', pageId], queryFn: () => fn('get', { id: pageId }) });
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [saving, setSaving] = useState(false);
  // Plain refs, not state: the top-bar Save/Publish/Unpublish buttons below need the LATEST edited
  // title/content at click time, but re-rendering on every keystroke/edit just to keep that fresh
  // is unnecessary -- a ref read at click time is simpler and cheaper. `loadedFor` guards against
  // clobbering mid-edit state if this query ever refetches/changes identity under the same mount.
  const titleRef = useRef('');
  const contentRef = useRef<SectionPageContent>(freshSectionPage());
  const loadedFor = useRef<string | null>(null);

  if (data && loadedFor.current !== pageId) {
    loadedFor.current = pageId;
    titleRef.current = data.page.title || '';
    setTitle(data.page.title || '');
    setStatus(data.page.status === 'published' ? 'published' : 'draft');
    contentRef.current = isSectionContent(data.page.tree) ? data.page.tree : freshSectionPage();
  }

  const save = async (publish?: 'publish' | 'unpublish') => {
    setSaving(true);
    try {
      await fn('update', { id: pageId, title: titleRef.current, tree: contentRef.current });
      if (publish) { const r = await fn(publish); setStatus(r.page.status === 'published' ? 'published' : 'draft'); }
      toast.success('সেভ হয়েছে');
      refetch();
    } catch (e: any) {
      toast.error(e?.message || 'সেভ করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading || !data) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 border-b pb-3">
        <Button variant="ghost" size="sm" onClick={onBack}>← Back</Button>
        <Input
          className="max-w-xs"
          value={title}
          onChange={(e) => { setTitle(e.target.value); titleRef.current = e.target.value; }}
          placeholder="Page title"
        />
        <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">{status === 'published' ? 'Published' : 'Draft'}</span>
        <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">নতুন এডিটর (Beta)</span>
        <a href={`/lp/${data.page.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary"><ExternalLink className="h-3 w-3" />/lp/{data.page.slug}</a>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={saving} onClick={() => save()}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save draft'}</Button>
          {status === 'published'
            ? <Button size="sm" variant="secondary" disabled={saving} onClick={() => save('unpublish')}>Unpublish</Button>
            : <Button size="sm" disabled={saving} onClick={() => save('publish')}>Publish</Button>}
        </div>
      </div>
      <div className="flex-1 overflow-auto">
        <SectionPageBuilder key={pageId} initialContent={contentRef.current} onChange={(c) => { contentRef.current = c; }} />
      </div>
    </div>
  );
}
