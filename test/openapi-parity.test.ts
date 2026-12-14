import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import yaml from 'js-yaml';
import {describe, expect, test} from 'vitest';

import type {paths as ConnectorConsumerPaths} from '../src/generated/aep-v1-connector-consumers.js';
import type {paths as ConnectorPolicyPaths} from '../src/generated/aep-v1-connector-policies.js';
import type {paths as ConnectorPaths} from '../src/generated/aep-v1-connectors.js';
import type {paths as DelegationPaths} from '../src/generated/aep-v1-delegation.js';
import type {paths as InternalDelegationPaths} from '../src/generated/aep-v1-internal-delegation.js';
import type {paths as AepV1Paths} from '../src/generated/aep-v1.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OPENAPI_DIR = path.join(ROOT, 'openapi');
const GENERATED_DIR = path.join(ROOT, 'src', 'generated');
const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;
type HttpMethodName = (typeof HTTP_METHODS)[number];

interface OpenApiOperation {
  operationId?: string;
}

type OpenApiPathItem = Partial<Record<HttpMethodName, OpenApiOperation>>;

interface OpenApiDocument {
  paths?: Record<string, OpenApiPathItem>;
}

const BUNDLE_TO_GENERATED: ReadonlyArray<{bundle: string; generated: string}> = [
  {bundle: 'aep-v1-m2.bundle.yaml', generated: 'aep-v1.ts'},
  {bundle: 'aep-v1-connectors.bundle.yaml', generated: 'aep-v1-connectors.ts'},
  {bundle: 'aep-v1-connector-policies.bundle.yaml', generated: 'aep-v1-connector-policies.ts'},
  {bundle: 'aep-v1-connector-consumers.bundle.yaml', generated: 'aep-v1-connector-consumers.ts'},
  {bundle: 'aep-v1-delegation-core.experimental.bundle.yaml', generated: 'aep-v1-delegation-core.experimental.ts'},
  {bundle: 'aep-v1-delegation.bundle.yaml', generated: 'aep-v1-delegation.ts'},
  {bundle: 'aep-v1-internal-delegation.bundle.yaml', generated: 'aep-v1-internal-delegation.ts'},
];

function extractGeneratedPathOperations(tsSource: string): Map<string, Map<string, string>> {
  const result = new Map<string, Map<string, string>>();
  const pathsMatch = tsSource.match(/export interface paths \{([\s\S]*?)\n\}/);
  if (!pathsMatch?.[1]) return result;

  const blockRegex = /^\s{4}"([^"]+)": \{([\s\S]*?)^\s{4}\};/gm;
  for (const match of pathsMatch[1].matchAll(blockRegex)) {
    const routePath = match[1];
    const body = match[2];
    if (!routePath || !body) continue;
    const methods = new Map<string, string>();
    const opRegex = /^\s{8}(get|put|post|delete|options|head|patch|trace): operations\["([^"]+)"\];/gm;
    for (const opMatch of body.matchAll(opRegex)) {
      const method = opMatch[1];
      const operationId = opMatch[2];
      if (method && operationId) methods.set(method, operationId);
    }
    result.set(routePath, methods);
  }
  return result;
}

describe('OpenAPI to generated TypeScript parity', () => {
  test.each(BUNDLE_TO_GENERATED)(
    '$bundle matches $generated with 100% path, method, and operationId parity',
    ({bundle, generated}) => {
      const doc = yaml.load(readFileSync(path.join(OPENAPI_DIR, bundle), 'utf8')) as OpenApiDocument;
      const tsSource = readFileSync(path.join(GENERATED_DIR, generated), 'utf8');
      const generatedOps = extractGeneratedPathOperations(tsSource);

      const expectedPaths = Object.entries(doc.paths ?? {});
      for (const [routePath, pathItem] of expectedPaths) {
        const genMethods = generatedOps.get(routePath);
        expect(genMethods, `Missing path ${routePath} in ${generated}`).toBeDefined();
        for (const method of HTTP_METHODS) {
          const op = pathItem[method];
          if (!op) continue;
          const genOpId = genMethods?.get(method);
          expect(genOpId, `Missing ${method.toUpperCase()} ${routePath} in ${generated}`).toBeDefined();
          if (op.operationId) {
            expect(genOpId).toBe(op.operationId);
          }
        }
      }
      expect(generatedOps.size).toBe(expectedPaths.length);
    },
  );

  test('every path and HTTP method across all synced OpenAPI dist bundles exists in src/generated/*.ts', () => {
    const allGenerated = new Map<string, Set<string>>();
    for (const {generated} of BUNDLE_TO_GENERATED) {
      const tsSource = readFileSync(path.join(GENERATED_DIR, generated), 'utf8');
      for (const [routePath, methods] of extractGeneratedPathOperations(tsSource)) {
        const set = allGenerated.get(routePath) ?? new Set<string>();
        for (const method of methods.keys()) set.add(method);
        allGenerated.set(routePath, set);
      }
    }

    const bundleFiles = readdirSync(OPENAPI_DIR).filter(f => f.endsWith('.bundle.yaml')).sort();
    expect(bundleFiles.length).toBeGreaterThanOrEqual(6);

    for (const bundleFile of bundleFiles) {
      const doc = yaml.load(readFileSync(path.join(OPENAPI_DIR, bundleFile), 'utf8')) as OpenApiDocument;
      for (const [routePath, pathItem] of Object.entries(doc.paths ?? {})) {
        const genMethods = allGenerated.get(routePath);
        expect(genMethods, `Path ${routePath} from ${bundleFile} missing in src/generated`).toBeDefined();
        for (const method of HTTP_METHODS) {
          if (pathItem[method]) {
            expect(
              genMethods?.has(method),
              `${method.toUpperCase()} ${routePath} from ${bundleFile} missing in src/generated`,
            ).toBe(true);
          }
        }
      }
    }

    // Explicitly assert all 6 previously missing + 11 M1-added paths exist at the type & generated level.
    const requiredPairs: ReadonlyArray<[string, HttpMethodName]> = [
      ['/aep/v1/admin/assets/{assetId}/unlinked-printer', 'delete'],
      ['/aep/v1/admin/model-gateway/security', 'get'],
      ['/aep/v1/admin/model-gateway/security', 'put'],
      ['/aep/v1/admin/model-gateway/security/publish', 'post'],
      ['/aep/v1/admin/model-gateway/security/status', 'get'],
      ['/aep/v1/user/profile', 'get'],
      ['/aep/v1/user/profile', 'patch'],
      ['/aep/v1/user/profiles', 'get'],
      ['/aep/v1/admin/connector-access-targets/{operationId}/{consumerId}/retry', 'post'],
      ['/aep/v1/admin/identity-sources/{sourceId}', 'patch'],
      ['/aep/v1/admin/identity-sources/{sourceId}/secret', 'put'],
      ['/aep/v1/admin/identity-sources/{sourceId}/sync', 'post'],
      ['/aep/v1/admin/licenses/current', 'get'],
      ['/aep/v1/admin/personal-mcp-rules', 'get'],
      ['/aep/v1/admin/personal-mcp-rules', 'post'],
      ['/aep/v1/admin/personal-mcp-rules/{ruleId}', 'delete'],
      ['/aep/v1/admin/skills/{skillId}/versions/{version}/purge', 'post'],
      ['/aep/v1/user/connectors', 'get'],
      ['/aep/v1/user/connectors', 'post'],
      ['/aep/v1/user/connectors/{connectorId}', 'delete'],
      ['/aep/v1/user/entitlements', 'get'],
      ['/internal/v1/gateway/delegated-entitlements', 'post'],
      ['/internal/v1/data-scope/resolve', 'post'],
      ['/internal/v1/assets/runtime', 'get'],
      ['/internal/v1/assets/{assetId}/execute', 'post'],
    ];

    for (const [routePath, method] of requiredPairs) {
      expect(allGenerated.get(routePath)?.has(method), `Expected ${method.toUpperCase()} ${routePath}`).toBe(true);
    }

    // Compile-time type checks on generated path interfaces.
    const checkV1: keyof AepV1Paths = '/aep/v1/user/entitlements';
    const checkConnectors: keyof ConnectorPaths = '/aep/v1/admin/personal-mcp-rules';
    const checkConsumers: keyof ConnectorConsumerPaths = '/aep/v1/admin/connector-access-targets/{operationId}/{consumerId}/retry';
    const checkPolicies: keyof ConnectorPolicyPaths = '/aep/v1/admin/connector-policies';
    const checkDelegation: keyof DelegationPaths = '/aep/v1/user/delegations/issue';
    const checkInternalDelegation: keyof InternalDelegationPaths = '/internal/v1/gateway/delegated-entitlements';
    expect([checkV1, checkConnectors, checkConsumers, checkPolicies, checkDelegation, checkInternalDelegation]).toHaveLength(6);
  });
});
