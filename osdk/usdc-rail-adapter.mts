// Real on-chain USDC settlement rail adapter (rehearsal-grade).
//
// Pure TypeScript ABI encoding with zero heavy dependencies. Selectors are
// the canonical ERC-20 / EIP-3009 function selectors, verified against live
// Anvil execution (see anvil-rehearsal.test.mts).
//
// FAIL-CLOSED BOUNDARIES (autonomous-org-policy evaluateFundingRehearsal):
// - Only loopback Anvil chain 31337 may settle rehearsal value. Any other
//   chainId (including Base Mainnet 8453) throws BaseMainnetGateError with
//   requiresOwner=true and gate BASE-MAINNET-REAL-MONEY-KEY-CUSTODY.
// - Non-loopback RPC URLs are refused unless the caller explicitly passes
//   allowNonLoopbackForTest on a chainId-31337 config; production callers
//   never set it. Port 8788 is never touched (reserved Yataverse port).
// - No private key is ever held, logged, or persisted here (ADR-0093).
//   eth_sendTransaction targets unlocked Anvil dev accounts queried live
//   via eth_accounts; the caller supplies only {from} addresses.

export const ANVIL_CHAIN_ID = 31337 as const;
export const BASE_MAINNET_CHAIN_ID = 8453 as const;
export const RESERVED_PORT = 8788 as const;

export const ERC20_SELECTORS = {
  balanceOf: "0x70a08231",
  transfer: "0xa9059cbb",
  decimals: "0x313ce567",
  mint: "0x40c10f19",
} as const;

// EIP-3009 transferWithAuthorization(address,address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)
export const EIP3009_TRANSFER_WITH_AUTHORIZATION_SELECTOR = "0xe3ee802d" as const;

export const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as const;

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

export function isValidEthereumAddress(value: unknown): value is string {
  return typeof value === "string" && ADDRESS_RE.test(value);
}

export function isZeroAddress(value: string): boolean {
  return value.toLowerCase() === ZERO_ADDRESS;
}

/** True only for 127.0.0.0/8, ::1, and localhost hostnames. */
export function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === "localhost" || h === "::1" || h === "[::1]") return true;
  const parts = h.split(".");
  if (parts.length !== 4) return false;
  if (parts[0] !== "127") return false;
  return parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) <= 255);
}

export class UnresolvedPayeeError extends Error {
  readonly code = "UNRESOLVED_PAYEE" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "UnresolvedPayeeError";
  }
}

export class CreditFundingUnsupportedError extends Error {
  readonly code = "CREDIT_FUNDING_UNSUPPORTED" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "CreditFundingUnsupportedError";
  }
}

export class BaseMainnetGateError extends Error {
  readonly code = "BASE_MAINNET_REAL_MONEY" as const;
  readonly gate = "BASE-MAINNET-REAL-MONEY-KEY-CUSTODY" as const;
  readonly requiresOwner = true as const;
  readonly chainId: number;
  constructor(chainId: number, message?: string) {
    super(message ?? ("chainId " + chainId + " refused fail-closed: real-money / key-custody settlement requires owner (gate BASE-MAINNET-REAL-MONEY-KEY-CUSTODY)"));
    this.name = "BaseMainnetGateError";
    this.chainId = chainId;
  }
}

export class NonLoopbackRpcError extends Error {
  readonly code = "NON_LOOPBACK_RPC_REFUSED" as const;
  readonly requiresOwner = true as const;
  constructor(message: string) {
    super(message);
    this.name = "NonLoopbackRpcError";
  }
}

export class InvalidAmountError extends Error {
  readonly code = "INVALID_AMOUNT" as const;
  readonly requiresOwner = false as const;
  constructor(message: string) {
    super(message);
    this.name = "InvalidAmountError";
  }
}

export interface RailConfig {
  readonly rpcUrl: string;
  readonly chainId: number;
  /** Test-only escape hatch for unit tests with a non-loopback URL string. Never set in production. */
  readonly allowNonLoopbackForTest?: boolean;
}

/**
 * Validate a rail config fail-closed. Throws BaseMainnetGateError for any
 * chainId !== 31337 and NonLoopbackRpcError for non-loopback URLs.
 */
export function assertRehearsalRailConfig(config: RailConfig): void {
  if (config.chainId !== ANVIL_CHAIN_ID) {
    throw new BaseMainnetGateError(config.chainId);
  }
  let url: URL;
  try {
    url = new URL(config.rpcUrl);
  } catch {
    throw new NonLoopbackRpcError("RPC URL is not a valid URL: " + config.rpcUrl);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new NonLoopbackRpcError("RPC URL must be http(s): " + config.rpcUrl);
  }
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  if (port === RESERVED_PORT) {
    throw new NonLoopbackRpcError("RPC port 8788 is reserved and must never be used (Yataverse)");
  }
  if (!isLoopbackHost(url.hostname) && !config.allowNonLoopbackForTest) {
    throw new NonLoopbackRpcError(
      "Non-loopback RPC refused for chainId 31337 rehearsal: " + url.hostname + ". Only 127.0.0.1 / ::1 allowed.",
    );
  }
}

// ---- ABI encoding (pure, zero deps) ----

export function encodeAddressWord(address: string): string {
  if (!isValidEthereumAddress(address)) {
    throw new UnresolvedPayeeError("Invalid Ethereum address (UNRESOLVED_PAYEE): " + String(address));
  }
  if (isZeroAddress(address)) {
    throw new UnresolvedPayeeError("Zero address is not a resolvable payee (UNRESOLVED_PAYEE)");
  }
  return address.slice(2).toLowerCase().padStart(64, "0");
}

function encodeAddressWordUnchecked(address: string): string {
  return address.replace(/^0x/i, "").toLowerCase().padStart(64, "0");
}

export function encodeUint256Word(value: bigint): string {
  if (value < 0n) {
    throw new InvalidAmountError("uint256 cannot be negative: " + value.toString());
  }
  const hex = value.toString(16);
  if (hex.length > 64) {
    throw new InvalidAmountError("uint256 overflow: " + value.toString());
  }
  return hex.padStart(64, "0");
}

export function encodeBytes32Word(hexValue: string): string {
  const bare = hexValue.replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(bare)) {
    throw new InvalidAmountError("bytes32 must be 32 bytes of hex: " + hexValue);
  }
  return bare.toLowerCase();
}

export function assertPositiveMinorUnits(amount: bigint): void {
  if (amount <= 0n) {
    throw new InvalidAmountError("Amount must be a positive integer in minor units, got " + amount.toString());
  }
}

export function encodeBalanceOfCalldata(address: string): string {
  return ERC20_SELECTORS.balanceOf + encodeAddressWordUnchecked(address);
}

export function encodeDecimalsCalldata(): string {
  return ERC20_SELECTORS.decimals;
}

export function encodeTransferCalldata(to: string, amountMinorUnits: bigint): string {
  assertPositiveMinorUnits(amountMinorUnits);
  return ERC20_SELECTORS.transfer + encodeAddressWord(to) + encodeUint256Word(amountMinorUnits);
}

export function encodeMintCalldata(to: string, amountMinorUnits: bigint): string {
  assertPositiveMinorUnits(amountMinorUnits);
  return ERC20_SELECTORS.mint + encodeAddressWord(to) + encodeUint256Word(amountMinorUnits);
}

export function decodeUint256Word(hexData: string): bigint {
  const bare = hexData.replace(/^0x/i, "");
  if (bare.length === 0) return 0n;
  return BigInt("0x" + bare);
}

export interface Eip3009Authorization {
  readonly from: string;
  readonly to: string;
  readonly value: bigint;
  readonly validAfter: bigint;
  readonly validBefore: bigint;
  readonly nonce: string;
  readonly v: number;
  readonly r: string;
  readonly s: string;
}

/**
 * Build the EIP-3009 transferWithAuthorization calldata payload.
 * Struct order per EIP-3009 / USDC:
 * (from, to, value, validAfter, validBefore, nonce, v, r, s) with the
 * signature tail (v,r,s) ABI-encoded as (uint8,bytes32,bytes32) words
 * after the static head. Compatible with network-awai/nexus-x402 v2
 * payload shaping; the rehearsal settles via plain transfer() and
 * records this builder for the relay path.
 */
export function buildTransferWithAuthorizationCalldata(auth: Eip3009Authorization): string {
  assertPositiveMinorUnits(auth.value);
  const head =
    encodeAddressWord(auth.from) +
    encodeAddressWord(auth.to) +
    encodeUint256Word(auth.value) +
    encodeUint256Word(auth.validAfter) +
    encodeUint256Word(auth.validBefore) +
    encodeBytes32Word(auth.nonce) +
    encodeUint256Word(BigInt(auth.v)) +
    encodeBytes32Word(auth.r) +
    encodeBytes32Word(auth.s);
  return EIP3009_TRANSFER_WITH_AUTHORIZATION_SELECTOR + head;
}

export interface NexusX402Receipt {
  readonly txHash: string;
  readonly blockNumber: bigint;
  readonly chainId: 31337;
  readonly asset: "MockUSDC";
  readonly payer: string;
  readonly payee: string;
  readonly amountMinorUnits: string;
  readonly beforeBalances: { readonly payer: string; readonly payee: string };
  readonly afterBalances: { readonly payer: string; readonly payee: string };
  readonly conserved: boolean;
  readonly settlementId?: string;
  readonly authId?: string;
}

export function buildNexusReceipt(input: {
  txHash: string;
  blockNumber: bigint;
  payer: string;
  payee: string;
  amountMinorUnits: bigint;
  beforePayer: bigint;
  beforePayee: bigint;
  afterPayer: bigint;
  afterPayee: bigint;
  settlementId?: string;
  authId?: string;
}): NexusX402Receipt {
  const payerDelta = input.afterPayer - input.beforePayer;
  const payeeDelta = input.afterPayee - input.beforePayee;
  const conserved = payerDelta + payeeDelta === 0n && payeeDelta === input.amountMinorUnits && payerDelta === -input.amountMinorUnits;
  return {
    txHash: input.txHash,
    blockNumber: input.blockNumber,
    chainId: ANVIL_CHAIN_ID,
    asset: "MockUSDC",
    payer: input.payer,
    payee: input.payee,
    amountMinorUnits: input.amountMinorUnits.toString(),
    beforeBalances: { payer: input.beforePayer.toString(), payee: input.beforePayee.toString() },
    afterBalances: { payer: input.afterPayer.toString(), payee: input.afterPayee.toString() },
    conserved,
    settlementId: input.settlementId,
    authId: input.authId,
  };
}

// ---- JSON-RPC client (loopback 31337 only) ----

export interface JsonRpcResponse<T> {
  readonly jsonrpc: string;
  readonly id: number;
  readonly result?: T;
  readonly error?: { readonly code: number; readonly message: string };
}

export interface TxReceipt {
  readonly transactionHash: string;
  readonly blockNumber: string;
  readonly status: string;
  readonly from: string;
  readonly to: string | null;
  readonly gasUsed: string;
}

export class Loopback31337Client {
  readonly rpcUrl: string;
  readonly chainId: typeof ANVIL_CHAIN_ID = ANVIL_CHAIN_ID;
  private nextId = 1;

  constructor(config: RailConfig) {
    assertRehearsalRailConfig(config);
    this.rpcUrl = config.rpcUrl;
  }

  async rpc<T>(method: string, params: unknown[]): Promise<T> {
    const id = this.nextId;
    this.nextId += 1;
    const res = await fetch(this.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
    });
    if (!res.ok) {
      throw new Error("JSON-RPC HTTP " + res.status + " for " + method);
    }
    const payload = (await res.json()) as JsonRpcResponse<T>;
    if (payload.error) {
      throw new Error("JSON-RPC error for " + method + ": " + payload.error.message + " (code " + payload.error.code + ")");
    }
    return payload.result as T;
  }

  async chainIdHex(): Promise<string> {
    return this.rpc<string>("eth_chainId", []);
  }

  async assertChainId31337(): Promise<void> {
    const hex = await this.chainIdHex();
    const id = Number(BigInt(hex));
    if (id !== ANVIL_CHAIN_ID) {
      throw new BaseMainnetGateError(id, "Live chainId " + id + " != 31337 rehearsal chain; refused fail-closed");
    }
  }

  async accounts(): Promise<string[]> {
    return this.rpc<string[]>("eth_accounts", []);
  }

  async balanceOf(token: string, owner: string): Promise<bigint> {
    const data = encodeBalanceOfCalldata(owner);
    const result = await this.rpc<string>("eth_call", [{ to: token, data }, "latest"]);
    return decodeUint256Word(result);
  }

  async decimals(token: string): Promise<number> {
    const result = await this.rpc<string>("eth_call", [{ to: token, data: encodeDecimalsCalldata() }, "latest"]);
    return Number(decodeUint256Word(result));
  }

  async sendTransaction(input: { from: string; to?: string | null; data: string; value?: bigint }): Promise<string> {
    const tx: Record<string, unknown> = { from: input.from, data: input.data };
    if (input.to !== undefined && input.to !== null && input.to !== ZERO_ADDRESS) tx.to = input.to;
    if (input.value !== undefined) {
      tx.value = "0x" + input.value.toString(16);
    }
    return this.rpc<string>("eth_sendTransaction", [tx]);
  }

  async getTransactionReceipt(txHash: string): Promise<TxReceipt | null> {
    return this.rpc<TxReceipt | null>("eth_getTransactionReceipt", [txHash]);
  }

  async waitForReceipt(txHash: string, timeoutMs = 30000): Promise<TxReceipt> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const receipt = await this.getTransactionReceipt(txHash);
      if (receipt) {
        if (receipt.status !== "0x1") {
          throw new Error("Transaction reverted: " + txHash + " status " + receipt.status);
        }
        return receipt;
      }
      if (Date.now() > deadline) {
        throw new Error("Timed out waiting for receipt " + txHash);
      }
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }

  async deployContract(input: { from: string; bytecode: string }): Promise<{ contractAddress: string; txHash: string; blockNumber: bigint }> {
    // CREATE transaction: omit `to` entirely. Sending to the zero address
    // makes Anvil report contractAddress=null (verified live 2026-12-21).
    const txHash = await this.sendTransaction({ from: input.from, data: input.bytecode });
    const receipt = await this.waitForReceipt(txHash);
    const rawReceipt = await this.rpc<Record<string, unknown>>("eth_getTransactionReceipt", [txHash]);
    const direct = rawReceipt?.contractAddress;
    const contractAddress = typeof direct === "string" && direct.length > 0 ? direct : "";
    if (!contractAddress || contractAddress === "0x0000000000000000000000000000000000000000") {
      throw new Error("Deployment receipt missing contractAddress for " + txHash);
    }
    return { contractAddress, txHash, blockNumber: BigInt(receipt.blockNumber) };
  }
}
