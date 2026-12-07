import {AepCapability} from './constants.js';
import {AepProblem} from './problem.js';
import type {AepTokens, ModelConnection, ModelRealtimeConnection, ServiceMetadata, UserModelList} from './types.js';

export function modelConnection(baseUrl: string, metadata: ServiceMetadata, tokens: AepTokens | null): ModelConnection {
  if (!metadata.capabilities.includes(AepCapability.ModelGateway) || !metadata.modelGateway) {
    throw new AepProblem({
      type: 'https://aep.example/problems/capability-not-supported',
      title: 'Model gateway is not supported', status: 501, code: 'CAPABILITY_NOT_SUPPORTED',
    });
  }
  if (!tokens) {
    throw new AepProblem({
      type: 'https://aep.example/problems/no-session',
      title: 'No active AEP session', status: 401, code: 'NO_SESSION',
    });
  }
  return {
    ...metadata.modelGateway,
    baseUrl: new URL(metadata.modelGateway.baseUrl, baseUrl).toString(),
    apiKey: tokens.modelAccessToken,
    expiresIn: tokens.modelAccessExpiresIn,
  };
}

export function realtimeConnection(connection: ModelConnection, models: UserModelList, modelId: string): ModelRealtimeConnection {
  const model = models.models.find(item => item.id === modelId);
  if (!model) {
    throw new AepProblem({
      type: 'https://aep.example/problems/model-not-found',
      title: 'Model not found', status: 404, code: 'MODEL_NOT_FOUND',
    });
  }
  if (model.protocol !== 'openai-realtime' || !model.enabled) {
    throw new AepProblem({
      type: 'https://aep.example/problems/model-protocol-unsupported',
      title: 'Model is not a realtime model', status: 400, code: 'MODEL_PROTOCOL_UNSUPPORTED',
    });
  }
  const gateway = new URL(connection.baseUrl);
  const scheme = gateway.protocol === 'https:' ? 'wss:' : 'ws:';
  // Match services/internal/modelroute.Slug, including legacy catalog IDs and
  // generated IDs whose uniqueness suffix extends beyond 40 characters. Only
  // the path is sanitized; authorization and the provider use the exact ID.
  // Lower one code point at a time to match Go's simple lowercase mapping
  // (not JavaScript's context-sensitive / multi-code-point case expansion).
  const slug = Array.from(model.id, character => character.toLowerCase().slice(0, 1).replace(/[^a-z0-9-]/g, '-'))
    .join('').replace(/^-+|-+$/g, '')
    .slice(0, 40).replace(/^-+|-+$/g, '') || 'model';
  return {
    url: `${scheme}//${gateway.host}/${slug}/v1/realtime?model=${encodeURIComponent(model.id)}`,
    protocol: 'openai-realtime', apiKey: connection.apiKey, expiresIn: connection.expiresIn, model,
  };
}
