import { useState } from 'react';
import { z } from 'zod';
import Layout from '@/components/layout/Layout';
import SEOHead from '@/components/common/SEOHead';
import { useFooterSettings } from '@/hooks/useFooterSettings';
import { useSiteInfo } from '@/hooks/useSettings';
import { useContactPageConfig, safeMapUrl } from '@/hooks/useContactPage';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { Phone, Mail, MapPin, Clock, Send, CheckCircle2 } from 'lucide-react';
import WhatsAppIcon from '@/components/icons/WhatsAppIcon';

const schema = z.object({
  name: z.string().trim().min(1, 'Please enter your name').max(100),
  phone: z.string().trim().max(20).regex(/^[0-9+\-\s]*$/, 'Invalid phone number'),
  email: z.string().trim().max(255).email('Invalid email').or(z.literal('')),
  subject: z.string().trim().max(150),
  message: z.string().trim().min(5, 'Message is too short').max(2000),
}).refine((d) => d.phone || d.email, { message: 'Give a phone number or email so we can reply', path: ['phone'] });

const empty = { name: '', phone: '', email: '', subject: '', message: '' };

const ContactUs = () => {
  const { data: footer } = useFooterSettings();
  const { data: siteInfo } = useSiteInfo();
  const { data: cfg, isLoading } = useContactPageConfig();
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const siteName = siteInfo?.name_en || 'Aziz Bazar';
  const phone = footer?.contact_phone || siteInfo?.phone;
  const email = footer?.contact_email || siteInfo?.email;
  const address = footer?.contact_address || siteInfo?.address;
  const wa = footer?.whatsapp_number?.replace(/\D/g, '');
  const waLink = wa ? `https://wa.me/${wa.startsWith('0') ? '88' + wa : wa}` : undefined;
  const mapUrl = cfg ? safeMapUrl(cfg.map_embed_url) : '';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      parsed.error.issues.forEach((i) => { errs[String(i.path[0])] ||= i.message; });
      setErrors(errs);
      return;
    }
    setErrors({});
    setSubmitting(true);
    const d = parsed.data;
    const { error } = await supabase.from('contact_messages').insert({
      name: d.name, phone: d.phone || null, email: d.email || null, subject: d.subject || null, message: d.message,
    });
    setSubmitting(false);
    if (error) { toast.error('Could not send your message. Please try again.'); return; }
    setForm(empty);
    setSent(true);
  };

  if (isLoading || !cfg) {
    return <Layout><div className="container mx-auto px-4 py-8 space-y-6"><Skeleton className="h-48 w-full rounded-2xl" /><Skeleton className="h-80" /></div></Layout>;
  }

  const items = [
    { icon: Phone, label: 'Call us', value: phone, href: phone ? `tel:${phone}` : undefined, tone: 'bg-call text-call-foreground' },
    { icon: WhatsAppIcon, label: 'WhatsApp', value: footer?.whatsapp_number, href: waLink, tone: 'bg-whatsapp text-whatsapp-foreground', external: true },
    { icon: Mail, label: 'Email', value: email, href: email ? `mailto:${email}` : undefined, tone: 'bg-cart text-cart-foreground' },
    { icon: MapPin, label: 'Address', value: address, tone: 'bg-primary text-primary-foreground' },
  ].filter((i) => i.value);

  const field = (id: keyof typeof empty, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={form[id]} onChange={(e) => setForm((p) => ({ ...p, [id]: e.target.value }))} {...props} />
      {errors[id] && <p className="text-xs text-destructive">{errors[id]}</p>}
    </div>
  );

  return (
    <Layout>
      <SEOHead title={`Contact Us - ${siteName}`} description={`Contact ${siteName} by phone, WhatsApp, email or message.`} canonicalPath="/contact-us" />

      <section className="bg-gradient-to-br from-primary/10 via-primary/5 to-background py-12 md:py-16">
        <div className="container mx-auto px-4 text-center max-w-3xl">
          <h1 className="text-3xl md:text-5xl font-bold text-foreground mb-3">{cfg.hero_title}</h1>
          <p className="text-muted-foreground md:text-lg">{cfg.hero_subtitle}</p>
        </div>
      </section>

      <div className="container mx-auto px-4 py-8 md:py-12 max-w-6xl space-y-8">
        {items.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {items.map((it) => {
              const inner = (
                <CardContent className="p-5 flex items-start gap-4">
                  <div className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${it.tone}`}><it.icon className="w-5 h-5" /></div>
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">{it.label}</p>
                    <p className="text-sm font-semibold text-foreground break-words">{it.value}</p>
                  </div>
                </CardContent>
              );
              return (
                <Card key={it.label} className="transition-shadow hover:shadow-lg">
                  {it.href ? <a href={it.href} target={it.external ? '_blank' : undefined} rel={it.external ? 'noopener noreferrer' : undefined} className="block">{inner}</a> : inner}
                </Card>
              );
            })}
          </div>
        )}

        <div className={`grid grid-cols-1 gap-6 ${cfg.show_form ? 'lg:grid-cols-5' : ''}`}>
          <div className={`space-y-6 ${cfg.show_form ? 'lg:col-span-2' : ''}`}>
            {cfg.show_hours && cfg.hours.length > 0 && (
              <Card>
                <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-lg"><Clock className="w-5 h-5 text-primary" />Business Hours</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {cfg.hours.map((h, i) => (
                    <div key={i} className="flex justify-between gap-4 text-sm border-b border-border/60 last:border-0 pb-2 last:pb-0">
                      <span className="text-muted-foreground">{h.day}</span><span className="font-medium text-foreground text-right">{h.time}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}
            {mapUrl && (
              <Card className="overflow-hidden">
                <iframe title="Our location" src={mapUrl} className="w-full h-72 border-0" loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
              </Card>
            )}
          </div>

          {cfg.show_form && (
            <Card className="lg:col-span-3">
              <CardHeader><CardTitle className="flex items-center gap-2 text-lg"><Send className="w-5 h-5 text-primary" />{cfg.form_title}</CardTitle></CardHeader>
              <CardContent>
                {sent ? (
                  <div className="text-center py-10 space-y-4">
                    <CheckCircle2 className="w-14 h-14 mx-auto text-whatsapp" />
                    <p className="text-foreground font-medium">{cfg.success_message}</p>
                    <Button variant="outline" onClick={() => setSent(false)}>Send another message</Button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                    {field('name', 'Your name *', { placeholder: 'Full name', maxLength: 100 })}
                    <div className="grid sm:grid-cols-2 gap-4">
                      {field('phone', 'Phone', { placeholder: '01XXXXXXXXX', inputMode: 'tel', maxLength: 20 })}
                      {field('email', 'Email', { type: 'email', placeholder: 'you@email.com', maxLength: 255 })}
                    </div>
                    {field('subject', 'Subject', { placeholder: 'How can we help?', maxLength: 150 })}
                    <div className="space-y-1.5">
                      <Label htmlFor="message">Message *</Label>
                      <Textarea id="message" rows={5} maxLength={2000} placeholder="Write your message here..." value={form.message} onChange={(e) => setForm((p) => ({ ...p, message: e.target.value }))} />
                      {errors.message && <p className="text-xs text-destructive">{errors.message}</p>}
                    </div>
                    <Button type="submit" className="w-full h-12" disabled={submitting}>{submitting ? 'Sending...' : 'Send Message'}</Button>
                  </form>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </Layout>
  );
};

export default ContactUs;
