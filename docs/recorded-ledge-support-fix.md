# Recorded ledge support and arrival

The first temporary-dirt placement at portal anchor `(1049,72,959)` has two
recorded sneaking viewpoints. The preferred pose is approximately
`(1049.2981335523582,73,960.5773699473864)`. Its bottom-center cell is above lava
`(1049,72,960)`, but its 0.6-wide body overlaps stone `(1048,72,960)`.
Flooring the center fabricated the wrong `standing_on` support and rejected both
recorded viewpoints, selecting generated travel that subsequently fell into lava.

New `body.pose` events include Minecraft's `supporting_block` when grounded and
available. Portal conversion transforms that measured block using integer block
offsets, separately from the continuous player pose. Old episodes are unchanged:
converted priors omit fabricated `standing_on` and use
`standing_on_source=resolve_body_footprint`. Already generated older plans still
work: their center-derived support is treated as a hint, not authoritative data.

`RecordedPoseSupport` resolves the observed collision top beneath the whole body
footprint. It prefers a valid supplied support and otherwise chooses an overlapping
loaded, non-fluid collision surface at the recorded feet height. Missing or fluid
support remains invalid. NativeTargeting uses the resolved support for candidate
validation; replay retains it from the accepted stance, including rejection keys.
This does not remove lava rejection or alter recorded viewpoint ordering.

Recorded sneaking stances retain the demonstrated sub-block position. A* and
concept navigation receive a staging goal in the support's interior. Replay then
uses a bounded five-second final alignment with SNEAK held, jump/sprint/attack/use
released, until within 0.04 blocks of the recorded horizontal pose. It requires
grounded contact with the selected support, resets the settling timer after
alignment, and rejects a recorded candidate if support is lost. Safety-owned time
is excluded from its timeout. Generated stances keep their existing projection.
`recorded_edge_pose_alignment` and phase `aligning_recorded_edge_pose` make the
extra alignment visible in existing replay telemetry.

Regression fixtures use both real first-placement poses, the original negative
coordinate recording, fluid/missing/unloaded and partial collision supports,
rotated measured supports, exact-pose staging, grounded support identity, and
sneaking control output. Build and tests do not prove an in-game placement.
Restart BODY, native cognition and the operator client before validating the
first placement. The next portal run regenerates its plan; historical plans and
recording checksums have not been overwritten. No A* search or conceptgrow source
was changed by this fix, and JUMP/TOWER/LAVA concepts are still pending.
