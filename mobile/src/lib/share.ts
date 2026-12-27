import { Linking, Platform, Share } from 'react-native';
import * as Sharing from 'expo-sharing';
import { File, Paths } from 'expo-file-system';

/** Download a product photo and open the phone's share sheet (WhatsApp, Messenger, save…). */
export async function shareImage(url: string) {
  if (Platform.OS === 'web') { await Linking.openURL(url); return; }
  const ext = (url.split('?')[0].match(/\.(png|jpe?g|webp)$/i)?.[1] || 'jpg').toLowerCase();
  const file = new File(Paths.cache, `product-${Date.now()}.${ext}`);
  await File.downloadFileAsync(url, file);
  await Sharing.shareAsync(file.uri, { mimeType: `image/${ext === 'jpg' ? 'jpeg' : ext}` });
}

export const shareText = (message: string) => Share.share({ message });
export const call = (phone: string) => Linking.openURL(`tel:${phone}`);
export const whatsapp = (phone: string, text = '') => Linking.openURL(`https://wa.me/88${phone}${text ? `?text=${encodeURIComponent(text)}` : ''}`);

/** Hand a CSV file to the share sheet (save to Files, send on WhatsApp, open in Sheets). */
export async function shareCsv(name: string, content: string) {
  if (Platform.OS === 'web') { await Linking.openURL(`data:text/csv;charset=utf-8,${encodeURIComponent(content)}`); return; }
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write('\ufeff' + content);
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv' });
}
