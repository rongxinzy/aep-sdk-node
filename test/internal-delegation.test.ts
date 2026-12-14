import {describe, expect, test} from 'vitest';

import {
  AepClient,
  AepProblem,
  FetchTransport,
  HttpMethod,
  InternalDelegationClient,
  MemoryTokenStore,
  DelegationHttpTransport,
  type GatewayModelTokenRequest,
  type PersonalConnectorDraftTest,
} from '../src/index.js';

const PORTAL_TOKEN = 'portal-internal-token-0123456789abcdef';
const ASSERTION_JWT = 'eyJhbGciOiJFZERTQSIsInR5cCI6InpoaXl1YW4tZGVsZWdhdGlvbitqd3QifQ.eyJzdWIiOiJ1c2VyLTEifQ.sig';

describe('InternalDelegationClient (AEP Phase 0 :8081 contract)', () => {
  test('validates baseUrl and portalServiceToken strictly', () => {
    expect(() => new InternalDelegationClient({
      baseUrl: 'http://aep-control-service:8081/extra',
      portalServiceToken: PORTAL_TOKEN,
    })).toThrow(TypeError);

    expect(() => new InternalDelegationClient({
      baseUrl: 'http://user:pass@aep-control-service:8081',
      portalServiceToken: PORTAL_TOKEN,
    })).toThrow(TypeError);

    expect(() => new InternalDelegationClient({
      baseUrl: 'http://aep-control-service:8081',
      portalServiceToken: 'bad token with spaces',
    })).toThrow(TypeError);
  });

  test('exchanges TurnDelegationAssertion for employee-model-tool entitlement JWT', async () => {
    const calls: Array<{url: string; init: RequestInit | undefined}> = [];
    const client = new InternalDelegationClient({
      baseUrl: 'http://aep-control-service.aep-system.svc.cluster.local:8081',
      portalServiceToken: PORTAL_TOKEN,
      fetch: async (input, init) => {
        calls.push({url: String(input), init});
        return new Response(JSON.stringify({
          userId: 'user-1',
          entitlementToken: 'ent-jwt-value',
          purpose: 'employee-model-tool',
          sessionId: `emp-turn-${'a'.repeat(64)}`,
          modelId: 'flux-image',
          modelScopes: ['model:flux-image'],
          expiresIn: 300,
        }), {
          status: 200,
          headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store'},
        });
      },
    });

    const result = await client.issueDelegatedEntitlement({
      delegationAssertion: ASSERTION_JWT,
      modelId: 'flux-image',
      capability: 'image',
      purpose: 'employee-model-tool',
    });

    expect(result.entitlementToken).toBe('ent-jwt-value');
    expect(result.purpose).toBe('employee-model-tool');
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('http://aep-control-service.aep-system.svc.cluster.local:8081/internal/v1/gateway/delegated-entitlements');
    expect(calls[0]?.init?.method).toBe('POST');
    expect(calls[0]?.init?.redirect).toBe('error');
    const headers = calls[0]?.init?.headers as Record<string, string>;
    expect(headers['X-AEP-Portal-Service-Token']).toBe(PORTAL_TOKEN);
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      delegationAssertion: ASSERTION_JWT,
      modelId: 'flux-image',
      capability: 'image',
      purpose: 'employee-model-tool',
    });
  });

  test('resolves delegated data-scope context', async () => {
    const client = new InternalDelegationClient({
      baseUrl: 'http://aep-control-service:8081',
      portalServiceToken: PORTAL_TOKEN,
      fetch: async (input, init) => {
        expect(String(input)).toBe('http://aep-control-service:8081/internal/v1/data-scope/resolve');
        expect(init?.method).toBe('POST');
        return new Response(JSON.stringify({
          principalId: 'user-1',
          deploymentId: 'dep-1',
          orgScope: ['dept-eng'],
          ownTeamIds: ['team-core'],
          roleScope: ['employee'],
        }), {status: 200, headers: {'Content-Type': 'application/json'}});
      },
    });

    const scope = await client.resolveDelegatedDataScope({delegationAssertion: ASSERTION_JWT});
    expect(scope.principalId).toBe('user-1');
    expect(scope.orgScope).toEqual(['dept-eng']);
  });

  test('lists delegated runtime assets via X-AEP-Delegation-Assertion header', async () => {
    const client = new InternalDelegationClient({
      baseUrl: 'http://aep-control-service:8081',
      portalServiceToken: PORTAL_TOKEN,
      fetch: async (input, init) => {
        expect(String(input)).toBe('http://aep-control-service:8081/internal/v1/assets/runtime');
        expect(init?.method).toBe('GET');
        const headers = init?.headers as Record<string, string>;
        expect(headers['X-AEP-Portal-Service-Token']).toBe(PORTAL_TOKEN);
        expect(headers['X-AEP-Delegation-Assertion']).toBe(ASSERTION_JWT);
        return new Response(JSON.stringify({assets: [{id: 'asset-1', name: 'build-box'}]}), {
          status: 200,
          headers: {'Content-Type': 'application/json'},
        });
      },
    });

    const list = await client.listDelegatedRuntimeAssets(ASSERTION_JWT);
    expect(list.assets).toHaveLength(1);
  });

  test('executes delegated asset with body or header assertion and rejects invalid assetId', async () => {
    const seenHeaders: Array<Record<string, string>> = [];
    const client = new InternalDelegationClient({
      baseUrl: 'http://aep-control-service:8081',
      portalServiceToken: PORTAL_TOKEN,
      fetch: async (input, init) => {
        expect(String(input)).toBe('http://aep-control-service:8081/internal/v1/assets/asset%2F1/execute');
        seenHeaders.push((init?.headers ?? {}) as Record<string, string>);
        return new Response(JSON.stringify({
          exitCode: 0,
          output: 'ok',
          truncated: false,
          durationMs: 42,
        }), {status: 200, headers: {'Content-Type': 'application/json'}});
      },
    });

    expect(() => client.executeDelegatedAsset('..', {
      delegationAssertion: ASSERTION_JWT,
      capability: 'exec',
      command: 'uname -a',
    })).toThrow(TypeError);

    expect(() => client.executeDelegatedAsset('asset-1', {
      capability: 'exec',
      command: 'uname -a',
    })).toThrow(TypeError);

    const res1 = await client.executeDelegatedAsset('asset/1', {
      delegationAssertion: ASSERTION_JWT,
      capability: 'exec',
      command: 'uname -a',
      timeoutSeconds: 30,
    });
    expect(res1.exitCode).toBe(0);

    const res2 = await client.executeDelegatedAsset(
      'asset/1',
      {capability: 'exec', command: 'uname -a'},
      {delegationAssertionHeader: ASSERTION_JWT},
    );
    expect(res2.output).toBe('ok');
    expect(seenHeaders[1]?.['X-AEP-Delegation-Assertion']).toBe(ASSERTION_JWT);
  });

  test('surfaces RFC 9457 AepProblem on 401/403/503 responses', async () => {
    const client = new InternalDelegationClient({
      baseUrl: 'http://aep-control-service:8081',
      portalServiceToken: PORTAL_TOKEN,
      fetch: async () => new Response(JSON.stringify({
        type: 'https://aep.example/problems/forbidden',
        title: 'Delegation assertion rejected',
        status: 403,
        code: 'DELEGATION_SCOPE_MISSING',
        detail: 'assertion missing models:entitlement scope',
      }), {
        status: 403,
        headers: {'Content-Type': 'application/problem+json', 'X-Request-ID': 'req-42'},
      }),
    });

    await expect(client.issueDelegatedEntitlement({
      delegationAssertion: ASSERTION_JWT,
      modelId: 'flux-image',
    })).rejects.toMatchObject({
      name: 'AepProblem',
      status: 403,
      code: 'DELEGATION_SCOPE_MISSING',
      requestId: 'req-42',
    } satisfies Partial<AepProblem>);
  });

  test('honors caller AbortSignal cancellation', async () => {
    const controller = new AbortController();
    controller.abort(new Error('turn cancelled'));

    const client = new InternalDelegationClient({
      baseUrl: 'http://aep-control-service:8081',
      portalServiceToken: PORTAL_TOKEN,
      fetch: async (_input, init) => {
        expect(init?.signal?.aborted).toBe(true);
        throw init?.signal?.reason ?? new DOMException('Aborted', 'AbortError');
      },
    });

    await expect(client.listDelegatedRuntimeAssets(ASSERTION_JWT, {signal: controller.signal})).rejects.toThrow('turn cancelled');
  });
});

describe('Phase 0 updated OpenAPI types & AbortSignal support', () => {
  test('issueModelGatewayToken supports managed-companion purpose and modelId', async () => {
    let capturedBody: unknown;
    const store = new MemoryTokenStore();
    await store.set({
      accessToken: 'access-tok',
      refreshToken: 'refresh-tok',
      modelAccessToken: 'model-tok',
      tokenType: 'Bearer',
      expiresIn: 600,
      modelAccessExpiresIn: 600,
      passwordChangeRequired: false,
    });
    const client = new AepClient({
      baseUrl: 'https://aep.example',
      tokenStore: store,
      transport: {
        async request<T>(_baseUrl: string, req: {body?: unknown}) {
          capturedBody = req.body;
          return {
            status: 200,
            headers: new Headers({'Deprecation': 'true'}),
            data: {
              userId: 'u-1',
              modelAccessToken: 'tok',
              tokenType: 'Bearer',
              expiresIn: 300,
              sessionId: 'sess-1',
              modelScopes: ['model:qwen'],
            } as T,
          };
        },
      },
    });

    const req: GatewayModelTokenRequest = {
      userId: 'u-1',
      purpose: 'managed-companion',
      modelId: 'qwen-max',
    };
    const res = await client.issueModelGatewayToken(req);
    expect(res.userId).toBe('u-1');
    expect(capturedBody).toEqual(req);

    // Compile-time verification of updated PersonalConnectorDraftTest schema (connectorId reuse).
    const draftProbe: PersonalConnectorDraftTest = {
      connectorId: 'conn-1',
      connectorName: 'My MCP',
      endpoint: 'https://mcp.example.com',
      authMode: 'bearer',
    };
    expect(draftProbe.connectorId).toBe('conn-1');
  });

  test('FetchTransport short-circuits immediately when caller AbortSignal is aborted before or during retry', async () => {
    let fetchCalls = 0;
    const preAborted = new AbortController();
    preAborted.abort(new Error('caller cancelled'));
    const transport = new FetchTransport({
      maxRetries: 2,
      fetch: async () => {
        fetchCalls += 1;
        return new Response('{}', {status: 200, headers: {'Content-Type': 'application/json'}});
      },
    });

    await expect(transport.request('https://aep.example', {
      method: HttpMethod.Get,
      path: '/aep/v1/admin/licenses/current',
      signal: preAborted.signal,
    })).rejects.toThrow('caller cancelled');
    expect(fetchCalls).toBe(0);

    // Abort during retry backoff after a retryable 503 should cancel cleanly without second attempt.
    const retryController = new AbortController();
    let retryAttempts = 0;
    const retryTransport = new FetchTransport({
      maxRetries: 2,
      fetch: async () => {
        retryAttempts += 1;
        setTimeout(() => retryController.abort(new Error('abort during retry delay')), 5);
        return new Response('unavailable', {
          status: 503,
          headers: {'Retry-After': '1'},
        });
      },
    });

    await expect(retryTransport.request('https://aep.example', {
      method: HttpMethod.Get,
      path: '/aep/v1/admin/licenses/current',
      signal: retryController.signal,
    })).rejects.toThrow('abort during retry delay');
    expect(retryAttempts).toBe(1);
  });

  test('DelegationHttpTransport propagates optional caller AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort(new Error('delegation cancelled'));
    const transport = new DelegationHttpTransport('https://aep.example', async (_input, init) => {
      expect(init?.signal?.aborted).toBe(true);
      throw init?.signal?.reason ?? new DOMException('Aborted', 'AbortError');
    });

    await expect(transport.closeRoot({rootDelegationId: 'root-1'}, 'human-bearer', controller.signal)).rejects.toThrow('delegation cancelled');
  });
});
