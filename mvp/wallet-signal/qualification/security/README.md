# Isolated legacy invoker search-path hardening

This package proposes only `SET search_path TO pg_catalog` for the three existing
zero-argument `public.rc15_validation_{denied,slow,unexpected}` validation fixtures.
Their invoker mode, owner, ACLs, signatures, bodies and results remain unchanged.
No runtime admission RPC, provider policy, principal, credential, scheduler or
production configuration is changed. No function is invoked by the migration.

Forward and rollback SQL verify the exact expected definition fingerprint and
literal body, owner, explicit/effective privileges, invoker mode, empty arguments,
JSONB return, absence of dependents and expected original/mitigated configuration.
They reject drift instead of overwriting it. A postcondition compares all catalog
fields except the sole intended `proconfig` change; any failure aborts all three
changes. Rollback removes only that function-local setting after its own exact
postimage checks. It deletes no functions, evidence or accounting.

The bodies call only PostgreSQL builtins (`jsonb_build_object`, plus the slow
fixture's `pg_sleep`). Current application quota-store RPC names are fixed and do
not reference these fixtures; a read-only dependency inspection found no stored
dependents. This establishes narrow source/catalog scope, not a claim that every
possible external caller has been observed.

Run the test only against a fresh disposable PostgreSQL 17 database named
`doom404_rc15_isolated_test`, on literal `127.0.0.1`, using a fixture superuser:

```sh
SCANNER_TEST_DATABASE_URL=postgresql://postgres:fixture_only@127.0.0.1:55441/doom404_rc15_isolated_test node qualification/security/test-invoker-search-path.mjs
```

The runner refuses other databases, remote hosts and connection query overrides.
It creates synthetic roles/functions/data only in that disposable test cluster.
Fifteen actual PostgreSQL 17.11 checks passed locally: scope/metadata preservation,
result semantics, actual-role denials, slow cancellation, hostile caller search
path, rollback and body/ACL/definer/config/overload drift rejection. Provider calls
and hosted mutations were zero. Existing application suites are not rerun or
counted as new qualification here.

Hosted application requires independent coordinating review and fresh exact
precondition/postcondition readback. This package itself authorizes no hosted
change and closes no aggregate release gate. Leaked-password settings and the
scheduler envelope SECURITY DEFINER mechanism are outside this correction.
