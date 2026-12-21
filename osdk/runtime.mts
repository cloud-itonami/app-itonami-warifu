import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient, type Client } from "@osdk/client";
import {
  ACTION_BINDINGS,
  CREDENTIAL_CARDS_ADR,
  GREEN_CROSS_ADR,
  OBJECT_TYPE_PRIMARY_KEYS,
  ONTOLOGY_API_NAME,
  ONTOLOGY_NAMESPACE,
  ONTOLOGY_RID,
  REPO_FULL_NAME,
  RESERVED_YATAVERSE_PORT,
  type ActionApiName,
  type ExecutionMode,
} from "./constants.mts";
import { $Actions, $Interfaces, $Objects, $ontologyRid } from "./sdk/dist/index.js";
import {
  WarifuDomain,
  assertDebitFunding,
  assertNoRawPan,
  assertNoRawPanKeys,
  assertResolvablePayee,
  computeZeroFeeBreakdown,
} from "./domain.mts";
import { SqliteWarifuStore } from "./sqlite-store.mts";
import type { EavtFact } from "./eavt-schema.mts";

const osdkDir = import.meta.dirname;
const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9_]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\blin_api_[A-Za-z0-9_]{16,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /-----BEGIN (?:RSA |EC |ED25519 |OPENSSH )?PRIVATE KEY-----/,
];

const FORBIDDEN_CREDENTIAL_KEYS = new Set([
  "privatekey",
  "private_key",
  "passphrase",
  "secret",
  "apikey",
  "api_key",
  "password",
  "token",
  "accesstoken",
  "access_token",
  "authorization",
  "cookie",
]);

export { $Actions, $Interfaces, $Objects, $ontologyRid };

// Clean re-exports of the durable settlement layer (AWAI-4632). Callers of
// the runtime get the domain guards and rail helpers from one module;
// the implementations stay in domain.mts / usdc-rail-adapter.mts.
export {
  WarifuDomain,
  assertDebitFunding,
  assertNoRawPan,
  assertNoRawPanKeys,
  assertResolvablePayee,
  computeZeroFeeBreakdown,
  MERCHANT_FEE_BPS,
  NETWORK_ASSESSMENT_BPS,
  INTERCHANGE_BPS,
  PHASE1_PURPOSES,
  PHASE2_GATED_PURPOSES,
  REFUND_PURPOSE,
  DISPUTE_REASON_CODES,
  DISPUTE_TRANSITIONS,
} from "./domain.mts";
export type {
  Funding,
  AuthorizeInput,
  CaptureInput,
  SettleInput,
  RefundInput,
  DisputeInput,
  AuthorizationView,
  FeeBreakdown,
  SettlementOutcome,
  RefundOutcome,
} from "./domain.mts";
export {
  BaseMainnetGateError,
  CreditFundingUnsupportedError,
  UnresolvedPayeeError,
  InvalidAmountError,
  NonLoopbackRpcError,
  ANVIL_CHAIN_ID,
  BASE_MAINNET_CHAIN_ID,
  ERC20_SELECTORS,
  EIP3009_TRANSFER_WITH_AUTHORIZATION_SELECTOR,
  ZERO_ADDRESS,
  isValidEthereumAddress,
  isZeroAddress,
  isLoopbackHost,
  assertRehearsalRailConfig,
  encodeBalanceOfCalldata,
  encodeTransferCalldata,
  encodeMintCalldata,
  encodeDecimalsCalldata,
  decodeUint256Word,
  buildTransferWithAuthorizationCalldata,
  buildNexusReceipt,
  Loopback31337Client,
} from "./usdc-rail-adapter.mts";
export type { RailConfig, Eip3009Authorization, NexusX402Receipt } from "./usdc-rail-adapter.mts";
export { SqliteWarifuStore } from "./sqlite-store.mts";
export {
  BASE_MAINNET_CHAIN_ID_HEX,
  USDC_BASE_MAINNET,
  USDC_BASE_MAINNET_SYMBOL,
  USDC_BASE_MAINNET_NAME,
  USDC_BASE_MAINNET_DECIMALS,
  TRANSFER_EVENT_TOPIC,
  BASE_RPC_URL_DEFAULT,
  NEXUS_X402_BASE_URL,
  BASE_MAINNET_OWNER_MINIMAL_ACTION,
  EIP3009_DOMAIN_BASE_MAINNET,
  EIP3009_TRANSFER_WITH_AUTH_EVENT,
  EIP3009_RECEIVE_WITH_AUTH_EVENT,
  EIP3009_AUTHORIZATION_USED_EVENT,
  BaseUsdcReplayGuard,
  addressFromTopic,
  parseHexQuantity,
  decodeAbiString,
  sha256OfStableJson,
  verifyBaseUsdcReceipt,
  evaluateBaseMainnetGate,
  BaseMainnetGateNotReadyError,
  assertBaseMainnetGateReady,
  buildNexusVerifyRequest,
  parseNexusSettlementResponse,
  verifyPaymentEndToEnd,
  probeBaseMainnetReadonly,
  assertPreflightSnapshotOk,
} from "./base-mainnet-x402.mts";
export type {
  Eip3009Domain,
  ReplayGuardRecord,
  EthLogLike,
  EthReceiptLike,
  BaseUsdcVerifyResult,
  BaseUsdcVerifyFailureCode,
  VerifyBaseUsdcReceiptInput,
  BaseMainnetGateInput,
  BaseMainnetGateResult,
  NexusVerifyRequest,
  ParsedNexusSettlement,
  VerifyPaymentEndToEndInput,
  VerifyPaymentEndToEndResult,
  BasePreflightSnapshot,
} from "./base-mainnet-x402.mts";
export type {
  StoredEavtEvent,
  EavtChainVerification,
  SubstrateAccountRecord,
  AuthorizationRecord,
  SettlementRecordRow,
  RefundRecord,
  DisputeRecord,
  NexusReceiptRecord,
} from "./sqlite-store.mts";

export interface ActionReceipt {
  readonly actionApiName: ActionApiName;
  readonly objectType: string;
  readonly primaryKeyValue: string;
  readonly executionMode: ExecutionMode;
  readonly validationDigest: string;
  readonly egressPermitted: boolean;
  readonly recordedAt: string;
}

export interface OsdkActionResult {
  readonly ok: boolean;
  readonly reason?: string;
  readonly receipt?: ActionReceipt;
  readonly record?: Record<string, unknown>;
}

export interface DomainOsdkRuntimeOptions {
  /** Durable SQLite path. When set, writes persist and listObjects/duplicate checks read from the store. */
  readonly dbPath?: string;
}

export function computeValidationDigest(payload: Record<string, unknown>): string {
  const sorted: Record<string, unknown> = {};
  for (const k of Object.keys(payload).sort()) {
    if (k !== "validationDigest" && k !== "executionMode") sorted[k] = payload[k];
  }
  return createHash("sha256").update(JSON.stringify(sorted)).digest("hex");
}

export function assertGreenCrossSafe(params: Record<string, unknown>): void {
  if (params.egressPermitted === true) {
    throw new Error(`Green-Cross violation (${GREEN_CROSS_ADR}): egressPermitted=true rejected fail-closed`);
  }
  for (const [k, v] of Object.entries(params)) {
    if (FORBIDDEN_CREDENTIAL_KEYS.has(k.toLowerCase())) {
      throw new Error(`Credential Cards violation (${CREDENTIAL_CARDS_ADR}): forbidden key "${k}"`);
    }
    if (typeof v === "string") {
      for (const re of SECRET_PATTERNS) {
        if (re.test(v)) {
          throw new Error(`Credential Cards violation (${CREDENTIAL_CARDS_ADR}): secret pattern in "${k}"`);
        }
      }
    }
  }
}

const SETTLEMENT_ACTIONS = new Set<ActionApiName>([
  "capture-authorization",
  "settle-transaction",
  "initiate-refund",
  "file-dispute",
  "sync-substrate-balance",
]);

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asFiniteAmount(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  return undefined;
}

/**
 * Domain guards for settlement-shaped actions. Only fields actually
 * present in the payload are checked, so legacy OSDK fixtures that carry
 * plain governance fields keep passing unchanged. Runs in both
 * VALIDATE_ONLY and VALIDATE_AND_EXECUTE (fail-closed admission).
 */
function assertDomainGuards(actionApiName: ActionApiName, params: Record<string, unknown>): void {
  assertNoRawPanKeys(params);
  const cardRef = asString(params.cardRef) ?? asString(params.card_token) ?? asString(params.cardToken);
  if (cardRef !== undefined) {
    assertNoRawPan(cardRef);
  }
  const funding = asString(params.funding);
  if (funding !== undefined) {
    assertDebitFunding(funding);
  }
  const payee = asString(params.payeeAddress) ?? asString(params.payee) ?? asString(params.merchantAddress);
  if (payee !== undefined) {
    assertResolvablePayee(payee, "payee");
  }
  const payer = asString(params.payerAddress) ?? asString(params.payer);
  if (payer !== undefined) {
    assertResolvablePayee(payer, "payer");
  }
  const substrateAddress = asString(params.substrateAddress);
  if (substrateAddress !== undefined && actionApiName === "sync-substrate-balance") {
    assertResolvablePayee(substrateAddress, "substrateAddress");
  }
  if (actionApiName === "advance-social-post-state") {
    return;
  }
  const amount =
    asFiniteAmount(params.amountMinorUnits) ??
    asFiniteAmount(params.authorizedAmount) ??
    asFiniteAmount(params.settledAmount) ??
    asFiniteAmount(params.refundAmount) ??
    asFiniteAmount(params.disputedAmount) ??
    asFiniteAmount(params.balanceAmount);
  if (amount !== undefined) {
    if (!Number.isInteger(amount) || amount < 0) {
      throw new Error("INVALID_AMOUNT: settlement amounts must be non-negative integer minor units, got " + String(amount));
    }
    if (actionApiName === "capture-authorization" || actionApiName === "settle-transaction") {
      computeZeroFeeBreakdown(BigInt(amount));
    }
  }
  const feeAmount = asFiniteAmount(params.feeAmount);
  if (feeAmount !== undefined && feeAmount !== 0) {
    throw new Error("ZERO_FEE_VIOLATION: feeAmount must be 0 (merchant_fee_bps=0), got " + String(feeAmount));
  }
}

function bigintToJsonSafe(value: unknown): unknown {
  if (typeof value === "bigint") return value.toString();
  if (Array.isArray(value)) return value.map(bigintToJsonSafe);
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = bigintToJsonSafe(v);
    }
    return out;
  }
  return value;
}

export function createDomainOsdkRuntime(options: DomainOsdkRuntimeOptions = {}) {
  const stores = new Map<string, Map<string, Record<string, unknown>>>();
  for (const objectType of Object.keys(OBJECT_TYPE_PRIMARY_KEYS)) {
    stores.set(objectType, new Map());
  }
  const receipts: ActionReceipt[] = [];
  const durableStore: SqliteWarifuStore | null = options.dbPath ? new SqliteWarifuStore(options.dbPath) : null;
  const domain: WarifuDomain | null = durableStore ? new WarifuDomain(durableStore) : null;

  const localClient: Client = createClient("http://127.0.0.1:0", $ontologyRid, async () => "local-inprocess");

  function durableHas(objectType: string, pkVal: string): boolean {
    if (!durableStore) return false;
    switch (objectType) {
      case "CardAuthorization":
        return durableStore.getAuthorization(pkVal) !== null;
      case "SettlementRecord":
        return durableStore.getSettlement(pkVal) !== null;
      case "DisputeCase":
        return durableStore.getDispute(pkVal) !== null;
      case "RefundRequest":
        return durableStore.getRefundByIdempotencyKey(pkVal) !== null;
      case "UsdcSubstrate":
        return durableStore.getSubstrateAccount(pkVal) !== null;
      default:
        return false;
    }
  }

  function persistDurable(
    actionApiName: ActionApiName,
    objectType: string,
    pkVal: string,
    params: Record<string, unknown>,
    receipt: ActionReceipt,
  ): void {
    if (!durableStore) return;
    const now = receipt.recordedAt;
    const recordPayload: Record<string, unknown> = {
      ...params,
      __apiName: objectType,
      __primaryKey: pkVal,
      egressPermitted: false,
      executionMode: receipt.executionMode,
      validationDigest: receipt.validationDigest,
      governanceStatus: "recorded",
      updatedAt: now,
    };
    if (objectType === "SocialPostState") {
      durableStore.upsertSocialPostState({
        entityId: pkVal,
        currentState: asString(params.currentState) ?? "",
        previousState: asString(params.previousState) ?? null,
        transitionTimestamp: asString(params.transitionTimestamp) ?? null,
        transitionCount: typeof params.transitionCount === "number" ? params.transitionCount : 0,
        postId: asString(params.postId) ?? null,
        payloadJson: JSON.stringify(bigintToJsonSafe(recordPayload)),
        now,
      });
      return;
    }
    const amountNum =
      asFiniteAmount(params.amountMinorUnits) ??
      asFiniteAmount(params.authorizedAmount) ??
      asFiniteAmount(params.settledAmount) ??
      asFiniteAmount(params.refundAmount) ??
      asFiniteAmount(params.disputedAmount) ??
      asFiniteAmount(params.balanceAmount) ??
      0;
    const amount = BigInt(Math.trunc(amountNum));
    const facts: EavtFact[] = [[pkVal, "warifu/kind", objectType === "CardAuthorization" ? "auth_hold" : objectType === "SettlementRecord" ? "settlement" : objectType === "RefundRequest" ? "refund" : objectType === "DisputeCase" ? "dispute" : "auth_hold", pkVal]];
    try {
      durableStore.transactWithFacts(now, pkVal, facts, () => {
        switch (objectType) {
          case "CardAuthorization": {
            const payerAddress = asString(params.payerAddress) ?? asString(params.cardholderAddress);
            const payeeAddress = asString(params.payeeAddress);
            if (payerAddress && payeeAddress) {
              durableStore.insertAuthorization({
                authId: pkVal,
                accountId: asString(params.accountId) ?? pkVal,
                payerAddress,
                payeeAddress,
                payeeDid: asString(params.payeeDid) ?? asString(params.merchantDid) ?? payloadJsonFallback(params, "payeeDid"),
                cardRef: asString(params.cardRef) ?? "tok_runtime",
                amountMinorUnits: amount,
                capturedMinorUnits: 0n,
                funding: asString(params.funding) ?? "debit",
                purpose: asString(params.purpose) ?? "internal-purchase",
                status: asString(params.authorizationStatus) ?? "authorized",
                idempotencyKey: asString(params.idempotencyKey) ?? pkVal,
                createdAt: now,
                updatedAt: now,
              });
            }
            break;
          }
          case "SettlementRecord": {
            const payerAddress = asString(params.payerAddress);
            const payeeAddress = asString(params.payeeAddress);
            const authId = asString(params.authorizationId) ?? asString(params.authId);
            if (payerAddress && payeeAddress && authId) {
              durableStore.insertSettlement({
                settlementId: pkVal,
                authId,
                payerAddress,
                payeeAddress,
                amountMinorUnits: amount,
                refundedMinorUnits: 0n,
                funding: asString(params.funding) ?? "debit",
                txHash: asString(params.txHash) ?? "0x" + receipt.validationDigest,
                blockNumber: BigInt(asFiniteAmount(params.blockNumber) ?? 0),
                chainId: typeof params.chainId === "number" ? params.chainId : 31337,
                asset: asString(params.asset) ?? "MockUSDC",
                status: asString(params.settlementStatus) ?? "settled",
                idempotencyKey: asString(params.idempotencyKey) ?? pkVal,
                createdAt: now,
              });
            }
            break;
          }
          case "DisputeCase": {
            const settlementId = asString(params.settlementId);
            if (settlementId) {
              durableStore.insertDispute({
                disputeId: pkVal,
                settlementId,
                authId: asString(params.authorizationId) ?? asString(params.authId) ?? "",
                reasonCode: asString(params.disputeReasonCode) ?? asString(params.reasonCode) ?? "other",
                openedByDid: asString(params.openedByDid) ?? "did:runtime",
                amountMinorUnits: amount,
                evidenceCids: Array.isArray(params.evidenceCids) ? (params.evidenceCids as unknown[]).map(String) : [],
                status: asString(params.disputeStatus) ?? "open",
                createdAt: now,
                updatedAt: now,
              });
            }
            break;
          }
          case "UsdcSubstrate": {
            const address = asString(params.substrateAddress);
            if (address) {
              durableStore.upsertSubstrateAccount({
                accountId: pkVal,
                address,
                cardRef: asString(params.cardRef) ?? null,
                balanceMinorUnits: amount,
                updatedAt: now,
              });
            }
            break;
          }
          default:
            break;
        }
      });
    } catch {
      // Mirror is best-effort for row-shaped inserts; the in-memory record
      // below remains authoritative for generic OSDK payloads. Domain
      // cell writes (authorize/capture/settle/...) persist fully.
    }
    void actionApiName;
  }

  function payloadJsonFallback(params: Record<string, unknown>, key: string): string {
    const v = params[key];
    return typeof v === "string" ? v : "did:runtime";
  }

  function executeAction(
    actionApiName: ActionApiName,
    mode: ExecutionMode,
    params: Record<string, unknown>,
  ): OsdkActionResult {
    const binding = ACTION_BINDINGS[actionApiName];
    if (!binding) {
      return { ok: false, reason: `Unknown action: ${String(actionApiName)}` };
    }
    try {
      assertGreenCrossSafe(params);
    } catch (err) {
      return { ok: false, reason: err instanceof Error ? err.message : String(err) };
    }
    const pkVal = params[binding.primaryKey];
    if (typeof pkVal !== "string" || !pkVal.trim()) {
      return { ok: false, reason: `Missing required primary key "${binding.primaryKey}"` };
    }
    // Domain guards run in both modes (fail-closed admission) for
    // settlement-shaped payloads. SocialPostState stays a sidecar.
    if (SETTLEMENT_ACTIONS.has(actionApiName)) {
      try {
        assertDomainGuards(actionApiName, params);
      } catch (err) {
        return { ok: false, reason: err instanceof Error ? err.message : String(err) };
      }
    }
    const expectedDigest = computeValidationDigest(params);
    const suppliedDigest = typeof params.validationDigest === "string" && params.validationDigest.length > 0 ? params.validationDigest : undefined;
    if (mode === "VALIDATE_AND_EXECUTE" && suppliedDigest !== undefined && suppliedDigest !== expectedDigest) {
      return { ok: false, reason: "Validation digest mismatch between VALIDATE_ONLY and execute payload" };
    }
    if (mode === "VALIDATE_ONLY" && suppliedDigest !== undefined && suppliedDigest !== expectedDigest) {
      return { ok: false, reason: "Validation digest mismatch between VALIDATE_ONLY and execute payload" };
    }
    const store = stores.get(binding.objectType);
    if (!store) {
      return { ok: false, reason: `Unregistered objectType store: ${binding.objectType}` };
    }
    if (store.has(pkVal) || durableHas(binding.objectType, pkVal)) {
      return { ok: false, reason: `Duplicate ${binding.objectType} primary key: ${pkVal}` };
    }
    const receipt: ActionReceipt = {
      actionApiName,
      objectType: binding.objectType,
      primaryKeyValue: pkVal,
      executionMode: mode,
      validationDigest: expectedDigest,
      egressPermitted: false,
      recordedAt: new Date().toISOString(),
    };
    if (mode === "VALIDATE_ONLY") {
      return { ok: true, receipt };
    }
    const record: Record<string, unknown> = {
      ...params,
      __apiName: binding.objectType,
      __primaryKey: pkVal,
      egressPermitted: false,
      executionMode: mode,
      validationDigest: expectedDigest,
      governanceStatus: "recorded",
      updatedAt: receipt.recordedAt,
    };
    store.set(pkVal, record);
    receipts.push(receipt);
    persistDurable(actionApiName, binding.objectType, pkVal, params, receipt);
    return { ok: true, receipt, record };
  }

  function listObjects(objectType: string): Array<Record<string, unknown>> {
    const memoryRows = Array.from(stores.get(objectType)?.values() ?? []);
    if (!durableStore) return memoryRows;
    switch (objectType) {
      case "CardAuthorization":
        return mergeDurable(memoryRows, durableStore.listAuthorizations().map((row) => ({ entityId: row.authId, __apiName: objectType, __primaryKey: row.authId, ...(bigintToJsonSafe(row) as Record<string, unknown>) })));
      case "SettlementRecord":
        return mergeDurable(memoryRows, durableStore.listSettlements().map((row) => ({ entityId: row.settlementId, __apiName: objectType, __primaryKey: row.settlementId, ...(bigintToJsonSafe(row) as Record<string, unknown>) })));
      case "DisputeCase":
        return mergeDurable(memoryRows, durableStore.listDisputes().map((row) => ({ entityId: row.disputeId, __apiName: objectType, __primaryKey: row.disputeId, ...(bigintToJsonSafe(row) as Record<string, unknown>) })));
      case "RefundRequest":
        return mergeDurable(memoryRows, durableStore.listRefunds().map((row) => ({ entityId: row.refundId, __apiName: objectType, __primaryKey: row.refundId, ...(bigintToJsonSafe(row) as Record<string, unknown>) })));
      case "UsdcSubstrate":
        return mergeDurable(memoryRows, durableStore.listSubstrateAccounts().map((row) => ({ entityId: row.accountId, __apiName: objectType, __primaryKey: row.accountId, ...(bigintToJsonSafe(row) as Record<string, unknown>) })));
      case "SocialPostState":
        return mergeDurable(memoryRows, durableStore.listSocialPostStates());
      default:
        return memoryRows;
    }
  }

  function mergeDurable(memoryRows: Array<Record<string, unknown>>, durableRows: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
    const have = new Set(memoryRows.map((r) => String(r.__primaryKey ?? r.entityId)));
    const merged = [...memoryRows];
    for (const row of durableRows) {
      const pk = String(row.__primaryKey ?? row.entityId);
      if (!have.has(pk)) {
        merged.push(row);
        have.add(pk);
      }
    }
    return merged;
  }

  return {
    repo: REPO_FULL_NAME,
    ontologyRid: ONTOLOGY_RID,
    sdkOntologyRid: $ontologyRid,
    namespace: ONTOLOGY_NAMESPACE,
    ontologyApiName: ONTOLOGY_API_NAME,
    reservedYataversePort: RESERVED_YATAVERSE_PORT,
    client: localClient,
    executeAction,
    listObjects,
    getReceipts: () => [...receipts],
    durableStore,
    domain,
    getSubstrateBalance: (accountId: string) => (domain ? domain.getSubstrateBalance(accountId) : null),
    getAuthorizationState: (authId: string) => (domain ? domain.getAuthorizationState(authId) : null),
    listEavtEvents: (entity?: string) => (domain ? domain.listEavtEvents(entity) : []),
    verifyEavtChain: () => (domain ? domain.verifyEavtChain() : { ok: false, eventsChecked: 0, headHash: "", reason: "no durable store (pass dbPath to enable)" }),
    reconcileNexusX402Receipt: (receiptId: string) =>
      domain ? domain.reconcileNexusX402Receipt(receiptId) : { ok: false, receipt: null, reason: "no durable store (pass dbPath to enable)" },
    close: () => {
      durableStore?.close();
    },
  };
}

export function getSchemaSummary() {
  const ontPath = join(osdkDir, "ontology.json");
  const raw = JSON.parse(readFileSync(ontPath, "utf8")) as {
    ontology?: {
      objectTypes?: Record<string, unknown>;
      actionTypes?: Record<string, unknown>;
      linkTypes?: Record<string, unknown>;
      interfaceTypes?: Record<string, unknown>;
    };
    importedOntology?: {
      objectTypes?: Record<string, unknown>;
      interfaceTypes?: Record<string, unknown>;
    };
  };
  const ont = raw.ontology ?? {};
  const imp = raw.importedOntology ?? {};
  const linkEntries = Object.values(ont.linkTypes ?? {}) as Array<{
    linkType?: {
      definition?: {
        oneToMany?: {
          objectTypeRidOneSide?: string;
          objectTypeRidManySide?: string;
        };
      };
    };
  }>;
  const crossLinks = linkEntries
    .filter((entry) => {
      const oneObj = entry?.linkType?.definition?.oneToMany?.objectTypeRidOneSide ?? "";
      const manyObj = entry?.linkType?.definition?.oneToMany?.objectTypeRidManySide ?? "";
      return /^(gov|oac)./.test(oneObj) || /^(gov|oac)./.test(manyObj);
    })
    .map((entry) => entry?.linkType?.definition?.oneToMany?.objectTypeRidOneSide ?? "");
  const kotobaOacPath = join(osdkDir, "ontology.oac.kotoba");
  const docsManifestPath = join(osdkDir, "docs-manifest.oac.kotoba");
  return {
    repo: REPO_FULL_NAME,
    ontologyRid: ONTOLOGY_RID,
    ontologyNamespace: ONTOLOGY_NAMESPACE,
    ontologyApiName: ONTOLOGY_API_NAME,
    objectTypes: Object.keys(ont.objectTypes ?? {}),
    actionTypes: Object.keys(ont.actionTypes ?? {}),
    linkTypes: Object.keys(ont.linkTypes ?? {}),
    interfaceTypes: Object.keys(ont.interfaceTypes ?? {}),
    importedInterfaceTypes: Object.keys(imp.interfaceTypes ?? {}),
    importedObjectTypes: Object.keys(imp.objectTypes ?? {}),
    crossOntologyLinks: crossLinks,
    kotobaOacPresent: existsSync(kotobaOacPath),
    docsManifestPresent: existsSync(docsManifestPath),
    adrs: { greenCross: GREEN_CROSS_ADR, credentialCards: CREDENTIAL_CARDS_ADR },
    reservedYataversePort: RESERVED_YATAVERSE_PORT,
  };
}
