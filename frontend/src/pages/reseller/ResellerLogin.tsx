import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Layout from '@/components/layout/Layout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { Loader2, Store, KeyRound, ArrowLeft, UserPlus } from 'lucide-react';

type View = 'login' | 'forgot-password';

const ResellerLogin = () => {
  const navigate = useNavigate();
  const [view, setView] = useState<View>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);

  const [forgotEmail, setForgotEmail] = useState('');
  const [sendingReset, setSendingReset] = useState(false);
  const [resetSent, setResetSent] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error('Please enter your email and password');
      return;
    }
    setLoggingIn(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) {
        toast.error(error.message.includes('Invalid login') ? 'Invalid email or password' : error.message);
        return;
      }
      toast.success('Login successful!');
      navigate('/reseller');
    } catch (err: any) {
      toast.error(err?.message || 'Login failed');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleSendReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forgotEmail.trim()) {
      toast.error('Please enter your email address');
      return;
    }
    setSendingReset(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(forgotEmail.trim(), {
        redirectTo: `${window.location.origin}/reseller/reset-password`,
      });
      if (error) throw error;
      setResetSent(true);
      toast.success('Password reset link sent to your email');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send reset link');
    } finally {
      setSendingReset(false);
    }
  };

  if (view === 'forgot-password') {
    return (
      <Layout>
        <div className="container mx-auto px-4 py-10">
          <div className="max-w-md mx-auto">
            <Card>
              <CardHeader className="text-center">
                <KeyRound className="h-8 w-8 mx-auto text-primary mb-2" />
                <CardTitle className="text-lg">Forgot Password</CardTitle>
                <CardDescription>
                  {resetSent
                    ? 'Check your email for the password reset link'
                    : 'Enter your reseller account email to receive a reset link'}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {resetSent ? (
                  <p className="text-sm text-muted-foreground text-center">
                    We sent a reset link to <strong>{forgotEmail}</strong>. Open it to set a new password.
                  </p>
                ) : (
                  <form onSubmit={handleSendReset} className="space-y-4">
                    <div className="space-y-2">
                      <Label>Email</Label>
                      <Input
                        type="email"
                        placeholder="you@example.com"
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        required
                      />
                    </div>
                    <Button type="submit" className="w-full" disabled={sendingReset}>
                      {sendingReset ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                      Send Reset Link
                    </Button>
                  </form>
                )}
                <Button variant="outline" className="w-full" onClick={() => { setView('login'); setResetSent(false); }}>
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  Back to Login
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="container mx-auto px-4 py-10">
        <div className="max-w-md mx-auto">
          <h1 className="text-2xl font-bold text-center mb-6">Reseller Login</h1>
          <Card>
            <CardHeader className="text-center">
              <Store className="h-8 w-8 mx-auto text-primary mb-2" />
              <CardTitle className="text-lg">Sign in to your reseller account</CardTitle>
              <CardDescription>Use the email and password you applied with</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label>Password</Label>
                  <Input
                    type="password"
                    placeholder="Your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" className="w-full" disabled={loggingIn}>
                  {loggingIn ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                  Login
                </Button>
              </form>
              <Button variant="link" className="w-full" onClick={() => setView('forgot-password')}>
                Forgot your password?
              </Button>
              <div className="border-t pt-4">
                <p className="text-sm text-muted-foreground text-center mb-3">
                  New reseller? Apply for an account first.
                </p>
                <Button variant="outline" className="w-full" asChild>
                  <Link to="/reseller/register">
                    <UserPlus className="h-4 w-4 mr-2" />
                    New Reseller — Apply Now
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </Layout>
  );
};

export default ResellerLogin;
