# Phil transaction replay

Open [Phil-Replay.html](Phil-Replay.html) directly in a browser after downloading or cloning. The page works offline without installing anything. Start with **Lost reply**, then **Receipt disappeared**. Inspect the recorded evidence to compare the transaction hash before and after lookup.

The five cases display the 21 public snapshots in the [existing PQ-10 transcript](../pq-10/results/workflow.json). This is a historical view. Some operations have fewer snapshots. The page neither infers missing events nor queries a wallet. Explanations are written for these fixed fixtures. The [original run](../pq-10/RESULTS.md) used disposable test keys and a local EVM. PQ-18 remains disconnected.

Run `node research/replay/refresh.cjs --check` to verify the embedded projection against the pinned source. Running without the flag regenerates it. A new source digest requires reviewing the scenario descriptions and exposed fields first.

On December 18, 2026, a temporary browser harness stepped through every record at 390 and 1200 CSS pixels, with the evidence panel open, and checked navigation, reset and horizontal overflow. This checks the viewer only. No wallet suites or transfers were repeated.
