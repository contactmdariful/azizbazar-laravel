import { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import ResellerCatalog from '@/components/reseller/ResellerCatalog';
import ResellerAccount from '@/components/reseller/ResellerAccount';
import ResellerNewOrder from '@/components/reseller/ResellerNewOrder';
import ResellerOrders from '@/components/reseller/ResellerOrders';
import ResellerWallet from '@/components/reseller/ResellerWallet';
import ResellerSubscription from '@/components/reseller/ResellerSubscription';
import ResellerStoreSettings from '@/components/reseller/ResellerStoreSettings';
import ResellerOverview from '@/components/reseller/ResellerOverview';
import ResellerReports from '@/components/reseller/ResellerReports';
import ResellerFraudChecker from '@/components/reseller/ResellerFraudChecker';
import ResellerApiAccess from '@/components/reseller/ResellerApiAccess';
import ResellerTutorials from '@/components/reseller/ResellerTutorials';
import ResellerSupport from '@/components/reseller/ResellerSupport';
import ResellerCourierSetup from '@/components/reseller/ResellerCourierSetup';
import ResellerRules, { RulesBanner } from '@/components/reseller/ResellerRules';
import { LandingPageList } from '@/components/landing-pages/LandingPageList';
import PushOptIn from '@/components/common/PushOptIn';
import { ResellerSection, hasUnverifiedContacts } from '@/components/reseller/reseller-utils';
import { ResellerCartProvider, useResellerCart } from '@/contexts/ResellerCartContext';
import { BarChart3, Bell, BookOpen, LifeBuoy, Boxes, ChevronDown, CircleUserRound, ClipboardList, Clock, CreditCard, FileImage, Key, LayoutDashboard, Loader2, LogOut, Menu, PlusCircle, ScrollText, ShieldCheck, Store, Truck, Wallet, X, XCircle } from 'lucide-react';
import '@fontsource/sora/600.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';

export const useMyReseller = () => {
  const { user } = useAuth();
  return useQuery({ queryKey: ['my-reseller', user?.id], enabled: !!user, queryFn: async () => { const { data, error } = await (supabase as any).from('resellers').select('*').eq('user_id', user?.id).maybeSingle(); if (error) throw error; return data; } });
};

const navigation: Array<{ id: ResellerSection; label: string; short?: string; icon: any; mobile?: boolean; tone: string; group: string }> = [
  { id: 'overview', label: 'Home', icon: LayoutDashboard, mobile: true, tone: 'text-[hsl(24_90%_58%)]', group: 'Overview' },
  { id: 'products', label: 'Products', icon: Boxes, mobile: true, tone: 'text-[hsl(32_92%_55%)]', group: 'Sell' },
  { id: 'new-order', label: 'New order', icon: PlusCircle, mobile: true, tone: 'text-[hsl(160_65%_48%)]', group: 'Sell' },
  { id: 'orders', label: 'Orders', icon: ClipboardList, mobile: true, tone: 'text-[hsl(205_90%_60%)]', group: 'Sell' },
  { id: 'landing-pages', label: 'Landing pages', icon: FileImage, tone: 'text-[hsl(340_75%_58%)]', group: 'Sell' },
  { id: 'wallet', label: 'Balance & top up', short: 'Balance', icon: Wallet, mobile: true, tone: 'text-[hsl(215_85%_62%)]', group: 'Money' },
  { id: 'reports', label: 'Reports', icon: BarChart3, tone: 'text-[hsl(45_95%_55%)]', group: 'Grow' },
  { id: 'fraud-checker', label: 'Fraud checker', icon: ShieldCheck, tone: 'text-[hsl(190_80%_50%)]', group: 'Grow' },
  { id: 'subscription', label: 'Plan & billing', icon: CreditCard, tone: 'text-[hsl(24_90%_58%)]', group: 'Setup' },
  { id: 'courier', label: 'Courier setup', icon: Truck, tone: 'text-[hsl(28_90%_60%)]', group: 'Setup' },
  { id: 'store-settings', label: 'Store & branding', icon: Store, tone: 'text-[hsl(280_60%_68%)]', group: 'Setup' },
  { id: 'api-access', label: 'API access', icon: Key, tone: 'text-[hsl(215_25%_65%)]', group: 'Setup' },
  { id: 'rules', label: 'Rules & policies', icon: ScrollText, tone: 'text-[hsl(0_80%_70%)]', group: 'Help' },
  { id: 'tutorials', label: 'Tutorials', icon: BookOpen, tone: 'text-sidebar-primary', group: 'Help' },
  { id: 'support', label: 'Support', icon: LifeBuoy, tone: 'text-[hsl(150_60%_45%)]', group: 'Help' },
  { id: 'account', label: 'Account', icon: CircleUserRound, tone: 'text-[hsl(280_60%_65%)]', group: 'Help' },
];
const NAV_GROUPS = Array.from(new Set(navigation.map((n) => n.group)));

const ResellerDashboard = () => (
  <ResellerCartProvider>
    <ResellerDashboardInner />
  </ResellerCartProvider>
);

const ResellerDashboardInner = () => {
  const { user, isLoading, signOut } = useAuth();
  const cart = useResellerCart();
  const qc = useQueryClient();
  const { data: reseller, isLoading: rLoading } = useMyReseller();
  const [params, setParams] = useSearchParams();
  const requested = params.get('section') as ResellerSection | null;
  const section = navigation.some((item) => item.id === requested) ? requested as ResellerSection : 'overview';
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!user || rLoading || reseller) return;
    const raw = localStorage.getItem('reseller_pending_application');
    if (!raw) return;
    const f = JSON.parse(raw);
    (supabase as any).from('resellers').insert({ user_id: user.id, full_name: f.full_name, phone: f.phone, email: user.email, business_name: f.business_name, page_url: f.page_url || null, address: f.address || null, nid_number: f.nid_number || null }).then(({ error }: any) => { if (!error) { localStorage.removeItem('reseller_pending_application'); qc.invalidateQueries({ queryKey: ['my-reseller'] }); } });
  }, [user, rLoading, reseller, qc]);

  const unverified = hasUnverifiedContacts(reseller);
  const setSection = (id: ResellerSection) => { setParams(id === 'overview' ? {} : { section: id }); setSidebarOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  if (isLoading || rLoading) return <div className="flex min-h-screen items-center justify-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (!user) return <Navigate to="/reseller/login" replace />;
  if (!reseller) return <Navigate to="/reseller/register" replace />;
  if (reseller.status !== 'approved') return <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4"><div className="w-full max-w-lg border bg-card p-8 text-center shadow-sm"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">{reseller.status === 'pending' ? <Clock /> : <XCircle />}</div><h1 className="text-2xl font-semibold">{reseller.status === 'pending' ? 'Application under review' : reseller.status === 'rejected' ? 'Application not approved' : 'Account suspended'}</h1><p className="mt-2 text-muted-foreground">{reseller.status === 'pending' ? 'Our team will review your application and contact you soon.' : 'Please contact support for details.'}</p>{reseller.admin_note && <p className="mt-3 text-sm">Note: {reseller.admin_note}</p>}<Button variant="outline" className="mt-6" onClick={signOut}>Sign out</Button></div></div>;

  const content = section === 'rules' ? <ResellerRules /> : section === 'courier' ? <ResellerCourierSetup /> : section === 'tutorials' ? <ResellerTutorials /> : section === 'support' ? <ResellerSupport /> : section === 'overview' ? <ResellerOverview go={setSection} /> : section === 'products' ? <ResellerCatalog onCheckout={() => setSection('new-order')} /> : section === 'new-order' ? <ResellerNewOrder /> : section === 'orders' ? <ResellerOrders /> : section === 'wallet' ? <ResellerWallet reseller={reseller} go={setSection} /> : section === 'subscription' ? <ResellerSubscription go={setSection} /> : section === 'store-settings' ? <ResellerStoreSettings reseller={reseller} /> : section === 'landing-pages' ? <LandingPageList isAdmin={false} /> : section === 'reports' ? <ResellerReports reseller={reseller} /> : section === 'fraud-checker' ? <ResellerFraudChecker /> : section === 'api-access' ? <ResellerApiAccess /> : <ResellerAccount reseller={reseller} />;

  return <div className="reseller-workspace min-h-screen bg-muted/30 md:grid md:grid-cols-[250px_1fr]">
    {sidebarOpen && <Button aria-label="Close navigation" variant="ghost" className="fixed inset-0 z-40 h-auto w-auto rounded-none bg-foreground/30 p-0 hover:bg-foreground/30 md:hidden" onClick={() => setSidebarOpen(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-[270px] flex-col bg-sidebar text-sidebar-foreground shadow-xl transition-transform md:sticky md:top-0 md:h-screen md:w-auto md:translate-x-0 md:shadow-none ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-5"><Button variant="ghost" className="h-auto min-w-0 justify-start gap-3 p-0 hover:bg-transparent" onClick={() => setSection('overview')}><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground"><Store className="h-5 w-5" /></span><span className="min-w-0 text-left"><strong className="block truncate text-sm">{reseller.business_name}</strong><span className="text-xs text-sidebar-foreground/60">Reseller workspace</span></span></Button><Button size="icon" variant="ghost" className="md:hidden" onClick={() => setSidebarOpen(false)}><X className="h-5 w-5" /></Button></div>
      <nav aria-label="Reseller menu" className="flex-1 space-y-0.5 overflow-y-auto p-3">{NAV_GROUPS.map((g) => <div key={g}><p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/50">{g}</p>{navigation.filter((n) => n.group === g).map(({ id, label, icon: Icon, tone }) => <Button key={id} variant="ghost" className={`w-full justify-start gap-3 rounded-xl ${section === id ? 'bg-sidebar-primary text-sidebar-primary-foreground shadow-md' : 'text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground'}`} onClick={() => setSection(id)}><Icon className={`h-4 w-4 ${section === id ? 'text-sidebar-primary-foreground' : tone}`} />{label}{id === 'new-order' && cart.count > 0 && <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{cart.count}</span>}</Button>)}</div>)}</nav>
      <div className="border-t border-sidebar-border p-4"><div className="flex items-center gap-3"><ProfileAvatar reseller={reseller} userId={user.id} /><div className="min-w-0"><p className="truncate text-sm font-medium">{reseller.full_name}</p><p className="truncate text-xs text-sidebar-foreground/60">{reseller.email}</p></div></div></div>
    </aside>
    <div className="min-w-0">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b bg-background/95 px-4 backdrop-blur md:px-6"><div className="flex items-center gap-3"><Button size="icon" variant="ghost" className="md:hidden" onClick={() => setSidebarOpen(true)}><Menu className="h-5 w-5" /></Button><div><p className="text-xs text-muted-foreground">Reseller</p><h1 className="text-base font-semibold">{navigation.find((item) => item.id === section)?.label}</h1></div></div><div className="flex items-center gap-2"><PushOptIn label="Enable order notifications" iconOnly /><Button size="icon" variant="ghost" onClick={() => setSection('overview')}><Bell className="h-5 w-5" /></Button><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className="h-10 gap-2 px-2"><ProfileAvatar reseller={reseller} userId={user.id} small /><span className="hidden max-w-[130px] truncate text-sm sm:block">{reseller.full_name}</span><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-64"><DropdownMenuLabel><p>{reseller.business_name}</p><p className="font-normal text-muted-foreground">{reseller.email}</p><p className={`mt-1 text-xs ${unverified ? 'text-destructive' : 'text-primary'}`}>{unverified ? 'Contacts unverified' : 'Contacts verified'}</p></DropdownMenuLabel><DropdownMenuSeparator /><DropdownMenuItem onClick={() => setSection('account')}><CircleUserRound className="mr-2 h-4 w-4" />Edit profile & security</DropdownMenuItem><DropdownMenuItem onClick={signOut}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div></header>
      <main className="mx-auto max-w-[1500px] p-4 pb-24 md:p-6 md:pb-8">{section !== 'rules' && <RulesBanner onOpen={() => setSection('rules')} />}{content}</main>
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden">{navigation.filter((item) => item.mobile).map(({ id, label, short, icon: Icon, tone }) => <Button key={id} variant="ghost" onClick={() => setSection(id)} className={`relative flex h-16 rounded-none flex-col items-center justify-center gap-1 p-0 text-[10px] ${section === id ? 'text-primary' : 'text-muted-foreground'}`}><span className={`relative flex h-8 w-12 items-center justify-center rounded-full ${section === id ? 'bg-primary/15' : ''}`}><Icon className={`h-5 w-5 ${section === id ? 'text-primary' : tone}`} />{id === 'new-order' && cart.count > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">{cart.count}</span>}</span><span>{short ?? label}</span></Button>)}</nav>
    </div>
  </div>;
};

const ProfileAvatar = ({ reseller, userId, small = false }: { reseller: any; userId: string; small?: boolean }) => {
  const [url, setUrl] = useState('');
  useEffect(() => { if (!reseller.avatar_url) return; supabase.storage.from('reseller-avatars').createSignedUrl(reseller.avatar_url, 3600).then(({ data }) => setUrl(data?.signedUrl || '')); }, [reseller.avatar_url, userId]);
  return <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 font-semibold text-primary ring-2 ring-primary/40 ${small ? 'h-8 w-8 text-xs' : 'h-10 w-10 text-sm'}`}>{url ? <img src={url} alt="" className="h-full w-full object-cover" /> : reseller.full_name?.slice(0, 1)?.toUpperCase()}</span>;
};

export default ResellerDashboard;