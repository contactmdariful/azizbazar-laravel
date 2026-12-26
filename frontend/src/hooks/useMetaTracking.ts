import { useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useMetaTrackingConfig } from './useMetaTrackingConfig';
import { advertisingAllowed } from '@/lib/adConsent';
import {
  initMetaPixel,
  setMetaConfig,
  trackMetaEvent,
  type TrackEventOptions,
} from '@/lib/metaPixel';

/**
 * Hook that initialises Meta Pixel & provides a stable `trackEvent` function.
 * Automatically fires PageView on route changes.
 */
export const useMetaTracking = () => {
  const { data: config } = useMetaTrackingConfig();
  const location = useLocation();
  const prevPathRef = useRef<string>('');
  useEffect(() => {
    const accepted = () => {
      if (advertisingAllowed()) { prevPathRef.current = location.pathname + location.search; void trackMetaEvent('PageView'); }
    };
    window.addEventListener('ad-consent-change', accepted);
    return () => window.removeEventListener('ad-consent-change', accepted);
  }, [location.pathname, location.search]);

  // Initialise pixel when config loads
  useEffect(() => {
    if (!config) {
      setMetaConfig(null);
      return;
    }

    setMetaConfig(config);

    if (config.browser_pixel_enabled && config.pixel_id) {
      initMetaPixel(config.pixel_id, undefined, config.extra_pixel_ids ?? []);
    }

    if (!advertisingAllowed() || !config.pixel_id || (!config.browser_pixel_enabled && !config.server_capi_enabled)) return;
    const currentPath = location.pathname + location.search;
    if (currentPath === prevPathRef.current) return;
    prevPathRef.current = currentPath;
    // Capture the route now, not in an uncancelled idle callback after navigation.
    const siteUrl = (config.site_url || 'https://azizbazar.com').replace(/\/$/, '');
    void trackMetaEvent('PageView', undefined, { eventSourceUrl: `${siteUrl}${currentPath}` });
  }, [location.pathname, location.search, config]);

  const trackEvent = useCallback(
    (eventName: string, customData?: Record<string, any>, options?: TrackEventOptions) => {
      trackMetaEvent(eventName, customData, options);
    },
    [],
  );

  return { trackEvent };
};
