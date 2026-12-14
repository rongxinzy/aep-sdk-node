import type {components} from './generated/aep-v1-delegation.js';
import type {DelegationCoreTransport, DelegationInput, ConsumeDelegationInput, DelegationStateInput, IssuedDelegation, ConsumeDelegationResult, ValidatedDelegationContext} from './delegation-core.js';
type Schemas = components['schemas'];
/** Server-side only. Credentials are per call; no persistence, signing or retries. */
export class DelegationHttpTransport implements DelegationCoreTransport {
  private readonly origin: string;
  constructor(baseUrl: string, private readonly fetcher: typeof fetch = fetch) {
    const url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || !['/', '/aep/v1', '/aep/v1/'].includes(url.pathname)) throw new Error('Invalid delegation endpoint');
    this.origin = url.origin;
  }
  private async post<T>(operation: string, input: unknown, bearer: string, agentBearer?: string, signal?: AbortSignal): Promise<T> {
    const valid = (v: string) => typeof v === 'string' && v.length > 0 && v.length <= 16384 && !/\s|,/.test(v);
    if (!valid(bearer) || (agentBearer !== undefined && !valid(agentBearer))) throw new Error('Invalid delegation credential');
    const timeoutSignal = AbortSignal.timeout(10_000);
    const requestSignal = signal ? AbortSignal.any([timeoutSignal, signal]) : timeoutSignal;
    const response = await this.fetcher(`${this.origin}/aep/v1/user/delegations/${operation}`, {
      method: 'POST', redirect: 'error', signal: requestSignal,
      headers: {'Content-Type': 'application/json', 'X-AEP-Protocol-Version': '1.0', Authorization: `Bearer ${bearer}`, ...(agentBearer === undefined ? {} : {'X-AEP-Agent-Authorization': `Bearer ${agentBearer}`})},
      body: JSON.stringify(input),
    });
    if (!response.ok) throw new Error(`Delegation request rejected (${response.status})`);
    return await response.json() as T;
  }
  issue(input: DelegationInput, credentials: {humanBearer: string; agentBearer: string}, signal?: AbortSignal): Promise<IssuedDelegation> {
    return this.post('issue', input, credentials.humanBearer, credentials.agentBearer, signal);
  }
  validateAndConsume(input: ConsumeDelegationInput, agentBearer: string, signal?: AbortSignal): Promise<ConsumeDelegationResult> {
    return this.post('validate-and-consume', input, agentBearer, undefined, signal);
  }
  state(input: DelegationStateInput, agentBearer: string, signal?: AbortSignal): Promise<ValidatedDelegationContext> {
    return this.post('state', input, agentBearer, undefined, signal);
  }
  closeRoot(input: Schemas['CloseDelegationRootInput'], humanBearer: string, signal?: AbortSignal): Promise<Schemas['ClosedDelegationRoot']> {
    return this.post('root-close', input, humanBearer, undefined, signal);
  }
}
