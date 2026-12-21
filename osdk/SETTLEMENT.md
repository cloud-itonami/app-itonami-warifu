# Warifu real settlement logic, durable store, and Anvil rehearsal (AWAI-4632)

## Files

| File | Role |
| --- | --- |
| `eavt-schema.mts` | TypeScript mirror of `src/warifu/cells/eavt_schema.kotoba` (zero-fee, T+0, kind/funding/status invariants). |
| `sqlite-store.mts` | Durable store on Node `node:sqlite` (`DatabaseSync`), WAL + `synchronous=FULL`, append-only SHA-256 hash-chained `eavt_events`. |
| `domain.mts` | Mirrors `authorize/capture/settle/refund/dispute` cells + `guarded_substrate` + `substrate/usdc.kotoba` refusals. Read-only functions: `getSubstrateBalance`, `getAuthorizationState`, `listEavtEvents`, `verifyEavtChain`, `reconcileNexusX402Receipt`. |
| `usdc-rail-adapter.mts` | Pure ABI encoder/decoder (ERC-20, EIP-3009) + loopback-only JSON-RPC client for chain 31337. |
| `contracts/MockUsdc.sol` | Minimal ERC-20, `decimals()==6`, zero imports, `forge build --offline`. |
| `domain.test.mts` | Offline SQLite domain tests (no Anvil needed). |
| `anvil-rehearsal.test.mts` | Live Anvil 31337 end-to-end rehearsal. Skips with an explicit message when `anvil`/`forge` are absent. |

## Invariants (fail-closed)

- Zero merchant fee (`merchant_fee_bps = network_assessment_bps = interchange_bps = 0`); `gross === merchant_net` exactly.
- Debit-only: `funding: credit` throws `CREDIT_FUNDING_UNSUPPORTED`.
- Unresolved payee: null / zero-address / invalid Ethereum address throws `UNRESOLVED_PAYEE`; no fallback address is ever substituted.
- Non-negative substrate guard: authorize reserves, capture <= authorized, settle moves the exact captured amount once (double-settle refused), refund <= settled remaining with `payerDelta + payeeDelta === 0`, dispute transitions are monotonic with schema-validated EAVT facts.
- Zero raw PAN: only a tokenized `cardRef` is persisted.

## Commands

```sh
pnpm run check        # verify-sdk + typecheck + osdk/domain tests (CI-safe, no Anvil needed)
pnpm run test:anvil   # live loopback Anvil 31337 rehearsal (needs anvil + forge)
```

Disk safety: run with `TMPDIR` and the pnpm store on Extreme SSD, never on `/`.

## Owner gates that remain (`requiresOwner: true`)

- `BASE-MAINNET-REAL-MONEY-KEY-CUSTODY` — Base Mainnet (8453) / live USDC / live Stripe / private-key custody. The rail adapter throws `BaseMainnetGateError` for any `chainId !== 31337` and refuses non-loopback RPC.
- Production `payout` enablement and any real-money settlement beyond the loopback mock rehearsal.

`SocialPostState` is unchanged in `ontology.mts` and persisted only as a non-settlement sidecar table (`social_post_states`); it plays no role in settlement.
