# Claude review 09 response

December 11, 2026. All 73 reviewed hash entries matched before these edits. Claude independently reproduced 311 checks on Linux at the preceding checkpoint; that is not review of this new code.

- R9-1: random store identity is authenticated in v2 metadata, record and stage and pinned by v2 source registration. The scanner requires the pin. A fresh store at the registered path with a matching new snapshot is refused. No migration of v1 formats. This addresses normal fresh initialization/substitution, not a malicious password holder re-sealing old identity or coordinated rollback. Independent review pending.
- R9-2: SNAPSHOT-EXPORT-DESIGN.md defines proposed states and review/commit requirements. No export writer added; availability/recovery work remains open.
- R9-3: added 13 scanner/identity checks, including missing/extra registration or snapshot, pending stage, store change during scan and rollback of only the store. The between-read case uses a private dependency wrapper in the test process, not a production injection API.
- R9-4: remains open. Authenticated metadata adds one KDF per open, bringing this scanner path to six per operation per scan, twelve per two-scan round. No performance claim.
- R9-5: interrupted registration remains fail-closed with no recovery path.

Fresh macOS suites: sealed journal 36, identity/scanner 13, sealed crash 4, offline evidence 33, assembler 32, inclusion 32, isolated stand-in flow 14 (164). Prior unchanged suites: observation/model 66, authority 13, plan store 54, plan crash 27 (160). Total recorded checks: 324. Fresh result counts must be read alongside their scope; fabricated clear-pool flow is not real ready-path coverage.

R8-4, R8-6, R8-7, setup/export interruption, whole-store rollback, source execution lease, pending-pool evidence, inner signatures, custody and physical durability remain open. R7-1 adoption, F1, F2 and F02-06 remain gates. No signing, broadcasting, live adoption or production certification.
