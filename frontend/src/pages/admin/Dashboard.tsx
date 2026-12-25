import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  ShoppingCart,
  Package,
  Users,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Truck,
  Clock,
  PackageX,
  CreditCard,
  Wallet,
  PhoneCall,
  Plus,
  FileText,
  DollarSign,
  Target,
  ArrowRight,
  Sun,
  Moon,
  Sunset,
  Bell as BellIcon,
  PackagePlus,
  Boxes,
  ChevronDown,
  ImageOff,
  RefreshCw,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import AdminLayout from '@/components/admin/AdminLayout';
import StatCard from '@/components/admin/StatCard';
import { Link } from 'react-router-dom';
import { format, subDays, startOfDay, endOfDay, eachDayOfInterval } from 'date-fns';
import { cn } from '@/lib/utils';
import { useMyProfile } from '@/hooks/useMyProfile';
import { useLifecycleCounts } from '@/components/admin/lifecycle/LifecycleSummaryCards';
import { OrderFunnelCard, type FunnelStep } from '@/components/admin/dashboard/OrderFunnelCard';

/** How often the dashboard's own queries silently refetch in the background (Zabely's Dashboard
 *  polls lightly instead of using Postgres Realtime, which overloads a small DB) -- plus the
 *  manual Refresh button next to the period selector for an immediate pull. */
const DASHBOARD_POLL_MS = 30_000;

const LOW_STOCK_THRESHOLD = 5;

const STATUS_COLORS: Record<string, string> = {
  pending: '#f59e0b',
  confirmed: '#3b82f6',
  shipped: '#8b5cf6',
  delivered: '#22c55e',
  cancelled: '#ef4444',
  returned: '#6b7280',
  abandoned: '#06b6d4',
};

const STATUS_BADGE_CLASSES: Record<string, string> = {
  pending: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  confirmed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400',
  shipped: 'bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-400',
  delivered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400',
  cancelled: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  returned: 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400',
  abandoned: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/30 dark:text-cyan-400',
};

const STATUS_LABELS: Record<string, string> = {
  pending: 'Pending',
  confirmed: 'Confirmed',
  shipped: 'Shipped',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
  abandoned: 'Incomplete',
};

const getGreeting = () => {
  const hour = new Date().getHours();
  if (hour < 12) return { text: 'Good Morning', icon: Sun };
  if (hour < 17) return { text: 'Good Afternoon', icon: Sunset };
  return { text: 'Good Evening', icon: Moon };
};

const getBanglaDate = () => {
  return format(new Date(), 'dd MMMM yyyy, EEEE');
};

const TONES: Record<string, string> = {
  amber: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200',
  cyan: 'border-cyan-300 bg-cyan-50 text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/40 dark:text-cyan-200',
  blue: 'border-blue-300 bg-blue-50 text-blue-800 dark:border-blue-800 dark:bg-blue-950/40 dark:text-blue-200',
  red: 'border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200',
  green: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
  violet: 'border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-800 dark:bg-violet-950/40 dark:text-violet-200',
};

/** One work queue: big count, short label; coloured only when something is waiting (Zabely "Needs attention" tile). */
function AttentionTile({
  label,
  icon: Icon,
  count,
  to,
  tone,
  isLoading,
}: {
  label: string;
  icon: React.ElementType;
  count?: number;
  to: string;
  tone: string;
  isLoading?: boolean;
}) {
  const active = (count || 0) > 0;
  return (
    <Link
      to={to}
      className={cn(
        'flex min-w-0 flex-col gap-0.5 rounded-lg border p-2 transition-shadow hover:shadow-sm sm:p-2.5',
        active ? TONES[tone] : 'bg-muted/30 text-muted-foreground'
      )}
    >
      <span className="flex items-center justify-between gap-1">
        {isLoading ? <Skeleton className="h-6 w-6" /> : <span className="text-lg font-bold tabular-nums sm:text-xl">{count ?? 0}</span>}
        <Icon className="h-4 w-4 shrink-0 opacity-70" />
      </span>
      <span className="truncate text-[11px] font-medium sm:text-xs">{label}</span>
    </Link>
  );
}

/** Today tile — matches Zabely's compact stat card for the day's running numbers. */
function TodayTile({
  label,
  icon: Icon,
  value,
  sub,
  loading,
  to,
}: {
  label: string;
  icon: React.ElementType;
  value: string;
  sub?: string;
  loading?: boolean;
  to?: string;
}) {
  const body = (
    <Card className="h-full transition-shadow hover:shadow-sm">
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>
          <Icon className="h-4 w-4 shrink-0 text-primary" />
        </div>
        {loading ? <Skeleton className="mt-2 h-7 w-20" /> : <p className="mt-1 truncate text-xl font-bold tabular-nums sm:text-2xl">{value}</p>}
        {sub && <p className="truncate text-[11px] text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
  return to ? <Link to={to}>{body}</Link> : body;
}

/** Small folded-report stat — matches Zabely's MiniStat inside "More reports". */
function MiniStat({ label, value, sub, to }: { label: string; value: React.ReactNode; sub?: string; to?: string }) {
  const body = (
    <div className="h-full rounded-lg border bg-muted/30 p-2">
      <div className="truncate text-[11px] text-muted-foreground">{label}</div>
      <div className="truncate text-base font-bold tabular-nums">{value}</div>
      {sub && <div className="truncate text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
  return to ? (
    <Link to={to} className="block hover:opacity-80">
      {body}
    </Link>
  ) : (
    body
  );
}

const Dashboard = () => {
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [moreOpen, setMoreOpen] = useState(() => {
    try {
      return localStorage.getItem('ab_dash_more') === '1';
    } catch {
      return false;
    }
  });
  const toggleMore = (v: boolean) => {
    setMoreOpen(v);
    try {
      localStorage.setItem('ab_dash_more', v ? '1' : '0');
    } catch {
      /* private mode */
    }
  };

  const greeting = getGreeting();
  const GreetingIcon = greeting.icon;
  const periodLabels: Record<typeof timeRange, string> = { '7d': '7 days', '30d': '30 days', '90d': '90 days' };
  const periodLabel = periodLabels[timeRange];
  const { profile } = useMyProfile();
  const queryClient = useQueryClient();
  const refreshDashboard = () => {
    void refetchOrderStats({ cancelRefetch: false });
    void queryClient.invalidateQueries({ queryKey: ['admin-recent-orders'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-today-profit'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-trend-comparison'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-revenue-trend'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-top-products'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-order-status-distribution'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-low-stock'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-stock-summary'] });
  };

  const getDateRange = () => {
    const end = endOfDay(new Date());
    const days = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90;
    const start = startOfDay(subDays(new Date(), days - 1));
    return { start, end, days };
  };

  const getPreviousDateRange = () => {
    const days = timeRange === '7d' ? 7 : timeRange === '30d' ? 30 : 90;
    const end = endOfDay(subDays(new Date(), days));
    const start = startOfDay(subDays(new Date(), days * 2 - 1));
    return { start, end };
  };

  const { data: orderStats, isLoading: ordersLoading, isFetching: orderStatsFetching, refetch: refetchOrderStats } = useQuery({
    queryKey: ['admin-order-stats'],
    refetchInterval: DASHBOARD_POLL_MS,
    queryFn: async () => {
      const { data: orders, error } = await supabase
        .from('orders')
        .select('id, status, total, created_at, is_flagged')
        .eq('is_deleted', false);

      if (error) throw error;

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const todayOrdersList = orders?.filter((o) => new Date(o.created_at) >= today) || [];

      const todayOrders = todayOrdersList.length;
      const todaySales = todayOrdersList.reduce((sum, o) => sum + Number(o.total), 0);
      const todayPending = todayOrdersList.filter((o) => o.status === 'pending').length;
      const todayConfirmed = todayOrdersList.filter((o) => o.status === 'confirmed').length;
      const todayDelivered = todayOrdersList.filter((o) => o.status === 'delivered').length;

      const pending = orders?.filter((o) => o.status === 'pending').length || 0;
      const confirmed = orders?.filter((o) => o.status === 'confirmed').length || 0;
      const shipped = orders?.filter((o) => o.status === 'shipped').length || 0;
      const delivered = orders?.filter((o) => o.status === 'delivered').length || 0;
      const abandoned = orders?.filter((o) => o.status === 'abandoned').length || 0;
      const flagged = orders?.filter((o) => o.is_flagged).length || 0;

      const totalRevenue = orders?.filter((o) => o.status === 'delivered').reduce((sum, o) => sum + Number(o.total), 0) || 0;

      const nonAbandonedOrders = orders?.filter((o) => o.status !== 'abandoned') || [];
      const aov =
        nonAbandonedOrders.length > 0
          ? Math.round(nonAbandonedOrders.reduce((sum, o) => sum + Number(o.total), 0) / nonAbandonedOrders.length)
          : 0;

      const conversionRate =
        nonAbandonedOrders.length > 0 ? Math.round((delivered / nonAbandonedOrders.length) * 100) : 0;

      return {
        total: orders?.length || 0,
        todayOrders,
        todaySales,
        todayPending,
        todayConfirmed,
        todayDelivered,
        pending,
        confirmed,
        shipped,
        delivered,
        abandoned,
        flagged,
        totalRevenue,
        aov,
        conversionRate,
      };
    },
  });

  const { data: todayProfit, isLoading: todayProfitLoading } = useQuery({
    queryKey: ['admin-today-profit'],
    queryFn: async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const { data: todayDeliveredOrders, error: ordersError } = await supabase
        .from('orders')
        .select('id, total')
        .eq('is_deleted', false)
        .eq('status', 'delivered')
        .gte('created_at', today.toISOString());

      if (ordersError) throw ordersError;

      if (!todayDeliveredOrders || todayDeliveredOrders.length === 0) {
        return { revenue: 0, cost: 0, profit: 0 };
      }

      const orderIds = todayDeliveredOrders.map((o) => o.id);
      const revenue = todayDeliveredOrders.reduce((sum, o) => sum + Number(o.total), 0);

      const { data: items, error: itemsError } = await supabase
        .from('order_items')
        .select('cost_price, quantity')
        .in('order_id', orderIds);

      if (itemsError) throw itemsError;

      const cost = items?.reduce((sum, item) => sum + Number(item.cost_price || 0) * item.quantity, 0) || 0;

      return { revenue, cost, profit: revenue - cost };
    },
  });

  const { data: trendData } = useQuery({
    queryKey: ['admin-trend-comparison', timeRange],
    queryFn: async () => {
      const { start: currStart, end: currEnd } = getDateRange();
      const { start: prevStart, end: prevEnd } = getPreviousDateRange();

      const { data: allOrders, error } = await supabase
        .from('orders')
        .select('id, status, total, created_at')
        .eq('is_deleted', false)
        .gte('created_at', prevStart.toISOString())
        .lte('created_at', currEnd.toISOString());

      if (error) throw error;

      const currentOrders =
        allOrders?.filter((o) => {
          const d = new Date(o.created_at);
          return d >= currStart && d <= currEnd;
        }) || [];
      const previousOrders =
        allOrders?.filter((o) => {
          const d = new Date(o.created_at);
          return d >= prevStart && d <= prevEnd;
        }) || [];

      const currTotal = currentOrders.length;
      const prevTotal = previousOrders.length;
      const currRevenue = currentOrders.filter((o) => o.status === 'delivered').reduce((s, o) => s + Number(o.total), 0);
      const prevRevenue = previousOrders.filter((o) => o.status === 'delivered').reduce((s, o) => s + Number(o.total), 0);

      const calcTrend = (curr: number, prev: number) => {
        if (prev === 0) return curr > 0 ? 100 : 0;
        return Math.round(((curr - prev) / prev) * 100);
      };

      return {
        ordersTrend: calcTrend(currTotal, prevTotal),
        revenueTrend: calcTrend(currRevenue, prevRevenue),
      };
    },
  });

  const { data: recentOrders, isLoading: recentOrdersLoading } = useQuery({
    queryKey: ['admin-recent-orders'],
    refetchInterval: DASHBOARD_POLL_MS,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, total, status, created_at')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(6);

      if (error) throw error;
      return data;
    },
  });

  const { data: revenueTrendData, isLoading: revenueTrendLoading } = useQuery({
    queryKey: ['admin-revenue-trend', timeRange],
    queryFn: async () => {
      const { start, end } = getDateRange();

      const { data: orders, error } = await supabase
        .from('orders')
        .select('total, created_at, status')
        .eq('is_deleted', false)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString());

      if (error) throw error;

      const dateRange = eachDayOfInterval({ start, end });

      return dateRange.map((date) => {
        const dayStart = startOfDay(date);
        const dayEnd = endOfDay(date);

        const dayOrders =
          orders?.filter((o) => {
            const orderDate = new Date(o.created_at);
            return orderDate >= dayStart && orderDate <= dayEnd;
          }) || [];

        const revenue = dayOrders.filter((o) => o.status === 'delivered').reduce((sum, o) => sum + Number(o.total), 0);

        return {
          date: format(date, 'MMM dd'),
          revenue,
          orders: dayOrders.length,
        };
      });
    },
  });

  const { data: topProductsData, isLoading: topProductsLoading } = useQuery({
    queryKey: ['admin-top-products', timeRange],
    queryFn: async () => {
      const { start, end } = getDateRange();

      const { data: orderItems, error } = await supabase
        .from('order_items')
        .select('product_id, product_name, quantity, total, created_at')
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString());

      if (error) throw error;

      const productMap = new Map<string, { productId: string; name: string; quantity: number; revenue: number; imageUrl: string | null }>();

      orderItems?.forEach((item) => {
        const existing = productMap.get(item.product_id);
        if (existing) {
          existing.quantity += item.quantity;
          existing.revenue += Number(item.total);
        } else {
          productMap.set(item.product_id, {
            productId: item.product_id,
            name: item.product_name,
            quantity: item.quantity,
            revenue: Number(item.total),
            imageUrl: null,
          });
        }
      });

      const top = Array.from(productMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5);

      // Thumbnails, the same way Products.tsx/PurchaseNotifications.tsx already join product_images.
      if (top.length) {
        const { data: images } = await supabase
          .from('product_images')
          .select('product_id, image_url, sort_order')
          .in('product_id', top.map((t) => t.productId))
          .order('sort_order', { ascending: true });
        for (const t of top) {
          t.imageUrl = (images || []).find((img: { product_id: string }) => img.product_id === t.productId)?.image_url || null;
        }
      }

      return top;
    },
  });

  const { data: orderStatusData, isLoading: orderStatusLoading } = useQuery({
    queryKey: ['admin-order-status-distribution', timeRange],
    queryFn: async () => {
      const { start, end } = getDateRange();

      const { data: orders, error } = await supabase
        .from('orders')
        .select('status')
        .eq('is_deleted', false)
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString());

      if (error) throw error;

      const statusCounts =
        orders?.reduce((acc, order) => {
          acc[order.status] = (acc[order.status] || 0) + 1;
          return acc;
        }, {} as Record<string, number>) || {};

      return Object.entries(statusCounts).map(([status, count]) => ({
        name: status.charAt(0).toUpperCase() + status.slice(1),
        value: count,
        color: STATUS_COLORS[status] || '#6b7280',
      }));
    },
  });

  const { data: productStats, isLoading: productsLoading } = useQuery({
    queryKey: ['admin-product-stats'],
    queryFn: async () => {
      const { count: totalProducts } = await supabase
        .from('products')
        .select('*', { count: 'exact', head: true })
        .eq('is_active', true);

      const { count: featuredProducts } = await supabase
        .from('products')
        .select('*', { count: 'exact', head: true })
        .eq('is_featured', true)
        .eq('is_active', true);

      return {
        total: totalProducts || 0,
        featured: featuredProducts || 0,
      };
    },
  });

  const { data: lowStockItems, isLoading: lowStockLoading } = useQuery({
    queryKey: ['admin-low-stock'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_variants')
        .select(
          `
          id,
          stock,
          product_id,
          size:sizes(name),
          color:colors(name),
          products!inner (
            id,
            name_en,
            slug,
            is_active
          )
        `
        )
        .eq('products.is_active', true)
        .lte('stock', LOW_STOCK_THRESHOLD)
        .order('stock', { ascending: true })
        .limit(5);

      if (error) throw error;
      return data;
    },
  });

  const { data: stockSummary, isLoading: stockSummaryLoading } = useQuery({
    queryKey: ['admin-stock-summary'],
    queryFn: async () => {
      const { count: inStock } = await supabase
        .from('product_variants')
        .select('*', { count: 'exact', head: true })
        .gt('stock', LOW_STOCK_THRESHOLD);
      const { count: low } = await supabase
        .from('product_variants')
        .select('*', { count: 'exact', head: true })
        .gt('stock', 0)
        .lte('stock', LOW_STOCK_THRESHOLD);
      const { count: out } = await supabase
        .from('product_variants')
        .select('*', { count: 'exact', head: true })
        .eq('stock', 0);

      return { inStock: inStock || 0, low: low || 0, out: out || 0 };
    },
  });

  const { data: customerStats, isLoading: customersLoading } = useQuery({
    queryKey: ['admin-customer-stats'],
    queryFn: async () => {
      const { count: totalCustomers } = await supabase
        .from('customers')
        .select('*', { count: 'exact', head: true })
        .eq('is_deleted', false);

      const { count: blockedCustomers } = await supabase
        .from('customers')
        .select('*', { count: 'exact', head: true })
        .eq('is_blocked', true)
        .eq('is_deleted', false);

      return {
        total: totalCustomers || 0,
        blocked: blockedCustomers || 0,
      };
    },
  });

  const { data: orderLimitStats, isLoading: orderLimitLoading } = useQuery({
    queryKey: ['admin-order-limit-stats'],
    queryFn: async () => {
      const { count: totalBlocked } = await supabase.from('order_limit_notifications').select('*', { count: 'exact', head: true });

      const { count: pendingNotify } = await supabase
        .from('order_limit_notifications')
        .select('*', { count: 'exact', head: true })
        .eq('is_sent', false);

      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const { count: todayBlocked } = await supabase
        .from('order_limit_notifications')
        .select('*', { count: 'exact', head: true })
        .gte('created_at', today.toISOString());

      return {
        total: totalBlocked || 0,
        pendingNotify: pendingNotify || 0,
        today: todayBlocked || 0,
      };
    },
  });

  const { data: advancePaymentStats, isLoading: advancePaymentLoading } = useQuery({
    queryKey: ['admin-advance-payment-stats'],
    queryFn: async () => {
      const { data: orders, error } = await supabase
        .from('orders')
        .select('advance_payment_status, advance_payment_amount')
        .eq('is_deleted', false)
        .neq('advance_payment_status', 'not_required');

      if (error) throw error;

      const pending = orders?.filter((o) => o.advance_payment_status === 'pending') || [];
      const paid = orders?.filter((o) => o.advance_payment_status === 'paid') || [];
      const failed = orders?.filter((o) => o.advance_payment_status === 'failed') || [];

      const pendingAmount = pending.reduce((sum, o) => sum + Number(o.advance_payment_amount || 0), 0);
      const paidAmount = paid.reduce((sum, o) => sum + Number(o.advance_payment_amount || 0), 0);

      return {
        pending: pending.length,
        paid: paid.length,
        failed: failed.length,
        total: orders?.length || 0,
        pendingAmount,
        paidAmount,
      };
    },
  });

  const { data: pendingAdvanceOrders, isLoading: pendingAdvanceLoading } = useQuery({
    queryKey: ['admin-pending-advance-orders'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, customer_phone, advance_payment_amount, created_at, status')
        .eq('is_deleted', false)
        .eq('advance_payment_status', 'pending')
        .order('created_at', { ascending: false })
        .limit(5);

      if (error) throw error;
      return data;
    },
  });

  const { data: failedAdvanceOrders, isLoading: failedAdvanceLoading } = useQuery({
    queryKey: ['admin-failed-advance-orders'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, customer_phone, advance_payment_amount, created_at, status')
        .eq('is_deleted', false)
        .eq('advance_payment_status', 'failed')
        .order('created_at', { ascending: false })
        .limit(5);

      if (error) throw error;
      return data;
    },
  });

  const { data: revenueByZoneData, isLoading: revenueByZoneLoading } = useQuery({
    queryKey: ['admin-revenue-by-zone', timeRange],
    queryFn: async () => {
      const { start, end } = getDateRange();

      const { data: orders, error } = await supabase
        .from('orders')
        .select('shipping_zone, total, status')
        .eq('is_deleted', false)
        .eq('status', 'delivered')
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString());

      if (error) throw error;

      const insideDhaka = orders?.filter((o) => o.shipping_zone === 'inside_dhaka') || [];
      const outsideDhaka = orders?.filter((o) => o.shipping_zone === 'outside_dhaka') || [];

      const insideRevenue = insideDhaka.reduce((sum, o) => sum + Number(o.total), 0);
      const outsideRevenue = outsideDhaka.reduce((sum, o) => sum + Number(o.total), 0);
      const totalRevenue = insideRevenue + outsideRevenue;

      return {
        chartData: [
          { name: 'ঢাকার ভেতরে', value: insideRevenue, orders: insideDhaka.length, color: 'hsl(var(--primary))' },
          { name: 'ঢাকার বাইরে', value: outsideRevenue, orders: outsideDhaka.length, color: 'hsl(var(--chart-2))' },
        ],
        summary: {
          insideRevenue,
          outsideRevenue,
          insideOrders: insideDhaka.length,
          outsideOrders: outsideDhaka.length,
          totalRevenue,
          insidePercent: totalRevenue > 0 ? Math.round((insideRevenue / totalRevenue) * 100) : 0,
          outsidePercent: totalRevenue > 0 ? Math.round((outsideRevenue / totalRevenue) * 100) : 0,
        },
      };
    },
  });

  const { data: advancePaymentTrendData, isLoading: advancePaymentTrendLoading } = useQuery({
    queryKey: ['admin-advance-payment-trend', timeRange],
    queryFn: async () => {
      const { start, end } = getDateRange();

      const { data: orders, error } = await supabase
        .from('orders')
        .select('advance_payment_status, advance_payment_amount, created_at')
        .eq('is_deleted', false)
        .neq('advance_payment_status', 'not_required')
        .gte('created_at', start.toISOString())
        .lte('created_at', end.toISOString());

      if (error) throw error;

      const dateRange = eachDayOfInterval({ start, end });

      return dateRange.map((date) => {
        const dayStart = startOfDay(date);
        const dayEnd = endOfDay(date);

        const dayOrders =
          orders?.filter((o) => {
            const orderDate = new Date(o.created_at);
            return orderDate >= dayStart && orderDate <= dayEnd;
          }) || [];

        return {
          date: format(date, 'MMM dd'),
          pending: dayOrders.filter((o) => o.advance_payment_status === 'pending').length,
          paid: dayOrders.filter((o) => o.advance_payment_status === 'paid').length,
          failed: dayOrders.filter((o) => o.advance_payment_status === 'failed').length,
        };
      });
    },
  });

  const periodRevenue = revenueTrendData?.reduce((sum, d) => sum + d.revenue, 0) || 0;
  const periodOrders = revenueTrendData?.reduce((sum, d) => sum + d.orders, 0) || 0;
  const taka = (n: number) => `৳${Math.round(n).toLocaleString()}`;

  // Checkout started -> placed -> confirmed -> delivered, from the same period status counts
  // already fetched for the Order Status donut -- no extra query, no new column needed.
  const statusValue = (key: string) => orderStatusData?.find((d) => d.name.toLowerCase() === key)?.value || 0;
  const periodTotalOrders = orderStatusData?.reduce((s, d) => s + d.value, 0) || 0;
  const funnelSteps: FunnelStep[] = [
    { key: 'checkout', label: 'Checkout started', value: periodTotalOrders },
    { key: 'placed', label: 'Order placed', value: periodTotalOrders - statusValue('abandoned') },
    { key: 'confirmed', label: 'Confirmed', value: statusValue('confirmed') + statusValue('shipped') + statusValue('delivered') },
    { key: 'delivered', label: 'Delivered', value: statusValue('delivered') },
  ];

  const shortcuts = [
    { label: 'New Order', icon: Plus, to: '/admin/orders', primary: true },
    { label: 'Add Product', icon: PackagePlus, to: '/admin/products/new' },
    { label: 'Orders', icon: ShoppingCart, to: '/admin/orders' },
    { label: 'Inventory', icon: Boxes, to: '/admin/inventory' },
    { label: 'Customers', icon: Users, to: '/admin/customers' },
    { label: 'Reports', icon: FileText, to: '/admin/reports' },
  ];

  // Same canonical per-bucket counts (order_lifecycle_counts RPC) that power the Orders page's own
  // lifecycle bar, so "Calls due" / "Courier alerts" here always agree with what Orders shows --
  // Zabely's Dashboard has these two extra attention tiles alongside the status-based ones.
  const { data: lifecycleCounts, isLoading: lifecycleLoading } = useLifecycleCounts();
  const callsDue = lifecycleCounts?.follow_up || 0;
  const courierAlertCount = lifecycleCounts?.stale_tracking || 0;

  const attentionTotal = (orderStats?.pending || 0) + (orderStats?.abandoned || 0) + (orderStats?.confirmed || 0) + (orderStats?.flagged || 0) + callsDue + courierAlertCount;

  return (
    <AdminLayout>
      <div className="space-y-4 sm:space-y-5">
        {/* ① Greeting, period selector */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight sm:text-2xl">
              <GreetingIcon className="h-5 w-5 shrink-0 text-amber-500 sm:h-6 sm:w-6" />
              <span className="truncate">{greeting.text}, {profile?.display_name || 'Admin'}</span>
            </h1>
            <p className="text-xs text-muted-foreground sm:text-sm">{getBanglaDate()}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" className="h-9 w-9" disabled={orderStatsFetching} aria-label="Refresh" title="Refresh" onClick={refreshDashboard}>
              <RefreshCw className={cn('h-4 w-4', orderStatsFetching && 'animate-spin')} />
            </Button>
            <Select value={timeRange} onValueChange={(v) => setTimeRange(v as typeof timeRange)}>
              <SelectTrigger className="h-9 w-[130px]" aria-label="Period">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7d">Last 7 days</SelectItem>
                <SelectItem value="30d">Last 30 days</SelectItem>
                <SelectItem value="90d">Last 90 days</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* ② Shortcuts row */}
        <nav aria-label="Shortcuts" className="grid grid-cols-3 gap-2 xl:grid-cols-6">
          {shortcuts.map((a) => (
            <Link
              key={a.label}
              to={a.to}
              className={cn(
                'flex flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-[11px] font-medium transition-colors sm:flex-row sm:gap-2 sm:py-2.5 sm:text-sm',
                a.primary ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90' : 'bg-background hover:border-primary/50 hover:text-primary'
              )}
            >
              <a.icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{a.label}</span>
            </Link>
          ))}
        </nav>

        {/* ③ Needs attention */}
        <Card>
          <CardHeader className="flex-row items-center justify-between space-y-0 p-3 pb-2 sm:p-4 sm:pb-2">
            <CardTitle className="text-sm font-semibold sm:text-base">Needs attention</CardTitle>
            <span className="text-xs text-muted-foreground">
              {!ordersLoading ? (attentionTotal ? `${attentionTotal} waiting` : 'All clear') : 'Loading…'}
            </span>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-2 p-3 pt-0 sm:p-4 sm:pt-0 lg:grid-cols-7">
            <AttentionTile label="New orders" icon={BellIcon} count={orderStats?.pending} to="/admin/orders?status=pending" tone="amber" isLoading={ordersLoading} />
            <AttentionTile label="Incomplete" icon={Clock} count={orderStats?.abandoned} to="/admin/orders?status=abandoned" tone="cyan" isLoading={ordersLoading} />
            {callsDue > 0 && (
              <AttentionTile label="Calls due" icon={PhoneCall} count={callsDue} to="/admin/orders?bucket=follow_up" tone="red" isLoading={lifecycleLoading} />
            )}
            <AttentionTile label="To ship" icon={Package} count={orderStats?.confirmed} to="/admin/orders?status=confirmed" tone="blue" isLoading={ordersLoading} />
            <AttentionTile label="In transit" icon={Truck} count={orderStats?.shipped} to="/admin/orders?status=shipped" tone="violet" isLoading={ordersLoading} />
            <AttentionTile label="Delivered today" icon={CheckCircle} count={orderStats?.todayDelivered} to="/admin/orders?status=delivered" tone="green" isLoading={ordersLoading} />
            <AttentionTile label="Courier alerts" icon={AlertTriangle} count={courierAlertCount} to="/admin/orders?bucket=stale_tracking" tone="red" isLoading={lifecycleLoading} />
          </CardContent>
        </Card>

        {/* ④ Today */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
          <TodayTile label="Orders today" icon={ShoppingCart} loading={ordersLoading} value={orderStats ? orderStats.todayOrders.toLocaleString() : '—'} to="/admin/orders" />
          <TodayTile label="Today's order value" icon={Wallet} loading={ordersLoading} value={orderStats ? taka(orderStats.todaySales) : '—'} />
          <TodayTile label="Confirmed today" icon={CheckCircle} loading={ordersLoading} value={orderStats ? orderStats.todayConfirmed.toLocaleString() : '—'} sub="Orders confirmed today" />
          <TodayTile label="Today's profit" icon={DollarSign} loading={todayProfitLoading} value={taka(todayProfit?.profit || 0)} sub={`Sales ${taka(todayProfit?.revenue || 0)}`} />
        </div>

        {/* ⑤ Period KPIs */}
        <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Orders"
            value={orderStats?.total || 0}
            icon={ShoppingCart}
            description={`${orderStats?.todayOrders || 0} today · ${periodLabel}`}
            isLoading={ordersLoading}
            trend={trendData ? { value: trendData.ordersTrend, label: 'vs prev' } : undefined}
          />
          <StatCard
            title="Total Revenue"
            value={taka(orderStats?.totalRevenue || 0)}
            icon={TrendingUp}
            description="From delivered orders"
            isLoading={ordersLoading}
            trend={trendData ? { value: trendData.revenueTrend, label: 'vs prev' } : undefined}
          />
          <StatCard title="New Customers" value={customerStats?.total || 0} icon={Users} description={`${customerStats?.blocked || 0} blocked`} isLoading={customersLoading} />
          <StatCard
            title="Conversion Rate"
            value={`${orderStats?.conversionRate || 0}%`}
            icon={Target}
            description="Delivered / Total"
            isLoading={ordersLoading}
            variant={(orderStats?.conversionRate || 0) >= 50 ? 'success' : (orderStats?.conversionRate || 0) >= 25 ? 'warning' : 'danger'}
          />
        </div>

        {/* ⑥ Revenue chart and status donut */}
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-4 w-4 text-primary" />
                Revenue Trend
              </CardTitle>
              <p className="text-xs text-muted-foreground">
                Period total: {taka(periodRevenue)} from {periodOrders} orders
              </p>
            </CardHeader>
            <CardContent>
              {revenueTrendLoading ? (
                <Skeleton className="h-[260px] w-full" />
              ) : revenueTrendData && revenueTrendData.length > 0 ? (
                <ResponsiveContainer width="100%" height={260}>
                  <AreaChart data={revenueTrendData}>
                    <defs>
                      <linearGradient id="revenueGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                    <XAxis dataKey="date" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} interval={timeRange === '7d' ? 0 : timeRange === '30d' ? 4 : 10} />
                    <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} tickFormatter={(value) => `৳${value}`} />
                    <Tooltip
                      formatter={(value: number, name: string) => [name === 'revenue' ? taka(value) : value, name === 'revenue' ? 'Revenue' : 'Orders']}
                      contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }}
                    />
                    <Area type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#revenueGradient)" />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-[260px] items-center justify-center text-muted-foreground">No data available for this period</div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Order Status</CardTitle>
              <p className="text-xs text-muted-foreground">{periodLabel}</p>
            </CardHeader>
            <CardContent>
              {orderStatusLoading ? (
                <Skeleton className="h-[220px] w-full" />
              ) : orderStatusData && orderStatusData.length > 0 ? (
                <ResponsiveContainer width="100%" height={220}>
                  <PieChart>
                    <Pie data={orderStatusData} cx="50%" cy="50%" innerRadius={48} outerRadius={76} paddingAngle={2} dataKey="value">
                      {orderStatusData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip formatter={(value: number, name: string) => [value, name]} contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }} />
                    <Legend formatter={(value) => <span className="text-xs">{value}</span>} />
                  </PieChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-[220px] items-center justify-center text-muted-foreground">No order data available</div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ⑦ Stock + Recent orders */}
        <div className="grid gap-3 sm:gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 p-4 pb-2">
              <CardTitle className="text-base">Stock</CardTitle>
              <Link to="/admin/inventory" className="text-xs font-medium text-primary hover:underline">
                Inventory
              </Link>
            </CardHeader>
            <CardContent className="space-y-3 p-4 pt-0">
              <div className="grid grid-cols-4 gap-1.5 text-center">
                {[
                  { label: 'Products', value: productStats ? `${productStats.total}` : '—', to: '/admin/products', cls: 'bg-muted', isLoading: productsLoading },
                  { label: 'In stock', value: stockSummary ? stockSummary.inStock : '—', to: '/admin/inventory', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300', isLoading: stockSummaryLoading },
                  { label: 'Low', value: stockSummary ? stockSummary.low : '—', to: '/admin/inventory?filter=low', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300', isLoading: stockSummaryLoading },
                  { label: 'Out', value: stockSummary ? stockSummary.out : '—', to: '/admin/inventory?filter=out', cls: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300', isLoading: stockSummaryLoading },
                ].map((c) => (
                  <Link key={c.label} to={c.to} className={cn('rounded-lg px-1 py-2 hover:ring-1 hover:ring-primary/40', c.cls)}>
                    <div className="text-lg font-bold tabular-nums">{c.isLoading ? '…' : c.value}</div>
                    <div className="text-[11px] text-muted-foreground">{c.label}</div>
                  </Link>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Counted per size/colour; low = 1–{LOW_STOCK_THRESHOLD} left. {productStats ? `${productStats.featured} featured products.` : ''}
              </p>
              {lowStockLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : lowStockItems && lowStockItems.length > 0 ? (
                <ul className="divide-y rounded-lg border">
                  {lowStockItems.map((item: any) => {
                    const variantLabel = [item.size?.name, item.color?.name].filter(Boolean).join(' / ') || 'Default';
                    return (
                      <li key={item.id} className="flex items-center gap-2 px-2.5 py-2 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{(item.products as { name_en: string }).name_en}</span>
                          <span className="text-xs text-muted-foreground">{variantLabel}</span>
                        </span>
                        <Badge variant={item.stock === 0 ? 'destructive' : 'secondary'} className="shrink-0">
                          {item.stock === 0 ? 'Out' : `${item.stock} left`}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="flex items-center gap-2 rounded-lg border px-3 py-3 text-sm text-muted-foreground">
                  <CheckCircle className="h-4 w-4 text-emerald-500" />
                  All products are well stocked
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader className="flex-row items-center justify-between space-y-0 p-4 pb-2">
              <CardTitle className="text-base">Recent Orders</CardTitle>
              <Link to="/admin/orders" className="flex items-center gap-1 text-xs font-medium text-primary hover:underline">
                View all <ArrowRight className="h-3 w-3" />
              </Link>
            </CardHeader>
            <CardContent className="p-0">
              {recentOrdersLoading ? (
                <div className="p-4">
                  <Skeleton className="h-48 w-full" />
                </div>
              ) : recentOrders && recentOrders.length > 0 ? (
                <ul className="divide-y">
                  {recentOrders.map((order) => (
                    <li key={order.id}>
                      <Link to="/admin/orders" className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/50">
                        <span className="w-14 shrink-0 truncate font-mono text-sm font-medium text-primary">#{order.order_number}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm">{order.customer_name}</span>
                          <span className="block text-[11px] text-muted-foreground">{format(new Date(order.created_at), 'MMM dd, HH:mm')}</span>
                        </span>
                        <span className={cn('hidden shrink-0 rounded-full px-2 py-0.5 text-xs font-medium min-[400px]:inline-flex', STATUS_BADGE_CLASSES[order.status] || '')}>
                          {STATUS_LABELS[order.status] || order.status}
                        </span>
                        <span className="w-16 shrink-0 text-right text-sm font-medium tabular-nums">৳{Number(order.total).toLocaleString()}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-6 text-center text-sm text-muted-foreground">No orders yet</div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* ⑧ Order funnel + Best sellers -- swipeable on mobile, a grid from md up (Zabely layout) */}
        <div className="-mx-3 flex snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-1 sm:-mx-4 sm:px-4 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0">
          <div className="w-[85%] shrink-0 snap-start md:w-auto">
            <OrderFunnelCard steps={funnelSteps} loading={orderStatusLoading} periodLabel={periodLabel} />
          </div>
          <div className="w-[85%] shrink-0 snap-start md:w-auto">
            <Card className="h-full">
              <CardHeader className="flex-row items-start justify-between space-y-0 p-4 pb-3">
                <div>
                  <CardTitle className="text-base">Best Selling Products</CardTitle>
                  <p className="text-xs text-muted-foreground">By revenue · {periodLabel}</p>
                </div>
                <Link to="/admin/products" className="text-xs font-medium text-primary hover:underline">
                  View all
                </Link>
              </CardHeader>
              <CardContent className="p-4 pt-0">
                {topProductsLoading ? (
                  <Skeleton className="h-48 w-full" />
                ) : topProductsData && topProductsData.length > 0 ? (
                  <ul className="space-y-3">
                    {topProductsData.map((p, i) => (
                      <li key={p.productId} className="flex items-center gap-3 rounded-md p-1 hover:bg-muted">
                        <span className="w-4 text-xs font-semibold text-muted-foreground">{i + 1}</span>
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt="" loading="lazy" className="h-11 w-11 shrink-0 rounded-md border object-cover" />
                        ) : (
                          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border bg-muted">
                            <ImageOff className="h-4 w-4 text-muted-foreground" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{p.name}</span>
                          <span className="block text-xs text-muted-foreground">{taka(p.revenue)}</span>
                        </span>
                        <span className="text-right text-sm font-semibold tabular-nums">
                          {p.quantity}
                          <span className="ml-1 text-xs font-normal text-muted-foreground">sold</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="py-10 text-center text-sm text-muted-foreground">No sales in this period</p>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* ⑨ More reports (folded) */}
        <Collapsible open={moreOpen} onOpenChange={toggleMore}>
          <CollapsibleTrigger asChild>
            <button type="button" className="flex w-full items-center justify-between rounded-lg border bg-background px-4 py-3 text-left hover:bg-muted/50">
              <span>
                <span className="block text-sm font-semibold">More reports</span>
                <span className="block text-xs text-muted-foreground">All-time totals, delivery zones, advance payments, order limits</span>
              </span>
              <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', moreOpen && 'rotate-180')} />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-4 pt-4">
            <Card>
              <CardHeader className="p-4 pb-2">
                <CardTitle className="text-base">All time</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 p-4 pt-0">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                  <MiniStat label="Total orders" value={orderStats?.total ?? '—'} sub={`${orderStats?.todayOrders ?? 0} today`} />
                  <MiniStat label="Total revenue" value={taka(orderStats?.totalRevenue || 0)} sub="From delivered orders" />
                  <MiniStat label="Avg. order value" value={taka(orderStats?.aov || 0)} sub="Per order" />
                  <MiniStat label="Conversion" value={`${orderStats?.conversionRate || 0}%`} sub="Delivered ÷ total" />
                  <MiniStat label="Customers" value={customerStats?.total ?? '—'} sub={`${customerStats?.blocked ?? 0} blocked`} to="/admin/customers" />
                  <MiniStat label="Incomplete" value={orderStats?.abandoned ?? '—'} sub="Potential recovery" to="/admin/orders?status=abandoned" />
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {[
                    ['Pending', orderStats?.pending, 'pending'],
                    ['Confirmed', orderStats?.confirmed, 'confirmed'],
                    ['Shipped', orderStats?.shipped, 'shipped'],
                    ['Delivered', orderStats?.delivered, 'delivered'],
                  ].map(([label, n, st]) => (
                    <Link key={String(st)} to={`/admin/orders?status=${st}`} className={cn('rounded-full px-2.5 py-1 font-medium', STATUS_BADGE_CLASSES[String(st)])}>
                      {label} {n ?? '—'}
                    </Link>
                  ))}
                  <span className="rounded-full bg-muted px-2.5 py-1 font-medium">Flagged {orderStats?.flagged ?? '—'}</span>
                </div>
              </CardContent>
            </Card>

            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0 p-4 pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CreditCard className="h-4 w-4" />
                    Advance payments
                  </CardTitle>
                  {(advancePaymentStats?.pending || 0) > 0 && (
                    <Link to="/admin/orders?advance_payment=pending" className="text-xs font-medium text-primary hover:underline">
                      View pending
                    </Link>
                  )}
                </CardHeader>
                <CardContent className="space-y-3 p-4 pt-0">
                  {advancePaymentLoading ? (
                    <Skeleton className="h-16 w-full" />
                  ) : (advancePaymentStats?.total || 0) > 0 ? (
                    <>
                      <div className="grid grid-cols-4 gap-1.5">
                        <MiniStat label="Pending" value={advancePaymentStats?.pending || 0} sub={taka(advancePaymentStats?.pendingAmount || 0)} />
                        <MiniStat label="Paid" value={advancePaymentStats?.paid || 0} sub={taka(advancePaymentStats?.paidAmount || 0)} />
                        <MiniStat label="Failed" value={advancePaymentStats?.failed || 0} />
                        <MiniStat label="Required" value={advancePaymentStats?.total || 0} />
                      </div>
                      {[...(pendingAdvanceOrders || []).map((o) => ({ ...o, kind: 'pending' })), ...(failedAdvanceOrders || []).map((o) => ({ ...o, kind: 'failed' }))].length > 0 && (
                        <ul className="divide-y rounded-lg border">
                          {[...(pendingAdvanceOrders || []).map((o) => ({ ...o, kind: 'pending' })), ...(failedAdvanceOrders || []).map((o) => ({ ...o, kind: 'failed' }))].map((o) => (
                            <li key={o.id}>
                              <Link to={`/admin/orders?advance_payment=${o.kind}`} className="flex items-center gap-2 px-2.5 py-2 text-sm hover:bg-muted/50">
                                <span className="font-mono">#{o.order_number}</span>
                                <span className="min-w-0 flex-1 truncate text-muted-foreground">{o.customer_name}</span>
                                <Badge variant={o.kind === 'failed' ? 'destructive' : 'outline'} className="text-xs">
                                  {o.kind === 'failed' ? 'Failed' : 'Pending'}
                                </Badge>
                                <span className="tabular-nums">৳{Number(o.advance_payment_amount || 0).toLocaleString()}</span>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      )}
                      {(pendingAdvanceLoading || failedAdvanceLoading) && <Skeleton className="h-10 w-full" />}
                    </>
                  ) : (
                    <p className="py-2 text-sm text-muted-foreground">No advance payments required yet.</p>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader className="flex-row items-center justify-between space-y-0 p-4 pb-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <PackageX className="h-4 w-4" />
                    Order limits
                  </CardTitle>
                  <Link to="/admin/settings?tab=order-limits" className="text-xs font-medium text-primary hover:underline">
                    Settings
                  </Link>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  {orderLimitLoading ? (
                    <Skeleton className="h-16 w-full" />
                  ) : (
                    <div className="grid grid-cols-3 gap-1.5">
                      <MiniStat label="Blocked" value={orderLimitStats?.total || 0} sub={`${orderLimitStats?.today || 0} today`} />
                      <MiniStat label="SMS pending" value={orderLimitStats?.pendingNotify || 0} sub="Not yet sent" />
                      <MiniStat label="Notified" value={(orderLimitStats?.total || 0) - (orderLimitStats?.pendingNotify || 0)} sub="Cooldown SMS sent" />
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Revenue by Zone — Bangladesh-specific, no direct Zabely equivalent */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Truck className="h-4 w-4" />
                  Revenue by Zone
                </CardTitle>
                <p className="text-xs text-muted-foreground">Delivered orders by shipping zone · {periodLabel}</p>
              </CardHeader>
              <CardContent>
                {revenueByZoneLoading ? (
                  <Skeleton className="h-[240px] w-full" />
                ) : revenueByZoneData && revenueByZoneData.summary.totalRevenue > 0 ? (
                  <div className="grid gap-4 md:grid-cols-2">
                    <ResponsiveContainer width="100%" height={200}>
                      <PieChart>
                        <Pie data={revenueByZoneData.chartData} cx="50%" cy="50%" innerRadius={46} outerRadius={72} paddingAngle={2} dataKey="value">
                          {revenueByZoneData.chartData.map((entry, index) => (
                            <Cell key={`zone-cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(value: number) => [taka(value), 'Revenue']} contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }} />
                        <Legend formatter={(value) => <span className="text-xs">{value}</span>} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div className="space-y-2">
                      <MiniStat label="ঢাকার ভেতরে" value={taka(revenueByZoneData.summary.insideRevenue)} sub={`${revenueByZoneData.summary.insideOrders} orders · ${revenueByZoneData.summary.insidePercent}%`} />
                      <MiniStat label="ঢাকার বাইরে" value={taka(revenueByZoneData.summary.outsideRevenue)} sub={`${revenueByZoneData.summary.outsideOrders} orders · ${revenueByZoneData.summary.outsidePercent}%`} />
                    </div>
                  </div>
                ) : (
                  <div className="flex h-[240px] items-center justify-center text-muted-foreground">No delivered orders in this period</div>
                )}
              </CardContent>
            </Card>

            {moreOpen && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CreditCard className="h-4 w-4" />
                    Advance Payment Trend
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">Daily breakdown · {periodLabel}</p>
                </CardHeader>
                <CardContent>
                  {advancePaymentTrendLoading ? (
                    <Skeleton className="h-[240px] w-full" />
                  ) : advancePaymentTrendData && advancePaymentTrendData.some((d) => d.pending > 0 || d.paid > 0 || d.failed > 0) ? (
                    <ResponsiveContainer width="100%" height={240}>
                      <BarChart data={advancePaymentTrendData}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="date" tick={{ fontSize: 12 }} tickLine={false} axisLine={false} interval={timeRange === '7d' ? 0 : timeRange === '30d' ? 4 : 10} />
                        <YAxis tick={{ fontSize: 12 }} tickLine={false} axisLine={false} allowDecimals={false} />
                        <Tooltip
                          formatter={(value: number, name: string) => {
                            const labels: Record<string, string> = { pending: 'Pending', paid: 'Paid', failed: 'Failed' };
                            return [value, labels[name] || name];
                          }}
                          contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }}
                        />
                        <Legend
                          formatter={(value) => {
                            const labels: Record<string, string> = { pending: 'Pending', paid: 'Paid', failed: 'Failed' };
                            return <span className="text-xs">{labels[value] || value}</span>;
                          }}
                        />
                        <Bar dataKey="paid" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="pending" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} />
                        <Bar dataKey="failed" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="flex h-[240px] items-center justify-center text-muted-foreground">No advance payment data available for this period</div>
                  )}
                </CardContent>
              </Card>
            )}
          </CollapsibleContent>
        </Collapsible>
      </div>
    </AdminLayout>
  );
};

export default Dashboard;
