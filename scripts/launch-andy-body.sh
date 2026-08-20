#!/bin/sh
set -eu

if [ "$#" -ne 1 ]; then
    echo "Usage: $0 <LAN_PORT>" >&2
    exit 2
fi
lan_port=$1
case "$lan_port" in
    *[!0-9]*|'') echo "LAN port must be numeric" >&2; exit 2 ;;
esac
if [ "$lan_port" -lt 1 ] || [ "$lan_port" -gt 65535 ]; then
    echo "LAN port must be between 1 and 65535" >&2
    exit 2
fi

repo_root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$repo_root/fabric/andy-native-body"
echo "Launching isolated BODY client as offline username andy -> 127.0.0.1:$lan_port"
exec ./gradlew runAndyClient --args="--username andy --quickPlayMultiplayer 127.0.0.1:$lan_port"
