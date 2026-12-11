# PQ-12: reopen the interface without replacing the chain

The terminal interface now connects to a separate, long-running disposable lab service. The service hosts the existing local EVM, coordinator and two test signers. Closing the interface does not stop that service, discard the operation list, or create a new chain. Reopening uses the same session connection file.

This is process separation for usability and recovery testing, not separate-device signing or a production node architecture. The service must remain running. Restarting the service itself is not supported.

## Run

Use the existing installed PQ-01 and PQ-07 locked dependencies. From the repository root, in one terminal:

```sh
node research/pq-12/server.cjs /absolute/path/to/a-new-lab-session
```

Choose a session directory that does not exist yet. Startup compiles and deploys the disposable account and creates test keys; allow roughly a minute. The service prints the path of its private `connection.json` file. Keep this terminal running.

In another terminal:

```sh
node research/pq-12/cli.cjs /absolute/path/to/a-new-lab-session/connection.json
```

Use `prepare eth`, `review 1`, `sign 1 0`, `sign 1 2`, `submit 1`, and `check 1`. Each signer needs the exact `APPROVE <digest>` displayed. Submission requires `SUBMIT 1`. `retry 1` requires `REBROADCAST <hash>` and sends only the existing transaction bytes. Assets and destinations remain fixed test fixtures.

Use `exit` to close only the interface. Run the same CLI command again to resume; `list` shows the existing operations. `check ID` refreshes transaction status rather than treating a saved status as finality. If the node is unavailable, the interface fails; it does not silently create a new chain.

To stop the service deliberately and clean up its test signer stores, run:

```sh
node research/pq-12/stop.cjs /absolute/path/to/a-new-lab-session/connection.json
```

This asks for an explicit STOP confirmation. Once stopped, that session cannot resume. Its connection file and journals remain for inspection and can be deleted when no longer needed. Journals contain signed, broadcast-capable transactions; connection files authorize access to the same-host lab service. Do not share them. Abrupt service termination can leave test signer files in the OS temporary directory.

## Validation

From the repository root:

```sh
node research/pq-12/run.cjs
```

The runner starts one service and many fresh interface processes. It closes/reopens between preparation, review and signatures; terminates a client after submission; reconciles in another client; and resumes an explicitly approved exact-byte retry after an interruption before broadcast. It also checks credential/session rejection, private connection-file permissions, browser-origin rejection and absence of arbitrary chain RPC access. It shuts down the service and deletes its temporary test directory afterward. Public evidence is saved in `results/resume.json`.

## Security boundaries

The service listens only on 127.0.0.1 with a random 256-bit bearer credential, limits request size, rejects browser Origin requests, and exposes a fixed action list. The connection file is mode 0600; clients reject symlinks, broad permissions and a different file owner. These controls are not protection from malware running as the same user. Signing keys remain in the existing same-host test signer service; they are not transmitted to the interface. A client with the credential can submit exact-digest confirmations, so this is not an independent trusted signing display.

No production contracts, signature algorithms or dependencies changed. No leanPCS/privacy support was added. Full service restart, durable operation reconstruction before submission, key-unlock policy, abandoned-lock recovery, hardware isolation, authenticated public-chain state and real power-loss validation remain open. Do not infer whole-wallet disaster recovery from interface restart tests.

Implementation and review: Codex. Claude has not reviewed PQ-12.
