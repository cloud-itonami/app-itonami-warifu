// Base Mainnet (8453) / x402 USDC readiness layer (AWAI-4638).
//
// Readiness preparation only. This module never broadcasts a transaction,
// never holds a private key (ADR-0093), and keeps live mainnet settlement
// fail-closed behind BASE_MAINNET_LIVE_ENABLED=false by default.
// Verification is keyless: it parses an eth_getTransactionReceipt payload
// for the canonical Base USDC Transfer log and rejects replays through a
// durable SQLite guard. Settlement broadcast stays with the nexus-x402
// facilitator / operator; warifu verifies receipts, it does not settle.

import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  BASE_MAINNET_CHAIN_ID,
  isValidEthereumAddress,
  isZeroAddress,
} from "./usdc-rail-adapter.mts";

export { BASE_MAINNET_CHAIN_ID };

export const BASE_MAINNET_CHAIN_ID_HEX = "0x2105" as const;
export const USDC_BASE_MAINNET = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" as const;
export const USDC_BASE_MAINNET_SYMBOL = "USDC" as const;
export const USDC_BASE_MAINNET_NAME = "USD Coin" as const;
export const USDC_BASE_MAINNET_DECIMALS = 6 as const;
// keccak256("Transfer(address,address,uint256)")
export const TRANSFER_EVENT_TOPIC =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as const;
export const BASE_RPC_URL_DEFAULT = "https://mainnet.base.org" as const;
export const NEXUS_X402_BASE_URL = "https://x402.nexus" as const;
export const BASE_MAINNET_OWNER_MINIMAL_ACTION =
  "Owner minimal step: register the dedicated low-cap Base treasury public address in the host keystore (ADR-0093, public address and key reference only, no private key in any repo), approve the per-transaction and daily spend caps, and record the Track 5 legal check (AWAI-4639); only then set BASE_MAINNET_LIVE_ENABLED=true.";

// EIP-3009 domain metadata for canonical Base USDC. Event signature
// strings are pinned for documentation/tooling; topic hashes are derived
// by consumers from these signatures rather than duplicated here.
export interface Eip3009Domain {
  readonly name: string;
  readonly version: string;
  readonly chainId: number;
  readonly verifyingContract: string;
}
export const EIP3009_DOMAIN_BASE_MAINNET: Eip3009Domain = {
  name: USDC_BASE_MAINNET_NAME,
  version: "2",
  chainId: BASE_MAINNET_CHAIN_ID,
  verifyingContract: USDC_BASE_MAINNET,
};
export const EIP3009_TRANSFER_WITH_AUTH_EVENT =
  "TransferWithAuthorization(address,address,address,uint256,uint256,uint256,bytes32)" as const;
export const EIP3009_RECEIVE_WITH_AUTH_EVENT =
  "ReceiveWithAuthorization(address,address,address,uint256,uint256,uint256,bytes32)" as const;
export const EIP3009_AUTHORIZATION_USED_EVENT = "AuthorizationUsed(address,bytes32)" as const;

function sameAddress(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

export function addressFromTopic(topic: string): string {
  const bare = topic.replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(bare)) throw new Error("topic is not a 32-byte word: " + topic);
  return "0x" + bare.slice(-40);
}

export function parseHexQuantity(value: string | number | bigint): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") return BigInt(value);
  return BigInt(value);
}

export function decodeAbiString(hexData: string): string {
  const bare = hexData.replace(/^0x/i, "");
  if (bare.length < 128) throw new Error("ABI string payload too short");
  const offset = Number(BigInt("0x" + bare.slice(0, 64))) * 2;
  const len = Number(BigInt("0x" + bare.slice(offset, offset + 64)));
  const bytes = Buffer.from(bare.slice(offset + 64, offset + 64 + len * 2), "hex");
  return bytes.toString("utf8");
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const keys = Object.keys(value as Record<string, unknown>).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify((value as Record<string, unknown>)[k])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

export function sha256OfStableJson(value: unknown): string {
  return createHash("sha256").update(stableStringify(value)).digest("hex");
}

// ---- replay guard (node:sqlite, WAL) ----

export interface ReplayGuardRecord {
  readonly txHash: string;
  readonly payer: string;
  readonly payee: string;
  readonly amountMinorUnits: bigint;
  readonly blockNumber: bigint;
  readonly recordedAt?: string;
}

export class BaseUsdcReplayGuard {
  readonly dbPath: string;
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;");
    this.db.exec(
      "CREATE TABLE IF NOT EXISTS replay_guard (" +
        "tx_hash TEXT PRIMARY KEY, payer TEXT NOT NULL, payee TEXT NOT NULL, " +
        "amount_minor_units TEXT NOT NULL, block_number INTEGER NOT NULL, recorded_at TEXT NOT NULL)",
    );
  }

  has(txHash: string): boolean {
    const row = this.db.prepare("SELECT tx_hash FROM replay_guard WHERE tx_hash = ?").get(txHash.toLowerCase()) as { tx_hash: string } | undefined;
    return row !== undefined;
  }

  record(entry: ReplayGuardRecord): void {
    this.db
      .prepare(
        "INSERT INTO replay_guard (tx_hash, payer, payee, amount_minor_units, block_number, recorded_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        entry.txHash.toLowerCase(),
        entry.payer.toLowerCase(),
        entry.payee.toLowerCase(),
        entry.amountMinorUnits.toString(),
        Number(entry.blockNumber),
        entry.recordedAt ?? new Date().toISOString(),
      );
  }

  dailySpendMinorUnits(sinceIso: string): bigint {
    const rows = this.db
      .prepare("SELECT amount_minor_units FROM replay_guard WHERE recorded_at >= ?")
      .all(sinceIso) as Array<{ amount_minor_units: string }>;
    let total = 0n;
    for (const r of rows) total += BigInt(r.amount_minor_units);
    return total;
  }

  count(): number {
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM replay_guard").get() as { n: number };
    return Number(row.n);
  }

  close(): void {
    this.db.close();
  }
}

// ---- keyless receipt verification ----

export interface EthLogLike {
  readonly address: string;
  readonly topics?: readonly string[];
  readonly data?: string;
}

export interface EthReceiptLike {
  readonly transactionHash?: string;
  readonly txHash?: string;
  readonly status?: string;
  readonly blockNumber?: string | number | bigint;
  readonly logs?: readonly EthLogLike[];
}

export type BaseUsdcVerifyFailureCode =
  | "INVALID_ADDRESS"
  | "INVALID_TX_HASH"
  | "TX_REVERTED"
  | "MISSING_TRANSFER_LOG"
  | "WRONG_TOKEN_CONTRACT"
  | "PAYER_MISMATCH"
  | "WRONG_PAYEE"
  | "SELLER_NOT_ALLOWLISTED"
  | "INSUFFICIENT_AMOUNT"
  | "INSUFFICIENT_CONFIRMATIONS"
  | "REPLAYED_TX_HASH";

export type BaseUsdcVerifyResult =
  | {
      readonly ok: true;
      readonly txHash: string;
      readonly payer: string;
      readonly payee: string;
      readonly amountMinorUnits: bigint;
      readonly blockNumber: bigint;
      readonly confirmations: bigint;
      readonly tokenAddress: string;
    }
  | { readonly ok: false; readonly code: BaseUsdcVerifyFailureCode; readonly reason: string };

export interface VerifyBaseUsdcReceiptInput {
  readonly receipt: EthReceiptLike;
  readonly currentBlockNumber: string | number | bigint;
  readonly payer: string;
  readonly payee: string;
  readonly minAmountMinorUnits: bigint;
  readonly minConfirmations: number;
  readonly sellerAllowlist: readonly string[];
  readonly replayGuard?: BaseUsdcReplayGuard;
  readonly tokenAddress?: string;
}

function fail(code: BaseUsdcVerifyFailureCode, reason: string): BaseUsdcVerifyResult {
  return { ok: false, code, reason };
}

export function verifyBaseUsdcReceipt(input: VerifyBaseUsdcReceiptInput): BaseUsdcVerifyResult {
  const token = input.tokenAddress ?? USDC_BASE_MAINNET;
  if (!isValidEthereumAddress(token) || isZeroAddress(token)) {
    return fail("WRONG_TOKEN_CONTRACT", "token address is not a valid non-zero address: " + token);
  }
  if (!isValidEthereumAddress(input.payer) || isZeroAddress(input.payer)) {
    return fail("INVALID_ADDRESS", "payer is not a valid non-zero address: " + String(input.payer));
  }
  if (!isValidEthereumAddress(input.payee) || isZeroAddress(input.payee)) {
    return fail("INVALID_ADDRESS", "payee is not a valid non-zero address: " + String(input.payee));
  }
  const txHash = input.receipt.transactionHash ?? input.receipt.txHash ?? "";
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
    return fail("INVALID_TX_HASH", "receipt transaction hash must be a 32-byte hex hash");
  }
  if (input.receipt.status !== "0x1") {
    return fail("TX_REVERTED", "receipt status is not 0x1: " + String(input.receipt.status));
  }
  const logs = input.receipt.logs ?? [];
  const transferLog = logs.find((l) => (l.topics?.[0] ?? "").toLowerCase() === TRANSFER_EVENT_TOPIC);
  if (!transferLog) {
    return fail("MISSING_TRANSFER_LOG", "no ERC-20 Transfer log in receipt");
  }
  if (!sameAddress(transferLog.address, token)) {
    return fail(
      "WRONG_TOKEN_CONTRACT",
      "Transfer log emitted by " + transferLog.address + ", expected canonical Base USDC " + USDC_BASE_MAINNET,
    );
  }
  const topics = transferLog.topics ?? [];
  if (topics.length < 3 || !transferLog.data) {
    return fail("MISSING_TRANSFER_LOG", "Transfer log is missing indexed topics or data");
  }
  const from = addressFromTopic(topics[1] as string);
  const to = addressFromTopic(topics[2] as string);
  const value = parseHexQuantity(transferLog.data);
  if (!sameAddress(from, input.payer)) {
    return fail("PAYER_MISMATCH", "Transfer from " + from + " != expected payer " + input.payer);
  }
  if (!sameAddress(to, input.payee)) {
    return fail("WRONG_PAYEE", "Transfer to " + to + " != expected payee " + input.payee);
  }
  if (!input.sellerAllowlist.some((s) => sameAddress(s, input.payee))) {
    return fail("SELLER_NOT_ALLOWLISTED", "payee " + input.payee + " is not in the seller allowlist");
  }
  if (value < input.minAmountMinorUnits) {
    return fail(
      "INSUFFICIENT_AMOUNT",
      "Transfer value " + value.toString() + " < minimum " + input.minAmountMinorUnits.toString(),
    );
  }
  const blockNumber = parseHexQuantity(input.receipt.blockNumber ?? "0x0");
  const current = parseHexQuantity(input.currentBlockNumber);
  const confirmations = current >= blockNumber ? current - blockNumber + 1n : 0n;
  if (confirmations < BigInt(input.minConfirmations)) {
    return fail(
      "INSUFFICIENT_CONFIRMATIONS",
      "confirmations " + confirmations.toString() + " < required " + String(input.minConfirmations),
    );
  }
  if (input.replayGuard?.has(txHash)) {
    return fail("REPLAYED_TX_HASH", "transaction hash already recorded in replay guard: " + txHash);
  }
  input.replayGuard?.record({
    txHash,
    payer: from,
    payee: to,
    amountMinorUnits: value,
    blockNumber,
  });
  return {
    ok: true,
    txHash: txHash.toLowerCase(),
    payer: from,
    payee: to,
    amountMinorUnits: value,
    blockNumber,
    confirmations,
    tokenAddress: token,
  };
}

// ---- live gate (fail-closed) ----

export interface BaseMainnetGateInput {
  readonly liveEnabled?: boolean;
  readonly keystoreRef?: string;
  readonly treasuryPublicAddress?: string;
  readonly ownerApprovalDigest?: string;
  readonly legalCheckRef?: string;
  readonly sellerAllowlist?: readonly string[];
  readonly maxPerTxMinorUnits?: bigint;
  readonly amountMinorUnits?: bigint;
  readonly dailySpentMinorUnits?: bigint;
  readonly dailyCapMinorUnits?: bigint;
  readonly circuitBreakerTripped?: boolean;
}

export interface BaseMainnetGateResult {
  readonly readyForLive: boolean;
  readonly blockingReasons: readonly string[];
  readonly requiresOwner: true;
  readonly ownerMinimalAction: string;
}

const KEYSTORE_REF_RE = /^[A-Za-z0-9][A-Za-z0-9_:./-]{7,127}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;

export function evaluateBaseMainnetGate(input: BaseMainnetGateInput = {}): BaseMainnetGateResult {
  const reasons: string[] = [];
  if (input.liveEnabled !== true) reasons.push("BASE_MAINNET_LIVE_ENABLED=false (default fail-closed)");
  if (!input.keystoreRef || !KEYSTORE_REF_RE.test(input.keystoreRef)) {
    reasons.push("missing or malformed host keystore reference (ADR-0093: reference and fingerprint only, never a key)");
  }
  if (!input.treasuryPublicAddress || !isValidEthereumAddress(input.treasuryPublicAddress) || isZeroAddress(input.treasuryPublicAddress)) {
    reasons.push("dedicated Base treasury public address missing, invalid, or zero");
  }
  if (!input.ownerApprovalDigest || !SHA256_RE.test(input.ownerApprovalDigest)) {
    reasons.push("owner approval digest missing or not a sha256 hex digest");
  }
  if (!input.legalCheckRef) {
    reasons.push("legal check record missing (Track 5 / AWAI-4639)");
  }
  if (!input.sellerAllowlist || input.sellerAllowlist.length === 0) {
    reasons.push("seller allowlist is empty");
  } else if (input.sellerAllowlist.some((s) => !isValidEthereumAddress(s) || isZeroAddress(s))) {
    reasons.push("seller allowlist contains an invalid or zero address");
  }
  if (input.maxPerTxMinorUnits === undefined || input.maxPerTxMinorUnits <= 0n) {
    reasons.push("per-transaction spend cap missing or non-positive");
  }
  if (input.amountMinorUnits !== undefined && input.maxPerTxMinorUnits !== undefined && input.amountMinorUnits > input.maxPerTxMinorUnits) {
    reasons.push("amount exceeds per-transaction spend cap");
  }
  if (input.dailyCapMinorUnits === undefined || input.dailyCapMinorUnits <= 0n) {
    reasons.push("daily rolling spend cap missing or non-positive");
  }
  if (
    input.dailySpentMinorUnits !== undefined &&
    input.amountMinorUnits !== undefined &&
    input.dailyCapMinorUnits !== undefined &&
    input.dailySpentMinorUnits + input.amountMinorUnits > input.dailyCapMinorUnits
  ) {
    reasons.push("amount would exceed daily rolling spend cap");
  }
  if (input.circuitBreakerTripped === true) reasons.push("circuit breaker tripped");
  return {
    readyForLive: reasons.length === 0,
    blockingReasons: reasons,
    requiresOwner: true,
    ownerMinimalAction: BASE_MAINNET_OWNER_MINIMAL_ACTION,
  };
}

export class BaseMainnetGateNotReadyError extends Error {
  readonly code = "BASE_MAINNET_GATE_NOT_READY" as const;
  readonly requiresOwner = true as const;
  readonly blockingReasons: readonly string[];
  constructor(result: BaseMainnetGateResult) {
    super("Base mainnet live gate not ready (requiresOwner): " + result.blockingReasons.join("; "));
    this.name = "BaseMainnetGateNotReadyError";
    this.blockingReasons = result.blockingReasons;
  }
}

export function assertBaseMainnetGateReady(input: BaseMainnetGateInput): BaseMainnetGateResult {
  const result = evaluateBaseMainnetGate(input);
  if (!result.readyForLive) throw new BaseMainnetGateNotReadyError(result);
  return result;
}

// ---- nexus-x402 v2 adapter (verify is read-only; settle is never called) ----

export interface NexusVerifyRequest {
  readonly payment: unknown;
  readonly requirements: unknown;
}

export function buildNexusVerifyRequest(input: { payment: unknown; requirements: unknown }): NexusVerifyRequest {
  if (input.payment === null || typeof input.payment !== "object") throw new Error("nexus payment payload must be an object");
  if (input.requirements === null || typeof input.requirements !== "object") throw new Error("nexus requirements payload must be an object");
  return { payment: input.payment, requirements: input.requirements };
}

export interface ParsedNexusSettlement {
  readonly isValid: boolean;
  readonly payer?: string;
  readonly invalidReason?: string;
  readonly authorized?: boolean;
  readonly settled: boolean;
  readonly txHash?: string;
  readonly network?: string;
}

export function parseNexusSettlementResponse(payload: unknown): ParsedNexusSettlement {
  if (payload === null || typeof payload !== "object") throw new Error("nexus response must be a JSON object");
  const m = payload as Record<string, unknown>;
  const settlement = (m.settlement ?? null) as Record<string, unknown> | null;
  const txHash =
    (typeof settlement?.transaction === "string" ? settlement.transaction : undefined) ??
    (typeof m.transaction === "string" ? m.transaction : undefined) ??
    (typeof settlement?.txHash === "string" ? settlement.txHash : undefined);
  return {
    isValid: m.isValid === true,
    payer: typeof m.payer === "string" ? m.payer : typeof settlement?.payer === "string" ? settlement.payer : undefined,
    invalidReason: typeof m.invalidReason === "string" ? m.invalidReason : undefined,
    authorized: typeof m.authorized === "boolean" ? m.authorized : undefined,
    settled: settlement?.success === true,
    txHash,
    network: typeof settlement?.network === "string" ? settlement.network : undefined,
  };
}

export type FetchFn = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

export interface VerifyPaymentEndToEndInput {
  readonly gate: BaseMainnetGateInput;
  readonly payment: unknown;
  readonly requirements: unknown;
  readonly receipt?: EthReceiptLike;
  readonly txHash?: string;
  readonly currentBlockNumber?: string | number | bigint;
  readonly expectedPayer: string;
  readonly expectedPayee: string;
  readonly minAmountMinorUnits: bigint;
  readonly minConfirmations: number;
  readonly sellerAllowlist: readonly string[];
  readonly replayGuard?: BaseUsdcReplayGuard;
  readonly nexusBaseUrl?: string;
  readonly rpcUrl?: string;
  readonly fetchFn?: FetchFn;
}

export interface VerifyPaymentEndToEndResult {
  readonly ok: boolean;
  readonly mode: "dry-run" | "live-readonly";
  readonly gate: BaseMainnetGateResult;
  readonly nexus?: ParsedNexusSettlement;
  readonly receiptVerification?: BaseUsdcVerifyResult;
  readonly reason?: string;
}

async function rpcCall(fetchFn: FetchFn, rpcUrl: string, method: string, params: unknown[]): Promise<unknown> {
  const res = await fetchFn(rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  if (!res.ok) throw new Error("JSON-RPC HTTP " + res.status + " for " + method);
  const payload = (await res.json()) as { result?: unknown; error?: { message?: string } };
  if (payload.error) throw new Error("JSON-RPC error for " + method + ": " + String(payload.error.message ?? "unknown"));
  return payload.result;
}

// Read-only end-to-end verification. POSTs only to nexus /verify (advisory,
// authorises nothing) and reads the chain receipt over public RPC. It never
// POSTs to /settle and never broadcasts, in either mode; settlement stays
// with the facilitator/operator key custody boundary.
export async function verifyPaymentEndToEnd(input: VerifyPaymentEndToEndInput): Promise<VerifyPaymentEndToEndResult> {
  const gate = evaluateBaseMainnetGate(input.gate);
  const mode = gate.readyForLive ? "live-readonly" : "dry-run";
  const fetchFn: FetchFn =
    input.fetchFn ??
    (async (url, init) => {
      const res = await fetch(url, init);
      return { ok: res.ok, status: res.status, json: () => res.json() as Promise<unknown> };
    });
  const base = (input.nexusBaseUrl ?? NEXUS_X402_BASE_URL).replace(/\/$/, "");
  let nexus: ParsedNexusSettlement;
  try {
    const req = buildNexusVerifyRequest({ payment: input.payment, requirements: input.requirements });
    const res = await fetchFn(base + "/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
    });
    nexus = parseNexusSettlementResponse(await res.json());
  } catch (err) {
    return { ok: false, mode, gate, reason: "nexus verify failed: " + (err instanceof Error ? err.message : String(err)) };
  }
  let receipt = input.receipt;
  const txHash = input.txHash ?? nexus.txHash;
  if (!receipt && txHash) {
    try {
      const rpcUrl = input.rpcUrl ?? BASE_RPC_URL_DEFAULT;
      receipt = (await rpcCall(fetchFn, rpcUrl, "eth_getTransactionReceipt", [txHash])) as EthReceiptLike | null ?? undefined;
    } catch (err) {
      return { ok: false, mode, gate, nexus, reason: "receipt read failed: " + (err instanceof Error ? err.message : String(err)) };
    }
  }
  if (!receipt) {
    return { ok: false, mode, gate, nexus, reason: "no transaction hash available for keyless receipt verification" };
  }
  let currentBlockNumber = input.currentBlockNumber;
  if (currentBlockNumber === undefined) {
    try {
      currentBlockNumber = (await rpcCall(fetchFn, input.rpcUrl ?? BASE_RPC_URL_DEFAULT, "eth_blockNumber", [])) as string;
    } catch (err) {
      return { ok: false, mode, gate, nexus, reason: "block number read failed: " + (err instanceof Error ? err.message : String(err)) };
    }
  }
  const receiptVerification = verifyBaseUsdcReceipt({
    receipt,
    currentBlockNumber,
    payer: input.expectedPayer,
    payee: input.expectedPayee,
    minAmountMinorUnits: input.minAmountMinorUnits,
    minConfirmations: input.minConfirmations,
    sellerAllowlist: input.sellerAllowlist,
    replayGuard: input.replayGuard,
  });
  return { ok: nexus.isValid && receiptVerification.ok, mode, gate, nexus, receiptVerification };
}

// ---- live read-only preflight probe (no writes, no secrets) ----

export interface BasePreflightSnapshot {
  readonly observedAt: string;
  readonly rpc: string;
  readonly chainIdHex: string;
  readonly chainId: number;
  readonly blockNumberHex: string;
  readonly blockNumber: number;
  readonly usdc: { readonly symbol: string; readonly name: string; readonly decimals: number; readonly address: string };
  readonly nexusHealth: { readonly status: number; readonly body: unknown };
  readonly nexusWellKnown: { readonly status: number; readonly body: unknown };
  readonly sha256: string;
}

export async function probeBaseMainnetReadonly(opts: { rpcUrl?: string; nexusBaseUrl?: string; fetchFn?: FetchFn } = {}): Promise<BasePreflightSnapshot> {
  const rpcUrl = opts.rpcUrl ?? BASE_RPC_URL_DEFAULT;
  const base = (opts.nexusBaseUrl ?? NEXUS_X402_BASE_URL).replace(/\/$/, "");
  const fetchFn: FetchFn =
    opts.fetchFn ??
    (async (url, init) => {
      const res = await fetch(url, init);
      return { ok: res.ok, status: res.status, json: () => res.json() as Promise<unknown> };
    });
  const chainIdHex = (await rpcCall(fetchFn, rpcUrl, "eth_chainId", [])) as string;
  const blockNumberHex = (await rpcCall(fetchFn, rpcUrl, "eth_blockNumber", [])) as string;
  const call = async (selector: string): Promise<string> =>
    (await rpcCall(fetchFn, rpcUrl, "eth_call", [{ to: USDC_BASE_MAINNET, data: selector }, "latest"])) as string;
  const symbol = decodeAbiString(await call("0x95d89b41"));
  const name = decodeAbiString(await call("0x06fdde03"));
  const decimals = Number(parseHexQuantity(await call("0x313ce567")));
  const healthRes = await fetchFn(base + "/health", { method: "GET", headers: { accept: "application/json" } });
  const healthBody = await healthRes.json();
  const wkRes = await fetchFn(base + "/.well-known/x402", { method: "GET", headers: { accept: "application/json" } });
  const wkBody = await wkRes.json();
  const core = {
    observedAt: new Date().toISOString(),
    rpc: rpcUrl,
    chainIdHex,
    chainId: Number(parseHexQuantity(chainIdHex)),
    blockNumberHex,
    blockNumber: Number(parseHexQuantity(blockNumberHex)),
    usdc: { symbol, name, decimals, address: USDC_BASE_MAINNET },
    nexusHealth: { status: healthRes.status, body: healthBody },
    nexusWellKnown: { status: wkRes.status, body: wkBody },
  };
  return { ...core, sha256: sha256OfStableJson(core) };
}

export function assertPreflightSnapshotOk(snap: BasePreflightSnapshot): void {
  const problems: string[] = [];
  if (snap.chainIdHex !== BASE_MAINNET_CHAIN_ID_HEX || snap.chainId !== BASE_MAINNET_CHAIN_ID) problems.push("chainId is not Base mainnet 8453 (0x2105)");
  if (snap.usdc.address !== USDC_BASE_MAINNET) problems.push("USDC address is not the canonical Base pin");
  if (snap.usdc.symbol !== USDC_BASE_MAINNET_SYMBOL) problems.push("symbol() != USDC");
  if (snap.usdc.name !== USDC_BASE_MAINNET_NAME) problems.push("name() != USD Coin");
  if (snap.usdc.decimals !== USDC_BASE_MAINNET_DECIMALS) problems.push("decimals() != 6");
  const health = snap.nexusHealth.body as { ok?: unknown } | null;
  if (snap.nexusHealth.status !== 200 || health?.ok !== true) problems.push("nexus /health is not ok");
  const wk = snap.nexusWellKnown.body as { asset?: { address?: string; network?: string } } | null;
  if (snap.nexusWellKnown.status !== 200) problems.push("nexus /.well-known/x402 is not 200");
  if (wk?.asset?.address !== USDC_BASE_MAINNET || wk?.asset?.network !== "base") problems.push("nexus well-known asset is not canonical Base USDC");
  if (problems.length > 0) throw new Error("preflight failed: " + problems.join("; "));
}
