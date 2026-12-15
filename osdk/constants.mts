export const REPO_FULL_NAME = "cloud-itonami/app-itonami-warifu" as const;
export const ONTOLOGY_RID = "ri.ontology.main.ontology.cloud-itonami-app-itonami-warifu-v1" as const;
export const ONTOLOGY_NAMESPACE = "cloud.itonami.warifucardauthorization" as const;
export const ONTOLOGY_API_NAME = "cloudItonamiAppItonamiWarifu" as const;
export const ONTOLOGY_DISPLAY_NAME = "Warifu Card Authorization Ontology" as const;
export const ONTOLOGY_SUMMARY = "Ontology for guarded zero-fee card authorization, settlement, refunds, and disputes within the Warifu payment actor system." as const;
export const INTERFACE_API_NAME = "DomainGovernedArtifact" as const;
export const SDK_PACKAGE_NAME = "@itonami/warifu-card-authorization-osdk/1" as const;
export const GREEN_CROSS_ADR = "ADR-2608130100" as const;
export const CREDENTIAL_CARDS_ADR = "ADR-0093" as const;
export const RESERVED_YATAVERSE_PORT = 8788 as const;

export const EXECUTION_MODES = ["VALIDATE_ONLY", "VALIDATE_AND_EXECUTE"] as const;
export type ExecutionMode = (typeof EXECUTION_MODES)[number];

export const GOVERNANCE_STATUSES = ["admitted", "passed", "recorded", "blocked"] as const;
export type GovernanceStatus = (typeof GOVERNANCE_STATUSES)[number];

export const OBJECT_TYPE_PRIMARY_KEYS = {
  "CardAuthorization": "entityId",
  "SettlementRecord": "entityId",
  "RefundRequest": "entityId",
  "DisputeCase": "entityId",
  "UsdcSubstrate": "entityId",
  "SocialPostState": "entityId"
} as const;
export const ACTION_BINDINGS = {
  "capture-authorization": {
    "objectType": "CardAuthorization",
    "primaryKey": "entityId"
  },
  "settle-transaction": {
    "objectType": "SettlementRecord",
    "primaryKey": "entityId"
  },
  "initiate-refund": {
    "objectType": "RefundRequest",
    "primaryKey": "entityId"
  },
  "file-dispute": {
    "objectType": "DisputeCase",
    "primaryKey": "entityId"
  },
  "sync-substrate-balance": {
    "objectType": "UsdcSubstrate",
    "primaryKey": "entityId"
  },
  "advance-social-post-state": {
    "objectType": "SocialPostState",
    "primaryKey": "entityId"
  }
} as const;
export type ActionApiName = keyof typeof ACTION_BINDINGS;
