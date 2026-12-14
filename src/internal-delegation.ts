import {HttpMethod} from './constants.js';
import {AepProblem} from './problem.js';
import type {components} from './generated/aep-v1-internal-delegation.js';
import {segment} from './client-values.js';

type Schemas = components['schemas'];

export type DelegatedEntitlementRequest = Schemas['DelegatedEntitlementRequest'];
export type DelegatedEntitlementResponse = Schemas['DelegatedEntitlementResponse'];
export type DelegatedDataScopeRequest = Schemas['DelegatedDataScopeRequest'];
export type DelegatedDataScopeContext = Schemas['DelegatedDataScopeContext'];
export type DelegatedRuntimeAssetList = Schemas['DelegatedRuntimeAssetList'];
export type DelegatedAssetExecuteRequest = Schemas['DelegatedAssetExecuteRequest'];
export type DelegatedAssetExecuteResponse = Schemas['DelegatedAssetExecuteResponse'];

export interface InternalDelegationClientOptions {
  /** Cluster-internal (:8081) origin of aep-control-service (no credentials, query, fragment, or custom path). */
  baseUrl: string;
  /** Portal internal service token sent in X-AEP-Portal-Service-Token. */
  portalServiceToken: string;
  defaultTimeoutMs?: number;
  fetch?: typeof globalThis.fetch;
}

export interface InternalDelegationCallOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface ExecuteDelegatedAssetOptions extends InternalDelegationCallOptions {
  /** Optional header carrier when delegationAssertion is omitted from the JSON body. */
  delegationAssertionHeader?: string;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_ASSERTION_LENGTH = 8192;
const MAX_TOKEN_LENGTH = 16384;

/**
 * Server-side client for AEP cluster-internal (:8081) delegated turn governance APIs.
 * Authenticates via X-AEP-Portal-Service-Token and passes Portal-signed Ed25519
 * TurnDelegationAssertion JWTs. Never retries mutating calls or persists assertions.
 */
export class InternalDelegationClient {
  readonly #origin: string;
  readonly #portalServiceToken: string;
  readonly #defaultTimeoutMs: number;
  readonly #fetch: typeof globalThis.fetch;

  constructor(options: InternalDelegationClientOptions) {
    const url = new URL(options.baseUrl);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== '/'
    ) {
      throw new TypeError('Invalid internal delegation baseUrl: expected http(s) origin without path, query, or credentials');
    }
    validateHeaderToken(options.portalServiceToken, 'portalServiceToken', MAX_TOKEN_LENGTH);
    this.#origin = url.origin;
    this.#portalServiceToken = options.portalServiceToken;
    this.#defaultTimeoutMs = options.defaultTimeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.#fetch = options.fetch ?? globalThis.fetch;
  }

  /** Exchange a Portal-signed TurnDelegationAssertion for a short-lived employee-model-tool entitlement JWT. */
  issueDelegatedEntitlement(
    input: DelegatedEntitlementRequest,
    options?: InternalDelegationCallOptions,
  ): Promise<DelegatedEntitlementResponse> {
    validateAssertion(input.delegationAssertion);
    return this.#request<DelegatedEntitlementResponse>(
      HttpMethod.Post,
      '/internal/v1/gateway/delegated-entitlements',
      input,
      undefined,
      options,
    );
  }

  /** Resolve effective data-scope retrieval context solely from a verified TurnDelegationAssertion. */
  resolveDelegatedDataScope(
    input: DelegatedDataScopeRequest,
    options?: InternalDelegationCallOptions,
  ): Promise<DelegatedDataScopeContext> {
    validateAssertion(input.delegationAssertion);
    return this.#request<DelegatedDataScopeContext>(
      HttpMethod.Post,
      '/internal/v1/data-scope/resolve',
      input,
      undefined,
      options,
    );
  }

  /** List active runtime assets bound to the digital employee identified in the signed TurnDelegationAssertion. */
  listDelegatedRuntimeAssets(
    delegationAssertion: string,
    options?: InternalDelegationCallOptions,
  ): Promise<DelegatedRuntimeAssetList> {
    validateAssertion(delegationAssertion);
    return this.#request<DelegatedRuntimeAssetList>(
      HttpMethod.Get,
      '/internal/v1/assets/runtime',
      undefined,
      {'X-AEP-Delegation-Assertion': delegationAssertion},
      options,
    );
  }

  /** Execute a governed asset capability on behalf of a delegated turn. */
  executeDelegatedAsset(
    assetId: string,
    input: DelegatedAssetExecuteRequest,
    options?: ExecuteDelegatedAssetOptions,
  ): Promise<DelegatedAssetExecuteResponse> {
    const safeAssetId = validateAssetId(assetId);
    const extraHeaders: Record<string, string> = {};
    if (options?.delegationAssertionHeader !== undefined) {
      validateAssertion(options.delegationAssertionHeader);
      extraHeaders['X-AEP-Delegation-Assertion'] = options.delegationAssertionHeader;
    } else if (input.delegationAssertion !== undefined) {
      validateAssertion(input.delegationAssertion);
    } else {
      throw new TypeError('executeDelegatedAsset requires delegationAssertion in body or delegationAssertionHeader option');
    }
    return this.#request<DelegatedAssetExecuteResponse>(
      HttpMethod.Post,
      `/internal/v1/assets/${safeAssetId}/execute`,
      input,
      extraHeaders,
      options,
    );
  }

  async #request<T>(
    method: HttpMethod,
    path: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
    options?: InternalDelegationCallOptions,
  ): Promise<T> {
    const timeoutMs = options?.timeoutMs ?? this.#defaultTimeoutMs;
    const timeoutSignal = AbortSignal.timeout(timeoutMs);
    const signal = options?.signal ? AbortSignal.any([timeoutSignal, options.signal]) : timeoutSignal;

    const headers: Record<string, string> = {
      'X-AEP-Portal-Service-Token': this.#portalServiceToken,
      ...extraHeaders,
    };
    let serializedBody: string | undefined;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      serializedBody = JSON.stringify(body);
    }

    const response = await this.#fetch(`${this.#origin}${path}`, {
      method,
      headers,
      body: serializedBody,
      redirect: 'error',
      signal,
    });

    const text = await response.text();
    const contentType = response.headers.get('Content-Type') ?? '';
    let parsed: unknown = undefined;
    if (text) {
      if (contentType.includes('json')) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      } else {
        parsed = text;
      }
    }

    if (!response.ok) {
      throw AepProblem.from(response.status, parsed, response.headers.get('X-Request-ID'));
    }
    return parsed as T;
  }
}

function validateHeaderToken(value: string, label: string, maxLen: number): void {
  if (typeof value !== 'string' || value.length < 1 || value.length > maxLen || /\s/.test(value)) {
    throw new TypeError(`Invalid ${label}`);
  }
}

function validateAssertion(value: string): void {
  validateHeaderToken(value, 'delegationAssertion', MAX_ASSERTION_LENGTH);
}

function validateAssetId(assetId: string): string {
  if (typeof assetId !== 'string' || !assetId.length || assetId.length > 200 || assetId === '.' || assetId === '..') {
    throw new TypeError('assetId must be a nonempty path identifier of at most 200 characters');
  }
  return segment(assetId);
}
