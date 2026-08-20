#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
destination="$repo_root/.native-deps/baritone-1.21.11"
expected=bc3dcde2fdb7568ec3a1aade475f1a8ebe574e09

if [ -e "$destination" ]; then
    echo "Refusing to overwrite existing dependency checkout: $destination" >&2
    exit 1
fi
mkdir -p "$(dirname -- "$destination")"
git clone --filter=blob:none --no-checkout https://github.com/cabaletta/baritone.git "$destination"
git -C "$destination" fetch --depth 1 origin "$expected"
git -C "$destination" checkout --detach "$expected"
actual=$(git -C "$destination" rev-parse HEAD)
test "$actual" = "$expected"
echo "Verified Baritone 1.21.11 pin: $actual"
echo "This checkout is not enabled until the MotorIntentBus bypass audit passes."
