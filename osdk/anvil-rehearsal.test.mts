import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { WarifuDomain } from "./domain.mts";
import { SqliteWarifuStore } from "./sqlite-store.mts";
import {
  ANVIL_CHAIN_ID,
  Loopback31337Client,
  assertRehearsalRailConfig,
  encodeMintCalldata,
} from "./usdc-rail-adapter.mts";

const osdkDir = import.meta.dirname;
const RPC_PORT = 18545;
const RPC_URL = "http://127.0.0.1:" + RPC_PORT;

function binaryExists(name: string): boolean {
  const candidates = process.env.PATH?.split(":") ?? [];
  for (const dir of candidates) {
    if (dir && existsSync(join(dir, name))) return true;
  }
  return existsSync(join("/opt/homebrew/bin", name));
}

function resolveBinary(name: string): string {
  const homebrew = join("/opt/homebrew/bin", name);
  if (existsSync(homebrew)) return homebrew;
  return name;
}

function compileMockUsdcBytecode(workDir: string): string {
  const forge = resolveBinary("forge");
  const srcDir = join(workDir, "src");
  mkdirSync(srcDir, { recursive: true });
  cpSync(join(osdkDir, "contracts", "MockUsdc.sol"), join(srcDir, "MockUsdc.sol"));
  const result = spawnSync(forge, ["build", "--offline"], { cwd: workDir, encoding: "utf8", timeout: 120000 });
  if (result.status !== 0) {
    throw new Error("forge build failed: " + (result.stderr ?? "") + (result.stdout ?? ""));
  }
  const artifactPath = join(workDir, "out", "MockUsdc.sol", "MockUsdc.json");
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as { bytecode?: { object?: string } };
  const bytecode = artifact.bytecode?.object;
  if (!bytecode || bytecode === "0x") {
    throw new Error("forge artifact missing bytecode");
  }
  return bytecode.startsWith("0x") ? bytecode : "0x" + bytecode;
}

async function waitForChain(client: Loopback31337Client, timeoutMs = 30000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError = "";
  while (Date.now() < deadline) {
    try {
      await client.assertChainId31337();
      return;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error("Anvil did not become ready: " + lastError);
}

describe("live loopback Anvil 31337 USDC settlement rehearsal", () => {
  it("deploys MockUSDC, settles + partial-refunds with exact balanceOf read-back, persists and reloads", async () => {
    if (!binaryExists("anvil") || !binaryExists("forge")) {
      console.log("SKIP anvil-rehearsal: anvil/forge binary absent on this host (CI without foundry)");
      return;
    }
    assertRehearsalRailConfig({ rpcUrl: RPC_URL, chainId: ANVIL_CHAIN_ID });
    const baseTmp = process.env.TMPDIR ?? "/Volumes/Extreme SSD/261201-development/.tmp";
    const workDir = mkdtempSync(join(baseTmp, "warifu-anvil-"));
    const dbPath = join(workDir, "warifu-anvil.db");
    let anvil: ChildProcess | null = null;
    let store: SqliteWarifuStore | null = null;
    try {
      const bytecode = compileMockUsdcBytecode(workDir);
      anvil = spawn(resolveBinary("anvil"), ["--host", "127.0.0.1", "--port", String(RPC_PORT), "--chain-id", "31337", "--silent"], {
        stdio: ["ignore", "pipe", "pipe"],
      });
      const client = new Loopback31337Client({ rpcUrl: RPC_URL, chainId: ANVIL_CHAIN_ID });
      await waitForChain(client);
      const accounts = await client.accounts();
      assert.ok(accounts.length >= 2, "anvil must expose dev accounts");
      const payer = accounts[0] as string;
      const payee = accounts[1] as string;

      const deployed = await client.deployContract({ from: payer, bytecode });
      const token = deployed.contractAddress;
      console.log("MOCKUSDC_DEPLOY tx=" + deployed.txHash + " block=" + deployed.blockNumber.toString() + " token=" + token);
      assert.equal(await client.decimals(token), 6);

      // Mint 1,000,000 minor units (1.000000 MockUSDC at 6dp) to payer.
      const mintTx = await client.sendTransaction({ from: payer, to: token, data: encodeMintCalldata(payer, 1000000n) });
      await client.waitForReceipt(mintTx);
      assert.equal(await client.balanceOf(token, payer), 1000000n);
      assert.equal(await client.balanceOf(token, payee), 0n);

      store = new SqliteWarifuStore(dbPath);
      let tick = 1000;
      const domain = new WarifuDomain(store, {
        now: () => new Date(Date.UTC(2026, 11, 21, 12, 0, 0, tick += 1000)).toISOString(),
      });
      domain.creditSubstrateForTest({ accountId: "acct-payer", address: payer, cardRef: "tok_anvil_001", balanceMinorUnits: 1000000n });

      // 1) Authorize 250,000 (VALIDATE_ONLY inside validate, then execute persist + reserve hold)
      const auth = domain.authorize({
        accountId: "acct-payer",
        payerAddress: payer,
        payeeAddress: payee,
        payeeDid: "did:web:anvil-merchant",
        cardRef: "tok_anvil_001",
        amountMinorUnits: 250000n,
        funding: "debit",
        purpose: "internal-purchase",
        idempotencyKey: "anvil-auth-1",
      });
      // 2) Capture full authorized amount.
      const cap = domain.capture({ authId: auth.authId, idempotencyKey: "anvil-cap-1" });
      assert.equal(cap.amountMinorUnits, 250000n);
      // 3) Settle via real Anvil ERC-20 transfer + exact balanceOf read-back.
      const settled = await domain.settleOnChain({ authId: auth.authId, tokenAddress: token, idempotencyKey: "anvil-stl-1" }, client);
      console.log("SETTLE tx=" + settled.txHash + " block=" + settled.blockNumber.toString() + " amount=250000 conserved=" + settled.receipt.conserved + " afterPayer=" + settled.receipt.afterBalances.payer + " afterPayee=" + settled.receipt.afterBalances.payee);
      assert.equal(settled.receipt.conserved, true);
      assert.equal(settled.receipt.asset, "MockUSDC");
      assert.equal(settled.receipt.chainId, 31337);
      assert.equal(await client.balanceOf(token, payer), 750000n);
      assert.equal(await client.balanceOf(token, payee), 250000n);
      // Double-settle must be refused.
      await assert.rejects(() => domain.settleOnChain({ authId: auth.authId, tokenAddress: token, idempotencyKey: "anvil-stl-1" }, client));
      // 4) Partial refund 100,000 merchant -> payer via real Anvil tx.
      const refunded = await domain.refundOnChain({ settlementId: settled.settlementId, tokenAddress: token, amountMinorUnits: 100000n, idempotencyKey: "anvil-ref-1" }, client);
      console.log("REFUND tx=" + refunded.txHash + " block=" + refunded.blockNumber.toString() + " amount=100000 payerDelta=" + refunded.payerDelta.toString() + " payeeDelta=" + refunded.payeeDelta.toString());
      assert.equal(refunded.conserved, true);
      assert.equal(refunded.payerDelta + refunded.payeeDelta, 0n);
      assert.equal(await client.balanceOf(token, payer), 850000n);
      assert.equal(await client.balanceOf(token, payee), 150000n);
      assert.equal(domain.verifyEavtChain().ok, true);

      // 5) Negative controls (offline guards; on-chain client never reached).
      assert.throws(
        () => domain.authorize({ accountId: "acct-payer", payerAddress: payer, payeeAddress: payee, payeeDid: "did:x", cardRef: "tok_x", amountMinorUnits: 1000n, funding: "credit", purpose: "internal-purchase", idempotencyKey: "neg-credit" }),
        /CREDIT_FUNDING_UNSUPPORTED/,
      );
      assert.throws(
        () => domain.authorize({ accountId: "acct-payer", payerAddress: payer, payeeAddress: "0x0000000000000000000000000000000000000000", payeeDid: "did:x", cardRef: "tok_x", amountMinorUnits: 1000n, funding: "debit", purpose: "internal-purchase", idempotencyKey: "neg-zero" }),
        /UNRESOLVED_PAYEE/,
      );
      assert.throws(() => assertRehearsalRailConfig({ rpcUrl: RPC_URL, chainId: 8453 }), /BASE-MAINNET|real-money/);
      assert.throws(() => assertRehearsalRailConfig({ rpcUrl: "https://mainnet.base.org", chainId: 31337 }), /loopback/);
      assert.throws(() => domain.validateRefund(settled.settlementId, 999999999n), /exceeds|REFUND/);

      // 6) Close + reopen SQLite; exact state + chain must survive.
      store.close();
      store = new SqliteWarifuStore(dbPath);
      const domain2 = new WarifuDomain(store);
      const reloaded = domain2.getAuthorizationState(auth.authId);
      assert.ok(reloaded);
      assert.equal(reloaded.status, "settled");
      assert.equal(reloaded.capturedMinorUnits, 250000n);
      const chain = domain2.verifyEavtChain();
      console.log("RELOAD eavt ok=" + chain.ok + " checked=" + chain.eventsChecked + " head=" + chain.headHash.slice(0, 12));
      assert.equal(chain.ok, true);
      const rec = domain2.reconcileNexusX402Receipt(settled.settlementId);
      assert.equal(rec.ok, true);
      assert.equal(rec.receipt?.txHash, settled.txHash);
    } finally {
      if (store) {
        try { store.close(); } catch { /* already closed */ }
      }
      if (anvil && !anvil.killed) {
        anvil.kill("SIGTERM");
        await new Promise((r) => setTimeout(r, 300));
        if (!anvil.killed) anvil.kill("SIGKILL");
      }
      rmSync(workDir, { recursive: true, force: true });
    }
  });
});
