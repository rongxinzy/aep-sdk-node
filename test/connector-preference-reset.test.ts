import {describe, expect, expectTypeOf, test} from 'vitest';
import {AepProblem, type ConnectorPreference, type ConnectorPreferenceRecord,
  type ConnectorPreferenceReset} from '../src/index.js';
import {fixture, json, problem, stamp, tokens} from './connector-fixtures.js';
import {effective} from './connector-access-fixtures.js';

const versions: ConnectorPreferenceReset = {expectedVersion: 3, expectedConsumerVersion: 7};
const reset: ConnectorPreference = {version: 4, enabled: false, connectorVersion: null, reset: true, updatedAt: stamp};
const record: ConnectorPreferenceRecord = {
  id: '019a0000-0000-7000-8000-000000000001', consumerId: '019a0000-0000-7000-8000-000000000002',
  consumerVersion: 7, connectorId: 'connector-fixture', consumerActive: false, consumerRetired: true, preference: reset,
};

describe('preference reset SDK contract (mock service, not authorization/adoption acceptance)', () => {
  test('uses management origin, session and bodyless versioned DELETE on encoded consumer/connector IDs', async () => {
    const response = effective({consumerVersion: 7, preference: reset, enabled: false, selectedVersion: null,
      reason: 'default_available', decisionRevision: 'after-reset'});
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe('/aep/v1/connector-consumers/owner%2Fcompanion/connectors/tool%3Fother%3Dno/preference');
      expect(Object.fromEntries(url.searchParams)).toEqual({expectedVersion: '3', expectedConsumerVersion: '7'});
      expect(init.method).toBe('DELETE');
      expect(init.body).toBeUndefined();
      const headers = new Headers(init.headers);
      expect(headers.get('Authorization')).toBe(`Bearer ${tokens.accessToken}`);
      expect(headers.get('X-AEP-Protocol-Version')).toBe('1.0');
      expect(headers.get('X-Request-ID')).toBeTruthy();
      return json(response);
    });
    expect(await client.resetConnectorPreference('owner/companion', 'tool?other=no', versions)).toEqual(response);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('preserves forced effective loading while returning cleared personal history', async () => {
    const response = effective({forced: true, reason: 'forced_enabled', preference: reset});
    const {client} = await fixture(() => json(response));
    expect(await client.resetConnectorPreference('one', 'two', versions)).toEqual(response);
    expect(response.enabled).toBe(true);
    expect(response.preference?.enabled).toBe(false);
  });

  test.each([undefined, false, true])('preserves optional reset=%s without normalizing server history', async flag => {
    const preference = {...reset};
    if (flag === undefined) delete preference.reset;
    else preference.reset = flag;
    const response = effective({preference});
    const {client} = await fixture(() => json(response));
    expect(await client.getEffectiveConnector('one', 'two')).toEqual(response);
    expect(response.preference?.version).toBe(4);
  });

  test('reads retained retired metadata then clears the reference without deleting local history', async () => {
    let calls = 0;
    const {client, fetch} = await fixture((url, init) => {
      expect(url.origin).toBe('https://api.example.test');
      expect(url.pathname).toBe('/aep/v1/admin/connector-preferences/ref%2Fone%3Fother%3Dno');
      expect(init.body).toBeUndefined();
      expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${tokens.accessToken}`);
      expect(new Headers(init.headers).get('X-AEP-Protocol-Version')).toBe('1.0');
      if (calls++ === 1) {
        expect(init.method).toBe('DELETE');
        expect(Object.fromEntries(url.searchParams)).toEqual({expectedVersion: '3', expectedConsumerVersion: '7'});
        return json(null, 204);
      }
      expect(init.method).toBe('GET');
      expect(url.search).toBe('');
      return json(record);
    });
    const id = 'ref/one?other=no';
    expect(await client.getConnectorPreferenceRecord(id)).toEqual(record);
    await expect(client.clearConnectorPreferenceReference(id, versions)).resolves.toBeUndefined();
    expect(await client.getConnectorPreferenceRecord(id)).toEqual(record);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  test('reselection preserves the positive reset version rather than recreating version zero', async () => {
    const write = {expectedVersion: reset.version, expectedConsumerVersion: 7, enabled: true, connectorVersion: 2};
    const response = effective({preference: {...reset, version: 5, enabled: true, connectorVersion: 2, reset: false}});
    const {client} = await fixture((_url, init) => {
      expect(JSON.parse(String(init.body))).toEqual(write);
      return json(response);
    });
    expect(await client.setConnectorPreference('one', 'two', write)).toEqual(response);
  });

  test.each(['own', 'administrative'] as const)('never retries uncertain %s resets', async mode => {
    for (const lost of [false, true]) {
      const {client, fetch} = await fixture(() => {
        if (lost) throw new TypeError('Synthetic lost acknowledgement');
        return problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE');
      });
      const action = mode === 'own' ? client.resetConnectorPreference('one', 'two', versions)
        : client.clearConnectorPreferenceReference(record.id, versions);
      await expect(action).rejects.toBeInstanceOf(lost ? TypeError : AepProblem);
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  test.each([[400, 'INVALID_CONNECTOR_PREFERENCE'], [403, 'ACCESS_DENIED'], [404, 'RESOURCE_NOT_FOUND'],
    [409, 'CONNECTOR_PREFERENCE_IN_USE'], [409, 'VERSION_CONFLICT'], [503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE']])
  ('maps %i/%s without retry or fallback writes', async (status, code) => {
    for (const mode of ['own', 'administrative']) {
      const {client, fetch} = await fixture(() => problem(Number(status), String(code)));
      const action = mode === 'own' ? client.resetConnectorPreference('one', 'two', versions)
        : client.clearConnectorPreferenceReference(record.id, versions);
      await expect(action).rejects.toMatchObject({status, code});
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  test.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])('rejects invalid compare version %s before sending', async value => {
    const {client, fetch} = await fixture(() => json(null, 204));
    for (const input of [{...versions, expectedVersion: value}, {...versions, expectedConsumerVersion: value}]) {
      expect(() => client.resetConnectorPreference('one', 'two', input)).toThrow(TypeError);
      expect(() => client.clearConnectorPreferenceReference(record.id, input)).toThrow(TypeError);
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  test.each(['', '.', '..', 'x'.repeat(201)])('rejects unsafe opaque ID %j before sending', async id => {
    const {client, fetch} = await fixture(() => json(record));
    for (const call of [() => client.resetConnectorPreference(id, 'valid', versions),
      () => client.resetConnectorPreference('valid', id, versions), () => client.getConnectorPreferenceRecord(id),
      () => client.clearConnectorPreferenceReference(id, versions)]) expect(call).toThrow(TypeError);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('exports generated retained-record and reset types', () => {
    expectTypeOf<ConnectorPreference['reset']>().toEqualTypeOf<boolean | undefined>();
    expectTypeOf<ConnectorPreferenceReset>().toEqualTypeOf<{expectedVersion: number; expectedConsumerVersion: number}>();
    expectTypeOf<ConnectorPreferenceRecord['preference']>().toEqualTypeOf<ConnectorPreference>();
  });
});
