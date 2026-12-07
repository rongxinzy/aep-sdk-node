import {describe, expect, expectTypeOf, test} from 'vitest';
import {AepProblem, type ConnectorConsumer, type ConnectorPolicySubject, type ConnectorPreferenceWrite} from '../src/index.js';
import {fixture, json, problem, stamp, tokens} from './connector-fixtures.js';
import {consumer, effective, policy, preference, rule} from './connector-access-fixtures.js';

const policies = '/aep/v1/admin/connector-policies';
const consumers = '/aep/v1/connector-consumers';
const gitLabEventAccessPath = '/aep/v1/admin/connector-consumers/gitlab-event-access';

describe('connector policy SDK contract (mock transport, no backend authorization proof)', () => {
  test('uses authenticated management origin and encodes opaque policy filters', async () => {
    const page = {items: [policy], nextCursor: 'opaque-fixture'};
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe(policies);
      expect(Object.fromEntries(url.searchParams)).toEqual({connectorId: 'one/two', subjectKind: 'user',
        subjectId: 'user?&+', cursor: 'opaque&/+', limit: '2'});
      const headers = new Headers(init.headers);
      expect(headers.get('Authorization')).toBe(`Bearer ${tokens.accessToken}`);
      expect(headers.get('X-AEP-Protocol-Version')).toBe('1.0');
      expect(headers.get('X-Request-ID')).toBeTruthy();
      return json(page);
    });
    expect(await client.listConnectorPolicies({connectorId: 'one/two', subjectKind: 'user',
      subjectId: 'user?&+', cursor: 'opaque&/+', limit: 2})).toEqual(page);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('sends deny and forced policy bodies with explicit null or immutable snapshot number', async () => {
    const writes = [rule, {...rule, subject: {kind: 'enterprise' as const}, effect: 'force_enable' as const,
      connectorVersion: 2}];
    let index = 0;
    const {client} = await fixture((url, init) => {
      expect(url.pathname).toBe(policies);
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual(writes[index++]);
      return json(policy, 201);
    });
    for (const write of writes) expect(await client.createConnectorPolicy(write)).toEqual(policy);
    expect(index).toBe(2);
  });

  test('reads, replaces and deletes encoded policy IDs without dropping optimistic version', async () => {
    let calls = 0;
    const {client, fetch} = await fixture((url, init) => {
      expect(url.pathname).toBe(`${policies}/policy%2Fone%3Fscope%3Dother`);
      expect(init.method).toBe(['GET', 'PUT', 'DELETE'][calls++]);
      if (init.method === 'PUT') expect(JSON.parse(String(init.body))).toEqual({...rule, expectedVersion: 1});
      if (init.method === 'DELETE') {
        expect(url.search).toBe('?expectedVersion=2');
        expect(init.body).toBeUndefined();
        return json(null, 204);
      }
      expect(url.search).toBe('');
      return json(policy);
    });
    const id = 'policy/one?scope=other';
    expect(await client.getConnectorPolicy(id)).toEqual(policy);
    expect(await client.updateConnectorPolicy(id, {...rule, expectedVersion: 1})).toEqual(policy);
    await expect(client.deleteConnectorPolicy(id, 2)).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test.each(['create', 'update', 'delete', 'preference'] as const)('never retries uncertain %s writes', async method => {
    for (const lost of [false, true]) {
      const {client, fetch} = await fixture(() => {
        if (lost) throw new TypeError('Synthetic lost acknowledgement');
        return problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE');
      });
      const action = method === 'create' ? client.createConnectorPolicy(rule)
        : method === 'update' ? client.updateConnectorPolicy('one', {...rule, expectedVersion: 1})
          : method === 'delete' ? client.deleteConnectorPolicy('one', 1)
            : client.setConnectorPreference('one', 'two', preference);
      await expect(action).rejects.toBeInstanceOf(lost ? TypeError : AepProblem);
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });
});

describe('connector consumer SDK contract (synthetic service decisions)', () => {
  test('posts an exact GitLab object access check once on the authenticated management origin', async () => {
    const input = {workspace: 'fixture', workspaceUid: 'workspace-uid', companion: 'assistant', ownerUserId: 'owner',
      projectId: 42, kind: 'issue' as const, iid: 7};
    const response = {allowed: true as const, sourceId: 'https://gitlab.example.test/mcp'};
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe(gitLabEventAccessPath);
      expect(init.method).toBe('POST');
      expect(init.retry).toBeUndefined();
      expect(JSON.parse(String(init.body))).toEqual(input);
      expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${tokens.accessToken}`);
      return json(response);
    });
    expect(await client.checkGitLabEventAccess(input)).toEqual(response);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('does not retry uncertain GitLab event access writes and rejects unsafe coordinates', async () => {
    const input = {workspace: 'fixture', workspaceUid: 'workspace-uid', companion: 'assistant', ownerUserId: 'owner',
      projectId: 42, kind: 'issue' as const, iid: 7};
    const {client, fetch} = await fixture(() => { throw new TypeError('synthetic lost acknowledgement'); });
    await expect(client.checkGitLabEventAccess(input)).rejects.toBeInstanceOf(TypeError);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(() => client.checkGitLabEventAccess({...input, projectId: Number.MAX_SAFE_INTEGER + 1})).toThrow(TypeError);
    expect(() => client.checkGitLabEventAccess({...input, iid: 0})).toThrow(TypeError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('lists self/managed consumers without asserting browser ownership or adding roles', async () => {
    let calls = 0;
    const page = {items: [consumer], nextCursor: null};
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe(consumers);
      expect(init.method).toBe('GET');
      expect(init.body).toBeUndefined();
      expect(Object.fromEntries(url.searchParams)).toEqual(calls++ === 0 ? {}
        : {mode: 'managed', cursor: 'opaque/+?', limit: '1'});
      return json(page);
    });
    expect(await client.listConnectorConsumers()).toEqual(page);
    expect(await client.listConnectorConsumers({mode: 'managed', cursor: 'opaque/+?', limit: 1})).toEqual(page);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('preserves per-consumer routes and opaque effective-page cursors', async () => {
    const result = effective();
    const {client, fetch} = await fixture((url, init) => {
      expect(init.method).toBe('GET');
      if (url.search) {
        expect(url.pathname).toBe(`${consumers}/owner%2Fcompanion/connectors`);
        expect(Object.fromEntries(url.searchParams)).toEqual({cursor: 'revision?&+', limit: '4'});
        return json({items: [result], nextCursor: 'opaque-next'});
      }
      expect(url.pathname).toBe(`${consumers}/owner%2Fcompanion/connectors/tool%3Fquery%3Dno`);
      return json(result);
    });
    expect(await client.listEffectiveConnectors('owner/companion', {cursor: 'revision?&+', limit: 4}))
      .toEqual({items: [result], nextCursor: 'opaque-next'});
    expect(await client.getEffectiveConnector('owner/companion', 'tool?query=no')).toEqual(result);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('keeps preferences scoped to distinct companions and sends both compare versions', async () => {
    const writes = [preference, {...preference, expectedVersion: 3, expectedConsumerVersion: 7,
      enabled: false, connectorVersion: 2}];
    let calls = 0;
    const {client} = await fixture((url, init) => {
      expect(url.pathname).toBe(`${consumers}/companion-${calls}/connectors/connector`);
      expect(init.method).toBe('PUT');
      expect(JSON.parse(String(init.body))).toEqual(writes[calls++]);
      return json(effective());
    });
    for (const [index, write] of writes.entries()) await client.setConnectorPreference(`companion-${index}`, 'connector', write);
    expect(calls).toBe(2);
  });

  test.each(['administrator_denied', 'policy_conflict', 'version_unavailable'] as const)
  ('preserves backend %s decisions without deriving access from a personal choice', async reason => {
    const response = effective({available: false, enabled: false, selectedVersion: null,
      reason, matchedPolicyIds: ['rule-one'], matchedPoliciesTruncated: true});
    const {client} = await fixture(() => json(response));
    expect(await client.getEffectiveConnector('one', 'two')).toEqual(response);
    expect(response.preference?.enabled).toBe(true);
  });

  test('does not turn saved desired state or old observations into current adoption', async () => {
    const result = effective({decisionRevision: 'new-fixture', runtime: {state: 'adopted',
      observedRevision: 'old-fixture', observedAt: stamp}});
    const {client} = await fixture(() => json(result));
    expect(await client.setConnectorPreference('one', 'two', preference)).toEqual(result);
  });

  test('simulates saved policy using opaque consumer/connector IDs with no browser role list', async () => {
    const response = effective({forced: true, reason: 'forced_enabled'});
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe('/aep/v1/admin/connector-policy-simulation');
      expect(init.method).toBe('GET');
      expect(init.body).toBeUndefined();
      expect(Object.fromEntries(url.searchParams)).toEqual({consumerId: 'user/companion?&', connectorId: 'tool/+?'});
      return json(response);
    });
    expect(await client.simulateConnectorPolicy('user/companion?&', 'tool/+?')).toEqual(response);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each([[400, 'INVALID_CONNECTOR_PREFERENCE'], [403, 'ACCESS_DENIED'], [404, 'RESOURCE_NOT_FOUND'],
    [409, 'CONNECTOR_POLICY_LOCKED'], [409, 'VERSION_CONFLICT'], [409, 'CONNECTOR_CONSUMER_INACTIVE'],
    [426, 'PROTOCOL_VERSION_UNSUPPORTED']])('maps %i/%s without fallback grant or overwrite', async (status, code) => {
    const {client, fetch} = await fixture(() => problem(Number(status), String(code)));
    await expect(client.setConnectorPreference('one', 'two', preference)).rejects.toMatchObject({status, code});
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('reuses safe read retries rather than treating an authority outage as an empty list', async () => {
    const {client, fetch} = await fixture(() => problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE'));
    await expect(client.listConnectorConsumers()).rejects.toMatchObject({status: 503});
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test('reuses session refresh single-flight for simultaneous consumer and policy reads', async () => {
    let refreshes = 0;
    const {client} = await fixture((url, init) => {
      if (url.pathname === '/aep/v1/auth/refresh') {
        expect(url.origin).toBe('https://agents.example.test');
        refreshes++;
        return json({...tokens, accessToken: 'access-refreshed-fixture'});
      }
      expect(url.origin).toBe('https://api.example.test');
      return new Headers(init.headers).get('Authorization') === 'Bearer access-refreshed-fixture'
        ? json({items: [], nextCursor: null}) : problem(401, 'TOKEN_INVALID');
    });
    await Promise.all([client.listConnectorConsumers(), client.listConnectorPolicies()]);
    expect(refreshes).toBe(1);
  });

  test('clears the session after failed refresh without making consumers public', async () => {
    const {client, store, fetch} = await fixture(() => problem(401, 'TOKEN_INVALID'));
    await expect(client.listConnectorConsumers()).rejects.toMatchObject({status: 401});
    expect(await store.get()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test.each(['', '.', '..', 'x'.repeat(201)])('rejects unsafe identifier %j before sending', async id => {
    const {client, fetch} = await fixture(() => json(effective()));
    for (const call of [() => client.getConnectorPolicy(id), () => client.updateConnectorPolicy(id, {...rule, expectedVersion: 1}),
      () => client.deleteConnectorPolicy(id, 1), () => client.listEffectiveConnectors(id),
      () => client.getEffectiveConnector(id, 'valid'), () => client.getEffectiveConnector('valid', id),
      () => client.setConnectorPreference(id, 'valid', preference),
      () => client.simulateConnectorPolicy('valid', id)]) expect(call).toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('exports generated policy selectors, consumer kinds and first-create version input', () => {
    expectTypeOf<ConnectorPolicySubject>().toEqualTypeOf<{kind: 'enterprise'} | {kind: 'team' | 'user'; id: string} | {kind: 'role'; id: string}>();
    expectTypeOf<ConnectorConsumer['kind']>().toEqualTypeOf<'companion' | 'employee'>();
    expectTypeOf<ConnectorPreferenceWrite['connectorVersion']>().toEqualTypeOf<number | null>();
  });
});
