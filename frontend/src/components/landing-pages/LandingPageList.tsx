import { useMemo, useState } from 'react';
import { functionError } from '@/lib/functionError';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Loader2, Plus, ExternalLink, Lock, Search, Copy, CopyCheck, Trash2, RotateCcw, MoreVertical, Eye,
} from 'lucide-react';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LandingPageBuilder } from './LandingPageBuilder';
import { LandingPageTemplatePicker } from './LandingPageTemplatePicker';
import LandingPageEditor from '@/components/lp/LandingPageEditor';
import { contentFromTemplate } from '@/lib/lp/presets';
import { TemplatePicker } from '@/components/lp/TemplatePicker';
import type { PageContent } from '@/lib/lp/model';

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw await functionError(error);
  if (data?.error) throw new Error(data.error);
  return data;
}

type StatusTab = 'all' | 'published' | 'draft' | 'trash';

export function LandingPageList({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editing, setEditing] = useState<string | null>(searchParams.get('edit'));
  // The old flat-block editor/templates are kept reachable (a real "AI-generate a page" feature
  // lives only here so far) but are no longer the default "new page" entry point -- see
  // `creatingV2Picker` below, which now owns `?new=1` and the main "New page" button.
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<StatusTab>('all');
  const [q, setQ] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const isTrash = tab === 'trash';
  const { data, isLoading, refetch } = useQuery({
    queryKey: ['landing-pages', isAdmin, isTrash],
    queryFn: () => fn('list', isTrash ? { trash: true } : {}),
  });

  const notPremium = !isAdmin && !data?.is_premium;
  const atLimit = !isAdmin && data?.landing_page_limit != null && data?.count >= data?.landing_page_limit;

  // Which editor a just-created/just-opened page needs. Normally this is just looked up from the
  // already-fetched list (both builder pages fetch the page's full content themselves via their own
  // `get` query once `editing` is set, so no second round-trip is needed here) -- but right after
  // `create`, `refetch()` hasn't resolved yet, so the new page isn't in `data.pages` on the very
  // first render of the editor. This override is set explicitly at the moment we already know the
  // mode (we just chose it), and cleared on `onBack`, so that race never shows the wrong editor.
  const [editingModeOverride, setEditingModeOverride] = useState<'builder' | 'builder2' | null>(null);

  const onCreated = (pageId: string) => {
    setCreating(false);
    refetch();
    setEditingModeOverride('builder');
    setEditing(pageId);
  };

  const [creatingV2, setCreatingV2] = useState(false);
  // "New page" now defaults straight to the Zabely-cloned (section-model) editor -- `?new=1`
  // (the sidebar's own "New Page" quick-link) used to open the old flat-block picker; it opens
  // this one instead now, since a fresh page should always start from Zabely's own template set.
  const [creatingV2Picker, setCreatingV2Picker] = useState(searchParams.get('new') === '1');
  const createV2 = async (content?: PageContent, title?: string, productId?: string) => {
    setCreatingV2(true);
    try {
      const r = await fn('create', { title: title || 'নতুন পেজ', mode: 'builder2', tree: content || contentFromTemplate('blank') });
      // Zabely parity: its "New landing page" dialog lets you pick a product up front, in the same
      // screen as the name/template. This app's v2 pages support many products per page (managed in
      // the builder's own Products panel), so rather than narrowing that to one page-level field, an
      // optional product chosen here is simply pre-attached via the same `set_products` action the
      // Products panel itself calls -- it shows up already attached the moment the builder opens.
      if (productId) {
        try { await fn('set_products', { id: r.page.id, products: [{ product_id: productId, quantity: 1 }] }); } catch { /* non-fatal: page is still created, product can be added in the builder */ }
      }
      setCreatingV2Picker(false);
      refetch();
      setEditingModeOverride('builder2');
      setEditing(r.page.id);
    } catch (e: any) {
      alert(e?.message || 'পেজ তৈরি করা যায়নি');
    } finally {
      setCreatingV2(false);
    }
  };

  const editingPage = editing ? (data?.pages || []).find((p: any) => p.id === editing) : null;
  // Pages made in the Zabely-style editor keep a v2 tree, also after switching to "paste your own HTML".
  const editingMode = editingModeOverride ?? (editingPage ? (editingPage.mode === 'builder2' || editingPage.v2 ? 'builder2' : editingPage.mode) : null);

  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: ['landing-pages'] });
    refetch();
  };

  const copyLink = (slug: string, id: string) => {
    const url = `${window.location.origin}/lp/${slug}`;
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId((v) => (v === id ? null : v)), 1500);
    });
  };

  const duplicate = async (id: string) => {
    setBusyId(id);
    try {
      await fn('duplicate', { id });
      refreshAll();
    } catch (e: any) {
      alert(e?.message || 'কপি করা যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const trash = async (id: string) => {
    if (!confirm('এই পেজটি ট্র্যাশে সরাতে চান? এটি সাথে সাথে আনপাবলিশ হয়ে যাবে।')) return;
    setBusyId(id);
    try {
      await fn('trash', { id });
      refreshAll();
    } catch (e: any) {
      alert(e?.message || 'ট্র্যাশে সরানো যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const restore = async (id: string) => {
    setBusyId(id);
    try {
      await fn('restore', { id });
      refreshAll();
    } catch (e: any) {
      alert(e?.message || 'ফিরিয়ে আনা যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const deleteForever = async (id: string) => {
    if (!confirm('এই পেজটি স্থায়ীভাবে মুছে ফেলতে চান? এটি আর ফিরিয়ে আনা যাবে না।')) return;
    setBusyId(id);
    try {
      await fn('delete', { id });
      refreshAll();
    } catch (e: any) {
      alert(e?.message || 'মুছে ফেলা যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const filtered = useMemo(() => {
    let pages: any[] = data?.pages || [];
    if (tab === 'published') pages = pages.filter((p) => p.status === 'published');
    else if (tab === 'draft') pages = pages.filter((p) => p.status !== 'published');
    const needle = q.trim().toLowerCase();
    if (needle) pages = pages.filter((p) => p.title?.toLowerCase().includes(needle) || p.slug?.toLowerCase().includes(needle));
    return pages;
  }, [data?.pages, tab, q]);

  const tabs: { key: StatusTab; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'published', label: 'Live' },
    { key: 'draft', label: 'Draft' },
    { key: 'trash', label: 'Trash' },
  ];

  // Placed after every hook above (useState/useQuery/useMemo) on purpose: `editing` flips from
  // null to a page id from inside an event handler (onCreated, the Edit button) while this
  // component stays mounted, so an early return any earlier than this would make React see fewer
  // hooks on that re-render than on the one before it -- "Rendered fewer hooks than expected",
  // which crashed the whole admin app (caught by the top-level AppCrashGuard) every time a page
  // was created or edited. Hooks must run unconditionally on every render; only the JSX may branch.
  if (editing) {
    const onBack = () => { setEditing(null); setEditingModeOverride(null); refetch(); qc.invalidateQueries({ queryKey: ['landing-pages'] }); };
    return editingMode === 'builder2'
      ? <LandingPageEditor pageId={editing} onBack={onBack} isStaff={!!isAdmin} />
      : <LandingPageBuilder pageId={editing} isAdmin={isAdmin} onBack={onBack} />;
  }

  return (
    <div className="space-y-4">
      {!isAdmin && notPremium && (
        <div className="flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-800">
          <Lock className="h-5 w-5 shrink-0" />
          <p className="text-sm">ল্যান্ডিং পেজ তৈরি করতে আপনার একটি সক্রিয় প্রিমিয়াম সাবস্ক্রিপশন প্রয়োজন। "Subscription" ট্যাব থেকে আপগ্রেড করুন।</p>
        </div>
      )}
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Landing Pages</h2>
        {!notPremium && (
          <Button size="sm" onClick={() => setCreatingV2Picker((v) => !v)} disabled={atLimit || creatingV2}>
            {creatingV2 ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />}নতুন পেজ
          </Button>
        )}
      </div>
      {atLimit && <p className="text-sm text-muted-foreground">আপনার প্ল্যানে সর্বোচ্চ {data?.landing_page_limit}টি ল্যান্ডিং পেজ তৈরি করা যাবে।</p>}
      {creatingV2Picker && (
        <div className="space-y-2">
          <TemplatePicker onPick={(content, title, productId) => createV2(content, title, productId)} busy={creatingV2} initialTpl={searchParams.get('tpl') || 'classic'} />
          {isAdmin && (
            <button type="button" className="text-xs text-muted-foreground underline underline-offset-2" onClick={() => { setCreatingV2Picker(false); setCreating(true); }}>
              অথবা পুরাতন ব্লক-এডিটর থেকে শুরু করুন (AI দিয়ে পেজ তৈরি করতে)
            </button>
          )}
        </div>
      )}
      {creating && <LandingPageTemplatePicker onCreated={onCreated} showAiStart={isAdmin} />}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex gap-1 overflow-x-auto rounded-md border p-0.5">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`whitespace-nowrap rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                tab === t.key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative sm:w-64">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="নাম বা স্লাগ দিয়ে খুঁজুন..."
            className="h-8 pl-7 text-sm"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <div className="divide-y rounded-lg border">
          {filtered.map((p: any) => (
            <div key={p.id} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate font-medium">{p.title}</p>
                  {/* Phase 6 (ধাপ ৬ "page-list polish"): a colour-coded pill is easier to scan down
                      a list than plain text, matching Zabely's live admin list. */}
                  {!isTrash && (
                    <Badge variant={p.status === 'published' ? 'default' : 'secondary'} className="shrink-0 px-1.5 py-0 text-[10px]">
                      {p.status === 'published' ? 'Published' : 'Draft'}
                    </Badge>
                  )}
                </div>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <span>{isTrash ? 'Trashed' : `/lp/${p.slug}`}</span>
                  {/* `views` (Phase 11/ধাপ ১১'s lifetime counter) was already tracked but only ever
                      surfaced on the separate Performance page — showing it here saves a click for
                      the common "which pages are actually getting visits" glance. */}
                  {!isTrash && typeof p.views === 'number' && (
                    <span className="inline-flex items-center gap-0.5"><Eye className="h-3 w-3" />{p.views}</span>
                  )}
                </p>
              </div>
              {!isTrash && p.status === 'published' && (
                <a href={`/lp/${p.slug}`} target="_blank" rel="noreferrer" title="Open">
                  <ExternalLink className="h-4 w-4 text-muted-foreground" />
                </a>
              )}
              {!isTrash && (
                <button type="button" title="Copy link" onClick={() => copyLink(p.slug, p.id)} className="text-muted-foreground hover:text-foreground">
                  {copiedId === p.id ? <CopyCheck className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                </button>
              )}
              {!isTrash && (
                <Button size="sm" variant="outline" onClick={() => { setEditingModeOverride(p.mode === 'builder2' || p.v2 ? 'builder2' : 'builder'); setEditing(p.id); }}>Edit</Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="ghost" className="h-8 w-8" disabled={busyId === p.id}>
                    {busyId === p.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <MoreVertical className="h-4 w-4" />}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {!isTrash && (
                    <DropdownMenuItem onClick={() => duplicate(p.id)}>Duplicate</DropdownMenuItem>
                  )}
                  {!isTrash && (
                    <DropdownMenuItem className="text-destructive" onClick={() => trash(p.id)}>
                      <Trash2 className="mr-2 h-3.5 w-3.5" />Move to trash
                    </DropdownMenuItem>
                  )}
                  {isTrash && (
                    <DropdownMenuItem onClick={() => restore(p.id)}>
                      <RotateCcw className="mr-2 h-3.5 w-3.5" />Restore
                    </DropdownMenuItem>
                  )}
                  {isTrash && (
                    <DropdownMenuItem className="text-destructive" onClick={() => deleteForever(p.id)}>
                      <Trash2 className="mr-2 h-3.5 w-3.5" />Delete forever
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
          {!filtered.length && (
            <p className="p-6 text-center text-sm text-muted-foreground">
              {isTrash ? 'ট্র্যাশে কোনো পেজ নেই।' : 'এখনো কোনো ল্যান্ডিং পেজ তৈরি করা হয়নি।'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
