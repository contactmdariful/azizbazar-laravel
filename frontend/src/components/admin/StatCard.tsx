import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StatCardProps {
  title: string;
  value: string | number;
  icon: React.ElementType;
  description?: string;
  trend?: {
    value: number;
    label?: string;
  };
  isLoading?: boolean;
  variant?: 'default' | 'success' | 'warning' | 'danger';
}

const variantStyles = {
  default: 'bg-card',
  success: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900',
  warning: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900',
  danger: 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900',
};

const iconVariantStyles = {
  default: 'bg-muted text-muted-foreground',
  success: 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400',
  warning: 'bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400',
  danger: 'bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400',
};

const StatCard = ({
  title,
  value,
  icon: Icon,
  description,
  trend,
  isLoading,
  variant = 'default',
}: StatCardProps) => {
  const TrendIcon = trend 
    ? trend.value > 0 
      ? TrendingUp 
      : trend.value < 0 
        ? TrendingDown 
        : Minus
    : null;

  const trendColor = trend
    ? trend.value > 0
      ? 'text-emerald-600 dark:text-emerald-400'
      : trend.value < 0
        ? 'text-red-600 dark:text-red-400'
        : 'text-muted-foreground'
    : '';

  const trendPillStyle = trend
    ? trend.value > 0
      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
      : trend.value < 0
        ? 'bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300'
        : 'bg-muted text-muted-foreground'
    : '';

  return (
    <Card className={cn('overflow-hidden transition-shadow hover:shadow-md', variantStyles[variant])}>
      <CardContent className="p-3 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground sm:text-sm truncate">{title}</p>
          <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg sm:h-9 sm:w-9', iconVariantStyles[variant])}>
            <Icon className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
          </span>
        </div>

        {isLoading ? (
          <div className="mt-3 space-y-2">
            <Skeleton className="h-8 w-28" />
            <Skeleton className="h-4 w-36" />
          </div>
        ) : (
          <div className="mt-2">
            <p className="text-xl font-bold tracking-tight tabular-nums sm:text-[26px]">{value}</p>
            <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
              {description && <span className="truncate">{description}</span>}
              {trend && TrendIcon && (
                <span className={cn('inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-semibold', trendPillStyle)}>
                  <TrendIcon className="h-3 w-3" aria-hidden />
                  {Math.abs(trend.value)}%
                </span>
              )}
              {trend?.label && <span className="hidden sm:inline">{trend.label}</span>}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default StatCard;
