// Real warifu domain logic — TypeScript mirror of the .kotoba cells.
//
// Mirrors src/warifu/cells/{authorize,capture,settle,refund,dispute,
// guarded_substrate,eavt_schema}.kotoba + manifest.edn invariants +
// src/warifu/substrate/usdc.kotoba refusals. The .kotoba cells remain the
// canonical specification; this module is the durable executable mirror
// backed by the SQLite store (osdk/sqlite-store.mts).
//
// Invariants enforced fail-closed:
// - Zero merchant fee: merchant_fee_bps = network_assessment_bps =
//   interchange_bps = 0; gross === merchant_net, exact integer minor-unit
//   conservation with zero rounding leak.
// - Debit-only: funding credit is refused (CREDIT_FUNDING_UNSUPPORTED),
//   mirroring warifu.substrate.usdc/assert-debit.
// - Unresolved payee refusal: null / zero-address / invalid Ethereum
//   address is rejected (UNRESOLVED_PAYEE); never substitute a fallback.
// - Non-negative substrate balance guard: authorize holds reserve,
//   capture <= authorized, settle moves the exact captured amount once
//   (double-settle rejected), refund <= settled remaining with exact
//   conservation, dispute transitions with EAVT monotonic timestamps and
//   zero attribute duplication. Zero raw PAN stored (tokenized cardRef).
//
// Writes follow VALIDATE_ONLY -> VALIDATE_AND_EXECUTE: validate* methods
// perform every check without mutating; execute* methods re-validate and
// persist durably (SQLite transaction + EAVT facts atomically).

import { randomUUID } from "node:crypto";
import type { EavtFact } from "./eavt-schema.mts";
import type { SqliteWarifuStore } from "./sqlite-store.mts";
import {
  ANVIL_CHAIN_ID,
  BaseMainnetGateError,
  CreditFundingUnsupportedError,
  InvalidAmountError,
  Loopback31337Client,
  UnresolvedPayeeError,
  assertPositiveMinorUnits,
  buildNexusReceipt,
  buildTransferWithAuthorizationCalldata,
  encodeMintCalldata,
  encodeTransferCalldata,
  isValidEthereumAddress,
  isZeroAddress,
  type Eip3009Authorization,
  type NexusX402Receipt,
} from "./usdc-rail-adapter.mts";

// Guarded-substrate mirror: every EAVT write is schema-validated before
// persist (warifu.cells.guarded-substrate/GuardedSubstrate). The store
// calls assertValidFacts inside appendFacts/transactWithFacts.

export const MERCHANT_FEE_BPS = 0 as const;
export const NETWORK_ASSESSMENT_BPS = 0 as const;
export const INTERCHANGE_BPS = 0 as const;

export const PHASE1_PURPOSES = ["internal-purchase", "internal-subscription", "internal-promo", "escrow-refund"] as const;
export const PHASE2_GATED_PURPOSES = ["purchase", "subscription"] as const;
export const REFUND_PURPOSE = "escrow-refund" as const;
export const DISPUTE_REASON_CODES = ["fraud", "not-received", "not-as-described", "duplicate", "other"] as const;
export const DISPUTE_TRANSITIONS: Readonly<Record<string, readonly string[]>> = {
  open: ["evidence", "chigiri", "resolved", "absorbed"],
  evidence: ["chigiri", "resolved", "absorbed"],
  chigiri: ["resolved", "absorbed"],
  resolved: [],
  absorbed: [],
};

export type Funding = "debit" | "credit";

// ---- errors ----

export class InsufficientFundsError extends Error {
  readonly code = "INSUFFICIENT_FUNDS" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "InsufficientFundsError";
  }
}

export class CaptureExceedsAuthorizedError extends Error {
  readonly code = "CAPTURE_EXCEEDS_AUTHORIZED" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "CaptureExceedsAuthorizedError";
  }
}

export class DoubleSettleError extends Error {
  readonly code = "DOUBLE_SETTLE" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "DoubleSettleError";
  }
}

export class RefundExceedsSettledError extends Error {
  readonly code = "REFUND_EXCEEDS_SETTLED" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "RefundExceedsSettledError";
  }
}

export class InvalidPurposeError extends Error {
  readonly code = "INVALID_PURPOSE" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "InvalidPurposeError";
  }
}

export class AuthorizationNotFoundError extends Error {
  readonly code = "AUTHORIZATION_NOT_FOUND" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "AuthorizationNotFoundError";
  }
}

export class SettlementNotFoundError extends Error {
  readonly code = "SETTLEMENT_NOT_FOUND" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "SettlementNotFoundError";
  }
}

export class RawPanRefusedError extends Error {
  readonly code = "RAW_PAN_REFUSED" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "RawPanRefusedError";
  }
}

export class InvalidDisputeTransitionError extends Error {
  readonly code = "INVALID_DISPUTE_TRANSITION" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "InvalidDisputeTransitionError";
  }
}

export { BaseMainnetGateError, CreditFundingUnsupportedError, InvalidAmountError, UnresolvedPayeeError };

// ---- guards (mirrors) ----

/** Debit-only enforcement; credit refused fail-closed. */
export function assertDebitFunding(funding: string): void {
  if (funding === "credit") {
    throw new CreditFundingUnsupportedError(
      "funding credit refused fail-closed (CREDIT_FUNDING_UNSUPPORTED): credit-line settlement needs a recorded float decision (warifu.substrate.usdc/assert-debit)",
    );
  }
  if (funding !== "debit") {
    throw new CreditFundingUnsupportedError("Unknown funding '" + funding + "'; only debit is supported (CREDIT_FUNDING_UNSUPPORTED)");
  }
}

/** Unresolved payee refusal; never substitute a fallback address. */
export function assertResolvablePayee(payee: string | null | undefined, label = "payee"): string {
  if (payee === null || payee === undefined || (typeof payee === "string" && payee.trim() === "")) {
    throw new UnresolvedPayeeError(label + " unresolved (UNRESOLVED_PAYEE): refusing to move money to a guess");
  }
  if (!isValidEthereumAddress(payee)) {
    throw new UnresolvedPayeeError(label + " is not a valid Ethereum address (UNRESOLVED_PAYEE): " + String(payee));
  }
  if (isZeroAddress(payee)) {
    throw new UnresolvedPayeeError(label + " is the zero address (UNRESOLVED_PAYEE): refusing to move money to a guess");
  }
  return payee;
}

const PAN_RE = /\d{13,19}/;
const RAW_PAN_KEYS = new Set(["pan", "card_number", "cardNumber", "raw_pan", "rawPan", "cc_number"]);

/** Zero raw PAN stored: only a tokenized cardRef may be persisted. */
export function assertNoRawPan(cardRef: string): string {
  if (typeof cardRef !== "string" || cardRef.trim() === "") {
    throw new RawPanRefusedError("cardRef (tokenized card reference) is required; raw PAN is never accepted");
  }
  if (PAN_RE.test(cardRef.replace(/[ -]/g, ""))) {
    throw new RawPanRefusedError("RAW_PAN_REFUSED Raw PAN refused: cardRef looks like a primary account number; store tokenized references only");
  }
  return cardRef;
}

export function assertNoRawPanKeys(payload: Record<string, unknown>): void {
  for (const key of Object.keys(payload)) {
    if (RAW_PAN_KEYS.has(key)) {
      throw new RawPanRefusedError("Raw PAN refused: forbidden key '" + key + "' (tokenized cardRef only)");
    }
  }
}

// ---- fee / conservation ----

export interface FeeBreakdown {
  readonly grossMinorUnits: bigint;
  readonly merchantNetMinorUnits: bigint;
  readonly merchantFeeBps: 0;
  readonly networkAssessmentBps: 0;
  readonly interchangeBps: 0;
  readonly feeMinorUnits: bigint;
}

/** Zero-fee conservation: gross === merchant_net exactly, zero leak. */
export function computeZeroFeeBreakdown(grossMinorUnits: bigint): FeeBreakdown {
  assertPositiveMinorUnits(grossMinorUnits);
  const feeMinorUnits =
    (grossMinorUnits * BigInt(MERCHANT_FEE_BPS)) / 10000n +
    (grossMinorUnits * BigInt(NETWORK_ASSESSMENT_BPS)) / 10000n +
    (grossMinorUnits * BigInt(INTERCHANGE_BPS)) / 10000n;
  const merchantNetMinorUnits = grossMinorUnits - feeMinorUnits;
  if (merchantNetMinorUnits !== grossMinorUnits || feeMinorUnits !== 0n) {
    throw new Error("Zero-fee invariant violated: gross must equal merchant_net exactly");
  }
  return {
    grossMinorUnits,
    merchantNetMinorUnits,
    merchantFeeBps: MERCHANT_FEE_BPS,
    networkAssessmentBps: NETWORK_ASSESSMENT_BPS,
    interchangeBps: INTERCHANGE_BPS,
    feeMinorUnits,
  };
}

// ---- inputs / results ----

export interface AuthorizeInput {
  readonly accountId: string;
  readonly payerAddress: string;
  readonly payeeAddress: string;
  readonly payeeDid: string;
  readonly cardRef: string;
  readonly amountMinorUnits: bigint;
  readonly funding: Funding;
  readonly purpose: string;
  readonly idempotencyKey: string;
  readonly phase2Enabled?: boolean;
}

export interface CaptureInput {
  readonly authId: string;
  readonly amountMinorUnits?: bigint;
  readonly idempotencyKey: string;
}

export interface SettleInput {
  readonly authId: string;
  readonly tokenAddress: string;
  readonly idempotencyKey: string;
}

export interface RefundInput {
  readonly settlementId: string;
  readonly tokenAddress: string;
  readonly amountMinorUnits?: bigint;
  readonly idempotencyKey: string;
  readonly reason?: string;
}

export interface DisputeInput {
  readonly settlementId: string;
  readonly reasonCode: string;
  readonly openedByDid: string;
  readonly amountMinorUnits?: bigint;
  readonly evidenceCids?: readonly string[];
}

export interface AuthorizationView {
  readonly authId: string;
  readonly accountId: string;
  readonly payerAddress: string;
  readonly payeeAddress: string;
  readonly payeeDid: string;
  readonly cardRef: string;
  readonly amountMinorUnits: bigint;
  readonly capturedMinorUnits: bigint;
  readonly remainingMinorUnits: bigint;
  readonly funding: string;
  readonly purpose: string;
  readonly status: string;
  readonly idempotencyKey: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface OperationalContext {
  readonly tokenAddress?: string;
  readonly chainId?: number;
}

export interface SettlementOutcome {
  readonly settlementId: string;
  readonly authId: string;
  readonly txHash: string;
  readonly blockNumber: bigint;
  readonly amountMinorUnits: bigint;
  readonly fee: FeeBreakdown;
  readonly receipt: NexusX402Receipt;
}

export interface RefundOutcome {
  readonly refundId: string;
  readonly settlementId: string;
  readonly txHash: string;
  readonly blockNumber: bigint;
  readonly amountMinorUnits: bigint;
  readonly refundedTotalMinorUnits: bigint;
  readonly payerDelta: bigint;
  readonly payeeDelta: bigint;
  readonly conserved: boolean;
}

/**
 * Domain service over the durable store, mirroring the .kotoba cells.
 * Cell mapping:
 *   authorize.kotoba      -> authorize (VALIDATE_ONLY / VALIDATE_AND_EXECUTE)
 *   capture.kotoba        -> capture
 *   settle.kotoba         -> settle (exact captured amount once, T+0)
 *   refund.kotoba         -> refund (escrow-refund, <= settled remaining)
 *   dispute.kotoba        -> fileDispute + transitionDispute
 *   guarded_substrate     -> store.appendFacts/transactWithFacts validation
 *   substrate/usdc.kotoba -> assertDebitFunding + assertResolvablePayee
 */
export class WarifuDomain {
  private readonly store: SqliteWarifuStore;
  private readonly now: () => string;
  private readonly idGen: () => string;

  constructor(store: SqliteWarifuStore, opts?: { now?: () => string; idGen?: () => string }) {
    this.store = store;
    this.now = opts?.now ?? (() => new Date().toISOString());
    this.idGen = opts?.idGen ?? (() => randomUUID());
  }

  // ---- substrate account seeding / balance functions ----

  creditSubstrateForTest(input: { accountId: string; address: string; cardRef?: string | null; balanceMinorUnits: bigint }): void {
    assertResolvablePayee(input.address, "account address");
    const now = this.now();
    const existing = this.store.getSubstrateAccount(input.accountId);
    const reserved = existing?.reservedMinorUnits ?? 0n;
    this.store.upsertSubstrateAccount({
      accountId: input.accountId,
      address: input.address,
      cardRef: input.cardRef ?? null,
      balanceMinorUnits: input.balanceMinorUnits,
      reservedMinorUnits: reserved,
      updatedAt: now,
    });
  }

  getSubstrateBalance(accountId: string): { accountId: string; address: string; balanceMinorUnits: bigint; reservedMinorUnits: bigint; availableMinorUnits: bigint; updatedAt: string } | null {
    const row = this.store.getSubstrateAccount(accountId);
    if (!row) return null;
    return {
      accountId: row.accountId,
      address: row.address,
      balanceMinorUnits: row.balanceMinorUnits,
      reservedMinorUnits: row.reservedMinorUnits,
      availableMinorUnits: row.balanceMinorUnits - row.reservedMinorUnits,
      updatedAt: row.updatedAt,
    };
  }

  getAuthorizationState(authId: string): AuthorizationView | null {
    const row = this.store.getAuthorization(authId);
    if (!row) return null;
    return {
      authId: row.authId,
      accountId: row.accountId,
      payerAddress: row.payerAddress,
      payeeAddress: row.payeeAddress,
      payeeDid: row.payeeDid,
      cardRef: row.cardRef,
      amountMinorUnits: row.amountMinorUnits,
      capturedMinorUnits: row.capturedMinorUnits,
      remainingMinorUnits: row.amountMinorUnits - row.capturedMinorUnits,
      funding: row.funding,
      purpose: row.purpose,
      status: row.status,
      idempotencyKey: row.idempotencyKey,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  listEavtEvents(entity?: string) {
    return this.store.listEavtEvents(entity ? { entity } : undefined);
  }

  verifyEavtChain() {
    return this.store.verifyEavtChain();
  }

  reconcileNexusX402Receipt(receiptId: string): { ok: boolean; receipt: NexusX402Receipt | null; reason?: string } {
    const stored = this.store.getNexusReceipt(receiptId);
    if (!stored) {
      return { ok: false, receipt: null, reason: "nexus receipt not found: " + receiptId };
    }
    const parsed = JSON.parse(stored.payloadJson) as NexusX402Receipt & { blockNumber: string };
    const receipt: NexusX402Receipt = {
      ...parsed,
      blockNumber: BigInt(parsed.blockNumber),
    };
    if (receipt.conserved !== true) {
      return { ok: false, receipt, reason: "stored receipt is not conserved" };
    }
    if (receipt.chainId !== ANVIL_CHAIN_ID) {
      return { ok: false, receipt, reason: "stored receipt chainId is not 31337" };
    }
    return { ok: true, receipt };
  }

  // ---- authorize (authorize.kotoba mirror) ----

  validateAuthorize(input: AuthorizeInput): void {
    assertNoRawPanKeys(input as unknown as Record<string, unknown>);
    assertNoRawPan(input.cardRef);
    assertDebitFunding(input.funding);
    assertResolvablePayee(input.payeeAddress, "payee");
    assertResolvablePayee(input.payerAddress, "payer");
    assertPositiveMinorUnits(input.amountMinorUnits);
    computeZeroFeeBreakdown(input.amountMinorUnits);
    const purposeOk =
      (PHASE1_PURPOSES as readonly string[]).includes(input.purpose) ||
      (input.phase2Enabled === true && (PHASE2_GATED_PURPOSES as readonly string[]).includes(input.purpose));
    if (!purposeOk) {
      throw new InvalidPurposeError("purpose '" + input.purpose + "' not permitted (Phase-1 allow-list; Phase-2 gated)");
    }
    const account = this.store.getSubstrateAccount(input.accountId);
    if (!account) {
      throw new InsufficientFundsError("substrate account not found: " + input.accountId);
    }
    if (account.address.toLowerCase() !== input.payerAddress.toLowerCase()) {
      throw new UnresolvedPayeeError("payerAddress does not match substrate account address (UNRESOLVED_PAYEE)");
    }
    // Non-negative substrate guard: available (balance - reserved) must cover the hold.
    const available = account.balanceMinorUnits - account.reservedMinorUnits;
    if (available < 0n || available < input.amountMinorUnits) {
      throw new InsufficientFundsError(
        "insufficient debit balance: available " + available.toString() + " < hold " + input.amountMinorUnits.toString(),
      );
    }
  }

  authorize(input: AuthorizeInput): AuthorizationView {
    this.validateAuthorize(input);
    const existing = this.store.getAuthorizationByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      const view = this.getAuthorizationState(existing.authId);
      if (view) return view;
    }
    const now = this.now();
    const authId = "auth_" + this.idGen();
    const facts: EavtFact[] = [
      [authId, "warifu/kind", "auth_hold", authId],
      [authId, "warifu/card_token", input.cardRef, authId],
      [authId, "warifu/amount_usdc", typeof input.amountMinorUnits === "bigint" ? Number(input.amountMinorUnits) : input.amountMinorUnits, authId],
      [authId, "warifu/funding", input.funding, authId],
      [authId, "warifu/purpose", input.purpose, authId],
      [authId, "warifu/merchant_did", input.payeeDid, authId],
      [authId, "warifu/fee_usdc", 0, authId],
      [authId, "warifu/note", "debit balance hold", authId],
    ];
    this.store.transactWithFacts(now, authId, facts, () => {
      this.store.insertAuthorization({
        authId,
        accountId: input.accountId,
        payerAddress: input.payerAddress,
        payeeAddress: input.payeeAddress,
        payeeDid: input.payeeDid,
        cardRef: input.cardRef,
        amountMinorUnits: input.amountMinorUnits,
        capturedMinorUnits: 0n,
        funding: input.funding,
        purpose: input.purpose,
        status: "authorized",
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
        updatedAt: now,
      });
      const account = this.store.getSubstrateAccount(input.accountId);
      if (account) {
        this.store.updateSubstrateBalance(
          input.accountId,
          account.balanceMinorUnits,
          account.reservedMinorUnits + input.amountMinorUnits,
          now,
        );
      }
    });
    const view = this.getAuthorizationState(authId);
    if (!view) throw new Error("authorize: persisted authorization missing");
    return view;
  }

  // ---- capture (capture.kotoba mirror) ----

  private loadAuthorizationRow(authId: string) {
    const row = this.store.getAuthorization(authId);
    if (!row) {
      throw new AuthorizationNotFoundError("auth_hold not found / not approved: " + authId);
    }
    return row;
  }

  validateCapture(input: CaptureInput): { capturedAmount: bigint; remaining: bigint } {
    const row = this.loadAuthorizationRow(input.authId);
    assertDebitFunding(row.funding);
    const remaining = row.amountMinorUnits - row.capturedMinorUnits;
    if (remaining <= 0n) {
      throw new CaptureExceedsAuthorizedError("hold already fully captured: " + input.authId);
    }
    const capturedAmount = input.amountMinorUnits ?? remaining;
    if (capturedAmount <= 0n || capturedAmount > remaining) {
      throw new CaptureExceedsAuthorizedError(
        "capture exceeds remaining authorized amount: requested " + capturedAmount.toString() + " remaining " + remaining.toString(),
      );
    }
    return { capturedAmount, remaining };
  }

  capture(input: CaptureInput): { captureId: string; authId: string; amountMinorUnits: bigint; remainingMinorUnits: bigint; status: string } {
    const existing = this.store.getCaptureByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      const row = this.loadAuthorizationRow(existing.authId);
      return {
        captureId: existing.captureId,
        authId: existing.authId,
        amountMinorUnits: existing.amountMinorUnits,
        remainingMinorUnits: row.amountMinorUnits - row.capturedMinorUnits,
        status: row.status,
      };
    }
    const { capturedAmount } = this.validateCapture(input);
    const row = this.loadAuthorizationRow(input.authId);
    const now = this.now();
    const captureId = "cap_" + this.idGen();
    const newCaptured = row.capturedMinorUnits + capturedAmount;
    const newRemaining = row.amountMinorUnits - newCaptured;
    const facts: EavtFact[] = [
      [captureId, "warifu/kind", "capture", captureId],
      [captureId, "warifu/auth_id", input.authId, captureId],
      [captureId, "warifu/amount_usdc", Number(capturedAmount), captureId],
      [captureId, "warifu/remaining_usdc", Number(newRemaining), captureId],
      [captureId, "warifu/fee_usdc", 0, captureId],
    ];
    this.store.transactWithFacts(now, captureId, facts, () => {
      this.store.insertCapture({
        captureId,
        authId: input.authId,
        amountMinorUnits: capturedAmount,
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
      });
      this.store.updateAuthorizationCapture(input.authId, newCaptured, newRemaining === 0n ? "captured" : "partially_captured", now);
    });
    return {
      captureId,
      authId: input.authId,
      amountMinorUnits: capturedAmount,
      remainingMinorUnits: newRemaining,
      status: newRemaining === 0n ? "captured" : "partially_captured",
    };
  }

  // ---- settle (settle.kotoba + substrate/usdc.kotoba mirror) ----

  private validateSettleAmount(authId: string): { capturedAmount: bigint; row: ReturnType<WarifuDomain["loadAuthorizationRow"]> } {
    const row = this.loadAuthorizationRow(authId);
    assertDebitFunding(row.funding);
    assertResolvablePayee(row.payeeAddress, "payee");
    assertResolvablePayee(row.payerAddress, "payer");
    if (row.capturedMinorUnits <= 0n) {
      throw new CaptureExceedsAuthorizedError("nothing captured to settle for " + authId + "; capture before settle");
    }
    const already = this.store.getSettlementByAuthId(authId);
    if (already) {
      throw new DoubleSettleError("double-settle refused: authorization " + authId + " already settled as " + already.settlementId);
    }
    computeZeroFeeBreakdown(row.capturedMinorUnits);
    return { capturedAmount: row.capturedMinorUnits, row };
  }

  async settleOnChain(input: SettleInput, client: Loopback31337Client, _ctx?: OperationalContext): Promise<SettlementOutcome> {
    const existing = this.store.getSettlementByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      throw new DoubleSettleError("double-settle refused: idempotency key already settled as " + existing.settlementId);
    }
    const { capturedAmount, row } = this.validateSettleAmount(input.authId);
    await client.assertChainId31337();
    const beforePayer = await client.balanceOf(input.tokenAddress, row.payerAddress);
    const beforePayee = await client.balanceOf(input.tokenAddress, row.payeeAddress);
    if (beforePayer < capturedAmount) {
      throw new InsufficientFundsError("on-chain payer balance " + beforePayer.toString() + " < captured " + capturedAmount.toString());
    }
    const calldata = encodeTransferCalldata(row.payeeAddress, capturedAmount);
    const txHash = await client.sendTransaction({ from: row.payerAddress, to: input.tokenAddress, data: calldata });
    const receipt = await client.waitForReceipt(txHash);
    const blockNumber = BigInt(receipt.blockNumber);
    const afterPayer = await client.balanceOf(input.tokenAddress, row.payerAddress);
    const afterPayee = await client.balanceOf(input.tokenAddress, row.payeeAddress);
    const nexus = buildNexusReceipt({
      txHash,
      blockNumber,
      payer: row.payerAddress,
      payee: row.payeeAddress,
      amountMinorUnits: capturedAmount,
      beforePayer,
      beforePayee,
      afterPayer,
      afterPayee,
    });
    if (!nexus.conserved) {
      throw new Error("settlement conservation violated: payerDelta + payeeDelta must be 0 with exact captured amount moved");
    }
    const fee = computeZeroFeeBreakdown(capturedAmount);
    const now = this.now();
    const settlementId = "stl_" + this.idGen();
    const facts: EavtFact[] = [
      [settlementId, "warifu/kind", "settlement", settlementId],
      [settlementId, "warifu/auth_id", input.authId, settlementId],
      [settlementId, "warifu/amount_usdc", Number(capturedAmount), settlementId],
      [settlementId, "warifu/merchant_did", row.payeeDid, settlementId],
      [settlementId, "warifu/fee_usdc", 0, settlementId],
      [settlementId, "warifu/finality", "T+0", settlementId],
      [settlementId, "warifu/tx", txHash, settlementId],
    ];
    const finalReceipt: NexusX402Receipt = { ...nexus, settlementId, authId: input.authId };
    this.store.transactWithFacts(now, settlementId, facts, () => {
      this.store.insertSettlement({
        settlementId,
        authId: input.authId,
        payerAddress: row.payerAddress,
        payeeAddress: row.payeeAddress,
        amountMinorUnits: capturedAmount,
        refundedMinorUnits: 0n,
        funding: row.funding,
        txHash,
        blockNumber,
        chainId: ANVIL_CHAIN_ID,
        asset: "MockUSDC",
        status: "settled",
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
      });
      const account = this.store.getSubstrateAccount(row.accountId);
      if (account) {
        const released = account.reservedMinorUnits >= row.amountMinorUnits ? account.reservedMinorUnits - row.amountMinorUnits : 0n;
        const newBalance = account.balanceMinorUnits - capturedAmount;
        if (newBalance < 0n) {
          throw new InsufficientFundsError("substrate balance would go negative on settle");
        }
        this.store.updateSubstrateBalance(row.accountId, newBalance, released, now);
      }
      this.store.updateAuthorizationStatus(input.authId, "settled", now);
      this.store.insertNexusReceipt({
        receiptId: settlementId,
        settlementId,
        payloadJson: JSON.stringify({ ...finalReceipt, blockNumber: finalReceipt.blockNumber.toString() }),
        createdAt: now,
      });
    });
    return { settlementId, authId: input.authId, txHash, blockNumber, amountMinorUnits: capturedAmount, fee, receipt: finalReceipt };
  }

  /** Record-only settle for offline unit tests (no on-chain movement). */
  settleRecordOnly(input: { authId: string; txHash: string; blockNumber: bigint; idempotencyKey: string }): SettlementOutcome {
    const { capturedAmount, row } = this.validateSettleAmount(input.authId);
    const fee = computeZeroFeeBreakdown(capturedAmount);
    const now = this.now();
    const settlementId = "stl_" + this.idGen();
    const facts: EavtFact[] = [
      [settlementId, "warifu/kind", "settlement", settlementId],
      [settlementId, "warifu/auth_id", input.authId, settlementId],
      [settlementId, "warifu/amount_usdc", Number(capturedAmount), settlementId],
      [settlementId, "warifu/merchant_did", row.payeeDid, settlementId],
      [settlementId, "warifu/fee_usdc", 0, settlementId],
      [settlementId, "warifu/finality", "T+0", settlementId],
      [settlementId, "warifu/tx", input.txHash, settlementId],
    ];
    const receipt = buildNexusReceipt({
      txHash: input.txHash,
      blockNumber: input.blockNumber,
      payer: row.payerAddress,
      payee: row.payeeAddress,
      amountMinorUnits: capturedAmount,
      beforePayer: capturedAmount,
      beforePayee: 0n,
      afterPayer: 0n,
      afterPayee: capturedAmount,
      settlementId,
      authId: input.authId,
    });
    this.store.transactWithFacts(now, settlementId, facts, () => {
      this.store.insertSettlement({
        settlementId,
        authId: input.authId,
        payerAddress: row.payerAddress,
        payeeAddress: row.payeeAddress,
        amountMinorUnits: capturedAmount,
        refundedMinorUnits: 0n,
        funding: row.funding,
        txHash: input.txHash,
        blockNumber: input.blockNumber,
        chainId: ANVIL_CHAIN_ID,
        asset: "MockUSDC",
        status: "settled",
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
      });
      this.store.updateAuthorizationStatus(input.authId, "settled", now);
      this.store.insertNexusReceipt({
        receiptId: settlementId,
        settlementId,
        payloadJson: JSON.stringify({ ...receipt, blockNumber: receipt.blockNumber.toString() }),
        createdAt: now,
      });
    });
    return { settlementId, authId: input.authId, txHash: input.txHash, blockNumber: input.blockNumber, amountMinorUnits: capturedAmount, fee, receipt };
  }

  // ---- refund (refund.kotoba mirror; escrow-refund purpose only) ----

  private loadSettlementRow(settlementId: string) {
    const row = this.store.getSettlement(settlementId);
    if (!row) {
      throw new SettlementNotFoundError("settlement not found: " + settlementId);
    }
    return row;
  }

  validateRefund(settlementId: string, amountMinorUnits?: bigint): bigint {
    const row = this.loadSettlementRow(settlementId);
    assertDebitFunding(row.funding);
    const refundable = row.amountMinorUnits - row.refundedMinorUnits;
    if (refundable <= 0n) {
      throw new RefundExceedsSettledError("already fully refunded: " + settlementId);
    }
    const amount = amountMinorUnits ?? refundable;
    if (amount <= 0n || amount > refundable) {
      throw new RefundExceedsSettledError(
        "refund exceeds refundable amount: requested " + amount.toString() + " refundable " + refundable.toString(),
      );
    }
    return amount;
  }

  async refundOnChain(input: RefundInput, client: Loopback31337Client): Promise<RefundOutcome> {
    const existing = this.store.getRefundByIdempotencyKey(input.idempotencyKey);
    if (existing) {
      throw new RefundExceedsSettledError("refund idempotency key already executed as " + existing.refundId);
    }
    const amount = this.validateRefund(input.settlementId, input.amountMinorUnits);
    const row = this.loadSettlementRow(input.settlementId);
    await client.assertChainId31337();
    const beforePayer = await client.balanceOf(input.tokenAddress, row.payerAddress);
    const beforePayee = await client.balanceOf(input.tokenAddress, row.payeeAddress);
    if (beforePayee < amount) {
      throw new InsufficientFundsError("on-chain payee balance " + beforePayee.toString() + " < refund " + amount.toString());
    }
    const calldata = encodeTransferCalldata(row.payerAddress, amount);
    const txHash = await client.sendTransaction({ from: row.payeeAddress, to: input.tokenAddress, data: calldata });
    const receipt = await client.waitForReceipt(txHash);
    const blockNumber = BigInt(receipt.blockNumber);
    const afterPayer = await client.balanceOf(input.tokenAddress, row.payerAddress);
    const afterPayee = await client.balanceOf(input.tokenAddress, row.payeeAddress);
    const payerDelta = afterPayer - beforePayer;
    const payeeDelta = afterPayee - beforePayee;
    const conserved = payerDelta + payeeDelta === 0n && payerDelta === amount && payeeDelta === -amount;
    if (!conserved) {
      throw new Error("refund conservation violated: payerDelta + payeeDelta must be 0");
    }
    const now = this.now();
    const refundId = "ref_" + this.idGen();
    const newRefunded = row.refundedMinorUnits + amount;
    const facts: EavtFact[] = [
      [refundId, "warifu/kind", "refund", refundId],
      [refundId, "warifu/settlement_id", input.settlementId, refundId],
      [refundId, "warifu/amount_usdc", Number(amount), refundId],
      [refundId, "warifu/purpose", REFUND_PURPOSE, refundId],
      [refundId, "warifu/fee_usdc", 0, refundId],
      [refundId, "warifu/tx", txHash, refundId],
    ];
    this.store.transactWithFacts(now, refundId, facts, () => {
      this.store.insertRefund({
        refundId,
        settlementId: input.settlementId,
        authId: row.authId,
        fromAddress: row.payeeAddress,
        toAddress: row.payerAddress,
        amountMinorUnits: amount,
        txHash,
        blockNumber,
        chainId: ANVIL_CHAIN_ID,
        status: "refunded",
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
      });
      this.store.updateSettlementRefunded(input.settlementId, newRefunded, newRefunded === row.amountMinorUnits ? "refunded" : "partially_refunded");
    });
    return {
      refundId,
      settlementId: input.settlementId,
      txHash,
      blockNumber,
      amountMinorUnits: amount,
      refundedTotalMinorUnits: newRefunded,
      payerDelta,
      payeeDelta,
      conserved,
    };
  }

  // ---- dispute (dispute.kotoba mirror) ----

  fileDispute(input: DisputeInput): { disputeId: string; settlementId: string; status: string; amountMinorUnits: bigint } {
    if (!(DISPUTE_REASON_CODES as readonly string[]).includes(input.reasonCode)) {
      throw new InvalidPurposeError("invalid reason_code '" + input.reasonCode + "'");
    }
    const settlement = this.loadSettlementRow(input.settlementId);
    const amount = input.amountMinorUnits ?? settlement.amountMinorUnits;
    if (amount <= 0n || amount > settlement.amountMinorUnits) {
      throw new RefundExceedsSettledError("dispute amount exceeds settled amount");
    }
    const now = this.now();
    const disputeId = "dsp_" + this.idGen();
    const evidenceCids = input.evidenceCids ?? [];
    const facts: EavtFact[] = [
      [disputeId, "warifu/kind", "dispute", disputeId],
      [disputeId, "warifu/settlement_id", input.settlementId, disputeId],
      [disputeId, "warifu/reason_code", input.reasonCode, disputeId],
      [disputeId, "warifu/opened_by", input.openedByDid, disputeId],
      [disputeId, "warifu/amount_usdc", Number(amount), disputeId],
      [disputeId, "warifu/status", "open", disputeId],
      ...evidenceCids.map((cid): EavtFact => [disputeId, "warifu/evidence_cid", cid, disputeId]),
    ];
    this.store.transactWithFacts(now, disputeId, facts, () => {
      this.store.insertDispute({
        disputeId,
        settlementId: input.settlementId,
        authId: settlement.authId,
        reasonCode: input.reasonCode,
        openedByDid: input.openedByDid,
        amountMinorUnits: amount,
        evidenceCids,
        status: "open",
        createdAt: now,
        updatedAt: now,
      });
    });
    return { disputeId, settlementId: input.settlementId, status: "open", amountMinorUnits: amount };
  }

  transitionDispute(disputeId: string, nextStatus: string): { disputeId: string; status: string } {
    const current = this.store.getDispute(disputeId);
    if (!current) {
      throw new SettlementNotFoundError("dispute not found: " + disputeId);
    }
    const allowed = DISPUTE_TRANSITIONS[current.status] ?? [];
    if (!(allowed as readonly string[]).includes(nextStatus)) {
      throw new InvalidDisputeTransitionError("dispute transition " + current.status + " -> " + nextStatus + " refused");
    }
    const now = this.now();
    const facts: EavtFact[] = [[disputeId, "warifu/status", nextStatus, disputeId]];
    this.store.transactWithFacts(now, disputeId, facts, () => {
      this.store.updateDisputeStatus(disputeId, nextStatus, now);
    });
    return { disputeId, status: nextStatus };
  }

  getDisputeState(disputeId: string) {
    return this.store.getDispute(disputeId);
  }

  // ---- EIP-3009 payload builder (nexus-x402 v2 relay compatibility) ----

  buildEip3009TransferWithAuthorization(auth: Eip3009Authorization): string {
    return buildTransferWithAuthorizationCalldata(auth);
  }

  /** Mint helper for rehearsal seeding (MockUSDC.mint). */
 mintCalldata(to: string, amountMinorUnits: bigint): string {
    assertResolvablePayee(to, "mint recipient");
    assertPositiveMinorUnits(amountMinorUnits);
    return encodeMintCalldata(to, amountMinorUnits);
  }
}
