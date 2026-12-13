import { Link, useLocation } from 'react-router-dom';
import { Home, ShoppingBag, ShoppingCart, MapPin, User, Store } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useCart } from '@/contexts/CartContext';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

const MobileBottomNav = () => {
  const location = useLocation();
  const { getItemCount } = useCart();
  const { user, isAdmin, isStaff } = useAuth();

  const cartCount = getItemCount();
  const isCustomerLoggedIn = !!user && !isAdmin && !isStaff;

  const isActive = (href: string) => {
    if (href === '/') return location.pathname === '/';
    return location.pathname.startsWith(href);
  };

  const isCartActive = location.pathname === '/cart' || location.pathname === '/checkout';

  const customerUrl = isCustomerLoggedIn ? '/my-orders' : '/customer/login';
  const accountLabel = isCustomerLoggedIn ? 'Account' : 'Login';

  const leftItems = [
    { icon: Home, label: 'Home', url: '/' },
    { icon: ShoppingBag, label: 'Shop', url: '/shop' },
  ];

  const rightItems = [
    { icon: MapPin, label: 'Track', url: '/track-order' },
  ];

  const accountMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex flex-col items-center justify-center flex-1 h-full py-2 relative transition-all text-muted-foreground outline-none">
        <User className="h-5 w-5" />
        <span className="text-[10px] font-medium mt-1 opacity-60">{accountLabel}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" sideOffset={10} className="w-[240px] rounded-xl border-border/70 bg-popover p-1.5 shadow-lg">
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
          <Link to={customerUrl} className="flex items-center gap-3 cursor-pointer">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cart text-cart-foreground shadow-sm">
              <ShoppingCart className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold">Customer Login</span>
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const renderTab = (item: { icon: React.ElementType; label: string; url: string }) => {
    const active = isActive(item.url);
    return (
      <Link
        key={item.url}
        to={item.url}
        className={cn(
          "flex flex-col items-center justify-center flex-1 h-full py-2 relative transition-all",
          active ? "text-primary" : "text-muted-foreground"
        )}
      >
        <item.icon className={cn("h-5 w-5", active && "stroke-[2.5]")} />
        <span className={cn(
          "text-[10px] font-medium mt-1",
          active ? "opacity-100" : "opacity-60"
        )}>
          {item.label}
        </span>
        {active && <span className="absolute bottom-1 left-1/2 -translate-x-1/2 w-5 h-0.5 bg-primary rounded-full" />}
      </Link>
    );
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 md:hidden backdrop-blur-md bg-background/95 border-t border-border shadow-[0_-2px_10px_-2px_hsl(var(--foreground)/0.06)]" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
      <div className="flex items-end justify-around h-[64px] px-2">
        {leftItems.map(renderTab)}

        {/* Center: Cart button */}
        <Link
          to="/cart"
          className="flex flex-col items-center justify-center flex-1 relative -mt-4"
        >
          <span className={cn(
            "relative flex items-center justify-center w-12 h-12 rounded-full shadow-lg transition-all ring-4 ring-background",
            "bg-primary text-primary-foreground"
          )}>
            <ShoppingCart className="h-5 w-5 relative z-10" />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-accent text-accent-foreground text-[10px] font-bold min-w-[18px] h-[18px] flex items-center justify-center rounded-full px-1 ring-2 ring-background z-20">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </span>
          <span className={cn(
            "text-[10px] font-medium mt-1",
            isCartActive ? "text-primary" : "text-muted-foreground"
          )}>
            Cart
          </span>
        </Link>

        {rightItems.map(renderTab)}
        {accountMenu}
      </div>
    </nav>
  );
};

export default MobileBottomNav;
