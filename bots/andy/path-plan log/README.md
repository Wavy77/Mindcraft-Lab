# Andy path-plan logs

The native BODY creates one `path_plans_<UTC timestamp>.txt` file per BODY
session. Probe attempts use one summary line. Executable plans additionally
list every ordered waypoint, movement type, block to break, and block to place.

Start diagnostics include Andy's precise position, floored feet voxel, body
clearance, direct support, and nearby support blocks. Planner replan, terminal
failure, and successful-arrival events are appended to the same file.
