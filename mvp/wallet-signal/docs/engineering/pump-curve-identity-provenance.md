Pump current base-vault identity

Source layout facts: official @pump-fun/pump-sdk 4.3.1, npm gitHead
9841177110c786ff1b01c1b95ac7a253f033603b. Published package declares MIT.
Tarball SHA1 df5b1de557bb67b286a8da545ad296e1cf4d79c0;
SHA512 C39JUoafBMTwv9sKOGxJFakFypsH/C8VJs54xde1Rl1C9Z10i+XMdAJrYMk3CKPUd41RUMu/pM834GUMuOewVA==.
The package does not bundle a LICENSE file. This implementation uses layout and
PDA facts; it does not copy SDK implementation or separately licensed Rust logic.
Pin paths: src/sdk.ts (known lengths and decoder), src/pda.ts (bondingCurvePda),
src/idl/pump.json (discriminator and fields). Unknown206-byte layout abstains.

The reader only operates when an existing bounded current-liquidity candidate
is the exact mint-derived Pump curve. It adds one mint-header discovery and one
finalized three-account batch within the existing candidate count, deadline,
provider guard and budget. There is no blanket mint probing or new catalog lookup.
A changed token program between header and atomic batch safely abstains.
Identity-only observations are persisted using the existing registry contract;
no schema change or migration is required. The existing role bonding_curve_account
and status verified_account_identity distinguish this proof from AMM LP vaults.
Holder authority-only observations remain unresolved until shared atomic proof.

Qualification boundaries

The retained real pump-holder-reward-short receipt independently exercises
Token-2022 curve/ATA derivation. It is not a current raw account snapshot and
cannot qualify atomic identity. Remaining tests use explicitly synthetic account
states. No live provider/application calls were made for this work package.

Independent raw evidence plan (owner executor only, within existing budget):
1. Select already consumed development examples for classic SPL and Token-2022,
   without exposing untouched holdouts. Pin account identities before retrieval.
2. Independently derive curve and ATA from first-party SDK/PDA specification,
   retain mint-header discovery plus the exact finalized [curve, canonicalATA,
   mint] bank response and provider/context/hash/source SHA.
3. An independent decoder, not this production module, must verify owner programs,
   known discriminator/version, mint initialized state, canonical ATA, vault mint,
   authority/state, exact raw balance/supply and all control/extension limitations.
4. Compare autonomous cold/warm facts and restored facts, same-slot Holder and
   Liquidity roles, supply denominator, exclusions, duplicates and contradictions.
5. Obtain negative independently observed accounts where possible: noncanonical
   curve-owned accounts, migrated/closed curves and incompatible layouts. Preserve
   abstentions. Never relabel synthetic mutations as independent real negatives.
6. Report exact denominators; current identity proves neither creator attribution,
   executable quotes, LP redemption, migration, locks nor withdrawal rights.

Generic discovery continuity follow-up

When market, verified creator-origin and verified Holder-role discovery provide
no candidate, staged execution may request the documented mint-bound Pump curve
PDA. This is explicitly an unverified candidate and never enters a registry or
score by itself. The existing server atomic verification remains mandatory.
Missing/non-Pump accounts safely abstain. Fresh restored curve identities and
already attempted pool IDs suppress redundant discovery. The same two-unique-pool
budget and existing scheduler/deadlines remain in force; no extra fan-out begins.
