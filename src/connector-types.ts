import type {components, operations} from './generated/aep-v1-connectors.js';

/** Additive contract stage; availability requires a separately deployed service. */
export type Connector = components['schemas']['Connector'];
export type ConnectorSource = components['schemas']['ConnectorSource'];
export type ConnectorWrite = components['schemas']['ConnectorWrite'];
export type ConnectorUpdate = components['schemas']['ConnectorUpdate'];
export type ConnectorPage = components['schemas']['ConnectorPage'];
export type ConnectorConnectivity = components['schemas']['ConnectorConnectivity'];
export type ConnectorConnectivityCheck = components['schemas']['ConnectorConnectivityCheck'];
export type ConnectorTool = components['schemas']['ConnectorTool'];
export type ConnectorImpact = components['schemas']['ConnectorImpact'];
export type ConnectorInventoryStatus = components['schemas']['ConnectorInventoryStatus'];
export type ConnectorListFilters = NonNullable<operations['listConnectors']['parameters']['query']>;
export type ConnectorImpactQuery = NonNullable<operations['getConnectorImpact']['parameters']['query']>;
