import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

export interface MyProfile {
  user_id: string;
  email: string;
  phone_login: string | null;
  display_name: string | null;
  phone: string | null;
  address: string | null;
  designation: string | null;
  emergency_contact: string | null;
  notes: string | null;
  avatar_url: string | null;
  roles: string[];
}

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('my-profile', { body });
  if (error) {
    let msg = (error as Error).message;
    const ctx = (error as { context?: Response }).context;
    if (ctx) { try { msg = (await ctx.clone().json())?.error || msg; } catch { /* keep */ } }
    throw new Error(msg);
  }
  return data;
}

/** Self-service for the signed-in staff member's own profile — available to every staff role,
 * not gated behind the team.manage permission that only admins have for managing *others*. */
export const useMyProfile = () => {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: ['my-profile'],
    queryFn: async (): Promise<MyProfile> => (await call({ action: 'get' })).profile,
  });

  const updateProfile = useMutation({
    mutationFn: (data: {
      display_name?: string; phone?: string; address?: string; designation?: string;
      emergency_contact?: string; notes?: string; avatar_url?: string;
    }) => call({ action: 'update_profile', ...data }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-profile'] });
      qc.invalidateQueries({ queryKey: ['team-members'] });
      toast.success('প্রোফাইল আপডেট হয়েছে');
    },
    onError: (e: Error) => toast.error(e.message || 'আপডেট ব্যর্থ হয়েছে'),
  });

  const updateEmail = useMutation({
    mutationFn: (data: { new_email: string; current_password: string }) => call({ action: 'update_email', ...data }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['my-profile'] }); toast.success('ইমেইল আপডেট হয়েছে'); },
    onError: (e: Error) => toast.error(e.message || 'ইমেইল আপডেট ব্যর্থ হয়েছে'),
  });

  const changePassword = useMutation({
    mutationFn: async (data: { current_password: string; new_password: string }) => {
      const r = await call({ action: 'change_password', ...data });
      if (r?.session?.access_token) {
        const { error } = await supabase.auth.setSession({ access_token: r.session.access_token, refresh_token: r.session.refresh_token });
        if (error) throw error;
      }
      return r;
    },
    onSuccess: () => toast.success('পাসওয়ার্ড পরিবর্তন হয়েছে'),
    onError: (e: Error) => toast.error(e.message || 'পাসওয়ার্ড পরিবর্তন ব্যর্থ হয়েছে'),
  });

  return { profile: query.data, isLoading: query.isLoading, updateProfile, updateEmail, changePassword };
};
