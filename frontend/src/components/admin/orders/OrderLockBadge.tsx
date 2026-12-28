import { User } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import type { OrderLockHolder } from '@/hooks/useOrderLock';

/**
 * Small pill shown on an orders-list row when a DIFFERENT staff member currently has that
 * order open (`!lock.mine`), ported from Zabely's `OrderLockBadge.tsx`.
 */
export default function OrderLockBadge({ lock }: { lock: OrderLockHolder }) {
  if (lock.mine) return null;
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline" className="gap-1 text-amber-700 border-amber-300 bg-amber-50">
            <User className="h-3 w-3" />
            {lock.user_name}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>{lock.user_name} is working on this order</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
