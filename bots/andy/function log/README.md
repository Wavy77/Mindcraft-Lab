# Route function log

BODY writes one UTF-8 `.txt` file for each navigation request, named
`UTC-time_dutyname.txt`, for example
`2026-09-30T19-30-00.123456Z_mining_approach.txt`.
Duty names include `getto`, `gettownodes`, `gettownodeslegacy`, `go_to`, `go_to_stance`, `ground_travel`, `tactical_step`,
`patch_access`, and `mining_approach`. A high-level collection task can make
several navigation requests, each with its own duty file.

Replans and safety pauses remain in the same file. A new navigation request
ends an unfinished previous duty as `superseded`. Cancellation, failure,
verified arrival, and BODY shutdown all close the file with their outcome.
`planner.function_log` in BODY status exposes the current or last file path.
Set `-Dandy.native.functionLogDir=/absolute/path` to override the directory.

`getto` and `gettownodes` each keep one journal across all navigation stages
of their pinned resource approach. Stage changes and route outcomes appear as
restart records; the duty closes only on approach success (`ready_to_mine`),
failure or cancellation. Their task status includes `function_log`.

Duty headers report the normal `destination_filter=applied` policy for these
resource approach commands. Individual movement and terrain-edit checks still
apply during route generation and execution.

`gettownodeslegacy` is a separate direct-coordinate navigation duty. Its header
reports `destination_filter=skipped`; its literal feet goal and eventual arrival
are recorded in `UTC-time_gettownodeslegacy.txt`. It does not span resource
acquisition stages or use the `ready_to_mine` boundary.

The journal records execution dispatch, not speculative A* expansion or route
probes. Each dispatched waypoint gets one start record and an end record;
holding controls across ticks does not repeat it. An interrupted waypoint is
recorded again if execution restarts after replanning.

Example step-start records (illustrative):

```text
[step start] time=2026-09-30T19:30:01Z tick=100 seq=1 route=0 waypoint=1 executor=builtin function=NONE handler=navigate move=WALK from=0,64,0 to=1,64,0 breaks=[] placements=[]
[step start] time=2026-09-30T19:30:02Z tick=120 seq=2 route=0 waypoint=2 executor=primitive function=digdown(64,63) handler=NativeDigDownTask move=DIG_DOWN from=1,64,0 to=1,63,0 breaks=[1,63,0] placements=[] declared_cost=1
```

Only the connected same-column descent is logged as `executor=primitive` and
`function=digdown(startY,endY)`. Walking, swimming, stair digging, bridging,
sprint jumping, and upward placement are `executor=builtin`, `function=NONE`,
with the movement type and existing handler. Compiled primitive labels do not
imply those functions were called.

Step ends report `completed` or `interrupted`. The duty end includes its final
outcome, reason, dispatched-step count, primitive-call count, built-in-step
count, and route-restart count. Times use UTC; `tick=-1` means no world tick was
available, such as a duty cancelled before its first client tick or shutdown.

The existing native startup retention policy recognizes these filenames and
keeps the newest represented UTC day in this directory. Renamed evidence files
and this README are not recognized generated logs.
