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

### Next proposed sprint · Sign in from an independent website

Build a test website with its own origin and Ethereum reader. It should accept a single-use, site-bound proof for a persistent Phil account without receiving a signing key or backup. Keep account login and current ownership as separate checks. Demonstrate repeat login to the same site profile after rotation, rejection of replay and wrong-site signatures, and a policy that ends access granted under a retired key. Capture which steps still require the Mac relay. An independently reviewed verifier and qualified key storage remain open production work.

### How to close a sprint

At completion, push the tested implementation to GitHub and add a dated entry here. Link the exact commit or PR, passing checks, and public deployment or transaction evidence when applicable. Identify the network, distinguish automated results from physical-device observations, and record remaining limitations and the next acceptance test. A release or merge is recorded separately when it happens.
