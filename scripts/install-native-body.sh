#!/bin/sh
set -eu

if [ "$#" -ne 2 ]; then
    echo "Usage: $0 <OPERATOR_GAME_DIR> <BODY_GAME_DIR>" >&2
    exit 2
fi
operator_dir=$1
body_dir=$2
repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
jar_path=$(find "$repo_root/fabric/andy-native-body/build/libs" -maxdepth 1 -type f -name 'andy-native-body-*.jar' ! -name '*-sources.jar' -print -quit)
test -f "$jar_path" || { echo "Build the mod first with scripts/build-native-body.sh" >&2; exit 1; }
test "$operator_dir" != "$body_dir" || { echo "Operator and BODY game directories must be different" >&2; exit 1; }

for game_dir in "$operator_dir" "$body_dir"; do
    test -d "$game_dir" || { echo "Missing game directory: $game_dir" >&2; exit 1; }
done

mkdir -p "$operator_dir/mods" "$operator_dir/config" "$body_dir/mods" "$body_dir/config"
cp -n "$jar_path" "$operator_dir/mods/"
cp -n "$jar_path" "$body_dir/mods/"
printf '{\n  "role": "OPERATOR"\n}\n' > "$operator_dir/config/andy-native-body.json.new"
printf '{\n  "role": "BODY"\n}\n' > "$body_dir/config/andy-native-body.json.new"
echo "Jar copied without overwriting existing files."
echo "Review and rename each .json.new role file to andy-native-body.json before launch."
