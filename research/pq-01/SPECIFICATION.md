# Phil PQ vault feasibility specification

Status: research baseline, December 3 2026. Authorized scope is specification and isolated benchmarks. This is not a deployable wallet, audited specification, or approval to accept deposits.

## Purpose and preserved baseline

Determine whether a self-custodial, two-of-three SLH-DSA vault can provide practical Ethereum authorization and recover from one lost signer. Preserve Phil's current identity prototype unchanged at commit `3565a0c7ddbf9634c226bdb7044b00be3b1a33ec`. Its immutable ML-DSA verifier cannot be replaced in place. A new vault needs a new account address. Identity continuity is an explicit signed association, not delegated spending authority.

The agreed planning basis came from three rounds with Claude on December 3. Claude endorsed the final baseline, subject to gas, signer, and audit gates. That exchange was AI-assisted review, not an independent audit: https://claude.ai/chat/e696179b-d166-43aa-b0e1-2628bb000349

## Scope

Initial candidate operations are native ETH transfers and selected ERC-20, ERC-721 and ERC-1155 transfers. No arbitrary target/calldata execution, token approvals, permit signing, general ERC-1271 signing, delegatecall, bridge support or developer administrator. Unsupported deposited tokens may be stranded; the application must state support before migration. A receiver hook accepting a token is not proof the token has safe withdrawal semantics.

Identity/login uses separate keys. The vault never accepts those keys for asset or control actions. A website cannot turn a sign-in request into a spending request by relabeling the UI.

## Cryptographic profile

Initial benchmark profile: FIPS 205 SLH-DSA-SHA2-128s, pure mode. Three independent 48-byte key-generation inputs sampled from the operating system CSPRNG. Public keys are 32 bytes; signatures are exactly 7,856 bytes. The signer uses the library's external/pure interface; it must not wrap the message a second time. Randomized/hedged signing is the default. Verify every generated signature locally before releasing it.

The study context is `Phil.PQ01.Benchmark`, intentionally not a production authorization domain. A production candidate must use a distinct versioned context and a fully specified message encoding. Proposed wallet envelope: canonical ABI encoding, hashed with Keccak-256, whose 32-byte result is the message to pure SLH-DSA. This is not NIST's HashSLH-DSA prehash interface. The scheme descriptor must state this composition and its security assumptions explicitly.

The envelope must bind protocol/version, chainId, account address, active epoch, action tag, nonce lane and nonce, expiry, complete action payload, full verifier-profile commitment, and fee/forwarding-gas terms. Control actions additionally bind the pending-operation identifier, replacement key set, proof-of-possession domain and activation delay. New-key possession signatures bind account, chain, proposed epoch and the exact complete new configuration; never accept a generic proof reusable across accounts/configurations. Canonical field widths, ABI schema, profile-ID encoding and test vectors must be frozen before contract implementation.

SHA2-256s, SHAKE profiles, SPHINCS- and leanSPHINCS are comparison candidates only. No change in hash or parameters retains an automatic claim of FIPS conformance. Algorithm identifiers do not establish a ranking of security.

## Authority and key storage

Three distinct enrolled public keys: device D, separate offline signer R1, backup offline signer R2. Any two distinct current keys authorize a withdrawal or control change. Verify signer identities against the enrolled set; two copies or two signatures from one key never satisfy quorum. Reject duplicate enrolled public keys. Future key re-enrollment policy must prohibit unintentionally reviving retired compromised keys.

One lost signer: the other two replace it. One stolen signer: cannot withdraw, change policy, freeze or cancel. Two lost signers: lockout unless one is independently restored. Two stolen signers: attacker has full authority. Two signers on one compromised device are not operationally independent.

R1 is a separate offline signer, not untouched cold storage, because routine withdrawals use D plus R1. R2 has periodic offline restore/sign/verify checks; this document creates no reminder or automation. Backups need independent storage and an authenticated, versioned encrypted format. Password KDF selection and mobile memory/time budgets are open; do not relabel Phil's existing PBKDF2 backup as Argon2id. Recovery exports must include the public account/configuration metadata needed when Phil servers are unavailable. Backup encryption does not prevent brute force against a weak password.

## Account and verifier boundaries

Immutable account core. No project administrator, proxy upgrade, delegatecall or mutable central registry. Owner-selected verifier profiles identify algorithm, parameters, encoding, deployed verifier address and runtime codehash. Verify that codehash on every call. Verifiers must be stateless and have immutable dependencies; a pinned proxy codehash does not pin its implementation or its dependencies. Calls use STATICCALL with bounded gas/return data; failure fails closed.

Only owner quorum can change profiles, with the same delayed control path and new-key possession proofs. A contract-core bug requires a new account migration. A verifier returning true for all messages is equivalent to giving up security; interface and codehash checks cannot prove verifier correctness. Enrollment is limited by signer review and independently reviewed profiles, not by a developer's mutable allowlist.

Agility is preemptive migration while current signatures remain trustworthy. All three baseline keys share SHA-256 risk. No guarantee covers an already-broken signature algorithm. A cross-family emergency authority is deliberately deferred.

## State and transition rules

State comprises three keys, active profile, epoch, spend nonce, control nonce, and an optional pending configuration with identifier and earliest-finalization time. Freeze is derived from the presence of a pending configuration, avoiding a separate flag that can drift out of sync.

| Action | Preconditions | State effect |
| --- | --- | --- |
| Transfer | No pending change; two distinct current keys; correct spend nonce, epoch and envelope | Consume spend nonce before external interaction; execute selected asset transfer |
| Propose configuration | Two current keys; current control nonce/epoch; all required new-key possession proofs; valid immutable verifier profile | Increment control nonce; commit exact new configuration and deadline; freeze transfers |
| Replace pending change | Same current quorum; current control nonce; all new proofs; reference existing pending ID | Increment control nonce; replace exact commitment; restart delay |
| Cancel pending change | Same current quorum; current control nonce; exact pending ID | Increment control nonce; clear pending change and unfreeze |
| Finalize | Anyone; pending ID and configuration match; delay elapsed; verifier profile remains valid | Atomically activate configuration; increment epoch; clear pending change; retain monotonic nonces |

Use a provisional 48-hour delay. It is an operational/mistake buffer, not protection against a compromised quorum. No single-key veto, cancellation, freeze or special recovery root exists. The old key set remains authoritative until finalization; new keys cannot cancel their own activation before becoming current. Outgoing spending remains frozen until cancellation/finalization, but control actions remain callable.

Spend signatures cannot be used for control actions. Spending never consumes the control nonce. Finalization advances the epoch and invalidates every old-epoch signed operation. An old pending ID cannot finalize a replaced/cancelled proposal. Reorg/finality handling must be specified before deployment; never delete the previous backup on an unfinalized receipt.

## Relaying and execution outcomes

Direct permissionless relay first. Any sender can carry owner signatures; sender ECDSA is not owner authority. Require a signed fee amount/cap, beneficiary policy, expiry and gas requirement. Initial fees are native ETH only. During a freeze, the submitter pays control-transaction gas externally; there is no wallet reimbursement exception.

Verify authorization and EIP-150-aware forwarding gas plus post-call reserve before consuming the nonce. The execution primitive must classify supported-token failures correctly: low-level call success alone does not mean an ERC-20 transfer returned true. No-return and fee-on-transfer tokens require explicit supported adapters and tests, not generic acceptance.

For an accepted operation whose inner asset execution fails, consume its nonce, emit a failure result and pay no wallet relay fee. The user signs a fresh operation to retry. Relayers simulate and bear failure cost. An outer transaction revert rolls back all state. Reentrancy guards, bounded return-data copying and atomic fee handling are required. If fee settlement fails, define and test an all-or-nothing outer revert; do not leave success/failure interpretation to an indexer.

ERC-4337 is deferred pending measured validation and bundler admission. Current basic spec checks require verificationGasLimit below 500,000; passing a total transaction cap does not establish this. General ERC-1271 is excluded from the initial scope because permits/orders can bypass a transfer-only policy.

## Migration

Deploy and read back the new account's code/profile/keys. Prove all three keys and rehearse loss of one device. Transfer a small supported asset and reconcile balance/ownership before moving larger batches. Retain source gas until reconciliation. Report nontransferable and protocol-specific positions separately. EIP-7702 delegation does not remove ECDSA authority.

Existing Phil's Sepolia test collectible remains in its special original round-trip contract. Optional identity association should require old daily/recovery and new quorum consent; it is not a claim of permanent provenance if an old algorithm is later broken. It never grants control of the new vault.

## Threat boundaries

Covered design objective: resistance to one stolen/lost independent signer, replay, single-signer authority escalation, unauthorized verifier changes and mandatory Phil-server dependence. Not covered: a compromised quorum, shared algorithm failure, malicious signed instructions, signer malware affecting multiple keys, defective token contracts, issuer seizure/freeze powers, Ethereum consensus/data failures, or a fully broken Keccak dependency.

## Experiments and acceptance gates

| Gate | Required evidence | Current disposition |
| --- | --- | --- |
| Algorithm interoperability | Independent implementations; wrong message/key/context/length rejection; full ACVP corpus | Generated-case experiment started; full corpus outstanding |
| Verification economics | One/two signatures; every key-change PoP; adversarial inputs; full operation under correct fork rules | Unoptimized local study only; optimized verifier and wallet overhead outstanding |
| Transaction limits | Worst-case complete operations below each fork's limits with reserve | No approval based on average or sample gas |
| Key lifecycle | Actual offline device restore, independent keys and exported account metadata | Physical tests outstanding |
| Authority correctness | Model plus contract-level tests/formal properties | Abstract bounded model only; no wallet contract implemented |
| Asset behavior | Per-token adapter matrix and failure/reentrancy tests | Outstanding |
| Audits | Cryptographic implementation, signer and independent contract review | Outstanding |

Economic target, acceptable withdrawal latency and recovery ceremony must be evaluated with measured data before selecting a production profile. If five simultaneous signature verifications exceed the limit, investigate optimization and separately validated staged possession proofs. Never omit possession proofs or silently weaken quorum to make a benchmark pass. Staging adds replay/availability/state rules and needs its own specification/review.

## Sources

- FIPS 205: https://csrc.nist.gov/pubs/fips/205/final
- NIST limited-signature draft: https://csrc.nist.gov/pubs/sp/800/230/ipd
- OpenSSL pure mode and context: https://docs.openssl.org/3.6/man7/EVP_SIGNATURE-SLH-DSA/
- Noble implementation: https://github.com/paulmillr/noble-post-quantum
- Ethereum calldata: https://eips.ethereum.org/EIPS/eip-7623 and https://eips.ethereum.org/EIPS/eip-7976
- Transaction limit: https://eips.ethereum.org/EIPS/eip-7825
- Account abstraction: https://eips.ethereum.org/EIPS/eip-4337
- Fork schedule: https://blog.ethereum.org/en/2026/12/01/glamsterdam-hoodi-reschedule
- Related research inspected at commit 61b63f1aa07c630747db080f65fc5f9e23141d2d: https://github.com/nconsigny/SPHINCS-

The local Solidity study implements the full 128s parameter set for measurement; it is not the related repository's draft 128-24 verifier. All local output remains research evidence, not certification.
