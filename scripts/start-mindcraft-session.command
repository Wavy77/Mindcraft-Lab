#!/bin/zsh

set -u
set -o pipefail

PROJECT_DIR="/Users/wavy/Documents/Internshit/Mindcraft/mindcraft-develop"
SCRIPT_VERSION="2026-07-10-chatgpt-app-rename"
MINECRAFT_DIR="$HOME/Library/Application Support/minecraft1211"
MINECRAFT_LOG="$MINECRAFT_DIR/logs/latest.log"
MINECRAFT_PROFILES="$HOME/Library/Application Support/minecraft/launcher_profiles.json"
MINECRAFT_PROFILE_ID="fabric-loader-1.21.11"
MINECRAFT_VERSION_ID="fabric-loader-0.19.1-1.21.11"
CODEX_APP_PATH="${MINDCRAFT_CODEX_APP_PATH:-}"
CODEX_APP_NAME="${MINDCRAFT_CODEX_APP_NAME:-}"
CODEX_PROCESS_NAME="${MINDCRAFT_CODEX_PROCESS_NAME:-}"
CODEX_BUNDLE_ID="${MINDCRAFT_CODEX_BUNDLE_ID:-com.openai.codex}"
CODEX_STATE="$HOME/.codex/.codex-global-state.json"
CODEX_THREADS_DB="$HOME/.codex/state_5.sqlite"
CODEX_PROJECT_CWD="/Users/wavy/Documents/Internshit/Mindcraft"
CODEX_THREAD_ID_OVERRIDE="${MINDCRAFT_CODEX_THREAD_ID:-}"
CODEX_THREAD_TITLE_QUERY="${MINDCRAFT_CODEX_THREAD_TITLE_QUERY:-%graph%visualizer%}"
LAN_PORT="55916"
GRAPH_VISUALIZER_URL="http://127.0.0.1:8765"
CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
CHROME_PROFILE_DIRECTORY="Profile 5"
CHROME_TAB_GROUP_NAME="Mindcraft"
LOG_FILE="/tmp/mindcraft-session-launcher.log"
LOCK_DIR="/tmp/mindcraft-session-launcher.lock"
NATIVE_CLICK="/tmp/mindcraft-native-click-$UID"
CHROME_TEXT_LOCATOR="/tmp/mindcraft-chrome-text-locator-$UID"
CHROME_SCREENSHOT="/tmp/mindcraft-chrome-tab-group-$UID.png"
SESSION_STARTED_AT="0"

exec > >(tee -a "$LOG_FILE") 2>&1

timestamp() {
  date "+%Y-%m-%d %H:%M:%S"
}

log() {
  printf '[%s] %s\n' "$(timestamp)" "$*"
}

show_error() {
  local message="$1"
  log "ERROR: $message"
  /usr/bin/osascript - "$message" <<'APPLESCRIPT' >/dev/null 2>&1 || true
on run argv
  display dialog (item 1 of argv) with title "Mindcraft launcher" buttons {"OK"} default button "OK" with icon stop
end run
APPLESCRIPT
}

cleanup() {
  rmdir "$LOCK_DIR" >/dev/null 2>&1 || true
}

wait_for_log() {
  local pattern="$1"
  local timeout_seconds="$2"
  local started_at
  started_at="$(date +%s)"

  while (( $(date +%s) - started_at < timeout_seconds )); do
    if [[ -f "$MINECRAFT_LOG" ]]; then
      local log_modified_at
      log_modified_at="$(/usr/bin/stat -f '%m' "$MINECRAFT_LOG" 2>/dev/null || printf '0')"
      if (( log_modified_at >= SESSION_STARTED_AT )) && /usr/bin/grep -Fq "$pattern" "$MINECRAFT_LOG"; then
        return 0
      fi
    fi
    sleep 1
  done

  return 1
}

log_start_line() {
  local line_count

  if [[ ! -f "$MINECRAFT_LOG" ]]; then
    printf '1\n'
    return 0
  fi

  line_count="$(/usr/bin/wc -l < "$MINECRAFT_LOG" | /usr/bin/tr -d ' ')"
  printf '%d\n' "$((line_count + 1))"
}

wait_for_log_from_line() {
  local pattern="$1"
  local timeout_seconds="$2"
  local start_line="$3"
  local started_at

  started_at="$(date +%s)"
  while (( $(date +%s) - started_at < timeout_seconds )); do
    if [[ -f "$MINECRAFT_LOG" ]] && /usr/bin/tail -n +"$start_line" "$MINECRAFT_LOG" | /usr/bin/grep -Fq "$pattern"; then
      return 0
    fi
    sleep 1
  done

  return 1
}

port_is_listening() {
  /usr/sbin/lsof -nP -iTCP:"$LAN_PORT" -sTCP:LISTEN >/dev/null 2>&1
}

resolve_codex_app() {
  local candidate
  local info_plist

  if [[ -n "$CODEX_APP_PATH" && ! -d "$CODEX_APP_PATH" ]]; then
    CODEX_APP_PATH=""
  fi

  if [[ -z "$CODEX_APP_PATH" ]]; then
    for candidate in /Applications/Codex.app /Applications/ChatGPT.app; do
      if [[ -d "$candidate" ]]; then
        CODEX_APP_PATH="$candidate"
        break
      fi
    done
  fi

  if [[ -z "$CODEX_APP_PATH" || ! -d "$CODEX_APP_PATH" ]]; then
    return 1
  fi

  info_plist="$CODEX_APP_PATH/Contents/Info.plist"
  if [[ -f "$info_plist" ]]; then
    CODEX_BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$info_plist" 2>/dev/null || printf '%s' "$CODEX_BUNDLE_ID")"
    CODEX_APP_NAME="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleName' "$info_plist" 2>/dev/null || /usr/bin/basename "$CODEX_APP_PATH" .app)"
    CODEX_PROCESS_NAME="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$info_plist" 2>/dev/null || printf '%s' "$CODEX_APP_NAME")"
  fi

  [[ -n "$CODEX_APP_NAME" ]] || CODEX_APP_NAME="$(/usr/bin/basename "$CODEX_APP_PATH" .app)"
  [[ -n "$CODEX_PROCESS_NAME" ]] || CODEX_PROCESS_NAME="$CODEX_APP_NAME"
  [[ -n "$CODEX_BUNDLE_ID" ]] || CODEX_BUNDLE_ID="com.openai.codex"
}

find_minecraft_pid() {
  /usr/bin/pgrep -nf 'net\.fabricmc\.loader\.impl\.launch\.knot\.KnotClient|net\.minecraft\.client\.main\.Main' 2>/dev/null
}

prepare_native_click() {
  if [[ -x "$NATIVE_CLICK" ]]; then
    return 0
  fi

  /usr/bin/swiftc -O -o "$NATIVE_CLICK" - <<'SWIFT'
import CoreGraphics
import Foundation

let arguments = CommandLine.arguments
guard arguments.count == 3,
      let x = Double(arguments[1]),
      let y = Double(arguments[2]) else {
    exit(2)
}

let point = CGPoint(x: x, y: y)
CGEvent(
    mouseEventSource: nil,
    mouseType: .mouseMoved,
    mouseCursorPosition: point,
    mouseButton: .left
)?.post(tap: .cghidEventTap)
usleep(120_000)
CGEvent(
    mouseEventSource: nil,
    mouseType: .leftMouseDown,
    mouseCursorPosition: point,
    mouseButton: .left
)?.post(tap: .cghidEventTap)
usleep(100_000)
CGEvent(
    mouseEventSource: nil,
    mouseType: .leftMouseUp,
    mouseCursorPosition: point,
    mouseButton: .left
)?.post(tap: .cghidEventTap)
SWIFT
}

prepare_chrome_text_locator() {
  if [[ -x "$CHROME_TEXT_LOCATOR" ]]; then
    return 0
  fi

  /usr/bin/swiftc -O -o "$CHROME_TEXT_LOCATOR" - <<'SWIFT'
import CoreGraphics
import Foundation
import ImageIO
import Vision

let arguments = CommandLine.arguments
guard arguments.count == 3 else {
    exit(2)
}

let imageURL = URL(fileURLWithPath: arguments[1]) as CFURL
let targetText = arguments[2].lowercased()

guard let source = CGImageSourceCreateWithURL(imageURL, nil),
      let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
    exit(2)
}

let request = VNRecognizeTextRequest()
request.recognitionLevel = .accurate
request.usesLanguageCorrection = false

do {
    try VNImageRequestHandler(cgImage: image).perform([request])
} catch {
    exit(2)
}

let displayBounds = CGDisplayBounds(CGMainDisplayID())
for observation in request.results ?? [] {
    guard let candidate = observation.topCandidates(1).first else {
        continue
    }

    let box = observation.boundingBox
    let recognizedText = candidate.string.lowercased()

    // Saved tab groups appear on Chrome's bookmarks bar near the top of the screen.
    if recognizedText.hasPrefix(targetText) && box.midY > 0.80 && box.midY < 0.90 {
        let x = displayBounds.origin.x + box.midX * displayBounds.width
        let y = displayBounds.origin.y + (1.0 - box.midY) * displayBounds.height
        print("\(x) \(y)")
        exit(0)
    }
}

exit(1)
SWIFT
}

open_mindcraft_browser_workspace() {
  local coordinates
  local graph_tab_found

  if [[ ! -x "$CHROME_BIN" ]]; then
    log "Google Chrome is not installed at the expected path; skipping browser setup."
    return 1
  fi

  if /usr/bin/pgrep -x "Google Chrome" >/dev/null 2>&1; then
    graph_tab_found="$(/usr/bin/osascript - "$GRAPH_VISUALIZER_URL" <<'APPLESCRIPT' 2>/dev/null || true
on run argv
  set graphURL to item 1 of argv

  tell application "Google Chrome"
    repeat with windowIndex from 1 to count of windows
      set targetWindow to window windowIndex
      repeat with tabIndex from 1 to count of tabs of targetWindow
        if URL of tab tabIndex of targetWindow starts with graphURL then
          set active tab index of targetWindow to tabIndex
          set index of targetWindow to 1
          activate
          return "found"
        end if
      end repeat
    end repeat
  end tell

  return "missing"
end run
APPLESCRIPT
)"

    if [[ "$graph_tab_found" == "found" ]]; then
      log "The Chrome '$CHROME_TAB_GROUP_NAME' group is already open; focused the graph visualizer."
      return 0
    fi
  fi

  if ! prepare_native_click || ! prepare_chrome_text_locator; then
    log "Could not prepare the Chrome saved-tab-group helper."
    return 1
  fi

  log "Opening Chrome with the Wavy profile."
  "$CHROME_BIN" --profile-directory="$CHROME_PROFILE_DIRECTORY" "chrome://newtab/" >/dev/null 2>&1
  sleep 1

  /usr/bin/osascript <<'APPLESCRIPT' >/dev/null 2>&1
tell application "Google Chrome"
  activate

  if (count of windows) is 0 then
    make new window
  end if

  set targetWindow to front window
  set newTabIndex to 0

  repeat with tabIndex from 1 to count of tabs of targetWindow
    if URL of tab tabIndex of targetWindow starts with "chrome://newtab" then
      set newTabIndex to tabIndex
      exit repeat
    end if
  end repeat

  if newTabIndex is 0 then
    make new tab at end of tabs of targetWindow with properties {URL:"chrome://newtab/"}
    set newTabIndex to count of tabs of targetWindow
  end if

  set active tab index of targetWindow to newTabIndex
  set index of targetWindow to 1
end tell
APPLESCRIPT

  sleep 1
  rm -f "$CHROME_SCREENSHOT"
  if /usr/sbin/screencapture -x "$CHROME_SCREENSHOT"; then
    coordinates="$("$CHROME_TEXT_LOCATOR" "$CHROME_SCREENSHOT" "$CHROME_TAB_GROUP_NAME" 2>/dev/null || true)"
    rm -f "$CHROME_SCREENSHOT"

    if [[ -n "$coordinates" ]]; then
      log "Opening the Chrome '$CHROME_TAB_GROUP_NAME' saved tab group."
      "$NATIVE_CLICK" ${=coordinates}
      sleep 1
    else
      log "Could not find the '$CHROME_TAB_GROUP_NAME' saved tab group on Chrome's bookmarks bar."
    fi
  else
    log "Could not capture Chrome to locate the '$CHROME_TAB_GROUP_NAME' saved tab group."
  fi

  /usr/bin/osascript - "$GRAPH_VISUALIZER_URL" <<'APPLESCRIPT' >/dev/null 2>&1
on run argv
  set graphURL to item 1 of argv

  tell application "Google Chrome"
    activate

    if (count of windows) is 0 then
      make new window
    end if

    set targetWindow to missing value
    set graphTabIndex to 0

    repeat with windowIndex from 1 to count of windows
      set candidateWindow to window windowIndex
      repeat with tabIndex from 1 to count of tabs of candidateWindow
        if URL of tab tabIndex of candidateWindow starts with graphURL then
          set targetWindow to candidateWindow
          set graphTabIndex to tabIndex
          exit repeat
        end if
      end repeat
      if graphTabIndex is not 0 then exit repeat
    end repeat

    if graphTabIndex is 0 then
      set targetWindow to front window
      make new tab at end of tabs of targetWindow with properties {URL:graphURL}
      set graphTabIndex to count of tabs of targetWindow
    end if

    set active tab index of targetWindow to graphTabIndex
    set index of targetWindow to 1
  end tell
end run
APPLESCRIPT
}

click_minecraft_play() {
  local coordinates

  coordinates="$(/usr/bin/osascript <<'APPLESCRIPT'
tell application "System Events"
  set launcherProcess to missing value

  repeat 120 times
    try
      set launcherProcess to first application process whose bundle identifier is "com.mojang.minecraftlauncher"
      if (count of windows of launcherProcess) > 0 then exit repeat
    end try
    delay 0.5
  end repeat

  if launcherProcess is missing value then error "Minecraft Launcher did not open."

  tell launcherProcess
    if (count of windows) is 0 then error "Minecraft Launcher has no window."
    set frontmost to true
    set {windowX, windowY} to position of front window
    set {windowWidth, windowHeight} to size of front window

    -- The launcher is Chromium and does not expose Play through Accessibility.
    return (windowX + ((windowWidth * 53) div 100) as text) & " " & ¬
      (windowY + ((windowHeight * 77) div 100) as text)
  end tell
end tell
APPLESCRIPT
)" || return 1

  sleep 0.4
  "$NATIVE_CLICK" ${=coordinates}
}

sqlite_literal() {
  printf "'%s'" "$(printf '%s' "$1" | /usr/bin/sed "s/'/''/g")"
}

resolve_codex_thread_id() {
  local project_cwd_sql
  local title_query_sql
  local thread_id

  if [[ -n "$CODEX_THREAD_ID_OVERRIDE" ]]; then
    printf '%s\n' "$CODEX_THREAD_ID_OVERRIDE"
    return 0
  fi

  if [[ ! -f "$CODEX_THREADS_DB" ]]; then
    return 1
  fi

  project_cwd_sql="$(sqlite_literal "$CODEX_PROJECT_CWD")"
  title_query_sql="$(sqlite_literal "$CODEX_THREAD_TITLE_QUERY")"

  thread_id="$(/usr/bin/sqlite3 -batch -noheader "$CODEX_THREADS_DB" "
    select id
    from threads
    where archived = 0
      and cwd = $project_cwd_sql
      and (
        lower(title) like lower($title_query_sql)
        or lower(preview) like lower($title_query_sql)
      )
    order by recency_at_ms desc, updated_at_ms desc, id desc
    limit 1;
  " 2>/dev/null | /usr/bin/head -n 1)"

  if [[ -n "$thread_id" ]]; then
    printf '%s\n' "$thread_id"
    return 0
  fi

  /usr/bin/sqlite3 -batch -noheader "$CODEX_THREADS_DB" "
    select id
    from threads
    where archived = 0
      and cwd = $project_cwd_sql
      and lower(title) not like '%minecraft launch%'
      and lower(title) not like '%launch script%'
    order by recency_at_ms desc, updated_at_ms desc, id desc
    limit 1;
  " 2>/dev/null | /usr/bin/head -n 1
}

open_codex_target_thread() {
  local thread_id

  thread_id="$(resolve_codex_thread_id || true)"
  if [[ -n "$thread_id" ]]; then
    log "Opening $CODEX_APP_NAME Mindcraft thread $thread_id."
    /usr/bin/open "codex://threads/$thread_id"
  else
    log "No matching Mindcraft thread was found; opening $CODEX_APP_NAME."
    /usr/bin/open -b "$CODEX_BUNDLE_ID" >/dev/null 2>&1 || /usr/bin/open "$CODEX_APP_PATH"
  fi

  sleep 6
}

graph_visualizer_is_reachable() {
  /usr/bin/curl -fsS --max-time 1 "$GRAPH_VISUALIZER_URL/api/status" >/dev/null 2>&1
}

graph_visualizer_process_is_running() {
  /usr/bin/pgrep -f '[g]raph-viz|[g]raphml-visualizer|tools/[g]raphml-visualizer/server\.js' >/dev/null 2>&1
}

wait_for_graph_visualizer() {
  local timeout_seconds="$1"
  local started_at

  started_at="$(date +%s)"
  while (( $(date +%s) - started_at < timeout_seconds )); do
    if graph_visualizer_is_reachable; then
      return 0
    fi
    sleep 1
  done

  return 1
}

mindcraft_main_is_running() {
  local pid
  local process_cwd

  for pid in $(/usr/bin/pgrep -f 'node( .*)? main\.js' 2>/dev/null); do
    process_cwd="$(/usr/sbin/lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | /usr/bin/sed -n 's/^n//p' | /usr/bin/head -n 1)"
    if [[ "$process_cwd" == "$PROJECT_DIR" ]]; then
      return 0
    fi
  done

  return 1
}

if ! mkdir "$LOCK_DIR" 2>/dev/null; then
  show_error "The Mindcraft launcher is already running."
  exit 1
fi
trap cleanup EXIT INT TERM

log "Starting Mindcraft session."
log "Launcher script version: $SCRIPT_VERSION (${0:A})"

if [[ ! -d "$PROJECT_DIR" ]]; then
  show_error "Project directory not found: $PROJECT_DIR"
  exit 1
fi

if ! /usr/bin/jq -e \
  --arg profile "$MINECRAFT_PROFILE_ID" \
  --arg version "$MINECRAFT_VERSION_ID" \
  --arg game_dir "$MINECRAFT_DIR" \
  '.profiles[$profile].lastVersionId == $version and .profiles[$profile].gameDir == $game_dir' \
  "$MINECRAFT_PROFILES" >/dev/null 2>&1; then
  show_error "The Minecraft profile 1.21.11 ($MINECRAFT_VERSION_ID) is missing or points at the wrong game directory."
  exit 1
fi

if [[ ! -d /Applications/Minecraft.app ]]; then
  show_error "Minecraft.app must be installed in /Applications."
  exit 1
fi

if ! resolve_codex_app; then
  show_error "Codex/ChatGPT must be installed in /Applications."
  exit 1
fi
log "Using $CODEX_APP_NAME app at $CODEX_APP_PATH ($CODEX_BUNDLE_ID, process $CODEX_PROCESS_NAME)."

if [[ "$(/usr/bin/osascript -e 'tell application "System Events" to get UI elements enabled' 2>/dev/null)" != "true" ]]; then
  log "Accessibility access is required for the one-click UI steps."
  /usr/bin/open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"
  /usr/bin/osascript <<'APPLESCRIPT' >/dev/null 2>&1 || true
display dialog "Enable Terminal in Privacy & Security > Accessibility. Then return here and click Continue." with title "One-time setup" buttons {"Continue"} default button "Continue" with icon caution
APPLESCRIPT

  if [[ "$(/usr/bin/osascript -e 'tell application "System Events" to get UI elements enabled' 2>/dev/null)" != "true" ]]; then
    show_error "Accessibility access is still disabled. Enable Terminal, then run this launcher again."
    exit 1
  fi
fi

if port_is_listening; then
  log "Minecraft LAN port $LAN_PORT is already listening; skipping Minecraft setup."
else
  EXISTING_GAME_PID="$(find_minecraft_pid || true)"
  if [[ -n "$EXISTING_GAME_PID" ]]; then
    show_error "Minecraft is already running but LAN port $LAN_PORT is closed. Quit Minecraft and run this launcher again."
    exit 1
  fi

  SESSION_STARTED_AT="$(date +%s)"
  log "Preparing native launcher click for Minecraft 1.21.11 with Fabric Loader 0.19.1."
  if ! prepare_native_click; then
    show_error "Could not prepare the macOS launcher click helper."
    exit 1
  fi

  log "Opening Minecraft Launcher with the verified 1.21.11 Fabric profile."
  /usr/bin/open -a Minecraft

  GAME_PID=""
  for play_attempt in {1..24}; do
    GAME_PID="$(find_minecraft_pid || true)"
    if [[ -n "$GAME_PID" ]]; then
      break
    fi

    log "Pressing Minecraft Launcher Play (attempt $play_attempt)."
    if ! click_minecraft_play; then
      log "Play click attempt $play_attempt did not complete; retrying while the launcher loads."
    fi

    for _ in {1..8}; do
      GAME_PID="$(find_minecraft_pid || true)"
      if [[ -n "$GAME_PID" ]]; then
        break
      fi
      sleep 1
    done

    if [[ -n "$GAME_PID" ]]; then
      break
    fi
  done

  if [[ -z "$GAME_PID" ]]; then
    show_error "Minecraft 1.21.11 did not start after repeated Play attempts."
    exit 1
  fi

  log "Minecraft process started (PID $GAME_PID). Waiting for the title screen."
  if ! wait_for_log "Loading Minecraft " 90; then
    show_error "Minecraft started, but its version could not be verified."
    exit 1
  fi

  if ! /usr/bin/grep -Fq "Loading Minecraft 1.21.11" "$MINECRAFT_LOG"; then
    show_error "Minecraft launched a version other than 1.21.11. Select the 1.21.11 profile in Minecraft Launcher and run this again."
    exit 1
  fi

  if ! wait_for_log "minecraft:textures/atlas/gui.png-atlas" 180; then
    show_error "Minecraft started, but the title screen did not finish loading."
    exit 1
  fi

  WORLD_LOG_START="$(log_start_line)"
  WORLD_LOADED="false"

  for world_attempt in {1..8}; do
    log "Opening the first singleplayer world (attempt $world_attempt)."
    if ! /usr/bin/osascript - "$GAME_PID" <<'APPLESCRIPT'
on run argv
  set gamePid to (item 1 of argv) as integer

  tell application "System Events"
    set gameProcess to first application process whose unix id is gamePid
    set frontmost of gameProcess to true
    delay 1

    -- If a previous attempt reached the world list, Escape returns to the title screen.
    key code 53
    delay 0.8

    -- Title screen: focus the first button (Singleplayer) and activate it.
    key code 48
    delay 0.4
    key code 36
    delay 5

    -- World screen starts in Search. Move to the world list, select row one, and play it.
    key code 48
    delay 0.4
    key code 125
    delay 0.4
    key code 36
  end tell
end run
APPLESCRIPT
    then
      log "Minecraft menu control attempt $world_attempt failed; retrying."
    fi

    if wait_for_log_from_line " joined the game" 30 "$WORLD_LOG_START"; then
      WORLD_LOADED="true"
      break
    fi
  done

  if [[ "$WORLD_LOADED" != "true" ]]; then
    show_error "The first Minecraft world did not finish loading."
    exit 1
  fi

  log "World loaded. Opening it to LAN on port $LAN_PORT."
  LAN_LOG_START="$(log_start_line)"
  if ! /usr/bin/osascript - "$GAME_PID" "$LAN_PORT" <<'APPLESCRIPT'
on run argv
  set gamePid to (item 1 of argv) as integer
  set lanPort to item 2 of argv

  tell application "System Events"
    set gameProcess to first application process whose unix id is gamePid
    set frontmost of gameProcess to true
    delay 1

    -- Pause menu starts on Back to Game. Open to LAN is six tabs later.
    key code 53
    delay 1
    repeat 6 times
      key code 48
      delay 0.12
    end repeat
    key code 36
    delay 1

    -- LAN screen starts on Game Mode. The port field is two tabs later.
    repeat 2 times
      key code 48
      delay 0.15
    end repeat
    keystroke "a" using {command down}
    keystroke lanPort
    key code 48
    delay 0.2
    key code 36
  end tell
end run
APPLESCRIPT
  then
    show_error "Could not open the Minecraft world to LAN."
    exit 1
  fi

  if ! wait_for_log_from_line "Started serving on $LAN_PORT" 45 "$LAN_LOG_START"; then
    show_error "Minecraft did not report LAN port $LAN_PORT. Check the Minecraft window before starting the bot."
    exit 1
  fi

  log "Minecraft LAN is ready on port $LAN_PORT."
fi

open_codex_target_thread

if mindcraft_main_is_running; then
  log "node main.js is already running; not starting a duplicate."
else
  log "Opening the $CODEX_APP_NAME bottom terminal in the selected thread and starting node main.js."
  if ! prepare_native_click; then
    show_error "Could not prepare the macOS $CODEX_APP_NAME terminal focus helper."
    exit 1
  fi

  if ! /usr/bin/osascript - "$PROJECT_DIR" "$NATIVE_CLICK" "$CODEX_APP_NAME" "$CODEX_PROCESS_NAME" "$CODEX_BUNDLE_ID" <<'APPLESCRIPT'
on shellQuoted(valueText)
  return quoted form of valueText
end shellQuoted

on run argv
  set projectDirectory to item 1 of argv
  set nativeClick to item 2 of argv
  set codexAppName to item 3 of argv
  set codexProcessName to item 4 of argv
  set codexBundleId to item 5 of argv
  set commandText to "cd " & quoted form of projectDirectory & " && node main.js"
  set oldClipboard to the clipboard
  set codexProcess to missing value

  try
    tell application id codexBundleId to activate
  on error
    tell application codexAppName to activate
  end try
  delay 1

  tell application "System Events"
    repeat 60 times
      try
        set codexProcess to first application process whose bundle identifier is codexBundleId
        exit repeat
      end try
      try
        set codexProcess to first application process whose name is codexProcessName
        exit repeat
      end try
      delay 0.5
    end repeat

    if codexProcess is missing value then error "Could not find " & codexAppName & " process."

    tell codexProcess
      set frontmost to true
      try
        click menu item "Open Terminal" of menu "View" of menu bar 1
      on error
        -- Fallback for older builds where the menu item is not scriptable.
        key code 50 using {control down}
      end try

      delay 2
      if (count of windows) is 0 then error codexAppName & " has no window."
      set {windowX, windowY} to position of front window
      set {windowWidth, windowHeight} to size of front window
      set focusX to windowX + ((windowWidth * 52) div 100)
      set focusY to windowY + ((windowHeight * 84) div 100)
    end tell
  end tell

  do shell script (my shellQuoted(nativeClick)) & " " & (focusX as text) & " " & (focusY as text)
  delay 0.5

  set the clipboard to commandText
  tell application "System Events"
    tell codexProcess to set frontmost to true
    keystroke "v" using {command down}
    delay 1

    -- The embedded terminal can miss a single Return immediately after paste.
    repeat 3 times
      key code 36
      delay 0.25
    end repeat
    key code 76
  end tell

  delay 0.5
  set the clipboard to oldClipboard
end run
APPLESCRIPT
  then
    show_error "Could not open or type into the $CODEX_APP_NAME terminal."
    exit 1
  fi

  for _ in {1..45}; do
    if mindcraft_main_is_running; then
      break
    fi
    sleep 1
  done

  if ! mindcraft_main_is_running; then
    show_error "$CODEX_APP_NAME received the command, but node main.js is not running. Check the terminal for its error output."
    exit 1
  fi
fi

if graph_visualizer_is_reachable; then
  log "Graph visualizer is already reachable at $GRAPH_VISUALIZER_URL."
else
  printf -v PROJECT_DIR_QUOTED '%q' "$PROJECT_DIR"
  GRAPH_COMMAND="cd $PROJECT_DIR_QUOTED && printf '\\\\033]0;Mindcraft Graph Visualizer\\\\007' && npm run graph-viz -- --watch-dir src/mindcraft/public/memory-exports"

  if graph_visualizer_process_is_running; then
    log "Graph visualizer process is already running; waiting for $GRAPH_VISUALIZER_URL."
  else
    log "Starting graph visualizer in a separate Terminal window."
    /usr/bin/osascript - "$GRAPH_COMMAND" <<'APPLESCRIPT'
on run argv
  tell application "Terminal"
    activate
    do script (item 1 of argv)
  end tell
end run
APPLESCRIPT
  fi

  if ! wait_for_graph_visualizer 75; then
    if graph_visualizer_process_is_running; then
      log "Graph visualizer process is running but $GRAPH_VISUALIZER_URL/api/status is not reachable yet."
    else
      log "Graph visualizer process was not detected after launch; continuing without blocking startup."
    fi
  fi
fi

if ! graph_visualizer_is_reachable; then
  log "Graph visualizer is running but did not become reachable at $GRAPH_VISUALIZER_URL."
else
  open_mindcraft_browser_workspace || true
fi

log "Mindcraft session startup is complete."
/usr/bin/osascript -e 'display notification "Minecraft LAN, Codex bot, and graph visualizer are ready." with title "Mindcraft session"' >/dev/null 2>&1 || true
