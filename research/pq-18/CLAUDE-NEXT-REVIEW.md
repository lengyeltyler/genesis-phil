# Review request: registered current journal checkpoint

Please independently review the changes after review 08 on `research/pq18-recovery-progress`. Review only; preserve implementation files and original results, and use a disposable checkout for reruns. No real wallet registration/migration, real secrets, signing, broadcasting or execution connection.

Start with REVIEW08-RESPONSE.md, JOURNAL-REGISTRATION.md and ../ROADMAP-STATUS.md. Current code/docs are pinned in results/current-revision-review.sha256; paths are relative to pq-18. Compare with ../pq-review-claude-08/pq18-reviewed.sha256.

Focus on:

- Source registration, rather than a caller, supplies the sealed-store path.
- Scanner authenticates its current record, requires exported snapshot equality and rechecks the store before return.
- Restoring revision 1 or the previous snapshot is refused while the registered store remains newer. Whole-store/source rollback is explicitly not solved.
- Legacy `journal/` stays old-format; new registrations and snapshots have separate directories. Full live adoption is still blocked.
- Unchanged observations do not write or consume revisions, including at the cap.
- Staged original-transaction changes and retained-inclusion loss are refused; wrong-operation and unregistered-source cases are tested.

Fresh Mac results: sealed journal 36, sealed crash 4, evidence 33, assembler 32, inclusion 32, assembler stand-in flow 14 (151 fresh). Prior unchanged results: observation/model 66, authority 13, plan store 54, plan crash 27 (160 prior). Recorded total 311. Review 08 independently reproduced the preceding 301-check baseline. Distinguish actual acquisition from stand-in flow tests.

R8-4 KDF cost, R8-6 shared AAD and R8-7 recovery-guard interruption remain open. Also open: setup interruption, registry/snapshot missing-data policy, whole-store rollback, execution lease, pending-pool observations, inner SLH validation, custody and physical durability. No adoption or production certification is claimed; R7-1/F1/F2/F02-06 stay open.

Please record reviewed hashes, actual rerun counts, findings and the smallest next disconnected step in ../pq-review-claude-09/REVIEW.md. Do not modify the code during review.
