# Live 2D SLAM

Story #73 adds RTAB-Map's standalone C++ core to the shared robot runtime.
ROS and ROS 2 are not used. The browser receives the estimated occupancy grid
and robot pose over the existing telemetry connection. Mapping starts with
usable measurements. The website provides a Mapping switch and Reset SLAM on
both the physical robot and simulator.

## Build

The runtime requires RTAB-Map 0.23.8, libpointmatcher 1.4.4 and libnabo 1.1.2.
From the repository root on Ubuntu 24.04, install both Gazebo and the headless
SLAM dependencies:

```sh
sudo sh simulator/install-dependencies.sh build
cmake -S simulator -B simulator/build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build simulator/build --parallel 2
./simulator/build/robot_runtime --hardware gazebo --profile config/robot.json
```

The simulator installer also runs `pi/install-slam-dependencies.sh`, which checks
each upstream archive's SHA-256 and installs the libraries under `/opt/rtabmap`; CI and
the simulator image use the same recipe. No ROS packages are installed. For a
Pi-only build, follow the [Pi setup](./index.md#build-and-run).
SLAM is a required part of the Pi runtime, including simulator builds.
ESP32 component checks are built separately and do not depend on RTAB-Map.

## Inputs and coordinates

The mapper consumes the collector's LiDAR rotations and valid AS5600-derived
odometry, plus bracketed MPU gyro samples for heading and scan compensation.
See [IMU mounting and noise calibration](imu.md). It allows forward, sideways
and turning motion. It does not consume
the simulator's `robot.pose`, `worldOrigin`, known walls or obstacle polygons.
The configured starting world pose therefore does not become the map origin.

`robot.odometry` remains the raw encoder estimate in `odom`. `slam.map` carries
the corrected estimate in `map`, with metres and radians. Loop closure can move
earlier map features as the pose graph is optimized. It must not change drive
commands or overwrite encoder odometry.

The installed robot profile's `lidarPose` supplies the LiDAR's planar mounting
transform relative to the robot body: `x`, `y` in metres and `heading` in radians.
The installed CAD profile places the scanner axis 7.02 mm forward of the current
body origin, with no lateral offset. The simulator uses the same transform.
Legacy/custom profiles without this field retain a centered mount. See the
[CAD derivation](../CAD/README.md#lidar-mounting); the simplified model does not
establish the real sensor's zero bearing or optical height, which still require
hardware calibration.

Encoder samples covering a LiDAR rotation allow motion compensation. Ray timing
is estimated from sample order across the scan's capture interval; the current
driver does not measure a timestamp for each ray. This approximation needs
physical validation in each scan mode, especially while turning quickly.
An isolated missing absolute encoder reading can be bracketed by valid readings
up to 100 ms apart if the encoder core recovered the unambiguous cumulative
travel. The worker waits for the complete reading. An ambiguous encoder wrap,
an invalid baseline or a longer bracket leaves the estimate unavailable or
degraded. Commanded motion and simulator truth do not enter deskew.

Registration uses planar point-to-plane ICP through libpointmatcher. Wall normals
constrain the observed motion; RTAB-Map's low-complexity handling preserves the
encoder guess along weak translation directions. Point-to-point matching can
slide between changing samples of the same wall during repeated reversals.
Accepted neighbor refinements still replace the encoder edge, rather than adding
an independent encoder constraint. This reduces that source of drift; it does
not eliminate drift or provide a calibrated sensor-fusion model.

## Use the view

Use the **Mapping** switch in the SLAM panel to turn map processing off or on.
The setting belongs to the runtime and is shared by connected browsers. Turning
it off holds the last map, invalidates in-flight output and discards queued
measurements; LiDAR and the normal robot connection keep running. Turning it
on tries to resume the existing map from the measured encoder prediction.
After a long gap with substantial movement, the map can stay degraded until
the robot is back within the range of the last trusted scan, or Reset SLAM
starts a new map. Simulation resets preserve
the selected mapping state. Restarting the runtime uses its `--mapping` startup
setting, which defaults to `on`.

Start the simulator, open **Manual drive**, and start the simulation if it is
Ready. Enable keyboard control and drive slowly. The estimated SLAM map is
separate from the simulator's room/obstacle diagnostics. Its robot marker uses
the SLAM estimate. The legend distinguishes occupied, free and unobserved cells.

The view reports waiting, mapping, degraded or error state and warns when map
updates or the connection stop. Simulation Pause holds capture time; a worker
may finish a scan captured before Pause. Reset, room changes and scenario loads
clear the previous run's map and wait for Start. Reconnecting replays the most
recent snapshot. Replay and status-only updates preserve its original freshness
reference. `ageMs` counts host steady time since the trusted scan was submitted
to the mapper, including queue and processing delay. It is a lower bound on
optical capture age; `startNs` separately identifies measurement time.
Changing source clears the old map.

**Reset SLAM** clears the occupancy grid and RTAB-Map graph without restarting
the Pi, LiDAR, encoder stream or drive controller. Mapping keeps its on/off state.
The button waits for native confirmation, reports failures and disables itself
while a reset or source change is pending. A reset while mapping is off still
clears the displayed map; enabling mapping then starts with fresh measurements.

## Map contract

`slam.map` is a version 1 JSON telemetry event with `frame: "map"`.
`data.runId`, `sessionId`, `clock` and `startNs` identify the measurement run and
capture time; nanoseconds are unsigned 64-bit decimal strings. Unix `timestamp`
and delivery `ageMs` are separate from the measurement clock.
`data.generation` is another unsigned 64-bit decimal string. It changes on a
map-only reset while run and sensor-session IDs stay unchanged. Legacy packets
without it decode as generation `0`. Browsers retire older generations so
delayed packets cannot restore a cleared map. It is not a measurement timestamp.

`data` also contains engine (`rtabmap`), state, reason, estimated pose, graph node
and loop-closure counts, processing time, resolution, width, height, origin and
cells. The origin is the lower-left corner of cell `(0,0)`. Cells are base64
row-major bytes with increasing rows pointing up: `255` means unknown, `0` free,
`100` occupied, and `1..99` intermediate occupancy probabilities. The browser
flips the vertical axis when drawing. At most 262144 cells are sent; dimensions
are at most 1024 each. Waiting snapshots have no grid or pose.

The worker accepts a pending scan at most twice per capture second and queues
up to 15 capture seconds or 32 rotations, whichever limit comes first. With
three or more rotations pending, the worker processes measured poses in order
and holds occupancy until it has nearly caught up. This prevents repeated
graph and grid work from extending a loop-optimization backlog.
A measured pose can refresh between keyframes. Graph and grid updates still use a 0.10 m or
0.10 rad motion threshold. The runtime caps the graph at 3,000 keyframes per map. Set
`--slam-max-keyframes N` to change the cap for a benchmark. The worker's
optional `max_odometry_radius` setting defaults to zero (disabled).
A configured keyframe limit holds the grid and reports its own reason when a
new keyframe is needed. A configured radius limit holds the estimate outside
that radius. Reset SLAM clears the graph and the trusted pose. Large output
grids are conservatively downsampled, preserving occupied cells and reporting
the resulting metric resolution. The worker assembles its native grid at 5 cm.

The gateway validates dimensions, decoded length, probabilities and finite
coordinates before forwarding. Arbitrary TCP ingestion cannot replace
runtime-owned SLAM estimates. Existing WebSocket snapshots provide reconnect
behavior; no extra map download endpoint is required for this view.

## Limits and validation

The worker uses the propagated encoder and gyro pose as the registration guess.
A rejected neighbor match holds the last trusted map and its original pose
timestamp. After a gap longer than two capture seconds, the worker uses encoder
odometry to seed ICP against the last trusted scan. Recovery requires at least
two-thirds inlier overlap within the usual ICP correction limits. Failed
matches leave the graph and capture timestamp intact for the next scan.

RTAB-Map searches for spatial closures within 10 m and checks up to three
neighbor paths per keyframe. Graph depth does not exclude an older nearby
location. The one-to-many LiDAR branch considers the nearest candidate and up
to two neighbors on each side before path filtering. The graph weights merged
constraints with covariance factor 10 and retains the optimizer's consistency
check. The worker has no global relocalizer for a robot moved outside local
tracking support.

The estimator uses LiDAR, encoders and calibrated gyro heading. Acceleration
and magnetic samples are collected but do not constrain the planar estimate.
Depth capture, autonomous exploration and persistent map save/load are separate work. Saved
simulation scenarios configure a new run; they do not save a SLAM graph.

The native Gazebo/runtime and backend integration tests exercise real RTAB-Map
output, movement, pause, reset, reconnect and rejection of injected maps. SLAM
browser tests use mocked telemetry to cover drawing, status, freshness and
run/source changes; existing robot browser checks use real Gazebo measurements.
Final #73 acceptance still requires the Gazebo-enabled build, integration runs
and a real browser demonstration. Mocked rendering checks do not establish those
results. Simulator truth may measure test error, never supply estimator input.
See the [WBH floor benchmark](../deployment/benchmarks/2026-11-23-slam-floor/README.md)
for full-floor accuracy and simulator timing. Onboard performance
and thermal behavior still need direct measurement.

See the [selection decision](../decisions/slam-selection.md) for alternatives
and [LiDAR timing](lidar-driver.md#measurement-time-contract) for capture limits.
