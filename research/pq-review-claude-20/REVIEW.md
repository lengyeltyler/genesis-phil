# Claude review 20 — private review session and context digest (`contextDigest`, `openReviewSession`)

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-12 UTC.
- **Remote HEAD** (`research/pq18-recovery-progress`, confirmed with `git ls-remote`): `41cea9f2e02d7d4759bea1b25bd6d40839ef2278`, parent `72a9d5dbea8d5373b465eb87fe36314fe524d234`. Reviewed from a fresh disposable clone.
- **Local HEAD** of the stale Mac checkout reachable here: `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`. Untouched apart from this new untracked directory beside reviews 14–19.
- **Test copy:** a disposable Linux copy of the local research tree with the five changed v3 files overlaid. All 162 runnable `.cjs` files under `research/` (excluding review directories) match `41cea9f` by sha256.

Scope: review only. Original reviews, probes and result files preserved. No real wallet, credentials, migration, signing service, broadcasting, installation or export writer. **Not a production certification. All execution, adoption and physical-validation gates remain open. No real lock or recovery authority exists.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (103 entries from `41cea9f`; file sha256 `fac9053a…853f`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity and delta
- [RAN] From `pq-18`: `results/current-revision-review.sha256` **79/79** match. From `research`: `results/source-sha256.json` **41/41** match.
- [RAN] **30 baseline modules** (`pq-16/*.cjs`, `pq-17/*.cjs`): identical between `41cea9f` and the local `68533db` tree (30/30, list sha256 `44e34a33…0497`). No diff under `pq-16`/`pq-17` since `72a9d5d`.
- [RAN] `../pq-review-claude-19/pq18-reviewed.sha256` against `41cea9f`: **90 match, 11 changed**: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, journal-v3-codec.cjs, journal-v3-envelope.cjs, journal-v3-stage.cjs, journal-v3-stage-tests.cjs, and results current-revision-review/journal-v3-stage-tests/source-sha256. New: REVIEW19-RESPONSE.md. Also changed outside my manifest: ../ROADMAP.md (now added).
- [RAN] All six review-19 files in the commit are byte-identical to my originals on the Mac.
- [CODE] **Schema exports:** the codec change is only `RECORD` added to its frozen exports; the envelope change is only `DOMAIN` added. Constants, encryption and wire formats are unchanged. Both export objects are frozen [RAN].
- [CODE] **No runtime import:** only the v3 modules, their tests and earlier Claude probes import v3 code. `journal-v3-stage.cjs` newly imports only `canonical` from `signer-codec.cjs`, the same function the envelope already uses for its AAD.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5, `/bin/ps` working)

| Suite | Recorded | Claude rerun | Class |
|---|---|---|---|
| journal-v3-stage-tests | 90 (Codex Mac) | **90 pass** | In-memory stage, evidence rechecks, context digest, one-shot session |
| journal-v3-codec-tests | 36 (Mac) | **36 pass** | Codec |
| exact-bytes-tests | 26 (Mac) | **26 pass** | Pure helper |
| tests (observation/model) | 66 (Mac) | **66 pass** | Actual collector/model |
| snapshot-classifier, evidence, store-identity | 26/33/13 (prior) | **pass** | Actual scanner |
| sealed-crash-tests | 4 (prior) | **4 pass** | Real child exits; process inspection works here |
| assembler-tests | 32 (prior) | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| sealed-journal-tests | 36 (prior) | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 (prior) | **14 pass** | **Synthetic ready flow: private stand-ins with a fabricated clear pool, not real evidence** |
| inclusion, authority, plan, plan-crash | 32/13/54/27 (prior) | **pass** | As before |

**Actual reruns: all 502 checks across 15 suites pass on `41cea9f`** (`reproduced-counts.txt`, every suite exit 0). Codex's 218 fresh Mac checks and 284 prior results are shown separately above. My earlier 487 were on `72a9d5d` only.

## 2. Verified facts
### Context digest [CODE, RAN]
- `fingerprint({scope, storeId})` requires `storeId` to be 64 lowercase hex, computes `scopeHash = sha256(canonical(scope))`, then `sha256(canonical({scopeHash, storeId, domain, envelope, record, stage}))`. **The password is never read**; extra context fields are ignored.
- **Independent derivation:** `claude20-context-digest.py` reimplements canonical JSON in Python (UTF-16 key order, compact separators, raw UTF-8) with the six documented literals. It reproduces the fixture digest `c62f43f0…f9a5` and a Unicode-stress scope (BMP-high, astral, nested and accented keys) `2f7a241d…6819`. **Plain code-point ordering gives a different digest (`afc11bf5…`)**, so the documented UTF-16 order is load-bearing for any reimplementation.
- **Boundaries** (`claude20-probe-results.json`):

  | Input | contextDigest |
  |---|---|
  | no password, different password, extra context field | unchanged |
  | top-level or nested key reorder | unchanged |
  | scope value change; `"1"` vs `1` | changed |
  | uppercase, 63-char or numeric `storeId`; `null` context; scope > 512 KiB | throws (snapshot refuses) |
  | `Date` vs `{}` in scope | **same** (R20-2) |
  | `{x: undefined}` vs missing `x` | different (R20-2) |

- **Reporting:** `recheck` lists `contextDigest` first. A bad `storeId` gives `stale:contextDigest`. A password-only change keeps the digest and fails stage authentication (`stale:before,after,label,currentRelation,tempRelation`). With a wrong password *and* an unsupported input, only the input is named (`stale:temp`), because unavailability short-circuits before authentication (R20-4).
- **Context hashing adds no key derivation** (0 scrypt runs).

### Unchanged exact-byte behaviour [RAN]
I loaded the `72a9d5d` stage module (hash `8e0487ae…`, matching my review-19 manifest) beside the new one and ran both on identical inputs:
- 11 snapshot cases (parent, child, descendant, missing, empty, one-byte change, torn temp, damaged stage): **identical** apart from the added `contextDigest`.
- All 121 snapshot × observation recheck pairs: **identical**.
- Unsupported inputs: identical.
- The low-level `recheck` still accepts a hand-made review copying fresh values (`unchanged`). As documented, it is a trusted value comparison, not an authorization interface.

### Session boundary [CODE, RAN]
- **Shape:** `openReviewSession(observe)` takes exactly one function argument (a second argument, a review object or an array throws). It calls `observe` once, requires a plain object whose own keys are exactly `context, current, stage, temp`, and holds the frozen snapshot only in its closure. The handle is frozen and exposes only `decide`.
- **One-shot:** `decide()` clears the source *before* re-reading. Any argument (even `undefined`), a second call, a throw, unavailable input, changed evidence or an invalid stage returns `'stale'`. Only an `unchanged` recheck returns the held label.
- **Probe results:**

  | Case | Result |
  |---|---|
  | open → decide, then decide again | label, then `stale` |
  | each field read once per observation (counting getters) | 2 reads per field in total |
  | getter re-entering `decide` during the second read | inner `stale`, outer label |
  | symbol key at open / at decide | throws / `stale` |
  | async observer, inherited keys, array, throwing observer | throws at open |
  | bad `storeId` at open / at decide | throws / `stale` |
  | password change at decide | `stale` |
  | reordered scope or extra context field at decide | label (same public identity) |
  | detached `decide` (no `this`) | label |
  | invalid stage | `stale` on every attempt; never `invalid_stage` |
  | context changed then restored before decide | label (restoration limit) |
  | **dishonest cached observer while the "disk" changes** | **label** (R20-1) |
  | **two sessions on the same source** | **both return the label** (R20-1) |

- **Labels returned:** `roll_forward_eligible` (parent, or parent with temp = child), `already_installed_clear_stage` (child), `foreign_preserve` (descendant, missing, torn temp). These are diagnostics only; nothing performs cleanup, replay or installation.
- **KDF counts:**

  | Path | scrypt runs |
  |---|---|
  | open or decide, parent | 3 |
  | open or decide, authenticated descendant | 5 |
  | open, damaged stage | 1 |
  | consumed decide | 0 |

  A session therefore costs 6–10, as before.

### Trusted comparison versus session boundary
`recheck` is a **pure value comparison** that trusts its review argument. `openReviewSession` is a **capability boundary**: the review never leaves its closure and no caller can supply one. That removes R19-1 *for callers*, but **the boundary is only as strong as the observation source.** The session cannot tell fresh reads from replayed ones, cannot exclude other observers or sessions, and cannot see restoration between reads.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R20-1 | Low — boundary for future use | `openReviewSession(observe)` | All freshness rests on the injected callback. A source returning cached bytes decides the label after the underlying evidence changed, and two sessions on one source both decide. Documented in the proposal and REVIEW19-RESPONSE; no authority follows today. | Before adoption, the reader must not be an injected callback. Module code should open, `fstat` and read the inventory itself under held locks, and the session should bind a lock-hold token (owner record digest plus a hold generation) that `decide` re-verifies. Allow one session per lock hold. |
| R20-2 | Info | `fingerprint` / shared `canonical` | `canonical` is not strict JSON: `undefined` becomes the bare token `undefined`, and `Date`/`Map`/`Set`/class instances collapse to `{}` (probe: `Date` = `{}`). The envelope AAD uses the same function, so this adds no new weakness, and the undefined case fails conservatively. But the digest is not portable to strict JSON implementations, and distinct non-plain scopes collide. | Validate `scope` as plain JSON data (plain prototypes, strings, finite numbers, booleans, null, arrays; no `undefined`) before both AAD and fingerprint, behind a new reviewed schema version rather than editing v3 in place. |
| R20-3 | Info | `decide()` | Every failure is the bare string `'stale'`; the reason is discarded. That is safe, but an operator cannot tell a context change from evidence drift or a failed read. | Return a frozen `{status:'stale', reason}` for diagnostics only, keeping the label unreachable on failure. |
| R20-4 | Info | `recheck` ordering | Unsupported inputs short-circuit before authentication, so simultaneous failures are partly reported (wrong password plus undefined temp lists only `temp`). Still stale. | Optional: document that `changed` is a lower bound, not a complete list. |
| R20-5 | Info — cost | KDF | Unchanged: 6–10 scrypt runs per session (R19-4). The context digest adds none. | Keep in the KDF decision. |

**No correctness or safety bug found.** R19-1 is addressed at the API boundary (the session never accepts a review; the low-level comparison remains trusted and documented). R19-2 is implemented (context digest named first). R19-3 is documented with a regression test. R19-4 is unchanged.

## 4. Source authority and inventory evidence that must join the model before filesystem adoption
The session currently binds only stage/current/temp bytes and public context. A locked recovery review would also need, captured and rechecked in the same session:
1. **Source authority:** the exact bytes and digest of the source authority marker and source store metadata, with verified identity (`sourceSessionId`, `authorityStoreId`) equal to the scope fields the context digest covers.
2. **Registration:** the v2 journal registration bytes, with registered `storeId` equal to `context.storeId`, plus the schema versions the context digest names. A mismatch must refuse, not merely be stale.
3. **Lock evidence:** owner records for the source guard, service, store guard and journal locks, in the established order, with a hold generation that `decide` re-verifies (R20-1). Stopped-owner evidence is routed through the single reviewed dispatcher.
4. **Complete bounded inventory:** sorted entries for the store directory, the source `pq18-*` namespace, and the registry and snapshot directories, each with name, type (regular only; symlinks refused), size and an exact content digest. Unknown artifacts refuse. Only `ENOENT` maps to `null`; every other error is unavailable.
5. **Exported snapshot:** the snapshot digest and its classification against the current record.
6. **Confirmation binding:** the explicit confirmation string covers one digest over all of the above together with the context digest.
7. **Durability:** directory fsync results and crash tests at every boundary. Reboot and physical power-loss testing remain separate gates.

## 5. Smallest next disconnected step
**An in-memory "evidence bundle" model that replaces the callback's raw tuple with a structured inventory, still with no filesystem.**
- Define a frozen bundle: authority marker bytes, registration bytes, lock owner records plus a hold generation, a sorted inventory of `{name, type, size, digest | null | 'unavailable'}`, and stage/current/temp.
- Compute `bundleDigest` from the canonical bundle plus `contextDigest`. The session holds the bundle digest, and `decide` requires an identical fresh bundle and an unchanged hold generation.
- Vectors:
  - unknown artifact refused
  - symlink or non-regular type refused
  - `ENOENT` → `null`, other errors → unavailable → stale
  - registration `storeId` ≠ context `storeId` refused
  - authority marker or scope mismatch refused
  - lock generation bump → stale
  - inventory order independence
  - a stale reason reported without the label (R20-3)
  - a strict plain-JSON scope check (R20-2)

Files in this directory: `REVIEW.md`, `pq18-reviewed.sha256`, `reproduced-counts.txt`, `claude20-probe.cjs`, `claude20-probe-results.json`, `claude20-context-digest.py`, `independent-context-digest.txt`.
