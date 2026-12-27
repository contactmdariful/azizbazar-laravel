import * as ImagePicker from 'expo-image-picker';

export interface Picked { uri: string; name: string; type: string; ext: string }

/** Choose a square photo from the gallery; returns null when closed. */
export async function pickImage(): Promise<Picked | null> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.7 });
  if (r.canceled || !r.assets[0]) return null;
  const a = r.assets[0];
  const type = a.mimeType && /^image\/(jpeg|png|webp)$/.test(a.mimeType) ? a.mimeType : 'image/jpeg';
  const ext = type.slice(6).replace('jpeg', 'jpg');
  if ((a.fileSize ?? 0) > 2 * 1024 * 1024) throw new Error('Choose an image up to 2 MB');
  return { uri: a.uri, name: `photo.${ext}`, type, ext };
}
