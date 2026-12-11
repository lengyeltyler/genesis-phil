# Claude review 13 response

December 11, 2026. Verified all 84 review hashes before editing. Claude independently reproduced 349 checks on Linux at ba79a62. This patch awaits independent review.

R13-1: added standalone exact-bytes.cjs with Buffer-only SHA-256 over exact bytes and bounded strict base64 encode/decode. Decoder checks encoded capacity, full-string alphabet/padding pattern, decode/re-encode equality and decoded capacity. Frozen exports; no storage, signing, network or format API. Published independently generated vector expectations cover whitespace/newline/key-order hashes and lenient decoder cases, including missing padding, junk and nonzero pad bits. Empty bytes are permitted only at primitive level. No runtime store/scanner imports it.

R13-2: added a private-load scanner test that creates a reserved entry after the first root walk, while source locks are held. It verifies two root walks, refusal at the second, artifact preservation, no selected evidence and lock release. The private dependency wrapper does not mutate shared module exports or add a production test hook. Runtime scanner code is unchanged.

R13-3: export design now requires all newly introduced writer artifacts to use the reserved namespace, including temporary/setup artifacts. Existing shared locks are explicitly distinguished.

R13-4 unchanged: current scan remains eight scrypt operations per registered operation, sixteen per two-scan round.

Fresh Mac checks: exact bytes 26, classifier/scanner 26 = 52. Prior unchanged: 324 (the other eleven suites from review 13). Total recorded 376 across thirteen suites. No v3 record format, store integration, export writer, migration, signing/broadcasting connection or unlock optimization. Adoption, execution and physical-durability gates remain open.
