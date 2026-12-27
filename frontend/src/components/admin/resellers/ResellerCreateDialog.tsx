import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { logActivity } from '@/lib/activityLogger';
import { Loader2 } from 'lucide-react';

const EMPTY = { full_name: '', phone: '', email: '', password: '', business_name: '', page_url: '', address: '', nid_number: '', status: 'approved' };

/** Admin makes a reseller account (manage-resellers → create). */
export default function ResellerCreateDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (v: boolean) => void; onCreated: () => void }) {
  const { toast } = useToast();
  const [form, setForm] = useState(EMPTY);
  const set = (k: keyof typeof EMPTY, v: string) => setForm((f) => ({ ...f, [k]: v }));
  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('manage-resellers', { body: { action: 'create', ...form } });
      const msg = (data as { error?: string } | null)?.error;
      if (error || msg) throw new Error(msg || error?.message);
      return data as { reseller_id?: string };
    },
    onSuccess: (data) => {
      logActivity({ action: 'reseller_created_manual', entityType: 'reseller', entityId: data?.reseller_id });
      toast({ title: 'রিসেলার তৈরি হয়েছে', description: `${form.full_name} এখন ইমেইল আর পাসওয়ার্ড দিয়ে লগইন করতে পারবে।` });
      setForm(EMPTY); onOpenChange(false); onCreated();
    },
    onError: (e: Error) => toast({ title: 'হয়নি', description: e.message, variant: 'destructive' }),
  });
  const valid = form.full_name && form.phone && form.email && form.password && form.business_name;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>নতুন রিসেলার অ্যাকাউন্ট</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="rc-name">পুরো নাম *</Label><Input id="rc-name" value={form.full_name} onChange={(e) => set('full_name', e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="rc-phone">ফোন *</Label><Input id="rc-phone" placeholder="01XXXXXXXXX" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="rc-email">ইমেইল *</Label><Input id="rc-email" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="rc-pw">পাসওয়ার্ড *</Label><Input id="rc-pw" type="text" placeholder="অন্তত ৬ অক্ষর" value={form.password} onChange={(e) => set('password', e.target.value)} /></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="rc-biz">ব্যবসার নাম *</Label><Input id="rc-biz" value={form.business_name} onChange={(e) => set('business_name', e.target.value)} /></div>
            <div className="space-y-2"><Label htmlFor="rc-page">পেজ লিংক</Label><Input id="rc-page" placeholder="https://facebook.com/..." value={form.page_url} onChange={(e) => set('page_url', e.target.value)} /></div>
          </div>
          <div className="space-y-2"><Label htmlFor="rc-addr">ঠিকানা</Label><Input id="rc-addr" value={form.address} onChange={(e) => set('address', e.target.value)} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2"><Label htmlFor="rc-nid">NID নম্বর</Label><Input id="rc-nid" value={form.nid_number} onChange={(e) => set('nid_number', e.target.value)} /></div>
            <div className="space-y-2">
              <Label>শুরুর স্ট্যাটাস</Label>
              <Select value={form.status} onValueChange={(v) => set('status', v)}>
                <SelectTrigger aria-label="শুরুর স্ট্যাটাস"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="approved">অনুমোদিত (সাথে সাথে চালু)</SelectItem><SelectItem value="pending">অপেক্ষায়</SelectItem></SelectContent>
              </Select>
            </div>
          </div>
          <Button onClick={() => create.mutate()} disabled={create.isPending || !valid}>{create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}রিসেলার তৈরি করুন</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
