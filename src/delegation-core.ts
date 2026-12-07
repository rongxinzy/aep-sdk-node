import type {components} from './generated/aep-v1-delegation-core.experimental.js';

type Schemas = components['schemas'];
export type DelegationInput = Schemas['DelegationInput'];
export type ConsumeDelegationInput = Schemas['ConsumeDelegationInput'];
export type DelegationStateInput = Schemas['DelegationStateInput'];
export type IssuedDelegation = Schemas['IssuedDelegation'];
export type ValidatedDelegationContext = Schemas['ValidatedDelegationContext'];
export type ConsumeDelegationResult = Schemas['ConsumeDelegationResult'];

/** Experimental mechanism contract. No HTTP binding exists; credentials must
 * stay in authenticated server-side transport, never in model execution input. */
export interface DelegationCoreTransport {
  issue(input: DelegationInput, credentials: {humanBearer: string; agentBearer: string}): Promise<IssuedDelegation>;
  validateAndConsume(input: ConsumeDelegationInput, agentBearer: string): Promise<ConsumeDelegationResult>;
  state(input: DelegationStateInput, agentBearer: string): Promise<ValidatedDelegationContext>;
}

/** No implicit retry, identity fallback or new signing authority. */
export class DelegationCoreClient implements DelegationCoreTransport {
  constructor(private readonly transport: DelegationCoreTransport) {}
  issue(input: DelegationInput, credentials: {humanBearer: string; agentBearer: string}): Promise<IssuedDelegation> {
    return this.transport.issue(input, credentials);
  }
  validateAndConsume(input: ConsumeDelegationInput, agentBearer: string): Promise<ConsumeDelegationResult> {
    return this.transport.validateAndConsume(input, agentBearer);
  }
  state(input: DelegationStateInput, agentBearer: string): Promise<ValidatedDelegationContext> {
    return this.transport.state(input, agentBearer);
  }
}
