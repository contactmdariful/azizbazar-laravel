import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, BookOpen, ChevronDown, CreditCard, Settings, UsersRound, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useResellerPendingCounts } from '@/hooks/usePendingResellersCount';
import { cn } from '@/lib/utils';

const items = [
  { title: 'Reseller Settings', url: '/admin/resellers/settings', icon: Settings },
  { title: 'Subscription Plans', url: '/admin/resellers/subscriptions', icon: CreditCard },
  { title: 'Tutorials', url: '/admin/resellers/tutorials', icon: BookOpen },
  { title: 'Withdrawal Requests', url: '/admin/resellers/withdrawals', icon: Wallet },
  { title: 'Reseller Notice Board', url: '/admin/resellers/notices', icon: Bell },
];

export default function ResellerAdminMenu({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  const active = pathname === '/admin/resellers' || pathname.startsWith('/admin/resellers/');
  const [open, setOpen] = useState(active);
  useEffect(() => { if (active) setOpen(true); }, [pathname, active]);
  const { data } = useResellerPendingCounts();
  const pending = (data?.applications || 0) + (data?.withdrawals || 0);
  const badge = (count: number) => count > 0 ? <Badge variant="destructive" className="h-5 min-w-5 shrink-0 px-1.5 text-xs" aria-label={`${count} pending`}>{count > 99 ? '99+' : count}</Badge> : null;

  if (collapsed) return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Resellers menu" className={cn('relative h-8 w-8', active && 'bg-primary text-primary-foreground')}>
          <UsersRound className="h-4 w-4" />
          {pending > 0 && <span className="absolute -right-1 -top-1">{badge(pending)}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="right" align="start">
        <DropdownMenuItem asChild><Link to="/admin/resellers"><UsersRound className="mr-2 h-4 w-4" />Resellers {badge(pending)}</Link></DropdownMenuItem>
        {items.map(item => <DropdownMenuItem key={item.url} asChild><Link to={item.url}><item.icon className="mr-2 h-4 w-4" />{item.title}{item.url.endsWith('/withdrawals') && badge(data?.withdrawals || 0)}</Link></DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <div className={cn('flex items-center rounded-lg', active && 'bg-primary/10')}>
        <Button asChild variant="ghost" className={cn('h-auto min-w-0 flex-1 justify-start gap-3 px-3 py-2.5 text-sm font-normal', pathname === '/admin/resellers' && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground')}>
          <Link to="/admin/resellers" onClick={onNavigate} aria-current={pathname === '/admin/resellers' ? 'page' : undefined}><UsersRound className="h-4 w-4 shrink-0" /><span className="flex-1 text-left">Resellers</span>{badge(pending)}</Link>
        </Button>
        <Button variant="ghost" size="icon" className="h-9 w-7 shrink-0" aria-label={open ? 'Collapse reseller menu' : 'Expand reseller menu'} aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown className={cn('h-4 w-4 transition-transform', !open && '-rotate-90')} /></Button>
      </div>
      <CollapsibleContent>
        <div className="ml-4 mt-1 space-y-1 border-l pl-2">
          {items.map(item => <Button key={item.url} asChild variant="ghost" className={cn('h-auto w-full justify-start gap-2 px-2 py-2 text-sm font-normal', pathname === item.url ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground')}><Link to={item.url} onClick={onNavigate} aria-current={pathname === item.url ? 'page' : undefined}><item.icon className="h-3.5 w-3.5 shrink-0" /><span className="min-w-0 flex-1 whitespace-normal text-left">{item.title}</span>{item.url.endsWith('/withdrawals') && badge(data?.withdrawals || 0)}</Link></Button>)}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}