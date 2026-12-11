import {HttpMethod} from './constants.js';
import {AepResourceClient} from './client-resources.js';
import {asJson, query, segment} from './client-values.js';
import type {
  ConnectorAdoptionReceipt, ConnectorExecution, ConnectorToolOperation, ConnectorToolOperationWrite,
  ConnectorConsumerFilters, ConnectorConsumerPage, ConnectorPolicy, ConnectorPolicyFilters,
  ConnectorPolicyPage, ConnectorPolicyUpdate, ConnectorPolicyWrite, ConnectorPreferenceWrite,
  ConnectorPreferenceRecord, ConnectorPreferenceReset,
  EffectiveConnector, EffectiveConnectorPage, EffectiveConnectorQuery,
  PersonalConnectorAuthorization, PersonalConnectorAuthorizationStart, PersonalConnectorAuthorizationComplete,
  GitLabEventAccess, GitLabEventAccessRequest,
  RetryBlockedConnectorAccessRequest, RetryBlockedConnectorAccessResponse,
} from './connector-access-types.js';

const policyPath = '/aep/v1/admin/connector-policies';
const consumerPath = '/aep/v1/connector-consumers';
const preferencePath = '/aep/v1/admin/connector-preferences';
const gitLabEventAccessPath = '/aep/v1/admin/connector-consumers/gitlab-event-access';

/** Contract only; backend owns identities, effective decisions and runtime observations. */
export class AepConnectorAccessClient extends AepResourceClient {
  /** A human session is not adoption authority. The protected workload must sign this receipt. */
  reportConnectorAdoption(receipt: ConnectorAdoptionReceipt): Promise<void> {
    return this.send({method: HttpMethod.Post, path: '/aep/v1/connector-adoptions',
      body: asJson(receipt), retry: false, responseType: 'empty'});
  }

  /** Check a GitLab event object's access using its owner's current server-held authorization. */
  checkGitLabEventAccess(input: GitLabEventAccessRequest): Promise<GitLabEventAccess> {
    for (const value of [input.projectId, input.iid]) {
      if (!Number.isSafeInteger(value) || value < 1) throw new TypeError('GitLab project ID and IID must be positive safe integers');
    }
    if (!input.workspace || !input.workspaceUid || !input.companion || !input.ownerUserId ||
      (input.kind !== 'issue' && input.kind !== 'merge_request')) throw new TypeError('invalid GitLab event access identity');
    return this.send({method: HttpMethod.Post, path: gitLabEventAccessPath, body: asJson(input), retry: false});
  }

  getConnectorExecution(consumerId: string): Promise<ConnectorExecution> {
    return this.send({method: HttpMethod.Get, path: `${consumerPath}/${id(consumerId)}/execution`});
  }

  createConnectorToolOperation(consumerId: string, input: ConnectorToolOperationWrite): Promise<ConnectorToolOperation> {
    return this.send({method: HttpMethod.Post, path: `${consumerPath}/${id(consumerId)}/tool-operations`, body: asJson(input), retry: false});
  }

  getConnectorToolOperation(consumerId: string, operationId: string): Promise<ConnectorToolOperation> {
    return this.send({method: HttpMethod.Get, path: `${consumerPath}/${id(consumerId)}/tool-operations/${id(operationId)}`});
  }

  retryBlockedConnectorAccess(
    operationId: string,
    consumerId: string,
    input: RetryBlockedConnectorAccessRequest,
  ): Promise<RetryBlockedConnectorAccessResponse> {
    return this.send({
      method: HttpMethod.Post,
      path: `/aep/v1/admin/connector-access-targets/${id(operationId)}/${id(consumerId)}/retry`,
      body: asJson(input),
      retry: false,
    });
  }

  listConnectorPolicies(filters: ConnectorPolicyFilters = {}): Promise<ConnectorPolicyPage> {
    return this.send({method: HttpMethod.Get, path: withQuery(policyPath, filters)});
  }

  getConnectorPolicy(policyId: string): Promise<ConnectorPolicy> {
    return this.send({method: HttpMethod.Get, path: `${policyPath}/${id(policyId)}`});
  }

  createConnectorPolicy(input: ConnectorPolicyWrite): Promise<ConnectorPolicy> {
    return this.send({method: HttpMethod.Post, path: policyPath, body: asJson(input), retry: false});
  }

  updateConnectorPolicy(policyId: string, input: ConnectorPolicyUpdate): Promise<ConnectorPolicy> {
    return this.send({method: HttpMethod.Put, path: `${policyPath}/${id(policyId)}`, body: asJson(input), retry: false});
  }

  deleteConnectorPolicy(policyId: string, expectedVersion: number): Promise<void> {
    return this.send({method: HttpMethod.Delete,
      path: withQuery(`${policyPath}/${id(policyId)}`, {expectedVersion}), responseType: 'empty', retry: false});
  }

  listConnectorConsumers(filters: ConnectorConsumerFilters = {}): Promise<ConnectorConsumerPage> {
    return this.send({method: HttpMethod.Get, path: withQuery(consumerPath, filters)});
  }

  listEffectiveConnectors(consumerId: string, filters: EffectiveConnectorQuery = {}): Promise<EffectiveConnectorPage> {
    return this.send({method: HttpMethod.Get, path: withQuery(`${consumerPath}/${id(consumerId)}/connectors`, filters)});
  }

  getEffectiveConnector(consumerId: string, connectorId: string): Promise<EffectiveConnector> {
    return this.send({method: HttpMethod.Get, path: itemPath(consumerId, connectorId)});
  }

  getPersonalConnectorAuthorization(consumerId: string, connectorId: string): Promise<PersonalConnectorAuthorization> {
    return this.send({method: HttpMethod.Get, path: `${itemPath(consumerId, connectorId)}/authorization`});
  }

  startPersonalConnectorAuthorization(consumerId: string, connectorId: string): Promise<PersonalConnectorAuthorizationStart> {
    return this.send({method: HttpMethod.Post, path: `${itemPath(consumerId, connectorId)}/authorization/start`, retry: false});
  }

  completePersonalConnectorAuthorization(consumerId: string, connectorId: string, input: PersonalConnectorAuthorizationComplete): Promise<PersonalConnectorAuthorization> {
    return this.send({method: HttpMethod.Post, path: `${itemPath(consumerId, connectorId)}/authorization/complete`, body: asJson(input), retry: false});
  }

  disconnectPersonalConnectorAuthorization(consumerId: string, connectorId: string): Promise<PersonalConnectorAuthorization> {
    return this.send({method: HttpMethod.Delete, path: `${itemPath(consumerId, connectorId)}/authorization`, retry: false});
  }

  setConnectorPreference(consumerId: string, connectorId: string, input: ConnectorPreferenceWrite): Promise<EffectiveConnector> {
    return this.send({method: HttpMethod.Put, path: itemPath(consumerId, connectorId), body: asJson(input), retry: false});
  }

  /** Clear a personal choice; retained history and policy remain authoritative. */
  resetConnectorPreference(consumerId: string, connectorId: string, input: ConnectorPreferenceReset): Promise<EffectiveConnector> {
    return this.send({method: HttpMethod.Delete,
      path: withQuery(`${itemPath(consumerId, connectorId)}/preference`, resetVersions(input)), retry: false});
  }

  getConnectorPreferenceRecord(preferenceId: string): Promise<ConnectorPreferenceRecord> {
    return this.send({method: HttpMethod.Get, path: `${preferencePath}/${id(preferenceId)}`});
  }

  /** Administrative reference cleanup, not a grant or native retirement acknowledgement. */
  clearConnectorPreferenceReference(preferenceId: string, input: ConnectorPreferenceReset): Promise<void> {
    return this.send({method: HttpMethod.Delete,
      path: withQuery(`${preferencePath}/${id(preferenceId)}`, resetVersions(input)), responseType: 'empty', retry: false});
  }

  simulateConnectorPolicy(consumerId: string, connectorId: string): Promise<EffectiveConnector> {
    // Validate the same opaque IDs even though query encoding cannot escape the path.
    id(consumerId);
    id(connectorId);
    return this.send({method: HttpMethod.Get,
      path: withQuery('/aep/v1/admin/connector-policy-simulation', {consumerId, connectorId})});
  }
}

function itemPath(consumerId: string, connectorId: string): string {
  return `${consumerPath}/${id(consumerId)}/connectors/${id(connectorId)}`;
}

function id(value: string): string {
  if (typeof value !== 'string' || !value.length || value.length > 200 || value === '.' || value === '..') {
    throw new TypeError('identifier must be nonempty, at most 200 characters and not a dot segment');
  }
  return segment(value);
}

function withQuery(path: string, values: Parameters<typeof query>[0]): string {
  const search = query(values);
  return search ? `${path}?${search}` : path;
}

function resetVersions(input: ConnectorPreferenceReset): ConnectorPreferenceReset {
  for (const value of [input.expectedVersion, input.expectedConsumerVersion]) {
    if (!Number.isSafeInteger(value) || value < 1) throw new TypeError('reset versions must be positive safe integers');
  }
  return {expectedVersion: input.expectedVersion, expectedConsumerVersion: input.expectedConsumerVersion};
}
