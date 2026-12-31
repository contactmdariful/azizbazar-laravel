import { Platform } from 'react-native';

/** Colours taken from the AB Reseller logo: its blue and its orange. */
export const C = {
  blue: '#0A55E0', blueDeep: '#06308F', blueSoft: '#E8F0FE', orange: '#FD6A0C', orangeSoft: '#FFF0E5',
  bg: '#F3F5FA', card: '#FFFFFF', line: '#E6E9F2', ink: '#0E1530', muted: '#667089', faint: '#98A1B8', white: '#FFFFFF',
  green: '#0E8A5F', greenSoft: '#E3F6EE', red: '#C62828', redSoft: '#FDECEC', amber: '#A96200', amberSoft: '#FFF4DD', violet: '#6438C9', violetSoft: '#EFE9FC',
};
export type ToneName = 'blue' | 'orange' | 'green' | 'red' | 'amber' | 'violet' | 'gray';
export const TONE: Record<ToneName, { bg: string; fg: string }> = {
  blue: { bg: C.blueSoft, fg: C.blue }, orange: { bg: C.orangeSoft, fg: '#C24A00' }, green: { bg: C.greenSoft, fg: C.green },
  red: { bg: C.redSoft, fg: C.red }, amber: { bg: C.amberSoft, fg: C.amber }, violet: { bg: C.violetSoft, fg: C.violet }, gray: { bg: '#EEF0F6', fg: C.muted },
};
export const R = { sm: 10, md: 14, lg: 20, pill: 999 };
export const shadow = Platform.select({
  android: { elevation: 2, shadowColor: '#1B2A5E' },
  default: { shadowColor: '#1B2A5E', shadowOpacity: 0.07, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
}) as object;
