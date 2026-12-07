import {expect, test} from 'vitest';
import {fixture, problem} from './connector-fixtures.js';
import type {ConnectorAdoptionReceipt} from '../src/index.js';

const receipt: ConnectorAdoptionReceipt = {
  deploymentId: 'synthetic', consumerId: '00000000-0000-4000-8000-000000000001', sourceUid: 'uid',
  configDigest: 'a'.repeat(64), selectionRevision: 'b'.repeat(64),
  runtimeId: '00000000-0000-4000-8000-000000000001', sequence: 1,
  observedAt: '2026-10-29T00:00:00.000Z', toolsDigest: 'c'.repeat(64), signature: 'A'.repeat(86),
};

test('submits the signed receipt once without inferring authority from the user session', async () => {
  const {client, fetch} = await fixture((url, init) => {
    expect(url.pathname).toBe('/aep/v1/connector-adoptions');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(receipt);
    return new Response(null, {status: 204});
  });
  await client.reportConnectorAdoption(receipt);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('never resubmits a receipt after dependency loss or rejected proof', async () => {
  const {client, fetch} = await fixture(() => problem(503, 'CONNECTOR_DEPENDENCY_UNAVAILABLE'));
  await expect(client.reportConnectorAdoption(receipt)).rejects.toMatchObject({status: 503});
  expect(fetch).toHaveBeenCalledTimes(1);
});
