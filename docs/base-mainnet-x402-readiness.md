# Base Mainnet / x402 USDC readiness (AWAI-4638)

Preparation only. No mainnet transaction was broadcast, no live deploy or DNS change was made, and BASE_MAINNET_LIVE_ENABLED remains false by default. Live settlement stays fail-closed behind evaluateBaseMainnetGate in osdk/base-mainnet-x402.mts, with requiresOwner true in every result.

## Live read-only probe snapshot

- Observed at UTC 2026-12-21T12:31:26.507Z.
- RPC https://mainnet.base.org with read-only calls only.
- eth_chainId is 0x2105 (8453, Base Mainnet).
- eth_blockNumber is 0x45eeb8f (73329551).
- Canonical Base USDC 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 returns symbol USDC, name USD Coin, and decimals 6.
- GET https://x402.nexus/health returned HTTP 200 with ok true and service nexus-x402.
- GET https://x402.nexus/.well-known/x402 returned HTTP 200 advertising networks base and base-sepolia, facilitator verify and settle URLs, v2 supported/verify/settle URLs, and asset USDC at the canonical Base address with network base and decimals 6.
- SHA-256 of the stable-JSON probe snapshot is ca6bec9bf31282a2d419277370d46fa46a369fa8ab1ca7a1f776785d67b3bba5.
- Re-run the probe with pnpm run preflight:base in osdk. The offline test suite never touches the network.

An earlier independent probe at 2026-12-21T12:27:22Z confirmed the same chain and token pin at block 0x45ee6cf with snapshot SHA-256 786cc0a4ae8e74d64bfa50b5b9cdc81260a991ad83c6c7b0c3a0ffca252a.

## What warifu now provides

Canonical constants cover the Base USDC address, the Transfer event topic, and EIP-3009 domain and event metadata. verifyBaseUsdcReceipt performs keyless verification. It requires status 0x1, a Transfer log emitted by the canonical USDC contract, the exact payer, the exact allowlisted seller treasury payee, a value at or above minAmountMinorUnits, and confirmations at or above minConfirmations. Accepted hashes enter a durable SQLite replay_guard table in WAL mode, so replays fail across restarts. evaluateBaseMainnetGate enforces the seller allowlist, per-transaction cap, daily rolling cap, and circuit breaker fail-closed. The nexus adapter provides buildNexusVerifyRequest, parseNexusSettlementResponse, and verifyPaymentEndToEnd, which POSTs only to /verify and reads the receipt over public RPC, never calling /settle and never broadcasting. Clean re-exports live in osdk/runtime.mts, and the Anvil 31337 rehearsal rail is unchanged.

## Readiness checklist

| Item | State | Evidence |
|------|-------|----------|
| Canonical Base USDC pin verified live | Done | Probe above and assertPreflightSnapshotOk |
| Keyless receipt verifier and replay guard | Done | base-mainnet-x402.test.mts, 7 new tests, 17 total pass |
| Nexus verify contract aligned | Done | Adapter plus offline fetch-injected test |
| Anvil rehearsal unbroken | Done | pnpm run test:anvil passes 1 of 1 |
| Live gate defaults fail-closed | Done | evaluateBaseMainnetGate with empty input is not ready |
| Dedicated Base treasury in host keystore | Owner step | ADR-0093 reference and public address only |
| Spend caps approved | Owner step | Per-transaction and daily caps in gate input |
| Legal check recorded | Owner step | Track 5 / AWAI-4639 pointer required by gate |
| BASE_MAINNET_LIVE_ENABLED true | Not set | Deliberately left off |

## nexus-x402 gaps (observed, not changed here)

wrangler.jsonc still sets STORAGE_BACKEND to r2 as the legacy backend under ADR-0007, and migration is out of scope for this readiness PR. REGISTRY_HEAD_ADDRESS and BASE_RPC_URLS remain commented out, so chain-side registry reads stay off until configured. V2 settlement is advertised as settler upstream, so warifu verifies receipts keylessly and does not depend on a warifu-held settlement key, and any future warifu-side settlement custody stays an owner gate under ADR-0093.

## Single minimal owner step to go live

Register the dedicated low-cap Base treasury public address in the host keystore with public address and key reference only, approve the per-transaction and daily spend caps, and record the Track 5 legal check at AWAI-4639. Then set BASE_MAINNET_LIVE_ENABLED true with those values passed to evaluateBaseMainnetGate. Until then the gate returns readyForLive false with requiresOwner true.
