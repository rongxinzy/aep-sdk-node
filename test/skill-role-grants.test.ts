import {describe, expect, expectTypeOf, test} from 'vitest';
import {AepClient, MemoryTokenStore, type AepRequest, type AepTransport,
  type SkillAssignment, type SkillAssignmentWrite} from '../src/index.js';

test('sends the caller-owned Skill create retry key unchanged', async () => {
  const requests: AepRequest[] = [];
  const client = new AepClient({baseUrl: 'https://api.example.test', tokenStore: new MemoryTokenStore(), transport: {
    async request<T>(_baseUrl: string, request: AepRequest) {
      requests.push(request);
      return {status: 201, headers: new Headers(), data: {id: 'report-writer'} as T};
    },
  }});
  const body = {name: 'Report writer', description: '', idempotencyKey: 'a'.repeat(32)};
  expect(await client.createSkill(body)).toEqual({id: 'report-writer'});
  expect(requests[0]).toMatchObject({method: 'POST', path: '/aep/v1/admin/skills', body});
});

describe('Skill role creation contract (mock transport, not service enforcement)', () => {
  test('sends a role grant with its expiry and reads legacy subjects unchanged', async () => {
    const write: SkillAssignmentWrite = {
      skillId: 'report-writer', subject: {type: 'role', id: 'employee-role'},
      expiresAt: '2026-12-31T00:00:00Z',
    };
    const legacy: SkillAssignment = {
      id: 'legacy-team', skillId: write.skillId, subject: {type: 'team', id: 'engineering'}, expiresAt: null,
    };
    const requests: AepRequest[] = [];
    const transport: AepTransport = {
      async request<T>(_baseUrl: string, request: AepRequest) {
        requests.push(request);
        return {status: request.method === 'POST' ? 201 : 200, headers: new Headers(),
          data: (request.method === 'POST' ? {id: 'grant-one', ...write} :
            {items: [legacy], nextCursor: null}) as T};
      },
    };
    const client = new AepClient({baseUrl: 'https://api.example.test',
      tokenStore: new MemoryTokenStore(), transport});
    expect(await client.createSkillAssignment(write)).toEqual({id: 'grant-one', ...write});
    expect(requests[0]).toMatchObject({method: 'POST', path: '/aep/v1/admin/skill-assignments', body: write});
    expect((await client.listSkillAssignments({limit: 20})).items).toEqual([legacy]);
    expect(requests[1]?.path).toBe('/aep/v1/admin/skill-assignments?limit=20');
  });

  test('exposes role-only writes while keeping migration reads typed', () => {
    expectTypeOf<SkillAssignmentWrite['subject']>().toEqualTypeOf<{type: 'role'; id: string}>();
    expectTypeOf<SkillAssignment['subject']['type']>().toEqualTypeOf<'user' | 'role' | 'team'>();
    expectTypeOf<{type: 'user'; id: string}>().not.toExtend<SkillAssignmentWrite['subject']>();
    expectTypeOf<{type: 'team'; id: string}>().not.toExtend<SkillAssignmentWrite['subject']>();
  });
});
