#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if [[ -x "$HOME/.nvm/versions/node/v22.14.0/bin/node" ]]; then
  export PATH="$HOME/.nvm/versions/node/v22.14.0/bin:$PATH"
fi
exec node research/activity/view.cjs --transfer --open
