#!/bin/sh
set -eu
grid_root=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
grid_url=http://127.0.0.1:8773
mkdir -p "$grid_root/build"
if ! curl --silent --fail --max-time 1 "$grid_url/api/scenarios" >/dev/null 2>&1; then
    nohup sh "$grid_root/run.sh" serve 8773 >"$grid_root/build/server.log" 2>&1 </dev/null &
    grid_pid=$!
    printf '%s\n' "$grid_pid" >"$grid_root/build/server.pid"
    grid_wait=0
    until curl --silent --fail --max-time 1 "$grid_url/api/scenarios" >/dev/null 2>&1; do
        grid_wait=$((grid_wait+1))
        if [ "$grid_wait" -ge 30 ] || ! kill -0 "$grid_pid" 2>/dev/null; then
            cat "$grid_root/build/server.log"
            exit 1
        fi
        sleep .2
    done
fi
open "$grid_url"
