// Durable persistent store for warifu settlement records.
//
// Node 24+ node:sqlite (DatabaseSync), zero extra npm dependencies.
// WAL mode + PRAGMA synchronous = FULL so every committed cell operation
// survives a process crash. The append-only eavt_events table carries a
// SHA-256 hash chain (prev_hash -> entry_hash) with monotonic tx_time;
// verifyEavtChain() detects any in-place tampering of a committed row.
//
// This is the record plane (cards, holds, captures, settlements, refunds,
// disputes) of warifu.cells.substrate/SubstratePort. On-chain value moves
// through osdk/usdc-rail-adapter.mts and are recorded here afterwards,
// mirroring warifu.substrate.usdc (chain first, records second).

import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  assertValidFacts,
  decodeEavtValue,
  encodeEavtValue,
  type EavtFact,
  type EavtValue,
} from "./eavt-schema.mts";

export const GENESIS_HASH = "0".repeat(64);

export interface StoredEavtEvent {
  readonly seq: number;
  readonly entity: string;
  readonly attribute: string;
  readonly value: EavtValue;
  readonly txTime: string;
  readonly txId: string;
  readonly prevHash: string;
  readonly entryHash: string;
}

export interface EavtChainVerification {
  readonly ok: boolean;
  readonly eventsChecked: number;
  readonly headHash: string;
  readonly firstInvalidSeq?: number;
  readonly reason?: string;
}

export interface SubstrateAccountRecord {
  readonly accountId: string;
  readonly address: string;
  readonly cardRef: string | null;
  readonly balanceMinorUnits: bigint;
  readonly reservedMinorUnits: bigint;
  readonly updatedAt: string;
}

export interface AuthorizationRecord {
  readonly authId: string;
  readonly accountId: string;
  readonly payerAddress: string;
  readonly payeeAddress: string;
  readonly payeeDid: string;
  readonly cardRef: string;
  readonly amountMinorUnits: bigint;
  readonly capturedMinorUnits: bigint;
  readonly funding: string;
  readonly purpose: string;
  readonly status: string;
  readonly idempotencyKey: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CaptureRecord {
  readonly captureId: string;
  readonly authId: string;
  readonly amountMinorUnits: bigint;
  readonly idempotencyKey: string;
  readonly createdAt: string;
}

export interface SettlementRecordRow {
  readonly settlementId: string;
  readonly authId: string;
  readonly payerAddress: string;
  readonly payeeAddress: string;
  readonly amountMinorUnits: bigint;
  readonly refundedMinorUnits: bigint;
  readonly funding: string;
  readonly txHash: string;
  readonly blockNumber: bigint;
  readonly chainId: number;
  readonly asset: string;
  readonly status: string;
  readonly idempotencyKey: string;
  readonly createdAt: string;
}

export interface RefundRecord {
  readonly refundId: string;
  readonly settlementId: string;
  readonly authId: string;
  readonly fromAddress: string;
  readonly toAddress: string;
  readonly amountMinorUnits: bigint;
  readonly txHash: string;
  readonly blockNumber: bigint;
  readonly chainId: number;
  readonly status: string;
  readonly idempotencyKey: string;
  readonly createdAt: string;
}

export interface DisputeRecord {
  readonly disputeId: string;
  readonly settlementId: string;
  readonly authId: string;
  readonly reasonCode: string;
  readonly openedByDid: string;
  readonly amountMinorUnits: bigint;
  readonly evidenceCids: readonly string[];
  readonly status: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface NexusReceiptRecord {
  readonly receiptId: string;
  readonly settlementId: string;
  readonly payloadJson: string;
  readonly createdAt: string;
}

/** Mirror of the OSDK ObjectTypes persisted by this store. */
export const STORE_OBJECT_TYPES = [
  "CardAuthorization",
  "DisputeCase",
  "RefundRequest",
  "SettlementRecord",
  "SocialPostState",
  "UsdcSubstrate",
] as const;

export type StoreObjectType = (typeof STORE_OBJECT_TYPES)[number];

interface EavtRow {
  seq: number;
  entity: string;
  attribute: string;
  value_json: string;
  tx_time: string;
  tx_id: string;
  prev_hash: string;
  entry_hash: string;
}

function toBigInt(value: number | bigint | string): bigint {
  return BigInt(value);
}

function eavtEntryHash(seq: number, entity: string, attribute: string, valueJson: string, txTime: string, txId: string, prevHash: string): string {
  return createHash("sha256")
    .update([String(seq), entity, attribute, valueJson, txTime, txId, prevHash].join("\n"))
    .digest("hex");
}

export function computeEavtEntryHash(seq: number, entity: string, attribute: string, valueJson: string, txTime: string, txId: string, prevHash: string): string {
  return eavtEntryHash(seq, entity, attribute, valueJson, txTime, txId, prevHash);
}

/**
 * Durable warifu record store backed by node:sqlite.
 *
 * Every mutating method runs in its own transaction. EAVT facts are
 * schema-validated (GuardedSubstrate mirror) before they are appended,
 * and each append extends the SHA-256 hash chain with a monotonic
 * timestamp. Timestamps are supplied by the domain layer as ISO-8601 UTC
 * strings; the store enforces strict non-decreasing order per chain.
 */
export class SqliteWarifuStore {
  readonly dbPath: string;
  private readonly db: DatabaseSync;

  constructor(dbPath: string) {
    this.dbPath = dbPath;
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA synchronous = FULL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.initSchema();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS substrate_accounts (
        account_id TEXT PRIMARY KEY,
        address TEXT NOT NULL UNIQUE,
        card_ref TEXT,
        balance_minor_units TEXT NOT NULL,
        reserved_minor_units TEXT NOT NULL DEFAULT '0',
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS card_authorizations (
        auth_id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        payer_address TEXT NOT NULL,
        payee_address TEXT NOT NULL,
        payee_did TEXT NOT NULL,
        card_ref TEXT NOT NULL,
        amount_minor_units TEXT NOT NULL,
        captured_minor_units TEXT NOT NULL DEFAULT '0',
        funding TEXT NOT NULL,
        purpose TEXT NOT NULL,
        status TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS captures (
        capture_id TEXT PRIMARY KEY,
        auth_id TEXT NOT NULL REFERENCES card_authorizations(auth_id),
        amount_minor_units TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settlement_records (
        settlement_id TEXT PRIMARY KEY,
        auth_id TEXT NOT NULL REFERENCES card_authorizations(auth_id),
        payer_address TEXT NOT NULL,
        payee_address TEXT NOT NULL,
        amount_minor_units TEXT NOT NULL,
        refunded_minor_units TEXT NOT NULL DEFAULT '0',
        funding TEXT NOT NULL,
        tx_hash TEXT NOT NULL,
        block_number TEXT NOT NULL,
        chain_id INTEGER NOT NULL,
        asset TEXT NOT NULL,
        status TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS refund_requests (
        refund_id TEXT PRIMARY KEY,
        settlement_id TEXT NOT NULL REFERENCES settlement_records(settlement_id),
        auth_id TEXT NOT NULL,
        from_address TEXT NOT NULL,
        to_address TEXT NOT NULL,
        amount_minor_units TEXT NOT NULL,
        tx_hash TEXT NOT NULL,
        block_number TEXT NOT NULL,
        chain_id INTEGER NOT NULL,
        status TEXT NOT NULL,
        idempotency_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS dispute_cases (
        dispute_id TEXT PRIMARY KEY,
        settlement_id TEXT NOT NULL REFERENCES settlement_records(settlement_id),
        auth_id TEXT NOT NULL,
        reason_code TEXT NOT NULL,
        opened_by_did TEXT NOT NULL,
        amount_minor_units TEXT NOT NULL,
        evidence_cids_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS nexus_receipts (
        receipt_id TEXT PRIMARY KEY,
        settlement_id TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS social_post_states (
        entity_id TEXT PRIMARY KEY,
        current_state TEXT NOT NULL,
        previous_state TEXT,
        transition_timestamp TEXT,
        transition_count INTEGER NOT NULL DEFAULT 0,
        post_id TEXT,
        payload_json TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS eavt_events (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        entity TEXT NOT NULL,
        attribute TEXT NOT NULL,
        value_json TEXT NOT NULL,
        tx_time TEXT NOT NULL,
        tx_id TEXT NOT NULL,
        prev_hash TEXT NOT NULL,
        entry_hash TEXT NOT NULL
      );
    `);
  }

  private withTransaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        this.db.exec("ROLLBACK");
      } catch {
        // Preserve the original failure.
      }
      throw err;
    }
  }

  close(): void {
    this.db.close();
  }

  // ---- substrate accounts (UsdcSubstrate mirror) ----

  upsertSubstrateAccount(input: {
    accountId: string;
    address: string;
    cardRef?: string | null;
    balanceMinorUnits: bigint;
    reservedMinorUnits?: bigint;
    updatedAt: string;
  }): void {
    const reserved = input.reservedMinorUnits ?? 0n;
    this.db
      .prepare(`
        INSERT INTO substrate_accounts (account_id, address, card_ref, balance_minor_units, reserved_minor_units, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(account_id) DO UPDATE SET
          address = excluded.address,
          card_ref = excluded.card_ref,
          balance_minor_units = excluded.balance_minor_units,
          reserved_minor_units = excluded.reserved_minor_units,
          updated_at = excluded.updated_at
      `)
      .run(input.accountId, input.address, input.cardRef ?? null, input.balanceMinorUnits.toString(), reserved.toString(), input.updatedAt);
  }

  getSubstrateAccount(accountId: string): SubstrateAccountRecord | null {
    const row = this.db
      .prepare("SELECT * FROM substrate_accounts WHERE account_id = ?")
      .get(accountId) as
      | { account_id: string; address: string; card_ref: string | null; balance_minor_units: string; reserved_minor_units: string; updated_at: string }
      | undefined;
    if (!row) return null;
    return {
      accountId: row.account_id,
      address: row.address,
      cardRef: row.card_ref,
      balanceMinorUnits: BigInt(row.balance_minor_units),
      reservedMinorUnits: BigInt(row.reserved_minor_units),
      updatedAt: row.updated_at,
    };
  }

  getSubstrateAccountByAddress(address: string): SubstrateAccountRecord | null {
    const row = this.db
      .prepare("SELECT * FROM substrate_accounts WHERE address = ?")
      .get(address) as
      | { account_id: string; address: string; card_ref: string | null; balance_minor_units: string; reserved_minor_units: string; updated_at: string }
      | undefined;
    if (!row) return null;
    return {
      accountId: row.account_id,
      address: row.address,
      cardRef: row.card_ref,
      balanceMinorUnits: BigInt(row.balance_minor_units),
      reservedMinorUnits: BigInt(row.reserved_minor_units),
      updatedAt: row.updated_at,
    };
  }

  updateSubstrateBalance(accountId: string, balanceMinorUnits: bigint, reservedMinorUnits: bigint, updatedAt: string): void {
    this.db
      .prepare("UPDATE substrate_accounts SET balance_minor_units = ?, reserved_minor_units = ?, updated_at = ? WHERE account_id = ?")
      .run(balanceMinorUnits.toString(), reservedMinorUnits.toString(), updatedAt, accountId);
  }

  // ---- authorizations (CardAuthorization mirror) ----

  insertAuthorization(record: AuthorizationRecord): void {
    this.db
      .prepare(`
        INSERT INTO card_authorizations
          (auth_id, account_id, payer_address, payee_address, payee_did, card_ref,
           amount_minor_units, captured_minor_units, funding, purpose, status,
           idempotency_key, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        record.authId,
        record.accountId,
        record.payerAddress,
        record.payeeAddress,
        record.payeeDid,
        record.cardRef,
        record.amountMinorUnits.toString(),
        record.capturedMinorUnits.toString(),
        record.funding,
        record.purpose,
        record.status,
        record.idempotencyKey,
        record.createdAt,
        record.updatedAt,
      );
  }

  getAuthorization(authId: string): AuthorizationRecord | null {
    const row = this.db.prepare("SELECT * FROM card_authorizations WHERE auth_id = ?").get(authId) as Record<string, unknown> | undefined;
    return row ? mapAuthorizationRow(row) : null;
  }

  getAuthorizationByIdempotencyKey(idempotencyKey: string): AuthorizationRecord | null {
    const row = this.db.prepare("SELECT * FROM card_authorizations WHERE idempotency_key = ?").get(idempotencyKey) as Record<string, unknown> | undefined;
    return row ? mapAuthorizationRow(row) : null;
  }

  updateAuthorizationCapture(authId: string, capturedMinorUnits: bigint, status: string, updatedAt: string): void {
    this.db
      .prepare("UPDATE card_authorizations SET captured_minor_units = ?, status = ?, updated_at = ? WHERE auth_id = ?")
      .run(capturedMinorUnits.toString(), status, updatedAt, authId);
  }

  updateAuthorizationStatus(authId: string, status: string, updatedAt: string): void {
    this.db
      .prepare("UPDATE card_authorizations SET status = ?, updated_at = ? WHERE auth_id = ?")
      .run(status, updatedAt, authId);
  }

  // ---- captures ----

  insertCapture(record: CaptureRecord): void {
    this.db
      .prepare("INSERT INTO captures (capture_id, auth_id, amount_minor_units, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(record.captureId, record.authId, record.amountMinorUnits.toString(), record.idempotencyKey, record.createdAt);
  }

  getCaptureByIdempotencyKey(idempotencyKey: string): CaptureRecord | null {
    const row = this.db.prepare("SELECT * FROM captures WHERE idempotency_key = ?").get(idempotencyKey) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      captureId: String(row.capture_id),
      authId: String(row.auth_id),
      amountMinorUnits: toBigInt(row.amount_minor_units as string),
      idempotencyKey: String(row.idempotency_key),
      createdAt: String(row.created_at),
    };
  }

  listCaptures(authId: string): CaptureRecord[] {
    const rows = this.db.prepare("SELECT * FROM captures WHERE auth_id = ? ORDER BY created_at, capture_id").all(authId) as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      captureId: String(row.capture_id),
      authId: String(row.auth_id),
      amountMinorUnits: toBigInt(row.amount_minor_units as string),
      idempotencyKey: String(row.idempotency_key),
      createdAt: String(row.created_at),
    }));
  }

  // ---- settlements (SettlementRecord mirror) ----

  insertSettlement(record: SettlementRecordRow): void {
    this.db
      .prepare(`
        INSERT INTO settlement_records
          (settlement_id, auth_id, payer_address, payee_address, amount_minor_units,
           refunded_minor_units, funding, tx_hash, block_number, chain_id, asset,
           status, idempotency_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        record.settlementId,
        record.authId,
        record.payerAddress,
        record.payeeAddress,
        record.amountMinorUnits.toString(),
        record.refundedMinorUnits.toString(),
        record.funding,
        record.txHash,
        record.blockNumber.toString(),
        record.chainId,
        record.asset,
        record.status,
        record.idempotencyKey,
        record.createdAt,
      );
  }

  getSettlement(settlementId: string): SettlementRecordRow | null {
    const row = this.db.prepare("SELECT * FROM settlement_records WHERE settlement_id = ?").get(settlementId) as Record<string, unknown> | undefined;
    return row ? mapSettlementRow(row) : null;
  }

  getSettlementByAuthId(authId: string): SettlementRecordRow | null {
    const row = this.db.prepare("SELECT * FROM settlement_records WHERE auth_id = ?").get(authId) as Record<string, unknown> | undefined;
    return row ? mapSettlementRow(row) : null;
  }

  getSettlementByIdempotencyKey(idempotencyKey: string): SettlementRecordRow | null {
    const row = this.db.prepare("SELECT * FROM settlement_records WHERE idempotency_key = ?").get(idempotencyKey) as Record<string, unknown> | undefined;
    return row ? mapSettlementRow(row) : null;
  }

  updateSettlementRefunded(settlementId: string, refundedMinorUnits: bigint, status: string): void {
    this.db
      .prepare("UPDATE settlement_records SET refunded_minor_units = ?, status = ? WHERE settlement_id = ?")
      .run(refundedMinorUnits.toString(), status, settlementId);
  }

  // ---- refunds (RefundRequest mirror) ----

  insertRefund(record: RefundRecord): void {
    this.db
      .prepare(`
        INSERT INTO refund_requests
          (refund_id, settlement_id, auth_id, from_address, to_address, amount_minor_units,
           tx_hash, block_number, chain_id, status, idempotency_key, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        record.refundId,
        record.settlementId,
        record.authId,
        record.fromAddress,
        record.toAddress,
        record.amountMinorUnits.toString(),
        record.txHash,
        record.blockNumber.toString(),
        record.chainId,
        record.status,
        record.idempotencyKey,
        record.createdAt,
      );
  }

  getRefundByIdempotencyKey(idempotencyKey: string): RefundRecord | null {
    const row = this.db.prepare("SELECT * FROM refund_requests WHERE idempotency_key = ?").get(idempotencyKey) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      refundId: String(row.refund_id),
      settlementId: String(row.settlement_id),
      authId: String(row.auth_id),
      fromAddress: String(row.from_address),
      toAddress: String(row.to_address),
      amountMinorUnits: toBigInt(row.amount_minor_units as string),
      txHash: String(row.tx_hash),
      blockNumber: toBigInt(row.block_number as string),
      chainId: Number(row.chain_id),
      status: String(row.status),
      idempotencyKey: String(row.idempotency_key),
      createdAt: String(row.created_at),
    };
  }

  // ---- disputes (DisputeCase mirror) ----

  insertDispute(record: DisputeRecord): void {
    this.db
      .prepare(`
        INSERT INTO dispute_cases
          (dispute_id, settlement_id, auth_id, reason_code, opened_by_did, amount_minor_units,
           evidence_cids_json, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        record.disputeId,
        record.settlementId,
        record.authId,
        record.reasonCode,
        record.openedByDid,
        record.amountMinorUnits.toString(),
        JSON.stringify(record.evidenceCids),
        record.status,
        record.createdAt,
        record.updatedAt,
      );
  }

  getDispute(disputeId: string): DisputeRecord | null {
    const row = this.db.prepare("SELECT * FROM dispute_cases WHERE dispute_id = ?").get(disputeId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      disputeId: String(row.dispute_id),
      settlementId: String(row.settlement_id),
      authId: String(row.auth_id),
      reasonCode: String(row.reason_code),
      openedByDid: String(row.opened_by_did),
      amountMinorUnits: toBigInt(row.amount_minor_units as string),
      evidenceCids: JSON.parse(String(row.evidence_cids_json)) as string[],
      status: String(row.status),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }

  updateDisputeStatus(disputeId: string, status: string, updatedAt: string): void {
    this.db.prepare("UPDATE dispute_cases SET status = ?, updated_at = ? WHERE dispute_id = ?").run(status, updatedAt, disputeId);
  }

  // ---- nexus receipts ----

  insertNexusReceipt(record: NexusReceiptRecord): void {
    this.db
      .prepare("INSERT INTO nexus_receipts (receipt_id, settlement_id, payload_json, created_at) VALUES (?, ?, ?, ?)")
      .run(record.receiptId, record.settlementId, record.payloadJson, record.createdAt);
  }

  getNexusReceipt(receiptId: string): NexusReceiptRecord | null {
    const row = this.db.prepare("SELECT * FROM nexus_receipts WHERE receipt_id = ?").get(receiptId) as Record<string, unknown> | undefined;
    if (!row) return null;
    return {
      receiptId: String(row.receipt_id),
      settlementId: String(row.settlement_id),
      payloadJson: String(row.payload_json),
      createdAt: String(row.created_at),
    };
  }

  // ---- social post sidecar (SocialPostState; non-settlement) ----

  upsertSocialPostState(input: {
    entityId: string;
    currentState: string;
    previousState: string | null;
    transitionTimestamp: string | null;
    transitionCount: number;
    postId: string | null;
    payloadJson?: string;
    now: string;
  }): void {
    this.db
      .prepare(`
        INSERT INTO social_post_states
          (entity_id, current_state, previous_state, transition_timestamp, transition_count, post_id, payload_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(entity_id) DO UPDATE SET
          current_state = excluded.current_state,
          previous_state = excluded.previous_state,
          transition_timestamp = excluded.transition_timestamp,
          transition_count = excluded.transition_count,
          post_id = excluded.post_id,
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at
      `)
      .run(
        input.entityId,
        input.currentState,
        input.previousState,
        input.transitionTimestamp,
        input.transitionCount,
        input.postId,
        input.payloadJson ?? "{}",
        input.now,
        input.now,
      );
  }

  // ---- EAVT append-only ledger ----

  /**
   * Append facts to the hash-chained ledger. Schema-validated first
   * (GuardedSubstrate mirror). All facts in one call share txTime/txId
   * and are committed atomically. txTime must be non-decreasing relative
   * to the current head.
   */
  appendFacts(facts: readonly EavtFact[], txTime: string, txId: string): StoredEavtEvent[] {
    assertValidFacts(facts);
    return this.withTransaction(() => {
      const head = this.eavtHeadRow();
      if (head && txTime < head.tx_time) {
        throw new Error("EAVT monotonic timestamp violated: tx_time " + txTime + " precedes head " + head.tx_time);
      }
      let prevHash = head ? head.entry_hash : GENESIS_HASH;
      let nextSeq = head ? head.seq + 1 : 1;
      const inserted: StoredEavtEvent[] = [];
      const insert = this.db.prepare(
        "INSERT INTO eavt_events (seq, entity, attribute, value_json, tx_time, tx_id, prev_hash, entry_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const fact of facts) {
        const [entity, attribute, value, factTxId] = fact;
        const valueJson = encodeEavtValue(value);
        const entryHash = eavtEntryHash(nextSeq, entity, attribute, valueJson, txTime, txId, prevHash);
        insert.run(nextSeq, entity, attribute, valueJson, txTime, txId, prevHash, entryHash);
        inserted.push({
          seq: nextSeq,
          entity,
          attribute,
          value: decodeEavtValue(valueJson),
          txTime,
          txId: factTxId === txId ? txId : factTxId,
          prevHash,
          entryHash,
        });
        prevHash = entryHash;
        nextSeq += 1;
      }
      return inserted;
    });
  }

  private eavtHeadRow(): EavtRow | null {
    const row = this.db.prepare("SELECT * FROM eavt_events ORDER BY seq DESC LIMIT 1").get() as unknown as EavtRow | undefined;
    return row ?? null;
  }

  listEavtEvents(options?: { entity?: string; limit?: number; offset?: number }): StoredEavtEvent[] {
    const limit = options?.limit ?? 10000;
    const offset = options?.offset ?? 0;
    let rows: EavtRow[];
    if (options?.entity) {
      rows = this.db
        .prepare("SELECT * FROM eavt_events WHERE entity = ? ORDER BY seq ASC LIMIT ? OFFSET ?")
        .all(options.entity, limit, offset) as unknown as EavtRow[];
    } else {
      rows = this.db.prepare("SELECT * FROM eavt_events ORDER BY seq ASC LIMIT ? OFFSET ?").all(limit, offset) as unknown as EavtRow[];
    }
    return rows.map((row) => ({
      seq: Number(row.seq),
      entity: row.entity,
      attribute: row.attribute,
      value: decodeEavtValue(row.value_json),
      txTime: row.tx_time,
      txId: row.tx_id,
      prevHash: row.prev_hash,
      entryHash: row.entry_hash,
    }));
  }

  eavtHeadHash(): string {
    const head = this.eavtHeadRow();
    return head ? head.entry_hash : GENESIS_HASH;
  }

  /**
   * Recompute the full SHA-256 chain. Detects any tampering with a
   * committed row (value, entity, attribute, tx_time, tx_id, link, or
   * the stored hash itself) because every entry hash is recomputed from
   * its predecessor and compared.
   */
  verifyEavtChain(): EavtChainVerification {
    const rows = this.db.prepare("SELECT * FROM eavt_events ORDER BY seq ASC").all() as unknown as EavtRow[];
    let prevHash = GENESIS_HASH;
    let prevTxTime: string | null = null;
    for (const row of rows) {
      const seq = Number(row.seq);
      if (row.prev_hash !== prevHash) {
        return { ok: false, eventsChecked: seq - 1, headHash: prevHash, firstInvalidSeq: seq, reason: "prev_hash link broken at seq " + seq };
      }
      if (prevTxTime !== null && row.tx_time < prevTxTime) {
        return { ok: false, eventsChecked: seq - 1, headHash: prevHash, firstInvalidSeq: seq, reason: "tx_time decreased at seq " + seq };
      }
      const recomputed = eavtEntryHash(seq, row.entity, row.attribute, row.value_json, row.tx_time, row.tx_id, row.prev_hash);
      if (recomputed !== row.entry_hash) {
        return { ok: false, eventsChecked: seq - 1, headHash: prevHash, firstInvalidSeq: seq, reason: "entry_hash mismatch at seq " + seq };
      }
      prevHash = row.entry_hash;
      prevTxTime = row.tx_time;
    }
    return { ok: true, eventsChecked: rows.length, headHash: prevHash };
  }

  /**
   * Run a multi-table mutation plus its EAVT facts atomically.
   * Facts are validated before the transaction opens.
   */
  transactWithFacts<T>(txTime: string, txId: string, facts: readonly EavtFact[], fn: () => T): T {
    assertValidFacts(facts);
    return this.withTransaction(() => {
      const result = fn();
      const head = this.eavtHeadRow();
      if (head && txTime < head.tx_time) {
        throw new Error("EAVT monotonic timestamp violated: tx_time " + txTime + " precedes head " + head.tx_time);
      }
      let prevHash = head ? head.entry_hash : GENESIS_HASH;
      let nextSeq = head ? Number(head.seq) + 1 : 1;
      const insert = this.db.prepare(
        "INSERT INTO eavt_events (seq, entity, attribute, value_json, tx_time, tx_id, prev_hash, entry_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      );
      for (const fact of facts) {
        const [entity, attribute, value] = fact;
        const valueJson = encodeEavtValue(value);
        const entryHash = eavtEntryHash(nextSeq, entity, attribute, valueJson, txTime, txId, prevHash);
        insert.run(nextSeq, entity, attribute, valueJson, txTime, txId, prevHash, entryHash);
        prevHash = entryHash;
        nextSeq += 1;
      }
      return result;
    });
  }

  // ---- list helpers (durable runtime reads) ----

  listAuthorizations(): AuthorizationRecord[] {
    const rows = this.db.prepare("SELECT * FROM card_authorizations ORDER BY created_at, auth_id").all() as Array<Record<string, unknown>>;
    return rows.map(mapAuthorizationRow);
  }

  listSettlements(): SettlementRecordRow[] {
    const rows = this.db.prepare("SELECT * FROM settlement_records ORDER BY created_at, settlement_id").all() as Array<Record<string, unknown>>;
    return rows.map(mapSettlementRow);
  }

  listDisputes(): DisputeRecord[] {
    const rows = this.db.prepare("SELECT * FROM dispute_cases ORDER BY created_at, dispute_id").all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      disputeId: String(row.dispute_id),
      settlementId: String(row.settlement_id),
      authId: String(row.auth_id),
      reasonCode: String(row.reason_code),
      openedByDid: String(row.opened_by_did),
      amountMinorUnits: toBigInt(row.amount_minor_units as string),
      evidenceCids: JSON.parse(String(row.evidence_cids_json)) as string[],
      status: String(row.status),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));
  }

  listSubstrateAccounts(): SubstrateAccountRecord[] {
    const rows = this.db.prepare("SELECT * FROM substrate_accounts ORDER BY account_id").all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      accountId: String(row.account_id),
      address: String(row.address),
      cardRef: (row.card_ref as string | null) ?? null,
      balanceMinorUnits: toBigInt(row.balance_minor_units as string),
      reservedMinorUnits: toBigInt(row.reserved_minor_units as string),
      updatedAt: String(row.updated_at),
    }));
  }

  listRefunds(): RefundRecord[] {
    const rows = this.db.prepare("SELECT * FROM refund_requests ORDER BY created_at, refund_id").all() as Array<Record<string, unknown>>;
    return rows.map((row) => ({
      refundId: String(row.refund_id),
      settlementId: String(row.settlement_id),
      authId: String(row.auth_id),
      fromAddress: String(row.from_address),
      toAddress: String(row.to_address),
      amountMinorUnits: toBigInt(row.amount_minor_units as string),
      txHash: String(row.tx_hash),
      blockNumber: toBigInt(row.block_number as string),
      chainId: Number(row.chain_id),
      status: String(row.status),
      idempotencyKey: String(row.idempotency_key),
      createdAt: String(row.created_at),
    }));
  }

  listSocialPostStates(): Array<Record<string, unknown>> {
    const rows = this.db.prepare("SELECT payload_json FROM social_post_states ORDER BY entity_id").all() as Array<Record<string, unknown>>;
    return rows.map((row) => JSON.parse(String(row.payload_json)) as Record<string, unknown>);
  }

  // ---- counts (diagnostics) ----

  countRows(table: string): number {
    const allowed = new Set(["substrate_accounts", "card_authorizations", "captures", "settlement_records", "refund_requests", "dispute_cases", "nexus_receipts", "social_post_states", "eavt_events"]);
    if (!allowed.has(table)) {
      throw new Error("countRows: unknown table " + table);
    }
    const row = this.db.prepare("SELECT COUNT(*) AS n FROM " + table).get() as { n: number } | undefined;
    return row ? Number(row.n) : 0;
  }
}

function mapAuthorizationRow(row: Record<string, unknown>): AuthorizationRecord {
  return {
    authId: String(row.auth_id),
    accountId: String(row.account_id),
    payerAddress: String(row.payer_address),
    payeeAddress: String(row.payee_address),
    payeeDid: String(row.payee_did),
    cardRef: String(row.card_ref),
    amountMinorUnits: toBigInt(row.amount_minor_units as string),
    capturedMinorUnits: toBigInt(row.captured_minor_units as string),
    funding: String(row.funding),
    purpose: String(row.purpose),
    status: String(row.status),
    idempotencyKey: String(row.idempotency_key),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapSettlementRow(row: Record<string, unknown>): SettlementRecordRow {
  return {
    settlementId: String(row.settlement_id),
    authId: String(row.auth_id),
    payerAddress: String(row.payer_address),
    payeeAddress: String(row.payee_address),
    amountMinorUnits: toBigInt(row.amount_minor_units as string),
    refundedMinorUnits: toBigInt(row.refunded_minor_units as string),
    funding: String(row.funding),
    txHash: String(row.tx_hash),
    blockNumber: toBigInt(row.block_number as string),
    chainId: Number(row.chain_id),
    asset: String(row.asset),
    status: String(row.status),
    idempotencyKey: String(row.idempotency_key),
    createdAt: String(row.created_at),
  };
}
