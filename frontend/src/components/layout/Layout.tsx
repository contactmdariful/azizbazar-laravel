import { ReactNode, useCallback, lazy, Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Header from './Header';
import Footer from './Footer';
import MobileBottomNav from './MobileBottomNav';
import PullToRefresh from '@/components/common/PullToRefresh';
import WhatsAppFloatingButton from '@/components/common/WhatsAppFloatingButton';
import ScrollToTopButton from '@/components/common/ScrollToTopButton';
import AdvertisingConsent from '@/components/common/AdvertisingConsent';
import PushOptIn from '@/components/common/PushOptIn';

const PurchaseNotification = lazy(() => import('@/components/common/PurchaseNotification'));
const CheckoutModal = lazy(() => import('@/components/checkout/CheckoutModal'));
import { useMetaTracking } from '@/hooks/useMetaTracking';

interface LayoutProps {
  children: ReactNode;
  hideMobileNav?: boolean;
}

const Layout = ({ children, hideMobileNav = false }: LayoutProps) => {
  const queryClient = useQueryClient();
  useMetaTracking();

  const handleRefresh = useCallback(async () => {
    await queryClient.invalidateQueries();
    await new Promise(resolve => setTimeout(resolve, 500));
  }, [queryClient]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <PullToRefresh onRefresh={handleRefresh}>
        <main className={`min-h-[100svh] flex-1 md:pb-0 ${hideMobileNav ? 'pb-0' : 'pb-14'}`}>
          {children}
        </main>
        <Footer />
      </PullToRefresh>
      {!hideMobileNav && <MobileBottomNav />}
      <WhatsAppFloatingButton />
      <ScrollToTopButton />
      <PushOptIn label="অফার নোটিফিকেশন চালু করুন" className="fixed bottom-20 left-4 z-40 bg-background shadow-lg md:bottom-6" />
      <AdvertisingConsent />
      <Suspense fallback={null}>
        <PurchaseNotification />
      </Suspense>
      <Suspense fallback={null}>
        <CheckoutModal />
      </Suspense>
    </div>
  );
};

export default Layout;
