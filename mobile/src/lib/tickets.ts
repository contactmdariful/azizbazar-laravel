import type { ToneName } from '@/ui/theme';
export interface Ticket { id: string; number: number; subject: string; category: string; status: string; needs_reply: boolean; last_message_at: string }
export interface TicketDetail extends Ticket { messages: { id: string; author_type: string; body: string; created_at: string }[] }
export const CATEGORY: Record<string, string> = { payment: 'Payment', order: 'Orders', courier: 'Courier', account: 'Account', subscription: 'Subscription', other: 'Other' };
export const STATUS: Record<string, { label: string; tone: ToneName }> = { open: { label: 'Open — we are on it', tone: 'amber' }, waiting: { label: 'Replied', tone: 'blue' }, resolved: { label: 'Resolved', tone: 'green' } };
