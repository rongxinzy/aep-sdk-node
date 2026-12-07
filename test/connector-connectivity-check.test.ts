import {describe, expect, expectTypeOf, test} from 'vitest';
import {AepProblem, type ConnectorConnectivity, type ConnectorConnectivityCheck} from '../src/index.js';
import {fixture, json, path, problem, stamp, tokens} from './connector-fixtures.js';

const identity = {id: 'check-fixture', connectorId: 'connector-fixture', version: 3,
  createdAt: stamp, updatedAt: stamp, deadlineAt: '2026-10-22T00:02:00Z'};
const pending: ConnectorConnectivityCheck = {...identity, state: 'pending', result: null, failureCode: null};
const available: ConnectorConnectivity = {connectorId: identity.connectorId, version: 3,
  checkedAt: stamp, result: 'available', reason: null, tools: [{name: 'read', description: 'Synthetic tool'}]};
const terminal: ConnectorConnectivityCheck[] = [
  {...identity, state: 'completed', result: available, failureCode: null},
  {...identity, state: 'completed', result: {...available, tools: []}, failureCode: null},
  {...identity, state: 'completed', result: {...available, result: 'unavailable', tools: [], reason: 'Unavailable'}, failureCode: null},
  {...identity, state: 'completed', result: {...available, result: 'unsupported', tools: [], reason: 'Unsupported'}, failureCode: null},
  {...identity, state: 'superseded', result: null, failureCode: 'CONNECTOR_CHANGED'},
  {...identity, state: 'cancelled', result: null, failureCode: 'AUTHORIZATION_CHANGED'},
  {...identity, state: 'failed', result: null, failureCode: 'DEPENDENCY_UNAVAILABLE'},
  {...identity, state: 'failed', result: null, failureCode: 'DEADLINE_EXCEEDED'},
];

describe('async connector check SDK contract (mock HTTP, no native acceptance)', () => {
  test('submits a versioned check through the management session without polling or tool execution', async () => {
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe(`${path}/one%2Ftwo%3Fother%3Dno/connectivity-checks`);
      expect(url.search).toBe('');
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({expectedVersion: 3});
      const headers = new Headers(init.headers);
      expect(headers.get('Authorization')).toBe(`Bearer ${tokens.accessToken}`);
      expect(headers.get('X-AEP-Protocol-Version')).toBe('1.0');
      expect(headers.get('X-Request-ID')).toBeTruthy();
      expect(headers.has('Idempotency-Key')).toBe(false);
      return json(pending, 202);
    });
    expect(await client.createConnectorConnectivityCheck('one/two?other=no', 3)).toEqual(pending);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test.each([pending, {...pending, state: 'running'} as ConnectorConnectivityCheck, ...terminal])(
    'preserves state $state, result and failure classification without inferred availability', async response => {
      const {client, fetch} = await fixture((url, init) => {
        expect(url.origin).toBe('https://api.example.test');
        expect(url.pathname).toBe(`${path}/one%2Ftwo/connectivity-checks/check%3Fnext%3Dno%2Fend`);
        expect(url.search).toBe('');
        expect(init.method).toBe('GET');
        expect(init.body).toBeUndefined();
        expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${tokens.accessToken}`);
        return json(response);
      });
      expect(await client.getConnectorConnectivityCheck('one/two', 'check?next=no/end')).toEqual(response);
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  test.each([false, true])('never replays submission after an uncertain response (lost=%s)', async lost => {
    const {client, fetch} = await fixture(() => {
      if (lost) throw new TypeError('Synthetic lost acknowledgement');
      return problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE');
    });
    await expect(client.createConnectorConnectivityCheck('one', 3)).rejects.toBeInstanceOf(lost ? TypeError : AepProblem);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('bounds status read retries without resubmitting native work', async () => {
    let calls = 0;
    const {client, fetch} = await fixture((_url, init) => {
      expect(init.method).toBe('GET');
      return ++calls < 3 ? problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE') : json(pending);
    });
    expect(await client.getConnectorConnectivityCheck('one', 'check')).toEqual(pending);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test.each([[403, 'ACCESS_DENIED'], [404, 'RESOURCE_NOT_FOUND'], [409, 'VERSION_CONFLICT'],
    [400, 'INVALID_CONNECTOR']])('preserves %i %s without fallback to synchronous discovery', async (status, code) => {
    const {client, fetch} = await fixture(() => problem(Number(status), String(code)));
    await expect(client.createConnectorConnectivityCheck('one', 3)).rejects.toMatchObject({status, code});
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('status reads do not survive a rejected session refresh', async () => {
    const {client, store, fetch} = await fixture(() => problem(401, 'TOKEN_INVALID'));
    await expect(client.getConnectorConnectivityCheck('one', 'check')).rejects.toMatchObject({status: 401, code: 'TOKEN_INVALID'});
    expect(await store.get()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test.each(['', '.', '..', 'x'.repeat(201)])('rejects unsafe connector/check path identifier %j before transport', async id => {
    const {client, fetch} = await fixture(() => json(pending));
    expect(() => client.createConnectorConnectivityCheck(id, 3)).toThrow(TypeError);
    expect(() => client.getConnectorConnectivityCheck(id, 'safe')).toThrow(TypeError);
    expect(() => client.getConnectorConnectivityCheck('safe', id)).toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('exports a discriminated generated result and preserves the synchronous API', async () => {
    function result(check: ConnectorConnectivityCheck) {
      if (check.state === 'completed') {
        expectTypeOf(check.result).toEqualTypeOf<ConnectorConnectivity>();
        expectTypeOf(check.failureCode).toEqualTypeOf<null>();
      } else {
        expectTypeOf(check.result).toEqualTypeOf<null>();
      }
    }
    result(terminal[0]!);
    const {client, fetch} = await fixture((url, init) => {
      expect(url.pathname).toBe(`${path}/one/connectivity`);
      expect(init.method).toBe('POST');
      return json(available);
    });
    expect(await client.checkConnectorConnectivity('one', 3)).toEqual(available);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
