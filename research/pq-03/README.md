# PQ-03 research reproduction

Run from `research/pq-01`, reusing its pinned installation:

```sh
npm ci --ignore-scripts
node ../pq-03/run.cjs
```

No public RPC, deployment, funds, production source edit or user key is required. Tests use an in-process Hardhat Osaka chain and a 16,777,216 gas cap. Existing PQ-01 toolchain dependency advisories remain outstanding.

Files:
- `SIGNING-SCHEMA.md`: exact candidate control-message format and remaining production gates.
- `ControlStudy.sol`: no-assets control harness plus a deliberately forgeable mock verifier. Never use the mock for real authority.
- `encoding.cjs`: independent JavaScript encoding of the Solidity messages.
- `run.cjs`: seeded randomized state transitions, exact time boundaries, pending-ID replacement, codehash/retired-key checks, byte vectors and real SLH recovery rehearsal.
- `signer-worker.cjs` / `signer-driver.cjs`: test-only child-process backup restore/sign exchange. Same host and operating system; NOT physical isolation or air-gap enforcement.
- `results`: public test evidence, no private keys or encrypted backups.

Randomized tests use a forgeable keccak-based signature double to test state transitions quickly; they are not cryptographic fuzzing. Rejected actions use eth_call and verify the precise revert reason, while accepted actions are real local transactions. State snapshots are checked after each step. PRNG seeds and per-outcome coverage are recorded. This bounded campaign is not exhaustive state-space exploration or a formal proof.

The separate real-signature rehearsal uses six newly generated keypairs. Creating signers exit after returning public keys and encrypted test backups; subsequent fresh processes restore the backups, recompute structured requests, locally verify generated signatures and return signatures. The parent receives no plaintext private key. It holds random backup passwords and encrypted backups in memory. Secrets can exist in process memory/IPC/OS swap; no secure-erasure claim is made. Secret buffers are overwritten where available. Encrypted backups/passwords are excluded from saved reports and archives. No persistent backup file is written.

The backup container uses AES-256-GCM, random 16-byte salt, random 12-byte nonce, 32-byte scrypt output (N=16384,r=8,p=1), and AAD binding a lab version and public key. These are test parameters with random high-entropy passwords, NOT a recommended human-password KDF or production backup format. Wrong-password restoration and request/digest mismatch are expected rejections. The signer intentionally accepts only local chain 31337.

The signer has no trusted display, authenticated chain reader, real-device clock/finality policy, user confirmation interface, network sandbox or hardware key protection. The test parent supplies the request and account metadata; recomputing their digest does not make them trustworthy. Physical backup restoration on independently controlled devices remains an essential next gate.

Research-only changes include signature expiry, explicit pending IDs, separate contexts, and permanently retired removed keys. Permanent retirement is a candidate policy with no reversal path. Algorithm changes, transfers, fee execution and production deployment remain excluded. Claude has not reviewed these experiments.
