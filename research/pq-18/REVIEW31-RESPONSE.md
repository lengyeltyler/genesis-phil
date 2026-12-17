# Review 31 response — supervisor loss

Claude verified the dcd2fe4 checkpoint, including 133 revision hashes, 62 sources and 30 baseline pins. Before editing we verified these and the 220 reviewed entries. The [five original files](../pq-review-claude-31/REVIEW.md) are preserved. Claude ran 120 of 806 checks and a separate 12-case synthetic probe. The offline comparison checked consistency. Independent native EDR execution remains open (R31-1).

## What changed

- **R31-2 and R31-6.** One separate lab custodian retains the enrollment, intent, acknowledgements and observed key loss in a signed, hash-linked log. A new supervisor receives the custodian public key and log location, then challenges the surviving process for the current head. A second enrollment is refused. The head and signing key still depend on that process. No replacement or re-enrollment after custodian loss is authorized.
- **R31-3.** A public pin alone cannot advance the witness. A controller signs the exact prior checkpoint and proposed transition. This authenticates a request, without isolating the file owner, validating the driver's deployment claims independently or securing a compromised OS. Witness key material remains local to disposable fixtures.
- **R31-4 and R31-5.** The [boundary table](RELAY-LEDGER.md#supervisor-loss-experiment) distinguishes an extra checkpoint from rollback and a binding mismatch. Recording intent before the writer reserves prevents silent forgetting in the new experiment when both local histories are restored. The earlier control still illustrates the unprotected case. Even a matching acknowledgement returns resume_blocked.
- **R31-7.** Only an explicit own false coverage-failure flag clears this particular check. The real assembler supplies a failure for missing coverage or unknown pending state, including an included operation. A caller-supplied boolean cannot establish coverage. Stand-ins explicitly supply false for isolated downstream tests.
- **R31-8 and R31-9.** Corrected the wait description and duplicate A3 name. The comparison checks distinct names. Nonzero starting account history and rotation remain unsupported.

## Reproduction and scope

Mac ran 544 checks in ten suites. The 15 built-in process checks use synthetic enrollment and real child exits. The 42 A3 checks include one combined contract-enrollment case at the co-recorded boundary and a subsequent joint restore. Both use a restricted one-reservation writer. The other EDR suites have 29 and 76 checks. Three fresh groups agreed. Remaining fresh Mac checks were model 72, bytes 26, inventory 106, bundle 52, codec 36 and stage 90. The other eleven Mac suite counts (284) are historical because of the process inspection restriction. One assembler label was updated to reflect its new expectation. The 14 ready-flow checks use a fabricated clear pool.

[Linux CI](https://github.com/lengyeltyler/genesis-phil/actions/runs/49971329106) passed 828 checks across 21 suites at 01f5743. Mac passed 544 fresh checks with 284 prior results. The total includes 14 synthetic ready-flow checks. Independent EDR reproduction remains open.

The [Linux workflow](https://github.com/lengyeltyler/genesis-phil/actions/runs/49971329106) tested 01f57430b4bf6c5a141ee04e58ebd827b511969a. The downloaded archive matched SHA-256 fc80929db59cd4be3cbfb00d8273ee99fe92749a1f6a4c4625e678c845f7aeb2. The four extracted files are retained under results/linux-*.json alongside the comparison summary. Linux relay and A3 JSON matched Mac byte for byte. The normalized digest excludes changing local heads.

A2–A6, F1, F2 and F02-06 remain open. An honest provider, independent custody, interruption recovery, permanent rollback protection, physical power loss, public fees and execution safety remain unproved. There is no live action, migration or wallet connection. See [Ethereum alignment](PQAI-ALIGNMENT.md) for the separate compatibility decision.
