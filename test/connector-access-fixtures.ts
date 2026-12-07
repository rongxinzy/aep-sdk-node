import type {
  ConnectorConsumer, ConnectorPolicy, ConnectorPolicyWrite, ConnectorPreferenceWrite, EffectiveConnector,
} from '../src/index.js';
import {stamp} from './connector-fixtures.js';

export const rule: ConnectorPolicyWrite = {connectorId: 'connector-fixture', subject: {kind: 'team', id: 'team-fixture'},
  effect: 'deny', connectorVersion: null, reason: 'Synthetic administrator restriction'};
export const policy: ConnectorPolicy = {...rule, id: 'policy-fixture', version: 1, createdAt: stamp, updatedAt: stamp};
export const consumer: ConnectorConsumer = {id: 'consumer-fixture', version: 1, kind: 'companion',
  displayName: 'Synthetic companion', subjectUserId: 'owner-fixture', access: 'owner', active: true};
export const preference: ConnectorPreferenceWrite = {expectedVersion: 0, expectedConsumerVersion: 1,
  enabled: true, connectorVersion: null};

export function effective(overrides: Partial<EffectiveConnector> = {}): EffectiveConnector {
  return {consumerId: consumer.id, consumerVersion: 1, connectorId: rule.connectorId, catalogVersion: 2,
    decisionRevision: 'opaque-decision-fixture', available: true, enabled: true, forced: false,
    selectedVersion: 2, reason: 'personal_enabled', matchedPolicyIds: [], matchedPoliciesTruncated: false,
    preference: {version: 1, enabled: true, connectorVersion: null, updatedAt: stamp},
    runtime: {state: 'unavailable', observedRevision: null, observedAt: null}, ...overrides};
}
