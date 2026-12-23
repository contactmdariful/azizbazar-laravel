import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
  BarChart3,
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
  PackageCheck,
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

const LOW_STOCK_THRESHOLD = 5;

const CHART_COLORS = [
  'hsl(var(--primary))',
  'hsl(var(--chart-2))',
  'hsl(var(--chart-3))',
  'hsl(var(--chart-4))',
  'hsl(var(--chart-5))',
];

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

/** Compact operational tile — denser than StatCard, for the "Needs attention" / today's-activity rows. */
const CompactTile = ({
  label,
  value,
  icon: Icon,
  tone = 'default',
  isLoading,
  to,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  tone?: 'default' | 'info' | 'warning' | 'success' | 'danger';
  isLoading?: boolean;
  to?: string;
}) => {
  const toneStyles: Record<string, string> = {
    default: 'bg-muted text-muted-foreground',
    info: 'bg-blue-100 text-blue-600 dark:bg-blue-900/40 dark:text-blue-400',
    warning: 'bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-400',
    success: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400',
    danger: 'bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400',
  };

  const content = (
    <div className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2.5 hover:shadow-sm transition-shadow">
      <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-md', toneStyles[tone])}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        {isLoading ? (
          <Skeleton className="h-5 w-10" />
        ) : (
          <p className="text-lg font-bold leading-tight tabular-nums">{value}</p>
        )}
        <p className="text-[11px] text-muted-foreground truncate">{label}</p>
      </div>
    </div>
  );

  return to ? <Link to={to} className="block">{content}</Link> : content;
};

const Dashboard = () => {
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d'>('30d');
  const greeting = getGreeting();
  const GreetingIcon = greeting.icon;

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

  const { data: orderStats, isLoading: ordersLoading } = useQuery({
    queryKey: ['admin-order-stats'],
    queryFn: async () => {
      const { data: orders, error } = await supabase
        .from('orders')
        .select('id, status, total, created_at, is_flagged')
        .eq('is_deleted', false);

      if (error) throw error;

      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const todayOrdersList = orders?.filter(
        (o) => new Date(o.created_at) >= today
      ) || [];
      
      const todayOrders = todayOrdersList.length;
      const todaySales = todayOrdersList.reduce((sum, o) => sum + Number(o.total), 0);
      const todayDeliveredRevenue = todayOrdersList
        .filter((o) => o.status === 'delivered')
        .reduce((sum, o) => sum + Number(o.total), 0);
      const todayPending = todayOrdersList.filter((o) => o.status === 'pending').length;
      const todayConfirmed = todayOrdersList.filter((o) => o.status === 'confirmed').length;
      const todayDelivered = todayOrdersList.filter((o) => o.status === 'delivered').length;

      const pending = orders?.filter((o) => o.status === 'pending').length || 0;
      const confirmed = orders?.filter((o) => o.status === 'confirmed').length || 0;
      const shipped = orders?.filter((o) => o.status === 'shipped').length || 0;
      const delivered = orders?.filter((o) => o.status === 'delivered').length || 0;
      const abandoned = orders?.filter((o) => o.status === 'abandoned').length || 0;
      const flagged = orders?.filter((o) => o.is_flagged).length || 0;

      const totalRevenue = orders
        ?.filter((o) => o.status === 'delivered')
        .reduce((sum, o) => sum + Number(o.total), 0) || 0;

      const nonAbandonedOrders = orders?.filter((o) => o.status !== 'abandoned') || [];
      const aov = nonAbandonedOrders.length > 0
        ? Math.round(nonAbandonedOrders.reduce((sum, o) => sum + Number(o.total), 0) / nonAbandonedOrders.length)
        : 0;

      const conversionRate = nonAbandonedOrders.length > 0
        ? Math.round((delivered / nonAbandonedOrders.length) * 100)
        : 0;

      return {
        total: orders?.length || 0,
        todayOrders,
        todaySales,
        todayDeliveredRevenue,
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

  // Today's profit query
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

      const cost = items?.reduce((sum, item) => sum + (Number(item.cost_price || 0) * item.quantity), 0) || 0;

      return { revenue, cost, profit: revenue - cost };
    },
  });

  // Trend comparison data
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

      const currentOrders = allOrders?.filter((o) => {
        const d = new Date(o.created_at);
        return d >= currStart && d <= currEnd;
      }) || [];
      const previousOrders = allOrders?.filter((o) => {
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

  // Recent orders
  const { data: recentOrders, isLoading: recentOrdersLoading } = useQuery({
    queryKey: ['admin-recent-orders'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('orders')
        .select('id, order_number, customer_name, total, status, created_at')
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) throw error;
      return data;
    },
  });

  // Revenue trend data
  const { data: revenueTrendData, isLoading: revenueTrendLoading } = useQuery({
    queryKey: ['admin-revenue-trend', timeRange],
    queryFn: async () => {
      const { start, end, days } = getDateRange();
      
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
        
        const dayOrders = orders?.filter((o) => {
          const orderDate = new Date(o.created_at);
          return orderDate >= dayStart && orderDate <= dayEnd;
        }) || [];

        const revenue = dayOrders
          .filter((o) => o.status === 'delivered')
          .reduce((sum, o) => sum + Number(o.total), 0);

        return {
          date: format(date, 'MMM dd'),
          revenue,
          orders: dayOrders.length,
        };
      });
    },
  });

  // Top products data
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

      const productMap = new Map<string, { name: string; quantity: number; revenue: number }>();
      
      orderItems?.forEach((item) => {
        const existing = productMap.get(item.product_id);
        if (existing) {
          existing.quantity += item.quantity;
          existing.revenue += Number(item.total);
        } else {
          productMap.set(item.product_id, {
            name: item.product_name,
            quantity: item.quantity,
            revenue: Number(item.total),
          });
        }
      });

      return Array.from(productMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5);
    },
  });

  // Order status distribution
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

      const statusCounts = orders?.reduce((acc, order) => {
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
        .select(`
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
        `)
        .eq('products.is_active', true)
        .lte('stock', LOW_STOCK_THRESHOLD)
        .order('stock', { ascending: true })
        .limit(10);

      if (error) throw error;
      return data;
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

  // Order limit blocked stats
  const { data: orderLimitStats, isLoading: orderLimitLoading } = useQuery({
    queryKey: ['admin-order-limit-stats'],
    queryFn: async () => {
      const { count: totalBlocked } = await supabase
        .from('order_limit_notifications')
        .select('*', { count: 'exact', head: true });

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

  // Advance payment statistics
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

  // Recent pending advance payment orders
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

  // Recent failed advance payment orders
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

  // Advance payment trend data
  const { data: advancePaymentTrendData, isLoading: advancePaymentTrendLoading } = useQuery({
    queryKey: ['admin-advance-payment-trend', timeRange],
    queryFn: async () => {
      const { start, end, days } = getDateRange();
      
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
        
        const dayOrders = orders?.filter((o) => {
          const orderDate = new Date(o.created_at);
          return orderDate >= dayStart && orderDate <= dayEnd;
        }) || [];

        return {
          date: format(date, 'MMM dd'),
          pending: dayOrders.filter((o) => o.advance_payment_status === 'pending').length,
          paid: dayOrders.filter((o) => o.advance_payment_status === 'paid').length,
          failed: dayOrders.filter((o) => o.advance_payment_status === 'failed').length,
          paidAmount: dayOrders
            .filter((o) => o.advance_payment_status === 'paid')
            .reduce((sum, o) => sum + Number(o.advance_payment_amount || 0), 0),
        };
      });
    },
  });

  // Revenue by Zone data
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

      const insideDhaka = orders?.filter(o => o.shipping_zone === 'inside_dhaka') || [];
      const outsideDhaka = orders?.filter(o => o.shipping_zone === 'outside_dhaka') || [];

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
        }
      };
    },
  });

  const periodRevenue = revenueTrendData?.reduce((sum, d) => sum + d.revenue, 0) || 0;
  const periodOrders = revenueTrendData?.reduce((sum, d) => sum + d.orders, 0) || 0;

  return (
    <AdminLayout>
      <div className="space-y-6">
        {/* Welcome Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <GreetingIcon className="h-6 w-6 text-amber-500" />
              <h1 className="text-2xl font-bold tracking-tight">{greeting.text}, Admin</h1>
            </div>
            <p className="text-sm text-muted-foreground">{getBanglaDate()}</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Link to="/admin/orders">
              <Button size="sm" className="gap-1.5 rounded-full">
                <Plus className="h-3.5 w-3.5" />
                New Order
              </Button>
            </Link>
            <Link to="/admin/products">
              <Button size="sm" variant="outline" className="gap-1.5 rounded-full">
                <Package className="h-3.5 w-3.5" />
                Add Product
              </Button>
            </Link>
            <Link to="/admin/orders">
              <Button size="sm" variant="outline" className="gap-1.5 rounded-full">
                <ShoppingCart className="h-3.5 w-3.5" />
                Orders
              </Button>
            </Link>
            <Link to="/admin/inventory">
              <Button size="sm" variant="outline" className="gap-1.5 rounded-full">
                <PackageX className="h-3.5 w-3.5" />
                Inventory
              </Button>
            </Link>
            <Link to="/admin/customers">
              <Button size="sm" variant="outline" className="gap-1.5 rounded-full">
                <Users className="h-3.5 w-3.5" />
                Customers
              </Button>
            </Link>
            <Link to="/admin/reports">
              <Button size="sm" variant="outline" className="gap-1.5 rounded-full">
                <FileText className="h-3.5 w-3.5" />
                Reports
              </Button>
            </Link>
            <Select value={timeRange} onValueChange={(v) => setTimeRange(v as typeof timeRange)}>
              <SelectTrigger className="w-36 h-9">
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

        {/* Needs attention — Zabely-style compact operational tiles */}
        <Card className="bg-muted/30">
          <CardHeader className="pb-2 pt-4">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm font-semibold text-muted-foreground">Needs attention</CardTitle>
              {!ordersLoading && (
                <Badge variant="secondary" className="text-xs font-normal">
                  {(orderStats?.todayPending || 0) + (orderStats?.confirmed || 0) + (orderStats?.shipped || 0)} waiting
                </Badge>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-0 pb-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              <CompactTile
                label="New orders"
                value={orderStats?.todayPending ?? 0}
                icon={BellIcon}
                tone="warning"
                isLoading={ordersLoading}
                to="/admin/orders?status=pending"
              />
              <CompactTile
                label="Incomplete"
                value={orderStats?.abandoned ?? 0}
                icon={Clock}
                tone="default"
                isLoading={ordersLoading}
                to="/admin/returns"
              />
              <CompactTile
                label="To ship"
                value={orderStats?.confirmed ?? 0}
                icon={PackageCheck}
                tone="info"
                isLoading={ordersLoading}
                to="/admin/orders?status=confirmed"
              />
              <CompactTile
                label="In transit"
                value={orderStats?.shipped ?? 0}
                icon={Truck}
                tone="info"
                isLoading={ordersLoading}
                to="/admin/orders?status=shipped"
              />
              <CompactTile
                label="Delivered today"
                value={orderStats?.todayDelivered ?? 0}
                icon={CheckCircle}
                tone="success"
                isLoading={ordersLoading}
                to="/admin/orders?status=delivered"
              />
            </div>
          </CardContent>
        </Card>

        {/* Today's activity — second compact-tile row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <CompactTile
            label="Orders today"
            value={orderStats?.todayOrders ?? 0}
            icon={ShoppingCart}
            isLoading={ordersLoading}
          />
          <CompactTile
            label="Today's order value"
            value={`৳${(orderStats?.todaySales ?? 0).toLocaleString()}`}
            icon={Wallet}
            isLoading={ordersLoading}
          />
          <CompactTile
            label="Confirmed today"
            value={orderStats?.todayConfirmed ?? 0}
            icon={CheckCircle}
            tone="success"
            isLoading={ordersLoading}
          />
          <CompactTile
            label="Today's profit"
            value={`৳${(todayProfit?.profit ?? 0).toLocaleString()}`}
            icon={DollarSign}
            tone="success"
            isLoading={todayProfitLoading}
          />
        </div>

        {/* Highlighted Quick Stats */}
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
          <Link to="/admin/orders?status=pending" className="block">
            <Card className="border-2 border-amber-400 bg-gradient-to-br from-amber-50 to-amber-100/50 dark:from-amber-950/40 dark:to-amber-900/20 hover:shadow-lg transition-all cursor-pointer group">
              <CardContent className="pt-4 sm:pt-6 pb-4">
                {ordersLoading ? (
                  <Skeleton className="h-20 w-full" />
                ) : (
                  <div className="flex items-center gap-3 sm:gap-4">
                    <div className="flex-1 min-w-0 space-y-0.5 sm:space-y-1">
                      <p className="text-xs sm:text-sm font-medium text-amber-700 dark:text-amber-400">Pending Orders</p>
                      <p className="text-2xl sm:text-4xl font-bold text-amber-800 dark:text-amber-300">{orderStats?.pending || 0}</p>
                      <p className="text-[10px] sm:text-xs text-amber-600 dark:text-amber-500 truncate">Orders waiting for confirmation</p>
                    </div>
                    <div className="shrink-0 p-2.5 sm:p-4 rounded-full bg-amber-200/50 dark:bg-amber-800/30 group-hover:scale-110 transition-transform">
                      <Clock className="h-6 w-6 sm:h-10 sm:w-10 text-amber-600 dark:text-amber-400" />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </Link>

          <Card className="border-2 border-emerald-400 bg-gradient-to-br from-emerald-50 to-emerald-100/50 dark:from-emerald-950/40 dark:to-emerald-900/20">
            <CardContent className="pt-4 sm:pt-6 pb-4">
              {ordersLoading ? (
                <Skeleton className="h-20 w-full" />
              ) : (
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="flex-1 min-w-0 space-y-0.5 sm:space-y-1">
                    <p className="text-xs sm:text-sm font-medium text-emerald-700 dark:text-emerald-400">Today's Sales</p>
                    <p className="text-2xl sm:text-4xl font-bold text-emerald-800 dark:text-emerald-300">৳{(orderStats?.todaySales || 0).toLocaleString()}</p>
                    <p className="text-[10px] sm:text-xs text-emerald-600 dark:text-emerald-500">{orderStats?.todayOrders || 0} orders today</p>
                  </div>
                  <div className="shrink-0 p-2.5 sm:p-4 rounded-full bg-emerald-200/50 dark:bg-emerald-800/30">
                    <Wallet className="h-6 w-6 sm:h-10 sm:w-10 text-emerald-600 dark:text-emerald-400" />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-2 border-violet-400 bg-gradient-to-br from-violet-50 to-violet-100/50 dark:from-violet-950/40 dark:to-violet-900/20">
            <CardContent className="pt-4 sm:pt-6 pb-4">
              {todayProfitLoading ? (
                <Skeleton className="h-20 w-full" />
              ) : (
                <div className="flex items-center gap-3 sm:gap-4">
                  <div className="flex-1 min-w-0 space-y-0.5 sm:space-y-1">
                    <p className="text-xs sm:text-sm font-medium text-violet-700 dark:text-violet-400">Today's Profit</p>
                    <p className="text-2xl sm:text-4xl font-bold text-violet-800 dark:text-violet-300">৳{(todayProfit?.profit || 0).toLocaleString()}</p>
                    <p className="text-[10px] sm:text-xs text-violet-600 dark:text-violet-500">Revenue ৳{(todayProfit?.revenue || 0).toLocaleString()} - Cost ৳{(todayProfit?.cost || 0).toLocaleString()}</p>
                  </div>
                  <div className="shrink-0 p-2.5 sm:p-4 rounded-full bg-violet-200/50 dark:bg-violet-800/30">
                    <DollarSign className="h-6 w-6 sm:h-10 sm:w-10 text-violet-600 dark:text-violet-400" />
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Main Stats with Trends */}
        <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Orders"
            value={orderStats?.total || 0}
            icon={ShoppingCart}
            description={`${orderStats?.todayOrders || 0} orders today`}
            isLoading={ordersLoading}
            trend={trendData ? { value: trendData.ordersTrend, label: 'vs prev' } : undefined}
          />
          <StatCard
            title="Total Revenue"
            value={`৳${orderStats?.totalRevenue?.toLocaleString() || 0}`}
            icon={TrendingUp}
            description="From delivered orders"
            isLoading={ordersLoading}
            trend={trendData ? { value: trendData.revenueTrend, label: 'vs prev' } : undefined}
          />
          <StatCard
            title="Avg Order Value"
            value={`৳${orderStats?.aov?.toLocaleString() || 0}`}
            icon={BarChart3}
            description="Per order average"
            isLoading={ordersLoading}
          />
          <StatCard
            title="Conversion Rate"
            value={`${orderStats?.conversionRate || 0}%`}
            icon={Target}
            description="Delivered / Total"
            isLoading={ordersLoading}
            variant={
              (orderStats?.conversionRate || 0) >= 50 ? 'success' :
              (orderStats?.conversionRate || 0) >= 25 ? 'warning' : 'danger'
            }
          />
        </div>

        <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
          <StatCard
            title="Total Products"
            value={productStats?.total || 0}
            icon={Package}
            description={`${productStats?.featured || 0} featured`}
            isLoading={productsLoading}
          />
          <StatCard
            title="Total Customers"
            value={customerStats?.total || 0}
            icon={Users}
            description={`${customerStats?.blocked || 0} blocked`}
            isLoading={customersLoading}
          />
          <Link to="/admin/orders" className="block col-span-2 sm:col-span-1">
            <StatCard
              title="Incomplete"
              value={orderStats?.abandoned || 0}
              icon={PhoneCall}
              description="Potential recovery"
              isLoading={ordersLoading}
              variant="warning"
            />
          </Link>
          <StatCard
            title="Flagged Orders"
            value={orderStats?.flagged || 0}
            icon={AlertTriangle}
            description="Requires attention"
            isLoading={ordersLoading}
            variant={(orderStats?.flagged || 0) > 0 ? 'danger' : 'default'}
          />
        </div>

        {/* Order Limit Stats */}
        <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-3">
          <StatCard
            title="Order Limit Blocked"
            value={orderLimitStats?.total || 0}
            icon={PackageX}
            description={`${orderLimitStats?.today || 0} today`}
            isLoading={orderLimitLoading}
            variant={(orderLimitStats?.total || 0) > 0 ? 'warning' : 'default'}
          />
          <StatCard
            title="Pending Notifications"
            value={orderLimitStats?.pendingNotify || 0}
            icon={Clock}
            description="SMS not yet sent"
            isLoading={orderLimitLoading}
            variant={(orderLimitStats?.pendingNotify || 0) > 0 ? 'warning' : 'default'}
          />
          <StatCard
            title="Notified Customers"
            value={(orderLimitStats?.total || 0) - (orderLimitStats?.pendingNotify || 0)}
            icon={CheckCircle}
            description="Cooldown SMS sent"
            isLoading={orderLimitLoading}
            variant="success"
          />
        </div>

        {/* Advance Payment Stats */}
        <Card className="border-l-4 border-l-orange-500">
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base">
                <CreditCard className="h-5 w-5 text-orange-500" />
                Advance Payment Overview
              </CardTitle>
              {(advancePaymentStats?.pending || 0) > 0 && (
                <Link to="/admin/orders?advance_payment=pending">
                  <Button size="sm" variant="outline" className="text-orange-600 border-orange-300 hover:bg-orange-50">
                    View Pending ({advancePaymentStats?.pending})
                  </Button>
                </Link>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {advancePaymentLoading ? (
              <Skeleton className="h-16 w-full" />
            ) : (advancePaymentStats?.total || 0) > 0 ? (
              <div className="grid grid-cols-2 gap-2 sm:gap-4 sm:grid-cols-4">
                <div className="text-center p-3 rounded-lg bg-orange-50 dark:bg-orange-950/20">
                  <div className="text-2xl font-bold text-orange-600">{advancePaymentStats?.pending || 0}</div>
                  <div className="text-xs text-muted-foreground">Pending</div>
                  <div className="text-xs text-orange-600 font-medium mt-1">৳{advancePaymentStats?.pendingAmount?.toLocaleString() || 0}</div>
                </div>
                <div className="text-center p-3 rounded-lg bg-green-50 dark:bg-green-950/20">
                  <div className="text-2xl font-bold text-green-600">{advancePaymentStats?.paid || 0}</div>
                  <div className="text-xs text-muted-foreground">Paid</div>
                  <div className="text-xs text-green-600 font-medium mt-1">৳{advancePaymentStats?.paidAmount?.toLocaleString() || 0}</div>
                </div>
                <div className="text-center p-3 rounded-lg bg-red-50 dark:bg-red-950/20">
                  <div className="text-2xl font-bold text-red-600">{advancePaymentStats?.failed || 0}</div>
                  <div className="text-xs text-muted-foreground">Failed</div>
                </div>
                <div className="text-center p-3 rounded-lg bg-muted">
                  <div className="text-2xl font-bold">{advancePaymentStats?.total || 0}</div>
                  <div className="text-xs text-muted-foreground">Total Required</div>
                </div>
              </div>
            ) : (
              <div className="text-center py-4 text-muted-foreground text-sm">
                No advance payments required yet
              </div>
            )}
          </CardContent>
        </Card>

        {/* Pending & Failed Advance Payment Orders */}
        {((pendingAdvanceOrders?.length || 0) > 0 || (failedAdvanceOrders?.length || 0) > 0) && (
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="border-l-4 border-l-orange-500">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Clock className="h-5 w-5 text-orange-500" />
                    Pending Payments
                  </CardTitle>
                  <Link to="/admin/orders?advance_payment=pending">
                    <Button size="sm" variant="ghost">View All</Button>
                  </Link>
                </div>
              </CardHeader>
              <CardContent>
                {pendingAdvanceLoading ? (
                  <Skeleton className="h-32 w-full" />
                ) : (pendingAdvanceOrders?.length || 0) > 0 ? (
                  <div className="space-y-3">
                    {pendingAdvanceOrders?.map((order) => (
                      <Link key={order.id} to={`/admin/orders?advance_payment=pending`} className="flex items-center justify-between p-3 rounded-lg bg-orange-50 dark:bg-orange-950/20 hover:bg-orange-100 dark:hover:bg-orange-950/40 transition-colors">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-medium">{order.order_number}</span>
                            <Badge variant="outline" className="text-xs">{STATUS_LABELS[order.status] || order.status}</Badge>
                          </div>
                          <div className="text-sm text-muted-foreground truncate">{order.customer_name} • {order.customer_phone}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-medium text-orange-600">৳{order.advance_payment_amount?.toLocaleString() || 0}</div>
                          <div className="text-xs text-muted-foreground">{format(new Date(order.created_at), 'MMM dd, HH:mm')}</div>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-6 text-muted-foreground text-sm">
                    <CheckCircle className="h-8 w-8 mx-auto mb-2 text-green-500" />
                    No pending payments
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-l-4 border-l-red-500">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <AlertTriangle className="h-5 w-5 text-red-500" />
                    Failed Payments
                  </CardTitle>
                  <Link to="/admin/orders?advance_payment=failed">
                    <Button size="sm" variant="ghost">View All</Button>
                  </Link>
                </div>
              </CardHeader>
              <CardContent>
                {failedAdvanceLoading ? (
                  <Skeleton className="h-32 w-full" />
                ) : (failedAdvanceOrders?.length || 0) > 0 ? (
                  <div className="space-y-3">
                    {failedAdvanceOrders?.map((order) => (
                      <Link key={order.id} to={`/admin/orders?advance_payment=failed`} className="flex items-center justify-between p-3 rounded-lg bg-red-50 dark:bg-red-950/20 hover:bg-red-100 dark:hover:bg-red-950/40 transition-colors">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-sm font-medium">{order.order_number}</span>
                            <Badge variant="destructive" className="text-xs">Failed</Badge>
                          </div>
                          <div className="text-sm text-muted-foreground truncate">{order.customer_name} • {order.customer_phone}</div>
                        </div>
                        <div className="text-right">
                          <div className="font-medium text-red-600">৳{order.advance_payment_amount?.toLocaleString() || 0}</div>
                          <div className="text-xs text-muted-foreground">{format(new Date(order.created_at), 'MMM dd, HH:mm')}</div>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-6 text-muted-foreground text-sm">
                    <CheckCircle className="h-8 w-8 mx-auto mb-2 text-green-500" />
                    No failed payments
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {/* Recent Orders Table */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold flex items-center gap-2">
              <ShoppingCart className="h-5 w-5" />
              Recent Orders
            </h3>
            <Link to="/admin/orders">
              <Button size="sm" variant="outline" className="gap-1.5">
                View All Orders
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
          <Card>
            <CardContent className="p-0">
              {recentOrdersLoading ? (
                <div className="p-6"><Skeleton className="h-48 w-full" /></div>
              ) : recentOrders && recentOrders.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order #</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentOrders.map((order) => (
                      <TableRow key={order.id}>
                        <TableCell>
                          <Link to={`/admin/orders`} className="font-mono text-sm font-medium hover:underline text-primary">
                            {order.order_number}
                          </Link>
                        </TableCell>
                        <TableCell className="text-sm">{order.customer_name}</TableCell>
                        <TableCell className="text-right font-medium">৳{Number(order.total).toLocaleString()}</TableCell>
                        <TableCell>
                          <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_BADGE_CLASSES[order.status] || ''}`}>
                            {STATUS_LABELS[order.status] || order.status}
                          </span>
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">
                          {format(new Date(order.created_at), 'MMM dd, HH:mm')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="p-6 text-center text-muted-foreground">No orders yet</div>
              )}
            </CardContent>
          </Card>
        </div>

        <Separator />

        {/* Charts Section */}
        <div>
          <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <BarChart3 className="h-5 w-5" />
            Analytics & Charts
          </h3>
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Revenue Trend Chart */}
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-5 w-5 text-primary" />
                    Revenue Trend
                  </CardTitle>
                  <p className="text-sm text-muted-foreground mt-1">
                    Period total: ৳{periodRevenue.toLocaleString()} from {periodOrders} orders
                  </p>
                </div>
              </CardHeader>
              <CardContent>
                {revenueTrendLoading ? (
                  <Skeleton className="h-[300px] w-full" />
                ) : revenueTrendData && revenueTrendData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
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
                        formatter={(value: number, name: string) => [
                          name === 'revenue' ? `৳${value.toLocaleString()}` : value,
                          name === 'revenue' ? 'Revenue' : 'Orders'
                        ]}
                        contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }}
                      />
                      <Area type="monotone" dataKey="revenue" stroke="hsl(var(--primary))" strokeWidth={2} fill="url(#revenueGradient)" />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">No data available for this period</div>
                )}
              </CardContent>
            </Card>

            {/* Top Products Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Top Products</CardTitle>
                <p className="text-sm text-muted-foreground">By revenue in selected period</p>
              </CardHeader>
              <CardContent>
                {topProductsLoading ? (
                  <Skeleton className="h-[250px] w-full" />
                ) : topProductsData && topProductsData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <BarChart data={topProductsData} layout="vertical">
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" horizontal={false} />
                      <XAxis type="number" tick={{ fontSize: 12 }} tickFormatter={(value) => `৳${value}`} />
                      <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={100} tickFormatter={(value) => value.length > 15 ? `${value.slice(0, 15)}...` : value} />
                      <Tooltip formatter={(value: number) => [`৳${value.toLocaleString()}`, 'Revenue']} contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }} />
                      <Bar dataKey="revenue" fill="hsl(var(--primary))" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[250px] flex items-center justify-center text-muted-foreground">No product data available</div>
                )}
              </CardContent>
            </Card>

            {/* Order Status Distribution */}
            <Card>
              <CardHeader>
                <CardTitle>Order Status Distribution</CardTitle>
                <p className="text-sm text-muted-foreground">Orders in selected period</p>
              </CardHeader>
              <CardContent>
                {orderStatusLoading ? (
                  <Skeleton className="h-[250px] w-full" />
                ) : orderStatusData && orderStatusData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <PieChart>
                      <Pie data={orderStatusData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={2} dataKey="value">
                        {orderStatusData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value: number, name: string) => [value, name]} contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }} />
                      <Legend formatter={(value) => <span className="text-sm">{value}</span>} />
                    </PieChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[250px] flex items-center justify-center text-muted-foreground">No order data available</div>
                )}
              </CardContent>
            </Card>

            {/* Revenue by Zone */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Truck className="h-5 w-5" />
                  Revenue by Zone
                </CardTitle>
                <p className="text-sm text-muted-foreground">Delivered orders by shipping zone</p>
              </CardHeader>
              <CardContent>
                {revenueByZoneLoading ? (
                  <Skeleton className="h-[280px] w-full" />
                ) : revenueByZoneData && revenueByZoneData.summary.totalRevenue > 0 ? (
                  <div className="grid md:grid-cols-2 gap-6">
                    <div>
                      <ResponsiveContainer width="100%" height={220}>
                        <PieChart>
                          <Pie data={revenueByZoneData.chartData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={2} dataKey="value">
                            {revenueByZoneData.chartData.map((entry, index) => (
                              <Cell key={`zone-cell-${index}`} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(value: number) => [`৳${value.toLocaleString()}`, 'Revenue']} contentStyle={{ backgroundColor: 'hsl(var(--background))', border: '1px solid hsl(var(--border))', borderRadius: '8px' }} />
                          <Legend formatter={(value) => <span className="text-sm">{value}</span>} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="space-y-4">
                      <div className="p-4 rounded-lg bg-primary/10 border border-primary/20">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-medium">ঢাকার ভেতরে</span>
                          <Badge variant="secondary">{revenueByZoneData.summary.insidePercent}%</Badge>
                        </div>
                        <div className="text-2xl font-bold text-primary">৳{revenueByZoneData.summary.insideRevenue.toLocaleString()}</div>
                        <div className="text-sm text-muted-foreground">{revenueByZoneData.summary.insideOrders} orders</div>
                      </div>
                      <div className="p-4 rounded-lg bg-chart-2/10 border border-chart-2/20">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-medium">ঢাকার বাইরে</span>
                          <Badge variant="secondary">{revenueByZoneData.summary.outsidePercent}%</Badge>
                        </div>
                        <div className="text-2xl font-bold" style={{ color: 'hsl(var(--chart-2))' }}>৳{revenueByZoneData.summary.outsideRevenue.toLocaleString()}</div>
                        <div className="text-sm text-muted-foreground">{revenueByZoneData.summary.outsideOrders} orders</div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="h-[280px] flex items-center justify-center text-muted-foreground">No delivered orders in this period</div>
                )}
              </CardContent>
            </Card>

            {/* Advance Payment Trend */}
            <Card className="lg:col-span-2">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <CreditCard className="h-5 w-5" />
                      Advance Payment Trend
                    </CardTitle>
                    <p className="text-sm text-muted-foreground mt-1">Daily breakdown of advance payment orders</p>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {advancePaymentTrendLoading ? (
                  <Skeleton className="h-[300px] w-full" />
                ) : advancePaymentTrendData && advancePaymentTrendData.some(d => d.pending > 0 || d.paid > 0 || d.failed > 0) ? (
                  <ResponsiveContainer width="100%" height={300}>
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
                      <Legend formatter={(value) => {
                        const labels: Record<string, string> = { pending: 'Pending', paid: 'Paid', failed: 'Failed' };
                        return <span className="text-sm">{labels[value] || value}</span>;
                      }} />
                      <Bar dataKey="paid" stackId="a" fill="#22c55e" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="pending" stackId="a" fill="#f59e0b" radius={[0, 0, 0, 0]} />
                      <Bar dataKey="failed" stackId="a" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-[300px] flex items-center justify-center text-muted-foreground">No advance payment data available for this period</div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        <Separator />

        {/* Order Status Grid */}
        <div>
          <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
            <CheckCircle className="h-5 w-5" />
            Order Status Overview
          </h3>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            <StatCard title="Pending" value={orderStats?.pending || 0} icon={Clock} isLoading={ordersLoading} />
            <StatCard title="Confirmed" value={orderStats?.confirmed || 0} icon={CheckCircle} isLoading={ordersLoading} />
            <StatCard title="Shipped" value={orderStats?.shipped || 0} icon={Truck} isLoading={ordersLoading} />
            <StatCard title="Delivered" value={orderStats?.delivered || 0} icon={CheckCircle} isLoading={ordersLoading} variant="success" />
            <StatCard title="Flagged" value={orderStats?.flagged || 0} icon={AlertTriangle} isLoading={ordersLoading} variant={(orderStats?.flagged || 0) > 0 ? 'danger' : 'default'} />
          </div>
        </div>

        {/* Low Stock Alerts */}
        <div>
          <div className="flex items-center gap-2 mb-4">
            <PackageX className="h-5 w-5 text-destructive" />
            <h3 className="text-lg font-semibold">Low Stock Alerts</h3>
            {lowStockItems && lowStockItems.length > 0 && (
              <Badge variant="destructive">{lowStockItems.length}</Badge>
            )}
          </div>
          <Card>
            <CardContent className="p-0">
              {lowStockLoading ? (
                <div className="p-6"><Skeleton className="h-32 w-full" /></div>
              ) : lowStockItems && lowStockItems.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Product</TableHead>
                      <TableHead>Size</TableHead>
                      <TableHead className="text-right">Stock</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStockItems.map((item: any) => {
                      const variantLabel = [item.size?.name, item.color?.name].filter(Boolean).join(' / ') || 'Default';
                      return (
                        <TableRow key={item.id}>
                          <TableCell>
                            <Link to="/admin/products" className="hover:underline text-primary">
                              {(item.products as { name_en: string }).name_en}
                            </Link>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{variantLabel}</Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Badge variant={item.stock === 0 ? 'destructive' : 'secondary'}>
                              {item.stock === 0 ? 'Out of Stock' : `${item.stock} left`}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              ) : (
                <div className="p-6 text-center text-muted-foreground">
                  <CheckCircle className="h-8 w-8 mx-auto mb-2 text-primary" />
                  <p>All products are well stocked!</p>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </AdminLayout>
  );
};

export default Dashboard;
