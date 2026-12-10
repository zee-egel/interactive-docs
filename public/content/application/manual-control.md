# Manual keyboard and gamepad control

On the dashboard's Mapping view, the **Mapping control** widget operates
RTAB-Map for the selected runtime. The same **Mapping** switch appears on the
full SLAM map at `/manual`; both controls operate the same setting,
independently of wheel-control availability, and leave LiDAR streaming when
switched off. Their displayed
state comes from runtime heartbeats; connection loss or stale status disables
the switches. Changes are shared with other connected browsers.

The website sends commands through FastAPI to the C++ robot runtime. The same
drive service runs with either the Gazebo or ESP32 hardware adapter.
See [simulator.md](../simulator.md) for build/run instructions, profiles, the
versioned command contract, limits, stopping behavior and test commands.

## Operator instructions

Open **Manual drive**, focus **Enable keyboard control**, and press Enter.
Keep that button focused while driving. Only one controller can own the simulator.
Wait for `running` before enabling control. The simulator rejects driving while
initializing, paused, resetting, stopped or failed, or while waiting for Start.

| Keys | Movement |
| --- | --- |
| W / Up | Forward |
| S / Down | Backward |
| A / Left | Turn left |
| D / Right | Turn right |
| Q / E | Move left / right sideways (mecanum) |
| Combined directions | Move while turning |
| Opposing directions or no keys | Zero target, decelerating normally |
| Escape, Tab away, or Stop and disable | Safety braking and release control |

Focus loss and connection loss release control. Reconnection never resumes old
commands: explicitly enable again and press fresh keys. **Requested** is the
accepted target; **Actual** shows the velocity after wheel and acceleration limits.
The position display can be paused without pausing safety telemetry or simulation.

**Encoder odometry** shows the run-relative estimate from three AS5600 wheel
angles. Its dashed map marker is separate from the solid ground-truth robot.
Expand the section to inspect pose, measured body velocity, raw counts and
capture time. Wheel spin/slip can make this estimate diverge from the actual
position. See [Encoder odometry](../pi/odometry.md) for its validity rules.

With the simulator selected, **Pause simulation** freezes the world, simulation
time and sensor acquisition. **Resume simulation** continues the same run.
The page keeps reporting **paused** and the source stays connected; held readings
are labeled **simulation paused**. Driving is rejected until resume. Enable
keyboard control again afterwards. The separate **Pause position display** button
still only holds the view.

**Reset simulation** restores the starting world and robot pose, clears old scans,
trajectory and commands, and returns time to zero. Reset always waits for
**Start Simulation**, whether the previous run was running or paused. Afterwards,
enable keyboard control again; held keys never carry into the new run.

## Robot settings

The simulator loads `config/robot.json` at startup. Its default
body dimensions are CAD assembly v3's 254.23 × 260 × 67.8 mm; wheel radius remains
provisional because that assembly contains no wheels. Edit the JSON and recreate
the simulator to change dimensions or movement limits. Local Compose also accepts
`ROBOT_PROFILE` as a host-file selector. The browser draws resolved native body
and wheel geometry at the same metre scale as the scan and trajectory.

Reset preserves the startup profile and waits for **Start Simulation**. See the
[configuration reference](../simulator.md#configure-the-robot-36) for file selection,
parameter ranges, geometry and physical calibration assumptions.

## LiDAR points

The same map overlays one complete scan, delivered live over `/ws/telemetry`.
The simulator produces 800 points per rotation at 10 Hz of simulation time.
Use **LiDAR frame** to select an earlier scan, or **Resume live scans** to follow
new ones. Selecting history or pausing the display never pauses acquisition.
History keeps 100 frames and clears when the source, run or sensor session changes.
Expired history selections are cleared from the display. Pausing the position
display holds the currently drawn scan too.

Amber dots are valid returns. Points use the sensor pose at the first ray's capture
time; historical frames also show the captured robot pose. The viewer preserves
raw movement distortion and does not merge scans into a persistent map. Without
capture poses, `sensorMount` calibration enables a robot-relative map with the
robot at the origin. Older scans without calibration show sensor coordinates
and label the missing pose. Simulated and
physical scans use the same [message format](api.md#lidar-scan); hardware transport
and pose estimation still need integration.

The point layer is one canvas inside the existing SVG map. Every valid return
whose centre is inside the map bounds is retained, including boundary points;
points outside those bounds are removed from the display batch. Zoom only
changes the viewport. The canvas clips marks at the viewport edges and draws
all remaining points with one fill operation, using 3 CSS-pixel squares and a
pixel-density-aware backing buffer. The text below the map reports visible,
out-of-bounds and invalid-return counts. Here “visible” means retained in the
map bounds; zoom can place those points outside the viewport.

`addPoints(batch, points)` and `removePoints(batch, ids)` in `app/lidar.ts`
operate on a `Map` keyed by the original sample index. IDs belong to one scan.
Each new scan replaces the previous batch; clearing the batch removes all
points. History selection, pause and layer visibility retain their existing
behavior. No per-point React elements, downsampling or new dependencies are used.

The coordinate conversion follows the [existing scan contract](api.md#lidar-scan):
`direction = sensorHeading - angleRad`, `x = sensorX + rangeM × cos(direction)`,
`y = sensorY + rangeM × sin(direction)`. Display Y is inverted only when drawing.
The canvas lives in an SVG
[`foreignObject`](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Element/foreignObject)
to share the existing viewBox without rebuilding the robot/grid layers. Native
[`fill()`](https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/fill)
batches the marks, and
[`devicePixelRatio`](https://developer.mozilla.org/en-US/docs/Web/API/Window/devicePixelRatio)
keeps them sharp on high-density screens. Persistent mapping/SLAM remains separate
because physical localization is unavailable. Simulation physics and pacing are unchanged.

The browser integration check is `tests/e2e/mocked/lidar-map.spec.ts` in `apps/web`.
Run `npx playwright test tests/e2e/mocked/lidar-map.spec.ts` with the usual E2E stack,
or set `E2E_BASE_URL` to an already running frontend. It injects deterministic
WebSocket scans and checks actual canvas pixels for calibrated cardinal returns,
bounds, zoom, mobile resize, high pixel density, layer visibility, pause, scan
replacement and an 8,192-point batch. It does not require a running LiDAR.

## Command path

```mermaid
flowchart LR
    K[Keyboard] --> W[React manual drive page]
    G[Gamepad] --> W
    W -->|/ws/control| B[FastAPI validation and forwarding]
    B -->|Private TCP| S[C++ robot runtime and watchdog]
    S --> H[Gazebo or ESP32 hardware adapter]
    S -->|Actual pose and movement| B
    B -->|/ws/telemetry| W
```

The browser sends version 2 drive/stop commands. Version 1 forward/yaw commands
remain accepted. A 50 ms timer refreshes the latest target, with only one drive
command awaiting acknowledgement. Key changes update the target while waiting;
the next timer tick or input event sends it once the ACK arrives. ACK callbacks
do not send commands, so fast connections cannot create an unpaced send loop.
Invalid commands return `control.rejected` and do not refresh expiry or change
the accepted target. `control.accepted` acknowledges a target; `control.stopped`
acknowledges initiation of safety braking.

The browser limits queued output to 2 KiB. An explicit stop takes priority
even while a drive command is awaiting a reply.

The server requires an allowed `Origin`; this is not operator authentication.
Keep one backend worker for the current deployment. The C++ simulator independently
prevents multiple backend connections from acquiring control simultaneously.

## Driving the physical robot

The shipped robot profile allows 750 ms between accepted drive commands. The
browser and gateway use the same limit for drive replies. If fresh input stops,
the Pi starts braking when the command expires. Enable control again to resume.

The Pi sends wheel commands to the ESP32 and checks measured encoder feedback
before accepting drive input. Confirm the installed hardware and its tested
limits before a floor run. See the [drive runtime](../pi/drive-runtime.md),
[hardware tuning checklist](../hardware/tuning-checklist.md) and
[loaded motor measurements](../hardware/motor-testing/README.md).

## Decisions and sources

- Keyboard input uses existing browser controls and the separate control WebSocket.
- Bounded command output: [MDN WebSocket.bufferedAmount](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket/bufferedAmount).
- Clear held keys on focus loss: [MDN window blur event](https://developer.mozilla.org/en-US/docs/Web/API/Window/blur_event).
- See [simulator decisions](../simulator.md#decisions-and-sources) for kinematics and calibration assumptions.

## Shared dashboard controller

The homepage Manual drive widget and `/manual` both use
`apps/web/app/use-manual-drive.ts`. They negotiate limits and ownership over
`/ws/control`, require an explicit enable action and fresh source status, and
stop on focus loss, hidden tabs, disconnect, stale data, source changes or
simulation pause/reset. The dashboard also offers a held direction pad and a
speed percentage slider. Start or resume a simulator before enabling control.

Both screens also support controllers with the browser's standard mapping.
Center both sticks, release RB/R1 and select **Enable gamepad control**. Hold
RB/R1 to drive: left stick moves forward/backward and sideways when supported;
right stick turns. Release RB/R1 to stop; B / the east face button or Escape
disables control. Keyboard and direction-pad input are disabled during gamepad
control. See [Bluetooth controller setup](../deployment/laptop.md#drive-with-a-bluetooth-controller)
for connection, browser and stop instructions.

## Simulator map layers and zoom

With Simulator selected, the map includes the loaded room and solid obstacles.
Use **Environment** above the map to select an open room, corridor or three-room
layout. Selection releases driving and waits for Start; Reset retains that room.
Use the independent layer checkboxes to show sensor origins, directions and
ranges, raw LiDAR returns, the robot, trajectory and encoder estimate. Zoom in,
zoom out and Fit room affect only the camera. A grid square is one metre;
measurements never automatically resize the map. Red contact outlines report
actual chassis collisions. Historical or locally held displays hide live contact
feedback. These environment diagnostics are hidden in physical-robot mode.
See [Simulator view](../simulator-view.md) for frames, data validity and supported
scene geometry.

## Estimated SLAM map

The separate SLAM view displays the map and robot pose estimated by RTAB-Map
from measured LiDAR and encoder odometry while driving. It does not use the
simulator's known walls or world pose. Watch its status and freshness warning;
unobserved cells are not known free space. See [Live 2D SLAM](../pi/slam.md)
for coordinates, reset behavior and current sensor limitations.
