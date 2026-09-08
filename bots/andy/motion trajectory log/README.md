# Andy motion trajectory log

The native BODY creates one trajectory file for each command execution. It records Andy's post-tick pose on every client tick while that command is active.

```text
[command] !goToCoordinates(12, 64, -7, 1)
[ticks] x y z yaw pitch
[394t] x=-389.43 y=64.00 z=230.49 yaw=327.40 pitch=17.40
```

Position, yaw, and pitch are always written with exactly two decimal places.
