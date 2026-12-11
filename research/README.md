# Phil post-quantum wallet research

This branch publishes the PQ-01–PQ-18 research checkpoints, results and Claude reviews. It is a research prototype, not a production wallet or a migration tool for real funds.

Start with [ROADMAP-STATUS.md](ROADMAP-STATUS.md) for current status and [pq-18/REVIEW08-RESPONSE.md](pq-18/REVIEW08-RESPONSE.md) for the latest changes. Earlier milestone documents and review manifests are retained as historical evidence; a newer implementation may intentionally differ from a reviewed hash.

## Reproduce the disconnected PQ-18 checks

The recorded local runs use Node 22.14.0; Claude's independent runs use Node 22.23.5 on Linux. Install the two pinned research dependency sets from the repository root:

```sh
npm ci --prefix research/pq-01 --ignore-scripts --no-audit --no-fund
npm ci --prefix research/pq-07 --ignore-scripts --no-audit --no-fund
```

Then run:

```sh
node research/pq-18/tests.cjs
node research/pq-18/evidence-tests.cjs
node research/pq-18/assembler-tests.cjs
node research/pq-18/assembler-flow-tests.cjs
node research/pq-18/inclusion-tests.cjs
node research/pq-18/authority-tests.cjs
node research/pq-18/plan-tests.cjs
node research/pq-18/plan-crash-tests.cjs
node research/pq-18/sealed-journal-tests.cjs
node research/pq-18/sealed-crash-tests.cjs
```

These use throwaway local fixtures. The assembler-flow suite explicitly replaces acquisition dependencies with stand-ins and does not demonstrate real retry readiness. Actual pending-pool state remains unknown. The process-crash suites intentionally stop their own child processes; they do not establish power-loss or reboot behavior.

Tests write their result files under `pq-18/results/`; use a disposable checkout when preserving the recorded results. Dependencies, generated compiler caches and local sessions are excluded from Git. The old offline rehearsal kit's dependency directory must be rebuilt from its package instructions; it is not vendored here.

## Publication scope

Published research branch: `research/pq18-recovery-progress`. Source, public verification vectors, historical review evidence, test results and roadmap notes are included. No runtime session, secret-key file or bundled `node_modules` is intended for publication. This branch does not deploy, merge into main or connect PQ-18 to execution.

Latest changes await independent review. Read the remaining blockers in the roadmap before interpreting a passing test count as a readiness claim.
