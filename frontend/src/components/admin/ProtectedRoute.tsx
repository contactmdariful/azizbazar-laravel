import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Loader2 } from 'lucide-react';

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireAdmin?: boolean;
  requiredPermission?: string;
}

const ProtectedRoute = ({ children, requireAdmin = false, requiredPermission }: ProtectedRouteProps) => {
  const { user, isAdmin, isStaff, isSuperAdmin, isLoading, hasPermission, rolesError, retryRoles, signOut } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  // Roles could not be loaded (busy server / network) — don't bounce a real admin back to the login page.
  if (rolesError) {
    return (
      <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <h2 className="text-xl font-semibold">Could not load your account</h2>
        <p className="max-w-sm text-sm text-muted-foreground">{rolesError}</p>
        <div className="flex gap-2">
          <button type="button" onClick={retryRoles} className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Try again</button>
          <button type="button" onClick={() => void signOut()} className="rounded-md border px-4 py-2 text-sm">Sign out</button>
        </div>
      </div>
    );
  }

  if (requireAdmin && !isAdmin && !isSuperAdmin) {
    return <Navigate to="/admin/login" replace />;
  }

  if (!isStaff && !isAdmin && !isSuperAdmin) {
    return <Navigate to="/admin/login" replace />;
  }

  // Check specific permission
  if (requiredPermission && !hasPermission(requiredPermission)) {
    return (
      <div className="flex min-h-screen items-center justify-center flex-col gap-4">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-destructive">Access Denied</h2>
          <p className="text-muted-foreground mt-2">You don't have permission to access this page.</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default ProtectedRoute;
