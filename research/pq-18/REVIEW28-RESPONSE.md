# Review 28 response

Claude reviewed 9dc84bf. Before editing, all 194 review entries, 112 checkpoint entries, 56 source entries and 30 PQ-16/17 pins matched. The five original files are preserved verbatim, including whitespace in the download and count logs. Claude ran 120 checks across four suites. Fifteen suites lacked dependencies. The supplied probe was a test plan. Neither Claude's static analysis nor the committed Mac digest counts as independent Linux reproduction.

## What changed

- R28-1. The parent [Linux run](https://github.com/lengyeltyler/genesis-phil/actions/runs/49314142995) logged three identical comparisons of 29 and 41 checks. The new workflow emits sanitized result rows for offline inspection and runs the other seventeen suites.
- R28-2. The restricted adapter now forwards AbortSignal. Real EDR dispatch sees the signal at the adapter boundary. An already aborted request never dispatches. Native work may continue after timeout. The hanging transport test uses a mock behind the adapter.
- R28-3. Reconstruct Osaka header hashes, type-2 transaction and receipt tries and check the collected state root. Added changed body, receipt and root controls plus the eight previously untested signed fields. Trusted local headers remain an assumption.
- R28-4. A new lab retains a fresh key, header and advancing tip across writer reopen. Coordinated tail loss and old directory restoration refuse while that parent survives. No independent durable witness is available. The original low-level lab still accepts a supplied header.
- R28-5. Failed open and injected append failures leave blocking locks. The [hold policy](RELAY-LEDGER.md) explains why automatic reclamation remains unavailable.
- R28-6. A raw receipt, copied report and reused receipt report refuse. Only matching observed inclusion and root-checked evidence can add a receipt.
- R28-7. Synthetic complete intents consume the reconciler's pending and predecessor fields. An orphaned lower attempt waits. The decision implementation has no standalone orphan rule.
- R28-8. Four consecutive consumptions from key creation are checked after reopen. Control and spend nonce changes block. Coverage remains bounded to one lab relay and dummy enrollment, 32 nonce positions and 32 subsequent blocks.

The fresh-key driver uses only private chain 31337. It commits an unsigned reservation, signs a disposable zero-value revert transaction and commits signed bytes before returning them. No Phil signing, execution, migration or wallet imports were added. The original negative controls use a separately held test key. Unknown pending state always blocks or waits.

## Results

Mac arm64 passed 477 fresh checks across eight suites with clean offline installs. Inventory 106, bundle 52, stage 90, codec 36, exact bytes 26, observation 66, local node 29 and relay 72. The other eleven suites account for 284 prior Mac records including 14 fabricated ready-flow checks. Repeated EDR comparisons count once. Total recorded is 761 across 19 suites.

A2 and A3 still need trusted enrollment, account-wide operation history and independent evidence. A4–A6, F1, F2, F02-06, storage adoption, execution, custody and physical validation stay open.

## Linux evidence

[Run 49371625518](https://github.com/lengyeltyler/genesis-phil/actions/runs/49371625518) passed on Ubuntu x64 at 162be2e7fa38fbf30892061ce566edccdadacbe5. It installed locked dependencies and checked native EDR 0.26.0. All 19 suites ran for 761 passes including the 14 synthetic ready checks. The [comparison and suite counts](results/linux-edr-comparison.json) come from job 151945696327. The [Linux relay results](results/linux-relay.json) were reconstructed from its sanitized check, trace and scope lines. They match the Mac report byte for byte. All three normalized hashes agree. This evidence comes from project CI. Claude's independent parent run remains 120. The follow-up commit adds documentation, evidence and checksums only.
