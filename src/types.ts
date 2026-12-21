import type { AepCapability, HttpMethod } from './constants.js';
import type {components} from './generated/aep-v1.js';

/** Legacy subjects remain readable during the explicit role-grant migration. */
export type AdminSkill = components['schemas']['AdminSkill'];
export type AdminSkillList = components['schemas']['AdminSkillList'];
export type SkillWrite = components['schemas']['SkillWrite'];
export type SkillPatch = components['schemas']['SkillPatch'];
export type SkillCatalog = components['schemas']['SkillCatalog'];
export type SkillCatalogItem = components['schemas']['SkillCatalogItem'];
export type SkillAssignment = components['schemas']['Assignment'];
export type SkillAssignmentList = components['schemas']['AssignmentList'];
export type SkillAssignmentWrite = components['schemas']['SkillAssignmentWrite'];

/** Values are native source results. The SDK never aggregates usage or costs. */
export type GatewayNativeLimitPluginsStatus = components['schemas']['GatewayNativeLimitPluginsStatus'];
export type GatewayAISecurityPluginsStatus = components['schemas']['GatewayAISecurityPluginsStatus'];
export type GatewayDataMaskingReplaceRule = components['schemas']['GatewayDataMaskingReplaceRule'];
export type GatewayDataMaskingConfig = components['schemas']['GatewayDataMaskingConfig'];
export type GatewaySecurityGuardConfig = components['schemas']['GatewaySecurityGuardConfig'];
export type GatewaySecurityPolicy = components['schemas']['GatewaySecurityPolicy'];
export type GatewaySecurityPolicyWrite = components['schemas']['GatewaySecurityPolicyWrite'];
export type GatewaySecurityPublication = components['schemas']['GatewaySecurityPublication'];
export type GatewaySecurityStatus = components['schemas']['GatewaySecurityStatus'];
export type GatewayCapabilities = components['schemas']['GatewayCapabilities'];
export type GatewayNativeResult = components['schemas']['GatewayNativeResult'];
export type GatewayMetricResult = components['schemas']['GatewayMetricResult'];
export type GatewayMetricDefinition = components['schemas']['GatewayMetricDefinition'];
export type GatewayHealth = components['schemas']['GatewayHealth'];
export type ModelPricing = components['schemas']['ModelPricing'];
export type ModelPricingWrite = components['schemas']['ModelPricingWrite'];
export type ModelPriceConfiguration = components['schemas']['ModelPriceConfiguration'];
export type GatewayLimitWrite = components['schemas']['GatewayLimitWrite'];
export type GatewayLimit = components['schemas']['GatewayLimit'];
export type GatewayLimitPage = components['schemas']['GatewayLimitPage'];
export type GatewayLimitPublication = components['schemas']['GatewayLimitPublication'];
export type GatewayLimitStatus = components['schemas']['GatewayLimitStatus'];
export type GatewayQuota = components['schemas']['GatewayQuota'];
export type GatewayTestAccess = components['schemas']['GatewayTestAccess'];
export type GatewayModelTokenRequest = components['schemas']['GatewayModelTokenRequest'];
export type GatewayModelToken = components['schemas']['GatewayModelToken'];
export interface GatewayEstimatedCostItem {
  modelId: string;
  currency: string | null;
  inputTokens: number;
  outputTokens: number;
  estimatedCost: string | null;
  priced: boolean;
}
export interface GatewayEstimatedCostData {
  resultType: 'estimated_cost';
  currency: string | null;
  totalEstimatedCost: string | null;
  unpricedModels: string[];
  currencies?: Record<string, string>;
  items: GatewayEstimatedCostItem[];
}
export type GatewayMetricQuery = {
  start: string; end: string; step?: number;
  expectedDefinition?: GatewayMetricDefinition['id'];
  metric: 'input_tokens' | 'output_tokens' | 'calls' | 'failures' | 'first_token_duration' | 'service_duration'
    | 'p95_first_token_duration' | 'p99_first_token_duration' | 'p95_service_duration' | 'p99_service_duration'
    | 'mean_tpot' | 'estimated_cost'
    | 'downstream_qps' | 'upstream_qps' | 'downstream_success_rate' | 'upstream_success_rate' | 'auth_requests';
  groupBy?: 'none' | 'model' | 'route' | 'user' | 'team' | 'role';
  modelId?: string; userId?: string; teamId?: string; roleId?: string;
};
export type GatewayRequestQuery = {
  start: string; end: string; modelId?: string; userId?: string; teamId?: string; roleId?: string;
  source?: 'all' | 'gateway' | 'authorizer'; limit?: number; cursor?: string;
};

export type JsonPrimitive = boolean | number | string | null;
export type JsonValue = JsonPrimitive | JsonValue[] | {[key: string]: JsonValue};
export type JsonObject = {[key: string]: JsonValue};

export interface AepTokens {
  accessToken: string;
  refreshToken: string;
  modelAccessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  modelAccessExpiresIn: number;
  deploymentId?: string;
  sessionId?: string;
  passwordChangeRequired: boolean;
}

export interface AepClientOptions {
  baseUrl: string;
  tokenStore: AepTokenStore;
  sessionId?: string;
  transport?: AepTransport;
  /**
   * Base URL of the agent control protocol service in split deployments
   * (session auth + /aep/v1/user/*: heartbeat, control-event inbox, skills,
   * telemetry, models, credentials). Omitted, every request uses baseUrl —
   * the all-in-one shape.
   */
  agentControlBaseUrl?: string;
  /** @deprecated Agent metadata is ignored by the control-plane client. */
  agentId?: string;
  /** @deprecated Agent metadata is ignored by the control-plane client. */
  agentVersion?: string;
  /** @deprecated Agent metadata is ignored by the control-plane client. */
  platform?: 'windows' | 'macos' | 'linux';
}

export interface AepTokenStore {
  get(): Promise<AepTokens | null>;
  set(tokens: AepTokens): Promise<void>;
  clear(): Promise<void>;
  getRefreshToken?(): Promise<string | null>;
}

export interface AepProtectedStorage {
  /** Returns a disposable plaintext copy. The caller zeroes it after use. */
  read(key: string): Promise<Uint8Array | null>;
  /** Must protect and copy the value before the returned promise resolves. */
  write(key: string, value: Uint8Array): Promise<void>;
  remove(key: string): Promise<void>;
}

export type AepSessionState =
  | {status: 'signed-out'}
  | {status: 'recoverable'}
  | {status: 'authenticated'; passwordChangeRequired: boolean};

export interface AepRequest {
  method: HttpMethod;
  path: string;
  headers?: Record<string, string>;
  body?: BodyInit | JsonValue;
  timeoutMs?: number;
  signal?: AbortSignal;
  retry?: boolean;
  responseType?: 'json' | 'bytes' | 'empty';
}

export interface AepResponse<T> {
  status: number;
  headers: Headers;
  data: T;
}

export interface AepTransport {
  request<T>(baseUrl: string, request: AepRequest): Promise<AepResponse<T>>;
}

export interface ServiceMetadata {
	service: string;
	supportedProtocolVersions: string[];
	capabilities: AepCapability[];
	jwksUri: string;
	deploymentId?: string;
	deployment?: {id: string; name: string};
	modelGateway?: ModelGatewayMetadata;
}

export type JwtVerifierConfiguration = components['schemas']['JwtVerifierConfiguration'];

export type CredentialMetadata = components['schemas']['CredentialMetadata'];
export type CredentialList = components['schemas']['CredentialList'];
export type ResolveCredentialRequest = components['schemas']['ResolveCredentialRequest'];
export type ResolvedCredential = components['schemas']['ResolvedCredential'];
export type CredentialCreate = components['schemas']['CredentialCreate'];
export type CredentialPatch = components['schemas']['CredentialPatch'];
export type CredentialRotate = components['schemas']['CredentialRotate'];
export type CredentialAssignment = components['schemas']['CredentialAssignment'];
export type Asset = components['schemas']['Asset'];
export type AssetCapability = components['schemas']['AssetCapability'];
export type AssetCapabilityOverride = components['schemas']['AssetCapabilityOverride'];
export type AssetHealth = components['schemas']['AssetHealth'];
export type AssetUndertaker = components['schemas']['AssetUndertaker'];
export type AssetCreate = components['schemas']['AssetCreate'];
export type AssetMCPCreate = components['schemas']['AssetMCPCreate'];
export type AssetPatch = components['schemas']['AssetPatch'];
export type AssetList = components['schemas']['AssetList'];
export type AssetSubject = components['schemas']['AssetSubject'];
export type AssetBinding = components['schemas']['AssetBinding'];
export type AssetBindingCreate = components['schemas']['AssetBindingCreate'];
export type AssetBindingList = components['schemas']['AssetBindingList'];
export type AssetType = components['schemas']['AssetType'];
export type AssetTypeList = components['schemas']['AssetTypeList'];
export type AssetRuntime = components['schemas']['AssetRuntime'];
export type AssetRuntimeList = components['schemas']['AssetRuntimeList'];
export type AssetExecute = components['schemas']['AssetExecute'];
export type AssetExecuteResult = components['schemas']['AssetExecuteResult'];
export type CredentialAssignmentList = components['schemas']['CredentialAssignmentList'];
export type CredentialAssignmentWrite = components['schemas']['CredentialAssignmentWrite'];
export type Permission = components['schemas']['Permission'];
export type PermissionPage = components['schemas']['PermissionPage'];
export type Role = components['schemas']['Role'];
export type RolePage = components['schemas']['RolePage'];
export type CreateRoleRequest = components['schemas']['CreateRoleRequest'];
export type UpdateRoleRequest = components['schemas']['UpdateRoleRequest'];
export type Team = components['schemas']['Team'];
export type TeamPage = components['schemas']['TeamPage'];
export type CreateTeamRequest = components['schemas']['CreateTeamRequest'];
export type UpdateTeamRequest = components['schemas']['UpdateTeamRequest'];
export type ReplaceUserRBACRequest = components['schemas']['ReplaceUserRBACRequest'];
export type UserRBAC = components['schemas']['UserRBAC'];
export type AgentDirectoryEntry = components['schemas']['AgentDirectoryEntry'];
export type AgentDirectoryPage = components['schemas']['AgentDirectoryPage'];
export type CreateAgentRequest = components['schemas']['CreateAgentRequest'];
export type AgentResponse = components['schemas']['AgentResponse'];
export type UpdateAgentProfileRequest = components['schemas']['UpdateAgentProfileRequest'];
export type UpdateAgentProfileResponse = components['schemas']['UpdateAgentProfileResponse'];
export type IdentitySource = components['schemas']['IdentitySource'];
export type IdentitySourcePage = components['schemas']['IdentitySourcePage'];
export type CreateIdentitySourceRequest = components['schemas']['CreateIdentitySourceRequest'];
export type UpdateIdentitySourceRequest = components['schemas']['UpdateIdentitySourceRequest'];
export type PutIdentitySourceSecretRequest = components['schemas']['PutIdentitySourceSecretRequest'];
export type SyncIdentitySourceRequest = components['schemas']['SyncIdentitySourceRequest'];
export type SyncIdentitySourceResponse = components['schemas']['SyncIdentitySourceResponse'];
export type IdentityMapping = components['schemas']['IdentityMapping'];
export type IdentityMappingPage = components['schemas']['IdentityMappingPage'];
export type UpsertIdentityMappingRequest = components['schemas']['UpsertIdentityMappingRequest'];
export type IdentityMappingResult = components['schemas']['IdentityMappingResult'];
export type DataScopeRule = components['schemas']['DataScopeRule'];
export type DataScopeRulePage = components['schemas']['DataScopeRulePage'];
export type CreateDataScopeRuleRequest = components['schemas']['CreateDataScopeRuleRequest'];
export type DataScopeResourceRef = components['schemas']['DataScopeResourceRef'];
export type RetrievalContext = components['schemas']['RetrievalContext'];
export type AdminControlEvent = components['schemas']['AdminControlEvent'];
export type AdminControlEventPage = components['schemas']['AdminControlEventPage'];
export type License = components['schemas']['License'];
export type LicensePage = components['schemas']['LicensePage'];
export type LicenseImportRequest = components['schemas']['LicenseImportRequest'];
export type LicenseRevocation = components['schemas']['LicenseRevocation'];
export type LicenseLimits = components['schemas']['LicenseLimits'];
export type LicenseUsage = components['schemas']['LicenseUsage'];
export type UserEntitlements = components['schemas']['UserEntitlements'];
export type CurrentLicense = components['schemas']['CurrentLicense'];
export type UserProfile = components['schemas']['UserProfile'];
export type UserProfileAvatar = components['schemas']['UserProfileAvatar'];
export type UserProfileStatus = components['schemas']['UserProfileStatus'];
export type UserProfileUpdateRequest = components['schemas']['UserProfileUpdateRequest'];
export type UserProfileBatchResponse = components['schemas']['UserProfileBatchResponse'];
export type ModelGatewayMetadata = components['schemas']['ModelGatewayMetadata'];
export type ModelReasoningCompatibility = components['schemas']['ModelReasoningCompatibility'];
export type UserModel = components['schemas']['UserModel'];
export type UserModelList = components['schemas']['UserModelList'];
/** @deprecated Use UserModel. */
export type AgentModel = UserModel;
/** @deprecated Use UserModelList. */
export type AgentModelList = UserModelList;
export type AdminModel = components['schemas']['AdminModel'];
export type AdminModelList = components['schemas']['AdminModelList'];
export type AdminModelWrite = components['schemas']['AdminModelWrite'];
export type AdminModelPatch = components['schemas']['AdminModelPatch'];
export type ModelAssignment = components['schemas']['ModelAssignment'];
export type ModelAssignmentList = components['schemas']['ModelAssignmentList'];
export type ModelAssignmentWrite = components['schemas']['ModelAssignmentWrite'];
export type DataPlaneSecretReference = components['schemas']['DataPlaneSecretReference'];
export type DataPlaneRoute = components['schemas']['DataPlaneRoute'];
export type DataPlaneDesiredStateWrite = components['schemas']['DataPlaneDesiredStateWrite'];
export type DataPlaneDesiredState = components['schemas']['DataPlaneDesiredState'];
export type DataPlanePublishRequest = components['schemas']['DataPlanePublishRequest'];
export type DataPlanePublicationRequest = components['schemas']['DataPlanePublicationRequest'];
export type DataPlanePublication = components['schemas']['DataPlanePublication'];
export type DataPlanePublicationCondition = components['schemas']['DataPlanePublicationCondition'];
export type DataPlaneCatalogComparison = components['schemas']['DataPlaneCatalogComparison'];
export type DataPlaneStatus = components['schemas']['DataPlaneStatus'];
export type DeploymentSettingValue = components['schemas']['DeploymentSettingValue'];
export type DeploymentIntegerSettingValue = components['schemas']['DeploymentIntegerSettingValue'];
export type DeploymentSettings = components['schemas']['DeploymentSettings'];
export type DeploymentSettingsUpdate = components['schemas']['DeploymentSettingsUpdate'];
export type ComputeTier = components['schemas']['ComputeTier'];
export type ComputeTierCatalog = components['schemas']['ComputeTierCatalog'];
export type ComputeAssignment = components['schemas']['ComputeAssignment'];
export type ComputeAssignmentList = components['schemas']['ComputeAssignmentList'];
export type ComputeAssignmentUpdate = components['schemas']['ComputeAssignmentUpdate'];
export type BrandingTier = components['schemas']['BrandingTier'];
export type BrandingAssetSlot = components['schemas']['BrandingAssetSlot'];
export type BrandingLocalizedText = components['schemas']['BrandingLocalizedText'];
export type BrandingAssetInfo = components['schemas']['BrandingAssetInfo'];
export type BrandingAssetsMap = components['schemas']['BrandingAssetsMap'];
export type BrandingVendorAttribution = components['schemas']['BrandingVendorAttribution'];
export type BrandingExtensions = components['schemas']['BrandingExtensions'];
export type EffectiveBranding = components['schemas']['EffectiveBranding'];
export type BrandingLicenseCapability = components['schemas']['BrandingLicenseCapability'];
export type AdminBrandingConfig = components['schemas']['AdminBrandingConfig'];
export type AdminBrandingResponse = components['schemas']['AdminBrandingResponse'];
export type ClientIdentity = components['schemas']['ClientIdentity'];

export interface ModelConnection extends ModelGatewayMetadata {
  apiKey: string;
  expiresIn: number;
}

/**
 * Server-side WebSocket connection details for an openai-realtime model. The
 * URL selects the model through its dedicated gateway path and repeats the
 * catalog id in the unrewritten ?model= query (the upstream model id must
 * equal the catalog id). Browsers cannot set an Authorization header on a
 * WebSocket, so a BFF/voice bridge connects with apiKey server-side.
 */
export interface ModelRealtimeConnection {
  url: string;
  protocol: 'openai-realtime';
  apiKey: string;
  expiresIn: number;
  model: UserModel;
}

export interface AuthenticationMethod {
  id: string;
  type: 'password' | 'federated';
  protocol?: 'oidc' | 'saml' | 'custom' | null;
  displayName: string;
}

export interface AuthenticationMethods {
  deployment?: {id: string; name: string};
  deploymentId?: string;
  preferredMethodId?: string | null;
  methods: AuthenticationMethod[];
}

export interface CurrentIdentity {
  user: {id: string; displayName: string; email?: string | null};
  deployment?: {id: string; name: string};
  deploymentId?: string;
  /** @deprecated Use deployment/deploymentId. */
  enterprise: {id: string; name: string};
  roles: string[];
  sessionExpiresAt: string;
  passwordChangeRequired: boolean;
}

/** Empty request; the Control Service uses its registered deployment License. */
export type LicenseActivationRequest = Record<string, never>;

export interface EntitlementTokenResponse {
  entitlementToken: string;
  tokenType: 'Bearer';
  expiresAt: string;
  expiresIn: number;
  licenseId: string;
  licenseDigest: string;
  deploymentId: string;
  features: string[];
  modelScopes: string[];
}

// The immutable identity of one Skill package. The publish result, the user
// manifest and the hand-off to a runtime all carry this same object.
export interface SkillReference {
  skillId: string;
  version: string;
  sha256: string;
}

export interface SkillVersion {
  skillId?: string;
  version: string;
  state: 'draft' | 'published' | 'withdrawn';
  sha256: string;
  size: number;
  releaseNotes?: string;
  createdAt?: string;
  publishedAt?: string | null;
  reference: SkillReference;
  published?: boolean;
}

export interface SkillManifestItem {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  tags?: string[];
  systemTags?: string[];
  package: {url: string; sha256: string; size: number};
  reference: SkillReference;
}

export interface SkillManifest {
  revision: string;
  generatedAt: string;
  skills: SkillManifestItem[];
}

export type SkillManifestResult =
  | {notModified: true; etag: string | null}
  | {notModified: false; etag: string | null; manifest: SkillManifest};

export interface HeartbeatResponse {
  serverTime: string;
  controlEvents: {pending: boolean; watermark: string};
  nextHeartbeatAfterSeconds: number;
}

export interface ControlEvent {
  deliveryId: string;
  eventId: string;
  cursor: string;
  type: string;
  scope: {type: 'global' | 'team' | 'user'; id?: string};
  resource?: {type: string; id: string; revision: string};
  task: {type: string};
  createdAt: string;
  expiresAt: string;
}

export interface ControlEventPage {
  items: ControlEvent[];
  nextCursor: string | null;
}

export interface TelemetrySearchFilters extends Query {
  cursor?: string | null;
  limit?: number;
  userId?: string;
  sessionId?: string;
  type?: string;
  resourceType?: string;
  resourceId?: string;
  result?: 'success' | 'failure' | 'info';
  occurredAfter?: string;
  occurredBefore?: string;
}

export interface StoredTelemetryEvent {
  eventId: string;
  userId: string;
  sessionId: string;
  type: string;
  resourceType: string | null;
  resourceId: string | null;
  result: 'success' | 'failure' | 'info' | null;
  data: JsonValue;
  occurredAt: string;
  receivedAt: string;
}

export interface TelemetryEventPage {
  items: StoredTelemetryEvent[];
  nextCursor: string | null;
}

export interface Page<T> {
  items: T[];
  nextCursor?: string | null;
}

export interface PlatformUser {
  id: string;
  deploymentId: string;
  username: string;
  displayName: string;
  status: 'active' | 'disabled';
  teamIds?: string[];
  roleIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Query {
  [key: string]: boolean | number | string | null | undefined;
}
