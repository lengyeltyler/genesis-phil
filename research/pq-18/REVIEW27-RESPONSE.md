# Review 27 response — December 14, 2026

Claude checked bb52387. All 176 entries in the supplied review manifest matched before editing, as did 104 checkpoint entries, 52 sources and 30 baseline pins. The nine original review files are preserved. Claude reproduced 660 checks on non-root Linux, including 14 simulated ready-flow cases. Linux lacked native EDR so 29 were unrun. The scripted 400-pool probe is separate. Both restrictive-mask cleanup cases passed on Linux. The fixture reader remains frozen.

The [relay experiment](RELAY-LEDGER.md) is a separate diagnostic. The earlier fixed-window study, collector, decision, assembler and wallet code remain unchanged.

- R27-1. Complete synthetic intents reach predecessor wait and relay conflict. An orphaned receipt explicitly returns to unresolved status in reconciliation. The original decision model still has no new orphan rule.
- R27-2 and R27-5. Start from proved nonce 3, account for intervening consumption and inspect the remaining range through target. Missing predecessors, queued operations, replacements, foreign use and other outstanding attempts block.
- R27-3. The new reconciler adds an overall deadline, per-call deadline and cooperative abort. Injected delays and hangs are separate from real EDR observations.
- R27-4. Re-decode signed test bytes and compare known transactions with reported fields. Tests retain a hash while changing six fields. Unknown transactions block.

Mac arm64 passed 446 fresh checks in eight suites including inventory 106, bundle 52, stage 90, codec 36, exact bytes 26, observation 66, original EDR 29 and relay 41. Eleven unchanged suites retain 284 prior passes including 14 synthetic ready-flow checks. Process inspection remains restricted here. Total recorded is 730 across 19 suites. Repeated EDR comparisons count once. Three fresh process pairs matched, then three more matched with clean offline npm ci dependencies. No independent Linux EDR result is assumed.

A3 remains open. A trusted, restartable source of relay history, genuine enrolled intent evidence and complete account coverage are required before any supported recommendation. A2, A4–A6, F1, F2, F02-06, adoption, execution, custody and physical validation remain open.
