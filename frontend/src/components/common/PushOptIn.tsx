import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Bell, Loader2 } from 'lucide-react';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { toast } from 'sonner';

/** Small "enable notifications" control. Renders nothing once granted/denied/unsupported so it
 * doesn't clutter the UI after the one-time choice. Drop into the storefront, reseller dashboard
 * and admin header — the backend tags the subscription by audience automatically. */
const PushOptIn = ({ label = 'Notifications on', className = '', iconOnly = false }: { label?: string; className?: string; iconOnly?: boolean }) => {
  const { supported, permission, subscribing, subscribe } = usePushNotifications();
  const [dismissed, setDismissed] = useState(false);

  if (!supported || permission !== 'default' || dismissed) return null;

  const onClick = async () => {
    const ok = await subscribe();
    if (ok) toast.success('Notifications enabled');
    else toast.error('Could not enable notifications');
    setDismissed(true);
  };

  if (iconOnly) {
    return (
      <Button size="icon" variant="ghost" className={className} onClick={onClick} disabled={subscribing} aria-label={label} title={label}>
        {subscribing ? <Loader2 className="h-5 w-5 animate-spin" /> : <Bell className="h-5 w-5" />}
      </Button>
    );
  }

  return (
    <Button variant="outline" size="sm" className={className} onClick={onClick} disabled={subscribing}>
      {subscribing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bell className="mr-2 h-4 w-4" />}
      {label}
    </Button>
  );
};

export default PushOptIn;
