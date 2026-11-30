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
