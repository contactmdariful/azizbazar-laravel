/** Legacy incomplete checkouts store their recovery data in orders.notes.
 * Keep that data intact for confirmation, but never treat it as customer text.
 */
export function customerOrderNote(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const note = value.trim();
  // Also block damaged/truncated legacy payloads, not only valid JSON.
  if (/"(?:cart_data|rating_source)"\s*:|["']?source["']?\s*:\s*["']abandoned_checkout/.test(note)) return undefined;
  if (note.startsWith('{') || note.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(note);
      if (parsed !== null && typeof parsed === 'object') return undefined;
    } catch {
      // Ordinary customer text that starts with a bracket is still valid.
    }
  }
  return note;
}

/** Courier instructions come from the saved order, not a stale browser payload. */
export function withSavedOrderNote<T extends { special_instruction?: string }>(request: T, savedNote: unknown): T {
  return { ...request, special_instruction: customerOrderNote(savedNote) };
}