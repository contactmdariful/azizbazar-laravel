import { createContext, useContext, useEffect, useState, useCallback, ReactNode } from 'react';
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

  const isLoading = isAuthLoading || isRolesLoading;
  const isCustomer = !!user && !isAdmin && !isStaff && !isSuperAdmin;

  const hasPermission = useCallback((permission: string): boolean => {
    if (isSuperAdmin) return true;
    return permissions.includes(permission);
  }, [isSuperAdmin, permissions]);

  const resetRoles = () => {
    setIsAdmin(false);
    setIsStaff(false);
    setIsSuperAdmin(false);
    setUserRoles([]);
    setPermissions([]);
    setCustomerPhone(null);
    setIsRolesLoading(false);
  };

  const checkUserRole = async (userId: string, userMeta?: Record<string, any>) => {
    setIsRolesLoading(true);
    try {
      if (userMeta?.phone) {
        setCustomerPhone(userMeta.phone);
      }

      const { data: roles, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId);

      if (error) {
        console.error('Error fetching user roles:', error);
        resetRoles();
        return;
      }

      const roleNames = roles?.map((r: any) => r.role as string) || [];
      setUserRoles(roleNames);
      setIsSuperAdmin(roleNames.includes('super_admin'));
      setIsAdmin(roleNames.includes('admin') || roleNames.includes('super_admin'));
      setIsStaff(
        roleNames.includes('admin') || 
        roleNames.includes('super_admin') || roleNames.includes('manager') ||
        roleNames.includes('support') || roleNames.includes('technical')
      );

      // Fetch permissions for user's roles + user-level overrides
      if (roleNames.includes('super_admin')) {
        const { data: allPerms } = await supabase
          .from('permissions')
          .select('key')
          .limit(500);
        setPermissions(allPerms?.map((p: any) => p.key as string) || []);
      } else if (roleNames.length > 0) {
        type AppRole = "admin" | "manager" | "super_admin" | "support" | "technical";
        const typedRoles = roleNames.filter((r): r is AppRole => 
          ['admin','manager','super_admin','support','technical'].includes(r)
        );
        // Fetch role permissions and user overrides in parallel
        const [rolePermsRes, userPermsRes] = await Promise.all([
          supabase.from('role_permissions').select('permission_key').in('role', typedRoles),
          supabase.from('user_permissions').select('permission_key, permission, override_type').eq('user_id', userId),
        ]);
        const rolePerms = new Set<string>(rolePermsRes.data?.map((rp: any) => rp.permission_key as string) || []);
        // Apply user-level overrides: add grants, remove revokes
        const userOverrides = userPermsRes.data || [];
        userOverrides.forEach((uo: any) => {
          const key = uo.permission_key || uo.permission;
          if (uo.override_type === 'grant') rolePerms.add(key);
          if (uo.override_type === 'revoke') rolePerms.delete(key);
        });
        setPermissions([...rolePerms]);
      } else {
        // No roles — check for user-level grants only
        const { data: userPerms } = await supabase
          .from('user_permissions')
          .select('permission_key')
          .eq('user_id', userId)
          .eq('override_type', 'grant');
        setPermissions(userPerms?.map((up: any) => up.permission_key as string) || []);
      }
    } catch (error) {
      console.error('Error checking user role:', error);
      resetRoles();
    } finally {
      setIsRolesLoading(false);
    }
  };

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
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};
