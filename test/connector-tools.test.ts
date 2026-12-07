import {expect, test} from 'vitest';
import {fixture, json, problem} from './connector-fixtures.js';
import type {ConnectorToolOperationWrite} from '../src/index.js';

const input: ConnectorToolOperationWrite = {id: '00000000-0000-4000-8000-000000000001', kind: 'call',
  expectedConsumerVersion: 1, expectedSelectionRevision: 'a'.repeat(64), toolName: 'ping', arguments: {value: 'one'}};

test('managed execution uses explicit consumer-scoped routes and immutable admission body', async () => {
  let calls = 0;
  const {client} = await fixture((url, init) => {
    const expected = ['/execution', '/tool-operations', `/tool-operations/${input.id}`][calls++];
    expect(url.pathname).toBe(`/aep/v1/connector-consumers/owner%2Fone${expected}`);
    if (init.method === 'POST') expect(JSON.parse(init.body as string)).toEqual(input);
    return json({state: 'queued'});
  });
  await client.getConnectorExecution('owner/one');
  await client.createConnectorToolOperation('owner/one', input);
  await client.getConnectorToolOperation('owner/one', input.id);
  expect(calls).toBe(3);
});

test('uncertain managed call admission is never replayed', async () => {
  for (const fail of [() => problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE'), () => {throw new TypeError('lost acknowledgement');}]) {
    const {client, fetch} = await fixture(fail);
    await expect(client.createConnectorToolOperation('owner', input)).rejects.toBeDefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  }
});
