/**
 * Who is using the app. The phone keeps a device key after the first password sign-in, so closing the app
 * never logs anyone out: they only enter the PIN (or fingerprint) again.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { APP_VERSION, ApiError, appCall, setSessionLostHandler, setToken } from '@/lib/api';
import { clearBiometricPin, getItem, readBiometricPin, removeItem, saveBiometricPin, setItem } from '@/lib/store';
import { clearSavedData } from '@/lib/query';

export interface Me { id: string; full_name: string; business_name: string; email: string; phone: string }
export type Stage = 'boot' | 'signedOut' | 'needsPin' | 'locked' | 'ready';

interface Session { access_token: string; user: { id: string } }
interface Value {
  stage: Stage; me: Me | null; userId: string; message: string; biometric: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  setFirstPin: (pin: string) => Promise<void>;
  unlock: (pin: string) => Promise<void>;
  unlockWithFingerprint: () => Promise<void>;
  changePin: (current: string, next: string) => Promise<void>;
  setBiometric: (on: boolean, pin?: string) => Promise<boolean>;
  lock: () => void;
  signOut: () => Promise<void>;
  updateMe: (patch: Partial<Me>) => void;
}

const Ctx = createContext<Value | null>(null);
export const useAuth = () => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
};

const KEY = 'ab_device_key';
const PROFILE = 'ab_profile';
const BIO = 'ab_bio_on';
/** Time in the background after which the PIN is asked again. */
export const LOCK_AFTER_MS = 5 * 60_000;

const deviceName = () => {
  const c = Platform.constants as { Brand?: string; Model?: string };
  return [c?.Brand, c?.Model].filter(Boolean).join(' ') || (Platform.OS === 'ios' ? 'iPhone' : 'Android phone');
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [stage, setStage] = useState<Stage>('boot');
  const [me, setMe] = useState<Me | null>(null);
  const [userId, setUserId] = useState('');
  const [message, setMessage] = useState('');
  const [biometric, setBio] = useState(false);
  const stageRef = useRef(stage);
  stageRef.current = stage;

  useEffect(() => {
    (async () => {
      const [key, profile, bio] = await Promise.all([getItem(KEY), getItem(PROFILE), getItem(BIO)]);
      if (profile) { try { const p = JSON.parse(profile); setMe(p.me); setUserId(p.userId); } catch { /* ignore */ } }
      setBio(bio === '1');
      setStage(key ? 'locked' : 'signedOut');
    })();
  }, []);

  /** Forget this phone's sign-in (the server has revoked it, or the user signed out). */
  const wipe = useCallback(async (why = '') => {
    setToken(null);
    await Promise.all([removeItem(KEY), removeItem(PROFILE), removeItem(BIO), clearBiometricPin()]);
    qc.clear();
    await clearSavedData();
    setMe(null); setUserId(''); setBio(false); setMessage(why);
    setStage('signedOut');
  }, [qc]);

  const lock = useCallback(() => {
    if (stageRef.current !== 'ready') return;
    setToken(null);
    setStage('locked');
  }, []);
  useEffect(() => { setSessionLostHandler(lock); }, [lock]);

  useEffect(() => {
    let leftAt = 0;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') leftAt = Date.now();
      else if (s === 'active' && leftAt) { if (Date.now() - leftAt > LOCK_AFTER_MS) lock(); leftAt = 0; }
    });
    return () => sub.remove();
  }, [lock]);

  const accept = useCallback(async (session: Session, reseller: Me) => {
    setToken(session.access_token);
    // Another account on the same phone must never see the previous one's saved screens.
    const before = await getItem(PROFILE);
    if (before && !before.includes(session.user.id)) { qc.clear(); await clearSavedData(); }
    await setItem(PROFILE, JSON.stringify({ me: reseller, userId: session.user.id }));
    setMe(reseller); setUserId(session.user.id); setMessage('');
  }, [qc]);

  const signIn = useCallback(async (email: string, password: string) => {
    const previous = await getItem(KEY);
    const d = await appCall<{ device_key: string; session: Session; reseller: Me }>('login', {
      email: email.trim().toLowerCase(), password, device_name: deviceName(), platform: Platform.OS === 'ios' ? 'ios' : 'android', app_version: APP_VERSION, device_key: previous,
    });
    await setItem(KEY, d.device_key);
    await Promise.all([removeItem(BIO), clearBiometricPin()]);
    setBio(false);
    await accept(d.session, d.reseller);
    setStage('needsPin');
  }, [accept]);

  const setFirstPin = useCallback(async (pin: string) => {
    await appCall('pin', { pin }, true);
    setStage('ready');
  }, []);

  const unlock = useCallback(async (pin: string) => {
    const device_key = await getItem(KEY);
    try {
      const d = await appCall<{ session: Session; reseller: Me }>('unlock', { device_key, pin, app_version: APP_VERSION });
      await accept(d.session, d.reseller);
      setStage('ready');
      qc.invalidateQueries();
    } catch (e) {
      if (e instanceof ApiError && ['device_revoked', 'pin_reset'].includes(e.code)) await wipe(e.message);
      // The stored fingerprint PIN is out of date: ask for the PIN instead.
      else if (e instanceof ApiError && e.code === 'wrong_pin') { await clearBiometricPin(); await removeItem(BIO); setBio(false); }
      throw e;
    }
  }, [accept, qc, wipe]);

  const unlockWithFingerprint = useCallback(async () => {
    const pin = await readBiometricPin();
    if (pin) await unlock(pin);
  }, [unlock]);

  const setBiometric = useCallback(async (on: boolean, pin?: string) => {
    if (!on) { await clearBiometricPin(); await removeItem(BIO); setBio(false); return true; }
    if (!pin || !(await saveBiometricPin(pin))) return false;
    await setItem(BIO, '1');
    setBio(true);
    return true;
  }, []);

  const changePin = useCallback(async (current: string, next: string) => {
    try { await appCall('pin', { pin: next, current_pin: current }, true); }
    catch (e) { if (e instanceof ApiError && e.code === 'device_revoked') await wipe(e.message); throw e; }
    await setBiometric(false);
  }, [setBiometric, wipe]);

  const signOut = useCallback(async () => {
    const device_key = await getItem(KEY);
    try { await appCall('logout', { device_key }); } catch { /* offline: the phone still forgets the key */ }
    await wipe();
  }, [wipe]);

  const updateMe = useCallback((patch: Partial<Me>) => setMe((m) => (m ? { ...m, ...patch } : m)), []);

  const value = useMemo(() => ({ stage, me, userId, message, biometric, signIn, setFirstPin, unlock, unlockWithFingerprint, changePin, setBiometric, lock, signOut, updateMe }),
    [stage, me, userId, message, biometric, signIn, setFirstPin, unlock, unlockWithFingerprint, changePin, setBiometric, lock, signOut, updateMe]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
