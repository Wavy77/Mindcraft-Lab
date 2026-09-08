# Andy ranking logs

The native BODY creates one `rankings_*.txt` file per runtime. Every block-break
commit records the ordered candidate list, the selected rank and stance, all
score inputs/reasons, and why any earlier candidate was rejected.

Bucket water/lava searches append a `[fluid decision]` section even when no
target is selected. Only still source-fluid blocks are ranked; flowing fluid is
discarded. A decision is capped at 100 total lines (one header, at most 98 rank
lines, and one footer), with omitted counts in the header. Currently visible
sources rank first, followed by dry interaction stances reachable by walking
without digging. The remaining lines explain stance, no-dig route, or search
limit rejection.

After a confirmed break, adjacent cached candidates are updated without rescanning
the world. Look for `inferred_air_neighbor_after_break` and
`inferred_vertical_continuation` in the reasons. A full scan is only used after
the inferred cache is exhausted or invalidated.
