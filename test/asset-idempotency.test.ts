import {expect, test} from 'vitest';
import type {AssetMCPCreate} from '../src/index.js';
import {AepProblem} from '../src/index.js';
import {fixture, json} from './connector-fixtures.js';

const input = {typeId: 'printer', name: 'Office', spec: {uri: 'ipp://192.0.2.4/ipp/print', connection: 'direct'}};

test('reuses the asset creation key and preserves the legacy optional header', async () => {
  let count = 0;
  const {client} = await fixture((url, init) => {
    expect(url.pathname).toBe('/aep/v1/admin/assets');
    expect(new Headers(init.headers).get('Idempotency-Key')).toBe(count++ < 2 ? 'create.office-1' : null);
    expect(JSON.parse(String(init.body))).toEqual(input);
    return json({...input, id: 'original'}, 201);
  });
  for (let i = 0; i < 2; i++) expect((await client.createAsset(input, {idempotencyKey: 'create.office-1'})).id).toBe('original');
  await client.createAsset(input);
  for (const key of ['', 'bad key', 'x'.repeat(129)]) {
    expect(() => client.createAsset(input, {idempotencyKey: key})).toThrow(TypeError);
  }
  expect(count).toBe(3);
});

test('adopts existing assets using explicit roles and exposes conflicts', async () => {
  const input: AssetMCPCreate = {roleIds: ['office']};
  let count = 0;
  const {client} = await fixture((url, init) => {
    expect(url.pathname).toBe('/aep/v1/admin/assets/existing/mcp');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('X-AEP-Protocol-Version')).toBe('1.0');
    expect(JSON.parse(String(init.body))).toEqual(input);
    if (count++ === 0) return json({id: 'existing', typeId: 'printer'}, 200);
    return json({type: 'about:blank', title: 'Conflict', status: 409, code: 'ASSET_MCP_CONFLICT', requestId: 'test'}, 409);
  });
  expect((await client.createAssetMCP('existing', input)).id).toBe('existing');
  await expect(client.createAssetMCP('existing', input)).rejects.toMatchObject({status: 409, code: 'ASSET_MCP_CONFLICT'} satisfies Partial<AepProblem>);
});
