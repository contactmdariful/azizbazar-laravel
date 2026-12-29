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
import ResellerWebsiteOrders from '@/components/reseller/ResellerWebsiteOrders';
import ResellerTutorials from '@/components/reseller/ResellerTutorials';
import ResellerSupport from '@/components/reseller/ResellerSupport';
import ResellerCourierSetup from '@/components/reseller/ResellerCourierSetup';
import ResellerRules, { RulesBanner } from '@/components/reseller/ResellerRules';
import { LandingPageList } from '@/components/landing-pages/LandingPageList';
import { AppDownloadPrompt } from '@/components/reseller/mobileApp';
import PushOptIn from '@/components/common/PushOptIn';
import { ResellerSection, hasUnverifiedContacts } from '@/components/reseller/reseller-utils';
import { ResellerCartProvider, useResellerCart } from '@/contexts/ResellerCartContext';
import { Globe, BarChart3, Bell, BookOpen, LifeBuoy, Boxes, ChevronDown, CircleUserRound, ClipboardList, Clock, CreditCard, FileImage, Key, LayoutDashboard, Loader2, LogOut, Menu, PlusCircle, ScrollText, ShieldCheck, Store, Truck, Wallet, X, XCircle } from 'lucide-react';
import '@fontsource/plus-jakarta-sans/400.css';
import '@fontsource/plus-jakarta-sans/600.css';
import '@fontsource/plus-jakarta-sans/700.css';
import '@fontsource/plus-jakarta-sans/800.css';
import '@fontsource/sora/600.css';
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';

export const useMyReseller = () => {
  const { user } = useAuth();
  return useQuery({ queryKey: ['my-reseller', user?.id], enabled: !!user, queryFn: async () => { const { data, error } = await (supabase as any).from('resellers').select('*').eq('user_id', user?.id).maybeSingle(); if (error) throw error; return data; } });
};

const navigation: Array<{ id: ResellerSection; label: string; short?: string; icon: any; mobile?: boolean; tone: SideTone; group: string }> = [
  { id: 'overview', label: 'Home', icon: LayoutDashboard, mobile: true, tone: 'orange', group: 'Overview' },
  { id: 'products', label: 'Products', icon: Boxes, mobile: true, tone: 'amber', group: 'Sell' },
  { id: 'new-order', label: 'New order', icon: PlusCircle, mobile: true, tone: 'green', group: 'Sell' },
  { id: 'orders', label: 'Orders', icon: ClipboardList, mobile: true, tone: 'blue', group: 'Sell' },
  { id: 'website-orders', label: 'Website orders', icon: Globe, tone: 'violet', group: 'Sell' },
  { id: 'landing-pages', label: 'Landing pages', icon: FileImage, tone: 'pink', group: 'Sell' },
  { id: 'wallet', label: 'Balance & top up', short: 'Balance', icon: Wallet, mobile: true, tone: 'sky', group: 'Money' },
  { id: 'reports', label: 'Reports', icon: BarChart3, tone: 'amber', group: 'Grow' },
  { id: 'fraud-checker', label: 'Fraud checker', icon: ShieldCheck, tone: 'teal', group: 'Grow' },
  { id: 'subscription', label: 'Plan & billing', icon: CreditCard, tone: 'violet', group: 'Setup' },
  { id: 'courier', label: 'Courier setup', icon: Truck, tone: 'orange', group: 'Setup' },
  { id: 'store-settings', label: 'Store & branding', icon: Store, tone: 'violet', group: 'Setup' },
  { id: 'api-access', label: 'API & integrations', icon: Key, tone: 'slate', group: 'Setup' },
  { id: 'rules', label: 'Rules & policies', icon: ScrollText, tone: 'red', group: 'Help' },
  { id: 'tutorials', label: 'Tutorials', icon: BookOpen, tone: 'indigo', group: 'Help' },
  { id: 'support', label: 'Support', icon: LifeBuoy, tone: 'green', group: 'Help' },
  { id: 'account', label: 'Account', icon: CircleUserRound, tone: 'pink', group: 'Help' },
];
const NAV_GROUPS = Array.from(new Set(navigation.map((n) => n.group)));
type SideTone = 'orange' | 'amber' | 'green' | 'blue' | 'pink' | 'sky' | 'teal' | 'violet' | 'slate' | 'red' | 'indigo';
/** Icon tiles on the dark sidebar: tinted square + bright icon. */
const SIDE_TILE: Record<SideTone, string> = {
  orange: 'bg-orange-500/20 text-orange-300', amber: 'bg-amber-400/20 text-amber-300', green: 'bg-emerald-500/20 text-emerald-300', blue: 'bg-blue-500/20 text-blue-300',
  pink: 'bg-pink-500/20 text-pink-300', sky: 'bg-sky-500/20 text-sky-300', teal: 'bg-teal-500/20 text-teal-300', violet: 'bg-violet-500/20 text-violet-300',
  slate: 'bg-slate-400/20 text-slate-300', red: 'bg-red-500/20 text-red-300', indigo: 'bg-indigo-500/20 text-indigo-300',
};
/** Store logo in the sidebar, or the first letter of the business name when there is none (or it fails to load). */
const StoreMark = ({ logo, name }: { logo?: string | null; name?: string | null }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logo]);
  if (logo && !failed) return <img src={logo} alt="" onError={() => setFailed(true)} className="h-10 w-10 shrink-0 rounded-xl bg-white object-cover" />;
  return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-500 text-lg font-extrabold text-[#0B1120]">{(name || 'R').slice(0, 1).toUpperCase()}</span>;
};

const MOBILE_TABS: ResellerSection[] = ['overview', 'products', 'new-order', 'orders', 'wallet'];

const ResellerDashboard = () => (
  <ResellerCartProvider>
    <ResellerDashboardInner />
  </ResellerCartProvider>
);

const ResellerDashboardInner = () => {
  // Lets index.css style this panel's popups on phones.
  useEffect(() => { document.body.classList.add('reseller-area'); return () => document.body.classList.remove('reseller-area'); }, []);
  const { user, isLoading, signOut } = useAuth();
  const cart = useResellerCart();
  const qc = useQueryClient();
  const { data: reseller, isLoading: rLoading, error: rError, refetch: rRefetch } = useMyReseller();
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
  // A failed lookup (busy server / network) is not "no reseller account": offer a retry instead of the sign-up page.
  if (rError && !reseller) return <div role="alert" className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background p-6 text-center"><h2 className="text-xl font-semibold">Could not load your account</h2><p className="max-w-sm text-sm text-muted-foreground">{(rError as Error).message}</p><Button onClick={() => void rRefetch()}>Try again</Button></div>;
  if (!reseller) return <Navigate to="/reseller/register" replace />;
  if (reseller.status !== 'approved') return <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4"><div className="w-full max-w-lg border bg-card p-8 text-center shadow-sm"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">{reseller.status === 'pending' ? <Clock /> : <XCircle />}</div><h1 className="text-2xl font-semibold">{reseller.status === 'pending' ? 'Application under review' : reseller.status === 'rejected' ? 'Application not approved' : 'Account suspended'}</h1><p className="mt-2 text-muted-foreground">{reseller.status === 'pending' ? 'Our team will review your application and contact you soon.' : 'Please contact support for details.'}</p>{reseller.admin_note && <p className="mt-3 text-sm">Note: {reseller.admin_note}</p>}<Button variant="outline" className="mt-6" onClick={signOut}>Sign out</Button></div></div>;

  const content = section === 'rules' ? <ResellerRules /> : section === 'courier' ? <ResellerCourierSetup /> : section === 'tutorials' ? <ResellerTutorials /> : section === 'support' ? <ResellerSupport /> : section === 'overview' ? <ResellerOverview go={setSection} /> : section === 'products' ? <ResellerCatalog onCheckout={() => setSection('new-order')} /> : section === 'new-order' ? <ResellerNewOrder /> : section === 'orders' ? <ResellerOrders go={setSection} /> : section === 'wallet' ? <ResellerWallet reseller={reseller} go={setSection} /> : section === 'subscription' ? <ResellerSubscription go={setSection} /> : section === 'store-settings' ? <ResellerStoreSettings reseller={reseller} /> : section === 'landing-pages' ? <LandingPageList isAdmin={false} /> : section === 'reports' ? <ResellerReports reseller={reseller} /> : section === 'fraud-checker' ? <ResellerFraudChecker /> : section === 'api-access' ? <ResellerApiAccess go={setSection} /> : section === 'website-orders' ? <ResellerWebsiteOrders go={setSection} /> : <ResellerAccount reseller={reseller} />;

  return <div className="reseller-workspace min-h-screen bg-[#F4F6FB] text-slate-900 md:grid md:grid-cols-[256px_1fr]">
    {sidebarOpen && <Button aria-label="Close navigation" variant="ghost" className="fixed inset-0 z-40 h-auto w-auto rounded-none bg-foreground/30 p-0 hover:bg-foreground/30 md:hidden" onClick={() => setSidebarOpen(false)} />}
    <aside className={`fixed inset-y-0 left-0 z-50 flex w-[270px] flex-col bg-[#0B1120] text-slate-200 shadow-xl transition-transform md:sticky md:top-0 md:h-screen md:w-auto md:translate-x-0 md:shadow-none ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
      <div className="flex h-[72px] items-center justify-between px-5"><Button variant="ghost" className="h-auto min-w-0 justify-start gap-3 p-0 hover:bg-transparent" onClick={() => setSection('overview')}><StoreMark logo={reseller.store_logo_url} name={reseller.business_name || reseller.full_name} /><span className="min-w-0 text-left"><strong className="block truncate text-sm text-white">{reseller.business_name}</strong><span className="text-xs font-semibold text-orange-300">Reseller workspace</span></span></Button><Button size="icon" variant="ghost" aria-label="Close menu" className="text-slate-300 hover:bg-white/10 hover:text-white md:hidden" onClick={() => setSidebarOpen(false)}><X className="h-5 w-5" /></Button></div>
      <nav aria-label="Reseller menu" className="flex-1 overflow-y-auto px-3 pb-4">{NAV_GROUPS.map((g) => <div key={g}><p className="px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{g}</p>{navigation.filter((n) => n.group === g).map(({ id, label, icon: Icon, tone }) => <button type="button" key={id} aria-current={section === id ? 'page' : undefined} className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left text-sm transition ${section === id ? 'bg-white/10 font-bold text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`} onClick={() => setSection(id)}><span aria-hidden="true" className={`flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[9px] ${section === id ? 'bg-orange-500 text-[#0B1120]' : SIDE_TILE[tone]}`}><Icon className="h-4 w-4" strokeWidth={2.2} /></span><span className="flex-1">{label}</span>{id === 'new-order' && cart.count > 0 && <span className="rounded-full bg-orange-500 px-2 py-px text-[11px] font-bold text-[#0B1120]">{cart.count}</span>}</button>)}</div>)}</nav>
      <div className="border-t border-white/10 p-4"><div className="flex items-center gap-3"><ProfileAvatar reseller={reseller} userId={user.id} /><div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{reseller.full_name}</p><p className="truncate text-xs text-slate-400">{reseller.email}</p></div></div></div>
    </aside>
    <div className="min-w-0">
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#E8EAF0] bg-[#F4F6FB]/95 px-4 backdrop-blur md:px-6"><div className="flex items-center gap-3"><Button size="icon" variant="ghost" className="md:hidden" onClick={() => setSidebarOpen(true)}><Menu className="h-5 w-5" /></Button><div><p className="text-xs font-semibold text-slate-500">Reseller</p><h1 className="text-base font-extrabold">{navigation.find((item) => item.id === section)?.label}</h1></div></div><div className="flex items-center gap-2"><PushOptIn label="Enable order notifications" iconOnly /><Button size="icon" variant="ghost" onClick={() => setSection('overview')}><Bell className="h-5 w-5" /></Button><DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" className="h-10 gap-2 px-2"><ProfileAvatar reseller={reseller} userId={user.id} small /><span className="hidden max-w-[130px] truncate text-sm sm:block">{reseller.full_name}</span><ChevronDown className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end" className="w-64"><DropdownMenuLabel><p>{reseller.business_name}</p><p className="font-normal text-muted-foreground">{reseller.email}</p><p className={`mt-1 text-xs ${unverified ? 'text-destructive' : 'text-primary'}`}>{unverified ? 'Contacts unverified' : 'Contacts verified'}</p></DropdownMenuLabel><DropdownMenuSeparator /><DropdownMenuItem onClick={() => setSection('account')}><CircleUserRound className="mr-2 h-4 w-4" />Edit profile & security</DropdownMenuItem><DropdownMenuItem onClick={signOut}><LogOut className="mr-2 h-4 w-4" />Sign out</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div></header>
      <main className="mx-auto max-w-[1500px] p-4 pb-32 md:p-7 md:pb-10">{section !== 'rules' && <RulesBanner onOpen={() => setSection('rules')} />}{content}</main>
      <AppDownloadPrompt />
      <nav aria-label="Main" className="fixed inset-x-2.5 bottom-3 z-30 grid grid-cols-5 items-end rounded-3xl bg-white px-1 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 shadow-[0_10px_30px_rgba(15,23,42,0.15)] md:hidden">{MOBILE_TABS.map((id) => { const n = navigation.find((x) => x.id === id)!; const Icon = n.icon; const on = section === id; if (id === 'new-order') return <button type="button" key={id} aria-label="New order" aria-current={on ? 'page' : undefined} onClick={() => setSection(id)} className="flex flex-col items-center gap-1 text-[11px] font-bold text-slate-900"><span aria-hidden="true" className="relative -mt-8 flex h-14 w-14 items-center justify-center rounded-[20px] bg-orange-500 text-[#0B1120] shadow-[0_8px_18px_rgba(249,115,22,0.45)]"><PlusCircle className="h-7 w-7" strokeWidth={2.3} />{cart.count > 0 && <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0B1120] px-1 text-[10px] font-bold text-white">{cart.count}</span>}</span>New order</button>; return <button type="button" key={id} aria-current={on ? 'page' : undefined} onClick={() => setSection(id)} className={`flex min-h-12 flex-col items-center justify-end gap-1 text-[11px] font-semibold ${on ? 'text-orange-700' : 'text-slate-500'}`}><Icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.5 : 2} aria-hidden="true" />{n.short ?? n.label}</button>; })}</nav>
    </div>
  </div>;
};

const ProfileAvatar = ({ reseller, userId, small = false }: { reseller: any; userId: string; small?: boolean }) => {
  const [url, setUrl] = useState('');
  useEffect(() => { if (!reseller.avatar_url) return; supabase.storage.from('reseller-avatars').createSignedUrl(reseller.avatar_url, 3600).then(({ data }) => setUrl(data?.signedUrl || '')); }, [reseller.avatar_url, userId]);
  return <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15 font-semibold text-primary ring-2 ring-primary/40 ${small ? 'h-8 w-8 text-xs' : 'h-10 w-10 text-sm'}`}>{url ? <img src={url} alt="" className="h-full w-full object-cover" /> : reseller.full_name?.slice(0, 1)?.toUpperCase()}</span>;
};

export default ResellerDashboard;