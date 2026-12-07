import {describe, expect, test, vi} from 'vitest';

import {FetchTransport, HttpMethod} from '../src/index.js';

describe('FetchTransport redirect policy', () => {
  test.each([
    {method: HttpMethod.Get, path: '/aep/v1/metadata'},
    {method: HttpMethod.Post, path: '/aep/v1/auth/refresh'},
  ])('rejects automatic redirects for $method requests', async request => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response(null, {status: 204}),
    );
    const transport = new FetchTransport({fetch, maxRetries: 0});

    await transport.request('https://control.example', {
      ...request,
      headers: {Authorization: 'Bearer sensitive-token'},
      body: request.method === HttpMethod.Post ? {refreshToken: 'sensitive-refresh-token'} : undefined,
    });

    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      method: request.method,
      redirect: 'error',
    });
  });

  test('falls back to raw text when an error response claims JSON but is malformed', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response('<html>502 Bad Gateway</html>', {
        status: 502,
        headers: {'Content-Type': 'application/json'},
      }),
    );
    const transport = new FetchTransport({fetch, maxRetries: 0});
    const res = await transport.request<unknown>('https://control.example', {
      method: HttpMethod.Get,
      path: '/aep/v1/metadata',
    });
    expect(res.status).toBe(502);
    expect(res.data).toBe('<html>502 Bad Gateway</html>');
  });

  test('applies jittered backoff when Retry-After is absent and supports HTTP-date Retry-After', async () => {
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    try {
      const fetch = vi.fn<typeof globalThis.fetch>()
        .mockResolvedValueOnce(new Response(null, {status: 503}))
        .mockResolvedValueOnce(new Response(null, {
          status: 429,
          headers: {'Retry-After': new Date(Date.now() + 100).toUTCString()},
        }))
        .mockResolvedValueOnce(new Response(JSON.stringify({ok: true}), {
          status: 200,
          headers: {'Content-Type': 'application/json'},
        }));
      const transport = new FetchTransport({fetch, maxRetries: 2});
      const res = await transport.request<{ok: boolean}>('https://control.example', {
        method: HttpMethod.Get,
        path: '/aep/v1/metadata',
      });
      expect(res.status).toBe(200);
      expect(res.data).toEqual({ok: true});
      expect(fetch).toHaveBeenCalledTimes(3);
      // Verify the first retry waited with jittered backoff (>=25ms, <=50ms), not 0ms.
      const retryTimeouts = setTimeoutSpy.mock.calls
        .map(call => call[1])
        .filter((ms): ms is number => typeof ms === 'number' && ms < 10_000);
      expect(retryTimeouts[0]).toBeGreaterThanOrEqual(25);
      expect(retryTimeouts[0]).toBeLessThanOrEqual(50);
    } finally {
      setTimeoutSpy.mockRestore();
    }
  });
});
