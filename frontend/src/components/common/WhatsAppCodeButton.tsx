import { useState } from 'react';
import { Loader2, MessageCircle } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

/**
 * "WhatsApp-এ কোড নিন" (Zabely parity): shown only when the server said a WhatsApp code is possible
 * (Admin → Settings → WhatsApp: connected and "Login code on WhatsApp" on). Sends the same kind of login code to WhatsApp.
 */
export default function WhatsAppCodeButton({ phone, available }: { phone: string; available: boolean }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  if (!available) return null;
  const send = async () => {
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-auth', { body: { action: 'send-otp', phone, channel: 'whatsapp' } });
      const msg = (data as { error?: string } | null)?.error;
      if (error || msg) throw new Error(msg || error?.message);
      if ((data as { sent?: boolean } | null)?.sent === false) throw new Error('WhatsApp-এ পাঠানো যায়নি, একটু পরে আবার চেষ্টা করুন');
      setDone(true);
      toast.success('কোড আপনার WhatsApp-এ পাঠানো হয়েছে');
    } catch (e) {
      toast.error((e as Error).message || 'WhatsApp-এ কোড পাঠানো যায়নি');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button type="button" variant="outline" className="w-full font-bangla" disabled={busy || done} onClick={send}>
      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <MessageCircle className="mr-2 h-4 w-4 text-[#25D366]" />}
      {done ? 'WhatsApp-এ কোড পাঠানো হয়েছে' : 'SMS আসেনি? WhatsApp-এ কোড নিন'}
    </Button>
  );
}
