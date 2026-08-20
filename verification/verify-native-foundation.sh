#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
expected_public=6f2939eb12c62296a73136248a5eabc5b027674a
expected_private_backup=8cefe2357844e44f3d4316fa10334ee8e50e8097

cd "$repo_root"
test "$(git branch --show-current)" = native-fabric-body
test "$(git remote get-url origin)" = https://github.com/Wavy77/Minecraft-AI-Agent-Lab-pre-native-2026-08-20.git
test "$(git ls-remote https://github.com/Wavy77/Minecraft-AI-Agent-Lab.git refs/heads/main | awk '{print $1}')" = "$expected_public"
test "$(git ls-remote origin refs/heads/main | awk '{print $1}')" = "$expected_private_backup"

node -e "const p=require('./package.json');if(p.scripts.start!=='node main.js'||p.scripts['start:native-andy']!=='node native_main.js')process.exit(1)"
grep -q '"mineflayer"' package.json
test -f src/agent/library/skills.js
if grep -R -E "from ['\"].*(mineflayer|mindcraft/mindcraft)|initBot" native_main.js src/native; then
    echo "Native startup unexpectedly imports legacy bot startup" >&2
    exit 1
fi

npm run test:native-andy
(cd fabric/andy-native-body && ./gradlew build)
jar_path=$(find fabric/andy-native-body/build/libs -maxdepth 1 -type f -name 'andy-native-body-*.jar' ! -name '*-sources.jar' -print -quit)
test -n "$jar_path"
unzip -p "$jar_path" fabric.mod.json | grep -q '"id": "andy_native_body"'
shasum -a 256 "$jar_path"
echo "Native foundation verification passed"
