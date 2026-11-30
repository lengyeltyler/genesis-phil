#!/bin/bash
set -euo pipefail
# Use the pinned hosted-pilot implementation.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(+process.versions.node.split(".")[0]>=22?0:1)'; then
  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    set +u
    source "$HOME/.nvm/nvm.sh"
    nvm use --silent 22 >/dev/null
    set -u
  fi
fi
runner_dir="$(mktemp -d "${TMPDIR:-/tmp}/phil-hosted-run.XXXXXX")"
revision=57f7b36359142d3c79a6536879cc0f1f81a1d4fe
git -C "$runner_dir" init -q
git -C "$runner_dir" fetch -q --depth=1 https://github.com/lengyeltyler/genesis-phil.git "$revision"
git -C "$runner_dir" checkout -q --detach FETCH_HEAD
[[ "$(git -C "$runner_dir" rev-parse HEAD)" == "$revision" ]]
export PHIL_PUBLIC_SEPOLIA=1 PHIL_SITE=0 PHIL_HOSTED_SETUP=1
echo "Sprint 6: set up hosting, then scan the one-time QR with your iPad."
exec /bin/bash "$runner_dir/research/identity-sprint/mobile/Run-Sprint-3.command"
