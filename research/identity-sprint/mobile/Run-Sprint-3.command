#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
printf '\nPhil · two-device recovery rehearsal\n\n'
for tool in node npm git python3; do
  command -v "$tool" >/dev/null || { echo "Install $tool and reopen this launcher."; exit 1; }
done
if ! node -e 'if (+process.versions.node.split(".")[0]<22)process.exit(1)'; then
  echo 'Use Node 22.14 or later.'; exit 1
fi
if ! command -v cloudflared >/dev/null; then
  echo 'Installing the Cloudflare test tunnel with Homebrew.'
  brew install cloudflared
fi
cache="${TMPDIR:-/tmp}/phil-sprint3-deps"
mkdir -p "$cache"
checkout_dependency() {
  local name="$1" remote="$2" revision="$3"
  local location="$cache/$name-$revision"
  if [[ ! -d "$location/.git" ]]; then
    mkdir -p "$location"
    git -C "$location" init -q
    git -C "$location" fetch -q --depth=1 "$remote" "$revision"
    git -C "$location" checkout -q --detach FETCH_HEAD
  fi
  [[ "$(git -C "$location" rev-parse HEAD)" == "$revision" ]]
  git -C "$location" diff --quiet HEAD
}
ver=cca262b537a5ac2ee55efb427e5c61de0308e566
noble=17834f542f8f6f8e60f5ae0b9718f404ea95c5d5
checkout_dependency verifier https://github.com/fireblocks-labs/evm-ml-dsa-verifier.git "$ver"
checkout_dependency noble https://github.com/paulmillr/noble-post-quantum.git "$noble"
export PHIL_VERIFIER_SRC="$cache/verifier-$ver"
export PHIL_NOBLE_SRC="$cache/noble-$noble"
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
cd ..
npm ci --ignore-scripts --no-audit --no-fund
export PHIL_MOBILE=1 PHIL_TUNNEL=1
# The hands-on exercise uses a private in-memory chain without RPC credentials.
unset PHIL_ARCHIVE_RPC PHIL_FORK_BLOCK
if [[ "${PHIL_HOSTED_SETUP:-0}" == 1 ]]; then
  export PHIL_ORIGIN_FILE="$(mktemp)"
  trap 'rm -f "$PHIL_ORIGIN_FILE"' EXIT
  node hosted/deploy.cjs
  PHIL_STABLE_SIGNER="$(cat "$PHIL_ORIGIN_FILE")"
  export PHIL_STABLE_SIGNER
  rm -f "$PHIL_ORIGIN_FILE"
  if [[ "${PHIL_GALLERY:-0}" == 1 ]]; then echo 'Open the gallery on the iPad first. Keep Terminal open for the later rotation.'; else echo 'Keep Terminal open for the one-time iPad recovery.'; fi
  exec node sepolia/live.cjs start
fi
echo 'Keep this Terminal window open. Scan the pairing QR with your iPhone first.'
if [[ "${PHIL_PUBLIC_SEPOLIA:-0}" == 1 ]]; then
  exec node sepolia/live.cjs start
fi
exec node demo.cjs
