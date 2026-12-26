import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useSiteSetting } from '@/hooks/useSiteSettingsAll';
import { CLARITY_DEFAULTS, markStaffDevice, syncClarity, type ClarityConfig } from '@/lib/clarity';
import { syncTrackingHub, useTrackingHubConfig } from '@/lib/trackingHub';

/**
 * Admin → Marketing tools on the shop (Zabely parity): Microsoft Clarity, Google Analytics 4, Google Ads,
 * Google Tag Manager and TikTok. Nothing loads unless switched on with a valid ID and the visitor allows it;
 * never on /admin or on a browser where staff have signed in.
 */
export default function StoreTracking() {
  const { pathname } = useLocation();
  const { isAdmin, isStaff, isSuperAdmin } = useAuth();
  const staff = isAdmin || isStaff || isSuperAdmin;
  const { data: clarity } = useSiteSetting<ClarityConfig>('clarity_config', CLARITY_DEFAULTS, (raw) => ({ ...CLARITY_DEFAULTS, ...(raw as Partial<ClarityConfig>) }));
  const { data: hub } = useTrackingHubConfig();
  const clarityId = clarity?.enabled ? clarity.project_id : '';
  useEffect(() => { if (staff) markStaffDevice(); }, [staff]);
  useEffect(() => { void syncClarity(pathname, clarityId); }, [pathname, clarityId, staff]);
  useEffect(() => { if (hub) void syncTrackingHub(pathname, hub); }, [pathname, hub, staff]);
  return null;
}
