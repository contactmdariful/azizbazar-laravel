import { Lock, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import type { OrderLockHolder } from '@/hooks/useOrderLock';

const BOSS_ROLES = ['super_admin', 'admin', 'manager'];

/**
 * Shown at the top of the order-detail view when another staff member currently has this
 * order open (a live lock from `useOrderLock`). Editing is blocked via the individual
 * action buttons/panels (see OrderDetails.tsx, OrderLifecyclePanel.tsx); this banner just
 * explains why and, for super_admin/admin/manager, offers a force-takeover.
 */
export default function OrderLockBanner({ holder, onTakeOver }: { holder: OrderLockHolder; onTakeOver: () => void }) {
  const { userRoles } = useAuth();
  const canForce = userRoles.some((r) => BOSS_ROLES.includes(r));

  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 mb-4">
      <div className="flex items-center gap-2">
        <Lock className="h-4 w-4 shrink-0" />
        <span><strong>{holder.user_name}</strong> বর্তমানে এই অর্ডারে কাজ করছেন — এডিটিং সাময়িকভাবে বন্ধ আছে।</span>
      </div>
      {canForce && (
        <Button size="sm" variant="outline" className="gap-1 border-amber-400" onClick={onTakeOver}>
          <ShieldAlert className="h-4 w-4" />টেক ওভার
        </Button>
      )}
    </div>
  );
}
