import {describe, expect, test, vi} from 'vitest';

import {
  AepClient,
  AepProblem,
  FetchTransport,
  MemoryTokenStore,
  ProtectedRefreshTokenStore,
  type AepProtectedStorage,
  type AepRequest,
  type AepResponse,
  type AepTokens,
  type AepTransport,
} from '../src/index.js';

function makeTokens(suffix: string): AepTokens {
  return {
    accessToken: `access-${suffix}`,
    refreshToken: `refresh-${suffix}`,
    modelAccessToken: `model-${suffix}`,
    tokenType: 'Bearer',
    expiresIn: 300,
    modelAccessExpiresIn: 300,
    sessionId: 'session-1',
    passwordChangeRequired: false,
  };
}

class MemoryProtectedStorage implements AepProtectedStorage {
  readonly #values = new Map<string, Uint8Array>();

  get size(): number {
    return this.#values.size;
  }

  async read(key: string): Promise<Uint8Array | null> {
    return this.#values.get(key)?.slice() ?? null;
  }

  async write(key: string, value: Uint8Array): Promise<void> {
    this.#values.set(key, value.slice());
  }

  async remove(key: string): Promise<void> {
    this.#values.delete(key);
  }
}

describe('session refresh resilience on transient vs terminal errors', () => {
  test.each([502, 503, 504, 429])(
    'preserves MemoryTokenStore when /auth/refresh returns %i and succeeds on subsequent retry',
    async status => {
      const store = new MemoryTokenStore();
      await store.set(makeTokens('1'));

      let refreshAttempts = 0;
      const transport: AepTransport = {
        async request<T>(_baseUrl: string, request: AepRequest): Promise<AepResponse<T>> {
          if (request.path === '/aep/v1/user/me') {
            if (request.headers?.Authorization !== 'Bearer access-2') {
              return {
                status: 401,
                headers: new Headers({'X-Request-ID': 'req-me-1'}),
                data: {title: 'Expired', code: 'TOKEN_INVALID'} as T,
              };
            }
            return {
              status: 200,
              headers: new Headers(),
              data: {
                user: {id: 'user-1', displayName: 'Demo'},
                deployment: {id: 'ent-1', name: 'Demo'},
                enterprise: {id: 'ent-1', name: 'Demo'},
                roles: ['user'],
                sessionExpiresAt: '2026-08-20T01:00:00Z',
                passwordChangeRequired: false,
              } as T,
            };
          }
          if (request.path === '/aep/v1/auth/refresh') {
            refreshAttempts += 1;
            if (refreshAttempts === 1) {
              return {
                status,
                headers: new Headers({'X-Request-ID': `req-refresh-${status}`}),
                data: {title: `Transient ${status}`, code: 'UPSTREAM_UNAVAILABLE'} as T,
              };
            }
            return {
              status: 200,
              headers: new Headers(),
              data: makeTokens('2') as T,
            };
          }
          throw new Error(`Unexpected path: ${request.path}`);
        },
      };

      const client = new AepClient({baseUrl: 'https://aep.example', tokenStore: store, transport});

      await expect(client.getCurrentIdentity()).rejects.toMatchObject({
        name: 'AepProblem',
        status,
        code: 'UPSTREAM_UNAVAILABLE',
        requestId: `req-refresh-${status}`,
      });

      // Token store must still retain the refresh token across transient 5xx/429 failure.
      expect(await store.get()).toMatchObject({refreshToken: 'refresh-1'});
      await expect(client.getSessionState()).resolves.toEqual({
        status: 'authenticated',
        passwordChangeRequired: false,
      });

      // Recovery once rolling restart completes.
      const identity = await client.getCurrentIdentity();
      expect(identity.user.id).toBe('user-1');
      expect((await store.get())?.refreshToken).toBe('refresh-2');
      expect(refreshAttempts).toBe(2);
    },
  );

  test.each([502, 503, 504, 429])(
    'preserves ProtectedRefreshTokenStore on cold-start restoreSession %i and recovers on retry',
    async status => {
      const storage = new MemoryProtectedStorage();
      const initial = new ProtectedRefreshTokenStore(storage);
      await initial.set(makeTokens('1'));
      const restarted = new ProtectedRefreshTokenStore(storage);

      let refreshAttempts = 0;
      const fetchMock = vi.fn<typeof globalThis.fetch>().mockImplementation(async () => {
        refreshAttempts += 1;
        if (refreshAttempts === 1) {
          return new Response('<html>502 Bad Gateway</html>', {
            status,
            headers: {'Content-Type': 'text/html', 'X-Request-ID': `req-html-${status}`},
          });
        }
        return new Response(JSON.stringify(makeTokens('2')), {
          status: 200,
          headers: {'Content-Type': 'application/json'},
        });
      });

      const client = new AepClient({
        baseUrl: 'https://aep.example',
        tokenStore: restarted,
        transport: new FetchTransport({fetch: fetchMock, maxRetries: 0}),
      });

      await expect(client.restoreSession()).rejects.toMatchObject({
        name: 'AepProblem',
        status,
        code: 'HTTP_ERROR',
        requestId: `req-html-${status}`,
      });
      expect(storage.size).toBe(1);
      expect(await restarted.getRefreshToken()).toBe('refresh-1');
      await expect(client.getSessionState()).resolves.toEqual({status: 'recoverable'});

      const restored = await client.restoreSession();
      expect(restored?.refreshToken).toBe('refresh-2');
      await expect(client.getSessionState()).resolves.toEqual({
        status: 'authenticated',
        passwordChangeRequired: false,
      });
    },
  );

  test('preserves tokenStore on network errors during /auth/refresh and resets single-flight state', async () => {
    const store = new MemoryTokenStore();
    await store.set(makeTokens('1'));

    let refreshAttempts = 0;
    const transport: AepTransport = {
      async request<T>(_baseUrl: string, request: AepRequest): Promise<AepResponse<T>> {
        if (request.path === '/aep/v1/auth/refresh') {
          refreshAttempts += 1;
          if (refreshAttempts === 1) {
            throw new TypeError('fetch failed: ECONNRESET');
          }
          return {
            status: 200,
            headers: new Headers(),
            data: makeTokens('2') as T,
          };
        }
        throw new Error(`Unexpected path: ${request.path}`);
      },
    };

    const client = new AepClient({baseUrl: 'https://aep.example', tokenStore: store, transport});

    const [first, second] = await Promise.allSettled([client.refreshSession(), client.refreshSession()]);
    expect(first.status).toBe('rejected');
    expect(second.status).toBe('rejected');
    expect(refreshAttempts).toBe(1);
    expect((await store.get())?.refreshToken).toBe('refresh-1');

    // Subsequent retry after network recovery must succeed.
    const refreshed = await client.refreshSession();
    expect(refreshed.refreshToken).toBe('refresh-2');
    expect(refreshAttempts).toBe(2);
  });

  test.each([
    {status: 401, code: 'REFRESH_TOKEN_INVALID'},
    {status: 403, code: 'SESSION_REVOKED'},
  ])(
    'clears MemoryTokenStore and ProtectedRefreshTokenStore on terminal %s refresh rejection',
    async ({status, code}) => {
      const memoryStore = new MemoryTokenStore();
      await memoryStore.set(makeTokens('1'));

      const storage = new MemoryProtectedStorage();
      const seedProtected = new ProtectedRefreshTokenStore(storage);
      await seedProtected.set(makeTokens('1'));
      const protectedStore = new ProtectedRefreshTokenStore(storage);

      const transport: AepTransport = {
        async request<T>(_baseUrl: string, request: AepRequest): Promise<AepResponse<T>> {
          if (request.path === '/aep/v1/auth/refresh') {
            return {
              status,
              headers: new Headers({'X-Request-ID': `req-term-${status}`}),
              data: {title: 'Rejected', code} as T,
            };
          }
          throw new Error(`Unexpected path: ${request.path}`);
        },
      };

      const memClient = new AepClient({baseUrl: 'https://aep.example', tokenStore: memoryStore, transport});
      await expect(memClient.refreshSession()).rejects.toBeInstanceOf(AepProblem);
      expect(await memoryStore.get()).toBeNull();
      await expect(memClient.getSessionState()).resolves.toEqual({status: 'signed-out'});

      const protectedClient = new AepClient({baseUrl: 'https://aep.example', tokenStore: protectedStore, transport});
      await expect(protectedClient.restoreSession()).rejects.toMatchObject({status, code});
      expect(await protectedStore.get()).toBeNull();
      expect(await protectedStore.getRefreshToken()).toBeNull();
      expect(storage.size).toBe(0);
      await expect(protectedClient.getSessionState()).resolves.toEqual({status: 'signed-out'});
    },
  );
});
