# Drive runtime

The browser sends body velocity commands to FastAPI over `/ws/control`. FastAPI
forwards them to `robot_runtime`, the C++ application in `pi/`. The runtime owns
controller sessions, command validation, kinematics, speed and acceleration
limits, braking and the host-time watchdog. It sends three wheel setpoints to
its selected hardware adapter and publishes the adapter's measured feedback.

```text
Browser → WebSocket → FastAPI → runtime TCP listener → drive controller
                                                    ↓
                                           Hardware interface
                                           ├─ Gazebo joints and sensors
                                           └─ ESP32 UART adapter
```

Gazebo implements wheel actuation and measurements, including physics, contacts
and LiDAR. It does not have a separate control listener, movement policy or robot
profile. Physical mode uses the same application and protocol. Its
[ESP32 UART adapter](../firmware/esp32_bridge.md) sends pulse-rate commands and
publishes measured AS5600 encoder odometry. Missing or stale feedback makes the
adapter unavailable and stops movement; it never invents a measured pose.

## Build and select hardware

After [installing Gazebo and RTAB-Map](../simulator.md#build-and-smoke-test),
build the Pi application with Gazebo support from the repository root:

```sh
cmake -S simulator -B simulator/build -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build simulator/build -j 2
./simulator/build/robot_runtime --hardware gazebo --profile config/robot.json
```

The `simulator/` CMake entry point enables the optional adapter and builds the
actual `pi/src/main.cpp` application. It also runs the Pi sensor/collector tests.
A physical-only build needs no Gazebo SDK, but still requires the
[standalone RTAB-Map prerequisite](./index.md#build-and-run):

```sh
cmake -S pi -B pi/build/release -G Ninja -DCMAKE_BUILD_TYPE=Release
cmake --build pi/build/release -j 2
./pi/build/release/robot_runtime --hardware esp32 --profile config/robot.json
```

Both modes listen on `127.0.0.1:8766` by default. `--bind` and `--port` select
another private endpoint. A build without Gazebo rejects `--hardware gazebo`.
The existing serial scanner diagnostic remains `robot_runtime lidar --help`.
The physical runtime acquires LiDAR when the robot profile contains `lidar`;
its sensor manager and normal backend connection own scan delivery. See the
[LiDAR setup](lidar-driver.md#run-and-select-modes) for UART/PWM configuration.
The website's **Mapping** switch controls RTAB-Map live without stopping sensors
or drive control. `--mapping on|off` sets its startup state (default `on`).
**Reset SLAM** clears the current map on either physical or simulated hardware.
It preserves mapping on/off, the robot run, sensor sessions and drive control.

`config/robot.json` is the complete startup robot profile. C++ validates it
before opening the listener or constructing hardware. It supplies CAD body
bounds, wheel geometry, polarity and limits. Changes require a process restart;
a simulated world Reset preserves the loaded profile. See the
[profile reference](../simulator.md#configure-the-robot-36) for units and ranges.

## Adapter contract

`pi/include/runtime/hardware.hpp` defines wheel I/O, a measurement clock, sensor
registration and coherent measured feedback. Gazebo returns its pose, body
velocity, wheel velocities and simulation timestamp from one physics snapshot.
An adapter supplies measured data; the drive controller never substitutes its
kinematic integration for a physical pose. The three simulated AS5600s feed the
[shared encoder odometry core](odometry.md) independently of that ground truth.

Pause, resume, reset, world start and environment selection are optional
`SimulationControl` operations. See [Simulation environments](../simulator-environments.md)
for catalog loading and starting-footprint validation.
They are rejected for physical hardware. Sensor sessions and reset draining stay
in the shared runtime so old captures and commands cannot leak into a new run.

The [ESP32 UART adapter](../firmware/esp32_bridge.md) receives wheel rates in rad/s,
applies the configured pulse conversion and publishes measured encoder odometry.
The ESP32 stops on stale commands or encoder feedback independently of the Pi.
Travel distance, wheel polarity and stopping behaviour still require physical
calibration; raised-wheel tests do not validate floor travel.

## Backend and telemetry

Both `SimulatorSource` and `RobotSource` use one `RuntimeSource` implementation.
The simulator uses `SIMULATOR_HOST`/`SIMULATOR_PORT`. The robot normally initiates
an authenticated outbound connection to the deployed backend; setting
`ROBOT_RUNTIME_HOST`/`ROBOT_RUNTIME_PORT` retains private TCP access for local
development. The handshake must report
`gazebo` for simulator selection and `esp32` for physical selection. A mismatch
is rejected, preventing simulated measurements from masquerading as hardware.

The private version 2 TCP protocol carries `runtime.hello`, `runtime.ready`,
`runtime.lifecycle`, `runtime.state` and result acknowledgements. Lifecycle
messages include the hardware kind, availability and error, a run ID and optional
simulation status. Physical-unavailable mode keeps reporting its condition but
publishes no invented pose or motion. Configured physical sensors can still
deliver measured scans while wheel transport is unavailable. Both modes
negotiate the same drive limits. Lifecycle packets include `mappingEnabled`,
and `mapping.set` requests contain a boolean `enabled` field.
`mapping.reset` has no arguments beyond the version, request ID and type. Its
confirmed result supplies the map's `runId`, sensor `sessionId` and new
`generation`. The backend exposes it as `{ "type": "mapping.reset" }` on
`/ws/telemetry`, with `mapping.reset.accepted` or `mapping.reset.rejected` replies.
An accepted reset retires the previous cached grid; newer snapshots are preserved.
The backend exposes read-only geometry as `robot.model` and `/api/robot/model`.

### Direct production connection

Set these environment variables on the Pi's normal `robo-twin.service`:

```ini
Environment=ROBO_TWIN_BACKEND_URL=https://columbot.reinout.dance
Environment=ROBO_TWIN_BACKEND_ID=columbot
Environment=ROBO_TWIN_BACKEND_KEY_FILE=/home/columbot/.config/robo-twin/backend-key.pem
```

The existing Ed25519 key stays on the Pi with owner-only permissions. Its public
key is registered in `apps/backend/app/robot_uplink.py` and shipped with the backend
image. New robot identities require registering their public key, never their
private key. Systemd `LoadCredential` can also supply the key; point
`ROBO_TWIN_BACKEND_KEY_FILE` to the resulting credential file.

The same C++ runtime process opens a verified TLS WebSocket on port 443 and
reconnects after outages. Its bounded network queues preserve acquisition and
control-loop responsiveness. Telemetry and commands use the existing runtime
protocol in both directions. No laptop relay, separate uploader, production secret
configuration, or publicly exposed Pi control listener is required.

The backend automatically selects a ready authenticated robot unless a browser
has explicitly selected a source during that backend session. Mapping changes
are acknowledged by the Pi. Wheel availability still depends on the actual ESP32
transport; a live LiDAR connection does not fabricate encoder data or drive readiness.

Device connections send `Authorization: Robot <id>:<unix-seconds>:<nonce>:<signature>`.
The signature is base64 Ed25519 over the UTF-8 bytes
`robo-twin-runtime-v1\n<id>\n<unix-seconds>\n<nonce>` with no trailing newline. The
nonce is 16 random bytes encoded as 32 lowercase hexadecimal characters. The
receiver checks a 60-second clock window and rejects replayed nonces. Other
device endpoints use a distinct fixed purpose string and the same
`app.state.robot_uplink.authenticate(authorization, purpose=...)` instance to
share public keys and replay protection.

### Switch backends over SSH without restarting

Run this on the Pi, as the user running `robo-twin.service`:

```sh
python3 tools/robot-backend.py https://columbot.reinout.dance
python3 tools/robot-backend.py http://100.97.179.23:8001
```

The script verifies `/api/health` before saving or selecting an address. It
accepts a domain/IP, optional port and optional base path. Domains default to
HTTPS; IPs and localhost default to HTTP. Public backends require HTTPS with
a valid certificate. Plain HTTP is limited to private/loopback/Tailscale
addresses and is intended for the local prototype. Use a trusted network for it.

Running without an address opens the saved-backend menu:

```text
1. [x] https://columbot.reinout.dance
2. [ ] http://100.97.179.23:8001
3. [ ] https://another.example/robot
4. [ ] Add a new domain/IP
q. Quit without changes
```

Choices are stored as the same `[x] URL` / `[ ] URL` lines in
`~/.config/robo-twin/backends.txt` (or under `XDG_CONFIG_HOME`). The file survives
reboots. A failed verification leaves the list and active connection unchanged.
`--file PATH` selects another settings file; set the running service's
`ROBO_TWIN_BACKEND_PROFILES_FILE` to that same path.

The normal physical runtime checks this file once a second. Switching closes
the old control connection, releases its controller and connects to the new
backend, retaining the current run and sensor/mapping state. The operator must
enable control again. A malformed file leaves the previous connection active.
`ROBO_TWIN_BACKEND_URL` remains the startup fallback when no profiles file exists.
The robot ID/private key stay in their existing service settings; a selected
backend must trust that robot's public key. The health check verifies service
compatibility and reachability, not robot-key registration.

The ESP32 UART motor link does not change when switching website domains.

## Verification

The native and browser acceptance tests run the actual Pi executable with the
Gazebo adapter, real FastAPI and the production SPA. They cover motion, limits,
collisions, LiDAR, pause/reset, braking, controller ownership and stale commands.
Both CAD-sized and wider startup profiles run through that same path. Backend
acceptance tests also start the same binary in ESP32 mode and require unavailable
status, no fabricated measurements, rejected drive/world commands and rejection
of an incorrectly selected adapter. See [E2E setup](../simulator.md#end-to-end-acceptance-tests).
