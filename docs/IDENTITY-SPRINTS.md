# Phil identity sprint log

The Genesis release and the identity prototype have separate release histories. The prototype implementation is under review in [PR #1](https://github.com/lengyeltyler/genesis-phil/pull/1). The latest physical-device milestone runs on Ethereum Sepolia.

| Sprint | Demonstrated outcome | Evidence |
| --- | --- | --- |
| 1 · Migration and sign-in | A signed V1 operation transferred a fork-minted Genesis Phil to a prototype receiver. The token ID, metadata and rendered art survived the transfer. The demo verified ML-DSA-44 sign-in and key rotation. | [Fork run](https://github.com/lengyeltyler/genesis-phil/actions/runs/46187631938) |
| 2 · Custody | An Ethereum contract enforced transfers, daily-key rotation and device-loss recovery. A fresh verifier recognized the new key. | [Custody run](https://github.com/lengyeltyler/genesis-phil/actions/runs/46188796761) |
| 3 · Device recovery | The owner completed an iPhone-to-iPad rehearsal on a disposable chain. The iPad signed in and transferred after recovery. The old phone failed sign-in and transfer. Only the replacement backup retained recovery authority. | Owner-reported physical checks and [automated WebKit checks](https://github.com/lengyeltyler/genesis-phil/actions/runs/46210301422) |
| 4 · Persistent identity | On public Sepolia, the owner shut down the enrolling relay, opened the original backup on the iPad through a fresh relay, and recovered the same account at epoch 2. The iPad signed in and transferred the test collectible. The owner checked both backups. The original was rejected and the replacement accepted. | [Transfer receipt](https://sepolia.etherscan.io/tx/0xca381402d5776fc4ed948fee2d2c592f54cc97b3b3e58ff364681a96a0e54343) · [Independent readback](https://github.com/lengyeltyler/genesis-phil/actions/runs/46296599879) |

### Sprint 4 evidence · November 29, 2026

At Sepolia block 12,238,533 the test collection emitted two transfer events for the same token. It moved from the recovered account to the collection and back within the transaction. A separate read confirmed ownership and epoch 2 at that block. The automated restart test also covered a lost recovery confirmation and rejection of the retired daily key. Physical Sprint 4 checks covered iPad sign-in, transfer and both recovery backups. [Restart test](https://github.com/lengyeltyler/genesis-phil/actions/runs/46215344947) · [Tested implementation](https://github.com/lengyeltyler/genesis-phil/tree/ddd69f8af30c7a37a07b6de3ed723dc253e3762c/research/identity-sprint)

### Sprint 5 · November 29, 2026 · Independent website sign-in passed on iPad

The WebKit rehearsal on a disposable Sepolia-ID chain passed. A separate site process and origin used its own read-only Ethereum connection. The holder reviewed the requesting origin and approved a single-use proof. Replaying the proof failed, and a challenge naming another site did not open signer approval. The site checked token ownership separately. After daily-key rotation, an existing session's attempted profile edit was rejected. Signing in again opened the same account and recovered the previously saved profile name.

The Mac launches both origins. Login, ownership reads, and profile edits spend zero gas. Publishing and rotating a daily key uses test ETH. The temporary signer origin requires restoration from the latest portable backup when Safari has no local daily key there. Sessions are rechecked on protected requests. On the physical iPad, the owner signed in at epoch 3, saved `Phil Sprint 5`, and confirmed current token ownership. After daily-key rotation to epoch 4, the site's existing session rejected a profile edit. Fresh sign-in showed the same account and the original saved name. These browser outcomes were owner-reported. The Mac relay recorded a successful [Sepolia rotation transaction](https://sepolia.etherscan.io/tx/0x3da8860f69795b0757870fa4583f9ca1cea4186da03aef93b8ee564353587d4c) in block 12,239,645. [Tested source](https://github.com/lengyeltyler/genesis-phil/tree/d921885d6385dc8586b325ea54d0b19115f77fc1/research/identity-sprint/signin) · [WebKit run](https://github.com/lengyeltyler/genesis-phil/actions/runs/46297631515)

### Sprint 6 · November 29, 2026 · Hosted pilot prepared

The pilot gives the returning holder a stable profile bookmark and a separate HTTPS signer. A one-time Mac setup provisions two Cloudflare Workers and a D1 database, imports the Sprint 5 profile name if absent, and pairs the holder’s iPad with the existing Sepolia account. Subsequent sign-ins use a device-held ML-DSA-44 key and read-only chain calls. The Sepolia fee payer stays on the Mac.

The automated WebKit rehearsal opened the bookmark with a provisioned device key, displayed the requesting origin, verified the resulting ML-DSA-44 proof and retrieved the saved profile without a Mac relay. Worker-handler tests exercised browser-bound single-use challenges, persistent profile storage and stale session rejection. Cloudflare account authorization, live provisioning, iPad recovery and the next-day return with the Mac shut down are pending. [Setup guide](https://github.com/lengyeltyler/genesis-phil/blob/14d7cfb6340bdba715396f2a9b7059351ebd7219/research/identity-sprint/hosted/README.md) · [WebKit job](https://github.com/lengyeltyler/genesis-phil/actions/runs/46320502485/job/141527258683)

### How to close a sprint

At completion, push the tested implementation to GitHub and add a dated entry here. Link the exact commit or PR, passing checks, and public deployment or transaction evidence when applicable. Identify the network, distinguish automated results from physical-device observations, and record remaining limitations and the next acceptance test. A release or merge is recorded separately when it happens.
