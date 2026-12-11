#!/usr/bin/env bash
# Reproduces every result in REVIEW.md. Needs: node (any recent), python3 >= 3.10. No network, no npm install.
# Default layout: this directory sits inside research/ next to pq-01..pq-03 (override with PHIL_RESEARCH).
set -euo pipefail
cd "$(dirname "$0")"
R="${PHIL_RESEARCH:-$(cd .. && pwd)}"; export PHIL_RESEARCH="$R"
mkdir -p out
node tools/compile_local.cjs "$R/pq-01/node_modules/solc/soljson.js" out/build.json \
  ControlStudy.sol="$R/pq-03/ControlStudy.sol" SLH128sScratchStudy.sol="$R/pq-01/SLH128sScratchStudy.sol" \
  SLH128sVectorStudy.sol="$R/pq-02/SLH128sVectorStudy.sol" SLH128sStressStudy.sol="$R/pq-02/SLH128sStressStudy.sol" \
  StressBatchStudy.sol="$R/pq-02/StressBatchStudy.sol" | tee out/compile.log
python3 tools/keccak.py | tee out/keccak.log
for t in t_slh_selftest t_evm_verifier t_diff_fuzz t_control_real t_control_findings t_gas_bound; do
  echo "== $t"; python3 -I "tests/$t.py" | tee "out/$t.log"
done
