import {describe, expect, test} from 'vitest';
import type {
  AdminSkill,
  CapabilityTag,
  Connector,
  ConnectorWrite,
  EffectiveConnector,
  SkillManifestItem,
  ToolTagOverrides,
} from '../src/index.js';
import {connector, fixture, input, json, path, sources} from './connector-fixtures.js';

describe('capability tags SDK contract', () => {
  test('supports tag query filter and tags/toolTagOverrides on connector CRUD', async () => {
    const tag: CapabilityTag = 'domain:knowledge';
    const overrides: ToolTagOverrides = {search_kb: ['access:read', 'policy:knowledge-portal-auth']};
    const write: ConnectorWrite = {
      ...input(sources[0]),
      tags: [tag],
      toolTagOverrides: overrides,
    };
    const saved: Connector = {
      ...connector(),
      tags: [tag],
      systemTags: ['auth:none', 'kind:mcp', 'source:enterprise'],
      toolTagOverrides: overrides,
    };

    const {client} = await fixture((url, init) => {
      if (init.method === 'GET' && url.pathname === path) {
        expect(url.searchParams.get('tag')).toBe(tag);
        return json({items: [saved], nextCursor: null});
      }
      if (init.method === 'POST' && url.pathname === path) {
        expect(JSON.parse(String(init.body))).toEqual(write);
        return json(saved, 201);
      }
      if (init.method === 'GET' && url.pathname === '/aep/v1/connector-consumers/cons-1/connectors') {
        expect(url.searchParams.get('tag')).toBe('source:managed-asset');
        const effective: EffectiveConnector = {
          consumerId: 'cons-1',
          consumerVersion: 1,
          connectorId: saved.id,
          catalogVersion: 1,
          decisionRevision: 'rev-1',
          available: true,
          enabled: true,
          forced: false,
          selectedVersion: 1,
          reason: 'default_available',
          matchedPolicyIds: [],
          matchedPoliciesTruncated: false,
          preference: null,
          runtime: {state: 'unavailable', observedRevision: null, observedAt: null},
          tags: [tag],
          systemTags: ['asset-type:printer', 'auth:none', 'exposure:internal-only', 'kind:mcp', 'source:enterprise', 'source:managed-asset'],
          toolTagOverrides: overrides,
        };
        return json({items: [effective], nextCursor: null});
      }
      throw new Error(`unexpected request: ${init.method} ${url.pathname}`);
    });

    const created = await client.createConnector(write);
    expect(created.tags).toEqual([tag]);
    expect(created.systemTags).toEqual(['auth:none', 'kind:mcp', 'source:enterprise']);
    expect(created.toolTagOverrides).toEqual(overrides);

    const listed = await client.listConnectors({tag});
    expect(listed.items[0]?.tags).toEqual([tag]);

    const effectivePage = await client.listEffectiveConnectors('cons-1', {tag: 'source:managed-asset'});
    expect(effectivePage.items[0]?.systemTags).toContain('exposure:internal-only');
  });

  test('supports capability tags on admin skills and user skill manifest', async () => {
    const manifestItem: SkillManifestItem = {
      id: 'writer',
      name: 'Writer',
      version: '1.0.0',
      enabled: true,
      tags: ['policy:no-script'],
      systemTags: ['source:company'],
      package: {url: '/aep/v1/user/skills/writer/versions/1.0.0/package', sha256: 'a'.repeat(64), size: 12},
      reference: {skillId: 'writer', version: '1.0.0', sha256: 'a'.repeat(64)},
    };
    const adminSkill: AdminSkill = {
      id: 'writer',
      name: 'Writer',
      description: 'Docs',
      state: 'active',
      tags: ['policy:no-script'],
      systemTags: ['source:company'],
      versions: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const {client} = await fixture((url, init) => {
      if (init.method === 'GET' && url.pathname === '/aep/v1/admin/skills') {
        expect(url.searchParams.get('tag')).toBe('policy:no-script');
        return json({skills: [adminSkill], nextCursor: null});
      }
      if (init.method === 'GET' && url.pathname === '/aep/v1/user/skills/manifest') {
        return json({revision: 'rev1', generatedAt: '2026-01-01T00:00:00Z', skills: [manifestItem]});
      }
      throw new Error(`unexpected request: ${init.method} ${url.pathname}`);
    });

    const skills = await client.listSkills({tag: 'policy:no-script'});
    expect((skills.skills as AdminSkill[])[0]?.systemTags).toEqual(['source:company']);

    const manifest = await client.getSkillManifest();
    expect(manifest.notModified).toBe(false);
    if (!manifest.notModified) {
      expect(manifest.manifest.skills[0]?.tags).toEqual(['policy:no-script']);
      expect(manifest.manifest.skills[0]?.systemTags).toEqual(['source:company']);
    }
  });
});
