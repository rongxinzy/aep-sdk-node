import {HttpMethod} from './constants.js';
import {AepConnectorAccessClient} from './client-connector-access.js';
import {asJson, query, segment} from './client-values.js';
import type {
  Connector, ConnectorConnectivity, ConnectorConnectivityCheck, ConnectorImpact, ConnectorImpactQuery,
  ConnectorInventoryStatus, ConnectorListFilters, ConnectorPage, ConnectorUpdate, ConnectorWrite,
  PersonalConnectorList, PersonalConnectorRecord, PersonalMCPRule, PersonalMCPRuleList, PersonalMCPRuleWrite,
  UserPersonalConnectorWrite,
} from './connector-types.js';

const catalogPath = '/aep/v1/admin/connectors';

/** Contract-stage management APIs. No capability discovery or runtime readiness is inferred. */
export class AepConnectorClient extends AepConnectorAccessClient {
  listConnectors(filters: ConnectorListFilters = {}): Promise<ConnectorPage> {
    const search = query(filters);
    return this.send({method: HttpMethod.Get, path: `${catalogPath}${search ? `?${search}` : ''}`});
  }

  getConnector(connectorId: string): Promise<Connector> {
    return this.send({method: HttpMethod.Get, path: connectorPath(connectorId)});
  }

  createConnector(input: ConnectorWrite): Promise<Connector> {
    return this.send({method: HttpMethod.Post, path: catalogPath, body: asJson(input), retry: false});
  }

  updateConnector(connectorId: string, input: ConnectorUpdate): Promise<Connector> {
    return this.send({method: HttpMethod.Put, path: connectorPath(connectorId), body: asJson(input), retry: false});
  }

  deleteConnector(connectorId: string, expectedVersion: number): Promise<void> {
    return this.send({
      method: HttpMethod.Delete,
      path: `${connectorPath(connectorId)}?${query({expectedVersion})}`,
      responseType: 'empty', retry: false,
    });
  }

  /** Bounded synchronous compatibility call. A timeout is not permission to resubmit POST.
   * Interactive products should use create/getConnectorConnectivityCheck instead. */
  checkConnectorConnectivity(connectorId: string, expectedVersion: number): Promise<ConnectorConnectivity> {
    return this.send({
      method: HttpMethod.Post, path: `${connectorPath(connectorId)}/connectivity`,
      body: {expectedVersion}, retry: false,
    });
  }

  /** Accepts durable work only; no implicit polling or native discovery retry. */
  createConnectorConnectivityCheck(connectorId: string, expectedVersion: number): Promise<ConnectorConnectivityCheck> {
    return this.send({
      method: HttpMethod.Post, path: `${connectorPath(connectorId)}/connectivity-checks`,
      body: {expectedVersion}, retry: false,
    });
  }

  getConnectorConnectivityCheck(connectorId: string, checkId: string): Promise<ConnectorConnectivityCheck> {
    const base = connectorPath(connectorId);
    if (typeof checkId !== 'string' || !checkId.length || checkId.length > 200 || checkId === '.' || checkId === '..') {
      throw new TypeError('checkId must be a nonempty path identifier of at most 200 characters');
    }
    return this.send({method: HttpMethod.Get, path: `${base}/connectivity-checks/${segment(checkId)}`});
  }

  /** Read-only lease state of the consumer namespace, for diagnosing a fail-closed
   * consumer listing. Reading never refreshes or extends the lease. */
  getConnectorInventoryStatus(): Promise<ConnectorInventoryStatus> {
    return this.send({method: HttpMethod.Get, path: '/aep/v1/admin/connector-inventory'});
  }

  getConnectorImpact(connectorId: string, filters: ConnectorImpactQuery = {}): Promise<ConnectorImpact> {
    const search = query(filters);
    return this.send({
      method: HttpMethod.Get, path: `${connectorPath(connectorId)}/impact${search ? `?${search}` : ''}`,
    });
  }

  listPersonalMCPRules(): Promise<PersonalMCPRuleList> {
    return this.send({method: HttpMethod.Get, path: '/aep/v1/admin/personal-mcp-rules'});
  }

  createPersonalMCPRule(input: PersonalMCPRuleWrite): Promise<PersonalMCPRule> {
    return this.send({
      method: HttpMethod.Post,
      path: '/aep/v1/admin/personal-mcp-rules',
      body: asJson(input),
      retry: false,
    });
  }

  deletePersonalMCPRule(ruleId: string): Promise<void> {
    return this.send({
      method: HttpMethod.Delete,
      path: `/aep/v1/admin/personal-mcp-rules/${validateId(ruleId, 'ruleId')}`,
      responseType: 'empty',
      retry: false,
    });
  }

  listPersonalConnectors(): Promise<PersonalConnectorList> {
    return this.send({method: HttpMethod.Get, path: '/aep/v1/user/connectors'});
  }

  createPersonalConnector(input: UserPersonalConnectorWrite): Promise<PersonalConnectorRecord> {
    return this.send({
      method: HttpMethod.Post,
      path: '/aep/v1/user/connectors',
      body: asJson(input),
      retry: false,
    });
  }

  deletePersonalConnector(connectorId: string): Promise<void> {
    return this.send({
      method: HttpMethod.Delete,
      path: `/aep/v1/user/connectors/${validateId(connectorId, 'connectorId')}`,
      responseType: 'empty',
      retry: false,
    });
  }
}

function validateId(id: string, label: string): string {
  // URL resolution normalizes literal dot segments even after encodeURIComponent.
  if (typeof id !== 'string' || !id.length || id.length > 200 || id === '.' || id === '..') {
    throw new TypeError(`${label} must be a nonempty path identifier of at most 200 characters`);
  }
  return segment(id);
}

function connectorPath(id: string): string {
  return `${catalogPath}/${validateId(id, 'connectorId')}`;
}
