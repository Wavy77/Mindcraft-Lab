#!/bin/sh
set -eu

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo_root/fabric/andy-native-body"
./gradlew clean build
jar_path=$(find build/libs -maxdepth 1 -type f -name 'andy-native-body-*.jar' ! -name '*-sources.jar' -print -quit)
test -n "$jar_path"
shasum -a 256 "$jar_path"
echo "Built: $repo_root/fabric/andy-native-body/$jar_path"
