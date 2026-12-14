import { useEffect, useRef, useState } from 'react';
import AdminLayout from '@/components/admin/AdminLayout';
import AdminPageHeader from '@/components/admin/AdminPageHeader';
import { useMyProfile } from '@/hooks/useMyProfile';
import { supabase } from '@/integrations/supabase/client';
import { isImageSizeOk } from '@/lib/file-size';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Camera, Loader2, Save, Mail, KeyRound } from 'lucide-react';
import { toast } from 'sonner';

const ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin', admin: 'Admin', manager: 'Manager', support: 'Support', technical: 'Technical',
};

/** Every staff member edits their own name, phone, avatar, email and password here —
 * unlike Team Management, this page needs no special permission beyond being staff. */
const MyProfile = () => {
  const { profile, isLoading, updateProfile, updateEmail, changePassword } = useMyProfile();

  const [form, setForm] = useState({ display_name: '', phone: '', address: '', designation: '', emergency_contact: '', notes: '' });
  useEffect(() => {
    if (profile) setForm({
      display_name: profile.display_name || '', phone: profile.phone || '', address: profile.address || '',
      designation: profile.designation || '', emergency_contact: profile.emergency_contact || '', notes: profile.notes || '',
    });
  }, [profile]);

  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !profile) return;
    if (!file.type.startsWith('image/')) { toast.error('Please select an image file'); return; }
    if (!isImageSizeOk(file)) return;
    setUploading(true);
    try {
      const ext = file.name.split('.').pop();
      const filePath = `${profile.user_id}/avatar.${ext}`;
      const { error: uploadError } = await supabase.storage.from('team-avatars').upload(filePath, file, { upsert: true });
      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage.from('team-avatars').getPublicUrl(filePath);
      updateProfile.mutate({ avatar_url: `${publicUrl}?t=${Date.now()}` });
    } catch (err: any) {
      toast.error(err.message || 'Photo upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  useEffect(() => { if (profile) setNewEmail(profile.email); }, [profile?.email]);

  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [newPw2, setNewPw2] = useState('');

  const handlePasswordChange = () => {
    if (newPw.length < 6) { toast.error('New password must be at least 6 characters'); return; }
    if (newPw !== newPw2) { toast.error('The two passwords do not match'); return; }
    changePassword.mutate({ current_password: curPw, new_password: newPw }, {
      onSuccess: () => { setCurPw(''); setNewPw(''); setNewPw2(''); },
    });
  };

  if (isLoading || !profile) {
    return (
      <AdminLayout>
        <div className="flex items-center justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      </AdminLayout>
    );
  }

  const initials = (profile.display_name || profile.email || 'U').slice(0, 2).toUpperCase();

  return (
    <AdminLayout>
      <AdminPageHeader title="My Profile" description="Update your own name, phone, avatar, email and password" />

      <div className="grid gap-6 max-w-3xl">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-4">
              <div className="relative">
                <Avatar className="h-16 w-16">
                  <AvatarImage src={profile.avatar_url || undefined} />
                  <AvatarFallback className="text-lg">{initials}</AvatarFallback>
                </Avatar>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploading}
                  className="absolute -bottom-1 -right-1 h-7 w-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-md hover:bg-primary/90 transition-colors"
                >
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="font-semibold text-lg truncate">{profile.display_name || 'Name not set'}</h3>
                <p className="text-sm text-muted-foreground truncate">{profile.email}</p>
                <div className="flex flex-wrap gap-1.5 mt-1.5">
                  {profile.roles.map((r) => <Badge key={r} variant="secondary" className="text-xs">{ROLE_LABELS[r] || r}</Badge>)}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Basic Info</CardTitle><CardDescription>Name, phone and other details</CardDescription></CardHeader>
          <CardContent className="space-y-4">
            <div><Label htmlFor="display_name">Full Name</Label><Input id="display_name" value={form.display_name} onChange={(e) => setForm({ ...form, display_name: e.target.value })} /></div>
            <div><Label htmlFor="phone">Phone Number</Label><Input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><Label htmlFor="designation">Designation</Label><Input id="designation" value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} placeholder="e.g. Sales Manager" /></div>
            <div><Label htmlFor="address">Address</Label><Textarea id="address" rows={2} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div><Label htmlFor="emergency_contact">Emergency Contact</Label><Input id="emergency_contact" value={form.emergency_contact} onChange={(e) => setForm({ ...form, emergency_contact: e.target.value })} /></div>
            <div><Label htmlFor="notes">Notes</Label><Textarea id="notes" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            <Button onClick={() => updateProfile.mutate(form)} disabled={updateProfile.isPending} className="gap-2">
              {updateProfile.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save Changes
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Mail className="h-4 w-4" /> Change Email</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div><Label>New Email</Label><Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} /></div>
            <div><Label>Current Password (to confirm)</Label><Input type="password" value={emailPassword} onChange={(e) => setEmailPassword(e.target.value)} /></div>
            <Button
              variant="outline"
              disabled={updateEmail.isPending || !newEmail || newEmail === profile.email || !emailPassword}
              onClick={() => updateEmail.mutate({ new_email: newEmail, current_password: emailPassword }, { onSuccess: () => setEmailPassword('') })}
            >
              Update Email
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4" /> Change Password</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div><Label>Current Password</Label><Input type="password" value={curPw} onChange={(e) => setCurPw(e.target.value)} /></div>
            <div><Label>New Password (at least 6 characters)</Label><Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} /></div>
            <div><Label>Confirm New Password</Label><Input type="password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} /></div>
            <Button variant="outline" disabled={changePassword.isPending || !curPw || !newPw} onClick={handlePasswordChange}>Change Password</Button>
          </CardContent>
        </Card>
      </div>
    </AdminLayout>
  );
};

export default MyProfile;
