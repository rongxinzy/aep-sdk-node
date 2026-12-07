import {describe, expect, test} from 'vitest';
import {
  AepClient,
  MemoryTokenStore,
  type AdminModel,
  type AdminModelPatch,
  type AdminModelWrite,
  type AepRequest,
  type AepTransport,
  type DataPlaneDesiredState,
  type DataPlaneStatus,
  type GatewayCapabilities,
  type GatewayNativeLimitPluginsStatus,
} from '../src/index.js';

describe('native gateway SDK contracts', () => {
  test('keeps management requests on the API origin and preserves native results', async () => {
    const requests: AepRequest[] = [];
    const bases: string[] = [];
    const native = {source: 'prometheus', queriedAt: '2026-10-09T00:00:00Z',
      definition: {id: 'ai_input_tokens', unit: 'tokens', aggregation: 'counter_increase',
        windowSeconds: 60, groupBy: 'none', modelDimension: 'not_applicable'},
      data: {resultType: 'matrix', result: [{values: [[1, '7.25']]}]}};
    const transport: AepTransport = {
      async request<T>(baseUrl: string, request: AepRequest) {
        bases.push(baseUrl);
        requests.push(request);
        return {status: 200, headers: new Headers(), data: native as T};
      },
    };
    const client = new AepClient({baseUrl: 'https://api.example.test', agentControlBaseUrl: 'https://agent.example.test',
      tokenStore: new MemoryTokenStore(), transport});
    expect(await client.queryGatewayMetrics({metric: 'input_tokens', start: '2026-10-09T00:00:00Z',
      end: '2026-10-09T01:00:00Z', userId: 'user & one', expectedDefinition: 'ai_input_tokens'})).toEqual(native);
    expect(bases[0]).toBe('https://api.example.test');
    expect(requests[0]?.path).toContain('/aep/v1/admin/model-gateway/metrics?');
    expect(requests[0]?.path).toContain('userId=user+%26+one');
    expect(requests[0]?.path).toContain('expectedDefinition=ai_input_tokens');
    await client.changeGatewayQuota('user/one', 100);
    expect(requests.at(-1)?.retry).toBe(false);
    expect(requests.at(-1)?.path).toContain('user%2Fone/delta');
    await client.putGatewayLimit('rule/one', {kind: 'requests', scopeType: 'global', maximum: 60,
      interval: 'minute', enabled: true, expectedVersion: 0});
    expect(requests.at(-1)?.retry).toBe(false);
    await client.createGatewayTestAccess('model/one');
    expect(requests.at(-1)?.retry).toBe(false);
  });

  test('passes fallbackEndpoints, fallbackCredentialIds, and insecureSkipTlsVerify on admin model create/patch', async () => {
    const requests: AepRequest[] = [];
    const created: AdminModel = {
      id: 'gpt-4o',
      displayName: 'GPT-4o HA',
      sourceType: 'gateway',
      protocol: 'openai-compatible',
      endpoint: 'https://primary.example.test/v1',
      fallbackEndpoints: ['https://backup-a.example.test/v1', 'https://backup-b.example.test/v1'],
      upstreamModel: 'gpt-4o',
      capabilities: ['text'],
      isDefault: false,
      enabled: true,
      credentialId: 'cred-primary',
      fallbackCredentialIds: ['cred-backup-1', 'cred-backup-2'],
      clientCredentialId: null,
      insecureSkipTlsVerify: true,
    };
    const cleared: AdminModel = {
      ...created,
      fallbackEndpoints: [],
      fallbackCredentialIds: [],
      insecureSkipTlsVerify: false,
    };
    const transport: AepTransport = {
      async request<T>(_baseUrl: string, request: AepRequest) {
        requests.push(request);
        const data = request.method === 'PATCH' ? cleared : created;
        return {status: request.method === 'POST' ? 201 : 200, headers: new Headers(), data: data as T};
      },
    };
    const client = new AepClient({baseUrl: 'https://api.example.test', tokenStore: new MemoryTokenStore(), transport});

    const write: AdminModelWrite = {
      displayName: 'GPT-4o HA',
      sourceType: 'gateway',
      protocol: 'openai-compatible',
      endpoint: 'https://primary.example.test/v1',
      fallbackEndpoints: ['https://backup-a.example.test/v1', 'https://backup-b.example.test/v1'],
      upstreamModel: 'gpt-4o',
      capabilities: ['text'],
      isDefault: false,
      enabled: true,
      credentialId: 'cred-primary',
      fallbackCredentialIds: ['cred-backup-1', 'cred-backup-2'],
      insecureSkipTlsVerify: true,
    };
    expect(await client.createModel(write)).toEqual(created);
    expect(requests[0]?.path).toBe('/aep/v1/admin/models');
    expect(requests[0]?.body).toEqual(write);

    const patch: AdminModelPatch = {
      fallbackEndpoints: [],
      fallbackCredentialIds: [],
      insecureSkipTlsVerify: false,
    };
    expect(await client.updateModel('gpt-4o', patch)).toEqual(cleared);
    expect(requests[1]?.path).toBe('/aep/v1/admin/models/gpt-4o');
    expect(requests[1]?.body).toEqual(patch);
  });

  test('preserves nativeLimitPlugins capability and data-plane fallback route fields verbatim', async () => {
    const nativeLimitPlugins: GatewayNativeLimitPluginsStatus = {
      nativeGatewayEnabled: true,
      mode: 'custom_override',
      requestDigest: 'a'.repeat(64),
      tokenDigest: 'b'.repeat(64),
      dataPlaneObserved: true,
      runtimeVerified: false,
    };
    const capabilities: GatewayCapabilities = {
      sources: {prometheus: true, loki: true, quota: true, testAccess: true},
      dimensions: ['model', 'user', 'team', 'role'],
      metrics: ['calls', 'failures'],
      unsupported: ['cost'],
      nativeLimitPlugins,
    };
    const desired: DataPlaneDesiredState = {
      deploymentId: 'dep-1',
      revision: 'catalog-1',
      publishedAt: '2026-12-07T00:00:00Z',
      contentHash: 'c'.repeat(64),
      routes: [
        {
          modelId: 'gpt-4o',
          enabled: true,
          endpoint: 'https://primary.example.test/v1',
          fallbackEndpoints: ['https://backup.example.test/v1'],
          upstreamModel: 'gpt-4o',
          protocol: 'openai-compatible',
          providerType: 'openai',
          credentialRef: {name: 'aep-credential-cred-1', key: 'api-key', namespace: null},
          fallbackCredentialRefs: [{name: 'aep-credential-cred-2', key: 'api-key', namespace: null}],
          clientCredentialRef: {name: 'aep-credential-client-1', key: 'api-key', namespace: null},
          capabilities: ['text'],
          insecureSkipTlsVerify: false,
        },
      ],
    };
    const status: DataPlaneStatus = {
      state: 'ready',
      observedRevision: 'catalog-1',
      contentHash: 'c'.repeat(64),
      catalogComparison: {
        missing: [],
        extra: [],
        mismatched: [
          {
            modelId: 'gpt-4o',
            fields: ['fallbackEndpoints', 'fallbackCredentialRefs', 'insecureSkipTlsVerify', 'clientCredentialRef', 'capabilities'],
          },
        ],
      },
    };
    const transport: AepTransport = {
      async request<T>(_baseUrl: string, request: AepRequest) {
        if (request.path === '/aep/v1/admin/model-gateway/capabilities') {
          return {status: 200, headers: new Headers(), data: capabilities as T};
        }
        if (request.path === '/aep/v1/admin/data-plane/desired-state') {
          return {status: 200, headers: new Headers(), data: desired as T};
        }
        return {status: 200, headers: new Headers(), data: status as T};
      },
    };
    const client = new AepClient({baseUrl: 'https://api.example.test', tokenStore: new MemoryTokenStore(), transport});

    const capResult = await client.getGatewayCapabilities();
    expect(capResult.nativeLimitPlugins).toEqual(capabilities.nativeLimitPlugins);
    expect(capResult.nativeLimitPlugins?.runtimeVerified).toBe(false);
    expect(await client.getDataPlaneDesiredState()).toEqual(desired);
    expect(await client.getDataPlaneStatus()).toEqual(status);
  });
});
