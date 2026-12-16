import {
  type InterfaceType,
  type ObjectType,
  OntologyEntityTypeEnum,
  defineCreateObjectAction,
  defineLink,
  defineObject,
  importOntologyEntity,
  importSharedPropertyType,
} from "@osdk/maker";

const str = () => ({ type: "string" as const });
const int = () => ({ type: "integer" as const });
const dbl = () => ({ type: "double" as const });
const bool = () => ({ type: "boolean" as const });
const ts = () => ({ type: "timestamp" as const });

const oneOf = (values: readonly string[]) => ({
  type: "oneOf" as const,
  oneOf: values.map((value) => ({
    label: value,
    value: { type: "string" as const, string: value },
  })),
});

const reqStr = () => ({ customParameterType: "string" as const, required: true });
const reqInt = () => ({ customParameterType: "integer" as const, required: true });
const reqDbl = () => ({ customParameterType: "double" as const, required: true });
const reqBool = () => ({ customParameterType: "boolean" as const, required: true });
const reqTs = () => ({ customParameterType: "timestamp" as const, required: true });
const reqChoice = (values: readonly string[]) => ({
  customParameterType: "string" as const,
  required: true,
  allowedValues: oneOf(values),
});

// Canonical SharedPropertyTypes imported from com-junkawasaki/west-manifest governance-core (zero local duplication)
export const sptValidationDigest = importSharedPropertyType({
  apiName: "validationDigest",
  packageName: "gov",
  typeHint: "string",
});
export const sptExecutionMode = importSharedPropertyType({
  apiName: "executionMode",
  packageName: "gov",
  typeHint: "string",
});
export const sptEgressPermitted = importSharedPropertyType({
  apiName: "egressPermitted",
  packageName: "gov",
  typeHint: "boolean",
});
export const sptGovernanceStatus = importSharedPropertyType({
  apiName: "governanceStatus",
  packageName: "gov",
  typeHint: "string",
});

// Canonical InterfaceType imported from west-manifest.governance-core
export const extDomainGovernedArtifact = {
  __type: OntologyEntityTypeEnum.INTERFACE_TYPE,
  apiName: "gov.DomainGovernedArtifact",
  displayMetadata: {
    displayName: "DomainGovernedArtifact",
    description: "Canonical governed artifact interface imported from west-manifest governance-core.",
  },
  status: { type: "active" as const },
  extendsInterfaces: [],
  links: [],
  propertiesV2: {
    "gov.validationDigest": { required: true, sharedPropertyType: sptValidationDigest },
    "gov.executionMode": { required: true, sharedPropertyType: sptExecutionMode },
    "gov.egressPermitted": { required: true, sharedPropertyType: sptEgressPermitted },
    "gov.governanceStatus": { required: true, sharedPropertyType: sptGovernanceStatus },
  },
  propertiesV3: {
    "gov.validationDigest": { required: true, sharedPropertyType: sptValidationDigest },
    "gov.executionMode": { required: true, sharedPropertyType: sptExecutionMode },
    "gov.egressPermitted": { required: true, sharedPropertyType: sptEgressPermitted },
    "gov.governanceStatus": { required: true, sharedPropertyType: sptGovernanceStatus },
  },
} as const;
importOntologyEntity(extDomainGovernedArtifact as unknown as Parameters<typeof importOntologyEntity>[0]);

// Canonical parent ObjectTypes imported for cross-ontology defineLink
export const extRepositoryAnchor = {
  __type: OntologyEntityTypeEnum.OBJECT_TYPE,
  apiName: "gov.RepositoryAnchor",
  displayName: "Repository Anchor",
  pluralDisplayName: "Repository Anchors",
  primaryKeyPropertyApiName: "repoId",
  titlePropertyApiName: "repoId",
  properties: [
    { apiName: "repoId", type: "string", displayName: "Repository ID" },
    { apiName: "org", type: "string", displayName: "Owned Organization" },
    { apiName: "verificationState", type: "string", displayName: "Verification State" },
  ],
} as const;
importOntologyEntity(extRepositoryAnchor as unknown as Parameters<typeof importOntologyEntity>[0]);

export const extCanonicalParent = {
  __type: OntologyEntityTypeEnum.OBJECT_TYPE,
  apiName: "oac.SekaiShushuDomain",
  displayName: "Sekai Shushu Domain",
  pluralDisplayName: "Sekai Shushu Domains",
  primaryKeyPropertyApiName: "domainId",
  titlePropertyApiName: "domainId",
  properties: [
    { apiName: "domainId", type: "string", displayName: "Canonical Parent ID" },
    { apiName: "canonicalCode", type: "string", displayName: "Canonical Code" },
  ],
} as const;
importOntologyEntity(extCanonicalParent as unknown as Parameters<typeof importOntologyEntity>[0]);

const interfaceMapping = [
  {
    implements: extDomainGovernedArtifact as unknown as InterfaceType,
    propertyMapping: [
      { interfaceProperty: "gov.validationDigest", mapsTo: "validationDigest" },
      { interfaceProperty: "gov.executionMode", mapsTo: "executionMode" },
      { interfaceProperty: "gov.egressPermitted", mapsTo: "egressPermitted" },
      { interfaceProperty: "gov.governanceStatus", mapsTo: "governanceStatus" },
    ],
  },
];

export const objCardAuthorization = defineObject({
  apiName: "CardAuthorization",
  displayName: "Card Authorization",
  pluralDisplayName: "Card Authorizations",
  description: "A zero-fee card authorization record governed by the warifu lexicon, binding VALIDATE_ONLY admission to VALIDATE_AND_EXECUTE via a SHA-256 validation digest.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    authorizedAmount: dbl(),
    authorizationTimestamp: ts(),
    cardholderId: str(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objDisputeCase = defineObject({
  apiName: "DisputeCase",
  displayName: "Dispute Case",
  pluralDisplayName: "Dispute Cases",
  description: "A dispute record filed against a card authorization, tracked through the warifu dispute lexicon lifecycle.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    disputeReasonCode: str(),
    disputedAmount: dbl(),
    disputeStatus: str(),
    filedTimestamp: ts(),
    resolutionTimestamp: ts(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objRefundRequest = defineObject({
  apiName: "RefundRequest",
  displayName: "Refund Request",
  pluralDisplayName: "Refund Requests",
  description: "A refund request record governed by the warifu refund lexicon, initiating reversal of a settled or authorized transaction.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    refundAmount: dbl(),
    refundStatus: str(),
    initiatedTimestamp: ts(),
    completedTimestamp: ts(),
    originalAuthorizationId: str(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objSettlementRecord = defineObject({
  apiName: "SettlementRecord",
  displayName: "Settlement Record",
  pluralDisplayName: "Settlement Records",
  description: "A settlement record capturing the final clearing and funding of a card authorization through the warifu settle lexicon.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    settledAmount: dbl(),
    settlementTimestamp: ts(),
    settlementStatus: str(),
    feeAmount: dbl(),
    authorizationId: str(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objSocialPostState = defineObject({
  apiName: "SocialPostState",
  displayName: "Social Post State",
  pluralDisplayName: "Social Post States",
  description: "A state machine record tracking the lifecycle of a social post within the warifu social methods module.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    currentState: str(),
    previousState: str(),
    transitionTimestamp: ts(),
    transitionCount: int(),
    postId: str(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objUsdcSubstrate = defineObject({
  apiName: "UsdcSubstrate",
  displayName: "USDC Substrate",
  pluralDisplayName: "USDC Substrates",
  description: "A USDC substrate balance record managed by the warifu substrate module, tracking on-chain ERC-20 balances.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    balanceAmount: dbl(),
    substrateAddress: str(),
    lastSyncTimestamp: ts(),
    isSynced: bool(),
    chainId: int(),
    repositoryAnchorId: str(),
    canonicalTargetId: str(),
    ontologyVerificationState: str(),
    validationDigest: { type: "string" as const, sharedPropertyType: sptValidationDigest },
    executionMode: { type: "string" as const, sharedPropertyType: sptExecutionMode },
    egressPermitted: { type: "boolean" as const, sharedPropertyType: sptEgressPermitted },
    governanceStatus: { type: "string" as const, sharedPropertyType: sptGovernanceStatus },
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const linkAuthorizationDispute = defineLink({
  apiName: "authorizationDispute",
  one: {
    object: objCardAuthorization,
    metadata: {
      apiName: "disputeCases",
      displayName: "disputeCases",
      pluralDisplayName: "disputeCases",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objDisputeCase,
    metadata: {
      apiName: "authorization",
      displayName: "authorization",
      pluralDisplayName: "authorization",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkAuthorizationSettlement = defineLink({
  apiName: "authorizationSettlement",
  one: {
    object: objCardAuthorization,
    metadata: {
      apiName: "settlementRecords",
      displayName: "settlementRecords",
      pluralDisplayName: "settlementRecords",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objSettlementRecord,
    metadata: {
      apiName: "authorization",
      displayName: "authorization",
      pluralDisplayName: "authorization",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkSettlementRefund = defineLink({
  apiName: "settlementRefund",
  one: {
    object: objSettlementRecord,
    metadata: {
      apiName: "refundRequests",
      displayName: "refundRequests",
      pluralDisplayName: "refundRequests",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objRefundRequest,
    metadata: {
      apiName: "settlementRecord",
      displayName: "settlementRecord",
      pluralDisplayName: "settlementRecord",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkSubstrateSettlement = defineLink({
  apiName: "substrateSettlement",
  one: {
    object: objUsdcSubstrate,
    metadata: {
      apiName: "settlementRecords",
      displayName: "settlementRecords",
      pluralDisplayName: "settlementRecords",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objSettlementRecord,
    metadata: {
      apiName: "substrate",
      displayName: "substrate",
      pluralDisplayName: "substrate",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkSubstrateRefund = defineLink({
  apiName: "substrateRefund",
  one: {
    object: objUsdcSubstrate,
    metadata: {
      apiName: "refundRequests",
      displayName: "refundRequests",
      pluralDisplayName: "refundRequests",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objRefundRequest,
    metadata: {
      apiName: "substrate",
      displayName: "substrate",
      pluralDisplayName: "substrate",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkToRepositoryAnchor = defineLink({
  apiName: "warifuCardSettlementToRepositoryAnchor",
  one: {
    object: extRepositoryAnchor as unknown as ObjectType,
    metadata: {
      apiName: "warifuCardSettlementGovernedRecords",
      displayName: "warifuCardSettlementGovernedRecords",
      pluralDisplayName: "warifuCardSettlementGovernedRecords",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objCardAuthorization,
    metadata: {
      apiName: "repositoryAnchor",
      displayName: "repositoryAnchor",
      pluralDisplayName: "repositoryAnchor",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "repositoryAnchorId",
});

export const linkToCanonicalParent = defineLink({
  apiName: "warifuCardSettlementToCanonicalParent",
  one: {
    object: extCanonicalParent as unknown as ObjectType,
    metadata: {
      apiName: "warifuCardSettlementDomainItems",
      displayName: "warifuCardSettlementDomainItems",
      pluralDisplayName: "warifuCardSettlementDomainItems",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objCardAuthorization,
    metadata: {
      apiName: "canonicalDomain",
      displayName: "canonicalDomain",
      pluralDisplayName: "canonicalDomain",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "canonicalTargetId",
});

export const actionCaptureAuthorization = defineCreateObjectAction({
  objectType: objCardAuthorization,
  apiName: "capture-authorization",
  displayName: "Capture Authorization",
  description: "Captures a card authorization by binding the validation digest and transitioning the execution mode from VALIDATE_ONLY to VALIDATE_AND_EXECUTE.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    authorizedAmount: reqDbl(),
    authorizationTimestamp: reqTs(),
    cardholderId: reqStr(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionFileDispute = defineCreateObjectAction({
  objectType: objDisputeCase,
  apiName: "file-dispute",
  displayName: "File Dispute",
  description: "Files a new dispute case against an existing card authorization, recording the reason code and disputed amount.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    disputeReasonCode: reqStr(),
    disputedAmount: reqDbl(),
    disputeStatus: reqStr(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionInitiateRefund = defineCreateObjectAction({
  objectType: objRefundRequest,
  apiName: "initiate-refund",
  displayName: "Initiate Refund",
  description: "Initiates a refund request linked to a settlement record, specifying the refund amount and original authorization reference.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    refundAmount: reqDbl(),
    refundStatus: reqStr(),
    initiatedTimestamp: reqTs(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionSettleTransaction = defineCreateObjectAction({
  objectType: objSettlementRecord,
  apiName: "settle-transaction",
  displayName: "Settle Transaction",
  description: "Executes settlement for a card authorization, confirming zero-fee clearing and recording the settled amount.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    settledAmount: reqDbl(),
    settlementTimestamp: reqTs(),
    settlementStatus: reqStr(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionSyncSubstrateBalance = defineCreateObjectAction({
  objectType: objUsdcSubstrate,
  apiName: "sync-substrate-balance",
  displayName: "Sync Substrate Balance",
  description: "Synchronizes the USDC substrate balance with the on-chain ERC-20 state, updating the last sync timestamp and isSynced flag.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    balanceAmount: reqDbl(),
    substrateAddress: reqStr(),
    lastSyncTimestamp: reqTs(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});

export const actionAdvanceSocialPostState = defineCreateObjectAction({
  objectType: objSocialPostState,
  apiName: "advance-social-post-state",
  displayName: "Advance Social Post State",
  description: "Transitions the social post state machine to the next valid state, recording the transition timestamp and incrementing the transition count.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    currentState: reqStr(),
    previousState: reqStr(),
    transitionTimestamp: reqTs(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});
