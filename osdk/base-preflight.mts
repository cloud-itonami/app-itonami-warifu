// Live read-only Base mainnet preflight (AWAI-4638). Separate entry point
// so the offline test suite never depends on the network.
// Run: node base-preflight.mts (tsx-free; Node 24+ type stripping via .mts)
import { probeBaseMainnetReadonly, assertPreflightSnapshotOk } from "./base-mainnet-x402.mts";

const snap = await probeBaseMainnetReadonly();
assertPreflightSnapshotOk(snap);
process.stdout.write(JSON.stringify(snap, null, 2) + "\n");
