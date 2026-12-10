# Application architecture

## Robot runtime and hardware adapters

Browser commands always pass through the same C++ application in `pi/`:

```mermaid
flowchart LR
    F[Browser] -->|WebSocket| B[FastAPI]
    B -->|Runtime TCP protocol| R[C++ robot runtime]
    R --> D[Drive controller: leases, limits and kinematics]
    D --> H[Hardware interface]
    H --> G[Gazebo wheel joints and sensors]
    H --> E[ESP32 UART adapter]
    E --> M[Motor drivers and motors]
```

`pi/src/main.cpp` selects `--hardware gazebo` or `--hardware esp32`.
In `pi/src/runtime/`, `server.cpp` runs the main loop, `server_transport.cpp` handles sockets,
`server_commands.cpp` dispatches commands, `server_telemetry.cpp` publishes state and
`measurements.cpp` feeds sensor data to SLAM, recording and live clients.
`pi/src/drive/` owns profiles, command validation, actuator ramps and watchdogs.
The Gazebo adapter in `simulator/` supplies measured pose, body velocity, wheel
feedback and LiDAR. It has no separate driving application or command listener.
The adapter also extracts immutable world collision/sensor metadata from the same
loaded SDF. The runtime publishes it as `simulation.scene`; the backend validates
and relays it for the simulator viewer. Actual chassis contact IDs accompany the
physics lifecycle snapshot. See [Simulator view](../simulator-view.md).
The native environment catalog composes room geometry with one shared robot and
sensor template. Selection validates the starting footprint before draining the
old run and replacing Gazebo; the gateway forwards IDs, never file paths or room
coordinates. See [Simulation environments](../simulator-environments.md).
Its pause/reset methods are an optional environment capability.

Three simulated AS5600s read physical joint angles into the portable firmware
[odometry core](../pi/odometry.md). Their typed captures pass through the same
sensor manager/collector and become `robot.odometry` events. Ground-truth pose
remains a separate display stream; commands and chassis pose are not estimator inputs.

Simulator-only noise, bias and dropouts are applied at the acquisition boundary,
before the same sensor manager and estimator receive the readings.
`config/simulation.json` supplies immutable settings and a seed. Draws are indexed
by sensor capture time; ideal measurements remain inside the adapter for verification. The backend and
browser consume the existing missing-reading contract. See
[Sensor disturbances](../simulator-disturbances.md) for the model and its limits.

`config/robot.json` supplies CAD body dimensions and motion limits once at
startup. The backend relays resolved native geometry through `robot.model`, and
the viewer draws those positions. Portable mecanum math remains available to
firmware in `embedded/firmware/components/robot_chassis`.

The tested physical adapter sends wheel setpoints to the ESP32 over binary UART
and receives measured encoder feedback. The ESP32 generates STEP/DIR output and
enforces local command/encoder watchdogs independently of browser/network timing.
The Pi derives odometry from measured angles. The robot can drive, but low motor
torque limits floor movement. See the [Sprint 3 SAD and its implementation
evidence](system-diagram.md#implementation-evidence-and-revision-scope) for the
tested physical revision; the older adapter on `main` does not represent that
installed implementation. [Gazebo](../simulator.md) remains the simulation adapter.

## Context

Robo-Twin must display a robot's position, 2D LiDAR scans, camera output, and
3D mapping results in a browser. Development must be possible without the
physical robot, and replacing simulated input with real input must not require
frontend changes.

The application includes live LiDAR, an estimated 2D SLAM map, browser keyboard
control, an Astra colour/depth preview and LAS/MCAP inspection. Calibrated RGB-D
mapping and autonomous navigation remain planned. UART drive/encoder integration
and Pi-to-ESP32 application updates work. The installed robot uses the old NEMA17
motors, TMC2209 drivers and bench power. Its fitted emergency stop is not functional,
and cliff detection is not operational. Raw MCAP recording preserves LiDAR, encoders and IMU through
connection outages; completed maps have a separate persistent archive.

## System overview

The frontend communicates only with FastAPI. Both backend source selections use
`RuntimeSource` to validate and relay the same robot-runtime protocol. Simulator
selection expects the Gazebo adapter; physical selection expects ESP32, so a
misconfigured endpoint cannot silently present simulated data as real hardware.

## Repository structure

The project uses one repository because its applications and shared protocol
must change together.

```text
apps/
  web/                 React web application
  backend/             FastAPI API, WebSockets, schemas, source adapters
config/                Startup robot profile and simulator sensor settings
simulator/             Gazebo hardware adapter and SDF environment catalog
pi/                    Shared C++ robot runtime, drive control and sensor drivers
embedded/firmware/     ESP-IDF bootstrap and portable mecanum kinematics
docker/                Production Compose configuration
docs/                  Public documentation
```

The web application and backend are independently runnable and deployable.
The Sprint 3 deployment places web, backend and simulator on AMD64 RoboForge;
the robot Pi runs the ARM64 onboard runtime and separate Astra preview service.
The production Compose definition includes Caddy, Cloudflare Tunnel and
What’s Up Docker (WUD). Server-image CI now builds AMD64 images; the Pi retains its ARM64 runtime build.
The service named `simulator` runs the common `robot_runtime` application
built with Gazebo support. Physical builds omit that SDK. Both use the same
entry point and drive/control code; ESP32 firmware is a separate build.
Backend adapters live in `apps/backend/app/sources.py` and public schemas in
`apps/backend/app/protocol.py`.

## Frontend

The frontend uses React with TypeScript and React Router's Vite integration.
`apps/web/react-router.config.ts` disables server-side rendering for the SPA.

- Vite provides a small and fast SPA development setup.
- React Router defines routes and generates their TypeScript types.
- TypeScript makes the streaming protocol explicit at the browser boundary.
- Three.js through React Three Fiber is the proposed renderer for point clouds
  and other 3D results. Simpler 2D views can use Canvas or SVG.

The current pages provide keyboard control, status, movement/LiDAR, live 2D SLAM,
Astra preview and Maps inspection. LAS parsing and the experimental point/line
processing run in a bundled browser Web Worker. MCAP inspection uses a bounded
backend preview endpoint. See [Maps](../application/las-maps.md).

## Backend

The backend uses **FastAPI**. Python fits the robotics and computer-vision
ecosystem, while FastAPI provides validation, REST endpoints, and WebSockets in
one service.

The backend is responsible for:

- receiving data from the selected source;
- validating and normalizing sensor messages;
- maintaining the latest robot state;
- broadcasting live updates to connected browsers;
- exposing health, status, and source configuration over REST;
- durably accepting authenticated immutable recording segments into files and a
  SQLite index, independently of live telemetry;
- accepting authenticated outbound robot-runtime and Astra publishers;
- storing completed maps/LAS exports separately from raw recordings.

The WebSocket server is part of the backend rather than a separate service.
Splitting it out would add deployment and synchronization complexity without a
current scaling need.

The backend implements these endpoints:

```text
GET  /api/health        Service health
GET  /api/status        Robot and active-source status
GET  /api/config        Public runtime configuration
GET  /api/robot/model  Read-only native geometry and run ID
WS   /ws/telemetry      Live state and mapping data
WS   /ws/control        Keyboard and gamepad velocity commands
WS   /ws/robot-runtime  Authenticated physical-runtime publisher
WS   /ws/depthcamera    Camera publisher/viewer stream
```

Endpoint details live in the [API and WebSocket contract](../application/api.md)
and [recording guide](../pi/recordings.md).
The raw TCP telemetry listener starts with the backend. Its initial design is
described in the [TCP-server design](../tcp-server-design.md).

## Data sources

Both source names use one runtime transport implementation:

```text
SimulatorSource -> RuntimeSource -> robot_runtime --hardware gazebo
RobotSource     -> RuntimeSource -> robot_runtime --hardware esp32
```

`DATA_SOURCE=simulator` or `DATA_SOURCE=robot` selects the initial endpoint.
`SIMULATOR_HOST`/`SIMULATOR_PORT` locate the Gazebo-backed runtime;
`ROBOT_RUNTIME_HOST`/`ROBOT_RUNTIME_PORT` optionally locate a private physical
runtime on TCP port 8766. Normally the physical runtime initiates a verified WSS
connection to `/ws/robot-runtime` using its Ed25519 device identity; `RobotSource`
consumes the same protocol over that connection. Browser source selection releases
the old controller and requires explicit enable again. Runtime-link status is
reported separately from wheel availability. See the
[Sprint 3 SAD](system-diagram.md) for the deployment and integration boundaries.

## Onboard robot architecture

The Raspberry Pi 5 runs the common C++ runtime on Linux/CMake. It handles command
ownership, host-side limits and wheel setpoints, sensor collection and telemetry.
LiDAR diagnostic mode remains `robot_runtime lidar ...`. RTAB-Map's standalone
C++ core processes collected LiDAR, encoder odometry and calibrated MPU gyro
heading for live 2D SLAM. Physical LiDAR and MPU-9255 acquisition are registered
with the sensor manager. The selected microcontroller
board is the ESP32-C3 SuperMini, and the Pi runs Raspberry Pi OS Lite (64-bit).

The tested ESP-IDF drivetrain firmware acquires AS5600 angles through an I2C
multiplexer, generates TMC2209 STEP/DIR output and applies local command/encoder
watchdogs. Its UART feedback carries actual angle captures and acknowledgement
state; the Pi computes wheel velocity and odometry. The MCU timing and watchdogs
do not rely on network command timing. They do not make the nonfunctional
physical emergency-stop button or cliff detection operational.

The Pi's firmware updater uses the existing UART to write the ESP32's inactive
application slot, verify the image, reboot and confirm the expected program.
It suspends/restores the normal runtime and supports rollback. See the
[tested update guide](https://gitlab.fdmci.hva.nl/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/-/blob/ab6c3add/docs/firmware/uart-updates.md).
This physical implementation is retained on the tested firmware branch;
the older default-branch stub is recorded as a revision difference in the SAD.

`pi/depthcamera.py` runs separately under systemd with the legacy OpenNI2 driver.
It publishes a colour/depth JPEG preview and camera status through its own
authenticated WSS connection. These images do not enter the C++ collector,
raw recording or RTAB-Map. See [Astra preview](../pi/depthcamera.md).

### Measurement sessions on the Pi

The [clock module](../pi/clock.md) provides Linux `CLOCK_MONOTONIC` nanoseconds and
session markers. The sensor manager starts the session before enabling the
selected sensors and ends it after joining them and draining their callbacks.
Reconnects keep the same session and clock origin.

```mermaid
flowchart LR
    M[Sensor manager] -->|session and lifecycle| D[Sensor adapters and drivers]
    D -->|frames, progress, availability| C[Collector]
    C -->|copied sealed batches| P[Processor]
```

The collector stores complete typed frames in a shared, dynamically allocated
32 MiB queue budget. Each source has its own queue mutex. Collection copies
payloads outside queue locks using one separately bounded snapshot. It drops
the oldest queued frames on overflow and reports losses.
One consumer receives independent copies ordered by frame start time. Per-source
progress boundaries let the collector seal ranges across batches. A failed or
stalled source stops holding back the others; recovery cannot move the seal
backward. The drive service forwards collected LiDAR rotations to the backend.
The separate `lidar` diagnostic prints a summary every second.

The decisions, API, ownership rules, loss policy, and shutdown sequence are in
[Sensor collection](../pi/collector.md). [LiDAR timing](../pi/lidar-driver.md#measurement-time-contract)
defines the rotation payload and its estimated capture interval.

### SLAM integration

The RTAB-Map worker consumes typed LiDAR and encoder frames, plus bracketed,
calibrated gyro samples when available, independently of the chosen hardware
adapter. The collector orders frame starts; the mapper
retains bounded motion history to cover each rotation, applies the installed
LiDAR mounting calibration and estimates ray timing across its capture interval.
Missing measurements produce waiting or degraded output. Simulator world poses
and scene geometry are not inputs. The drive loop remains separate from map
optimization. See [Live 2D SLAM](../pi/slam.md) for frames and timing limits.

The tested encoder path maps ESP32 capture times into the Pi measurement domain;
offset/drift accuracy still needs qualification. A future calibrated RGB-D path
needs an explicit camera clock mapping. Host receipt time remains receipt time
when no capture mapping exists. Suspend handling is also pending: `CLOCK_MONOTONIC`
excludes suspend time, and an interrupted measurement should start a new session
after resume. The current runtime does not detect suspend.

Gazebo simulates wheel movement, collisions and a default LiDAR. Story #33 exposes
physical pose/motion and simulation lifecycle through the existing app. LiDAR
measurements feed the shared Pi collector (#39) and live SLAM (#73).
[Raw recording](../pi/recordings.md) attaches to the collector consumer before
processing, using a bounded worker queue, compressed disk spool and independent
upload worker. ROS and ROS 2 middleware are not used.

## Streaming protocol

The robot runtime produces measurements and lifecycle events. The gateway validates
them and publishes them to browser clients. The [API contract](../application/api.md#websocket)
lists the events, their fields and example messages.

Coordinates use metres and angles use radians. Every spatial message names its
coordinate frame, and every message includes a source timestamp and monotonic
sequence number.

The browser API uses Unix milliseconds in `timestamp`, separately from measurement
time. LiDAR, odometry and SLAM events preserve capture nanoseconds as decimal
strings across JSON; SLAM uses the original measurement clock. The runtime stamps
the outer envelope with Unix time at publication. Dividing a monotonic value by
1,000,000 does not produce Unix time. Physical device clocks still need explicit
mapping into the Pi measurement domain when those adapters are integrated.

Camera and point-cloud schemas pair a JSON metadata event with the immediately
following binary WebSocket frame. The backend supports this pairing, but no
current runtime source emits these payloads. The separate Astra preview uses
`/ws/depthcamera`, rather than `camera.frame`. JPEG/PNG previews and little-endian
`float32` XYZ point chunks are provisional encodings in the API contract.

## Runtime behaviour

- On connection, the backend sends the latest known state before live updates.
- Telemetry clients should reconnect after an interrupted WebSocket connection;
  the monitoring UI reconnects automatically. The keyboard control page asks the user
  to enable control again after disconnection.
- High-frequency data uses bounded queues. Stale frames are dropped rather
  than allowing latency and memory use to grow without limit.
- The backend validates source messages before broadcasting them.
- REST and WebSocket messages use the same protocol version.

## Deferred decisions

The first version deliberately excludes:

- raw-session SLAM replay and resumable pose-graph storage;
- an object store;
- browser authentication and authorization;
- a message broker;
- a separate WebSocket service;
- horizontal scaling.

These should be added only when product requirements or measured load require
them. Completed occupancy maps and LAS exports already use `map_archive` with
a SQLite catalog, separately from the immutable raw MCAP archive. Browser MCAP
inspection does not rerun SLAM. See the [API contract](../application/api.md#completed-maps).

## Manual control

The homepage Manual drive widget and manual drive page send keyboard or gamepad
velocity commands to `/ws/control` in the
existing backend. The selected source receives them through asynchronous `enable`, `command` and `stop` methods.
See [Manual keyboard and gamepad control](../application/manual-control.md) for the contract, stop behaviour,
and remaining physical integration requirements.
