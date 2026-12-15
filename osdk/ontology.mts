import {
  defineCreateObjectAction,
  defineInterface,
  defineLink,
  defineObject,
  defineSharedPropertyType,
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

export const sptValidationDigest = defineSharedPropertyType({
  apiName: "validationDigest",
  displayName: "Validation Digest",
  type: "string",
  description: "SHA-256 digest binding VALIDATE_ONLY admission to VALIDATE_AND_EXECUTE.",
});
export const sptExecutionMode = defineSharedPropertyType({
  apiName: "executionMode",
  displayName: "Execution Mode",
  type: "string",
  description: "Palantir OSDK governed execution mode.",
});
export const sptEgressPermitted = defineSharedPropertyType({
  apiName: "egressPermitted",
  displayName: "Egress Permitted",
  type: "boolean",
  description: "Green-Cross ADR-2608130100 egress posture (false by default).",
});
export const sptGovernanceStatus = defineSharedPropertyType({
  apiName: "governanceStatus",
  displayName: "Governance Status",
  type: "string",
  description: "Fail-closed OSDK governance state.",
});

export const domainGovernedArtifact = defineInterface({
  apiName: "DomainGovernedArtifact",
  displayName: "DomainGovernedArtifact",
  description: "Common governed interface for cloud-itonami/app-itonami-warifu under ADR-2608130100 and ADR-0093.",
  properties: {
    validationDigest: sptValidationDigest,
    executionMode: sptExecutionMode,
    egressPermitted: sptEgressPermitted,
    governanceStatus: sptGovernanceStatus,
  },
});

const interfaceMapping = [
  {
    implements: domainGovernedArtifact,
    propertyMapping: [
      { interfaceProperty: "validationDigest", mapsTo: "validationDigest" },
      { interfaceProperty: "executionMode", mapsTo: "executionMode" },
      { interfaceProperty: "egressPermitted", mapsTo: "egressPermitted" },
      { interfaceProperty: "governanceStatus", mapsTo: "governanceStatus" },
    ],
  },
];

export const objCardAuthorization = defineObject({
  apiName: "CardAuthorization",
  displayName: "Card Authorization",
  pluralDisplayName: "Card Authorizations",
  description: "A zero-fee card authorization event captured by the Warifu actor, representing an initial hold on funds.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    cardToken: str(),
    amountUsdc: dbl(),
    authorizationTimestamp: ts(),
    guarded: bool(),
    merchantId: str(),
    validationDigest: str(),
    executionMode: str(),
    egressPermitted: bool(),
    governanceStatus: str(),
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objSettlementRecord = defineObject({
  apiName: "SettlementRecord",
  displayName: "Settlement Record",
  pluralDisplayName: "Settlement Records",
  description: "A settled transaction record that finalizes a previously authorized card charge.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    authorizationId: str(),
    settledAmountUsdc: dbl(),
    settlementTimestamp: ts(),
    onChainTxHash: str(),
    feeWaived: bool(),
    validationDigest: str(),
    executionMode: str(),
    egressPermitted: bool(),
    governanceStatus: str(),
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objRefundRequest = defineObject({
  apiName: "RefundRequest",
  displayName: "Refund Request",
  pluralDisplayName: "Refund Requests",
  description: "A refund request initiated against a settled or authorized transaction.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    originalAuthorizationId: str(),
    refundAmountUsdc: dbl(),
    requestedAt: ts(),
    processed: bool(),
    reasonCode: str(),
    validationDigest: str(),
    executionMode: str(),
    egressPermitted: bool(),
    governanceStatus: str(),
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objDisputeCase = defineObject({
  apiName: "DisputeCase",
  displayName: "Dispute Case",
  pluralDisplayName: "Dispute Cases",
  description: "A dispute filed against a card transaction, tracked through resolution.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    authorizationId: str(),
    disputeAmountUsdc: dbl(),
    filedAt: ts(),
    resolved: bool(),
    disputeReason: str(),
    validationDigest: str(),
    executionMode: str(),
    egressPermitted: bool(),
    governanceStatus: str(),
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objUsdcSubstrate = defineObject({
  apiName: "UsdcSubstrate",
  displayName: "USDC Substrate",
  pluralDisplayName: "USDC Substrates",
  description: "The USDC token substrate adapter state used for on-chain settlement and refund operations.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    contractAddress: str(),
    chainId: int(),
    balanceUsdc: dbl(),
    lastSyncedAt: ts(),
    active: bool(),
    validationDigest: str(),
    executionMode: str(),
    egressPermitted: bool(),
    governanceStatus: str(),
    createdAt: ts(),
    updatedAt: ts(),
  },
});

export const objSocialPostState = defineObject({
  apiName: "SocialPostState",
  displayName: "Social Post State",
  pluralDisplayName: "Social Post States",
  description: "State machine record for social posting actions tied to payment events.",
  primaryKeyPropertyApiName: "entityId",
  titlePropertyApiName: "entityId",
  implementsInterfaces: interfaceMapping,
  properties: {
    entityId: str(),
    linkedAuthorizationId: str(),
    currentState: str(),
    postedAt: ts(),
    retryCount: int(),
    published: bool(),
    validationDigest: str(),
    executionMode: str(),
    egressPermitted: bool(),
    governanceStatus: str(),
    createdAt: ts(),
    updatedAt: ts(),
  },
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
      apiName: "authorizationRecord",
      displayName: "authorizationRecord",
      pluralDisplayName: "authorizationRecord",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkAuthorizationRefund = defineLink({
  apiName: "authorizationRefund",
  one: {
    object: objCardAuthorization,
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
      apiName: "authorizationRecord",
      displayName: "authorizationRecord",
      pluralDisplayName: "authorizationRecord",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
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
      apiName: "authorizationRecord",
      displayName: "authorizationRecord",
      pluralDisplayName: "authorizationRecord",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkSettlementSubstrate = defineLink({
  apiName: "settlementSubstrate",
  one: {
    object: objSettlementRecord,
    metadata: {
      apiName: "substrateRecords",
      displayName: "substrateRecords",
      pluralDisplayName: "substrateRecords",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objUsdcSubstrate,
    metadata: {
      apiName: "settlementRecord",
      displayName: "settlementRecord",
      pluralDisplayName: "settlementRecord",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const linkAuthorizationSocialPost = defineLink({
  apiName: "authorizationSocialPost",
  one: {
    object: objCardAuthorization,
    metadata: {
      apiName: "socialPostStates",
      displayName: "socialPostStates",
      pluralDisplayName: "socialPostStates",
      visibility: "NORMAL",
    },
  },
  toMany: {
    object: objSocialPostState,
    metadata: {
      apiName: "authorizationRecord",
      displayName: "authorizationRecord",
      pluralDisplayName: "authorizationRecord",
      visibility: "NORMAL",
    },
  },
  manyForeignKeyProperty: "entityId",
});

export const actionCaptureAuthorization = defineCreateObjectAction({
  objectType: objCardAuthorization,
  apiName: "capture-authorization",
  displayName: "Capture Authorization",
  description: "Creates a new card authorization record after validating against the guarded substrate.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    cardToken: reqStr(),
    amountUsdc: reqDbl(),
    authorizationTimestamp: reqTs(),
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
  description: "Finalizes a previously authorized transaction by creating a settlement record on the USDC substrate.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    authorizationId: reqStr(),
    settledAmountUsdc: reqDbl(),
    settlementTimestamp: reqTs(),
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
  description: "Creates a refund request against an existing authorization or settlement.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    originalAuthorizationId: reqStr(),
    refundAmountUsdc: reqDbl(),
    requestedAt: reqTs(),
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
  description: "Opens a new dispute case linked to a card authorization.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    authorizationId: reqStr(),
    disputeAmountUsdc: reqDbl(),
    filedAt: reqTs(),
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
  description: "Updates the USDC substrate balance from the on-chain state.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    contractAddress: reqStr(),
    chainId: reqInt(),
    balanceUsdc: reqDbl(),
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
  description: "Transitions the social post state machine to the next state.",
  status: "active",
  parameterConfiguration: {
    entityId: reqStr(),
    linkedAuthorizationId: reqStr(),
    currentState: reqStr(),
    postedAt: reqTs(),
    egressPermitted: reqBool(),
    executionMode: reqChoice(["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"]),
    validationDigest: reqStr(),
    governanceStatus: reqChoice(["admitted", "passed", "recorded", "blocked"]),
    createdAt: reqTs(),
  },
});
