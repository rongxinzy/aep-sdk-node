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
  type GatewayDataMaskingReplaceRule,
  type GatewayNativeLimitPluginsStatus,
  type GatewaySecurityPolicy,
  type GatewaySecurityPolicyWrite,
  type GatewaySecurityPublication,
  type GatewaySecurityStatus,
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

  test('supports P1 cross-model fallback, gateway security policy lifecycle, and P95/P99/TPOT/estimated_cost metrics', async () => {
    const requests: AepRequest[] = [];
    const customRule: GatewayDataMaskingReplaceRule = {regex: 'EMP-[0-9]{6}', type: 'replace', value: '[EMP]', restore: true};
    const policy: GatewaySecurityPolicy = {
      version: 2,
      dataMasking: {
        enabled: true,
        failStrategy: 'FAIL_CLOSE',
        systemDeny: false,
        denyCode: 200,
        denyMessage: 'Blocked by masking policy',
        denyWords: ['secret-project'],
        builtinRules: ['phone', 'email', 'api_key'],
        customRules: [customRule],
      },
      securityGuard: {
        enabled: true,
        failStrategy: 'FAIL_OPEN',
        serviceName: 'safecheck.dns',
        servicePort: 443,
        serviceHost: 'green-cip.cn-shanghai.aliyuncs.com',
        action: 'MultiModalGuard',
        accessKeyCredentialId: 'cred-ak',
        secretKeyCredentialId: 'cred-sk',
        checkRequest: true,
        checkResponse: false,
        contentModerationLevelBar: 'high',
        promptAttackLevelBar: 'max',
        sensitiveDataLevelBar: 'S4',
        riskAction: 'block',
        denyCode: 200,
        timeoutMs: 2000,
      },
      updatedAt: '2026-12-07T00:00:00Z',
    };
    const publication: GatewaySecurityPublication = {
      revision: 'sec-rev-2',
      publishedAt: '2026-12-07T00:01:00Z',
      dataMasking: policy.dataMasking,
      securityGuard: policy.securityGuard,
    };
    const securityStatus: GatewaySecurityStatus = {
      state: 'applied',
      revision: 'sec-rev-2',
      runtimeVerified: false,
    };
    const capabilities: GatewayCapabilities = {
      sources: {prometheus: true, loki: true, quota: true, testAccess: true},
      dimensions: ['model', 'user', 'team', 'role'],
      metrics: [
        'calls',
        'p95_first_token_duration',
        'p99_first_token_duration',
        'p95_service_duration',
        'p99_service_duration',
        'mean_tpot',
        'estimated_cost',
      ],
      unsupported: [],
      aiSecurityPlugins: {
        dataMaskingEnabled: true,
        securityGuardEnabled: true,
        dataMaskingMode: 'official_default',
        dataMaskingDigest: 'f'.repeat(64),
        securityGuardMode: 'custom_override',
        securityGuardDigest: '2'.repeat(64),
        runtimeVerified: false,
      },
    };
    const transport: AepTransport = {
      async request<T>(_baseUrl: string, request: AepRequest) {
        requests.push(request);
        if (request.path === '/aep/v1/admin/model-gateway/security') {
          return {status: 200, headers: new Headers(), data: policy as T};
        }
        if (request.path === '/aep/v1/admin/model-gateway/security/publish') {
          return {status: 200, headers: new Headers(), data: publication as T};
        }
        if (request.path === '/aep/v1/admin/model-gateway/security/status') {
          return {status: 200, headers: new Headers(), data: securityStatus as T};
        }
        if (request.path === '/aep/v1/admin/model-gateway/capabilities') {
          return {status: 200, headers: new Headers(), data: capabilities as T};
        }
        return {
          status: 200,
          headers: new Headers(),
          data: {
            source: 'loki',
            queriedAt: '2026-12-07T00:00:00Z',
            definition: {
              id: 'estimated_model_cost',
              unit: 'currency',
              aggregation: 'estimated_cost',
              windowSeconds: 3600,
              groupBy: 'model',
              modelDimension: 'catalog_model',
            },
            data: {
              resultType: 'estimated_cost',
              currency: 'CNY',
              totalEstimatedCost: '12.340000',
              unpricedModels: [],
              items: [
                {modelId: 'gpt-4o', currency: 'CNY', inputTokens: 100000, outputTokens: 20000, estimatedCost: '12.340000', priced: true},
              ],
            },
          } as T,
        };
      },
    };
    const client = new AepClient({baseUrl: 'https://api.example.test', tokenStore: new MemoryTokenStore(), transport});

    const write: AdminModelWrite = {
      displayName: 'Primary Model',
      sourceType: 'gateway',
      protocol: 'openai-compatible',
      endpoint: 'https://primary.example.test/v1',
      upstreamModel: 'gpt-4o',
      fallbackModels: ['gpt-4o-mini'],
      fallbackStatusCodes: [429, 502, 503],
      capabilities: ['text'],
      isDefault: false,
      enabled: true,
    };
    await client.createModel(write);
    expect(requests.at(-1)?.body).toMatchObject({fallbackModels: ['gpt-4o-mini'], fallbackStatusCodes: [429, 502, 503]});

    const securityWrite: GatewaySecurityPolicyWrite = {
      expectedVersion: 1,
      dataMasking: policy.dataMasking,
      securityGuard: policy.securityGuard,
    };
    expect(await client.getGatewaySecurityPolicy()).toEqual(policy);
    expect(await client.putGatewaySecurityPolicy(securityWrite)).toEqual(policy);
    expect(requests.at(-1)?.retry).toBe(false);
    expect(await client.publishGatewaySecurityPolicy()).toEqual(publication);
    expect(requests.at(-1)?.retry).toBe(false);
    expect(await client.getGatewaySecurityStatus()).toEqual(securityStatus);
    expect(securityStatus.runtimeVerified).toBe(false);

    const caps = await client.getGatewayCapabilities();
    expect(caps.aiSecurityPlugins?.runtimeVerified).toBe(false);
    await client.queryGatewayMetrics({
      metric: 'p95_first_token_duration',
      start: '2026-12-07T00:00:00Z',
      end: '2026-12-07T01:00:00Z',
      expectedDefinition: 'gateway_log_p95_first_token_duration',
    });
    expect(requests.at(-1)?.path).toContain('metric=p95_first_token_duration');
    await client.queryGatewayMetrics({
      metric: 'mean_tpot',
      start: '2026-12-07T00:00:00Z',
      end: '2026-12-07T01:00:00Z',
      expectedDefinition: 'gateway_log_mean_tpot',
    });
    expect(requests.at(-1)?.path).toContain('metric=mean_tpot');
    const cost = await client.queryGatewayMetrics({
      metric: 'estimated_cost',
      start: '2026-12-07T00:00:00Z',
      end: '2026-12-07T01:00:00Z',
      groupBy: 'model',
      expectedDefinition: 'estimated_model_cost',
    });
    expect(cost.definition.id).toBe('estimated_model_cost');
  });
});
