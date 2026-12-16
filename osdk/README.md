<!-- Auto-generated from osdk/ontology.mts + osdk/ontology.oac.kotoba. Do not hand-edit. -->
# cloud-itonami/app-itonami-warifu — Palantir OSDK & Kotoba OaC

- **Ontology RID**: `ri.ontology.main.ontology.cloud-itonami-app-itonami-warifu-v1`
- **Display Name**: Warifu Card Settlement Ontology
- **Verification State**: `hypothesis`
- **Canonical Interface**: `gov.DomainGovernedArtifact` (zero local interface duplication)
- **Canonical Parent Target**: `oac.SekaiShushuDomain`
- **Cross-Ontology Links (2)**: `warifuCardSettlementToRepositoryAnchor` -> `gov.RepositoryAnchor`, `warifuCardSettlementToCanonicalParent` -> `oac.SekaiShushuDomain`
- **Indexed Markdown Artifacts**: 5 (`osdk/docs-manifest.oac.kotoba`)

## Local ObjectTypes (6)
- `CardAuthorization` (PK: `entityId`) — A zero-fee card authorization record governed by the warifu lexicon, binding VALIDATE_ONLY admission to VALIDATE_AND_EXECUTE via a SHA-256 validation digest.
- `DisputeCase` (PK: `entityId`) — A dispute record filed against a card authorization, tracked through the warifu dispute lexicon lifecycle.
- `RefundRequest` (PK: `entityId`) — A refund request record governed by the warifu refund lexicon, initiating reversal of a settled or authorized transaction.
- `SettlementRecord` (PK: `entityId`) — A settlement record capturing the final clearing and funding of a card authorization through the warifu settle lexicon.
- `SocialPostState` (PK: `entityId`) — A state machine record tracking the lifecycle of a social post within the warifu social methods module.
- `UsdcSubstrate` (PK: `entityId`) — A USDC substrate balance record managed by the warifu substrate module, tracking on-chain ERC-20 balances.
