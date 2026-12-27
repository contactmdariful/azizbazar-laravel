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
  note: 'Note', balance_adjusted: 'Adjust balance', withdrawal_paid: 'Withdrawal paid', withdrawal_rejected: 'Withdrawal rejected', status_approved: 'Approved',
  status_suspended: 'Suspended', status_rejected: 'Rejected', status_pending: 'Set to pending', message_sent: 'Notice sent',
  nid_verified: 'NID verified', nid_unverified: 'NID verification removed', payout_edit_allowed: 'Payout account change allowed', payout_locked: 'Payout account locked',
  own_courier_on: 'Own courier on', own_courier_off: 'Own courier off', api_key_revoked: 'API key revoked', landing_unpublished: 'Landing page unpublished',
  logged_out_everywhere: 'Log out of all devices', plan_extended: 'Plan extended', profile_updated: 'Profile updated', password_set: 'New password set',
  email_changed: 'Email changed', ticket_resolved: 'Ticket resolved', credit_limit: 'Credit limit changed', rules_accepted: 'Rules accepted',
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
    onSuccess: () => { setNote(''); qc.invalidateQueries({ queryKey: ['reseller-profile', id] }); toast({ title: 'Note saved' }); },
    onError: (e: Error) => toast({ title: 'Failed', description: e.message, variant: 'destructive' }),
  });
  const rows = onlyNotes ? data.filter((a) => a.action === 'note') : data;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_2fr]">
      <section className="h-fit rounded-xl border bg-card p-4">
        <Label htmlFor="nt-text" className="font-semibold">New note</Label>
        <p className="mb-2 text-xs text-muted-foreground">Only admins can see this.</p>
        <Textarea id="nt-text" rows={4} value={note} onChange={(e) => setNote(e.target.value)} />
        <Button className="mt-2" disabled={!note.trim() || add.isPending} onClick={() => add.mutate()}>Save note</Button>
      </section>
      <section className="rounded-xl border bg-card p-4">
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Account history</h2>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={onlyNotes} onChange={(e) => setOnlyNotes(e.target.checked)} />Note only</label></div>
        {isLoading && <Skeleton className="h-40 w-full" />}
        {!isLoading && !rows.length && <p className="text-sm text-muted-foreground">Nothing yet.</p>}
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
