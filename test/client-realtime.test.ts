import {expect, test} from 'vitest';

import {AepClient, MemoryTokenStore} from '../src/index.js';
import type {AepRequest, AepResponse, AepTokens, AepTransport} from '../src/index.js';

const tokens: AepTokens = {
  accessToken: 'access-fixture', refreshToken: 'refresh-fixture', modelAccessToken: 'model-fixture',
  tokenType: 'Bearer', expiresIn: 300, modelAccessExpiresIn: 300, passwordChangeRequired: false,
};

function realtimeClient(id: string, gatewayBaseUrl: string) {
  const transport: AepTransport = {
    async request<T>(_base: string, request: AepRequest): Promise<AepResponse<T>> {
      const data = request.path === '/aep/v1/metadata'
        ? {capabilities: ['model_gateway'], modelGateway: {baseUrl: gatewayBaseUrl}}
        : {models: [{id, protocol: 'openai-realtime', enabled: true, capabilities: ['realtime-audio']}]};
      return {status: 200, headers: new Headers(), data: data as T};
    },
  };
  return new AepClient({baseUrl: 'https://control.example', tokenStore: new MemoryTokenStore(tokens), transport});
}

test.each([
  ['voice-realtime', 'voice-realtime'],
  ['Qwen3.8_Omni/Flash', 'qwen3-8-omni-flash'],
  ['---Voice--Realtime---', 'voice--realtime'],
  ['a'.repeat(39) + '-suffix-2', 'a'.repeat(39)],
  ['a'.repeat(40) + '-2', 'a'.repeat(40)],
  ['语音', 'model'],
  ['İVoice🔊', 'ivoice'],
])('uses the gateway path slug but retains the exact wire model: %s', async (id, slug) => {
  const connection = await realtimeClient(id, 'https://gateway.example:8443/openai/v1').getModelRealtimeConnection(id);
  expect(connection.url).toBe(`wss://gateway.example:8443/${slug}/v1/realtime?model=${encodeURIComponent(id)}`);
  expect(connection.model.id).toBe(id);
  expect(connection.apiKey).toBe('model-fixture');
});

test('resolves a relative HTTP gateway for local server-side bridges', async () => {
  const connection = await realtimeClient('voice', '/openai/v1').getModelRealtimeConnection('voice');
  expect(connection.url).toBe('wss://control.example/voice/v1/realtime?model=voice');
});

test('returns the model token rotated while loading the authorized catalog', async () => {
  const rotated = {...tokens, accessToken: 'new-access', modelAccessToken: 'new-model'};
  let refreshed = false;
  const transport: AepTransport = {
    async request<T>(_base: string, request: AepRequest): Promise<AepResponse<T>> {
      let data: unknown;
      if (request.path === '/aep/v1/metadata') {
        data = {capabilities: ['model_gateway'], modelGateway: {baseUrl: 'https://gateway.example/v1'}};
      } else if (request.path === '/aep/v1/auth/refresh') {
        refreshed = true;
        data = rotated;
      } else if (!refreshed) {
        return {status: 401, headers: new Headers(), data: {} as T};
      } else {
        data = {models: [{id: 'voice', protocol: 'openai-realtime', enabled: true}]};
      }
      return {status: 200, headers: new Headers(), data: data as T};
    },
  };
  const client = new AepClient({baseUrl: 'https://control.example', tokenStore: new MemoryTokenStore(tokens), transport});
  expect((await client.getModelRealtimeConnection('voice')).apiKey).toBe('new-model');
});
