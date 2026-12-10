# Control and telemetry walkthrough

Robo-Twin has one dashboard, one FastAPI gateway and one C++ robot runtime.
Selecting **Simulator** or **Columbot** changes which runtime supplies the data.
Both use the same command and telemetry protocol.

```mermaid
flowchart LR
    UI[Browser dashboard] <-->|WebSockets and HTTP| API[FastAPI]
    API <-->|Private TCP| SIM[Runtime with Gazebo]
    PI[Runtime on the Pi] <-->|Outbound authenticated WebSocket| API
    PI <-->|Binary UART| MCU[ESP32 drivetrain]
    CAM[Astra preview service] -->|Colour and depth preview| API
```

## Follow a drive command

1. The manual controls send an enable request and velocity commands to FastAPI on `/ws/control`. The gateway routes them to the selected runtime. Changing sources releases the drive session.
2. The C++ server in `pi/src/runtime/server_commands.cpp` accepts the session. Code in `pi/src/drive/` applies the limits from `config/robot.json`, computes three wheel setpoints and stops driving when the command lease expires.
3. In Gazebo, wheel joints act on the simulated chassis. On the Pi, the UART adapter sends pulse rates to the ESP32 and receives AS5600 encoder readings. The firmware also enforces its own watchdog. A connected Pi can send LiDAR while wheel feedback is unavailable.
4. The gateway publishes measured motion and odometry over `/ws/telemetry`. Gazebo also reports a world pose and contacts, which the dashboard can display alongside the estimate.

See [drive runtime](../pi/drive-runtime.md) for the session and hardware behaviour,
[manual controls](../application/manual-control.md) for the operator workflow,
and the [API contract](../application/api.md) for message fields.

## Measurement sessions on the Pi

The sensor manager opens a session and timestamps captures against a monotonic
clock. The collector orders LiDAR, encoder and IMU frames by measurement time,
bounds their memory use and reports losses. RTAB-Map consumes measured scans
and wheel odometry, with calibrated gyro input when available. Simulator world
poses and known room geometry stay outside that estimate. The Astra service
uses a separate camera connection for preview.

The [collector guide](../pi/collector.md) explains ordering, gaps and shutdown.
The [SLAM guide](../pi/slam.md) covers coordinate frames, calibration, map limits
and reset behaviour. The [camera guide](../pi/depthcamera.md) covers its service.

## What gets saved

In the local Compose stack, the simulator queues uploads in `recording_spool`.
The backend stores recordings in `recording_archive` and uses its `maps/`
subdirectory for LAS files and the completed-map catalog by default.

| Data | Writer and reader |
| --- | --- |
| Raw sensor measurements | The runtime spools compressed MCAP segments locally and uploads them to the recording archive. Its SQLite index supports retrieval after reconnects. See [recording recovery](../pi/recordings.md). |
| Map snapshots for the dashboard | The backend captures live SLAM grids as LAS checkpoints. The Maps page reads them from `/api/maps` and can also open local LAS or MCAP files. See [viewer and playback](../application/las-maps.md). |
| Completed map events | The authenticated `/api/map-catalog` accepts complete grids in a separate SQLite catalog. The Pi uploader for this endpoint is still pending. See [catalog storage and retrieval](../application/api.md#completed-maps). |

## Where the code runs

| Location | Code | Responsibility |
| --- | --- | --- |
| Browser | `apps/web/app/` | Display telemetry, send controls, render maps and run LAS analysis in a worker. |
| RoboForge server or development laptop | `apps/backend/app/`, `simulator/` | Serve the API and archives, select the active source and run the Gazebo hardware adapter. |
| Raspberry Pi 5 | `pi/src/`, `pi/include/`, `pi/depthcamera.py` | Run the physical drive service, collect measurements, estimate pose and publish the camera preview. |
| ESP32-C3 | `embedded/firmware/drivetrain/drivetrain_controller/` | Generate motor pulses and return measured encoder angles over UART. |

The physical runtime normally opens an authenticated outbound connection to
`/ws/robot-runtime`. The simulator uses a private TCP listener. The gateway
checks the reported hardware kind before accepting a source. For service
addresses, ports and deployment topology, see the [server architecture](deployment-diagram.md).

## Physical robot status

The Sprint 3 tests demonstrated UART drive and encoder feedback. Low motor
torque limited floor movement. The fitted emergency stop and cliff detection
were inoperative on that revision. Consult the [tested hardware revision](system-diagram.md#implementation-evidence-and-revision-scope),
[motor measurements](../hardware/motor-testing/README.md) and [tuning checklist](../hardware/tuning-checklist.md)
before running a physical drive test. The [simulator](../simulator.md) exercises
the same control and mapping code without moving the physical chassis.
