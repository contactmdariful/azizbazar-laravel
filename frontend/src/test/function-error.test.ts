import { describe, expect, it } from 'vitest';
import { functionError } from '@/lib/functionError';

const httpError = (body: string, status: number) =>
  Object.assign(new Error('Edge Function returned a non-2xx status code'), { context: new Response(body, { status }) });

describe('functionError', () => {
  it('shows the reason the server sent', async () => {
    expect((await functionError(httpError('{"error":"Attach at least one product before publishing"}', 400))).message)
      .toBe('Attach at least one product before publishing');
    expect((await functionError(httpError('{"message":"Server Error"}', 500))).message).toBe('Server Error');
  });

  it('falls back to the HTTP status when the body has no reason', async () => {
    expect((await functionError(httpError('<html></html>', 502))).message).toContain('502');
  });

  it('leaves network errors as they are', async () => {
    const e = new Error('Failed to fetch');
    expect(await functionError(e)).toBe(e);
  });
});
