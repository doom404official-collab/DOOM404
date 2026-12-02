# GitHub automatic schedule investigation — 2 December 2026

Continuation of cf610bf. No cron, scheduler, credentials, admission limits, billing or deployment configuration changed during this investigation. Manual dispatches remain excluded from automatic execution evidence. Production release remains NO-GO.

## Findings

| Check | Evidence inspected | Result and limits |
|---|---|---|
| Repository Actions permissions | Owner Settings / Actions / General | PASS: Allow all actions and reusable workflows selected; Actions not disabled. Default token has read contents/packages. No permission change made. |
| Workflow enablement | Historical, holder and creator workflow UI | Enabled; menu offers Disable workflow. This establishes UI enablement, not internal scheduler registration. |
| Default branch registration | Main 84aadf01264a89082d458bb8066f5ce39107b377; tree13fdb6335f15fda3c3ef108a962a67daf85994b9; registered workflow UI | PASS file present with approved cron2-59/5. Backend schedule recognition NOT VERIFIED; no further speculative cron edits. |
| Actor eligibility | Signed-in owner; functioning account/settings; prior successful manual runs | Account usable; no suspension banner observed. Internal schedule actor eligibility/suspension/deprovisioning NOT VERIFIED. Successful manual dispatch does not establish scheduler eligibility. |
| Inactivity | Recent main/engineering commits; latest other schedule22Oct | Recent activity contradicts a simple60-day repository inactivity explanation. No explicit inactivity-disabled workflow banner observed. |
| Service status/delays | GitHub Status and official troubleshooting guidance | No relevant incident identified in reviewed status. Delays/dropped events are documented possibilities, not a verified cause for this repository. Internal queue/drop telemetry unavailable. |
| Runner availability | Settings / Actions / Runners; preserved successful manual runs | No self-hosted runners configured. Workflow uses hostedubuntu-24.04. Manual execution proves prior availability only; current numeric pool capacity NOT VERIFIED. No scheduled run record exists to attribute failure to runner queueing. |
| Organization restrictions | GitHub installed-account metadata and account settings | Owner is a personal account, not organization. Organization-level restrictions N/A. Account Actions Policies page has no policies. |
| Execution allowances | Owner Billing / usage | GitHub Free; December gross$1.25, included discount$1.25, Actions billable$0; included compute$0/$12 and storage0GB/0.5GB. No observed allowance exhaustion or payment blocker. No spending change. |
| Other schedules | Repository Actions event:schedule filter | Latest visible scheduled run39752751653 holder#315,22Oct2026 09:05UTC, success; creator39751887367 08:59UTC; evidence39748276525 08:30UTC. Absence is repository-wide among reviewed workflows, not confined to historical trigger. |
| Absent versus queued/skipped/cancelled | Native event:schedule list; connector event=schedule query on84aad and predecessorc72bdf81a5a280a3c71b97b7ae4b6df268e04aa7 | Both SHA queries returned empty arrays. Historical workflow UI has9 manual runs only. No schedule run record observed; no basis to call these queued, skipped or cancelled. This does not prove an internal event was never generated before run creation. |

**Verified fault boundary:** schedule-to-run creation is not observable for recent default-branch commits across reviewed workflows. Worker execution, provider throttling and runner job logic cannot explain a nonexistent run record. **Underlying GitHub cause remains NOT ESTABLISHED.** No configuration change is justified by a proven cause yet.

Legacy enabled workflows are not safe fallback targets: holder cron5,17,29,41,53 targets an older unrelated preview; creator cron23 checks out a feature branch. Neither was dispatched, accessed or modified. Their enabled state must be included in any future single-scheduler activation review.

## Escalation package (draft, not sent)

Ask GitHub support to inspect repository schedule registration and event-to-run creation for historical continuation workflow on main84aadf01264a89082d458bb8066f5ce39107b377 and other enabled schedules since22Oct2026. Request effective scheduler actor identity/eligibility, inactivity-disable status, scheduler suppression/rate/abuse decisions, last cron registration and enqueue/drop timestamps, applicable account allowance restrictions, and incident correlation. Supply workflow path and public run IDs above. Do not include secrets. Sending this request requires owner instruction; no message was sent.

## Preservation and current qualification

Controlled run46878817593 and negative-auth46879300213 remain immutable evidence. Latest read-only provider snapshot2026-12-02T16:06:44Z retained maximum debit7464; no new worker dispatches attributable to automatic scheduling. Original16 investigations:5 distinct attempted /8 attempts;10 currently eligible. Attempted-and-eligible2, attempted-ineligible3, unattempted-eligible8, unattempted-ineligible3. All16 remain in cohort progress artifact; eligibility is not a replacement denominator.

Alchemy controlled tick17 logical calls/17HTTP,830CU/830 admission throughput units, native5800→6630 reconciled. Cumulative prior710CU uncertain reservations remain; prior Helius1-credit residual remains. Sustained throttling absence, fairness, successor independent A-worker-B retrieval and saved report immutability remain NOT VERIFIED.

## Existing-infrastructure alternatives

Supabase read-only inspection: pg_cron1.6.4 and pg_net0.20.4 available but not installed; cron/net schemas absent. Vault0.3.1 installed; vault.secrets count0 (metadata only, no decrypted reads). No new credential created or retrieved.

Direct pg_net credential-bearing requests are **NOT QUALIFIED**. Upstream installed-candidate tagv0.20.4, commit698fb055f666366a78c112b0578b0a5652ddbcfa: src/core.c init_curl_handle enables CURLOPT_FOLLOWLOCATION; sql/pg_net.sql queues headers JSON in an unlogged table and upstream grants net tables to PUBLIC. Actual Supabase extension ACLs would need isolated verification; upstream grants are not claimed as existing live grants. Redirect following violates the worker trigger's no redirect credential forwarding requirement. Unlogged queue/response storage is not a durable attempt ledger.

A hardened existing-platform relay is a conditional design, not an approved activation: pg_cron/pg_net invokes a narrowly authenticated relay without exposing worker credentials to its queue. Relay uses securely provisioned secrets, exact preview/runtime preflight, redirect manual/error, bounded deadline, no retries, and the existing admitted worker endpoint. It requires qualification of relay credential storage, ACLs, existing allowance, endpoint authentication, replay resistance, durable per-tick result accounting and provider debit correlation. Provisioning secrets must use intended secure owner paths, never chat. No relay exists or was deployed by this investigation.

Before any alternative activation: fail closed on expired authorization, identity mismatch, authentication failure, repeated503/429, missing provider policies and accounting discrepancies. Preserve admission concurrency/production reserves; never infer recovery fromHTTP200 alone. Disable GitHub trigger variable first and verify drain/no in-flight tick; evaluate enabled legacy schedules explicitly. Prove shared exclusion/lease behavior before enabling one replacement schedule. Rollback disables replacement first, allows leases to drain/expire, and preserves all evidence, attempts, cursors and debits. Never enable both schedulers. No production relay/configuration change or paid service is authorized by this design.

## Independent Universal Engine progress

Added offline100-case record consistency auditor and6 focused synthetic contract tests. It enforces original100 unique mints, approved eight-stratum denominator, scoped independent labels/receipt hashes, unique event IDs, failed-attempt recall accounting and10-second timing records. It cannot authenticate reference receipts and always returns releaseReady:false. These tests are not100-token live qualification or evidence of precision/recall. First local test pass exposed duplicate synthetic fixture identifiers (3failures); corrected fixture and retained this record. Final6/6PASS plus syntax check. No scoring, runtime intelligence or production behavior changed.

References: https://docs.github.com/en/actions/how-tos/troubleshoot-workflows ; https://www.githubstatus.com/ ; https://supabase.com/docs/guides/functions/schedule-functions ; https://supabase.com/docs/guides/cron ; https://github.com/supabase/pg_net/tree/v0.20.4
