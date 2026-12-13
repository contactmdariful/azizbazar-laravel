import { useAdminCourierRatings, lookupCourierRating } from '@/hooks/useAdminCourierRatings';
import { courierPhoneKey } from '@/lib/courierRating';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';
import { RefreshCw, Package, CheckCircle2, XCircle, TrendingUp, AlertTriangle, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import type { CustomerRating, CourierStats } from '@/hooks/useCustomerRating';

interface CustomerCourierRatingProps {
  phone: string;
  embedded?: boolean;
}

const CustomerCourierRating = ({ phone, embedded = false }: CustomerCourierRatingProps) => {
  const containerClass = cn('w-full min-w-0 max-w-full', embedded && 'border-0 shadow-none');
  const [query] = useAdminCourierRatings([phone]);
  const queryClient = useQueryClient();
  const rating = query.data;
  const isLoading = query.isFetching;
  const hasFetched = !query.isPending;
  const { toast } = useToast();
  const fetchRating = async () => {
    try {
      const fresh = await lookupCourierRating(courierPhoneKey(phone), true);
      if (!fresh) return;
      queryClient.setQueriesData({ queryKey: ['admin-courier-rating', courierPhoneKey(phone)] }, fresh);
      queryClient.invalidateQueries({ queryKey: ['fraud-cache-ratings'] });
      if (fresh.providerStatus) toast({ title: `${fresh.providerLabel ?? 'Courier'} rating not refreshed`, description: fresh.providerMessage, variant: 'destructive' });
    } catch {
      toast({ title: 'Courier rating unavailable', variant: 'destructive' });
    }
  };

  const getRatingColor = (r: number) => {
    if (r >= 80) return 'text-emerald-600 dark:text-emerald-400';
    if (r >= 50) return 'text-amber-600 dark:text-amber-400';
    return 'text-red-600 dark:text-red-400';
  };

  const getProgressColor = (r: number) => {
    if (r >= 80) return '[&>div]:bg-emerald-500';
    if (r >= 50) return '[&>div]:bg-amber-500';
    return '[&>div]:bg-red-500';
  };

  const getWarningMessage = (r: number) => {
    if (r >= 80) return { text: 'High delivery success rate', variant: 'success' as const };
    if (r >= 50) return { text: 'Moderate delivery success rate', variant: 'warning' as const };
    return { text: 'Low delivery success rate — consider advance payment', variant: 'danger' as const };
  };

  const courierEntries = rating?.courierData
    ? Object.entries(rating.courierData).filter((entry): entry is [string, CourierStats] => !!entry[1] && (entry[1].total > 0 || (entry[1].volume ?? 0) > 0 || (entry[1].rate ?? 0) > 0))
    : [];

  if (!hasFetched) {
    return (
      <Card className={containerClass}>
        <CardContent className="py-4">
          <Button
            variant="outline"
            className="w-full"
            onClick={fetchRating}
            aria-label="Refresh courier rating"
            disabled={isLoading}
          >
            {isLoading ? (
              <Loader2 className="h-4 w-4 animate-spin mr-2" />
            ) : (
              <TrendingUp className="h-4 w-4 mr-2" />
            )}
            {isLoading ? 'Checking courier history…' : 'Check courier rating'}
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <Card className={containerClass}>
        <CardHeader className="pb-3">
          <Skeleton className="h-5 w-48" />
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-16" />)}
          </div>
          <Skeleton className="h-20" />
        </CardContent>
      </Card>
    );
  }

  if (!rating) return <Alert><AlertDescription>Courier history unavailable. <Button variant="outline" size="sm" onClick={fetchRating}>Retry</Button></AlertDescription></Alert>;

  const checkedOn = rating.checkedAt ? new Date(rating.checkedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  const n = rating.normalized;
  const warning = rating.stale ? { text: `${rating.providerMessage ?? 'The rating provider did not answer.'} Showing the last verified ${rating.providerLabel ?? ''} rating${checkedOn ? ` from ${checkedOn}` : ''}.`, variant: 'warning' as const }
    : rating.isFallback && rating.providerMessage ? { text: `${rating.providerMessage} Showing our own order history only — not a fraud signal.`, variant: 'warning' as const }
    : rating.isFallback ? { text: `Courier history could not be verified${rating.providerMessage ? ` (${rating.providerMessage})` : ''}.`, variant: 'warning' as const } : rating.source === 'new_customer' ? { text: `No ${rating.providerLabel ?? 'courier'} history found — new customer, not a fraud signal.`, variant: 'warning' as const } : getWarningMessage(rating.rating);

  return (
    <Card className={containerClass}>
      <CardHeader className={cn('pb-3', embedded && 'px-0 pt-0')}>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <CardTitle className="min-w-0 text-base sm:text-lg flex items-center gap-2">
            <TrendingUp className="h-4 w-4 shrink-0" />
            Customer courier rating
          </CardTitle>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            onClick={fetchRating}
            aria-label="Refresh courier rating"
            disabled={isLoading}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
          </Button>
        </div>
      </CardHeader>
      <CardContent className={cn('min-w-0 space-y-4', embedded && 'px-0 pb-0')}>
        {/* Summary Stats */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded-lg border p-2.5 text-center">
            <Package className="h-3.5 w-3.5 mx-auto mb-1 text-muted-foreground" />
            <div className="text-lg font-bold">{rating.totalDeliveries}</div>
            <div className="text-[10px] text-muted-foreground">Known outcomes</div>
          </div>
          <div className="rounded-lg border p-2.5 text-center border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20">
            <CheckCircle2 className="h-3.5 w-3.5 mx-auto mb-1 text-emerald-600 dark:text-emerald-400" />
            <div className="text-lg font-bold text-emerald-700 dark:text-emerald-300">{rating.successfulDeliveries}</div>
            <div className="text-[10px] text-muted-foreground">Delivered</div>
          </div>
          <div className="rounded-lg border p-2.5 text-center border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/20">
            <XCircle className="h-3.5 w-3.5 mx-auto mb-1 text-red-600 dark:text-red-400" />
            <div className="text-lg font-bold text-red-700 dark:text-red-300">{rating.failedDeliveries}</div>
            <div className="text-[10px] text-muted-foreground">Cancelled</div>
          </div>
          <div className="rounded-lg border p-2.5 text-center">
            <TrendingUp className="h-3.5 w-3.5 mx-auto mb-1 text-muted-foreground" />
            <div className={cn("text-lg font-bold", getRatingColor(rating.rating))}>{rating.source === 'new_customer' ? '—' : `${rating.rating}%`}</div>
            <div className="text-[10px] text-muted-foreground">Success rate</div>
          </div>
        </div>

        <p className="text-xs text-muted-foreground break-words">
          Provider: <span className="font-medium text-foreground">{rating.providerLabel ?? 'Courier API'}</span>
          {rating.fallbackUsed && ' (fallback)'}{checkedOn && ` · checked ${checkedOn}`}{rating.cached && ' · saved result'}
        </p>
        {n && (
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-4">
            {([['Return rate', n.return_rate === null ? null : `${n.return_rate}%`], ['Volume', n.volume_range], ['Risk level', n.risk_label], ['Fraud reports', n.total_reports]] as const).map(([label, value]) => (
              <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="font-medium">{value === null || value === undefined ? 'Not provided' : String(value)}</dd></div>
            ))}
          </dl>
        )}

        {/* Progress Bar */}
        <div className="space-y-1.5">
          <Progress value={rating.rating} className={cn("h-2.5", getProgressColor(rating.rating))} />
        </div>

        {/* Courier Breakdown Table */}
        {courierEntries.length > 0 && (
          <div className="min-w-0 max-w-full rounded-lg border overflow-hidden">
            <Table className="min-w-[380px]">
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead className="text-xs h-8 font-semibold">Courier</TableHead>
                  <TableHead className="text-xs h-8 text-center font-semibold">Parcels</TableHead>
                  <TableHead className="text-xs h-8 text-center font-semibold">Delivered</TableHead>
                  <TableHead className="text-xs h-8 text-center font-semibold">Cancelled</TableHead>
                  <TableHead className="text-xs h-8 text-center font-semibold">Rate</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {courierEntries.map(([name, stats]) => {
                  const rate = stats.rate ?? (stats.total > 0 ? Math.round((stats.success / stats.total) * 100) : null);
                  return (
                    <TableRow key={name}>
                      <TableCell className="py-2 text-xs font-medium capitalize">{name}</TableCell>
                      <TableCell className="py-2 text-xs text-center">{stats.countsAvailable === false && !stats.volume ? '—' : stats.volume ?? stats.total}</TableCell>
                      <TableCell className="py-2 text-xs text-center text-emerald-600 dark:text-emerald-400">{stats.countsAvailable === false ? '—' : stats.success}</TableCell>
                      <TableCell className="py-2 text-xs text-center text-red-600 dark:text-red-400">{stats.countsAvailable === false ? '—' : stats.cancel}</TableCell>
                      <TableCell className="py-2 text-xs text-center">
                        <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0", getRatingColor(rate ?? 50))}>
                          {rate === null ? '—' : `${Math.round(rate)}%`}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}

        {/* Warning/Info Alert */}
        <Alert className={cn(
          "py-2",
          warning.variant === 'success' && 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20',
          warning.variant === 'warning' && 'border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20',
          warning.variant === 'danger' && 'border-red-200 dark:border-red-900 bg-red-50/50 dark:bg-red-950/20',
        )}>
          <AlertTriangle className={cn(
            "h-3.5 w-3.5",
            warning.variant === 'success' && 'text-emerald-600 dark:text-emerald-400',
            warning.variant === 'warning' && 'text-amber-600 dark:text-amber-400',
            warning.variant === 'danger' && 'text-red-600 dark:text-red-400',
          )} />
          <AlertDescription className="text-xs break-words">
            {warning.text}
            {rating.source && (
              <span className="text-muted-foreground ml-1">
                (Source: {rating.providerLabel ?? (rating.source === 'internal' ? 'Internal' : 'Courier API')})
              </span>
            )}
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  );
};

export default CustomerCourierRating;
