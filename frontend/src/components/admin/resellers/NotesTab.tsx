import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { bdDate, rr } from '@/lib/resellerAdmin';

interface Act { id: string; action: string; details: string | null; actor_name: string | null; created_at: string }

export const ACTIVITY_LABEL: Record<string, string> = {
  note: 'নোট', balance_adjusted: 'ব্যালেন্স সমন্বয়', withdrawal_paid: 'উইথড্র পরিশোধিত', withdrawal_rejected: 'উইথড্র বাতিল', status_approved: 'অনুমোদন দেওয়া হয়েছে',
  status_suspended: 'সাসপেন্ড করা হয়েছে', status_rejected: 'বাতিল করা হয়েছে', status_pending: 'অপেক্ষায় রাখা হয়েছে', message_sent: 'নোটিশ পাঠানো হয়েছে',
  nid_verified: 'NID যাচাই করা হলো', nid_unverified: 'NID যাচাই তুলে নেওয়া হলো', payout_edit_allowed: 'পেমেন্ট অ্যাকাউন্ট বদলাতে দেওয়া হলো', payout_locked: 'পেমেন্ট অ্যাকাউন্ট লক',
  own_courier_on: 'নিজের কুরিয়ার চালু', own_courier_off: 'নিজের কুরিয়ার বন্ধ', api_key_revoked: 'API key বাতিল', landing_unpublished: 'ল্যান্ডিং পেজ বন্ধ',
  logged_out_everywhere: 'সব ডিভাইস থেকে লগআউট', plan_extended: 'প্ল্যানের মেয়াদ বাড়ানো হলো', profile_updated: 'প্রোফাইল বদলানো হলো', password_set: 'নতুন পাসওয়ার্ড দেওয়া হলো',
  email_changed: 'ইমেইল বদলানো হলো', ticket_resolved: 'টিকিট সমাধান',
};

/** Admin notes and everything that changed on the account. */
export default function NotesTab({ id }: { id: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [note, setNote] = useState('');
  const [onlyNotes, setOnlyNotes] = useState(false);
  const { data = [], isLoading } = useQuery({ queryKey: ['reseller-profile', id, 'activity'], queryFn: () => rr<Act[]>('admin_reseller_activity', { _id: id }) });
  const add = useMutation({
    mutationFn: () => rr('admin_reseller_note', { _id: id, _text: note }),
    onSuccess: () => { setNote(''); qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); toast({ title: 'নোট রাখা হয়েছে' }); },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  const rows = onlyNotes ? data.filter((a) => a.action === 'note') : data;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
      <section className="h-fit rounded-xl border bg-card p-4">
        <Label htmlFor="nt-text" className="font-semibold">নতুন নোট</Label>
        <p className="mb-2 text-xs text-muted-foreground">শুধু অ্যাডমিনরা দেখবে।</p>
        <Textarea id="nt-text" rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
        <Button className="mt-2" disabled={!note.trim() || add.isPending} onClick={() => add.mutate()}>নোট রাখুন</Button>
      </section>
      <section className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">অ্যাকাউন্টের ইতিহাস</h2>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyNotes} onChange={(e) => setOnlyNotes(e.target.checked)} />শুধু নোট</label></div>
        {isLoading && <Skeleton className="h-40 w-full" />}
        {!isLoading && !rows.length && <p className="text-sm text-muted-foreground">এখনো কিছু নেই।</p>}
        <ol className="space-y-2.5 text-sm">
          {rows.map((a) => (
            <li key={a.id} className="flex gap-3">
              <span className="w-36 shrink-0 text-muted-foreground">{bdDate(a.created_at, true)}</span>
              <span><strong>{ACTIVITY_LABEL[a.action] ?? a.action}</strong>{a.details ? ` — ${a.details}` : ''}<span className="text-muted-foreground"> · {a.actor_name ?? 'System'}</span></span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
