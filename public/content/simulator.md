# Gazebo simulator

Gazebo is a simulated hardware adapter beneath the C++ robot runtime in `pi/`.
Both hardware modes use that application's command handling, drive controller,
profiles, watchdog and sensor collector. Gazebo owns the simulated physical
world, collisions, measured pose, wheel feedback and LiDAR generation.
See [Drive runtime](pi/drive-runtime.md) for the shared architecture and real
hardware boundary. Story #36 supplies the startup robot profile; #39 publishes
LiDAR, #103 displays it, and #42 adds world pause/resume.

## Start

From the repository root:

```sh
docker compose up --build simulator
```

Wait for `Simulation default_room: ready`, then `running`, in the logs. Readiness
requires an advanced physics step, wheel state and a valid LiDAR scan. Driving is
rejected while initializing, paused, stopped or failed. Errors identify the
component or configuration. Missing physics/sensor output fails after 15 seconds.

The local `default_room` SDF contains a 6 m room, four walls, a floor and an
obstacle. A three-wheel mecanum robot starts at the collision-free origin.
`config/robot.json` resolves the chassis and wheel geometry in this room.
The default body is 0.25423 × 0.26 × 0.0678 m, measured from the checked-in
FreeCAD assembly v3, including component overhangs. See the
[CAD geometry reference](CAD/README.md) for its source, axes and measurement method.
The assembly contains no wheels: the 0.04 m wheel radius, wheel placement and
ground clearance remain provisional. Default limits are 0.2 m/s linear speed and
0.8 rad/s yaw rate; the platform team still needs to calibrate them and the masses.
A Slamtec A2M8-R4 model generates 800-point rotations at 10 Hz of simulation time.
The collector's consumer forwards each completed rotation over the existing TCP
connection. The backend broadcasts it immediately over `/ws/telemetry`.

To drive through the existing application, run the same command without the final
`simulator` service name. Open `http://localhost:8080/manual` after readiness
appears in the simulator logs. W/Up drives, S/Down reverses, A/Left and D/Right
turn; Q/E moves left/right sideways. The existing pose and Actual readings
come from Gazebo physics. They remain display truth, not encoder-derived odometry.
The dashed marker and **Encoder odometry** readings use three simulated AS5600
angle sensors and the shared firmware estimator. They can diverge from truth
when wheels slip or spin against a wall. See [Encoder odometry](pi/odometry.md).
Sensor noise is enabled by default: measured IMU noise and approximate LiDAR/encoder
settings from `config/simulation.json`. Uncheck **Sensor noise** in Scenario setup
and Apply for ideal acquisition. See [Sensor disturbances](simulator-disturbances.md)
for the model and its limits.
Escape or moving focus away stops and releases control.
The [simulator view](simulator-view.md) draws authoritative world geometry,
actual chassis contacts and independently controlled sensor overlays. Its metre
grid and zoom remain stable while measurements and motion update.
Use **Environment** to switch between the open room, corridor and three-room
layout. A switch resets the run and waits for Start; Reset retains the selected
environment. See [Simulation environments](simulator-environments.md).
Amber points show one raw scan. The LiDAR slider selects an earlier frame;
**Resume live scans** follows new rotations. The backend retains 100 frames.

Stop with Ctrl+C, then remove the local containers:

```sh
docker compose down
```

See [performance settings and measured results](deployment/performance.md) for
the production CPU LiDAR backend, keyframes, idle behavior and rollback.

## RGB-D camera

Set `depthCamera.enabled` to `true` in the robot profile to attach a forward-facing
camera to the chassis in any environment. The provided mount is provisional,
12 cm forward and 5.5 cm above the chassis link origin. The six pose values are
x, y, z in metres followed by roll, pitch and yaw in radians. The profile requests
640 × 480 pixels, 87° horizontal and 58° vertical field of view, 0.2–10 m depth range,
30 frames per simulated second and Gaussian image noise. This pinhole model
approximates a D435. Stereo matching, infrared pattern and material-dependent
dropouts are outside its scope.

Choose a Gazebo Transport partition shared by the simulator and its subscribers.
For example, after enabling the camera, run these commands from the repository root:

```sh
export GZ_PARTITION=robot-camera-demo
docker compose up --build -d simulator
docker compose exec simulator depth_snapshot /tmp/depth.pfm
docker compose cp simulator:/tmp/depth.pfm ./depth.pfm
```

With the simulation running, `depth_snapshot` waits up to 30 seconds for a frame.
The grayscale PFM stores floating-point axial depth in metres, with rows ordered
bottom to top. For live frames subscribe to `/robo_twin/rgbd/depth_image` and
`/robo_twin/rgbd/image` as `gz.msgs.Image`. Depth messages carry packed float32
samples in top-to-bottom order. Out-of-range surfaces produce non-finite depth
and occlude objects behind them.
RGB and depth messages include Gazebo timestamps for pairing. Direct subscriptions
keep image traffic off the runtime's control and telemetry connection. Headless
rendering uses Ogre2/EGL even when the CPU LiDAR backend is selected.

## Build and smoke test

Native builds use Ubuntu 24.04 and Gazebo Jetty. Run the dependency installer
when upgrading an existing checkout. It builds the DART physics plugin under
`/opt/robo-twin-physics` with double-precision Bullet so the mecanum wheels
keep their traction on the WBH floor. Docker includes this plugin in the runtime image.

```sh
sudo sh simulator/install-dependencies.sh
cmake -S simulator -B simulator/build -G Ninja -DCMAKE_BUILD_TYPE=Debug
cmake --build simulator/build -j 2
ctest --test-dir simulator/build --output-on-failure
./simulator/build/robot_runtime --hardware gazebo --world simulator/scenarios/default.sdf --profile config/robot.json
```

The smoke test starts real headless Gazebo, checks readiness and advancing time,
sends a valid movement command and checks changed physical pose. It also verifies
that a missing world reports failure and cannot accept driving. Existing motion
and backend tests retain validation, ownership and watchdog coverage.
Geometry tests use real Gazebo scans delivered through the shared collector.
They check frontal and angled intersections, mounting offsets, minimum/maximum
range, no hits, field of view, translation, rotation, and sensor-session restart.
Rolling-scan tests verify acquisition order, rotation timing, missing snapshots
and motion distortion. Native geometry checks compare turning measurements with
Gazebo's pose at the ray's capture time.
Pause tests repeat transitions with real-time delays and verify frozen physics,
clock and iteration count, continuous LiDAR rotations, command retention and rejection.

The robot application accepts `--hardware gazebo|esp32`, `--world FILE`, `--profile FILE`,
`--bind IPv4`, `--port NUMBER` and `--help`. Gazebo builds also accept
`--sensor-config FILE` and `--save-sensor-config FILE` (save and exit).
`ROBO_TWIN_SIM_SPEED` requests simulator pacing from 1 to 100 times normal speed
(default 1). It changes wall-clock pacing while retaining the physics step,
measurement timestamps and real-time command watchdog. CPU/rendering capacity
limits the actual speed. Browser CI requests 4; local stacks retain 1 unless set.
Default paths assume the repository root. The default
listener is `127.0.0.1:8766`; the backend uses `SIMULATOR_HOST`/`SIMULATOR_PORT`.
TCP remains private in Compose. Runtime and integration checks use the mecanum
profile in `config/robot.json`. The legacy differential and omni JSON profiles
have been removed; their motion equations remain covered by existing C++ checks.

### End-to-end acceptance tests

Browser tests use the production SPA. Robot acceptance cases exercise the real
backend and native Gazebo simulator; SLAM rendering/status cases mock telemetry.
Build the simulator using the instructions above, then from the repository root:

```sh
python3 -m venv .venv
.venv/bin/pip install ./apps/backend
cd apps/web
npm ci
npx playwright install --with-deps chromium
npm run build
npm test
E2E_PROFILE=wide npm test
```

Playwright starts an isolated stack on loopback ports 14173 (web), 18000
(backend), 18766 (simulator) and 19000 (sensor ingest), then stops its processes.
It does not attach to the development server automatically. Tests run one at a
time because the real robot cases share and reset one physical world.

The suite checks native geometry against the startup file and the visible
footprint/wheels, physical forward/sideways motion, rapid direction changes,
live LiDAR, negotiated speed limits, wheel saturation, Reset and browser reload.
It also checks room outlines, contact highlights, independent layers, stable zoom,
mobile layout and source/reconnect synchronization.
Run it with both files as shown above: the CAD-sized default and a wider robot
with different wheel radius, motor polarity, acceleration and speed limits.
The robot acceptance cases use real sensor, physics and command responses.
`slam-map.spec.ts` instead mocks telemetry and LiDAR history for occupancy drawing,
freshness and run/source/session changes. Native/runtime and backend SLAM tests
exercise the actual mapper; mocked browser results alone do not prove that path.
CI runs both profiles and
gates production publication and preview deployment on their results. Commit-tagged
preview candidates build while regressions run. Backend acceptance tests also
launch the native executable with invalid files and require failure before it
starts listening.

| Optional environment variable | Purpose |
| --- | --- |
| `ROBOT_RUNTIME_BIN` | Simulator executable path; defaults to the repository's `simulator/build/robot_runtime`. |
| `E2E_PYTHON` | Python executable with the backend installed; defaults to the repository's `.venv/bin/python`. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | Use an already installed Chromium/Chrome binary. |
| `E2E_ROBOT_PROFILE` | Startup JSON path, relative to `apps/web` or absolute; defaults to `../../config/robot.json`. Use the same file as an external test stack. |
| `E2E_REPORT_NAME` | Report subdirectory and JUnit filename; defaults to `e2e`. |
| `E2E_BASE_URL` | Use an explicitly managed, disposable test stack; disables automatic startup. Tests reset this stack. |

Run `npx playwright show-report playwright-report/e2e` from `apps/web` to inspect
the default HTML report, or use `playwright-report/wide` for the other profile.
Failures retain a screenshot and trace under `test-results/`; use
`npx playwright show-trace PATH_TO_TRACE.zip` to replay a trace. CI retains these
artifacts and JUnit results for one week. `npm run test:unit` still runs the existing
small dashboard/rendering checks, and `npm run typecheck` checks TypeScript.

## Configure the robot (#36)

Edit `config/robot.json` to change the robot. This is the only
production source of its dimensions and motion settings. C++ loads and validates
the complete file once at startup, then uses it for physics and command limits.
The backend relays read-only resolved geometry and negotiated limits; the web
viewer draws those body dimensions and wheel positions without calculating a
second robot model. The browser does not edit profiles.

The local Compose stack mounts this file read-only. After editing it, recreate
only the simulator to load the new profile; the backend reconnects automatically:

```sh
docker compose up -d --no-deps --force-recreate simulator
```

Save another profile by copying the complete
JSON file. Select it with `--profile FILE` for native runs, or set `ROBOT_PROFILE`
to its absolute host path for local Compose:

```sh
ROBOT_PROFILE=/absolute/path/robot.json docker compose up -d --no-deps --force-recreate simulator
```

`ROBOT_PROFILE` and `SIMULATOR_SENSOR_CONFIG` can also go in the root `.env`.
Compose resolves relative paths for both from the repository root, including when
you use `-f docker/compose.simulator.yml`. Custom files must be readable by the simulator's
container user (for example, mode `0644`). A missing bind source fails rather
than creating an empty directory. Preview and production images include the
canonical profile, so they need no host file unless an explicit mount is added.

Reset restores the selected environment and preserves the startup profile. It
does not reread edited files. A reset finishes at time zero and requires
**Start Simulation**. A process restart initializes a new world and retains the
existing automatic first start; keyboard control always needs an explicit enable.

The startup profile supplies command limits, native collision and visual geometry,
and the web viewer's footprint and wheel placement. Linear limits apply to the
magnitude of forward plus sideways velocity, not independently to each axis.
Requests above body limits are rejected. Wheel speed saturation scales the whole
twist, preserving its direction. Linear, angular and wheel acceleration limits
all constrain actuator ramps; safety stopping uses the separate braking limits.
These constrain motor commands, not contact impulses when the robot hits an object.

Length and width define the simulator's rectangular planar footprint. All wheel
contact spheres and wheel visuals fit inside it. Height is the chassis box's
thickness; its ground clearance is `1.5 × wheelRadius`. The sensor sits above it.
The three equal wheels have a fixed 120° layout and 45° left-handed rollers.
Wheel width is `0.5 × wheelRadius`. A single mounting radius is derived as:

```text
R = min(length / 2 - wheelRadius,
        (width / 2 - wheelRadius) × 2 / sqrt(3))
```

`R` must be at least `1.5 × wheelRadius`; otherwise `wheelRadius` is rejected.
This keeps the support triangle and contact geometry inside the footprint.
Zero, negative, non-finite, out-of-range, missing and unknown values fail startup
before the TCP listener or Gazebo starts. Parameter errors name the field;
malformed JSON reports a parse error. Strings and booleans are not numeric values.
Profile version and drivetrain are fixed to `1` and `mecanum`.

| Parameter | Unit | Default | Inclusive range |
| --- | --- | --- | --- |
| `length` | m | 0.25423 (CAD +Y envelope) | 0.20–1.20 |
| `width` | m | 0.26 (CAD +X envelope) | 0.20–1.20 |
| `height` | m | 0.0678 (CAD assembly above base plate) | 0.04–0.20 |
| `lidarPose` (optional) | x/y in m, heading in rad | CAD profile: `{x: 0.00702, y: 0, heading: 0}`; omitted: centered | Finite values; XY radius ≤2 m, heading −π..π |
| `wheelRadius` | m | 0.04 | 0.02–0.08; also subject to clearance |
| `maxLinear` | m/s | 0.20 | 0.01–1.00 |
| `maxAngular` | rad/s | 0.80 | 0.05–3.00 |
| `acceleration` | m/s² | 0.40 | 0.01–2.00 |
| `angularAcceleration` | rad/s² | 1.60 | 0.05–6.00 |
| `braking` | m/s² | 0.80 | 0.01–2.00 |
| `angularBraking` | rad/s² | 3.20 | 0.05–6.00 |
| `maxWheel` | rad/s | 10.00 | 0.10–50.00 |
| `wheelAcceleration` | rad/s² | 15.00 | 0.10–100.00 |
| `wheelBraking` | rad/s² | 30.00 | 0.10–100.00 |
| `timeout` | s | 0.25 | 0.10–1.00 |
| `motorDirections` | polarity per channel | `[1, 1, 1]` | Exactly three integers, each −1 or +1 |

The complete file includes advanced limits and motor directions. Copying and
selecting that JSON saves and reloads the robot block across process restarts.
There is no GUI import/export or runtime robot-profile reconfiguration protocol.

Environment selection (#34) and AS5600 acquisition/encoder odometry (#40) are
available through the shared runtime. [Starting-pose inputs](simulator-environments.md#starting-pose-validation)
also use that boundary. [Scenario presets and editor](simulator-scenarios.md) restore
the environment, pose and sensor settings using the installed robot profile.
Seeded sensor noise/dropout (#46) also has its standalone
[versioned JSON settings file](simulator-disturbances.md), shared with saved scenarios.

### Mecanum geometry and contacts

Body axes are +X forward, +Y left, and positive yaw counterclockwise. Simulator
channels are 0=rear, 1=front-right, 2=front-left, with axle angles 0°, 120°, 240°.
The hardware document's translation matrix determines this convention; its front
M2/M3 drawing does not specify a consistent yaw convention. Physical wiring must
map channels and motor polarity explicitly during platform calibration.

The same C++17 header supplies forward/inverse kinematics and wheel positions to
the simulator and is available as an ESP-IDF `robot_chassis` component. For channel
angle `a`, the centre is `(-R cos(a), -R sin(a))` and:

```text
r × wheelSpeed = (sin(a) - cos(a)) × vx
              + (-sin(a) - cos(a)) × vy + R × yawRate
```

Motor polarity is applied at the boundary. Unlike the legacy omni equations,
this includes the 45° roller contribution. Three independent revolute joints
receive wheel velocities; the adapter reads their actual physics state. It never
sets chassis velocity or integrates a replacement physical pose.

Gazebo uses its Jetty mecanum example's anisotropic contact model: each driven
wheel has a spherical collision surface, traction along one chassis-frame diagonal
and free motion along the roller direction. Cylinder visuals show the wheel axes.
This approximates continuous roller contact; individual roller impacts, vibration,
slip calibration and motor torque curves are outside this model. The chassis uses
a matching box for native rendering and collisions. Its inertia is recomputed
from the dimensions at a fixed 2 kg chassis mass; each wheel has a fixed 0.1 kg
mass. All assets are local.

`mecanum_physics` tests real headless Gazebo for forward, lateral and yaw commands,
three measured wheel states, different startup footprints, changed obstacle
contact points and reset preservation. Native profile checks cover invalid fields;
motion checks cover speed, acceleration, reversal, braking and watchdog limits.
Backend tests exercise both startup files through real native TCP, REST and
telemetry, including new run/sensor sessions and read-only model publication. The
[browser acceptance suite](#end-to-end-acceptance-tests) verifies both files through
the complete application and real physics.

## Distance sensor contract

The supported sensor models the Slamtec A2M8-R4 at its typical motor speed.
Gazebo's planar GPU LiDAR on `robot/chassis` supplies geometry snapshots.
The room template controls range and snapshot sampling. The mecanum profile's
`lidarPose` supplies XY/yaw to both Gazebo and the mapper. Optical height remains
a provisional 0.025 m above the chassis; real bearing and height need calibration.

| Property | Default |
| --- | --- |
| Pose relative to robot model origin | Mecanum: `(lidarPose.x, lidarPose.y, 1.5 × wheelRadius + height + 0.025)` m, yaw=`lidarPose.heading`, zero roll/pitch. CAD profile: `(0.00702, 0, 0.1528)` m, yaw=0; omitted `lidarPose` uses centered XY/yaw. Legacy differential: z=0.20 m. |
| Direction | Zero angle along sensor +X; positive angles clockwise towards -Y, like the scanner. |
| Field of view | One horizontal 360-degree rotation, angles `[0, 2*pi)`. |
| Samples | 800 per complete rotation, in acquisition order; no duplicated endpoint. |
| Angular spacing | 0.45 degrees at the supported 10 Hz motor speed. |
| Range | 0.20 through 12 m, inclusive, for A2M8-R4. |
| Motor speed | 10 Hz / 600 rpm; clockwise, driven by simulation time. |
| Sampling rate | 8,000 samples/s, or 125 microseconds between points. |
| Geometry snapshots | 200 Hz, or one snapshot every 5 ms. |
| Frame | Sensor ID `lidar`, coordinate frame `sim_lidar`, mode `a2m8-r4`. |

Gazebo finds the nearest intersection and transforms the sensor with the robot.
GPU LiDAR sees visual geometry; the default walls, floor and obstacle use matching
visual and collision geometry. Custom worlds must preserve that agreement.
Gazebo clips surfaces inside the minimum range; a farther visible surface can
still produce a valid hit.
Ranges are metres and angles are radians in sensor-native coordinates. The
physical scanner's mounting/angle calibration remains separate work.

No hit, too-close, beyond-range, NaN and infinite ranges become `range_m = 0`,
`quality = 0`. Their ray angles remain in the payload. Finite in-range hits use
quality 63 as a validity flag, not a simulated signal-strength score. A valid
all-no-hit scan establishes sensor readiness. Malformed scan metadata fails
with an actionable LiDAR error.

### Spinning scan and motion distortion

`SpinningLidar` selects 40 consecutive clockwise rays from each geometry
snapshot. After 20 snapshots it has one 800-point rotation. Each batch sees
the robot's pose at that snapshot, so movement during the turn distorts the
result. The adapter does not project every point using one final robot pose or
compensate for that distortion. It converts Gazebo's anticlockwise directions
to the clockwise angle convention while retaining acquisition order.

The motor has a deterministic phase in simulation time. Geometry is held
constant within each 5 ms batch; the 125 microsecond point times are nominal.
This is a model with 5 ms motion resolution, rather than individual rendering
at 8 kHz. Optional range noise, bias and dropouts are applied after assembling
the ideal turn, using each point's nominal capture time. Rotor inertia,
vibrations and physical scanner calibration remain separate work.

The adapter uses the existing `lidar::DeviceScan` timing fields and publishes
`LidarData` through the same manager-bound `SensorOutput` as the physical driver.
Each complete turn becomes a `LidarFrame`. The timing contract matches the
[physical driver](pi/lidar-driver.md#endpoint-timestamps-and-progress):

| Field | Simulated rotation |
| --- | --- |
| `start_ns` | First point's simulation capture time. |
| `duration_ns` | Last point minus first point, 99,875,000 ns at this speed. |
| `closed_before_ns` | Start of the next turn, 100,000,000 ns after this turn starts. |
| `sequence` | Rotation count, with gaps when complete turns cannot be retained. |

The next turn's start closes and publishes the previous turn; an extra complete
rotation is not required. A skipped snapshot discards the incomplete turn and
leaves a sequence gap. Duplicate/delayed snapshots do not advance the phase.
Starting acquisition midway through a turn waits for the next whole turn.
Stopping unbinds and drains publication, discards an unfinished turn, then closes
the session and collects its final published frame.

The Gazebo-enabled build links the actual Pi application, drive core, clock,
manager, collector, LiDAR drivers and portable mecanum geometry in `embedded/firmware/components/robot_chassis`.
CMake shares their definitions in `pi/cmake/sensor_pipeline.cmake`;
the runtime image therefore builds from the repository root:

```sh
docker build -f simulator/Dockerfile -t robo-twin-simulator .
```

The collector runs in the robot runtime process with one consumer. Display poses are
attached after collection; raw points and measurement times remain unchanged.
The [web contract](application/api.md#lidar-scan) supports the same frames from
hardware. The shared [planar SLAM worker](pi/slam.md) consumes typed LiDAR and
encoder frames separately from display poses. On the Pi the [UART adapter](firmware/esp32_bridge.md) supplies measured encoder feedback.

## Implementation and boundaries

The small Gazebo adapter writes wheel targets before physics and reads actual
pose, body velocity and wheel speeds afterwards. It returns one coherent frame
with those measurements and their simulation status/time. The runtime's `robot_motion` retains command
validation, actuator limits and the host-time watchdog; it does not integrate a
second pose in this adapter. Headless Ogre2/EGL with Mesa supplies LiDAR rendering.
All world assets are local; startup needs no online model downloads.

The robot runtime TCP connection first sends `runtime.hello` and lifecycle updates, then
`runtime.ready` only when initialization succeeds. Lifecycle is `initializing`,
`ready`, `running`, `paused`, `resetting`, `stopped` or `failed`, separate from robot movement.
Physical snapshots carry Gazebo `timeNs` and a `runId`; their existing outer
`timestamp` remains Unix milliseconds. Simulation time freezes on pause; TCP
heartbeats and the backend manual-control watchdog use host monotonic time. Concurrent
processes use separate Gazebo Transport partitions unless `GZ_PARTITION` is set.

Measurement time uses the shared `SimulationClock`, advanced from Gazebo steps.
The collector and session registry use this same instance. Physical runs retain
`MonotonicClock`. The [clock module](pi/clock.md) documents domains and run-relative
elapsed time. Planar LiDAR/encoder SLAM and [raw recording](pi/recordings.md) use
those capture times. Teammate review, merge and execution
on the shared Pi remain acceptance steps; local AMD64 tests do not establish
physical Pi performance.

### Pause and resume

**Pause simulation** and **Resume simulation** on `/manual` call Gazebo's
`Server::SetPaused` through the existing connections. The next Gazebo step
confirms the state. Repeated requests are harmless and use the same server loop.
The world, velocities, actuator ramp, pending target, LiDAR rotor phase and sensor
session remain intact. Physics and the shared measurement clock stop advancing.
An in-flight sensor callback can finish an earlier capture; the collector retains
it for delivery on resume with its original time. No new pose, motion or scan
events stream while paused. Lifecycle and connection heartbeats continue at 10 Hz.

Paused runs reject enable/drive commands. Stop or controller disconnect cancels
the held target; braking starts on resume. The C++ actuator command lease freezes
with the run, while transport and backend controller deadlines stay on host time.
Leaving the browser's drive button releases control, so resume requires enabling
keyboard control again. No command queue is introduced. Gazebo keeps its existing
world and sensor settings. Disturbance draws depend on simulation capture time,
so a wall-clock pause does not advance their sequence.

The private version 2 TCP commands are `{"version":2,"type":"pause","id":1}`
and `{"version":2,"type":"resume","id":2}`. Their result acknowledges acceptance;
`runtime.lifecycle` confirms the resulting state.

### Reset and start

**Reset simulation** restores Gazebo's immutable initial world snapshot, including
robot and environment poses, physics and sensor configuration. The shared clock
returns to zero in a new run. Gazebo's physics seed returns to `1`; sensor
disturbances retain their separately configured seed and settings, repeating
their error draws at matching capture times. Run IDs remain distinct.

Reset works while running or paused and always finishes `ready`, with Gazebo
paused at time zero. **Start Simulation** is required before advancing again.
The gateway stays connected. Movement control is disabled, pending commands
expire, and enabling keyboard control requires a fresh session after Start.

The owner stops sensor publications, closes and discards the old collector
session, then sends a paused full reset to Gazebo's world-control service.
The adapter implements `ISystemReset`;
its worker confirms completion before binding a new sensor session at zero.
Subscription callbacks retain their run ID so delayed old captures cannot enter
the new run. The new run marker precedes the restored pose. The gateway clears
cached telemetry and scan history; the page clears its trail, scan and
scan-history selection.

Private TCP reset/start requests include the current run ID:
`{"version":2,"type":"reset","id":3,"runId":"..."}` and
`{"version":2,"type":"start","id":4,"runId":"..."}`. Old run IDs are rejected.
Resume applies only to a paused run and cannot start a reset run.

## Decisions and sources

- [Gazebo selection](decisions/gazebo-selection.md): accepted simulator decision and scope without ROS.
- [Jetty mecanum example](https://github.com/gazebosim/gz-sim/blob/gz-sim10/examples/worlds/mecanum_drive.sdf):
  anisotropic friction in the chassis frame with driven wheel joints.
- [Hardware mecanum calculation](hardware/Mecanum%20wheel%20kinematics.md):
  three left-handed wheels and the pure-translation matrix.

- [Slamtec A2 specifications](https://www.slamtec.com/en/lidar/a2spec): R4 range,
  sampling rate, motor speed and angular resolution. The simulator supports the
  nominal 10 Hz profile; the hardware supports 5-15 Hz.
- [Slamtec A2 operating principle](https://www.slamtec.com/en/lidar/a2/): clockwise
  rotation. Simulation uses this phase and the physical driver's complete-turn
  timing contract; it does not emulate UART packets or USB buffering.
- [Gazebo Server API](https://gazebosim.org/api/sim/10/classgz_1_1sim_1_1Server.html):
  embed the server and preserve the existing application connection.
- [Gazebo reset](https://gazebosim.org/api/sim/10/reset_simulation.html):
  restore the saved world through its native reset interface.
- [Jetty installation](https://gazebosim.org/docs/jetty/install_ubuntu/): Ubuntu
  24.04, SDK major version 10 and a server-only runtime, without ROS2.
- [Robot construction](https://gazebosim.org/docs/jetty/building_robot/) and
  [sensors](https://gazebosim.org/docs/jetty/sensors/): local SDF geometry/joints
  and LiDAR configuration.
- [Headless rendering](https://gazebosim.org/api/sim/10/headless_rendering.html):
  sensor rendering through EGL without a desktop GUI.
- [Gazebo GPU LiDAR implementation](https://github.com/gazebosim/gz-sensors/blob/gz-sensors10/src/GpuLidarSensor.cc):
  capture-time publication and out-of-range values. Convert these values to the
  existing zero-range hardware payload convention at the adapter boundary.
