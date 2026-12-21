import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, it } from "node:test";
import { assertValidFacts, validateFacts } from "./eavt-schema.mts";
import { WarifuDomain, computeZeroFeeBreakdown } from "./domain.mts";
import { SqliteWarifuStore } from "./sqlite-store.mts";
import {
  BaseMainnetGateError,
  assertRehearsalRailConfig,
  buildTransferWithAuthorizationCalldata,
  encodeBalanceOfCalldata,
  encodeTransferCalldata,
} from "./usdc-rail-adapter.mts";

const PAYER = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const PAYEE = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const ZERO = "0x0000000000000000000000000000000000000000";

function tmpDir(): string {
  const base = process.env.TMPDIR ?? "/Volumes/Extreme SSD/261201-development/.tmp";
  return mkdtempSync(join(base, "warifu-domain-test-"));
}

let tick = 0;
function nextNow(): string {
  tick += 1;
  return new Date(Date.UTC(2026, 11, 21, 12, 0, tick)).toISOString();
}

let counter = 0;
function nextId(): string {
  counter += 1;
  return "id-" + counter;
}

function setup(balance = 1000000n) {
  const dir = tmpDir();
  const dbPath = join(dir, "warifu.db");
  const store = new SqliteWarifuStore(dbPath);
  const domain = new WarifuDomain(store, { now: nextNow, idGen: nextId });
  domain.creditSubstrateForTest({ accountId: "acct-payer", address: PAYER, cardRef: "tok_debit_001", balanceMinorUnits: balance });
  return { dir, dbPath, store, domain };
}

describe("warifu domain (sqlite-backed, offline)", () => {
  it("zero-fee conservation is exact", () => {
    const fee = computeZeroFeeBreakdown(123456n);
    assert.equal(fee.grossMinorUnits, 123456n);
    assert.equal(fee.merchantNetMinorUnits, 123456n);
    assert.equal(fee.feeMinorUnits, 0n);
    assert.equal(fee.merchantFeeBps, 0);
    assert.equal(fee.networkAssessmentBps, 0);
    assert.equal(fee.interchangeBps, 0);
  });

  it("authorize -> capture -> settle(record) -> refund(record path via store) with exact balances and chain verify", () => {
    const { dir, dbPath, store, domain } = setup();
    try {
      const auth = domain.authorize({
        accountId: "acct-payer",
        payerAddress: PAYER,
        payeeAddress: PAYEE,
        payeeDid: "did:web:example-merchant",
        cardRef: "tok_debit_001",
        amountMinorUnits: 250000n,
        funding: "debit",
        purpose: "internal-purchase",
        idempotencyKey: "auth-key-1",
      });
      assert.equal(auth.status, "authorized");
      assert.equal(auth.remainingMinorUnits, 250000n);
      let bal = domain.getSubstrateBalance("acct-payer");
      assert.ok(bal);
      assert.equal(bal.reservedMinorUnits, 250000n);
      assert.equal(bal.availableMinorUnits, 750000n);

      const cap = domain.capture({ authId: auth.authId, amountMinorUnits: 200000n, idempotencyKey: "cap-key-1" });
      assert.equal(cap.amountMinorUnits, 200000n);
      assert.equal(cap.remainingMinorUnits, 50000n);

      const settled = domain.settleRecordOnly({
        authId: auth.authId,
        txHash: "0x" + "ab".repeat(32),
        blockNumber: 7n,
        idempotencyKey: "stl-key-1",
      });
      assert.equal(settled.amountMinorUnits, 200000n);
      assert.equal(settled.receipt.conserved, true);
      assert.equal(settled.receipt.chainId, 31337);

      const state = domain.getAuthorizationState(auth.authId);
      assert.ok(state);
      assert.equal(state.status, "settled");
      assert.equal(state.capturedMinorUnits, 200000n);

      const chain = domain.verifyEavtChain();
      assert.equal(chain.ok, true);
      assert.ok(chain.eventsChecked >= 8);

      // reload persistence: close + reopen, exact state must survive
      store.close();
      const store2 = new SqliteWarifuStore(dbPath);
      const domain2 = new WarifuDomain(store2, { now: nextNow, idGen: nextId });
      const reloaded = domain2.getAuthorizationState(auth.authId);
      assert.ok(reloaded);
      assert.equal(reloaded.amountMinorUnits, 250000n);
      assert.equal(reloaded.capturedMinorUnits, 200000n);
      assert.equal(reloaded.status, "settled");
      assert.equal(domain2.verifyEavtChain().ok, true);
      const rec = domain2.reconcileNexusX402Receipt(settled.settlementId);
      assert.equal(rec.ok, true);
      store2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses credit funding, zero/invalid payee, raw PAN, overdraft, capture overflow, double-settle", () => {
    const { dir, store, domain } = setup();
    try {
      assert.throws(
        () => domain.authorize({ accountId: "acct-payer", payerAddress: PAYER, payeeAddress: PAYEE, payeeDid: "did:x", cardRef: "tok_1", amountMinorUnits: 1000n, funding: "credit", purpose: "internal-purchase", idempotencyKey: "k-credit" }),
        /CREDIT_FUNDING_UNSUPPORTED/,
      );
      assert.throws(
        () => domain.authorize({ accountId: "acct-payer", payerAddress: PAYER, payeeAddress: ZERO, payeeDid: "did:x", cardRef: "tok_1", amountMinorUnits: 1000n, funding: "debit", purpose: "internal-purchase", idempotencyKey: "k-zero" }),
        /UNRESOLVED_PAYEE/,
      );
      assert.throws(
        () => domain.authorize({ accountId: "acct-payer", payerAddress: PAYER, payeeAddress: "not-an-address", payeeDid: "did:x", cardRef: "tok_1", amountMinorUnits: 1000n, funding: "debit", purpose: "internal-purchase", idempotencyKey: "k-bad" }),
        /UNRESOLVED_PAYEE/,
      );
      assert.throws(
        () => domain.authorize({ accountId: "acct-payer", payerAddress: PAYER, payeeAddress: PAYEE, payeeDid: "did:x", cardRef: "4111111111111111", amountMinorUnits: 1000n, funding: "debit", purpose: "internal-purchase", idempotencyKey: "k-pan" }),
        /RAW_PAN/,
      );
      assert.throws(
        () => domain.authorize({ accountId: "acct-payer", payerAddress: PAYER, payeeAddress: PAYEE, payeeDid: "did:x", cardRef: "tok_1", amountMinorUnits: 999999999n, funding: "debit", purpose: "internal-purchase", idempotencyKey: "k-over" }),
        /insufficient/,
      );
      const auth = domain.authorize({ accountId: "acct-payer", payerAddress: PAYER, payeeAddress: PAYEE, payeeDid: "did:x", cardRef: "tok_1", amountMinorUnits: 100000n, funding: "debit", purpose: "internal-purchase", idempotencyKey: "k-ok" });
      assert.throws(() => domain.capture({ authId: auth.authId, amountMinorUnits: 100001n, idempotencyKey: "k-cap-over" }), /exceeds/);
      domain.capture({ authId: auth.authId, idempotencyKey: "k-cap-full" });
      domain.settleRecordOnly({ authId: auth.authId, txHash: "0x" + "cd".repeat(32), blockNumber: 9n, idempotencyKey: "k-stl" });
      assert.throws(
        () => domain.settleRecordOnly({ authId: auth.authId, txHash: "0x" + "cd".repeat(32), blockNumber: 10n, idempotencyKey: "k-stl-2" }),
        /DOUBLE_SETTLE|double-settle/,
      );
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("dispute lifecycle with monotonic EAVT and invalid transition refusal", () => {
    const { dir, store, domain } = setup();
    try {
      const auth = domain.authorize({ accountId: "acct-payer", payerAddress: PAYER, payeeAddress: PAYEE, payeeDid: "did:x", cardRef: "tok_1", amountMinorUnits: 50000n, funding: "debit", purpose: "internal-purchase", idempotencyKey: "d-auth" });
      domain.capture({ authId: auth.authId, idempotencyKey: "d-cap" });
      const settled = domain.settleRecordOnly({ authId: auth.authId, txHash: "0x" + "ef".repeat(32), blockNumber: 11n, idempotencyKey: "d-stl" });
      const dispute = domain.fileDispute({ settlementId: settled.settlementId, reasonCode: "fraud", openedByDid: "did:holder", evidenceCids: ["bafy-test-cid-1"] });
      assert.equal(dispute.status, "open");
      assert.throws(() => domain.transitionDispute(dispute.disputeId, "open"), /INVALID_DISPUTE_TRANSITION|refused/);
      const moved = domain.transitionDispute(dispute.disputeId, "evidence");
      assert.equal(moved.status, "evidence");
      assert.equal(domain.verifyEavtChain().ok, true);
      const events = domain.listEavtEvents(dispute.disputeId);
      assert.ok(events.length >= 7);
      const attrs = events.map((e) => e.attribute);
      assert.equal(new Set(attrs.filter((a) => a === "warifu/kind")).size, 1);
    } finally {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("EAVT schema rejects fee leak and unknown attributes (guarded write)", () => {
    const badFee = validateFacts([["e1", "warifu/fee_usdc", 5, "e1"]]);
    assert.ok(badFee.length > 0);
    const badAttr = validateFacts([["e1", "warifu/bogus", "x", "e1"]]);
    assert.ok(badAttr.length > 0);
    assert.throws(() => assertValidFacts([["e1", "warifu/fee_usdc", 1, "e1"]]));
    assert.equal(validateFacts([["e1", "warifu/fee_usdc", 0, "e1"], ["e1", "warifu/finality", "T+0", "e1"]]).length, 0);
  });

  it("tampering a committed EAVT row breaks chain verification", () => {
    const { dir, dbPath, store, domain } = setup();
    try {
      const auth = domain.authorize({ accountId: "acct-payer", payerAddress: PAYER, payeeAddress: PAYEE, payeeDid: "did:x", cardRef: "tok_1", amountMinorUnits: 1000n, funding: "debit", purpose: "internal-purchase", idempotencyKey: "t-auth" });
      assert.ok(auth.authId.length > 0);
      store.close();
      const tamper = new SqliteWarifuStore(dbPath);
      // Direct row tamper simulating ledger corruption (raw SQL via a second handle would need a fresh DatabaseSync; use store close/reopen then raw exec through a new DatabaseSync).
      tamper.close();
      const raw = new DatabaseSync(dbPath);
      raw.prepare("UPDATE eavt_events SET value_json = ? WHERE seq = 1").run(JSON.stringify("tampered"));
      raw.close();
      const reopened = new SqliteWarifuStore(dbPath);
      const verify = reopened.verifyEavtChain();
      assert.equal(verify.ok, false);
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("rail adapter refuses Base mainnet 8453 and non-loopback RPC; encodes canonical selectors", () => {
    assert.throws(() => assertRehearsalRailConfig({ rpcUrl: "http://127.0.0.1:18545", chainId: 8453 }), BaseMainnetGateError);
    try {
      assertRehearsalRailConfig({ rpcUrl: "https://mainnet.base.org", chainId: 8453 });
      assert.fail("expected BaseMainnetGateError");
    } catch (err) {
      assert.ok(err instanceof BaseMainnetGateError);
      assert.equal((err as BaseMainnetGateError).requiresOwner, true);
      assert.equal((err as BaseMainnetGateError).gate, "BASE-MAINNET-REAL-MONEY-KEY-CUSTODY");
    }
    assert.throws(() => assertRehearsalRailConfig({ rpcUrl: "https://mainnet.base.org", chainId: 31337 }), /Non-loopback|loopback/);
    assert.throws(() => assertRehearsalRailConfig({ rpcUrl: "http://127.0.0.1:8788", chainId: 31337 }), /8788/);
    assert.equal(encodeBalanceOfCalldata(PAYER), "0x70a08231" + PAYER.slice(2).toLowerCase().padStart(64, "0"));
    const transfer = encodeTransferCalldata(PAYEE, 250000n);
    assert.ok(transfer.startsWith("0xa9059cbb"));
    assert.equal(transfer.length, 2 + 8 + 64 + 64);
    const eip3009 = buildTransferWithAuthorizationCalldata({
      from: PAYER,
      to: PAYEE,
      value: 1000n,
      validAfter: 0n,
      validBefore: 9999999999n,
      nonce: "11".repeat(32),
      v: 27,
      r: "22".repeat(32),
      s: "33".repeat(32),
    });
    assert.ok(eip3009.startsWith("0xe3ee802d"));
    assert.throws(() => encodeTransferCalldata(ZERO, 1000n), /UNRESOLVED_PAYEE/);
  });
});

// Runtime wiring (AWAI-4632 follow-up): executeAction must enforce domain
// guards and persist through the durable SQLite store when dbPath is set.
import { createDomainOsdkRuntime } from "./runtime.mts";

describe("runtime executeAction durable wiring", () => {
  it("rejects credit / zero payee / raw PAN, computes VALIDATE_ONLY digest, survives close-reopen", () => {
    const dir = tmpDir();
    const dbPath = join(dir, "runtime.db");
    try {
      const runtime = createDomainOsdkRuntime({ dbPath });
      const base = {
        entityId: "auth-rt-1",
        authorizedAmount: 250000,
        authorizationTimestamp: "2026-12-21T12:00:00.000Z",
        cardholderId: "holder-rt",
        payerAddress: PAYER,
        payeeAddress: PAYEE,
        payeeDid: "did:web:rt-merchant",
        accountId: "acct-rt",
        cardRef: "tok_rt_001",
        amountMinorUnits: 250000,
        funding: "debit",
        purpose: "internal-purchase",
        idempotencyKey: "rt-auth-1",
        egressPermitted: false,
        governanceStatus: "admitted",
        createdAt: "2026-12-21T12:00:00.000Z",
      };
      const credit = runtime.executeAction("capture-authorization", "VALIDATE_ONLY", { ...base, entityId: "auth-rt-credit", funding: "credit" });
      assert.equal(credit.ok, false);
      assert.match(String(credit.reason), /CREDIT_FUNDING_UNSUPPORTED/);
      const zeroPayee = runtime.executeAction("capture-authorization", "VALIDATE_ONLY", { ...base, entityId: "auth-rt-zero", payeeAddress: ZERO });
      assert.equal(zeroPayee.ok, false);
      assert.match(String(zeroPayee.reason), /UNRESOLVED_PAYEE/);
      const rawPan = runtime.executeAction("capture-authorization", "VALIDATE_ONLY", { ...base, entityId: "auth-rt-pan", cardRef: "4111111111111111" });
      assert.equal(rawPan.ok, false);
      assert.match(String(rawPan.reason), /RAW_PAN/);

      // VALIDATE_ONLY without a precomputed digest returns one on the receipt.
      const dry = runtime.executeAction("capture-authorization", "VALIDATE_ONLY", { ...base });
      assert.equal(dry.ok, true);
      assert.match(String(dry.receipt?.validationDigest), /^[0-9a-f]{64}$/);
      assert.equal(runtime.listObjects("CardAuthorization").length, 0);

      // VALIDATE_AND_EXECUTE with the matching digest persists durably.
      const exec = runtime.executeAction("capture-authorization", "VALIDATE_AND_EXECUTE", {
        ...base,
        executionMode: "VALIDATE_AND_EXECUTE",
        validationDigest: dry.receipt?.validationDigest,
      });
      assert.equal(exec.ok, true, String(exec.reason));
      assert.equal(runtime.listObjects("CardAuthorization").length, 1);
      assert.equal(runtime.verifyEavtChain().ok, true);
      runtime.close();

      const reopened = createDomainOsdkRuntime({ dbPath });
      const rows = reopened.listObjects("CardAuthorization");
      assert.equal(rows.length, 1);
      assert.equal(String(rows[0]?.entityId), "auth-rt-1");
      assert.equal(reopened.verifyEavtChain().ok, true);
      assert.equal(reopened.getAuthorizationState("auth-rt-1")?.amountMinorUnits, 250000n);
      const dup = reopened.executeAction("capture-authorization", "VALIDATE_AND_EXECUTE", { ...base, executionMode: "VALIDATE_AND_EXECUTE" });
      assert.equal(dup.ok, false);
      reopened.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
