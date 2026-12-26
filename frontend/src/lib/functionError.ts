/**
 * `functions.invoke` reports every non-2xx response with the same generic message. The server's own
 * reason ({ error } from our handlers, { message } from Laravel) sits in the Response on
 * `error.context`, so read it from there before showing anything to the user.
 */
export async function functionError(error: any): Promise<Error> {
  const res: Response | undefined = error?.context;
  if (!res || typeof res.clone !== 'function') return error;
  const body = await res.clone().json().catch(() => null);
  const reason = body?.error || body?.message;
  return new Error(typeof reason === 'string' && reason ? reason : `সার্ভার থেকে সমস্যা এসেছে (HTTP ${res.status})`);
}
