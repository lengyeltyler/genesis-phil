# Review 29 response — contract enrollment and writer restart

Claude checked 58f9507. Before edits, 204 review hashes, 118 checkpoint entries, 58 source entries and all 30 PQ-16/17 pins matched. All three original review files are preserved. Claude ran 120 cases in four suites and recomputed the previous Linux comparison offline. Missing packages prevented independent EDR execution.

## Enrollment and evidence

R29-4 and R29-5. The new relay-a3-tests.cjs driver compiles the existing TransferRevokeStudy, SLH128sV5Study and LabToken research contracts. A fresh in-process Hardhat 31337 chain deploys them through normal creation transactions. The account constructor receives three fresh SLH-DSA-SHA2-128s public keys. The driver derives slots from solc storage layout and checks the three keys against proofs. It never sets code, storage or nonces through debug methods. The previous dummy tests remain separate controls.

The collector now keeps a private digest per successful observation. It preserves the public observation shape and extra RPC count stays zero. The digest binds a version domain, account address, proved code hash and EVM account nonce, ten ordered physical slot indices and their proved values, verifier and token identities, code hashes and profile. Slots cover three keys, epoch, control nonce, pending ID, pending configuration, ready time, reentrancy flag and spend nonce. The ledger uses this commitment instead of hashing enrollment JSON. Reconciliation rechecks account proofs at the anchor and head and at intermediate heights of a complete scan. A drift at the head stops early. Caller-supplied addresses and layout still need independent authentication outside this controlled deployment.

Separate snapshot branches invoke invalidateNonce and revokeSpend, each with two disposable approvals from slots 0 and 2. The lab checks transaction and receipt roots, the isolated nonce increment and the return to the original proof after rewind. Both produce account_nonce_changed. These calls move no funds. No PQ-18 outcome triggers signing or sending. The contract driver produces test inputs independently of the decision code. The existing dummy relay, real account calls by the disposable deployer and restart reservations are distinct experiments. This is not end-to-end ownership of a Phil relay key.

## Writer restart

R29-2 and R29-3. The witness runs in the parent lab process, in a separate temporary directory from writer state. It retains an ephemeral Ed25519 test key and a counter. It writes numbered signed checkpoints exclusively, flushes file and directory, and accepts an advance only for the current counter and previous tip. A new writer receives the path and a private pipe with the public verification key and signed state. It loads no previous writer memory. The witness checks the signature, anchor and current count on read. The writer verifies the signature and matches the ledger header and exact tip. No witness argument now means refusal even at the low level.

| Simulated boundary | Required outcome |
|---|---|
| Writer killed while holding a consistent ledger | Fresh writer can inspect the matching checkpoint. Action remains blocked. |
| Record and digest committed, writer killed before advance | Disk ahead of witness. Preserve both. No automatic advance, truncation or signing. |
| Witness advanced, writer killed before signing | Outstanding reservation remains signature_incomplete. |
| Store shortened together with its digest log, or replaced by old tree | Remembered tip disagrees. Preserve. |
| Older signed checkpoint substituted | Live counter disagrees. Refuse. |

The parent moves locks aside only after its own isolated child exits and keeps them until test teardown. Simulation branches reset disposable input between cases. Production lock reclamation remains undefined. The parent is a trusted test controller. The callback interface assumes an honest witness and a trusted pipe. It does not authenticate arbitrary callers. Loss of the witness, a forged bootstrap, coordinated rollback of both domains or physical power failure remains outside coverage. In particular, restoring both sides to the last matching checkpoint can hide an unacknowledged reservation. There is no independent hardware or persistent witness restart here.

## Other findings

- R29-7. Reservations include the starting floor. Nonce zero refuses at floor three and nonce three succeeds.
- R29-8. Empty diagnostic rows explicitly set lowerRelayUnresolved true. Unknown pending state remains mandatory.
- R29-6, R29-9 and R29-10. Header trust still rests on one local node. Native EDR requests can outlive the adapter deadline. No live lock recovery procedure exists.
- R29-1 and R29-11. The workflow adds direct sanitized EDR files and the comparison includes the new suite's check identities. The other seventeen suites still compare counts. Project CI and local runs cannot substitute for independent execution.

## Counts and next gate

Mac arm64 passed 507 fresh checks in nine suites. Observation 66, exact bytes 26, inventory 106, bundle 52, codec 36, stage 90, local node 29, relay 74 and enrollment/restart 28. Three fresh EDR process groups agreed. Count them once. The other eleven suites carry 284 prior results on Mac because process inspection remains restricted. Recorded total is 791 across 20 suites. Fourteen ready-flow checks use synthetic clear pending state.

A3 needs a trusted bootstrap and continued account-wide evidence across loss of the witness itself. A2, A4–A6, F1, F2, F02-06, storage adoption, execution, physical validation, independent custody and provider trust remain open. Keep unlock optimization deferred.

## Linux execution

[GitHub Actions 49461095332](https://github.com/lengyeltyler/genesis-phil/actions/runs/49461095332) passed all 791 checks on Ubuntu x64 at d06ea35463758c54938c2dc97bda4846c64dbc10. The [summary](results/linux-edr-comparison.json) records the three normalized comparisons, seventeen other counts and artifact identifier. I downloaded artifact 16841219116 and verified its SHA-256 against the Actions metadata. The original [runner](results/linux-runner.json), [local-node](results/linux-local-node.json), [relay](results/linux-relay.json) and [contract and restart](results/linux-a3.json) files are included under new names. The last two match the Mac files byte for byte. The three suites matched across platforms after excluding variable heads. The comparison uses check names for the new suite. The follow-up commit changes documentation, results and manifests only.
