# Android Creator Intelligence investigation — 30 November 2026

Supplemental owner-supplied case `ANDROID-CREATOR-20261130-HT6`. This case is excluded from the frozen blind sample. No original attempt, failure, gate verdict, scoring weight or production deployment was changed.

Mint: `Ht6NzHQ2fhsbV8DFBEGuQcWRoTroNcuLrhY8JdNU4wvw` (Fortnite 2). Attributed launch creator: `bwamJzztZsepfkteWRChggmXuiiCQvpLqPietdNfSXa`. Candidate examined: `e6063a41a29f2076a7a8e14ef6979135779e46b5`.

## Findings

| Evidence | Exact observation |
| --- | --- |
| Launch acquisition, slot 475134112 | 176,989,690.673615 tokens purchased for 6 SOL via Pump `buyExactQuoteInV3`, into seeded account `HbR6iawLHfLtcNJd3sMeFdEGebiuyGqntiJW5nZY5Cqv`. System create-with-seed, token initialization, creator signer, typed trade event, program PDAs, token settlement and native consideration reconcile. The billion-token mint goes to the protocol curve, not to the creator wallet. |
| Reported sale, slot 475134122 | 8,849,484.533680 tokens sold via `sellV3`; 0.469163169 SOL sale consideration. Account moves from 176,989,690.673615 to 168,140,206.139935 tokens. Complete independent finalized base64 receipt confirms the existing classification. |
| Later sale, slot 475134170 | 105,970,265.670672 tokens sold via `sellV3`; 9.478384277 SOL consideration. Account moves from 105,970,265.670672 to zero. Complete independent finalized base64 receipt verifies this additional sale. |
| Current direct holdings | Independent finalized owner/mint lookup returns no accounts at slot 475642696; historical source account is absent at slot 475642659. No linked-wallet conclusion. |

The launch receipt was already retrieved and retained. The decoder rejected it with `trader_base_opening_unverified`: its zero-opening check supported System `createAccount` but excluded `createAccountWithSeed`. Thus this acquisition omission is a generic parser limitation, not absence of a purchase, incorrect mint/creator attribution, or loss of an accepted purchase during persistence.

The launch creator argument is authenticated separately from the protocol's holder-reward fee-recipient PDA. Neither implies beneficial ownership of other wallets. The independently reviewed sale signer and token-account owner match the attributed launch creator.

Pagination is a separate limitation: three ascending 12-transaction pages stopped at `token_account_page_budget_exhausted`, with cursor `475134123:253`, `paginationRemaining=true`, and `addressWindowExhausted=false`. Forty-two processed signatures do not establish complete history. The later verified sale lies beyond that retained window. The source account's subsequent closure explains why current account enumeration cannot discover it; retained historical association preserves its address.

## Scoring verification

The approved formula remains unchanged: direct exposure contributes up to 60 points; historical dispositions contribute up to 40 points using the fixed verified purchase baseline. No fabricated denominator or extra risk penalty is added.

| Ledger replay | Creator risk | Coverage |
| --- | --- | --- |
| Original retained ledger: no purchases, first sale only, zero current holdings | 0 | 60% |
| Recovered purchase plus first sale: 5% of purchase baseline | 4 | 60% |
| Recovered purchase plus both independently verified sales: over 50% of purchase baseline | 40 | 60% |

Zero was reproducible for the incomplete inputs, but it does not represent the evidence recovered in this investigation. Forty is an offline bounded-evidence replay, not a hosted replacement report or lifetime selling percentage. Further recovered purchases could change the fixed verified purchase baseline. The disposition criterion remains incomplete and does not earn its 40% coverage merely because adverse evidence was found.

## General correction and validation

The correction recognizes deterministic System seeded account birth only after matching the derived address, bounded seed, token-account size, owner, positive safe rent, zero prior lamports, and explicit compatible token initialization. Native actor accounting includes seeded-account rent. Existing trade, signer, typed-event, PDA, custody and settlement checks remain mandatory. Producer v8 and history decoder epoch v25 force compatible replay while preserving v7 archive proofs. No mint, creator or transaction identity appears in production correction logic.

Generated V2/V3 fixtures exercise seeded acquisition and reject altered seed, base, owner, size and rent. Existing cashback and archive tests retain their economic expectations. Full regression validation is recorded in `validation.json`.

## Remaining qualification

Full historical continuity is **not verified**. Between first-sale close and later-sale opening there is a net reduction of 62,169,940.469263 tokens. It is not classified as a sale or transfer from subtraction. Intervening gross flows and later acquisitions remain to be individually recovered and verified. Account absence does not establish the exact close transaction; the full close response and fresh launch response were truncated by the connector. Those partial responses are not admitted as complete independent receipts. The complete retained launch receipt is explicitly distinguished from fresh independent sale receipts.

The protected candidate's read-only creator endpoint returned `SERVER_AUTH_REQUIRED` during this session, preventing hosted correction acceptance. No server authorization or security control was altered. The correction is separately checkpointed for successor qualification; the existing candidate and frozen blind attempts remain unchanged.

Owner Android acceptance: Overview, Holders and Liquidity provisionally accepted; final physical Android acceptance remains pending.

## Successor engineering closure — 30 November 2026

Published investigation tree `4a3d6b0edaacdc87fd3c1a11f2d744843785c78a` exactly matches the tested local investigation source. The correction was integrated onto newer release source `19082714969b4e4590f643c5376df44031fe5415`, preserving its variable-account holder-reward origin correction. Revision 27 ensures fresh revision-26 cached reports are reassessed; decoder epoch 26 revisits historical pages while retaining immutable evidence.

The intervening account window was independently retrieved in 61 finalized signature pages: 1,218 signatures, 54 successful receipts and 1,164 failed transactions. All 54 successful base64 receipts were retained and checked; 45 leave the bound account unchanged. The nine remaining receipts prove `sellV3` sales totaling exactly **62,169,940.469263 tokens**, with **5.541332994 SOL** consideration. Their raw pre/post token balances form a continuous chain from 168,140,206.139935 to 105,970,265.670672. This resolves the formerly unclassified net reduction through individual receipt proofs, not subtraction. See `intervening-window-review.json`. These are supplemental forensic records; no runtime evidence or blind record was manually seeded. This bounded account-window reconciliation does not certify complete wallet lifetime history.

The original purchase and eleven observed sales reconcile to 176,989,690.673615 tokens. The approved bounded creator score remains 40/100 at 60% coverage; adverse evidence alone does not award history-completeness coverage. Holding the original Android inputs fixed (Security 0, Holder 2, Liquidity 58.45), creator 40 produces Overall **29.06** under unchanged 15/30/35/20 weights; original overall coverage remains **70.75%** if attribute coverage is unchanged. These are offline expected values, not hosted acceptance.

Generic coverage now exercises classic SPL and Token-2022, Pump V2/V3, deterministic seeded births, ordinary births and associated-address births with explicit System/token initialization. Invalid seed/base/program/size/rent remains rejected. Direct DBC's analogous createAccount-only birth limitation was corrected with the same deterministic proof and its existing classic-SPL, exact-size, account-order, native-rent, WSOL-refund and swap-settlement checks; Token-2022 DBC remains unsupported. Native sale accounting separates valid seeded rent from proceeds. The new DBC producer is v2; v1 archive proofs remain accepted. LaunchLab already accepts seeded user accounts based on bound account balances; its protocol pool PDAs remain distinct from user seeded addresses.

Read-only retained-runtime audit found three observations containing seeded creation (this case plus two other tokens). The six retained receipts for the other two do not establish another omission due to this opening defect: one LaunchLab purchase remains accepted, one transaction has zero target delta, and four remain unsupported trade layouts. This limited retained-cache audit does not certify all historical assessments or unsupported mechanisms.

Protected Vercel access succeeded, but e606's application returned SERVER_AUTH_REQUIRED before any provider calls: live engineering principal was still bound to 15f22d6 / dpl_4bFjTHHe8tDBvTF8Ja6ZjAgqMqiB. Exact candidate rebinding and hosted cold/warm output remain separate acceptance steps. Credentials, expiry, privileges, quotas and production are unchanged.
