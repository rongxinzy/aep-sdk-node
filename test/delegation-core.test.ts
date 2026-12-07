import {describe, expect, it} from 'vitest';
import {DelegationCoreClient} from '../src/delegation-core.js';

describe('experimental delegation transport contract (not an HTTP endpoint)', () => {
  it('passes real credentials out of execution input, and never retries consumption', async () => {
    const calls: unknown[] = [];
    const request = {method:'message/send' as const,target_id:'target',target_generation:'uid',root_request_id:'root',task_nonce:'nonce',text:'hello'};
    const transport = {
      issue: async (input:unknown, credentials:unknown) => {calls.push(['issue', input, credentials]);return {grant_id:'g',proof:'fixture-only'};},
      validateAndConsume: async (input:unknown, agentBearer:string) => {calls.push(['consume',input,agentBearer]);throw new Error('lost response');},
      state: async (input:unknown, agentBearer:string) => {calls.push(['state',input,agentBearer]);return {} as never;},
    };
    const c = new DelegationCoreClient(transport);
    await c.issue(request,{humanBearer:'human-fixture',agentBearer:'agent-fixture'});
    await expect(c.validateAndConsume({request,proof:'fixture-only',operation_id:'op'},'agent-fixture')).rejects.toThrow('lost response');
    await c.state({grant_id:'g',operation_id:'op'},'agent-fixture');
    expect(calls).toHaveLength(3);
    expect(calls[0]).toEqual(['issue',request,{humanBearer:'human-fixture',agentBearer:'agent-fixture'}]);
  });
});
