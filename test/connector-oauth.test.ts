import {expect, test} from 'vitest';
import {fixture, json} from './connector-fixtures.js';

test('personal OAuth uses the scoped consumer API and does not retry mutations', async () => {
  const methods = ['GET', 'POST', 'POST', 'DELETE'];
  let count = 0;
  const {client} = await fixture((url, init) => {
    const i = count++;
    expect(init.method).toBe(methods[i]);
    const suffix = i === 1 ? '/start' : i === 2 ? '/complete' : '';
    expect(url.pathname).toBe(`/aep/v1/connector-consumers/own/connectors/gitlab/authorization${suffix}`);
    if (i === 2) expect(JSON.parse(String(init.body))).toEqual({state: 'test-state', code: 'test-code'});
    return json(i === 1 ? {authorizationUrl: 'https://gitlab.example/authorize'} : {state: 'disconnected', runtimeState: 'unavailable'});
  });
  await client.getPersonalConnectorAuthorization('own', 'gitlab');
  await client.startPersonalConnectorAuthorization('own', 'gitlab');
  await client.completePersonalConnectorAuthorization('own', 'gitlab', {state: 'test-state', code: 'test-code'});
  await client.disconnectPersonalConnectorAuthorization('own', 'gitlab');
  expect(count).toBe(4);
});
