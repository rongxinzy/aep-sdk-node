import type {components as policy, operations as policyOperations} from './generated/aep-v1-connector-policies.js';
import type {components as consumer, operations as consumerOperations} from './generated/aep-v1-connector-consumers.js';

/** Additive contract stage; not proof of deployed service capability. */
export type ConnectorPolicy = policy['schemas']['ConnectorPolicy'];
export type ConnectorPolicyWrite = policy['schemas']['ConnectorPolicyWrite'];
export type ConnectorPolicyUpdate = policy['schemas']['ConnectorPolicyUpdate'];
export type ConnectorPolicyPage = policy['schemas']['ConnectorPolicyPage'];
export type ConnectorPolicySubject = ConnectorPolicyWrite['subject'];
export type ConnectorPolicyFilters = NonNullable<policyOperations['listConnectorPolicies']['parameters']['query']>;
export type ConnectorConsumer = consumer['schemas']['Consumer'];
export type ConnectorExecution = consumer['schemas']['ConnectorExecution'];
export type ConnectorToolOperation = consumer['schemas']['ConnectorToolOperation'];
export type ConnectorToolOperationWrite = consumer['schemas']['ConnectorToolOperationWrite'];
export type ConnectorAdoptionReceipt = consumer['schemas']['ConnectorAdoptionReceipt'];
export type ConnectorConsumerPage = consumer['schemas']['ConsumerPage'];
export type ConnectorConsumerFilters = NonNullable<consumerOperations['listConnectorConsumers']['parameters']['query']>;
export type PersonalConnectorAuthorization = consumer['schemas']['PersonalConnectorAuthorization'];
export type PersonalConnectorAuthorizationStart = consumerOperations['startPersonalConnectorAuthorization']['responses'][200]['content']['application/json'];
export type PersonalConnectorAuthorizationComplete = consumerOperations['completePersonalConnectorAuthorization']['requestBody']['content']['application/json'];
export type ConnectorPreferenceWrite = consumer['schemas']['PreferenceWrite'];
export type ConnectorPreference = consumer['schemas']['Preference'];
export type ConnectorPreferenceRecord = consumer['schemas']['PreferenceRecord'];
export type ConnectorPreferenceReset = NonNullable<consumerOperations['resetConnectorPreference']['parameters']['query']>;
export type EffectiveConnector = consumer['schemas']['EffectiveConnector'];
export type EffectiveConnectorPage = consumer['schemas']['EffectiveConnectorPage'];
export type EffectiveConnectorQuery = NonNullable<consumerOperations['listEffectiveConnectors']['parameters']['query']>;
export type GitLabEventAccessRequest = consumerOperations['checkGitLabEventAccess']['requestBody']['content']['application/json'];
export type GitLabEventAccess = consumerOperations['checkGitLabEventAccess']['responses'][200]['content']['application/json'];
