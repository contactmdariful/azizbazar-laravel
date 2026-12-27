import OrdersViewRedirect from "./components/admin/OrdersViewRedirect";
import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { createAppQueryClient } from "./lib/liveData";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { shopPersister, SHOP_CACHE_BUSTER, PERSISTED_KEYS } from "@/lib/shopCache";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { CartProvider } from "@/contexts/CartContext";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import DynamicFavicon from "@/components/common/DynamicFavicon";
import ScrollToTop from "@/components/common/ScrollToTop";
import StoreTracking from "@/components/common/StoreTracking";

// Eagerly load the homepage for best FCP
import Index from "./pages/Index";

// Helper: retry dynamic import; if the chunk no longer exists (new deploy),
// reload once so the browser fetches the latest file names.
const RELOAD_KEY = "chunk-reload-at";
const lazyRetry = (fn: () => Promise<any>) =>
  lazy(() =>
    fn()
      .catch(() => new Promise<any>((resolve, reject) => {
        setTimeout(() => fn().then(resolve, reject), 1000);
      }))
      .then((mod) => {
        sessionStorage.removeItem(RELOAD_KEY);
        return mod;
      })
      .catch((error) => {
        const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
        if (Date.now() - last > 10000) {
          sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
          window.location.reload();
          return new Promise<any>(() => {});
        }
        throw error;
      })
  );

if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last > 10000) {
      event.preventDefault();
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
      window.location.reload();
    }
  });
}

// Lazy load all other pages
// Product and shop pages stay in their own files; index.html starts downloading the one
// for the landing URL in parallel with the main bundle (see the route-preload Vite plugin).
const Shop = lazyRetry(() => import("./pages/Shop"));
const ProductDetail = lazyRetry(() => import("./pages/ProductDetail"));

// Checkout popup is needed on the first order tap; fetch it once the page has loaded.
if (typeof window !== "undefined") {
  window.addEventListener("load", () => {
    setTimeout(() => { void import("@/components/checkout/CheckoutModal").catch(() => undefined); }, 1500);
  }, { once: true });
}
const Cart = lazyRetry(() => import("./pages/Cart"));
const Checkout = lazyRetry(() => import("./pages/Checkout"));
const TrackOrder = lazyRetry(() => import("./pages/TrackOrder"));
const CustomerDashboard = lazyRetry(() => import("./pages/CustomerDashboard"));
const CustomerLogin = lazyRetry(() => import("./pages/CustomerLogin"));
const PaymentSuccess = lazyRetry(() => import("./pages/PaymentSuccess"));
const PaymentCancel = lazyRetry(() => import("./pages/PaymentCancel"));
const OrderSuccess = lazyRetry(() => import("./pages/OrderSuccess"));
const NotFound = lazyRetry(() => import("./pages/NotFound"));
const Page = lazyRetry(() => import("./pages/Page"));
const ContactUs = lazyRetry(() => import("./pages/ContactUs"));
const AboutUs = lazyRetry(() => import("./pages/AboutUs"));
const Install = lazyRetry(() => import("./pages/Install"));

// Lazy load all admin pages
const AdminLogin = lazyRetry(() => import("./pages/admin/Login"));
const AdminResetPassword = lazyRetry(() => import("./pages/admin/ResetPassword"));
const AdminDashboard = lazyRetry(() => import("./pages/admin/Dashboard"));
const AdminProducts = lazyRetry(() => import("./pages/admin/Products"));
const AdminProductEditor = lazyRetry(() => import("./pages/admin/ProductEditor"));
const AdminMetaEvents = lazyRetry(() => import("./pages/admin/MetaEvents"));
const AdminOrderDetail = lazyRetry(() => import("./pages/admin/OrderDetailPage"));
const AdminOrders = lazyRetry(() => import("./pages/admin/Orders"));
const AdminCustomers = lazyRetry(() => import("./pages/admin/Customers"));
const AdminBanners = lazyRetry(() => import("./pages/admin/Banners"));
const AdminPurchaseNotifications = lazyRetry(() => import("./pages/admin/PurchaseNotifications"));
const AdminPushNotifications = lazyRetry(() => import("./pages/admin/PushNotifications"));
const AdminLandingPages = lazyRetry(() => import("./pages/admin/LandingPages"));
const AdminLandingTemplates = lazyRetry(() => import("./pages/admin/LandingTemplates"));
const AdminLandingPerformance = lazyRetry(() => import("./pages/admin/LandingPerformance"));
const AdminLandingAiSettings = lazyRetry(() => import("./pages/admin/LandingAiSettings"));
const AdminCoupons = lazyRetry(() => import("./pages/admin/Coupons"));
const LandingPagePublic = lazyRetry(() => import("./pages/LandingPagePublic"));
const AdminCategories = lazyRetry(() => import("./pages/admin/Categories"));
const AdminBrands = lazyRetry(() => import("./pages/admin/Brands"));
const AdminSettings = lazyRetry(() => import("./pages/admin/Settings"));
const AdminInventory = lazyRetry(() => import("./pages/admin/Inventory"));
const AdminMenus = lazyRetry(() => import("./pages/admin/Menus"));
const AdminReviews = lazyRetry(() => import("./pages/admin/Reviews"));
const AdminContentManager = lazyRetry(() => import("./pages/admin/ContentManager"));
const AdminStaticPages = lazyRetry(() => import("./pages/admin/StaticPages"));
const AdminAccounting = lazyRetry(() => import("./pages/admin/Accounting"));
const AdminIncome = lazyRetry(() => import("./pages/admin/Income"));
const AdminExpenses = lazyRetry(() => import("./pages/admin/Expenses"));
const AdminReports = lazyRetry(() => import("./pages/admin/Reports"));
const AdminTeamManagement = lazyRetry(() => import("./pages/admin/TeamManagement"));
const AdminMyProfile = lazyRetry(() => import("./pages/admin/MyProfile"));
const AdminRolesPermissions = lazyRetry(() => import("./pages/admin/RolesPermissions"));
const AdminActivityLog = lazyRetry(() => import("./pages/admin/ActivityLog"));
const AdminResellers = lazyRetry(() => import("./pages/admin/Resellers"));
const AdminResellerManagement = lazyRetry(() => import("./pages/admin/ResellerManagement"));
const AdminResellerProfile = lazyRetry(() => import("./pages/admin/ResellerProfile"));
const AdminResellerSupport = lazyRetry(() => import("./pages/admin/ResellerSupport"));
const AdminResellerReport = lazyRetry(() => import("./pages/admin/ResellerReport"));
const AdminEmailSettings = lazyRetry(() => import("./pages/admin/EmailSettings"));
const ResellerRegister = lazyRetry(() => import("./pages/reseller/ResellerRegister"));
const ResellerLogin = lazyRetry(() => import("./pages/reseller/ResellerLogin"));
const DeveloperDocs = lazyRetry(() => import("./pages/DeveloperDocs"));
const ResellerResetPassword = lazyRetry(() => import("./pages/reseller/ResellerResetPassword"));
const ResellerDashboard = lazyRetry(() => import("./pages/reseller/ResellerDashboard"));
const ProtectedRoute = lazyRetry(() => import("./components/admin/ProtectedRoute"));

// Every save refreshes what is on screen (see lib/liveData.ts) so changes show without a reload.
const queryClient = createAppQueryClient();

// Public storefront data remembered in the browser so repeat visits render instantly
const persistOptions = {
  persister: shopPersister,
  maxAge: 24 * 60 * 60 * 1000,
  buster: SHOP_CACHE_BUSTER,
  dehydrateOptions: {
    shouldDehydrateQuery: (q: { queryKey: readonly unknown[]; state: { status: string } }) =>
      q.state.status === "success" && PERSISTED_KEYS.has(String(q.queryKey[0])),
  },
};

// While a less-visited page's code downloads, show a page-shaped placeholder (no "Loading…" text)
const PageLoader = () => (
  <div className="min-h-screen bg-background" role="status" aria-label="Loading">
    <div className="h-1 w-full overflow-hidden bg-primary/15">
      <div className="h-full w-1/3 animate-pulse bg-primary" />
    </div>
    <div className="h-16 border-b border-border bg-card md:h-[104px]" />
    <div className="container mx-auto grid gap-6 px-4 py-6 md:grid-cols-2">
      <div className="aspect-square animate-pulse rounded-xl bg-muted" />
      <div className="space-y-3">
        <div className="h-7 w-4/5 animate-pulse rounded bg-muted" />
        <div className="h-7 w-2/5 animate-pulse rounded bg-muted" />
        <div className="h-12 w-full animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  </div>
);

const App = () => (
  <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions}>
    <AuthProvider>
      <LanguageProvider>
        <CartProvider>
          <ThemeProvider>
            <TooltipProvider>
              <DynamicFavicon />
              <Toaster />
              <Sonner />
              <BrowserRouter>
                <ScrollToTop />
                <StoreTracking />
                <Suspense fallback={<PageLoader />}>
                  <Routes>
                    {/* Storefront Routes */}
                    <Route path="/" element={<Index />} />
                    <Route path="/shop" element={<Shop />} />
                    <Route path="/product/:slug" element={<ProductDetail />} />
                    <Route path="/lp/:slug" element={<LandingPagePublic />} />
                    <Route path="/cart" element={<Cart />} />
                    <Route path="/checkout" element={<Navigate to="/cart" replace />} />
                    <Route path="/track-order" element={<TrackOrder />} />
                    <Route path="/my-orders" element={<CustomerDashboard />} />
                    <Route path="/customer/login" element={<CustomerLogin />} />
                    <Route path="/payment-success" element={<PaymentSuccess />} />
                    <Route path="/payment-cancel" element={<PaymentCancel />} />
                    <Route path="/order-success" element={<OrderSuccess />} />
                    <Route path="/page/:slug" element={<Page />} />
                    <Route path="/contact-us" element={<ContactUs />} />
                    <Route path="/about-us" element={<AboutUs />} />
                    <Route path="/about" element={<Navigate to="/about-us" replace />} />
                    {["shipping-policy","return-policy","privacy-policy","terms-conditions"].map((s) => <Route key={s} path={`/${s}`} element={<Navigate to={`/page/${s}`} replace />} />)}
                    <Route path="/contact" element={<Navigate to="/contact-us" replace />} />
                    <Route path="/install" element={<Install />} />
                    <Route path="/developers" element={<DeveloperDocs />} />
                    <Route path="/reseller/register" element={<ResellerRegister />} />
                    <Route path="/reseller/login" element={<ResellerLogin />} />
                    <Route path="/reseller/reset-password" element={<ResellerResetPassword />} />
                    <Route path="/reseller" element={<ResellerDashboard />} />
                    <Route path="/admin/resellers" element={<ProtectedRoute><AdminResellers /></ProtectedRoute>} />
                    <Route path="/admin/resellers/support" element={<ProtectedRoute><AdminResellerSupport /></ProtectedRoute>} />
                    <Route path="/admin/resellers/report" element={<ProtectedRoute><AdminResellerReport /></ProtectedRoute>} />
                    <Route path="/admin/resellers/:id" element={<ProtectedRoute><AdminResellerProfile /></ProtectedRoute>} />
                    <Route path="/admin/resellers/settings" element={<ProtectedRoute><AdminResellerManagement section="settings" /></ProtectedRoute>} />
                    <Route path="/admin/resellers/withdrawals" element={<ProtectedRoute><AdminResellerManagement section="withdrawals" /></ProtectedRoute>} />
                    <Route path="/admin/resellers/subscriptions" element={<ProtectedRoute><AdminResellerManagement section="subscriptions" /></ProtectedRoute>} />
                    <Route path="/admin/resellers/notices" element={<ProtectedRoute><AdminResellerManagement section="notices" /></ProtectedRoute>} />
                    <Route path="/admin/resellers/tutorials" element={<ProtectedRoute><AdminResellerManagement section="tutorials" /></ProtectedRoute>} />
                    <Route path="/admin/email" element={<ProtectedRoute><AdminEmailSettings /></ProtectedRoute>} />

                    {/* Admin Routes */}
                    <Route path="/admin/login" element={<AdminLogin />} />
                    <Route path="/admin/reset-password" element={<AdminResetPassword />} />
                    <Route
                      path="/admin"
                      element={
                        <ProtectedRoute>
                          <AdminDashboard />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/products"
                      element={
                        <ProtectedRoute>
                          <AdminProducts />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/admin/orders/:id" element={<ProtectedRoute><AdminOrderDetail /></ProtectedRoute>} />
                    <Route path="/admin/meta-events" element={<ProtectedRoute><AdminMetaEvents /></ProtectedRoute>} />
                    <Route path="/admin/products/new" element={<ProtectedRoute><AdminProductEditor /></ProtectedRoute>} />
                    <Route path="/admin/products/:id/edit" element={<ProtectedRoute><AdminProductEditor /></ProtectedRoute>} />
                    <Route
                      path="/admin/orders"
                      element={
                        <ProtectedRoute>
                          <AdminOrders />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/admin/pickups" element={<OrdersViewRedirect view="pickups" />} />
                    <Route path="/admin/returns" element={<OrdersViewRedirect view="returns" />} />
                    <Route path="/admin/logistics-report" element={<OrdersViewRedirect view="reports" />} />
                    <Route
                      path="/admin/customers"
                      element={
                        <ProtectedRoute>
                          <AdminCustomers />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/admin/purchase-notifications" element={<ProtectedRoute requiredPermission="marketing.manage"><AdminPurchaseNotifications /></ProtectedRoute>} />
                    <Route path="/admin/push-notifications" element={<ProtectedRoute requiredPermission="marketing.manage"><AdminPushNotifications /></ProtectedRoute>} />
                    <Route path="/admin/landing-pages" element={<ProtectedRoute requiredPermission="marketing.manage"><AdminLandingPages /></ProtectedRoute>} />
                    <Route path="/admin/landing-pages/templates" element={<ProtectedRoute requiredPermission="marketing.manage"><AdminLandingTemplates /></ProtectedRoute>} />
                    <Route path="/admin/landing-pages/performance" element={<ProtectedRoute requiredPermission="marketing.manage"><AdminLandingPerformance /></ProtectedRoute>} />
                    <Route path="/admin/landing-pages/ai-settings" element={<ProtectedRoute requiredPermission="marketing.manage"><AdminLandingAiSettings /></ProtectedRoute>} />
                    <Route path="/admin/coupons" element={<ProtectedRoute requiredPermission="marketing.manage"><AdminCoupons /></ProtectedRoute>} />
                    <Route
                      path="/admin/banners"
                      element={
                        <ProtectedRoute>
                          <AdminBanners />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/categories"
                      element={
                        <ProtectedRoute>
                          <AdminCategories />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/brands"
                      element={
                        <ProtectedRoute>
                          <AdminBrands />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/settings"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminSettings />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="/admin/profile" element={<Navigate to="/admin/my-profile" replace />} />
                    <Route path="/admin/landing-pages/settings" element={<Navigate to="/admin/landing-pages/ai-settings" replace />} />
                    <Route path="/admin/couriers" element={<Navigate to="/admin/settings?tab=couriers" replace />} />
                    <Route path="/admin/webhook-logs" element={<Navigate to="/admin/settings?tab=webhook-logs" replace />} />
                    <Route path="/admin/sms-logs" element={<Navigate to="/admin/settings?tab=sms-logs" replace />} />
                    <Route
                      path="/admin/inventory"
                      element={
                        <ProtectedRoute>
                          <AdminInventory />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/menus"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminMenus />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/reviews"
                      element={
                        <ProtectedRoute>
                          <AdminReviews />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/content"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminContentManager />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/pages"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminStaticPages />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/accounting"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminAccounting />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/income"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminIncome />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/expenses"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminExpenses />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/reports"
                      element={
                        <ProtectedRoute requireAdmin>
                          <AdminReports />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/my-profile"
                      element={
                        <ProtectedRoute>
                          <AdminMyProfile />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/team"
                      element={
                        <ProtectedRoute requiredPermission="team.manage">
                          <AdminTeamManagement />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/roles"
                      element={
                        <ProtectedRoute requiredPermission="team.manage">
                          <AdminRolesPermissions />
                        </ProtectedRoute>
                      }
                    />
                    <Route
                      path="/admin/activity-log"
                      element={
                        <ProtectedRoute requiredPermission="activity_log.view">
                          <AdminActivityLog />
                        </ProtectedRoute>
                      }
                    />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              </BrowserRouter>
            </TooltipProvider>
          </ThemeProvider>
        </CartProvider>
      </LanguageProvider>
    </AuthProvider>
  </PersistQueryClientProvider>
);

export default App;
