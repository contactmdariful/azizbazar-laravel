/** Keep short-lived page events in flight during navigation; retries reuse the payload ID. */
export async function deliverMetaCapi(
  payload: Record<string, unknown>,
  canSend: () => boolean,
): Promise<void> {
  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/meta-capi`;
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const body = JSON.stringify(payload);
  for (let attempt = 0; attempt < 3; attempt++) {
    if (!canSend()) return;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
        body,
        // Browsers cap keepalive requests at 64 KiB.
        keepalive: new TextEncoder().encode(body).byteLength < 60000,
      });
      if (response.ok) {
        const result = await response.json();
        if (result.success === true) return;
        throw new Error('Meta CAPI did not accept the event');
      }
      if (response.status !== 429 && response.status < 500) {
        throw new Error(`Meta CAPI rejected the request (${response.status})`);
      }
      if (attempt === 2) throw new Error(`Meta CAPI unavailable (${response.status})`);
    } catch (error) {
      // Only network failures are transient; rejected requests need configuration fixes.
      if (!(error instanceof TypeError) || attempt === 2) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 500 * 2 ** attempt));
  }
}