-- Additive append-only evidence registry. No accounting functions or limits change.
-- Apply only after recovery readiness and platform approval are verified.
set local lock_timeout = '2s';
set local statement_timeout = '10s';
create table public.scanner_account_evidence (
 network text not null check(network='solana-mainnet'),
 mint text not null check(mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
 token_account text not null check(token_account ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
 observation_slot bigint not null check(observation_slot>=0 and observation_slot<=9007199254740991),
 observed_at timestamptz not null,
 evidence_hash text not null check(evidence_hash ~ '^[a-f0-9]{64}$'),
 source_sha text not null check(source_sha ~ '^[a-f0-9]{40}$'),
 evidence jsonb not null check(jsonb_typeof(evidence)='object' and octet_length(evidence::text)<=16384),
 inserted_at timestamptz not null default clock_timestamp(),
 primary key(network,mint,token_account,observation_slot,evidence_hash),
 check(coalesce(evidence->>'network'=network and evidence->>'mint'=mint and evidence->>'tokenAccount'=token_account and evidence->>'evidenceHash'=evidence_hash and evidence->>'slot'=observation_slot::text and (evidence->>'observedAt')::timestamptz=observed_at,false)),
 check(coalesce(evidence->>'economicRole' in ('liquidity_pool_vault','bonding_curve_account','burn_account','escrow_account','vesting_account','treasury_account','multisig_controlled_account','protocol_authority','creator_account','ordinary_wallet_account','unresolved_allocation'),false)),
 check(coalesce(evidence->>'verificationStatus' in ('verified_atomic_pool_vault_binding','verified_account_identity','verified_account_control','identity_verified_role_unresolved'),false)),
 check(coalesce(evidence->>'rawBalance' ~ '^(0|[1-9][0-9]{0,19})$' and (evidence->>'rawBalance')::numeric<=18446744073709551615,false)),
 check(coalesce(evidence->>'authority' ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' and length(evidence->>'decoderVersion') between 1 and 160,false))
);
create index scanner_account_evidence_fresh_mint on public.scanner_account_evidence(network,mint,observed_at desc,observation_slot desc);
alter table public.scanner_account_evidence enable row level security;
revoke all on public.scanner_account_evidence from public,anon,authenticated,service_role;
grant select,insert on public.scanner_account_evidence to service_role;
comment on table public.scanner_account_evidence is 'Append-only server-verified account evidence. Identity is not beneficial ownership, withdrawal rights or permanent liquidity locking. Dynamic facts retain their observation scope.';
