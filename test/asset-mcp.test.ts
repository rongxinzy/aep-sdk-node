import {expect, expectTypeOf, test} from 'vitest';
import type {AssetCreate, Connector, EffectiveConnector} from '../src/index.js';
import {fixture, json} from './connector-fixtures.js';

test('creates assets with role grants using the public management contract', async () => {
  const input: AssetCreate = {typeId: 'printer', name: 'Office printer', spec: {host: '192.0.2.4'}, roleIds: ['role/office']};
  const {client} = await fixture((url, init) => {
    expect(url.pathname).toBe('/aep/v1/admin/assets');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('X-AEP-Protocol-Version')).toBe('1.0');
    expect(JSON.parse(String(init.body))).toEqual(input);
    return json({...input, id: 'asset-one'}, 201);
  });
  expect((await client.createAsset(input)).id).toBe('asset-one');
  expectTypeOf<AssetCreate['roleIds']>().toEqualTypeOf<string[] | undefined>();
  expectTypeOf<Connector['assetId']>().toEqualTypeOf<string | undefined>();
  expectTypeOf<EffectiveConnector['assetType']>().toEqualTypeOf<string | undefined>();
});
