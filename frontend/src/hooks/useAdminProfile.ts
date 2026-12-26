import { useAuth } from '@/contexts/AuthContext';
import { useMyProfile } from '@/hooks/useMyProfile';

const ROLE_LABELS: [string, string][] = [
  ['super_admin', 'Super Admin'],
  ['admin', 'Admin'],
  ['manager', 'Store Manager'],
  ['staff', 'Staff'],
  ['support', 'Support'],
  ['technical', 'Technical'],
];

/** Name, role label, initials and photo for the admin header and sidebar. */
export function useAdminProfile() {
  const { user, userRoles } = useAuth();
  const { profile } = useMyProfile();

  const meta = (user?.user_metadata || {}) as { display_name?: string; full_name?: string; name?: string };
  const email = user?.email || '';
  const name = profile?.display_name || meta.display_name || meta.full_name || meta.name || email.split('@')[0] || 'Admin';
  const role = ROLE_LABELS.find(([key]) => userRoles.includes(key))?.[1] || 'Team Member';
  const initials = name
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || 'AD';

  return { name, email, role, initials, avatarUrl: profile?.avatar_url || null, designation: profile?.designation || null };
}
