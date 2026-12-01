# Engineering admission policy separation

Authenticated engineering qualification now uses a separately configurable, finite admission policy. Production admission defaults are preserved. The authenticated server principal determines the policy; public clients cannot select the engineering lane.

The policy is private, has row level security enabled and cannot be edited by application service credentials. Missing policy fails closed. Existing identity derivation, counters, fixed-window reset behavior and authenticated candidate bindings are preserved.

Provider billing and rate controls, spending protection, production reserves, concurrency and worker limits remain independent and unchanged. No production promotion is included.

Transactional regression checks cover the production hourly boundary, engineering admission past that boundary, the engineering hourly boundary, unknown-principal denial and policy permissions. Tests roll back their fixture changes and issue no provider calls. The migration was applied and the same checks passed afterward.

Known-token successor browser runs completed after the change. Their success establishes admission recovery; it does not certify a fresh blind sample, complete historical evidence or overall release readiness.

Retail admission limits count API requests rather than completed reports. The number of analyses available depends on each report's requests, polling and retries, as well as shared provider capacity and other activity sharing the network identity. Saved snapshots are stored locally in the browser.
