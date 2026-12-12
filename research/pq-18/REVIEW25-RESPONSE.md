# Claude review 25 response

The active checkout and GitHub matched d7fe9cac58c430418dec39c7df7597155ff34f33 before edits. Verified 143 reviewed hashes, 93 checkpoint entries, 48 sources and 30 baseline pins. Preserved all ten [review files](../pq-review-claude-25/REVIEW.md), including the original probe output and subsequent runs. Claude reproduced all 630 parent checks across seventeen suites on non-root Linux with zero skips. This checkpoint awaits independent review.

## Findings

- R25-1. All 600 restored changes in Claude's delayed trials had advanced ctime. Only 19–23 of 200 immediate chmod restorations per run changed ctime. The harness now samples ctime and mtime after acquisition. All five delayed restore cases and the timestamp-only case refused on this Mac. Tests record the actual clock outcome. Same-tick restoration remains possible.
- R25-2. Move each target into a fresh private directory and compare its identity to the retained descriptor before deletion. Both injected pre-rename substitutions preserved the replacement and reported unavailable. This does not make filesystem operations atomic.
- R25-3. Injected lock unlink and root removal failures left the corresponding moved entry intact. Tests verify identity before cleaning their isolated parent. A failed disposal revokes the handle. Manual inspection of preserved artifacts is still required.
- R25-4. The synchronous wrapper verifies the sibling on exit, including exceptional exits.
- R25-5. Apply private modes through creation descriptors. The 0277 umask case passed. On macOS moving a locked-down directory across parents also required restoring access on the original root descriptor.
- R25-6. Kept the existing sibling suffix for compatibility. The [contract](JOURNAL-V3-PROPOSAL.md#review-25--disposable-review-through-release) distinguishes it from the two in-tree owner slots.

## Cohesive fixture milestone

A new test-only bridge reserves one handle, captures evidence internally and compares the epoch, lock and fresh rows and file identities through decision and explicit release. Tests cover lost and reacquired siblings, identical-byte writes, direct drift, inode swaps, wrong handles, holder exit, failed acquisition, duplicate holds, disposal during review and loss after decision. Exit leaves no transferable session. A direct write restored between samples can still pass. The verifier and sibling evidence stay outside the digest. No new runtime imports or action authority.

## Test accounting

Fresh macOS Node v22.14.0 passes total 375. Inventory 105 under a 64-descriptor limit, bundle 52, stage 90, codec 36, exact bytes 26 and observation/model 66. Inventory uses synthetic wallet data and actual disposable files. Equal-metadata trials and two special mode bits use simulated metadata. The remaining eleven suites contribute 284 unchanged prior checks because process inspection is restricted locally. Recorded total 659 across seventeen suites. Fourteen ready-flow checks still fabricate a clear pool. The real collector cannot produce a ready plan.

The [testnet MVP roadmap](../TESTNET-MVP.md) defines the remaining evidence gates and the next combined provider and pending-evidence milestone. F1, F2, F02-06, source adoption, export, rollback, custody, physical durability and execution remain open. No live RPC, signing, migration, submission, deployment or unlock optimization.
