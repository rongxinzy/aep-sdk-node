import {describe,it,expect,vi} from 'vitest';
import {DelegationHttpTransport} from '../src/delegation-http.js';
const input = {method:'message/send' as const,target_id:'target',target_generation:'1',root_request_id:'root',task_nonce:'nonce',text:'frozen frame'};
describe('formal delegation HTTP transport',()=>{
 it('uses dual separately authenticated headers only for Issue and fixed strict paths',async()=>{
  const calls: RequestInit[]=[]; const urls:string[]=[];
  const fetcher=vi.fn(async(url: unknown,init:RequestInit|undefined)=>{urls.push(String(url));calls.push(init!);return new Response('{}',{status:200});}) as typeof fetch;
  const transport=new DelegationHttpTransport('https://aep.example/aep/v1',fetcher);
  await transport.issue(input,{humanBearer:'fixture-human',agentBearer:'fixture-agent'});
  await transport.state({grant_id:'grant',operation_id:'op'},'fixture-agent');
  await transport.closeRoot({root_request_id:'root',operation_id:'close'},'fixture-human');
  expect(urls.map(u=>new URL(u).pathname)).toEqual(['/aep/v1/user/delegations/issue','/aep/v1/user/delegations/state','/aep/v1/user/delegations/root-close']);
  const issueHeaders=new Headers(calls[0].headers);expect(issueHeaders.has('X-AEP-Agent-Authorization')).toBe(true);expect(issueHeaders.get('X-AEP-Protocol-Version')).toBe('1.0');
  expect(new Headers(calls[1].headers).has('X-AEP-Agent-Authorization')).toBe(false);
  expect(calls.every(c=>c.method==='POST'&&c.redirect==='error')).toBe(true);
 });
 it('never retries or reflects remote error text/credentials',async()=>{
  const fetcher=vi.fn(async()=>new Response('do not expose server body',{status:403})) as typeof fetch;
  const transport=new DelegationHttpTransport('https://aep.example',fetcher);
  await expect(transport.issue(input,{humanBearer:'fixture-human',agentBearer:'fixture-agent'})).rejects.toThrow('Delegation request rejected (403)');expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('rejects URL credentials and malformed bearer without any fetch',async()=>{
  const fetcher=vi.fn() as typeof fetch;
  expect(()=>new DelegationHttpTransport('https://user:password@aep.example',fetcher)).toThrow('Invalid delegation endpoint');
  const transport=new DelegationHttpTransport('https://aep.example',fetcher);
  await expect(transport.issue(input,{humanBearer:'invalid whitespace',agentBearer:'fixture-agent'})).rejects.toThrow('Invalid delegation credential');
  expect(fetcher).not.toHaveBeenCalled();
 });
});
