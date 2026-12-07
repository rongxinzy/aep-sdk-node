import {vi} from 'vitest';
import {
  AepClient, FetchTransport, MemoryTokenStore,
  type AepTokens, type Connector, type ConnectorSource, type ConnectorWrite,
} from '../src/index.js';

export const path = '/aep/v1/admin/connectors';
export const stamp = '2026-10-22T00:00:00Z';
export const tokens: AepTokens = {
  accessToken: 'connector-access-fixture', refreshToken: 'connector-refresh-fixture',
  modelAccessToken: 'connector-model-fixture', tokenType: 'Bearer', expiresIn: 3600,
  modelAccessExpiresIn: 3600, passwordChangeRequired: false,
};

export const sources: ConnectorSource[] = [
  {kind: 'mcp', transport: 'streamable_http', url: 'https://tools.example.test/mcp', revision: 'v1'},
  {kind: 'mcp', transport: 'sse', url: 'https://tools.example.test/sse', revision: 'v1'},
  {kind: 'mcp', transport: 'isolated_stdio', runtimeRef: 'approved-runtime-fixture', revision: 'v1'},
  {kind: 'openapi', documentUrl: 'https://tools.example.test/openapi.json', revision: 'v1'},
  {kind: 'skill', skillId: 'skill-fixture', version: '1.0.0'},
];

export function input(source = sources[0]!): ConnectorWrite {
  return {name: 'Connector fixture', description: 'Synthetic metadata', maintainerUserId: 'maintainer-fixture',
    enabled: false, source, credentialRequirement: 'none', credentialRef: null};
}

export function connector(overrides: Partial<Connector> = {}): Connector {
  return {...input(), id: 'connector-fixture', version: 1, createdAt: stamp, updatedAt: stamp,
    connectivity: null, ...overrides};
}

export function json(data: unknown, status = 200): Response {
  return new Response(status === 204 ? null : JSON.stringify(data), {status, headers: {
    'Content-Type': status >= 400 ? 'application/problem+json' : 'application/json',
    'Cache-Control': 'no-store', 'X-Request-ID': 'connector-request-fixture',
  }});
}

export function problem(status: number, code: string): Response {
  return json({type: 'about:blank', title: 'Connector problem', status, code}, status);
}

export async function fixture(handler: (url: URL, init: RequestInit) => Response | Promise<Response>) {
  const fetch = vi.fn<typeof globalThis.fetch>(async (url, init) => handler(new URL(String(url)), init ?? {}));
  const store = new MemoryTokenStore();
  await store.set({...tokens});
  const client = new AepClient({baseUrl: 'https://api.example.test',
    agentControlBaseUrl: 'https://agents.example.test', tokenStore: store,
    transport: new FetchTransport({fetch, maxRetries: 2})});
  return {client, store, fetch};
}
