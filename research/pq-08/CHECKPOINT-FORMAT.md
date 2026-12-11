# PQ-08 lab checkpoint update format

A publisher update contains exactly `anchor` and `signature`.

The anchor is the complete PQ-07 trusted-anchor object, including schema, checkpoint tuple, freshness policy and enrollment. The signing input is:

```
Keccak256(UTF8("Phil.PQ08.Checkpoint.v1\n" + canonicalJSON(anchor)))
```

Canonical JSON for this version recursively sorts object keys lexicographically, retains array order, and uses JSON.stringify for primitive values/strings. The lab constructs the object from validated fixed-schema data. This is a project-specific encoding, not a claim of RFC 8785 conformance. Changing encoding or semantics requires a new version and vectors.

The publisher uses pure FIPS 205 SLH-DSA-SHA2-128s over the 32-byte digest with context `Phil.PQ08.Checkpoint.v1`. It has a dedicated key, not a wallet approval key. The signer pins that public key and exact enrollment at initialization.

Update rules:

- Chain is 31337 only. Checkpoint numbers/timestamps are canonical unsigned decimal strings; hashes are fixed 32-byte lowercase hex.
- Anchor and policy fields must match the exact supported schema.
- Enrollment must be byte-for-byte equivalent under canonical encoding to the pinned enrollment.
- Lab max age is 120 seconds; minimum block number must equal the checkpoint height. The supplied signer clock is trusted, not read from the relay request.
- Verify the publisher signature before adopting the update.
- Reject lower heights, same-height changes, and backwards timestamp movement. An identical same-height anchor is idempotent.
- Persist accepted changes with an increased local revision and updated witness.

These rules do not check block ancestry, reconstruct headers or verify consensus. The signed root is trusted because the publisher is trusted. A dishonest publisher, replaced publisher enrollment, host rollback of both persistent records, or compromised clock invalidates the associated trust assumptions.

The test backend signs transfer digests from a newly verified in-memory review, not from an unsigned review receipt submitted by a relay. The external worker in this folder is an automatic-confirmation test driver only. It is not a production authorization interface.
