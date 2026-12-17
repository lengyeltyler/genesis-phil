# Ethereum PQAI and Phil, December 16, 2026

**Decision.** Keep the direct SLH-DSA verifier as the reproducible baseline. Start a separate, offline compatibility study now, alongside recovery work. Decide which authorization path to prototype for a public network before approving an execution bridge. No network, keys, deployed code, policy or fee ceilings change here.

## 1. What a 160-bit target changes

[The long-term proposal](https://ethereum-magicians.org/t/why-160-bits-should-be-ethereums-long-term-security-level/30775) supports designing for parameter changes before another verifier or account format is pinned. It sets a design direction. It does not establish an activated Ethereum requirement or a security rating for Phil. The [Ethereum research tracker](https://pq.ethereum.org/updates/) reports 159-bit single-user security in a classical random permutation model for the revised leanSPHINCS parameters, still under audit. Neither a key length nor two signatures establishes 160 bits of quantum security.

Inventory signature assumptions, collision and preimage requirements, message commitments, key identifiers, enrollment, update authority, relay and recovery authentication separately. An outer ECDSA transaction and Ed25519 lab receipts still have classical assumptions. Do not widen every Ethereum hash, reinterpret a bytes32 field or construct custom SLH parameters. PQ-05's [verifier](../pq-05/SLH128sV5Study.sol) fixes the signature length and key width. [PQ-06](../pq-06/ControlV6Study.sol) stores three fixed-width keys. Changing algorithms affects the contract, proofs, storage layout, backups and signing domains together.

## 2. What Hegotá actually tests

[ACDT 107](https://pq.ethereum.org/briefs/acdt107/) reports the joint execution and consensus devnet. The [PQ plan](https://pq.ethereum.org/plan/) separates wallet Frames, EOA migration and validator/builder key registration. The last is outside Phil's signer policy. A migration from an EOA must independently preserve control, account identity where supported, approval rules and replay protection. Changing keys inside a Phil contract does not demonstrate EOA migration.

| Test input | Public key bytes | One signature | Two raw signatures |
|---|---:|---:|---:|
| Phil SHA2-128s | 32 | 7,856 | 15,712 |
| December 11 Frames / devnet-0 fixtures | 36 | 5,646 | 11,292 |
| December 14 leanSPHINCS revision | 40 | 6,772 | 13,544 |

Sizes follow the [December 11–15 updates](https://pq.ethereum.org/updates/), [Frames draft](https://eips.ethereum.org/EIPS/eip-8141) at 2a8d5a46 and [leanSPHINCS](https://github.com/ethereum/lean-sphincs/tree/b8baf1bf) at b8baf1bf. Two raw signatures are arithmetic only. They exclude keys, claims, framing, proofs and calldata. The revised parameters differ from the launch fixtures. No inference of native threshold support follows.

**First compatibility deliverable.** Pin upstream revisions, test vectors and digests for both formats. Require an explicit suite and encoding version. Check valid vectors against an independent implementation. Reject truncation, padding, cross-version replay, unexpected signing-hash lengths and duplicate signers. Bind the chain, account, verifier, epoch, operation, nonce and exact approved action. Exercise every distinct pair, revocation, restore and downgrade refusal. Report missing vectors as gaps. Keep this outside the 31337 collector and all active signing paths. No automatic fallback to another scheme on failure.

## 3. Capacity and price

The [Glamsterdam Hoodi announcement](https://blog.ethereum.org/2026/12/01/glamsterdam-hoodi-reschedule) describes a 200 million block gas target. Treat the supplied threefold estimate as a capacity scenario. Per-transaction caps, calldata, block contention, verifier costs and fee markets are separate. [Repricing](https://blog.ethereum.org/2026/08/24/glamsterdam-repricing-testing) can also affect fixed gas stipends. The 3,282,502 gas sample in the [MVP plan](../TESTNET-MVP.md) is one historical local observation.

Benchmark each supported path without aggregation first. Record fork, client, encoded size, data floor, execution gas, per-call stipends, transaction limit, inclusion and revert costs, verification latency and worst tested two-approval fee at explicit fee caps. Include enrollment and rotation. Block any unsupported configuration. [EIP-8288](https://eips.ethereum.org/EIPS/eip-8288) is a draft dependent on Frames. Revisit leanPCS and aggregation separately when interoperable implementations exist. Assume zero savings in the MVP budget.
