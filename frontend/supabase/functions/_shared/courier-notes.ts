// Provider messages are evidence, never outgoing delivery instructions.
export function courierMessage(details: unknown): string | null {
  if (!details || typeof details !== 'object') return null;
  const root = details as Record<string, unknown>;
  const parcel = root.parcel && typeof root.parcel === 'object' ? root.parcel as Record<string, unknown> : root;
  for (const value of [parcel.tracking_message, parcel.note, parcel.message, parcel.remarks, root.message]) {
    if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 1000);
  }
  return null;
}

export function isNoteOnlyCallback(body: Record<string, unknown>, status: string): boolean {
  return !status && body.notification_type === 'tracking_update' && !!courierMessage(body);
}