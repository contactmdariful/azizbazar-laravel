import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Search, Menu, MapPin, User, X, ChevronRight, ChevronDown, Home, Flame, ShoppingBag, LayoutGrid, Compass, Store, ShoppingCart } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useSiteInfo } from '@/hooks/useSettings';
import { useHeaderMenu } from '@/hooks/useMenus';
import { useAnnouncementBar } from '@/hooks/useAnnouncementBar';
import { useCategoryTree } from '@/hooks/useCategoryTree';
import CartPopover from './CartPopover';
import { cn } from '@/lib/utils';

const Header = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [expandedMobileCategory, setExpandedMobileCategory] = useState<string | null>(null);
  const [mobileMenuTab, setMobileMenuTab] = useState<'categories' | 'navigation'>('categories');
  const { t } = useLanguage();
  const { user, isAdmin, isStaff } = useAuth();
  const { data: siteInfo, isLoading: siteInfoLoading } = useSiteInfo();
  const { data: menuData } = useHeaderMenu();
  const { data: announcementConfig, isLoading: announcementLoading } = useAnnouncementBar();
  const { data: categoryTree } = useCategoryTree();
  const navigate = useNavigate();
  const location = useLocation();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/shop?search=${encodeURIComponent(searchQuery)}`);
      setSearchQuery('');
      setMobileMenuOpen(false);
      setSearchOpen(false);
    }
  };

  const siteName = siteInfo?.name_en || 'Aziz Bazar';
  const menuItems = menuData?.items || [];
  const hasCustomMenu = menuItems.length > 0;

  const defaultMenuItems = [
    { id: '1', title_en: 'Home', url: '/', icon: 'home' },
    { id: '2', title_en: 'Hot Deals', url: '/shop?featured=true', icon: 'flame' },
    { id: '3', title_en: 'All Products', url: '/shop' },
    { id: '4', title_en: 'About', url: '/about' },
    { id: '5', title_en: 'Contact', url: '/contact' },
  ];

  const navItems = hasCustomMenu ? menuItems : defaultMenuItems;

  const isNavActive = (url: string) => {
    if (url === '/') return location.pathname === '/';
    const [urlPath, urlSearch] = url.split('?');
    if (location.pathname !== urlPath && !location.pathname.startsWith(urlPath + '/')) return false;
    if (urlSearch) {
      const urlParams = new URLSearchParams(urlSearch);
      const currentParams = new URLSearchParams(location.search);
      for (const [key, value] of urlParams.entries()) {
        if (currentParams.get(key) !== value) return false;
      }
      return true;
    }
    return !location.search;
  };

  const getNavIcon = (item: any) => {
    const iconKey = item.icon || '';
    if (iconKey === 'home' || item.title_en === 'Home') return <Home className="h-4 w-4" />;
    if (iconKey === 'flame' || item.title_en === 'Hot Deals') return <Flame className="h-4 w-4 text-accent" />;
    if (item.title_en === 'Track Order') return <MapPin className="h-4 w-4" />;
    return null;
  };

  return (
    <header className="sticky top-0 z-50 w-full shadow-md">
      {/* Row 1: Announcement bar */}
      {announcementLoading ? (
        <div className="h-9 bg-gradient-to-r from-[#0c1645] via-primary to-[#0c1645]" />
      ) : announcementConfig?.is_active && announcementConfig?.text ? (
        <div className="relative overflow-hidden bg-gradient-to-r from-[#0c1645] via-primary to-[#0c1645] text-white text-xs">
          <div className="container mx-auto px-4 flex items-center justify-between h-9">
            <div className="flex-1 overflow-hidden relative">
              <div className="whitespace-nowrap" style={{ animation: `scroll-left ${announcementConfig.scroll_speed ?? 8}s linear infinite` }}>
                <span className="inline-flex items-center gap-2">
                  <span className="text-sm">🚚</span>
                  <span className="font-medium tracking-wide">{announcementConfig.text}</span>
                </span>
              </div>
            </div>
            <Link to="/track-order" className="hidden sm:flex items-center gap-1.5 text-white/80 hover:text-white transition-colors shrink-0 ml-4 text-xs font-semibold bg-white/10 px-3 py-1 rounded-full border border-white/15 hover:bg-white/20">
              <MapPin className="h-3 w-3" />
              <span>Track Order</span>
            </Link>
          </div>
          <div className="absolute inset-0 bg-[url('data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNDAiIGhlaWdodD0iNDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGNpcmNsZSBjeD0iMjAiIGN5PSIyMCIgcj0iMSIgZmlsbD0icmdiYSgyNTUsMjU1LDI1NSwwLjAzKSIvPjwvc3ZnPg==')] pointer-events-none" />
        </div>
      ) : null}


      {/* Row 2: Logo + Search + Actions — dark navy background */}
      <div className="bg-background text-foreground border-b border-border">
        <div className="container mx-auto px-4">
          <div className="flex items-center h-[68px] gap-6">
            {/* Mobile hamburger */}
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden shrink-0 -ml-2 text-foreground hover:bg-muted"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </Button>

            {/* Logo */}
            <Link to="/" className="shrink-0">
              {siteInfoLoading ? (
                <Skeleton className="h-9 w-[140px] rounded" />
              ) : (siteInfo?.header_logo_url || siteInfo?.logo_url) ? (
                <img
                  src={siteInfo.header_logo_url || siteInfo.logo_url}
                  alt={siteName}
                  style={{ height: `${siteInfo.header_logo_height || 36}px` }}
                  className="w-auto max-w-[160px] md:max-w-none object-contain"
                />
              ) : (
                <span className="text-xl md:text-2xl font-bold tracking-tight text-foreground">
                  {siteName}
                </span>
              )}
            </Link>

            {/* Desktop search bar - centered */}
            <div className="hidden md:flex flex-1 justify-center">
              <form onSubmit={handleSearch} className="w-full max-w-2xl">
                <div className="relative w-full flex">
                  <button type="submit" className="h-10 w-11 bg-primary border border-primary flex items-center justify-center rounded-l-full shrink-0 hover:bg-primary/90 transition-colors">
                    <Search className="h-4 w-4 text-primary-foreground" />
                  </button>
                  <Input
                    type="search"
                    placeholder="Search for products, brands, or categories..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-4 pr-4 h-10 w-full rounded-none rounded-r-full bg-background text-foreground border border-border border-l-0 focus-visible:ring-2 focus-visible:ring-primary/50 placeholder:text-muted-foreground"
                  />
                </div>
              </form>
            </div>

            {/* Actions */}
            <div className="flex items-center gap-2.5 ml-auto shrink-0">
              <Button variant="ghost" size="icon" className="md:hidden text-foreground hover:bg-muted" onClick={() => setSearchOpen(!searchOpen)}>
                <Search className="h-5 w-5" />
              </Button>

              <Button
                asChild
                className="hidden md:inline-flex h-10 rounded-full px-4 gap-2 bg-gradient-orange text-accent-foreground shadow-md hover:bg-gradient-blue hover:shadow-lg transition-all"
              >
                <Link to="/reseller/register">
                  <Store className="h-4 w-4" />
                  <span className="text-sm font-semibold">Become a Reseller</span>
                </Link>
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="icon"
                    aria-label="Account"
                    title="Account"
                    className="hidden md:inline-flex h-10 w-10 rounded-full border-0 bg-gradient-orange text-accent-foreground shadow-sm hover:bg-gradient-blue hover:text-primary-foreground data-[state=open]:bg-gradient-blue"
                  >
                    <User className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  sideOffset={8}
                  className="w-[240px] rounded-xl border-border/70 bg-popover p-1.5 shadow-lg"
                >
                  <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Login as
                  </p>
                  <DropdownMenuItem asChild className="gap-3 px-2.5 py-2 rounded-lg focus:bg-primary/10 focus:text-foreground">
                    <Link to="/reseller/login" className="flex items-center gap-3 cursor-pointer">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
                        <Store className="h-4 w-4" />
                      </span>
                      <span className="text-sm font-semibold">Reseller Login</span>
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild className="gap-3 px-2.5 py-2 rounded-lg focus:bg-cart/15 focus:text-foreground">
                    <Link
                      to={user && !isAdmin && !isStaff ? "/my-orders" : "/customer/login"}
                      className="flex items-center gap-3 cursor-pointer"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cart text-cart-foreground shadow-sm">
                        <ShoppingCart className="h-4 w-4" />
                      </span>
                      <span className="text-sm font-semibold">Customer Login</span>
                    </Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <div className="hidden md:block w-px h-6 bg-border" />

              <CartPopover />
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Navigation bar — slightly lighter navy */}
      <div className="hidden md:block bg-[#0c1645] text-white border-t border-white/5">
        <div className="container mx-auto px-4">
          <nav className="flex items-center h-11 gap-0">
            {/* Shop By Category button */}
            <div className="relative">
              <button
                onClick={() => setCategoryDropdownOpen(!categoryDropdownOpen)}
                onMouseEnter={() => setCategoryDropdownOpen(true)}
                onMouseLeave={() => setCategoryDropdownOpen(false)}
                className="flex items-center gap-2 h-11 px-6 bg-primary text-primary-foreground font-semibold text-sm hover:bg-primary/90 transition-colors rounded-t-md"
              >
                <Menu className="h-4 w-4" />
                Shop By Category
                <ChevronDown className={cn("h-3.5 w-3.5 transition-transform duration-200", categoryDropdownOpen && "rotate-180")} />
              </button>

              {categoryDropdownOpen && (
                <div
                  className="absolute left-0 top-full z-50 min-w-[280px] bg-card border border-border rounded-b-lg shadow-xl py-1 animate-in fade-in slide-in-from-top-1 duration-150"
                  onMouseEnter={() => setCategoryDropdownOpen(true)}
                  onMouseLeave={() => setCategoryDropdownOpen(false)}
                >
                  {categoryTree?.map((cat) => (
                    <div key={cat.id} className="relative group/cat">
                      <Link
                        to={`/shop?category=${cat.slug}`}
                        className="flex items-center justify-between px-4 py-2.5 text-sm text-foreground hover:bg-primary/5 hover:text-primary transition-colors"
                        onClick={() => setCategoryDropdownOpen(false)}
                      >
                        <div className="flex items-center gap-3">
                          {cat.image_url ? (
                            <img src={cat.image_url} alt={cat.name_en} className="h-6 w-6 rounded-sm object-cover" />
                          ) : (
                            <span className="h-6 w-6 rounded-sm bg-muted flex items-center justify-center text-xs font-semibold text-muted-foreground">{cat.name_en.charAt(0)}</span>
                          )}
                          <span className="font-medium">{cat.name_en}</span>
                        </div>
                        {cat.children.length > 0 && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
                      </Link>
                      {cat.children.length > 0 && (
                        <div className="hidden group-hover/cat:block absolute left-full top-0 min-w-[200px] bg-card border border-border rounded-lg shadow-xl py-1">
                          {cat.children.map((child) => (
                            <Link
                              key={child.id}
                              to={`/shop?category=${child.slug}`}
                              className="block px-4 py-2.5 text-sm text-foreground hover:bg-primary/5 hover:text-primary transition-colors"
                              onClick={() => setCategoryDropdownOpen(false)}
                            >
                              {child.name_en}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  <Link
                    to="/shop"
                    className="block px-4 py-2.5 text-sm font-semibold text-primary border-t border-border hover:bg-primary/5 transition-colors"
                    onClick={() => setCategoryDropdownOpen(false)}
                  >
                    View All Products →
                  </Link>
                </div>
              )}
            </div>

            {/* Nav links */}
            <div className="flex items-center gap-1 ml-2">
              {navItems.map((item) => {
                const active = isNavActive(item.url);
                const icon = getNavIcon(item);
                return (
                  <Link
                    key={item.id}
                    to={item.url}
                    className={cn(
                      "relative flex items-center gap-1.5 h-11 px-5 text-sm transition-colors whitespace-nowrap",
                      active
                        ? "font-bold text-white bg-white/10"
                        : "font-medium text-white/70 hover:text-white hover:bg-white/5"
                    )}
                  >
                    {icon}
                    {item.title_en}
                    {active && <span className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-primary rounded-full" />}
                  </Link>
                );
              })}
            </div>

            <Link
              to="/track-order"
              className="flex items-center gap-1.5 h-11 px-5 text-sm font-medium text-white/70 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap ml-auto"
            >
              <MapPin className="h-3.5 w-3.5" />
              Track Order
            </Link>
          </nav>
        </div>
      </div>

      {/* Mobile search overlay */}
      {searchOpen && (
        <div className="md:hidden border-b border-border bg-background p-3 animate-in slide-in-from-top-2 duration-200">
          <form onSubmit={handleSearch} className="relative flex">
            <Input
              type="search"
              placeholder="Search products..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="rounded-none rounded-l-sm border-r-0"
              autoFocus
            />
            <button type="submit" className="h-10 w-10 bg-primary text-primary-foreground flex items-center justify-center rounded-r-sm shrink-0">
              <Search className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}

      {/* Mobile menu - slide-in drawer */}
      {mobileMenuOpen && (
        <>
          <div
            className="md:hidden fixed inset-0 z-[55] bg-foreground/50 animate-in fade-in duration-200"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="md:hidden fixed inset-0 z-[60] bg-background animate-in slide-in-from-left duration-300 max-w-[320px] border-r border-border shadow-2xl">
            <div className="flex flex-col h-full">
              {/* Dark navy header */}
              <div className="flex items-center justify-between h-14 px-4 bg-[hsl(230,70%,16%)]">
                <div className="flex items-center gap-3">
                  {(siteInfo?.header_logo_url || siteInfo?.logo_url) ? (
                    <img src={siteInfo.header_logo_url || siteInfo.logo_url} alt={siteName} className="h-7 w-auto max-w-[100px] object-contain brightness-0 invert" />
                  ) : (
                    <span className="text-lg font-bold tracking-tight text-white">{siteName}</span>
                  )}
                  <span className="text-white/70 text-sm font-medium">Menu</span>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-white hover:bg-white/10"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <X className="h-5 w-5" />
                </Button>
              </div>

              {/* Tab bar */}
              <div className="flex border-b border-border">
                <button
                  className={cn(
                    "flex-1 flex items-center justify-center gap-2 py-3 text-sm font-semibold transition-colors",
                    mobileMenuTab === 'categories'
                      ? "text-primary border-b-2 border-primary"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  onClick={() => setMobileMenuTab('categories')}
                >
                  <LayoutGrid className="h-4 w-4" />
                  Categories
                </button>
                <button
                  className={cn(
                    "flex-1 flex items-center justify-center gap-2 py-3 text-sm font-semibold transition-colors",
                    mobileMenuTab === 'navigation'
                      ? "text-primary border-b-2 border-primary"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  onClick={() => setMobileMenuTab('navigation')}
                >
                  <Compass className="h-4 w-4" />
                  Navigation
                </button>
              </div>

              {/* Tab content */}
              <nav className="flex-1 overflow-y-auto overscroll-contain">
                {mobileMenuTab === 'categories' ? (
                  <div className="py-2">
                    <Link
                      to="/shop"
                      className="flex items-center gap-3 px-5 py-3 text-sm font-bold hover:bg-muted/50 transition-colors border-b border-border"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <span className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                        <LayoutGrid className="h-4 w-4 text-primary" />
                      </span>
                      All Categories
                      <ChevronRight className="h-4 w-4 text-muted-foreground ml-auto" />
                    </Link>

                    {categoryTree?.map((cat) => (
                      <div key={cat.id}>
                        <button
                          className="flex items-center justify-between w-full px-5 py-3 text-sm font-semibold hover:bg-muted/50 transition-colors text-left"
                          onClick={() => {
                            if (cat.children.length > 0) {
                              setExpandedMobileCategory(expandedMobileCategory === cat.id ? null : cat.id);
                            } else {
                              navigate(`/shop?category=${cat.slug}`);
                              setMobileMenuOpen(false);
                            }
                          }}
                        >
                          <div className="flex items-center gap-3">
                            {cat.image_url ? (
                              <img src={cat.image_url} alt={cat.name_en} className="h-8 w-8 rounded-full object-cover border border-border/50" />
                            ) : (
                              <span className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">{cat.name_en.charAt(0)}</span>
                            )}
                            <span>{cat.name_en}</span>
                          </div>
                          {cat.children.length > 0 ? (
                            <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", expandedMobileCategory === cat.id && "rotate-180")} />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </button>
                        {expandedMobileCategory === cat.id && cat.children.length > 0 && (
                          <div className="bg-muted/30 border-y border-border/50">
                            {cat.children.map((child) => (
                              <Link
                                key={child.id}
                                to={`/shop?category=${child.slug}`}
                                className="block px-5 pl-16 py-2.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
                                onClick={() => setMobileMenuOpen(false)}
                              >
                                {child.name_en}
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-2">
                    {navItems.map((item) => {
                      const active = isNavActive(item.url);
                      const icon = getNavIcon(item);
                      return (
                        <Link
                          key={item.id}
                          to={item.url}
                          className={cn(
                            "flex items-center gap-3 px-5 py-3 text-sm font-semibold transition-all border-l-2",
                            active ? "border-l-primary text-primary bg-primary/5" : "border-l-transparent hover:bg-muted/50"
                          )}
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          {icon && <span className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">{icon}</span>}
                          {!icon && <span className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-bold text-muted-foreground">{item.title_en.charAt(0)}</span>}
                          <span>{item.title_en}</span>
                          <ChevronRight className="h-4 w-4 text-muted-foreground ml-auto" />
                        </Link>
                      );
                    })}

                    <div className="my-2 mx-4 border-t border-border" />

                    <Link
                      to="/track-order"
                      className="flex items-center gap-3 px-5 py-3 text-sm font-semibold hover:bg-muted/50 transition-colors"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <span className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">
                        <MapPin className="h-4 w-4 text-muted-foreground" />
                      </span>
                      Track Order
                      <ChevronRight className="h-4 w-4 text-muted-foreground ml-auto" />
                    </Link>
                    <Link
                      to="/reseller/register"
                      className="flex items-center gap-3 px-5 py-3 text-sm font-semibold text-primary hover:bg-muted/50 transition-colors"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <span className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                        <Store className="h-4 w-4 text-primary" />
                      </span>
                      Become a Reseller
                      <ChevronRight className="h-4 w-4 text-muted-foreground ml-auto" />
                    </Link>
                    <Link
                      to={user && !isAdmin && !isStaff ? "/my-orders" : "/customer/login"}
                      className="flex items-center gap-3 px-5 py-3 text-sm font-semibold hover:bg-muted/50 transition-colors"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      <span className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">
                        <User className="h-4 w-4 text-muted-foreground" />
                      </span>
                      {user && !isAdmin && !isStaff ? 'My Orders' : 'Login'}
                      <ChevronRight className="h-4 w-4 text-muted-foreground ml-auto" />
                    </Link>
                  </div>
                )}
              </nav>
            </div>
          </div>
        </>
      )}
    </header>
  );
};

export default Header;
