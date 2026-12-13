import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { Loader2 } from 'lucide-react';

const ResellerRegister = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [mode, setMode] = useState<'register' | 'login'>('register');
  const [loading, setLoading] = useState(false);
  const [f, setF] = useState({ full_name: '', phone: '', email: '', password: '', business_name: '', page_url: '', address: '', nid_number: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password });
        if (error) throw error;
        navigate('/reseller');
        return;
      }
      if (!/^01\d{9}$/.test(f.phone.trim())) throw new Error('Enter a valid 11-digit phone number');
      const { data: reg, error: regErr } = await supabase.functions.invoke('manage-resellers', {
        body: { action: 'register', ...f, email: f.email.trim() },
      });
      if (regErr || reg?.error) {
        let msg = reg?.error;
        try { msg = msg || (await (regErr as any)?.context?.json())?.error; } catch { /* ignore */ }
        throw new Error(msg || regErr?.message || 'Registration failed');
      }
      const { error: sErr } = await supabase.auth.signInWithPassword({ email: f.email.trim(), password: f.password });
      if (sErr) throw sErr;
      toast({ title: 'Application submitted', description: 'We will review your application soon.' });
      navigate('/reseller');
    } catch (err: any) {
      toast({ title: 'Error', description: err.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Layout>
      <div className="container max-w-xl py-10">
        <Card>
          <CardHeader className="text-center">
            <div className="mx-auto mb-3 grid w-full max-w-xs grid-cols-2 rounded-full bg-muted p-1 text-sm font-semibold">
              <span className="rounded-full bg-background py-1.5 text-foreground shadow-sm">Register</span>
              <Link to="/reseller/login" className="rounded-full py-1.5 text-muted-foreground hover:text-foreground">Login</Link>
            </div>
            <CardTitle className="text-2xl">{mode === 'register' ? 'Become a Reseller' : 'Reseller Sign In'}</CardTitle>
            <CardDescription>
              {mode === 'register' ? 'Apply for a reseller account. We review every application before approval.' : 'Sign in to your reseller dashboard.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              {mode === 'register' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2"><Label>Full name *</Label><Input required value={f.full_name} onChange={set('full_name')} /></div>
                  <div className="space-y-2"><Label>Phone *</Label><Input required placeholder="01XXXXXXXXX" value={f.phone} onChange={set('phone')} /></div>
                  <div className="space-y-2"><Label>Business name *</Label><Input required value={f.business_name} onChange={set('business_name')} /></div>
                  <div className="space-y-2"><Label>Facebook page / website</Label><Input value={f.page_url} onChange={set('page_url')} /></div>
                  <div className="space-y-2 sm:col-span-2"><Label>Address</Label><Input value={f.address} onChange={set('address')} /></div>
                  <div className="space-y-2 sm:col-span-2"><Label>NID number (optional)</Label><Input value={f.nid_number} onChange={set('nid_number')} /></div>
                </div>
              )}
              <div className="space-y-2"><Label>Email *</Label><Input required type="email" value={f.email} onChange={set('email')} /></div>
              <div className="space-y-2"><Label>Password *</Label><Input required type="password" minLength={6} value={f.password} onChange={set('password')} /></div>
              {mode === 'login' && (
                <button type="button" className="text-sm text-primary underline" onClick={async () => {
                  if (!f.email.trim()) { toast({ title: 'Enter your email first', variant: 'destructive' }); return; }
                  const { error } = await supabase.functions.invoke('email-service', {
                    body: { action: 'password_reset', email: f.email.trim(), redirect_to: `${window.location.origin}/admin/reset-password` },
                  });
                  toast(error ? { title: 'Error', description: error.message, variant: 'destructive' } : { title: 'Reset link sent', description: 'Check your email inbox.' });
                }}>Forgot password?</button>
              )}
              <Button type="submit" className="w-full" size="lg" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {mode === 'register' ? 'Submit application' : 'Sign in'}
              </Button>
              <p className="text-center text-sm text-muted-foreground">
                {mode === 'register' ? 'Already applied? ' : 'New reseller? '}
                {mode === 'register' ? (
                  <Link to="/reseller/login" className="text-primary underline">Sign in</Link>
                ) : (
                  <button type="button" className="text-primary underline" onClick={() => { setMode('register'); window.scrollTo(0, 0); }}>
                    Apply now
                  </button>
                )}
              </p>
              <p className="text-center text-xs text-muted-foreground"><Link to="/">Back to shop</Link></p>
            </form>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
};

export default ResellerRegister;
