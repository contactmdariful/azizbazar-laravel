import { Linking } from 'react-native';

/** Call, WhatsApp and email actions from the shop's contact settings; missing ones are left out. */
export function contactLinks(c?: { contact_phone?: string; contact_email?: string; whatsapp_number?: string } | null) {
  const phone = c?.contact_phone?.trim();
  const wa = c?.whatsapp_number?.replace(/\D/g, '');
  return {
    call: phone ? () => void Linking.openURL(`tel:${phone}`) : null,
    whatsapp: wa ? (text?: string) => void Linking.openURL(`https://wa.me/${wa.startsWith('0') ? `88${wa}` : wa}${text ? `?text=${encodeURIComponent(text)}` : ''}`) : null,
    email: c?.contact_email ? () => void Linking.openURL(`mailto:${c.contact_email}`) : null,
  };
}
