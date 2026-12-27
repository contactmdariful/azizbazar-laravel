import { createContext, useContext, useEffect, useRef, useState, useCallback, ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';

interface AuthContextType {
  user: User | null;
  session: Session | null;
  isAdmin: boolean;
  isStaff: boolean;
  isSuperAdmin: boolean;
  isCustomer: boolean;
  customerPhone: string | null;
  isLoading: boolean;
  userRoles: string[];
  permissions: string[];
  hasPermission: (permission: string) => boolean;
  /** Set when the account's roles could not be loaded (network / busy server) — not the same as "no access". */
  rolesError: string | null;
  retryRoles: () => void;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isStaff, setIsStaff] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isRolesLoading, setIsRolesLoading] = useState(false);
  const [customerPhone, setCustomerPhone] = useState<string | null>(null);
  const [rolesError, setRolesError] = useState<string | null>(null);
  // Only the newest role check may write state: an older, slower check (e.g. for a previous session) must not
  // overwrite the roles of the account that just signed in.
  const roleGen = useRef(0);

  const isLoading = isAuthLoading || isRolesLoading;
  const isCustomer = !!user && !isAdmin && !isStaff && !isSuperAdmin;

  const hasPermission = useCallback((permission: string): boolean => {
    if (isSuperAdmin) return true;
    return permissions.includes(permission);
  }, [isSuperAdmin, permissions]);

  const resetRoles = () => {
    roleGen.current++;
    setIsAdmin(false);
    setIsStaff(false);
    setIsSuperAdmin(false);
    setUserRoles([]);
    setPermissions([]);
    setCustomerPhone(null);
    setRolesError(null);
    setIsRolesLoading(false);
  };

  /** Loads roles + permissions in one go; throws when any lookup fails so nothing half-loaded is applied. */
  const loadAccess = async (userId: string) => {
    const must = <T,>(r: { data: T; error: any }) => { if (r.error) throw new Error(r.error.message || 'Could not load your access'); return r.data; };
    const roles = must(await supabase.from('user_roles').select('role').eq('user_id', userId)) as any[] | null;
    const roleNames = roles?.map((r: any) => r.role as string) || [];
    let perms: string[] = [];
    if (roleNames.includes('super_admin')) {
      const all = must(await supabase.from('permissions').select('key').limit(500)) as any[] | null;
      perms = all?.map((p: any) => p.key as string) || [];
    } else if (roleNames.length > 0) {
      type AppRole = 'admin' | 'manager' | 'super_admin' | 'support' | 'technical';
      const typedRoles = roleNames.filter((r): r is AppRole => ['admin', 'manager', 'super_admin', 'support', 'technical'].includes(r));
      const [rolePermsRes, userPermsRes] = await Promise.all([
        supabase.from('role_permissions').select('permission_key').in('role', typedRoles),
        supabase.from('user_permissions').select('permission_key, permission, override_type').eq('user_id', userId),
      ]);
      const rolePerms = new Set<string>((must(rolePermsRes) as any[] | null)?.map((rp: any) => rp.permission_key as string) || []);
      ((must(userPermsRes) as any[] | null) || []).forEach((uo: any) => {
        const key = uo.permission_key || uo.permission;
        if (uo.override_type === 'grant') rolePerms.add(key);
        if (uo.override_type === 'revoke') rolePerms.delete(key);
      });
      perms = [...rolePerms];
    } else {
      const up = must(await supabase.from('user_permissions').select('permission_key').eq('user_id', userId).eq('override_type', 'grant')) as any[] | null;
      perms = up?.map((x: any) => x.permission_key as string) || [];
    }
    return { roleNames, perms };
  };

  const checkUserRole = async (userId: string, userMeta?: Record<string, any>) => {
    const gen = ++roleGen.current;
    setIsRolesLoading(true);
    setRolesError(null);
    if (userMeta?.phone) setCustomerPhone(userMeta.phone);
    let lastError = '';
    // A busy or slow server right after sign-in used to leave the user on the login page with no roles;
    // try a few times before giving up, and then say so instead of pretending the account has no access.
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const { roleNames, perms } = await loadAccess(userId);
        if (gen !== roleGen.current) return;
        setUserRoles(roleNames);
        setIsSuperAdmin(roleNames.includes('super_admin'));
        setIsAdmin(roleNames.includes('admin') || roleNames.includes('super_admin'));
        setIsStaff(['admin', 'super_admin', 'manager', 'support', 'technical'].some((r) => roleNames.includes(r)));
        setPermissions(perms);
        setIsRolesLoading(false);
        return;
      } catch (error) {
        lastError = (error as Error).message;
        console.error('Error checking user role:', error);
        if (gen !== roleGen.current) return;
        await new Promise((r) => setTimeout(r, [800, 2000][attempt] ?? 0));
        if (gen !== roleGen.current) return;
      }
    }
    setRolesError(lastError || 'Could not load your access');
    setIsRolesLoading(false);
  };

  const retryRoles = useCallback(() => {
    void supabase.auth.getSession().then(({ data: { session } }: any) => { if (session?.user) checkUserRole(session.user.id, session.user.user_metadata); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let mounted = true;
    let lastRoleUserId: string | null = null;

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        if (!mounted) return;
        
        setSession(session);
        setUser(session?.user ?? null);
        
        if (session?.user) {
          if (lastRoleUserId !== session.user.id) {
            lastRoleUserId = session.user.id;
            setIsRolesLoading(true);
            setTimeout(() => {
              if (mounted) checkUserRole(session.user.id, session.user.user_metadata);
            }, 0);
          }
        } else {
          lastRoleUserId = null;
          resetRoles();
        }
        setIsAuthLoading(false);
      }
    );

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!mounted) return;
      
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) {
        lastRoleUserId = session.user.id;
        setIsRolesLoading(true);
        checkUserRole(session.user.id, session.user.user_metadata);
      } else {
        resetRoles();
      }
      setIsAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return { error: error as Error | null };
  };

  const signOut = async () => {
    try {
      setUser(null);
      setSession(null);
      resetRoles();
      setIsAuthLoading(false);
      
      await supabase.auth.signOut({ scope: 'local' });
    } catch (error) {
      console.error('Error signing out:', error);
      setUser(null);
      setSession(null);
      resetRoles();
      setIsAuthLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isAdmin,
        isStaff,
        isSuperAdmin,
        isCustomer,
        customerPhone,
        isLoading,
        userRoles,
        permissions,
        hasPermission,
        rolesError,
        retryRoles,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
