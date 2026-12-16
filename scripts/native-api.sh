#!/usr/bin/env bash
# The number FOF Music for iPhone uses to decide whether downloaded screens fit the app it is
# running (src-tauri/src/ui_ota.rs reads it from src-tauri/native-api at build time).
#
# It is worked out from everything that is not screens: the Rust core, the Swift audio engine, the
# crates and the lock file at this commit. Any change there gives a new number, so screens built
# after a native change never reach a phone whose app was built before it, and nobody has to
# remember to bump a file. A change under ui/ alone keeps the number, so it can go out on its own.
#
#   scripts/native-api.sh           prints the number
#   scripts/native-api.sh --write   also writes it into src-tauri/native-api (CI only)
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
hex=$(git ls-tree -r HEAD -- src-tauri crates Cargo.toml Cargo.lock \
	| grep -v $'\tsrc-tauri/native-api$' | sha256sum | cut -c1-7)
n=$((16#$hex))
if [ "${1:-}" = "--write" ]; then printf '%s\n' "$n" > src-tauri/native-api; fi
echo "$n"
