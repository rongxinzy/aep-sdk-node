import {describe, expect, expectTypeOf, test} from 'vitest';
import type {ConnectorPolicyWrite} from '../src/index.js';
import {fixture, json, stamp} from './connector-fixtures.js';
import {effective} from './connector-access-fixtures.js';

const grant: ConnectorPolicyWrite = {
  connectorId: 'synthetic-mcp', subject: {kind: 'role', id: 'role/employee'},
  effect: 'allow', connectorVersion: null, reason: 'Synthetic role grant',
};
const response = {...grant, id: 'grant/one', version: 1, createdAt: stamp, updatedAt: stamp};

describe('connector role and team grants (mock transport, not service authorization)', () => {
  test('sends role access through existing policy CRUD and role filters', async () => {
    let step = 0;
    const {client} = await fixture((url, init) => {
      const current = step++;
      expect(new Headers(init.headers).get('Authorization')).toMatch(/^Bearer /);
      expect(init.method).toBe(['POST', 'GET', 'PUT', 'DELETE'][current]);
      if (current === 0) {
        expect(JSON.parse(String(init.body))).toEqual(grant);
        return json(response, 201);
      }
      if (current === 1) {
        expect(Object.fromEntries(url.searchParams)).toEqual({subjectKind: 'role', subjectId: 'role/employee'});
        return json({items: [response], nextCursor: null});
      }
      expect(url.pathname).toBe('/aep/v1/admin/connector-policies/grant%2Fone');
      if (current === 2) {
        expect(JSON.parse(String(init.body))).toEqual({...grant, expectedVersion: 1});
        return json({...response, version: 2});
      }
      expect(url.search).toBe('?expectedVersion=2');
      return json(null, 204);
    });
    expect(await client.createConnectorPolicy(grant)).toEqual(response);
    expect((await client.listConnectorPolicies({subjectKind: 'role', subjectId: 'role/employee'})).items).toEqual([response]);
    expect((await client.updateConnectorPolicy(response.id, {...grant, expectedVersion: 1})).version).toBe(2);
    await client.deleteConnectorPolicy(response.id, 2);
    expect(step).toBe(4);
  });

  test('preserves a denied effective result despite a stored enabled preference', async () => {
    const denied = effective({available: false, enabled: false, selectedVersion: null,
      reason: 'authorization_required', forced: true});
    const {client} = await fixture(() => json(denied));
    const actual = await client.getEffectiveConnector('employee', grant.connectorId);
    expect(actual).toEqual(denied);
    expect(actual.preference?.enabled).toBe(true);
  });

  test('generated write types allow only role grants and reject version pins', () => {
    type AccessGrant = Extract<ConnectorPolicyWrite, {effect: 'allow'}>;
    expectTypeOf<AccessGrant['subject']>().toEqualTypeOf<
      {kind: 'role'; id: string}
    >();
    expectTypeOf<AccessGrant['connectorVersion']>().toEqualTypeOf<null>();
    expectTypeOf<Extract<ConnectorPolicyWrite, {effect: 'deny' | 'force_enable'}>['subject']>()
      .toEqualTypeOf<{kind: 'enterprise'} | {kind: 'team' | 'user'; id: string}>();
  });
});
