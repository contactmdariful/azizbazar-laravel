import { useEffect, useState } from 'react';
import { isImageSizeOk, MAX_IMAGE_SIZE_KB } from "@/lib/file-size";
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Camera, CheckCircle2, Loader2, Mail, Phone, ShieldCheck } from 'lucide-react';
import { callManageResellers } from '@/components/admin/ResellerEditDialog';
import { useAuth } from '@/contexts/AuthContext';
import ResellerVerificationWarning from './ResellerVerificationWarning';
import { AppDevices } from './mobileApp';

const ResellerAccount = ({ reseller }: { reseller: any }) => {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [p, setP] = useState<any>({});
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [newEmail, setNewEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [verifyMode, setVerifyMode] = useState<'phone' | 'email' | null>(null);
  const [verifyCode, setVerifyCode] = useState('');
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setP({ full_name: reseller.full_name ?? '', phone: reseller.phone ?? '', business_name: reseller.business_name ?? '', page_url: reseller.page_url ?? '', address: reseller.address ?? '' });
  }, [reseller]);

  const wrap = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e: any) { toast({ title: 'Error', description: e.message, variant: 'destructive' }); }
    finally { setBusy(null); }
  };
  const refresh = () => qc.invalidateQueries({ queryKey: ['my-reseller'] });

  const saveProfile = () => wrap('profile', async () => {
    await callManageResellers({ action: 'self_update', ...p });
    refresh(); toast({ title: 'Profile updated' });
  });

  const changePassword = () => wrap('password', async () => {
    if (pw.next.length < 6) throw new Error('New password must be at least 6 characters');
    if (pw.next !== pw.confirm) throw new Error('Passwords do not match');
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.email) throw new Error('Please sign in again');
    const { error: reErr } = await supabase.auth.signInWithPassword({ email: user.email, password: pw.current });
    if (reErr) throw new Error('Current password is incorrect');
    const { error } = await supabase.auth.updateUser({ password: pw.next });
    if (error) throw error;
    setPw({ current: '', next: '', confirm: '' });
    toast({ title: 'Password changed' });
  });

  const sendCode = () => wrap('send', async () => {
    await callManageResellers({ action: 'email_otp_request', new_email: newEmail.trim() });
    setCodeSent(true);
    toast({ title: 'Code sent', description: `Check ${newEmail.trim()} for a 6-digit code.` });
  });

  const verify = () => wrap('verify', async () => {
    await callManageResellers({ action: 'email_otp_verify', code: code.trim() });
    await supabase.auth.refreshSession();
    setCode(''); setNewEmail(''); setCodeSent(false); refresh();
    toast({ title: 'Email updated', description: 'Use your new email to sign in from now on.' });
  });

  const [resendIn, setResendIn] = useState(0);
  const [otpMsg, setOtpMsg] = useState('');
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setInterval(() => setResendIn((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(t);
  }, [resendIn > 0]);
  const invokeQuiet = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('manage-resellers', { body });
    if (error) {
      let msg: string | undefined;
      try { msg = (await (error as any).context?.json())?.error; } catch { /* ignore */ }
      return { success: false, error: msg || 'Something went wrong. Please try again.' } as any;
    }
    return data as any;
  };
  const requestVerification = async (type: 'phone' | 'email') => {
    setBusy(`request-${type}`);
    setVerifyMode(type); setVerifyCode(''); setOtpMsg('');
    const res = await invokeQuiet({ action: type === 'phone' ? 'phone_otp_request' : 'email_verify_request' });
    setBusy(null);
    if (res?.resend_in) setResendIn(res.resend_in);
    else if (res?.error) setOtpMsg(res.error);
  };
  const confirmVerification = async () => {
    if (!verifyMode) return;
    setBusy(`confirm-${verifyMode}`); setOtpMsg('');
    const res = await invokeQuiet({ action: verifyMode === 'phone' ? 'phone_otp_verify' : 'email_verify_confirm', code: verifyCode });
    setBusy(null);
    if (!res?.success) { setOtpMsg(res?.error || 'Could not verify the code'); return; }
    const m = verifyMode;
    setVerifyMode(null); setVerifyCode(''); setResendIn(0); refresh();
    toast({ title: `${m === 'phone' ? 'Phone' : 'Email'} verified` });
  };
  const fmt = (n: number) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;

  const otpBox = verifyMode ? (
    <>
      <p className="text-sm">We sent a 6-digit code to <span className="font-medium">{verifyMode === 'phone' ? reseller.phone : reseller.email}</span></p>
      <div className="flex gap-2">
        <Input autoFocus inputMode="numeric" maxLength={6} placeholder="6-digit code" value={verifyCode} onChange={(e) => { setVerifyCode(e.target.value.replace(/\D/g, '')); setOtpMsg(''); }} onKeyDown={(e) => { if (e.key === 'Enter' && verifyCode.length === 6) confirmVerification(); }} />
        <Button onClick={confirmVerification} disabled={!!busy || verifyCode.length !== 6}>{busy === `confirm-${verifyMode}` && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Verify</Button>
      </div>
      {otpMsg && <p className="text-sm text-destructive">{otpMsg}</p>}
      <div className="flex items-center justify-between text-sm">
        {resendIn > 0
          ? <span className="text-muted-foreground">Resend code in {fmt(resendIn)}</span>
          : <Button variant="link" className="h-auto p-0" disabled={!!busy} onClick={() => requestVerification(verifyMode)}>{busy === `request-${verifyMode}` && <Loader2 className="mr-2 h-3 w-3 animate-spin" />}Resend code</Button>}
        <Button variant="link" className="h-auto p-0 text-muted-foreground" onClick={() => { setVerifyMode(null); setVerifyCode(''); setOtpMsg(''); }}>Cancel</Button>
      </div>
    </>
  ) : null;

  const uploadAvatar = async (file?: File) => {
    if (!file || !user) return;
    if (!file.type.startsWith('image/')) { toast({ title: 'Please choose an image file', variant: 'destructive' }); return; }
    if (!isImageSizeOk(file)) return;
    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const path = `${user.id}/profile-${Date.now()}.${ext}`;
      const { error } = await supabase.storage.from('reseller-avatars').upload(path, file, { upsert: true, contentType: file.type });
      if (error) throw error;
      await callManageResellers({ action: 'avatar_update', avatar_url: path });
      refresh(); toast({ title: 'Profile photo updated' });
    } catch (error: any) { toast({ title: 'Upload failed', description: error.message, variant: 'destructive' }); }
    finally { setUploading(false); }
  };

  const field = (k: string, label: string, ph?: string) => (
    <div className="space-y-2"><Label>{label}</Label><Input placeholder={ph} value={p[k] ?? ''} onChange={e => setP((s: any) => ({ ...s, [k]: e.target.value }))} /></div>
  );

  return (
    <div className="space-y-6">
      <ResellerVerificationWarning reseller={reseller} />
      <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle className="text-base">Profile</CardTitle><CardDescription>Keep your business and contact details current.</CardDescription></CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex items-center gap-4">
            <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-muted text-2xl font-semibold">{reseller.avatar_url ? <AvatarImage path={reseller.avatar_url} /> : reseller.full_name?.slice(0, 1)}<label className="absolute inset-x-0 bottom-0 flex cursor-pointer justify-center bg-foreground/70 py-1 text-background"><Camera className="h-4 w-4" /><input type="file" accept="image/*" className="sr-only" disabled={uploading} onChange={(e) => uploadAvatar(e.target.files?.[0])} /></label></div>
            <div><p className="font-medium">Profile photo</p><p className="text-xs text-muted-foreground">JPG or PNG, up to 2 MB</p>{uploading && <Loader2 className="mt-2 h-4 w-4 animate-spin" />}</div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">{field('full_name', 'Full name')}{field('phone', 'Phone', '01XXXXXXXXX')}</div>
          <div className="grid gap-4 sm:grid-cols-2">{field('business_name', 'Business name')}{field('page_url', 'Page URL')}</div>
          {field('address', 'Address')}
          <Button onClick={saveProfile} disabled={!!busy}>{busy === 'profile' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save profile</Button>
        </CardContent>
      </Card>

      <div className="grid gap-6">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4 text-primary" />Contact verification</CardTitle><CardDescription>Verify your phone and email for better account security.</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <VerificationRow icon={Phone} label={reseller.phone} verified={!!reseller.phone_verified_at} busy={!!busy} onClick={() => requestVerification('phone')} active={verifyMode === 'phone'} otpBox={otpBox} />
            <VerificationRow icon={Mail} label={reseller.email} verified={!!reseller.email_verified_at} busy={!!busy} onClick={() => requestVerification('email')} active={verifyMode === 'email'} otpBox={otpBox} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Change email</CardTitle>
            <CardDescription>Current: {reseller.email}. We'll send a code to the new email to verify it.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <div className="flex gap-2">
              <Input type="email" placeholder="new@email.com" value={newEmail} onChange={e => { setNewEmail(e.target.value); setCodeSent(false); }} />
              <Button variant="outline" onClick={sendCode} disabled={!!busy || !newEmail.trim()}>
                {busy === 'send' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{codeSent ? 'Resend' : 'Send code'}
              </Button>
            </div>
            {codeSent && (
              <div className="flex gap-2">
                <Input inputMode="numeric" maxLength={6} placeholder="6-digit code" value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} />
                <Button onClick={verify} disabled={!!busy || code.length !== 6}>{busy === 'verify' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Verify</Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base">Change password</CardTitle></CardHeader>
          <CardContent className="grid gap-3">
            <Input type="password" placeholder="Current password" value={pw.current} onChange={e => setPw({ ...pw, current: e.target.value })} />
            <Input type="password" placeholder="New password (min 6)" value={pw.next} onChange={e => setPw({ ...pw, next: e.target.value })} />
            <Input type="password" placeholder="Confirm new password" value={pw.confirm} onChange={e => setPw({ ...pw, confirm: e.target.value })} />
            <Button onClick={changePassword} disabled={!!busy || !pw.current || !pw.next}>{busy === 'password' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Update password</Button>
          </CardContent>
        </Card>
      </div>
      </div>
      <AppDevices />
    </div>
  );
};

const AvatarImage = ({ path }: { path: string }) => {
  const [url, setUrl] = useState('');
  useEffect(() => { supabase.storage.from('reseller-avatars').createSignedUrl(path, 3600).then(({ data }) => setUrl(data?.signedUrl || '')); }, [path]);
  return url ? <img src={url} alt="Profile" className="h-full w-full object-cover" /> : <Loader2 className="h-5 w-5 animate-spin" />;
};

const VerificationRow = ({ icon: Icon, label, verified, busy, onClick, active, otpBox }: any) => active
  ? <div className="space-y-3 rounded-md border bg-muted/40 p-4">{otpBox}</div>
  : <div className="flex items-center justify-between gap-3 rounded-md border p-3"><div className="flex min-w-0 items-center gap-3"><Icon className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="truncate text-sm">{label}</span></div>{verified ? <span className="flex items-center gap-1 text-xs font-medium text-primary"><CheckCircle2 className="h-4 w-4" />Verified</span> : <Button size="sm" variant="outline" disabled={busy} onClick={onClick}>Send code</Button>}</div>;

export default ResellerAccount;
