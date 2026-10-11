# Failure counter

Native cognition writes `bots/andy/failures.csv` with exactly three columns:

```csv
failure_index,failure_time,reason
```

Every terminal failed instruction increments the durable index once. This covers
direct commands and chains from Minecraft chat, stdin, and the cognition control
gateway, including timeouts, BODY-reported failures, IPC request errors, and
exceptions before a run logger exists. A multi-node or composed chain is one run;
intermediate failures repaired within a successful run do not increment the count.
Successful runs, queued work cleared by stop, and operator cancellation do not count.
The count starts at 1 for new failures after activation; historical logs are not imported.

Times use `America/Los_Angeles` and `YYYY-MM-DD HH:mm`. Reasons come directly from
the failure result or exception. Whitespace is collapsed, and long messages retain
their final 239 characters with an ellipsis. CSV quotes and commas are escaped.
The CSV lives outside generated log directories and survives normal log cleanup.
Cognition is the single writer. A write error emits a warning without changing the
run outcome; an incomplete or malformed CSV is preserved for repair.

The counter loads when native cognition starts. Restart the stack normally to
activate it in an already running session. No BODY build or client restart is
required by the code change itself. A hard process kill or host crash before the
instruction reports its result cannot be recorded by this in-process counter.

The private browser copy is [Andy run failures.csv](https://drive.google.com/file/d/1gUoVJaKSfrZ6_TUgGoFFYpumkjgwEk_-/view).
Only the owner's account has access. A scheduled task in the Codex chat checks for
changes every five minutes and updates this same Drive file, preserving its link
and permissions. Local rows are written immediately; the online copy follows on
the next successful refresh. Scheduled refresh requires the computer and Codex
app to be running and the Google Drive connection to remain available.

`bots/andy/failure-csv-drive.json` stores the destination and last uploaded hash.
Run `node scripts/failure-csv-sync.mjs prepare` to get either `changed: false` or an
immutable CSV snapshot with its Drive file ID and hash. Upload a changed snapshot
using Google Drive `update_file`, with `fileId`, `file_uri`, and `mime_type: text/csv`.
After confirmed upload and readback, run
`node scripts/failure-csv-sync.mjs commit <sha256>` using that snapshot's hash.
New failures appended during upload remain pending for the next refresh.
Failed uploads retain the prior synchronization state for retry. The script needs
no Drive credentials; the scheduled task uses the connected Google Drive plugin.
