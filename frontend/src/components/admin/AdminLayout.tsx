import { ReactNode, useEffect, useState } from 'react';
import { SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Menu, Search } from 'lucide-react';
import AdminSidebar from './AdminSidebar';
import OrderNotificationBell from './OrderNotificationBell';
import PushOptIn from '@/components/common/PushOptIn';
import MobileAdminSidebar from './MobileAdminSidebar';
import AdminBreadcrumb from './AdminBreadcrumb';
import { useIsMobile } from '@/hooks/use-mobile';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { useMyProfile } from '@/hooks/useMyProfile';
import { Link } from 'react-router-dom';
import { useRadixBodyPointerEventsFix } from '@/hooks/useRadixBodyPointerEventsFix';

interface AdminLayoutProps {
  children: ReactNode;
}

const AdminLayout = ({ children }: AdminLayoutProps) => {
  const isMobile = useIsMobile();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user } = useAuth();
  const { profile } = useMyProfile();
  // Fixes the sidebar/page silently stopping responding to clicks after opening and
  // closing the order-detail dialog (which nests a Select/AlertDialog/Dialog) — see hook
  // for the root cause.
  useRadixBodyPointerEventsFix();

  const userInitials = (profile?.display_name || user?.email || 'AD').slice(0, 2).toUpperCase();

  // Scope the admin-only color theme (and dialog/popover sizing rules) to admin routes by tagging
  // <body>, not just a wrapper div — Radix dialogs/popovers portal straight to document.body, so a
  // class on a wrapper div never reaches them, but a CSS variable override on body does.
  useEffect(() => {
    document.body.classList.add('admin-area');
    return () => document.body.classList.remove('admin-area');
  }, []);

  if (isMobile) {
    return (
      <div className="admin-area flex min-h-screen w-full flex-col bg-muted/30">
        {/* Mobile Header */}
        <header className="h-14 border-b bg-background flex items-center px-4 gap-3 sticky top-0 z-50 shadow-sm">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="shrink-0">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="p-0 w-72">
              <MobileAdminSidebar onNavigate={() => setMobileOpen(false)} />
            </SheetContent>
          </Sheet>
          
          <h1 className="font-semibold text-base truncate flex-1">Admin</h1>
          
          <PushOptIn label="Enable admin alerts" iconOnly />
          <OrderNotificationBell />
          
          <Link to="/admin/my-profile">
            <Avatar className="h-8 w-8">
              <AvatarImage src={profile?.avatar_url || undefined} />
              <AvatarFallback className="bg-primary text-primary-foreground text-xs">
                {userInitials}
              </AvatarFallback>
            </Avatar>
          </Link>
        </header>
        
        <main className="flex-1 p-4 overflow-auto">
          <AdminBreadcrumb />
          {children}
        </main>
      </div>
    );
  }

  return (
    <SidebarProvider>
      <div className="admin-area flex min-h-screen w-full">
        <AdminSidebar />
        {/* min-w-0: without it, a flex row item defaults to an "auto" minimum width equal to its
            widest unshrinkable content (e.g. a data table with many columns). That stretched this
            whole column past the viewport, so scrolling right dragged the header/toolbar/breadcrumb
            along with the table instead of just the table's own overflow-auto wrapper scrolling. */}
        <div className="flex-1 flex flex-col min-w-0 bg-muted/30">
          {/* Desktop Header */}
          <header className="h-16 border-b bg-background flex items-center px-6 gap-4 sticky top-0 z-40 shadow-sm">
            <SidebarTrigger className="shrink-0" />
            
            {/* Search Bar */}
            <div className="flex-1 max-w-md">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input 
                  placeholder="Search orders, products, customers..." 
                  className="pl-9 bg-muted/50 border-0 focus-visible:ring-1"
                />
              </div>
            </div>
            
            <div className="flex items-center gap-2 ml-auto">
              {/* Notifications — identity (avatar/name/role/sign-out) now lives in the sidebar footer */}
              <PushOptIn label="Enable admin alerts" iconOnly />
              <OrderNotificationBell />
              <Link to="/" target="_blank" className="hidden lg:inline-flex">
                <Button variant="ghost" size="sm" className="text-muted-foreground">
                  View Store
                </Button>
              </Link>
            </div>
          </header>
          
          {/* Full width on every admin page: no centred box leaving empty side gaps on wide screens. */}
          <main className="flex-1 min-w-0 p-4 lg:p-6 overflow-auto">
            <div className="w-full min-w-0">
              <AdminBreadcrumb />
              {children}
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
};

export default AdminLayout;
