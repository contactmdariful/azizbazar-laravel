import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const base64Safe = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64Safe);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Shared web-push opt-in for all three surfaces (storefront, reseller, admin). The backend infers
 * the audience (customer/reseller/staff) from the caller, so this hook doesn't need to pass one. */
export function usePushNotifications() {
  const [supported] = useState(() => 'serviceWorker' in navigator && 'PushManager' in window);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => (('Notification' in window) ? Notification.permission : 'unsupported'));
  const [subscribing, setSubscribing] = useState(false);

  useEffect(() => {
    if (!supported) return;
    navigator.serviceWorker.ready.then(async (reg) => {
      const existing = await reg.pushManager.getSubscription();
      if (existing && Notification.permission === 'granted') setPermission('granted');
    }).catch(() => {});
  }, [supported]);

  const subscribe = useCallback(async () => {
    if (!supported) return false;
    setSubscribing(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') return false;
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const { data: keyData, error: keyErr } = await (supabase as any).functions.invoke('push-notifications', { body: { action: 'vapid_public_key' } });
        if (keyErr || !keyData?.public_key) throw new Error(keyData?.error || 'Could not load push key');
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(keyData.public_key) });
      }
      const { error } = await (supabase as any).functions.invoke('push-notifications', { body: { action: 'subscribe', subscription: sub.toJSON(), user_agent: navigator.userAgent } });
      if (error) throw error;
      return true;
    } finally {
      setSubscribing(false);
    }
  }, [supported]);

  return { supported, permission, subscribing, subscribe };
}
