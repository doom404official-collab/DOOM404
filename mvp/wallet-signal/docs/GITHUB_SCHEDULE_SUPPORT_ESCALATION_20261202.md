# Ready for owner submission — not sent

Submit through https://support.github.com/contact using the repository owner's existing account. No credentials, tokens or billing information need to be attached.

Subject: Enabled default-branch Actions schedules produce no recent run records across repository

Repository: https://github.com/doom404official-collab/DOOM404 (personal-account owner)
Workflow: .github/workflows/scanner-historical-continuation-trigger.yml
Default branch: main
Verified main commit: 84aadf01264a89082d458bb8066f5ce39107b377
Source tree: 13fdb6335f15fda3c3ef108a962a67daf85994b9
Schedule: 2-59/5 * * * *
Investigation date: 2 December 2026

The workflow is present on main, visible in Actions and enabled. Repository Actions settings allow all actions/reusable workflows. No Actions policies are configured. Recent commits establish repository activity. The account shows available included execution allowance and no observed billing failure. Manual dispatches work, but these are not evidence of schedule delivery. No schedule run is returned for current main or preceding main c72bdf81a5a280a3c71b97b7ae4b6df268e04aa7 with the workflow-runs event=schedule filter.

The repository-wide native Actions event:schedule list's newest reviewed entries are:
- Run39752751653, holder worker#315,22October2026 09:05UTC, success.
- Run39751887367, creator worker#119,22October2026 08:59UTC, success.
- Run39748276525, evidence validation#265,22October2026 08:30UTC, success.

The older holder/creator workflows also remain enabled. There is no visible recent scheduled run to classify as queued, skipped or cancelled. We cannot determine whether GitHub internally generated/dropped an event before run creation. We have not established an incident or backend cause and will not make further speculative cron edits.

Please inspect:
1. Internal cron registration and schedule recognition for these enabled main-branch workflows.
2. Effective scheduled actor identity and eligibility, including suspension/deprovisioning or any required actor reassignment.
3. Any inactivity disablement, account/repository schedule suppression, abuse/rate restriction or execution allowance restriction.
4. Last successful event generation/enqueue, suppression/drop timestamps and reasons, and whether an incident correlates with the missing run records.
5. A supported corrective action and how to independently verify automatic event delivery afterwards.

Our worker targets a protected engineering preview. Please do not run it or request its credentials. Production promotion is not authorized. We can supply redacted settings screenshots through the secure support case if needed.


Update after isolated CI: manual run46929245080 on engineering sourcecb9985ea047e56cbf5935ab2159441946d89db4a completed successfully on2December2026 (4301regressions and66PostgreSQL checks). Every live worker job was skipped. This is not automatic event evidence. A connector commit/event run-list query returned empty even for this known manual run, so those negative API-wrapper results must not be treated as conclusive run absence. The native workflow UI still provides the independently observed manual-only history. Please prioritize native scheduler/backend telemetry rather than the wrapper's negative result.
