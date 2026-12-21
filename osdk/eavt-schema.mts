// warifu EAVT datom schema — TypeScript mirror of
// src/warifu/cells/eavt_schema.kotoba (ADR-2605302000 / ADR-2605262130).
//
// Cells emit facts as [E A V T] tuples; this module is the single definition
// of which warifu/* attributes exist and which value types / invariants
// they carry. The guarded write path runs assertValidFacts on EVERY write
// before persisting, so malformed or fee-leaking datoms never reach the
// ledger.
//
// Invariants mirrored 1:1 from the canonical .kotoba schema:
//   warifu/fee_usdc  == 0      (zero merchant fee, always)
//   warifu/finality  == T+0    (T+0 settlement finality, always)
//   warifu/kind      in {auth_hold, capture, settlement, refund, dispute}
//   warifu/funding   in {debit, credit}  (domain layer refuses credit)
//   warifu/status    in {open, evidence, chigiri, resolved, absorbed}

export type EavtValue = string | number | bigint;

/** A single EAVT fact: [entity, attribute, value, txId]. */
export type EavtFact = readonly [entity: string, attribute: string, value: EavtValue, txId: string];

export const EAVT_KINDS = ["auth_hold", "capture", "settlement", "refund", "dispute"] as const;
export const EAVT_FUNDINGS = ["debit", "credit"] as const;
export const EAVT_DISPUTE_STATUSES = ["open", "evidence", "chigiri", "resolved", "absorbed"] as const;

type ValueKind = "str" | "int";

interface AttrSpec {
  readonly kind: ValueKind;
  readonly predicate?: (value: EavtValue) => boolean;
}

const isIntValue = (value: EavtValue): boolean =>
  typeof value === "bigint" || (typeof value === "number" && Number.isInteger(value));

const asBigInt = (value: EavtValue): bigint => (typeof value === "bigint" ? value : BigInt(value));

export const EAVT_ATTRS: Readonly<Record<string, AttrSpec>> = {
  "warifu/kind": { kind: "str", predicate: (v) => (EAVT_KINDS as readonly string[]).includes(v as string) },
  "warifu/card_token": { kind: "str" },
  "warifu/amount_usdc": { kind: "int", predicate: (v) => asBigInt(v) >= 0n },
  "warifu/remaining_usdc": { kind: "int", predicate: (v) => asBigInt(v) >= 0n },
  "warifu/funding": { kind: "str", predicate: (v) => (EAVT_FUNDINGS as readonly string[]).includes(v as string) },
  "warifu/purpose": { kind: "str" },
  "warifu/merchant_did": { kind: "str" },
  "warifu/fee_usdc": { kind: "int", predicate: (v) => asBigInt(v) === 0n },
  "warifu/note": { kind: "str" },
  "warifu/auth_id": { kind: "str" },
  "warifu/settlement_id": { kind: "str" },
  "warifu/finality": { kind: "str", predicate: (v) => v === "T+0" },
  "warifu/tx": { kind: "str" },
  "warifu/reason_code": { kind: "str" },
  "warifu/opened_by": { kind: "str" },
  "warifu/status": { kind: "str", predicate: (v) => (EAVT_DISPUTE_STATUSES as readonly string[]).includes(v as string) },
  "warifu/evidence_cid": { kind: "str" },
};

function typeName(value: unknown): string {
  if (typeof value === "string") return "str";
  if (typeof value === "bigint") return "int";
  if (typeof value === "number") return Number.isInteger(value) ? "int" : "float";
  if (typeof value === "boolean") return "bool";
  if (value === null) return "NoneType";
  return typeof value;
}

export function validateFacts(facts: readonly EavtFact[]): string[] {
  const violations: string[] = [];
  facts.forEach((fact, i) => {
    if (!Array.isArray(fact) || fact.length !== 4) {
      violations.push("[" + i + "] not a 4-tuple (E,A,V,T): " + JSON.stringify(fact));
      return;
    }
    const [entity, attribute, value, txId] = fact;
    if (typeof entity !== "string" || typeof txId !== "string") {
      violations.push("[" + i + "] E and T must be str (entity id / tx): " + JSON.stringify(fact));
    }
    const spec: AttrSpec | undefined = EAVT_ATTRS[attribute];
    if (!spec) {
      violations.push("[" + i + "] unknown attribute '" + attribute + "'");
      return;
    }
    const typeOk = spec.kind === "str" ? typeof value === "string" : isIntValue(value);
    if (!typeOk) {
      violations.push("[" + i + "] '" + attribute + "' expects " + spec.kind + ", got " + typeName(value) + "=" + String(value));
      return;
    }
    if (spec.predicate && !spec.predicate(value)) {
      violations.push("[" + i + "] '" + attribute + "' invariant violated: value=" + String(value));
    }
  });
  return violations;
}

export class EavtSchemaError extends Error {
  readonly code = "EAVT_SCHEMA_VIOLATION" as const;
  readonly violations: readonly string[];
  constructor(violations: readonly string[]) {
    super("EAVT schema violations:\n  " + violations.join("\n  "));
    this.name = "EavtSchemaError";
    this.violations = violations;
  }
}

export function assertValidFacts(facts: readonly EavtFact[]): void {
  const violations = validateFacts(facts);
  if (violations.length > 0) {
    throw new EavtSchemaError(violations);
  }
}

export function encodeEavtValue(value: EavtValue): string {
  if (typeof value === "bigint") {
    return JSON.stringify({ $bigint: value.toString() });
  }
  return JSON.stringify(value);
}

export function decodeEavtValue(valueJson: string): EavtValue {
  const parsed: unknown = JSON.parse(valueJson);
  if (parsed !== null && typeof parsed === "object" && "$bigint" in parsed) {
    return BigInt((parsed as { $bigint: string }).$bigint);
  }
  return parsed as EavtValue;
}
