#!/bin/sh
set -eu
grid_root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
repo_root=$(CDPATH= cd -- "$grid_root/../.." && pwd)
if [ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/javac" ]; then
    grid_java_home=$JAVA_HOME
else
    grid_java_home=$(/usr/libexec/java_home -v 21 2>/dev/null || true)
fi
if [ -n "$grid_java_home" ]; then
    grid_javac="$grid_java_home/bin/javac"
    grid_java="$grid_java_home/bin/java"
else
    grid_javac=javac
    grid_java=java
fi
mkdir -p "$grid_root/build/classes"
"$grid_javac" --release 21 --add-modules jdk.httpserver -d "$grid_root/build/classes" \
    "$repo_root"/fabric/andy-native-body/src/client/java/com/wavy/andynative/conceptcore/*.java \
    "$grid_root"/src/com/wavy/conceptgrid/*.java
cd "$grid_root"
case "${1:-serve}" in
    test) exec "$grid_java" -cp build/classes com.wavy.conceptgrid.GridSmokeTest ;;
    serve) exec "$grid_java" --add-modules jdk.httpserver -cp build/classes com.wavy.conceptgrid.GridServer "${2:-8773}" ;;
    *) echo 'Usage: run.sh [test | serve [port]]' >&2; exit 2 ;;
esac
