import { BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation, Link, useNavigate } from 'react-router-dom';
import { NavLink } from '@/components/NavLink';
import { useAuth } from '@/contexts/AuthContext';
import { usePendingOrdersCount } from '@/hooks/usePendingOrdersCount';
import { useSiteInfo } from '@/hooks/useSettings';
import { useMyProfile } from '@/hooks/useMyProfile';
import ResellerAdminMenu from '@/components/admin/ResellerAdminMenu';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  Settings,
  LogOut,
  Image,
  Tags,
  Truck,
  Webhook,
  Warehouse,
  Star,
  Layout,
  FileText,
  ChevronDown,
  Palette,
  Building2,
  Bell,
  Store,
  CreditCard,
  MessageSquare,
  Calculator,
  Wallet,
  Receipt,
  ShieldCheck,
  Globe,
  Banknote,
  ScrollText,
  BarChart3,
  RotateCcw,
  UsersRound,
  Shield,
  ClipboardList,
  Clock,
  FileImage,
  Undo2,
  Menu as MenuIcon,
  Sparkles,
  Plus,
  Trash2,
  PhoneCall,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

// ═══════════════════════════════════════════════════════════════════════════
// MENU CONFIGURATION — Zabely-style collapsible top-level groups
// ═══════════════════════════════════════════════════════════════════════════

type NavItem = { title: string; url: string; icon: React.ElementType; badge?: 'orders'; external?: boolean };
type NavGroup = { key: string; title: string; icon: React.ElementType; items: NavItem[] };

const ordersGroup: NavGroup = {
  key: 'orders',
  title: 'Orders',
  icon: ShoppingCart,
  items: [
    { title: 'All Orders', url: '/admin/orders', icon: ShoppingCart, badge: 'orders' },
    { title: 'New Orders', url: '/admin/orders?stage=new', icon: ShoppingCart },
    { title: 'Incomplete', url: '/admin/orders?tab=abandoned', icon: PhoneCall },
    { title: 'Trash', url: '/admin/orders?tab=trash', icon: Trash2 },
    { title: 'Create Order', url: '/admin/orders?create=1', icon: Plus },
    { title: 'Pickups', url: '/admin/pickups', icon: Truck },
    { title: 'Returns', url: '/admin/returns', icon: Undo2 },
    { title: 'Logistics Report', url: '/admin/logistics-report', icon: BarChart3 },
  ],
};

const productsGroup: NavGroup = {
  key: 'products',
  title: 'Products',
  icon: Package,
  items: [
    { title: 'Products', url: '/admin/products', icon: Package },
    { title: 'Categories', url: '/admin/categories', icon: Tags },
    { title: 'Brands', url: '/admin/brands', icon: Building2 },
    { title: 'Colors', url: '/admin/settings?tab=colors', icon: Palette },
    { title: 'Inventory', url: '/admin/inventory', icon: Warehouse },
    { title: 'Reviews', url: '/admin/reviews', icon: Star },
  ],
};

const landingPagesGroup: NavGroup = {
  key: 'landing-pages',
  title: 'Landing Pages',
  icon: FileImage,
  items: [
    { title: 'All Pages', url: '/admin/landing-pages', icon: FileImage },
    { title: 'New Page', url: '/admin/landing-pages?new=1', icon: FileImage },
    { title: 'Templates', url: '/admin/landing-pages/templates', icon: FileImage },
    { title: 'Performance', url: '/admin/landing-pages/performance', icon: BarChart3 },
    { title: 'Settings & AI', url: '/admin/landing-pages/ai-settings', icon: Sparkles },
  ],
};

const customersGroup: NavGroup = {
  key: 'customers',
  title: 'Customers',
  icon: Users,
  items: [
    { title: 'All Customers', url: '/admin/customers', icon: Users },
    { title: 'Trash', url: '/admin/customers?tab=trash', icon: Trash2 },
  ],
};

const marketingGroup: NavGroup = {
  key: 'marketing',
  title: 'Marketing',
  icon: Image,
  items: [
    { title: 'Banners', url: '/admin/banners', icon: Image },
    { title: 'Coupons', url: '/admin/coupons', icon: Tags },
    { title: 'Purchase Notifications', url: '/admin/purchase-notifications', icon: BellRing },
    { title: 'Push Notifications', url: '/admin/push-notifications', icon: Bell },
    { title: 'Meta Tracking', url: '/admin/settings?tab=meta-tracking', icon: Globe },
    { title: 'Microsoft Clarity', url: '/admin/settings?tab=clarity', icon: BarChart3 },
  ],
};

const analyticsGroup: NavGroup = {
  key: 'analytics',
  title: 'Analytics',
  icon: BarChart3,
  items: [
    { title: 'Reports', url: '/admin/reports', icon: BarChart3 },
  ],
};

const financeGroup: NavGroup = {
  key: 'finance',
  title: 'Finance',
  icon: Wallet,
  items: [
    { title: 'Overview', url: '/admin/accounting', icon: Calculator },
    { title: 'Income', url: '/admin/income', icon: Wallet },
    { title: 'Expenses', url: '/admin/expenses', icon: Receipt },
    { title: 'Order Profit Estimate', url: '/admin/settings?tab=order-finance', icon: Wallet },
  ],
};

const onlineStoreGroup: NavGroup = {
  key: 'online-store',
  title: 'Online Store',
  icon: Store,
  items: [
    { title: 'Homepage', url: '/admin/content', icon: Layout },
    { title: 'Footer', url: '/admin/content?tab=footer', icon: FileText },
    { title: 'About Page', url: '/admin/content?tab=about', icon: FileText },
    { title: 'Contact Page', url: '/admin/content?tab=contact', icon: MessageSquare },
    { title: 'Static Pages', url: '/admin/pages', icon: FileText },
    { title: 'Menus', url: '/admin/menus', icon: MenuIcon },
    { title: 'View Store', url: '/', icon: ExternalLink, external: true },
  ],
};

const settingsGroup: NavGroup = {
  key: 'settings',
  title: 'Settings',
  icon: Settings,
  items: [
    { title: 'Site Info', url: '/admin/settings?tab=site-info', icon: Globe },
    { title: 'Branding', url: '/admin/settings?tab=branding', icon: Building2 },
    { title: 'Theme', url: '/admin/settings?tab=theme', icon: Palette },
    { title: 'Shipping', url: '/admin/settings?tab=shipping', icon: Truck },
    { title: 'Payment Gateway', url: '/admin/settings?tab=payment', icon: CreditCard },
    { title: 'Advance Payment', url: '/admin/settings?tab=advance-payment', icon: Banknote },
    { title: 'Order Limits', url: '/admin/settings?tab=order-limits', icon: Clock },
    { title: 'Couriers', url: '/admin/settings?tab=couriers', icon: Truck },
    { title: 'SMS Settings', url: '/admin/settings?tab=sms', icon: MessageSquare },
    { title: 'Email (SMTP)', url: '/admin/email', icon: MessageSquare },
    { title: 'Admin Notifications', url: '/admin/settings?tab=admin-notifications', icon: MessageSquare },
    { title: 'Inventory Alerts', url: '/admin/settings?tab=inventory-alerts', icon: AlertTriangle },
    { title: 'Delivery & Guarantee', url: '/admin/settings?tab=purchase-info', icon: ShieldCheck },
    { title: 'Fraud Check', url: '/admin/settings?tab=fraud-check', icon: ShieldCheck },
  ],
};

const logsGroup: NavGroup = {
  key: 'logs',
  title: 'Logs',
  icon: ScrollText,
  items: [
    { title: 'Activity Log', url: '/admin/activity-log', icon: ClipboardList },
    { title: 'SMS Logs', url: '/admin/settings?tab=sms-logs', icon: ScrollText },
    { title: 'Webhook Logs', url: '/admin/settings?tab=webhook-logs', icon: Webhook },
  ],
};

const teamGroup: NavGroup = {
  key: 'team',
  title: 'Team',
  icon: UsersRound,
  items: [
    { title: 'Members', url: '/admin/team', icon: UsersRound },
    { title: 'Roles & Permissions', url: '/admin/roles', icon: Shield },
  ],
};

// Single source of truth for the nav structure — both the desktop sidebar and the mobile
// drawer (`MobileAdminSidebar.tsx`) consume this so they can never drift out of sync again.
export function useAdminNavGroups(): NavGroup[] {
  const { hasPermission } = useAuth();
  const canViewAccounting = hasPermission('accounting.view');
  const canViewContent = hasPermission('content.view');
  const canViewSettings = hasPermission('settings.view');
  const canViewTeam = hasPermission('team.manage');

  return [
    ordersGroup,
    productsGroup,
    landingPagesGroup,
    customersGroup,
    marketingGroup,
    ...(canViewAccounting ? [analyticsGroup, financeGroup] : []),
    ...(canViewContent ? [onlineStoreGroup] : []),
    ...(canViewSettings ? [settingsGroup] : []),
    ...(canViewTeam ? [logsGroup, teamGroup] : []),
  ];
}

export type { NavGroup, NavItem };

export const isItemActive = (location: ReturnType<typeof useLocation>, url: string) => {
  const [basePath, query] = url.split('?');
  if (query) {
    const urlParams = new URLSearchParams(query);
    const currentParams = new URLSearchParams(location.search);
    if (urlParams.has('tab')) {
      return location.pathname === basePath && currentParams.get('tab') === urlParams.get('tab');
    }
    return location.pathname === basePath && location.search === `?${query}`;
  }
  if (location.pathname === basePath) { return true; }
  // A sub-route gets its own distinct nav item (e.g. "/admin/landing-pages/templates"), so the
  // parent "All Pages"-style item must not also light up for it via a loose prefix match.
  const landingPagesSubRoutes = ['/admin/landing-pages/templates', '/admin/landing-pages/performance', '/admin/landing-pages/ai-settings'];
  if (basePath === '/admin/landing-pages' && landingPagesSubRoutes.includes(location.pathname)) { return false; }
  return location.pathname.startsWith(basePath + '/');
};

const AdminSidebar = () => {
  const { signOut, user, userRoles } = useAuth();
  const { state } = useSidebar();
  const collapsed = state === 'collapsed';
  const location = useLocation();
  const navigate = useNavigate();
  const { data: pendingOrders = 0 } = usePendingOrdersCount();
  const { profile } = useMyProfile();

  const primaryRole = userRoles.includes('super_admin') ? 'Super Admin'
    : userRoles.includes('admin') ? 'Admin'
    : userRoles.includes('manager') ? 'Manager'
    : userRoles.includes('support') ? 'Support'
    : userRoles.includes('technical') ? 'Technical'
    : 'Member';
  const userInitials = (profile?.display_name || user?.email || 'AD').slice(0, 2).toUpperCase();

  const groups = useAdminNavGroups();

  const isGroupActive = (group: NavGroup) => group.items.some((item) => isItemActive(location, item.url));

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    groups.forEach((g) => { initial[g.key] = isGroupActive(g); });
    return initial;
  });

  useEffect(() => {
    setOpenGroups((prev) => {
      const next = { ...prev };
      groups.forEach((g) => { if (isGroupActive(g)) next[g.key] = true; });
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search]);

  const toggleGroup = (key: string) => setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  const badgeFor = (item: NavItem) => (item.badge === 'orders' ? pendingOrders : 0);

  const { data: siteInfo } = useSiteInfo();
  const logoUrl = siteInfo?.header_logo_url || siteInfo?.logo_url;
  const siteName = siteInfo?.name_en || 'Aziz Bazar';

  return (
    <Sidebar collapsible="icon" className="border-r">
      {/* Logo/Brand Header */}
      <SidebarHeader className="border-b p-4">
        {logoUrl ? (
          <div className="flex items-center justify-center">
            <img
              src={logoUrl}
              alt={siteName}
              className={cn("w-auto object-contain", collapsed ? "h-7" : "h-10 max-w-full")}
            />
          </div>
        ) : (
          <div className="flex items-center gap-3">
            <div className={cn(
              "flex items-center justify-center rounded-lg bg-primary text-primary-foreground",
              collapsed ? "h-8 w-8" : "h-10 w-10"
            )}>
              <Store className={collapsed ? "h-4 w-4" : "h-5 w-5"} />
            </div>
            {!collapsed && (
              <div className="flex flex-col min-w-0">
                <span className="font-semibold text-sm truncate">{siteName}</span>
                <span className="text-xs text-muted-foreground">Admin Panel</span>
              </div>
            )}
          </div>
        )}
      </SidebarHeader>

      <SidebarContent className="px-2">
        {/* Dashboard — direct link, no accordion, matches Zabely */}
        <SidebarGroup className="pb-0">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild>
                  <NavLink
                    to="/admin"
                    end
                    className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-accent hover:text-accent-foreground"
                    activeClassName="bg-primary/10 text-primary font-medium hover:bg-primary/10 hover:text-primary"
                  >
                    <LayoutDashboard className="h-4 w-4 shrink-0" />
                    {!collapsed && <span>Dashboard</span>}
                  </NavLink>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem><ResellerAdminMenu collapsed={collapsed} /></SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Every other section — Zabely-style collapsible accordion group with a chevron */}
        <SidebarGroup className="pt-1">
          <SidebarGroupContent>
            <SidebarMenu>
              {groups.map((group) => {
                const active = isGroupActive(group);
                const open = !!openGroups[group.key];
                const groupBadge = group.items.reduce((sum, item) => sum + badgeFor(item), 0);

                if (collapsed) {
                  return (
                    <SidebarMenuItem key={group.key}>
                      <SidebarMenuButton asChild tooltip={group.title}>
                        <Link to={group.items[0]?.url || '#'} className={cn(active && 'bg-primary/10 text-primary')}>
                          <group.icon className="h-4 w-4 shrink-0" />
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                }

                return (
                  <Collapsible key={group.key} open={open} onOpenChange={() => toggleGroup(group.key)}>
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton
                          className={cn(
                            "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors w-full",
                            "hover:bg-accent hover:text-accent-foreground",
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
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="animate-accordion-down">
                        <div className="ml-4 mt-1 space-y-1 border-l pl-2">
                          {group.items.map((item) => {
                            const itemActive = isItemActive(location, item.url);
                            const count = badgeFor(item);
                            const linkClassName = cn(
                              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                              "hover:bg-accent hover:text-accent-foreground",
                              itemActive ? "bg-primary/10 text-primary font-medium" : "text-muted-foreground"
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
                                <a key={item.url} href={item.url} target="_blank" rel="noopener noreferrer" className={linkClassName}>
                                  {content}
                                </a>
                              );
                            }
                            return (
                              <Link key={item.url} to={item.url} className={linkClassName}>
                                {content}
                              </Link>
                            );
                          })}
                        </div>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      {/* Footer — user identity + sign out, moved here to match Zabely (top header stays to just search+bell) */}
      <SidebarFooter className="border-t p-3">
        <Link
          to="/admin/my-profile"
          className={cn(
            "flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-accent transition-colors min-w-0",
            collapsed && "justify-center px-0"
          )}
        >
          <Avatar className="h-9 w-9 shrink-0">
            <AvatarImage src={profile?.avatar_url || undefined} />
            <AvatarFallback className="bg-primary text-primary-foreground text-xs font-medium">
              {userInitials}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{profile?.display_name || user?.email?.split('@')[0]}</p>
              <p className="text-xs text-muted-foreground truncate">{primaryRole}</p>
            </div>
          )}
          {!collapsed && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
              onClick={async (e) => {
                e.preventDefault();
                e.stopPropagation();
                await signOut();
                navigate('/admin/login', { replace: true });
              }}
              aria-label="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          )}
        </Link>
      </SidebarFooter>
    </Sidebar>
  );
};

export default AdminSidebar;
