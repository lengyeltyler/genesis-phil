#!/bin/bash
set -euo pipefail
# Open the exact checkout used for the passing WebKit and Ethereum fork rehearsal.
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null || ! node -e 'process.exit(+process.versions.node.split(".")[0]>=22?0:1)'; then
  if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
    set +u
    source "$HOME/.nvm/nvm.sh"
    nvm use --silent 22 >/dev/null
    set -u
  fi
fi
runner_dir="$(mktemp -d "${TMPDIR:-/tmp}/phil-device-run.XXXXXX")"
revision=5029572b171fba3eb91461984434df6fce219a42
git -C "$runner_dir" init -q
git -C "$runner_dir" fetch -q --depth=1 https://github.com/lengyeltyler/genesis-phil.git "$revision"
git -C "$runner_dir" checkout -q --detach FETCH_HEAD
[[ "$(git -C "$runner_dir" rev-parse HEAD)" == "$revision" ]]
exec /bin/bash "$runner_dir/research/identity-sprint/mobile/Run-Sprint-3.command"
