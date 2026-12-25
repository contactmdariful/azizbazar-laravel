import { useEffect, useState } from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { usePendingOrdersCount } from '@/hooks/usePendingOrdersCount';
import { useSiteInfo } from '@/hooks/useSettings';
import { useMyProfile } from '@/hooks/useMyProfile';
import ResellerAdminMenu from '@/components/admin/ResellerAdminMenu';
import { useAdminNavGroups, isItemActive } from '@/components/admin/AdminSidebar';
import { LayoutDashboard, LogOut, Home, Store, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';

interface MobileAdminSidebarProps {
  onNavigate: () => void;
}

// Renders the EXACT same group structure as the desktop AdminSidebar (via the shared
// `useAdminNavGroups` hook) inside the mobile Sheet drawer, so the two can never drift apart
// again — previously this file duplicated its own, older, incomplete menu config by hand.
const MobileAdminSidebar = ({ onNavigate }: MobileAdminSidebarProps) => {
  const { signOut, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { data: pendingOrders = 0 } = usePendingOrdersCount();
  const { profile } = useMyProfile();
  const { data: siteInfo } = useSiteInfo();
  const groups = useAdminNavGroups();

  const logoUrl = siteInfo?.header_logo_url || siteInfo?.logo_url;
  const siteName = siteInfo?.name_en || 'Aziz Bazar';
  const userInitials = (profile?.display_name || user?.email || 'AD').slice(0, 2).toUpperCase();

  const isGroupActive = (items: { url: string }[]) => items.some((item) => isItemActive(location, item.url));

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    groups.forEach((g) => { initial[g.key] = isGroupActive(g.items); });
    return initial;
  });

  useEffect(() => {
    setOpenGroups((prev) => {
      const next = { ...prev };
      groups.forEach((g) => { if (isGroupActive(g.items)) next[g.key] = true; });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  const toggleGroup = (key: string) => setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  const handleNavigate = () => setTimeout(onNavigate, 50);

  const handleSignOut = async () => {
    onNavigate();
    await signOut();
    navigate('/admin/login', { replace: true });
  };

  const badgeFor = (item: { badge?: 'orders' }) => (item.badge === 'orders' ? pendingOrders : 0);

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Header */}
      <div className="p-4 border-b flex items-center gap-3">
        {logoUrl ? (
          <img src={logoUrl} alt={siteName} className="h-9 w-auto max-w-[60%] object-contain shrink-0" />
        ) : (
          <div className="h-9 w-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0">
            <Store className="h-4 w-4" />
          </div>
        )}
        {!logoUrl && <h2 className="font-semibold text-lg truncate min-w-0">{siteName}</h2>}
      </div>

      <ScrollArea className="flex-1">
        <div className="p-2 space-y-1 pb-4">
          <Link
            to="/"
            onClick={onNavigate}
            className="flex items-center gap-3 px-3 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <Home className="h-4 w-4" />
            View Store
          </Link>

          {/* Dashboard — direct link, matches desktop */}
          <Link
            to="/admin"
            onClick={handleNavigate}
            className={cn(
              "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors",
              location.pathname === '/admin' ? "bg-primary/10 text-primary" : "hover:bg-accent"
            )}
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" />
            Dashboard
          </Link>
          <ResellerAdminMenu onNavigate={handleNavigate} />

          {/* Every other section — same collapsible accordion groups as desktop */}
          {groups.map((group) => {
            const active = isGroupActive(group.items);
            const open = !!openGroups[group.key];
            const groupBadge = group.items.reduce((sum, item) => sum + badgeFor(item), 0);

            return (
              <Collapsible key={group.key} open={open} onOpenChange={() => toggleGroup(group.key)}>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors w-full",
                      "hover:bg-accent",
                      active && !open && "bg-primary/10 text-primary"
                    )}
                  >
                    <group.icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 text-left">{group.title}</span>
                    {groupBadge > 0 && (
                      <Badge variant="destructive" className="h-5 min-w-5 px-1.5 text-xs font-semibold">
                        {groupBadge > 99 ? '99+' : groupBadge}
                      </Badge>
                    )}
                    <ChevronDown className={cn("h-4 w-4 text-muted-foreground shrink-0 transition-transform", !open && "-rotate-90")} />
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent className="overflow-hidden data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0">
                  <div className="ml-4 mt-1 space-y-1 border-l pl-3">
                    {group.items.map((item) => {
                      const itemActive = isItemActive(location, item.url);
                      const count = badgeFor(item);
                      const linkClassName = cn(
                        "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors",
                        itemActive ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground hover:bg-accent"
                      );
                      const content = (
                        <>
                          <item.icon className="h-3.5 w-3.5 shrink-0" />
                          <span className="flex-1">{item.title}</span>
                          {count > 0 && (
                            <Badge variant="destructive" className="h-5 min-w-5 px-1.5 text-xs font-semibold">
                              {count > 99 ? '99+' : count}
                            </Badge>
                          )}
                        </>
                      );
                      if (item.external) {
                        return (
                          <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer" onClick={handleNavigate} className={linkClassName}>
                            {content}
                          </a>
                        );
                      }
                      return (
                        <Link key={item.url} to={item.url} onClick={handleNavigate} className={linkClassName}>
                          {content}
                        </Link>
                      );
                    })}
                  </div>
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      </ScrollArea>

      {/* Footer — identity + sign out, matches desktop's sidebar footer */}
      <div className="border-t p-3">
        <Link
          to="/admin/my-profile"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-accent transition-colors min-w-0"
        >
          <Avatar className="h-9 w-9 shrink-0">
            <AvatarImage src={profile?.avatar_url || undefined} />
            <AvatarFallback className="bg-primary text-primary-foreground text-xs font-medium">
              {userInitials}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{profile?.display_name || user?.email?.split('@')[0]}</p>
            <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            onClick={async (e) => { e.preventDefault(); e.stopPropagation(); await handleSignOut(); }}
            aria-label="Sign Out"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </div>
  );
};

export default MobileAdminSidebar;
