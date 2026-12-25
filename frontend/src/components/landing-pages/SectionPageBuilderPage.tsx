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
import { Textarea } from '@/components/ui/textarea';
import { Loader2, ExternalLink, Sparkles, Search } from 'lucide-react';
import SectionPageBuilder from './SectionPageBuilder';
import { isSectionContent } from './sectionModel';
import type { Section, SectionPageContent } from './sectionModel';
import { freshSectionPage } from './sectionPresets';

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

async function aiFn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-ai', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

// Finds the first heading widget's text and the first other text-bearing widget's text, walking
// sections -> columns -> widgets in order -- used only to seed the AI SEO rewrite with real page
// content (mirrors LandingPageBuilder.tsx's flattenTree-based seeding for the v1 Block[] model).
function firstTexts(sections: Section[]): { heading: string; body: string } {
  let heading = '';
  const bodies: string[] = [];
  for (const s of sections) {
    for (const c of s.columns) {
      for (const w of c.widgets) {
        const text = typeof w.props?.text === 'string' ? w.props.text.trim() : '';
        if (!text) continue;
        if (w.type === 'heading' && !heading) heading = text;
        else if (text) bodies.push(text);
      }
    }
  }
  return { heading, body: bodies[0] || '' };
}

export function SectionPageBuilderPage({ pageId, onBack }: { pageId: string; onBack: () => void }) {
  const { data, isLoading, refetch } = useQuery({ queryKey: ['landing-page-v2', pageId], queryFn: () => fn('get', { id: pageId }) });
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [saving, setSaving] = useState(false);
  const [seoOpen, setSeoOpen] = useState(false);
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [ogImage, setOgImage] = useState('');
  const [noindex, setNoindex] = useState(false);
  const [seoAiBusy, setSeoAiBusy] = useState(false);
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
    setSeoTitle(data.page.seo_title || '');
    setSeoDescription(data.page.seo_description || '');
    setOgImage(data.page.og_image || '');
    setNoindex(!!data.page.noindex);
  }

  const save = async (publish?: 'publish' | 'unpublish') => {
    setSaving(true);
    try {
      await fn('update', {
        id: pageId, title: titleRef.current, tree: contentRef.current,
        seo_title: seoTitle || null, seo_description: seoDescription || null, og_image: ogImage || null, noindex,
      });
      if (publish) { const r = await fn(publish); setStatus(r.page.status === 'published' ? 'published' : 'draft'); }
      toast.success('সেভ হয়েছে');
      refetch();
    } catch (e: any) {
      toast.error(e?.message || 'সেভ করা যায়নি');
    } finally {
      setSaving(false);
    }
  };

  const aiFillSeo = async () => {
    const { heading, body } = firstTexts(contentRef.current.sections);
    const titleSeed = heading || title || '';
    const descSeed = body || titleSeed;
    if (!titleSeed.trim() && !descSeed.trim()) { toast.error('প্রথমে পেজে কিছু লেখা যোগ করুন (যেমন হেডিং), তারপর AI দিয়ে SEO লিখুন'); return; }
    setSeoAiBusy(true);
    try {
      const r = await aiFn('rewrite', {
        fields: { seo_title: titleSeed || descSeed, seo_description: descSeed || titleSeed },
        instruction: 'এই পেজের মূল বিষয়বস্তু থেকে সার্চ ইঞ্জিনের (Google) জন্য একটা আকর্ষণীয় ও নির্ভুল মেটা টাইটেল (৬০ অক্ষরের কম) ও মেটা বর্ণনা (১৫০ অক্ষরের কম) বানাও। নতুন কোনো তথ্য, সংখ্যা বা দাবি যোগ কোরো না।',
      });
      if (r.fields?.seo_title) setSeoTitle(r.fields.seo_title);
      if (r.fields?.seo_description) setSeoDescription(r.fields.seo_description);
      toast.success('SEO টাইটেল ও বর্ণনা বসানো হয়েছে — Save করতে ভুলবেন না');
    } catch (e: any) {
      toast.error(e?.message || 'SEO লেখা যায়নি');
    } finally { setSeoAiBusy(false); }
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
        <Button size="sm" variant={seoOpen ? 'secondary' : 'ghost'} className="gap-1" onClick={() => setSeoOpen((v) => !v)}><Search className="h-3.5 w-3.5" />SEO</Button>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={saving} onClick={() => save()}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save draft'}</Button>
          {status === 'published'
            ? <Button size="sm" variant="secondary" disabled={saving} onClick={() => save('unpublish')}>Unpublish</Button>
            : <Button size="sm" disabled={saving} onClick={() => save('publish')}>Publish</Button>}
        </div>
      </div>
      {seoOpen && (
        <div className="space-y-1.5 border-b pb-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase text-muted-foreground">SEO</p>
            <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-[11px]" disabled={seoAiBusy} onClick={aiFillSeo} title="পেজের কনটেন্ট থেকে AI দিয়ে SEO টাইটেল ও বর্ণনা বানান">
              {seoAiBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} AI
            </Button>
          </div>
          <Input className="h-8 text-xs" placeholder="SEO টাইটেল (খালি রাখলে পেজ টাইটেল ব্যবহার হবে)" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} maxLength={200} />
          <Textarea className="text-xs" placeholder="SEO বর্ণনা (মেটা ডেসক্রিপশন)" value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} rows={2} maxLength={500} />
          <Input className="h-8 text-xs" placeholder="OG image URL (শেয়ার করলে যে ছবি দেখাবে)" value={ogImage} onChange={(e) => setOgImage(e.target.value)} maxLength={500} />
          <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <input type="checkbox" checked={noindex} onChange={(e) => setNoindex(e.target.checked)} />
            সার্চ ইঞ্জিনে ইনডেক্স হবে না (noindex)
          </label>
        </div>
      )}
      <div className="flex-1 overflow-auto">
        <SectionPageBuilder key={pageId} initialContent={contentRef.current} onChange={(c) => { contentRef.current = c; }} />
      </div>
    </div>
  );
}
