# PQ-10: combined local workflow

This milestone integrates the unchanged PQ-09 account, proof reviewer and encrypted signers into a disposable terminal rehearsal. It is not the production Phil app. The integration review was performed by Codex; Claude has not reviewed PQ-10.

## Run

With existing PQ-01 and PQ-07 locked dependencies installed, from the repository root:

```sh
node research/pq-10/cli.cjs
```

Startup compiles and deploys a fresh local chain and creates disposable keys. Allow roughly a minute depending on the machine. The CLI selects the existing PQ-01 Hardhat project itself. No external RPC endpoint is accepted. For automated validation, from `research/pq-01`:

```sh
node ../pq-10/run.cjs
```

A normal interactive sequence is:

```text
prepare eth
review 1
sign 1 0
sign 1 2
submit 1
check 1
exit
```

For each signature, inspect the displayed account, asset, recipient, raw amount, fee, validity and nonce, then type the complete `APPROVE <digest>` shown by that signer. Submission requires a separate `SUBMIT 1`. Use `prepare token` or `prepare revoke` to exercise the other operations. All amounts and recipients are fixed laboratory fixtures, not an arbitrary-send interface. `list` displays snapshots; `check ID` reconciles a submitted hash. No human approval is automated by this CLI. The test runner uses explicit automatic approval callbacks on test keys only.

## States and integrity

Prepared, reviewed, partially signed, signed, submitted and confirmed-local are distinct. Review checks data; it does not mean consent or signature. Each signature refreshes the proof/checkpoint without changing the request, checks the current contract digest, verifies the signer response, and requires a distinct key. Submission refreshes and simulates again. A simulation is not a guarantee of the later result.

The relay signs its own disposable Ethereum transaction before broadcasting and computes its hash locally. A lost response becomes `submission_unknown`; reconciliation looks up that exact hash. The coordinator does not silently create a replacement transaction. An unresolved or reorged operation blocks other submissions. There is no recovery/resubmission UI yet.

Receipt status 1 is insufficient: a matching wallet event must confirm the digest and nonce. A false TransferResult becomes `confirmed_failed_local`, distinct from an outer revert (`reverted_local`). Previously observed receipts that disappear become `reorged`; revoked old signatures can become live again. These are observations of a local canonical chain, never Ethereum finality claims.

## Boundaries

Both signers, publisher and relay are on one computer. This does not establish device independence, physical isolation or malware resistance. Checkpoint publication remains trusted. Encrypted signer state and witness are individually atomic, not jointly atomic; paired rollback remains undetected. The coordinator's operation/hash journal is memory-only: ambiguous submission reconciliation works only within the current session. Normal exit deletes disposable signer stores. Abrupt termination can leave disposable files in the OS temporary directory; JavaScript memory wiping is best effort. Do not import real keys or use this with real assets.

Control-key rotation and recovery remain in earlier standalone studies, not this interface. No production migration, recovery policy, durable relay journal, public-network finality, independent audit, proven worst-case gas bound or physical-device validation has been completed. No new crypto algorithm, dependency or contract change was made in PQ-10.

## Disposable onboarding mode

The [activity viewer](../activity/README.md) uses `openLab({readOnlySetup:true})`. This mode creates encrypted test stores for all three contract slots using the existing enrollment challenge, then reopens each to check the matching public key and empty intents. It exposes info, list, prepare, review, close and reviewCustom. Only reviewCustom can prepare a transfer after successful signer cleanup. It checks fresh local proofs and the contract digest without creating a stored operation or exposing signing or submission. It rejects combination with testing mode. The default CLI continues to configure slots 0 and 2. The earlier PQ-10 transcript predates this option.

All stores share a host and are removed on normal close. The browser exercises a loss scenario using public labels. It does not collect signatures, rotate a key or establish that a surviving pair can be used on independent devices.
