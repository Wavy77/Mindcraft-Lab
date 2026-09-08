# Andy motor memory

The native BODY stores learned, low-level closed-loop motor timings in this
directory. These are below task chains: a task or path step requests a named
motor skill, and the BODY combines vanilla keystrokes with per-tick physical
feedback to execute it.

`motor_skills.json` currently contains the learned profile for
`tower_one_block`: jump, wait for the learned rising-phase delay, right-click a
supporting block, verify that the new block exists, and adjust the delay when
the attempt was too early or too late. Runtime memory is intentionally ignored
by Git; this README documents its schema and ownership.
