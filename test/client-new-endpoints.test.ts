import {describe, expect, test} from 'vitest';

import {
  AepClient,
  HttpMethod,
  MemoryTokenStore,
  type AepRequest,
  type AepResponse,
  type AepTransport,
  type CurrentLicense,
  type IdentitySource,
  type PersonalConnectorList,
  type PersonalConnectorRecord,
  type PersonalMCPRule,
  type PersonalMCPRuleList,
  type RetryBlockedConnectorAccessResponse,
  type SyncIdentitySourceResponse,
  type UserEntitlements,
  type UserProfile,
  type UserProfileBatchResponse,
} from '../src/index.js';

interface RecordedCall {
  baseUrl: string;
  request: AepRequest;
}

function createFixture(responder: (request: AepRequest) => unknown) {
  const calls: RecordedCall[] = [];
  const transport: AepTransport = {
    async request<T>(baseUrl: string, request: AepRequest): Promise<AepResponse<T>> {
      calls.push({baseUrl, request});
      return {
        status: 200,
        headers: new Headers(),
        data: responder(request) as T,
      };
    },
  };
  const client = new AepClient({
    baseUrl: 'https://api.example.test',
    agentControlBaseUrl: 'https://agent.example.test',
    tokenStore: new MemoryTokenStore(),
    transport,
  });
  return {client, calls};
}

describe('typed wrappers for synced OpenAPI endpoints', () => {
  test('routes user profile and entitlement methods to agentControlBaseUrl', async () => {
    const profile: UserProfile = {
      userId: 'user-1',
      nickname: 'Alice',
      bio: 'Engineer',
      avatar: {kind: 'preset', value: 'rocket'},
      status: {emoji: '💻', text: 'Coding'},
    };
    const batch: UserProfileBatchResponse = {profiles: {'user-1': profile}};
    const entitlements: UserEntitlements = {
      licensed: true,
      enforced: true,
      status: 'enterprise-active',
      edition: 'enterprise',
      licenseId: 'lic-1',
      customerId: 'cust-1',
      deploymentId: 'dep-1',
      issuedAt: '2026-08-01T00:00:00Z',
      expiresAt: null,
      graceEndsAt: null,
      features: ['enterprise.models'],
      modules: {gateway: true},
      limits: null,
      usage: {activeSeats: 5, activeSessions: 2, activeDigitalEmployees: 1},
    };

    const {client, calls} = createFixture(req => {
      if (req.path === '/aep/v1/user/profile') return profile;
      if (req.path.startsWith('/aep/v1/user/profiles')) return batch;
      if (req.path === '/aep/v1/user/entitlements') return entitlements;
      return undefined;
    });

    await expect(client.getOwnUserProfile()).resolves.toEqual(profile);
    await expect(client.updateOwnUserProfile({nickname: 'Alice'})).resolves.toEqual(profile);
    await expect(client.listUserProfiles(['user-1', 'user-2'])).resolves.toEqual(batch);
    await expect(client.listUserProfiles()).resolves.toEqual(batch);
    await expect(client.getUserEntitlements()).resolves.toEqual(entitlements);

    expect(calls.map(c => `${c.baseUrl} ${c.request.method} ${c.request.path}`)).toEqual([
      'https://agent.example.test GET /aep/v1/user/profile',
      'https://agent.example.test PATCH /aep/v1/user/profile',
      'https://agent.example.test GET /aep/v1/user/profiles?ids=user-1%2Cuser-2',
      'https://agent.example.test GET /aep/v1/user/profiles',
      'https://agent.example.test GET /aep/v1/user/entitlements',
    ]);
    expect(calls[1]?.request.retry).toBe(false);
  });

  test('covers identity source update/secret/sync, current license, and unlinked-printer delete', async () => {
    const source: IdentitySource = {
      id: 'wecom/1',
      kind: 'directory',
      displayName: 'WeCom Corp',
      enabled: true,
    };
    const syncResult: SyncIdentitySourceResponse = {
      sourceId: 'wecom/1',
      fetched: 10,
      linked: 8,
      updated: 2,
      createdUsers: 1,
      disabled: 0,
      skipped: 0,
    };
    const currentLicense: CurrentLicense = {
      licensed: true,
      enforced: true,
      status: 'enterprise-active',
      edition: 'enterprise',
      licenseId: 'lic-1',
      customerId: 'cust-1',
      deploymentId: 'dep-1',
      issuedAt: '2026-08-01T00:00:00Z',
      expiresAt: null,
      graceEndsAt: null,
      features: ['enterprise.models'],
      modules: {gateway: true},
      limits: null,
      usage: {activeSeats: 1, activeSessions: 1, activeDigitalEmployees: 0},
      license: null,
    };

    const {client, calls} = createFixture(req => {
      if (req.path.endsWith('/sync')) return syncResult;
      if (req.path === '/aep/v1/admin/licenses/current') return currentLicense;
      if (req.method === HttpMethod.Patch) return source;
      return undefined;
    });

    await expect(client.updateIdentitySource('wecom/1', {displayName: 'WeCom Corp', enabled: true})).resolves.toEqual(source);
    await expect(client.putIdentitySourceSecret('wecom/1', {corpSecret: 'secret-value'})).resolves.toBeUndefined();
    await expect(client.syncIdentitySource('wecom/1', {autoCreateUsers: true, disableMissing: false})).resolves.toEqual(syncResult);
    await expect(client.syncIdentitySource('wecom/1')).resolves.toEqual(syncResult);
    await expect(client.getCurrentLicense()).resolves.toEqual(currentLicense);
    await expect(client.deleteUnlinkedPrinter('asset/1')).resolves.toBeUndefined();

    expect(calls.map(c => `${c.baseUrl} ${c.request.method} ${c.request.path}`)).toEqual([
      'https://api.example.test PATCH /aep/v1/admin/identity-sources/wecom%2F1',
      'https://api.example.test PUT /aep/v1/admin/identity-sources/wecom%2F1/secret',
      'https://api.example.test POST /aep/v1/admin/identity-sources/wecom%2F1/sync',
      'https://api.example.test POST /aep/v1/admin/identity-sources/wecom%2F1/sync',
      'https://api.example.test GET /aep/v1/admin/licenses/current',
      'https://api.example.test DELETE /aep/v1/admin/assets/asset%2F1/unlinked-printer',
    ]);
    for (const call of calls.filter(c => c.request.method !== HttpMethod.Get)) {
      expect(call.request.retry).toBe(false);
    }
  });

  test('covers personal MCP rules, personal user connectors, and connector access retry', async () => {
    const rule: PersonalMCPRule = {
      id: 'rule-1',
      matchType: 'domain',
      matchValue: 'mcp.example.com',
      reason: 'Untrusted external domain',
      enabled: true,
      createdBy: 'admin-1',
      createdAt: '2026-08-01T00:00:00Z',
      updatedAt: '2026-08-01T00:00:00Z',
    };
    const ruleList: PersonalMCPRuleList = {items: [rule]};
    const connector: PersonalConnectorRecord = {
      id: 'conn-1',
      version: 1,
      name: 'Personal MCP',
      description: 'My MCP',
      maintainerUserId: 'user-1',
      enabled: true,
      source: {kind: 'mcp', transport: 'streamable_http', url: 'https://mcp.example.com/sse', revision: 'v1'},
      authMode: 'none',
      headerName: null,
      credentialRequirement: 'per_user',
      credentialRef: null,
      connectivity: null,
      createdAt: '2026-08-01T00:00:00Z',
      updatedAt: '2026-08-01T00:00:00Z',
    };
    const connectorList: PersonalConnectorList = {items: [connector]};
    const retryResponse: RetryBlockedConnectorAccessResponse = {retried: true};

    const {client, calls} = createFixture(req => {
      if (req.path === '/aep/v1/admin/personal-mcp-rules') {
        return req.method === HttpMethod.Get ? ruleList : rule;
      }
      if (req.path === '/aep/v1/user/connectors') {
        return req.method === HttpMethod.Get ? connectorList : connector;
      }
      if (req.path.endsWith('/retry')) return retryResponse;
      return undefined;
    });

    await expect(client.listPersonalMCPRules()).resolves.toEqual(ruleList);
    await expect(client.createPersonalMCPRule({
      matchType: 'domain',
      matchValue: 'mcp.example.com',
      reason: 'Untrusted external domain',
    })).resolves.toEqual(rule);
    await expect(client.deletePersonalMCPRule('rule-1')).resolves.toBeUndefined();

    await expect(client.listPersonalConnectors()).resolves.toEqual(connectorList);
    await expect(client.createPersonalConnector({
      name: 'Personal MCP',
      transport: 'streamable_http',
      url: 'https://mcp.example.com/sse',
      revision: 'v1',
    })).resolves.toEqual(connector);
    await expect(client.deletePersonalConnector('conn-1')).resolves.toBeUndefined();

    await expect(client.retryBlockedConnectorAccess('op-1', 'consumer-1', {reason: 'Upstream fixed'}))
      .resolves.toEqual(retryResponse);

    expect(calls.map(c => `${c.baseUrl} ${c.request.method} ${c.request.path}`)).toEqual([
      'https://api.example.test GET /aep/v1/admin/personal-mcp-rules',
      'https://api.example.test POST /aep/v1/admin/personal-mcp-rules',
      'https://api.example.test DELETE /aep/v1/admin/personal-mcp-rules/rule-1',
      'https://agent.example.test GET /aep/v1/user/connectors',
      'https://agent.example.test POST /aep/v1/user/connectors',
      'https://agent.example.test DELETE /aep/v1/user/connectors/conn-1',
      'https://api.example.test POST /aep/v1/admin/connector-access-targets/op-1/consumer-1/retry',
    ]);

    for (const bad of ['', '.', '..', 'x'.repeat(201)]) {
      expect(() => client.deletePersonalMCPRule(bad)).toThrow(TypeError);
      expect(() => client.deletePersonalConnector(bad)).toThrow(TypeError);
      expect(() => client.retryBlockedConnectorAccess(bad, 'consumer-1', {reason: 'r'})).toThrow(TypeError);
      expect(() => client.retryBlockedConnectorAccess('op-1', bad, {reason: 'r'})).toThrow(TypeError);
    }
  });
});
