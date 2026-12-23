import { ReactNode, useState } from 'react';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Link } from 'react-router-dom';

interface AdminLayoutProps {
  children: ReactNode;
}

const AdminLayout = ({ children }: AdminLayoutProps) => {
  const isMobile = useIsMobile();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, signOut, userRoles } = useAuth();
  const { profile } = useMyProfile();
  
  const primaryRole = userRoles.includes('super_admin') ? 'Super Admin' 
    : userRoles.includes('admin') ? 'Admin'
    : userRoles.includes('manager') ? 'Manager'
    : userRoles.includes('support') ? 'Support'
    : userRoles.includes('technical') ? 'Technical'
    
    : 'Member';

  const userInitials = (profile?.display_name || user?.email || 'AD').slice(0, 2).toUpperCase();

  if (isMobile) {
    return (
      <div className="flex min-h-screen w-full flex-col bg-muted/30">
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
      <div className="flex min-h-screen w-full">
        <AdminSidebar />
        <div className="flex-1 flex flex-col bg-muted/30">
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
              {/* Notifications */}
              <PushOptIn label="Enable admin alerts" iconOnly />
              <OrderNotificationBell />
              
              {/* User Menu */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" className="gap-2 pl-2 pr-3">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={profile?.avatar_url || undefined} />
                      <AvatarFallback className="bg-primary text-primary-foreground text-xs font-medium">
                        {userInitials}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-sm font-medium hidden lg:inline-block">
                      {user?.email?.split('@')[0]}
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuLabel>
                    <div className="flex flex-col">
                    <span className="font-medium">My Account</span>
                      <span className="text-xs text-muted-foreground font-normal truncate">
                        {user?.email}
                      </span>
                      <span className="text-xs text-primary font-medium">{primaryRole}</span>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to="/admin/my-profile">My Profile</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/admin/settings">Settings</Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to="/" target="_blank">View Store</Link>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem 
                    onClick={signOut}
                    className="text-destructive focus:text-destructive"
                  >
                    Sign Out
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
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
