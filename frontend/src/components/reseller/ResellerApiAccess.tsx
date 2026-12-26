import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Check, Copy, Key, Loader2, Lock, RefreshCw, Trash2 } from 'lucide-react';
import { callManageResellers } from '@/components/admin/ResellerEditDialog';

type ApiKeyStatus = { has_key: boolean; key_prefix: string | null; last_used_at: string | null; created_at: string | null; is_premium: boolean };

const API_BASE = `${window.location.origin}/api/reseller-products/v1`;

const ResellerApiAccess = () => {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [revealedKey, setRevealedKey] = useState<string | null>(null);

  const { data: status, refetch } = useQuery<ApiKeyStatus>({
    queryKey: ['reseller-api-key-status'],
    queryFn: async () => {
      const data = await callManageResellers({ action: 'api_key_status' });
      return { has_key: !!data.has_key, key_prefix: data.key_prefix ?? null, last_used_at: data.last_used_at ?? null, created_at: data.created_at ?? null, is_premium: !!data.is_premium };
    },
  });

  const wrap = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e: any) { toast.error(e.message || 'Something went wrong'); }
    finally { setBusy(null); }
  };

  const generate = () => wrap('generate', async () => {
    const data = await callManageResellers({ action: 'api_key_generate' });
    setRevealedKey(data.api_key);
    refetch();
    qc.invalidateQueries({ queryKey: ['reseller-api-key-status'] });
    toast.success('নতুন API Key তৈরি হয়েছে। এটি শুধু একবারই দেখানো হবে — এখনই কপি করে রাখুন।');
  });

  const revoke = () => wrap('revoke', async () => {
    await callManageResellers({ action: 'api_key_revoke' });
    setRevealedKey(null);
    refetch();
    toast.success('API Key বাতিল করা হয়েছে।');
  });

  const copy = (text: string) => { navigator.clipboard.writeText(text); toast.success('কপি হয়েছে।'); };

  const isPremium = status?.is_premium ?? false;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base flex items-center gap-2"><Key className="h-4 w-4" />প্রোডাক্ট সিঙ্ক API</CardTitle>
              <CardDescription>আপনার নিজের ওয়েবসাইটে এক ক্লিকে আমাদের রিসেলার-এনাবল্ড প্রোডাক্ট ক্যাটালগ নিয়ে যান — একটা একটা করে প্রোডাক্ট এন্ট্রি করতে হবে না।</CardDescription>
            </div>
            {!isPremium && <Badge variant="secondary" className="gap-1"><Lock className="h-3 w-3" />প্রিমিয়াম প্রয়োজন</Badge>}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {!isPremium && (
            <p className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
              API Key জেনারেট করতে হলে একটি সক্রিয় প্রিমিয়াম সাবস্ক্রিপশন প্রয়োজন। "Subscription" মেনু থেকে প্রিমিয়ামে আপগ্রেড করুন।
            </p>
          )}

          {revealedKey && (
            <div className="space-y-2 rounded-md border border-primary/40 bg-primary/5 p-3">
              <p className="text-sm font-medium">আপনার নতুন API Key (এটি আর কখনো দেখানো হবে না — এখনই কপি করুন):</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 overflow-x-auto rounded bg-background px-2 py-1.5 text-xs">{revealedKey}</code>
                <Button size="icon" variant="outline" onClick={() => copy(revealedKey)}><Copy className="h-4 w-4" /></Button>
              </div>
            </div>
          )}

          {status?.has_key ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
              <div>
                <p className="flex items-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-primary" />সক্রিয় Key: <code className="text-xs">{status.key_prefix}…</code></p>
                <p className="text-xs text-muted-foreground">
                  তৈরি: {status.created_at ? new Date(status.created_at).toLocaleDateString() : '—'}
                  {' · '}সর্বশেষ ব্যবহার: {status.last_used_at ? new Date(status.last_used_at).toLocaleString() : 'এখনো ব্যবহার হয়নি'}
                </p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={!!busy} onClick={generate}>{busy === 'generate' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}নতুন Key জেনারেট করুন</Button>
                <Button size="sm" variant="outline" className="text-destructive" disabled={!!busy} onClick={revoke}>{busy === 'revoke' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}</Button>
              </div>
            </div>
          ) : (
            <Button disabled={!isPremium || !!busy} onClick={generate}>{busy === 'generate' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}API Key তৈরি করুন</Button>
          )}
          <p className="text-xs text-muted-foreground">নতুন Key জেনারেট করলে আগের Key সাথে সাথে বাতিল হয়ে যায় — একসাথে একটাই সক্রিয় Key থাকে।</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">কীভাবে ব্যবহার করবেন</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">আপনার Key দিয়ে নিচের এন্ডপয়েন্টে রিকোয়েস্ট পাঠিয়ে আপনার জন্য সক্রিয় সব প্রোডাক্টের তথ্য (নাম, ছবি, আপনার কস্ট প্রাইস, সাজেস্টেড সেলিং প্রাইস, স্টক) পেয়ে যাবেন।</p>
          <pre className="overflow-x-auto rounded-md bg-muted p-3 text-xs"><code>{`GET ${API_BASE}?page=1&per_page=50
Authorization: Bearer <YOUR_API_KEY>`}</code></pre>
          <p className="text-muted-foreground">৫০টির বেশি প্রোডাক্ট থাকলে <code>page</code> বাড়িয়ে বাকিগুলো টেনে আনুন (প্রতি পেজে সর্বোচ্চ ১০০টি)। রেসপন্সে <code>total_pages</code> দেখে বুঝবেন কতগুলো পেজ আছে।</p>
        </CardContent>
      </Card>
    </div>
  );
};

export default ResellerApiAccess;
