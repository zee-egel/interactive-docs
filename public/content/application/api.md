# API and WebSocket Contract

## C++ simulator integration

The drive service is the C++ robot runtime. Its selected hardware adapter is Gazebo Jetty in simulator mode. See
[simulator.md](../simulator.md) for its command protocol and usage. `robot.motion`
now reports requested/actual velocities, wheel speeds, drivetrain, enabled state,
limiting and stop reason. `robot.pose`, `robot.motion`, `robot.odometry` and `robot.status` include
`ageMs` on delivery. The shared collector forwards `lidar.scan` events unchanged
in measurement time. `simulation.status` reports the Gazebo run state.
`robot.odometry` carries the independently derived wheel-encoder estimate.
`slam.map` carries the RTAB-Map occupancy grid and corrected pose in `map`,
including measurement time, state and replay age. Its bounded base64 grid and
lifecycle are described in [Live 2D SLAM](../pi/slam.md#map-contract).

## Scope

The gateway exposes the same browser API for the simulator and the physical
robot. The [drive runtime](../pi/drive-runtime.md) owns wheel commands and
encoder feedback. The [Pi–ESP32 reference](../firmware/esp32_bridge.md) documents
the UART frames.

Local base URLs:

```text
HTTP:      http://localhost:8000
WebSocket: ws://localhost:8000
```

Interactive OpenAPI documentation is available at `/docs`. OpenAPI covers REST
but not the WebSocket event schemas described below.

## Conventions

- JSON property names use `camelCase`.
- Timestamps are Unix time in milliseconds, measured at the data source.
- Distances use metres and angles use radians.
- `sequence` is monotonic within a source session and can reveal dropped data.
- Spatial events identify their coordinate frame.
- Protocol version `1` may change until physical sensor integration is validated.

The Pi measurement frames use `CLOCK_MONOTONIC` nanoseconds, which
have a different origin from this API's Unix timestamps. Use the original monotonic values for SLAM; see [measurement sessions on the Pi](../overview/architecture.md#measurement-sessions-on-the-pi).

## REST

### Health

`GET /api/health` checks whether the API process is available. It does not
guarantee that the robot is connected.

```json
{
  "status": "ok",
  "service": "robo-twin-api",
  "protocolVersion": 1
}
```

### Status

`GET /api/status` reports the configured source and current stream state.

```json
{
  "source": {
    "type": "simulator",
    "connected": true
  },
  "websocketClients": 1,
  "lastMessageAt": 1789977600000
}
```

`lastMessageAt` is `null` until the source emits its first valid event.

### Configuration

`GET /api/config` exposes public configuration needed by the frontend.

```json
{
  "protocolVersion": 1,
  "source": "simulator",
  "distanceUnit": "metre",
  "angleUnit": "radian",
  "streamTypes": [
    "robot.pose",
    "robot.motion",
    "robot.odometry",
    "slam.map",
    "robot.status",
    "simulation.status",
    "simulation.scene",
    "robot.model",
    "lidar.scan",
    "camera.frame",
    "map.point-cloud.chunk"
  ]
}
```

`DATA_SOURCE=simulator` or `DATA_SOURCE=robot` selects the initial source.
The dashboard can switch the shared source at runtime over its telemetry
WebSocket.

### Completed maps

The catalog accepts one complete version-1 `slam.map` JSON event per upload.
The dashboard uses the separate [LAS checkpoint API](las-maps.md). The Pi uploader
for the completed-map catalog is pending. An upload uses
`PUT /api/map-catalog/{robot}/{map_id}` and `Content-Type: application/json`.
`robot` is 1–64 ASCII letters, digits, `_`, or `-` and must equal
`RECORDING_ROBOT_ID`; the client supplies a stable 32-character lowercase hex
`map_id` for retries. The event must have a nonempty grid and a pose. The request
body is limited to 512 KiB; larger requests return `413`, and invalid input
returns `422`. A successful upload returns `200`:

```json
{
  "mapId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "robotId": "robo-twin",
  "sha256": "<64 lowercase hex characters>",
  "durable": true
}
```

The backend stores canonical JSON, so retrying equivalent content with the
same ID succeeds even if JSON key order changes. Reusing an ID with different
content returns `409` and keeps the original map. After connection loss or a
`503` storage failure, the client must retain its local copy and retry. It may remove
that copy only after receiving a matching durable response.

`GET /api/map-catalog?limit=20&offset=0` returns the authorized robot's summaries,
newest receipt first, with a stable map-ID tie break. `limit` defaults to 20
and can be 1–100; `offset` defaults to 0. `nextOffset` is `null` on the last page.
Cell data is only in the detail response.

```json
{
  "items": [{
    "mapId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "robotId": "robo-twin",
    "runId": "run-1",
    "sessionId": "18446744073709551615",
    "timestamp": 1789977600000,
    "receivedUnixNs": "1790000000000000000",
    "width": 3,
    "height": 1,
    "resolution": 0.05,
    "sha256": "<64 lowercase hex characters>"
  }],
  "nextOffset": null
}
```

`GET /api/map-catalog/{robot}/{map_id}` returns the saved event, including its grid.
Unknown maps return `404`.

```json
{
  "mapId": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  "robotId": "robo-twin",
  "sha256": "<64 lowercase hex characters>",
  "receivedUnixNs": "1790000000000000000",
  "map": {"version": 1, "type": "slam.map", "timestamp": 1789977600000,
          "sequence": 42, "frame": "map", "ageMs": 0,
          "data": {"engine": "rtabmap", "runId": "run-1", "sessionId": "18446744073709551615",
                   "clock": "monotonic", "startNs": "18446744073709551614",
                   "state": "mapping", "reason": "", "resolution": 0.05,
                   "width": 3, "height": 1, "origin": {"x": 0, "y": 0},
                   "cells": "AGT/", "pose": {"x": 0, "y": 0, "heading": 0},
                   "nodes": 1, "loopClosures": 0, "processingMs": 1, "imuUsed": false}}
}
```

All three endpoints require `Authorization: Bearer <RECORDING_TOKEN>`, with a
configured token of at least 16 characters. Missing storage or token
configuration returns `503`; missing or wrong credentials or a different robot
ID return `401`. Use HTTPS when accessing the API outside trusted local or
container networks. Keep this token out of browser code.

The database lives at `catalog/maps.sqlite3` under the configured map
directory. The local and production stacks default to
`/var/lib/robo-twin/recordings/maps`. For a live backup, SQLite's backup API
includes committed writes from the WAL. Adjust the paths to match your mounts:

```python
import sqlite3

with sqlite3.connect("/var/lib/robo-twin/recordings/maps/catalog/maps.sqlite3") as source:
    with sqlite3.connect("/backup/maps.sqlite3") as destination:
        source.backup(destination)
```

## WebSocket

Connect to `WS /ws/telemetry`. The backend streams events and accepts source
selection and mapping-control messages. A selection affects all connected dashboards.

Send one of these text messages to select a source:

```json
{"type":"source.select","source":"robot"}
```

`source` must be `robot` or `simulator`. A successful selection is broadcast
to all connected dashboards:

```json
{"type":"source.changed","source":"simulator"}
```

Invalid selections receive `source.selection_failed` with the unchanged active
`source` and a human-readable `reason`. Changing to a different source stops
active manual control; the operator must enable control again. Selecting the
already active source does not stop control.

Send `{"type":"mapping.set","enabled":false}` to stop RTAB-Map processing,
or use `true` to resume. The backend acknowledges an accepted runtime command
with `mapping.accepted` and its boolean `enabled`; failures receive
`mapping.rejected` with a `reason`. The confirmed setting is published to all
clients as `robot.status.data.mappingEnabled`. This setting is independent of
wheel-control availability. LiDAR and other sensor collection keep running;
the last map is held and skipped measurements are not replayed on resume.

After accepting a connection, the backend sends the latest event of each known
type and then sends live events. Each client has a bounded queue. If a browser
cannot keep up, its oldest queued events are dropped so the dashboard remains
close to real time.

Text frames use this envelope:

```json
{
  "version": 1,
  "type": "robot.pose",
  "timestamp": 1789977600000,
  "sequence": 42,
  "frame": "world",
  "data": {}
}
```

### Robot pose

The simulator publishes Gazebo's measured 2D pose in `frame: "world"`, the same
world coordinates used by `simulation.scene`. This is independent of run-relative
encoder odometry in `frame: "odom"`. On the physical robot, use the corrected
pose in `slam.map` for a position in the map frame.

```json
{
  "version": 1,
  "type": "robot.pose",
  "timestamp": 1789977600000,
  "sequence": 42,
  "frame": "world",
  "data": {
    "x": 1.25,
    "y": 2.8,
    "heading": 0.42
  }
}
```

`heading` is rotation around the vertical axis: zero points along world +X and
positive angles turn counterclockwise towards +Y.

### Encoder odometry

`robot.odometry` is a version 1 event with `frame: "odom"`. Its pose starts at
`(0, 0, 0)` relative to the run, with +X forward, +Y left and counterclockwise
heading. `data.velocity` uses the body frame identified by
`data.childFrame: "base_link"`.

`data` includes `sensorId: "wheel-odometry"`, `runId`, `sessionId`, `clock`,
`startNs`, `intervalNs`, `valid`, `reason`, `pose`, `velocity`, `encoderAngles`
and `worldOrigin`. Nanosecond/session values are unsigned decimal strings, not
JavaScript numbers. Three raw diagnostic angles are integers 0–4095, or `null`
for a missing or invalid reading. Invalid odometry has null pose/velocity and a reason;
stationary valid captures have zero velocity.

The simulated AS5600s are sampled at 100 Hz from wheel-joint positions. The
collector preserves their measurement times, including on batched delivery.
Pause holds the last capture; reset creates a new session. Its time-zero estimate
is zero when all three initial encoder readings are available, otherwise unavailable.
Reconnect replays the current estimate without resetting it.
`worldOrigin` is a display transform only. `robot.pose` continues to report
Gazebo world truth separately. See [Encoder odometry](../pi/odometry.md) for the
shared core, error/recovery rules and verification. Raw TCP ingest does not
accept this runtime-owned event.

### Robot status

```json
{
  "version": 1,
  "type": "robot.status",
  "source": "simulator",
  "ageMs": 0,
  "timestamp": 1789977600000,
  "sequence": 43,
  "frame": null,
  "data": {
    "connected": true,
    "state": "mapping",
    "mode": "manual",
    "batteryPercent": 87.5,
    "batteryLevel": "normal",
    "warnings": []
  }
}
```

`state` is `idle`, `mapping`, `error`, or `null` (unknown). `mode` is `manual`,
`autonomous`, or `null`; it describes source operation, not browser control
ownership. `batteryPercent` is 0–100 or `null`. `batteryLevel` is `normal`, `low`,
`critical`, or `null`; the source adapter owns thresholds and hysteresis.
`warnings` is a full list of active warnings, or `null` if unavailable. An empty
list explicitly means none. Each warning has a stable nonempty `code`, a
`severity` of `warning` or `critical`, and a nonempty human-readable `message`.
Codes must be unique within a snapshot. Newly added data fields default to `null`
for older adapters. Do not infer missing values from color or connection state.

`mappingEnabled` is a boolean confirmed by the runtime, or `null` when the
runtime connection is unavailable or the runtime does not expose this setting.

The gateway sets `source` from the configured adapter. `ageMs` is nonnegative
elapsed age: adapters supply upstream age, then the gateway adds queue/cache time
using its monotonic clock on delivery. Replaying cached status cannot refresh its
age. Do not derive freshness from unsynchronized source/browser wall clocks.
Emit full snapshots at least once per second and on changes, even while pose and
scan traffic continues. The browser marks status stale after three seconds.
On restart, sequence numbers may reset; the frontend accepts the new snapshot.
Source identity travels with status so a backend source change cannot be confused
with cached REST configuration. The physical source currently reports
disconnected until its transport is implemented.

The C++ simulator emits increasing sequence numbers, shared by events from one
snapshot. The physical source still reports disconnected and unknown values;
physical adapters must confirm mode/warning semantics against actual output.
See [accessible monitoring](../accessibility.md)
for UI behavior and remaining acceptance checks.

### Simulation status and actions

The simulator emits `simulation.status` every 100 ms of host time, including
while paused. Its `data` contains `state`, `scenario`, `runId`, `timeNs`,
`iterations`, `physicsReady`, `lidarReady`, `collisionIds` and `error`. State is `initializing`,
`ready`, `running`, `paused`, `resetting`, `stopped` or `failed`. `timeNs` is a decimal string
of simulation nanoseconds; the envelope timestamp is Unix delivery time and
`ageMs` measures host-time freshness.

`collisionIds` is a nullable list of scene obstacle IDs from actual chassis
contacts at the snapshot's `timeNs`. `null` means unavailable; `[]` means
available with no body contact. Wheel/floor contacts are excluded. Paused
physics retains the last list; reset clears the old list. No collision is
inferred from commands or wheel odometry.

Send `{"type":"simulation.pause"}`, `{"type":"simulation.resume"}`,
`{"type":"simulation.reset"}` or `{"type":"simulation.start"}` on
`/ws/telemetry` with the simulator selected. These actions affect the shared run.
The sender receives `simulation.accepted` or `simulation.rejected` with a `reason`.
Acceptance acknowledges the request; a later `simulation.status` confirms the
state for every client. Extra command fields are rejected. Origin checks match
the telemetry connection's existing source-selection rules.

While paused, `robot.status` stays connected and fresh. The source emits no new
pose, motion or scan measurements. Cached measurements retain their age on replay.
Reconnecting while paused or ready immediately replays the held measured pose
and motion without advancing physics.
Drive/enable are rejected; stop or disconnect cancels the held target. Resume
retains the run ID and sensor session. See [pause decisions](../simulator.md#pause-and-resume).

Reset always restores the initial state and finishes `ready` at time zero with a
new run ID. It clears commands, cached readings and scan history and releases the
controller. The new run's status precedes its restored pose and motion. While
ready, only host-time heartbeats continue. `simulation.start` starts the new run;
`simulation.resume` cannot substitute for Start. See [reset decisions](../simulator.md#reset-and-start).

To select a catalog environment, send:

```json
{"type":"simulation.environment.select","environmentId":"three_rooms"}
```

Only these two fields are accepted. The native runtime validates the environment
and configured starting footprint before acknowledging the request. A rejected
selection leaves the active run unchanged. An accepted selection releases control,
clears measurements and finishes a new run `ready` at time zero, awaiting Start.
`simulation.accepted` acknowledges the request; the subsequent lifecycle and scene
confirm the loaded environment. Reset retains that environment. These actions are
simulator-only. See [Simulation environments](../simulator-environments.md).

### Simulation scene

`simulation.starting-pose.select` accepts `startingPose: {x, y, heading}` in world
metres/radians. Heading must be in −π..π. It uses the same validated replacement
path as environment selection: rejection leaves the current run unchanged;
acceptance ends in Ready at time zero. Reset retains the configured pose.

`GET /api/simulation/scenario` exports the native version 1 initial configuration.
It returns 409 for physical mode or a transitioning simulator and 503 when the
runtime is unavailable. Send `{"type":"simulation.scenario.load","scenario":{...}}`
on `/ws/telemetry` to import it. Full file/value/footprint validation precedes
replacement. Robot definitions are excluded; the installed profile is always
used. Telemetry commands are bounded to 64 KiB; browser scenario files to 32 KiB.
See [Saved scenarios](../simulator-scenarios.md) for the schema and reset behavior.

`simulation.scene` is a version 1 event with `frame: "world"`, the standard
Unix-millisecond delivery `timestamp` and integer `sequence`. It is emitted once
per native client/run and replayed for reconnect/reset. It is available only for
the selected simulator runtime. `data` contains:

| Field | Meaning |
| --- | --- |
| `runId` | Current simulation run; discard metadata from another run. |
| `id`, `name` | Loaded SDF world identity and display name. |
| `startingPose` | Configured initial world pose (`x`, `y`, `heading`), distinct from the current driven pose and run-relative odometry. |
| `environments` | Available catalog entries, each with `id` and display `name`; the active entry is `id`. |
| `bounds` | `minX`, `minY`, `maxX`, `maxY`, finite world metres enclosing floor and solids. |
| `obstacles` | Solid collisions at their initial poses, with stable `id`, display `name`, world-space `outline` of `{x,y}` points. |
| `sensors` | `id`, `frame`, robot-model-relative `pose` (`x`, `y`, `heading`), `minRange`, `maxRange` in metres. |

The gateway validates and relays this metadata; it does not supply room geometry.
Scene replay is cleared when the native runtime disconnects, the source changes,
or a new run begins. Raw TCP sensor ingestion cannot publish `simulation.scene`
or `simulation.status`. See [Simulator view](../simulator-view.md) for geometry
support and rendering behavior.

### Robot model

`GET /api/robot/model` returns read-only geometry resolved by the initialized
native robot runtime. Distances are metres, angles radians, in body axes (+X forward,
+Y left). The response has `runId` and `model`:

```json
{
  "runId": "current-run",
  "model": {
    "drivetrain": "mecanum",
    "body": {"length": 0.25423, "width": 0.26, "height": 0.0678},
    "wheels": [
      {"x": -0.087115, "y": 0, "angle": 0, "radius": 0.04, "width": 0.02},
      {"x": 0.0435575, "y": -0.0754453, "angle": 2.0943951, "radius": 0.04, "width": 0.02},
      {"x": 0.0435575, "y": 0.0754453, "angle": 4.1887902, "radius": 0.04, "width": 0.02}
    ]
  }
}
```

The example wheel values are rounded. The viewer uses the published geometry
without recalculating wheel placement. `503` means the selected hardware/runtime is unavailable;
`409` means there is no initialized mecanum model. This endpoint accepts only GET.

`/ws/telemetry` publishes a version 1 `robot.model` event with this envelope
as `data`, after its matching `simulation.status`. It is cached for newly
connected viewers and re-emitted after Reset with the new run ID. The profile is
loaded once from native `--profile FILE`; changes require a simulator restart.
Reset preserves the loaded model and returns to time zero awaiting Start.
New control sessions obtain motion limits through the existing `control.ready`.
See the [profile reference](../simulator.md#configure-the-robot-36) for units,
defaults and validation rules.

Private native `runtime.hello` and `runtime.ready` include `model` and `limits`.
Both hardware modes use this handshake; `hardware` identifies `kind` (`gazebo` or
`esp32`), `available` and `error`, and top-level `runId` identifies the runtime run.
`simulation` is null for physical mode. The ESP32 adapter reports wheel availability from measured UART feedback and
rejects drive commands while feedback is missing or stale. Legacy
differential runs have `model: null`. The connection accepts command lines
up to 1024 bytes. It has no runtime robot-profile configuration command or
editable profile API.

### LiDAR scan

The simulator forwards complete rotations from the shared collector. Each scan is
one WebSocket message, sent immediately. This replaces the unused uniform `ranges`
schema with individual angles in acquisition order, matching the physical driver.

```json
{
  "version": 1,
  "type": "lidar.scan",
  "timestamp": 1789977600000,
  "sequence": 44,
  "id": "9de06359fab04fc68d2e1971d81b7185",
  "frame": "sim_lidar",
  "data": {
    "sensorId": "lidar",
    "runId": "example-run",
    "sessionId": "1",
    "clock": "simulation",
    "startNs": "4400000000",
    "durationNs": "99875000",
    "scanMode": "a2m8-r4",
    "robotPose": {"x": 0, "y": 0, "heading": 0},
    "sensorPose": {"x": 0, "y": 0, "heading": 0},
    "points": [{"angleRad": 0, "rangeM": 1.25, "quality": 63}]
  }
}
```

Angles are clockwise radians from sensor +X, ranges are metres, quality is 0-63.
The viewer skips zero ranges and zero quality. At most 8,192 points are accepted.
Nanoseconds and session IDs are decimal strings to preserve uint64 precision.
`clock` is `simulation` or `monotonic`; `startNs` and `durationNs` retain capture
time. Outer `timestamp` remains Unix milliseconds. Replayed scans include `ageMs`.

Optional `robotPose` and `sensorPose` are world-frame display poses at `startNs`,
with anticlockwise heading in radians. The simulator reads these from Gazebo;
hardware must supply its own estimate. They are never added to the raw collector
payload. Missing poses are `null`, and the viewer falls back to sensor coordinates.

Two optional display fields support hardware without world localization:
`sensorMount` (`x`, `y`, `heading`) is the sensor's pose relative to the robot,
in metres and counterclockwise radians; `mapBounds` (`minX`, `minY`, `maxX`, `maxY`)
defines the allowed point centres in that same robot-relative frame. Values must
be finite and bounds must have positive extent. For monotonic scans without
`sensorPose`, the backend fills missing fields from `LIDAR_SENSOR_MOUNT` and
`LIDAR_MAP_BOUNDS`; see [backend configuration](https://gitlab.fdmci.hva.nl/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/-/blob/main/apps/backend/README.md#configuration).
Defaults assume a centred, forward-facing sensor and bounds of ±12 m on both
axes. These are display assumptions, not measured hardware calibration.

The viewer prefers `sensorPose`; otherwise it uses `sensorMount` and places the
robot at `(0, 0, 0)`. Older messages without either pose retain the sensor-local
fallback with no robot marker. Simulator bounds come from `simulation.scene`.
The gateway preserves all raw returns; clipping happens only in the viewer.

`GET /api/lidar/frames` returns recent summaries, oldest first, including `id`,
capture fields, sequence and point counts. `GET /api/lidar/frames/{id}` returns
the same scan as the WebSocket. Missing or expired IDs return 404. The backend
keeps 100 scans in memory, clears them on source/run/session changes, and assigns
IDs that remain stable while retained. This live history does not accumulate a
map. [Raw recording](../pi/recordings.md) persists original measurements separately.

### Saved mapping sessions

The [recording API](../pi/recordings.md#retrieve-a-saved-session) provides
authenticated session metadata and original MCAP downloads independently of the
live source. Its endpoint, pagination and completeness contract lives in that guide.

### Camera frame

Assumption: camera previews will be JPEG or PNG. A `camera.frame` text message
describes the binary WebSocket frame sent immediately after it.

```json
{
  "version": 1,
  "type": "camera.frame",
  "timestamp": 1789977600000,
  "sequence": 45,
  "frame": "camera",
  "data": {
    "contentType": "image/jpeg",
    "width": 1280,
    "height": 720,
    "byteLength": 84321
  }
}
```

No other event may be inserted between this metadata message and its binary
payload. Camera streaming is modeled but not emitted by the current simulator.

### Point-cloud chunk

Assumption: a point cloud is split into chunks containing tightly packed
little-endian `float32` triples in XYZ order. A metadata message is immediately
followed by its binary payload.

```json
{
  "version": 1,
  "type": "map.point-cloud.chunk",
  "timestamp": 1789977600000,
  "sequence": 46,
  "frame": "map",
  "data": {
    "encoding": "float32-xyz",
    "pointCount": 10000,
    "byteLength": 120000
  }
}
```

Colour, confidence, chunk identity, and complete-map boundaries are not yet
defined. Add them only after the camera mapping output is known.

## Connection Behaviour

- The browser should reconnect with exponential backoff after disconnection.
- A reconnect receives the backend's latest state, not missed history.
- Close code `1008` means the browser origin is not in `ALLOWED_ORIGINS`.
- Version 1 live telemetry has no historical playback or authentication. The
  separate [recording API](../pi/recordings.md) uses robot-scoped bearer
  authentication and durable storage.
  Latest-state replay and the in-memory LiDAR history remain available as described above.
- Keyboard commands use the separate `/ws/control` endpoint described in
  [Manual keyboard control](manual-control.md). Physical control remains unavailable.

## Backend Boundaries

```mermaid
flowchart LR
    SIM[SimulatorSource] --> P[Protocol validation]
    ROBOT[RobotSource] --> P
    P --> L[Latest state]
    P --> Q[Bounded client queues]
    L --> WS[WebSocket clients]
    Q --> WS
```

- `apps/backend/app/sources.py` owns simulator and robot transport adapters.
- `apps/backend/app/protocol.py` owns validated frontend event schemas.
- `apps/backend/app/main.py` owns HTTP, WebSocket fan-out, and process lifetime.

Source adapters must normalize native data into `TelemetryEvent` models. This
is what allows simulator and robot data to be swapped without frontend changes.
The backend also starts a raw TCP telemetry listener configured by
`TCP_INGEST_HOST` and `TCP_INGEST_PORT`. Its initial design is described in the
[TCP-server design](../tcp-server-design.md); physical drive transport remains separate.
