import {describe, expect, expectTypeOf, test} from 'vitest';
import {AepProblem, type ConnectorSource, type ConnectorWrite} from '../src/index.js';
import {connector, fixture, input, json, path, problem, sources, stamp, tokens} from './connector-fixtures.js';

describe('connector catalog SDK contract (mock HTTP service)', () => {
  test('uses management origin, authenticated protocol headers and opaque cursor/filter encoding', async () => {
    const page = {items: [connector()], nextCursor: 'opaque-fixture'};
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe(path);
      expect(init.method).toBe('GET');
      expect(Object.fromEntries(url.searchParams)).toEqual({
        kind: 'mcp', enabled: 'false', search: '文档 & tools', cursor: 'a+/=?&b', limit: '5',
      });
      const headers = new Headers(init.headers);
      expect(headers.get('Authorization')).toBe(`Bearer ${tokens.accessToken}`);
      expect(headers.get('X-AEP-Protocol-Version')).toBe('1.0');
      expect(headers.get('X-Request-ID')).toBeTruthy();
      expect(headers.has('Idempotency-Key')).toBe(false);
      return json(page);
    });
    expect(await client.listConnectors({kind: 'mcp', enabled: false, search: '文档 & tools',
      cursor: 'a+/=?&b', limit: 5})).toEqual(page);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each(sources)('sends typed source $kind/$transport unchanged without inventing a registration', async source => {
    const body = input(source);
    const saved = connector({source});
    const {client, fetch} = await fixture((url, init) => {
      expect(url.pathname).toBe(path);
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual(body);
      expect(new Headers(init.headers).get('Content-Type')).toBe('application/json');
      return json(saved, 201);
    });
    expect(await client.createConnector(body)).toEqual(saved);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(saved.connectivity).toBeNull();
  });

  test('keeps shared credential IDs opaque and null clears explicit at an optimistic version', async () => {
    const writes: unknown[] = [];
    const {client} = await fixture((url, init) => {
      expect(url.pathname).toBe(`${path}/one%2Ftwo%3Fignored%3Dyes`);
      expect(url.search).toBe('');
      expect(init.method).toBe('PUT');
      writes.push(JSON.parse(String(init.body)));
      return json(connector({version: writes.length + 1}));
    });
    await client.updateConnector('one/two?ignored=yes', {...input(), credentialRequirement: 'shared',
      credentialRef: 'credential-metadata-fixture', expectedVersion: 1});
    await client.updateConnector('one/two?ignored=yes', {...input(), credentialRef: null, expectedVersion: 2});
    expect(writes).toEqual([
      {...input(), credentialRequirement: 'shared', credentialRef: 'credential-metadata-fixture', expectedVersion: 1},
      {...input(), credentialRef: null, expectedVersion: 2},
    ]);
  });

  test('preserves unchecked/unavailable/unsupported native outcomes without inferring health or tools', async () => {
    let calls = 0;
    const {client, fetch} = await fixture((url, init) => {
      expect(url.pathname).toBe(`${path}/one${calls === 0 ? '' : '/connectivity'}`);
      if (calls++ === 0) return json(connector());
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({expectedVersion: 1});
      return json({connectorId: 'one', version: 1, checkedAt: stamp,
        result: calls === 2 ? 'unavailable' : 'unsupported', reason: 'Native discovery unavailable', tools: []});
    });
    expect((await client.getConnector('one')).connectivity).toBeNull();
    expect((await client.checkConnectorConnectivity('one', 1)).result).toBe('unavailable');
    expect((await client.checkConnectorConnectivity('one', 1)).result).toBe('unsupported');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test('deletes directly despite references without deriving safety from a partial impact page', async () => {
    const impact = {connectorId: 'one', version: 3, hasReferences: true, items: [], nextCursor: 'later'};
    const {client, fetch} = await fixture((url, init) => {
      if (init.method === 'GET') {
        expect(url.pathname).toBe(`${path}/one/impact`);
        expect(Object.fromEntries(url.searchParams)).toEqual({cursor: 'page+2', limit: '1'});
        return json(impact);
      }
      expect(url.pathname).toBe(`${path}/one`);
      expect(url.search).toBe('?expectedVersion=3');
      expect(init.method).toBe('DELETE');
      expect(init.body).toBeUndefined();
      return json(null, 204);
    });
    expect(await client.getConnectorImpact('one', {cursor: 'page+2', limit: 1})).toEqual(impact);
    await expect(client.deleteConnector('one', 3)).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('reports the consumer inventory lease without inventing a digest', async () => {
    const status = {
      namespace: 'employees', observed: true, fresh: false, reason: 'stale_sources',
      version: 7, sourceHash: 'a'.repeat(64), sourcesFresh: false, currentHash: null,
      observedAt: stamp, validUntil: stamp,
    } as const;
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe('/aep/v1/admin/connector-inventory');
      expect(init.method).toBe('GET');
      expect(init.body).toBeUndefined();
      return json(status);
    });
    const result = await client.getConnectorInventoryStatus();
    expect(result).toEqual(status);
    expect(result.currentHash).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('accepts only the service retirement acknowledgement without fallback or polling', async () => {
    const {client, fetch} = await fixture((url, init) => {
      expect(url.pathname).toBe(`${path}/one%2Ftwo`);
      expect(url.search).toBe('?expectedVersion=4');
      expect(init.method).toBe('DELETE');
      return json(null, 204);
    });
    await expect(client.deleteConnector('one/two', 4)).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each([[400, 'INVALID_CONNECTOR'], [403, 'ACCESS_DENIED'], [404, 'RESOURCE_NOT_FOUND'],
    [409, 'VERSION_CONFLICT'], [426, 'PROTOCOL_VERSION_UNSUPPORTED']])('preserves %i %s RFC 9457 errors', async (status, code) => {
    const {client, fetch} = await fixture(() => problem(Number(status), String(code)));
    await expect(client.updateConnector('one', {...input(), expectedVersion: 1})).rejects.toMatchObject({
      name: 'AepProblem', status, code, requestId: 'connector-request-fixture',
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each(['create', 'update', 'delete', 'check'] as const)('never retries uncertain %s writes on a transient status or lost response', async method => {
    for (const lost of [false, true]) {
      const {client, fetch} = await fixture(() => {
        if (lost) throw new TypeError('Synthetic lost acknowledgement');
        return problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE');
      });
      const action = method === 'create' ? client.createConnector(input())
        : method === 'update' ? client.updateConnector('one', {...input(), expectedVersion: 1})
          : method === 'delete' ? client.deleteConnector('one', 1) : client.checkConnectorConnectivity('one', 1);
      await expect(action).rejects.toBeInstanceOf(lost ? TypeError : AepProblem);
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  test('retains existing bounded read retries', async () => {
    let calls = 0;
    const {client, fetch} = await fixture(() => ++calls < 3
      ? problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE') : json({items: [], nextCursor: null}));
    expect(await client.listConnectors()).toEqual({items: [], nextCursor: null});
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(new URL(String(fetch.mock.calls[0]?.[0])).search).toBe('');
  });

  test('reuses refresh single-flight and management routing for concurrent catalog reads', async () => {
    let refreshes = 0;
    const {client, fetch} = await fixture((url, init) => {
      if (url.pathname === '/aep/v1/auth/refresh') {
        expect(url.origin).toBe('https://agents.example.test');
        expect(JSON.parse(String(init.body))).toEqual({refreshToken: tokens.refreshToken});
        refreshes++;
        return json({...tokens, accessToken: 'connector-refreshed-fixture'});
      }
      expect(url.origin).toBe('https://api.example.test');
      return new Headers(init.headers).get('Authorization') === 'Bearer connector-refreshed-fixture'
        ? json(connector()) : problem(401, 'TOKEN_INVALID');
    });
    await expect(Promise.all([client.getConnector('one'), client.getConnector('two')])).resolves.toEqual([connector(), connector()]);
    expect(refreshes).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  test('clears the existing session after rejected refresh rather than treating the catalog as public', async () => {
    const {client, store, fetch} = await fixture(() => problem(401, 'TOKEN_INVALID'));
    await expect(client.listConnectors()).rejects.toMatchObject({status: 401, code: 'TOKEN_INVALID'});
    expect(await store.get()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test.each(['', '.', '..', 'x'.repeat(201)])('rejects unsafe path identifier %j before URL normalization', async id => {
    const {client, fetch} = await fixture(() => json(connector()));
    expect(() => client.getConnector(id)).toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('exports generated discriminated source and write types', () => {
    expectTypeOf<ConnectorWrite['source']>().toEqualTypeOf<ConnectorSource>();
    expectTypeOf<Extract<ConnectorSource, {kind: 'skill'}>>().toEqualTypeOf<{
      kind: 'skill'; skillId: string; version: string;
    }>();
  });
});
