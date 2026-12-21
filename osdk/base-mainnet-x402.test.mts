import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import {
  BASE_MAINNET_CHAIN_ID_HEX,
  BaseUsdcReplayGuard,
  TRANSFER_EVENT_TOPIC,
  USDC_BASE_MAINNET,
  buildNexusVerifyRequest,
  evaluateBaseMainnetGate,
  parseNexusSettlementResponse,
  verifyBaseUsdcReceipt,
  verifyPaymentEndToEnd,
  type EthReceiptLike,
} from "./base-mainnet-x402.mts";

const PAYER = "0x1111111111111111111111111111111111111111";
const PAYEE = "0x2222222222222222222222222222222222222222";
const OTHER = "0x3333333333333333333333333333333333333333";
const TX = "0x" + "ab".repeat(32);
const APPROVAL_DIGEST = "a".repeat(64);

function topicAddress(addr: string): string {
  return "0x" + addr.slice(2).toLowerCase().padStart(64, "0");
}
function transferReceipt(over: Partial<EthReceiptLike> = {}, logOver: Record<string, unknown> = {}): EthReceiptLike {
  return {
    transactionHash: TX,
    status: "0x1",
    blockNumber: "0x64",
    logs: [
      {
        address: USDC_BASE_MAINNET,
        topics: [TRANSFER_EVENT_TOPIC, topicAddress(PAYER), topicAddress(PAYEE)],
        data: "0x" + (1000n).toString(16).padStart(64, "0"),
        ...logOver,
      },
    ],
    ...over,
  };
}
function baseInput(guard?: BaseUsdcReplayGuard): Parameters<typeof verifyBaseUsdcReceipt>[0] {
  return {
    receipt: transferReceipt(),
    currentBlockNumber: "0x6a",
    payer: PAYER,
    payee: PAYEE,
    minAmountMinorUnits: 1000n,
    minConfirmations: 3,
    sellerAllowlist: [PAYEE],
    replayGuard: guard,
  };
}
function tmpDb(): { dir: string; dbPath: string } {
  const dir = mkdtempSync(path.join(tmpdir(), "warifu-base-"));
  return { dir, dbPath: path.join(dir, "replay.sqlite") };
}
function readyGate(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    liveEnabled: true,
    keystoreRef: "macos-keychain:warifu-base-treasury",
    treasuryPublicAddress: PAYEE,
    ownerApprovalDigest: APPROVAL_DIGEST,
    legalCheckRef: "AWAI-4639",
    sellerAllowlist: [PAYEE],
    maxPerTxMinorUnits: 100000n,
    amountMinorUnits: 1000n,
    dailySpentMinorUnits: 0n,
    dailyCapMinorUnits: 500000n,
    circuitBreakerTripped: false,
    ...over,
  };
}

describe("Base mainnet x402 readiness (AWAI-4638, offline)", () => {
  it("pins canonical Base constants and accepts a valid keyless receipt", () => {
    assert.equal(BASE_MAINNET_CHAIN_ID_HEX, "0x2105");
    const res = verifyBaseUsdcReceipt(baseInput());
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.amountMinorUnits, 1000n);
      assert.equal(res.confirmations, 7n);
      assert.equal(res.tokenAddress, USDC_BASE_MAINNET);
    }
  });

  it("rejects wrong token, reverted tx, insufficient amount and confirmations", () => {
    const wrongToken = verifyBaseUsdcReceipt({
      ...baseInput(),
      receipt: transferReceipt({}, { address: OTHER }),
    });
    assert.equal(wrongToken.ok, false);
    if (!wrongToken.ok) assert.equal(wrongToken.code, "WRONG_TOKEN_CONTRACT");

    const reverted = verifyBaseUsdcReceipt({ ...baseInput(), receipt: transferReceipt({ status: "0x0" }) });
    assert.equal(reverted.ok, false);
    if (!reverted.ok) assert.equal(reverted.code, "TX_REVERTED");

    const lowAmount = verifyBaseUsdcReceipt({ ...baseInput(), minAmountMinorUnits: 1001n });
    assert.equal(lowAmount.ok, false);
    if (!lowAmount.ok) assert.equal(lowAmount.code, "INSUFFICIENT_AMOUNT");

    const shallow = verifyBaseUsdcReceipt({ ...baseInput(), currentBlockNumber: "0x65", minConfirmations: 5 });
    assert.equal(shallow.ok, false);
    if (!shallow.ok) assert.equal(shallow.code, "INSUFFICIENT_CONFIRMATIONS");
  });

  it("rejects wrong payee, non-allowlisted seller, and payer mismatch", () => {
    const wrongPayee = verifyBaseUsdcReceipt({ ...baseInput(), payee: OTHER, sellerAllowlist: [OTHER] });
    assert.equal(wrongPayee.ok, false);
    if (!wrongPayee.ok) assert.equal(wrongPayee.code, "WRONG_PAYEE");

    const notAllowed = verifyBaseUsdcReceipt({ ...baseInput(), sellerAllowlist: [OTHER] });
    assert.equal(notAllowed.ok, false);
    if (!notAllowed.ok) assert.equal(notAllowed.code, "SELLER_NOT_ALLOWLISTED");

    const wrongPayer = verifyBaseUsdcReceipt({ ...baseInput(), payer: OTHER });
    assert.equal(wrongPayer.ok, false);
    if (!wrongPayer.ok) assert.equal(wrongPayer.code, "PAYER_MISMATCH");
  });

  it("rejects replayed txHash across DB close and reopen (WAL)", () => {
    const { dir, dbPath } = tmpDb();
    try {
      let guard = new BaseUsdcReplayGuard(dbPath);
      assert.equal(verifyBaseUsdcReceipt(baseInput(guard)).ok, true);
      guard.close();
      guard = new BaseUsdcReplayGuard(dbPath);
      const replay = verifyBaseUsdcReceipt(baseInput(guard));
      assert.equal(replay.ok, false);
      if (!replay.ok) assert.equal(replay.code, "REPLAYED_TX_HASH");
      assert.equal(guard.dailySpendMinorUnits("1970-01-01T00:00:00.000Z"), 1000n);
      guard.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the live gate fail-closed by default and blocks cap/breaker breaches", () => {
    const def = evaluateBaseMainnetGate({});
    assert.equal(def.readyForLive, false);
    assert.equal(def.requiresOwner, true);
    assert.ok(def.blockingReasons.length >= 6);

    const enabledNoKeystore = evaluateBaseMainnetGate(readyGate({ keystoreRef: undefined, ownerApprovalDigest: undefined }) as never);
    assert.equal(enabledNoKeystore.readyForLive, false);
    assert.ok(enabledNoKeystore.blockingReasons.some((r) => r.includes("keystore")));
    assert.ok(enabledNoKeystore.blockingReasons.some((r) => r.includes("approval digest")));

    const overCap = evaluateBaseMainnetGate(readyGate({ amountMinorUnits: 100001n }) as never);
    assert.equal(overCap.readyForLive, false);

    const breaker = evaluateBaseMainnetGate(readyGate({ circuitBreakerTripped: true }) as never);
    assert.equal(breaker.readyForLive, false);

    const ready = evaluateBaseMainnetGate(readyGate() as never);
    assert.equal(ready.readyForLive, true);
    assert.equal(ready.requiresOwner, true);
  });

  it("nexus v2 adapter shapes verify requests and parses settlements without settling", () => {
    const req = buildNexusVerifyRequest({ payment: { scheme: "exact" }, requirements: { network: "base" } });
    assert.deepEqual(Object.keys(req).sort(), ["payment", "requirements"]);
    const parsed = parseNexusSettlementResponse({
      isValid: true,
      payer: PAYER,
      settlement: { success: true, transaction: TX, network: "base" },
    });
    assert.equal(parsed.isValid, true);
    assert.equal(parsed.settled, true);
    assert.equal(parsed.txHash, TX);
  });

  it("verifyPaymentEndToEnd stays dry-run read-only when live is disabled", async () => {
    const calls: string[] = [];
    const fetchFn = async (url: string) => {
      calls.push(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({ isValid: true, payer: PAYER, settlement: { success: true, transaction: TX, network: "base" } }),
      };
    };
    const res = await verifyPaymentEndToEnd({
      gate: {},
      payment: { scheme: "exact" },
      requirements: { network: "base" },
      receipt: transferReceipt(),
      currentBlockNumber: "0x6a",
      expectedPayer: PAYER,
      expectedPayee: PAYEE,
      minAmountMinorUnits: 1000n,
      minConfirmations: 3,
      sellerAllowlist: [PAYEE],
      fetchFn: fetchFn as never,
    });
    assert.equal(res.ok, true);
    assert.equal(res.mode, "dry-run");
    assert.equal(res.gate.readyForLive, false);
    assert.equal(calls.length, 1);
    assert.ok(calls[0]?.endsWith("/verify"));
    assert.ok(!calls.some((c) => c.includes("/settle")));
  });
});
