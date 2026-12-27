/**
 * The phone's secure vault (Android Keystore) for the device key, and the PIN copy that only a fingerprint
 * can open. The web build exists for previewing screens during development only.
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const web = Platform.OS === 'web';

export async function getItem(key: string): Promise<string | null> {
  try { return web ? globalThis.localStorage?.getItem(key) ?? null : await SecureStore.getItemAsync(key); } catch { return null; }
}
export async function setItem(key: string, value: string): Promise<void> {
  if (web) { globalThis.localStorage?.setItem(key, value); return; }
  await SecureStore.setItemAsync(key, value);
}
export async function removeItem(key: string): Promise<void> {
  try { if (web) globalThis.localStorage?.removeItem(key); else await SecureStore.deleteItemAsync(key); } catch { /* already gone */ }
}

const PIN = 'ab_bio_pin';
/** Saving asks for the fingerprint once; reading it back always needs the fingerprint. */
export async function saveBiometricPin(pin: string): Promise<boolean> {
  if (web) return false;
  try { await SecureStore.setItemAsync(PIN, pin, { requireAuthentication: true, authenticationPrompt: 'Turn on fingerprint unlock' }); return true; } catch { return false; }
}
export async function readBiometricPin(): Promise<string | null> {
  if (web) return null;
  try { return await SecureStore.getItemAsync(PIN, { requireAuthentication: true, authenticationPrompt: 'Unlock AB Reseller' }); } catch { return null; }
}
export const clearBiometricPin = () => removeItem(PIN);
