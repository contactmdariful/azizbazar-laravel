import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Loader2, Plus, ExternalLink, Lock } from 'lucide-react';
import { LandingPageBuilder } from './LandingPageBuilder';

async function fn(action: string, body: Record<string, any> = {}) {
  const { data, error } = await (supabase as any).functions.invoke('landing-pages', { body: { action, ...body } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}

export function LandingPageList({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const { data, isLoading, refetch } = useQuery({ queryKey: ['landing-pages', isAdmin], queryFn: () => fn('list') });

  if (editing) return <LandingPageBuilder pageId={editing} isAdmin={isAdmin} onBack={() => { setEditing(null); refetch(); qc.invalidateQueries({ queryKey: ['landing-pages'] }); }} />;

  const notPremium = !isAdmin && !data?.is_premium;
  const atLimit = !isAdmin && data?.landing_page_limit != null && data?.count >= data?.landing_page_limit;

  const create = async () => {
    if (!newTitle.trim()) return;
    try {
      const r = await fn('create', { title: newTitle.trim() });
      setNewTitle(''); setCreating(false);
      refetch();
      setEditing(r.page.id);
    } catch (e: any) { alert(e?.message || 'Could not create'); }
  };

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
      {creating && (
        <div className="flex gap-2">
          <Input placeholder="Page title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
          <Button onClick={create}>Create</Button>
        </div>
      )}
      {isLoading ? (
        <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : (
        <div className="divide-y rounded-lg border">
          {(data?.pages || []).map((p: any) => (
            <div key={p.id} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.title}</p>
                <p className="text-xs text-muted-foreground">{p.status === 'published' ? 'Published' : 'Draft'} · /lp/{p.slug}</p>
              </div>
              {p.status === 'published' && <a href={`/lp/${p.slug}`} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4 text-muted-foreground" /></a>}
              <Button size="sm" variant="outline" onClick={() => setEditing(p.id)}>Edit</Button>
            </div>
          ))}
          {!data?.pages?.length && <p className="p-6 text-center text-sm text-muted-foreground">এখনো কোনো ল্যান্ডিং পেজ তৈরি করা হয়নি।</p>}
        </div>
      )}
    </div>
  );
}
