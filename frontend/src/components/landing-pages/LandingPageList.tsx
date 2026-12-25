import { useMemo, useState } from 'react';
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

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

type StatusTab = 'all' | 'published' | 'draft' | 'trash';

export function LandingPageList({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [editing, setEditing] = useState<string | null>(searchParams.get('edit'));
  const [creating, setCreating] = useState(searchParams.get('new') === '1');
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

  const onCreated = (pageId: string) => {
    setCreating(false);
    refetch();
    setEditing(pageId);
  };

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
  if (editing) return <LandingPageBuilder pageId={editing} isAdmin={isAdmin} onBack={() => { setEditing(null); refetch(); qc.invalidateQueries({ queryKey: ['landing-pages'] }); }} />;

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
          <Button size="sm" onClick={() => setCreating((v) => !v)} disabled={atLimit}><Plus className="mr-1 h-4 w-4" />New page</Button>
        )}
      </div>
      {atLimit && <p className="text-sm text-muted-foreground">আপনার প্ল্যানে সর্বোচ্চ {data?.landing_page_limit}টি ল্যান্ডিং পেজ তৈরি করা যাবে।</p>}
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
                <Button size="sm" variant="outline" onClick={() => setEditing(p.id)}>Edit</Button>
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
