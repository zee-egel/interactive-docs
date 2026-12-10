# LiDAR driver

The robot uses a Slamtec RPLIDAR A2M8 at 115200 bps, according to
[Slamtec's A2 specifications](https://www.slamtec.com/en/lidar/a2spec).
The C++ `lidar_driver` library wraps the
[Slamtec RPLIDAR SDK](https://github.com/Slamtec/rplidar_sdk).
`SdkDevice` owns the SDK driver and serial channel. `Service` owns acquisition
and reconnects. The internal `CallbackDispatcher` owns bounded callback delivery.

The SDK copy in `pi/lib/rplidar_sdk` starts at upstream revision
`99478e5fb90de3b4a6db0080acacd373f8b36869`. Local changes fix receive-buffer
cleanup and expose rotation sequences, endpoint estimates, and stream progress.
Their maintenance record is `pi/lib/rplidar_sdk/PATCHES.md`.

## Connection and delivery

```mermaid
flowchart LR
    D[Disconnected] -->|retry after 250 ms| C[Connect and check health]
    C -->|start requested mode| S[Scanning]
    C -->|failure| D
    S -->|read failure or repeated timeouts| D
    S -->|complete rotation| Q[Bounded callback queue]
    Q --> H[Subscribers]
```

Each attempt creates a fresh SDK driver and channel, checks device health,
discovers modes, and starts the requested mode. A missing serial path fails the
read. The default startup grace is three seconds; after that, three consecutive
500 ms read timeouts trigger reconnection. Retry delay is 250 ms after cleanup.
SDK connection and shutdown calls have their own timeouts, so this is not a
250 ms guarantee for recovery.

One dispatch thread invokes scan and status callbacks in event order. The
queue holds at most two pending scans and sixteen pending status events by
default, discarding the oldest event of that type on overflow. A disconnection
clears pending scans from the failed stream. Slow callbacks do not block device
reads or reconnects, but can cause queued scans or status transitions to be lost.
`status()` returns the latest state. Subscriber exceptions are isolated.

Register handlers with `add_scan_handler` and `add_status_handler` before
`start()`. Once callback delivery starts, the handler lists remain fixed across
stop/start cycles; later registration throws `std::logic_error`, including from callbacks.
The dispatcher invokes the registered handlers directly, without copying their
lists for each event. State held inside a handler persists across events and
restarts.

Keep callbacks short. Call `start()`, `stop()`, and the destructor from one owner
thread outside callbacks. Normal `stop()` joins acquisition, then drains queued
scans and statuses, including the final stopped status, before returning. No
callbacks remain active afterward.

The sensor manager uses a `LidarSensor` adapter to attach the sensor ID,
coordinate-frame name, and session ID. Frame delivery and progress reach the
[collector](collector.md) together through the same scan callback. A progress
notification cannot overtake an earlier queued scan.

## Run and select modes

Normal operation uses the physical robot runtime:

```sh
./build/release/robot_runtime --hardware esp32 --profile ../config/robot.json
```

The profile's optional `lidar` block selects the serial device, baud, scan mode
and external motor PWM. The installed Pi 5 configuration uses UART2 on
GPIO4/TX and GPIO5/RX (`/dev/ttyAMA2`), with 25 kHz PWM on GPIO18
(`pwmchip0`, channel 2, 35% duty). Enable `uart2-pi5` and
`pwm,pin=18,func=2` overlays before starting the runtime. The process needs
serial and PWM sysfs access. USB adapters can omit `motorPwm`.

The physical adapter registers LiDAR with the normal sensor manager. The SDK
starts motor PWM when a healthy scanner begins acquisition, and turns it off on
disconnect, failed startup and shutdown. The shared runtime forwards collected
scans on its normal port (8766 by default); the backend uses
`ROBOT_RUNTIME_HOST`/`ROBOT_RUNTIME_PORT` with the robot source selected.
There is no separate uploader process or raw TCP ingest connection in this path.

The website's **Mapping** switch in the SLAM panel turns RTAB-Map processing off
and on without stopping LiDAR acquisition or the robot runtime. The last map is
held while mapping is off; queued scans are discarded and new measurements feed
the existing map when mapping resumes. `--mapping off` optionally selects the
startup state. RTAB-Map remains linked and installed in both states.

The `lidar` subcommand below remains a standalone sensor diagnostic.

Install the [Pi dependencies](./index.md#build-and-run), then build from `pi/`:

```sh
cmake --preset release
cmake --build --preset release
```

The Pi runtime always includes the mapper; these commands run the sensor diagnostic.
Use a stable `/dev/serial/by-id/` path so replugging does not change the selected
device. Find it with `ls -l /dev/serial/by-id/`. The runtime account needs serial
port access, typically through the Linux `dialout` group.

```sh
LIDAR_PORT=/dev/serial/by-id/your-device-id
./build/release/robot_runtime lidar --port "$LIDAR_PORT" --list-modes
./build/release/robot_runtime lidar --port "$LIDAR_PORT" --mode Express
./build/release/robot_runtime lidar --port "$LIDAR_PORT" --mode Boost --duration-seconds 10
```

`lidar` selects the scanner diagnostic and is required. `--mode` accepts a
discovered name or numeric ID; `typical` is the default. With no duration or count limit, run until
SIGINT or SIGTERM. `--max-scans 3` limits the placeholder consumer to three
LiDAR frames. Frames captured beyond that diagnostic limit during shutdown are
counted and reported as skipped. `--duration-seconds` limits the running phase;
joining SDK operations can add shutdown time.

The placeholder collects continuously and prints a summary once per second
when scans have arrived, plus any remaining summary at shutdown. Output includes
scan/point counts, latest sequence, mode, start, duration, and a sample angle and
range. Gaps and source status changes go to stderr. A zero sample range is a
valid representation of an unsuccessful distance measurement.

## Measurement-time contract

The driver emits one `robot::lidar::Scan` per complete rotation:

| Field | Meaning |
| --- | --- |
| `sequence` | Public rotation counter for this service run, including detected losses. |
| `start_ns` | SDK estimate for the first included point, in Pi `CLOCK_MONOTONIC` nanoseconds. |
| `duration_ns` | Last included point's estimated time minus the first point's estimated time. |
| `closed_before_ns` | Start estimate of the next rotation, observed when this rotation completed. |
| `mode` | Active SDK scan mode name. |
| `points` | Polar samples in acquisition order, including zero ranges. |

Each `Point` has `angle_rad`, `range_m`, and `quality` (0 through 63). Quality is
an SDK score, not calibrated signal strength. A zero range means no valid
distance was reported. The wrapper does not sort, call `ascendScanData`, invent
angles for invalid ranges, or add Cartesian coordinates. The physical zero angle
relative to the robot still needs calibration.

The adapter publishes `LidarData` through a manager-bound `SensorOutput`. The
output creates `LidarFrame`, an alias for `TypedFrame<LidarData>`, with the common
collector header. Consumers read mode and points through `frame.payload`. All
timestamps retain the unshifted monotonic clock origin. The session registry
supplies relative time only when requested.
The [WebSocket scan schema](../application/api.md#lidar-scan) preserves these
points and timing fields. The normal robot runtime forwards physical and Gazebo
scans through the same runtime connection. The standalone diagnostic prints local
summaries and does not forward its scans.

### Endpoint timestamps and progress

`grabScanDataHqWithMetadata` returns points, first-point time, last-point time,
next-rotation start, and sequence under one SDK buffer lock. Linux SDK timestamps
already use `CLOCK_MONOTONIC`; the [clock module](clock.md) checks their conversion:

```text
start_ns         = from_monotonic_us(first_point_us)
end_ns           = from_monotonic_us(last_point_us)
duration_ns      = end_ns - start_ns
closed_before_ns = from_monotonic_us(next_rotation_start_us)
```

The last point belongs to the emitted rotation, including when its range is
zero. The next rotation's first point closes that rotation and supplies stream
progress; it is not part of the preceding rotation's duration. No additional
complete rotation is needed. SDK resets clear timing metadata for discarded
partial rotations.

The wrapper rejects fewer than two points, a saturated 8192-point buffer,
non-increasing endpoint estimates, and a next start that does not follow the
current first point.
The metadata API also rejects an undersized caller buffer instead of silently
truncating the scan. Conversion overflow throws. The collector checks session,
time arithmetic, future endpoints, sequence order, and progress before retention.
Packet timestamp jitter can put a next-start estimate slightly before the
preceding last-point estimate. These overlapping estimated intervals are kept;
progress orders frame starts and does not bound every included point. There are
no mode-specific duration bounds yet.

### Sequence and timing limits

The SDK counts decoded rotation starts before an unread scan can be overwritten.
The service preserves those gaps and continues its public counter across
reconnects. A new service run restarts it, accounting for initial SDK losses.
Collector sequence gaps expose overwritten or dropped rotations when a later
frame arrives. Disconnection/stall reports cover unknown losses, including when
no later frame arrives. Rotations whose start markers never reached the decoder
cannot be counted exactly.

SDK timestamps are capture-time estimates affected by USB buffering, scheduling,
and the SDK delay model. Nanosecond storage does not imply nanosecond accuracy.
The packet contains no individual point timestamps. The [SLAM worker](slam.md#inputs-and-coordinates)
estimates ray times uniformly from endpoints and acquisition order for approximate
motion compensation. Physical validation is still needed for each scan mode.
Express angular corrections can produce locally decreasing angles; corrected ray
angle is not an exact motor-phase clock. Hardware calibration remains pending.

These estimates follow the pinned SDK's
[Linux timer](https://github.com/Slamtec/rplidar_sdk/blob/99478e5fb90de3b4a6db0080acacd373f8b36869/sdk/src/arch/linux/timer.cpp),
[HQ node fields](https://github.com/Slamtec/rplidar_sdk/blob/99478e5fb90de3b4a6db0080acacd373f8b36869/sdk/include/sl_lidar_cmd.h),
[Standard decoder](https://github.com/Slamtec/rplidar_sdk/blob/99478e5fb90de3b4a6db0080acacd373f8b36869/sdk/src/dataunpacker/unpacker/handler_normalnode.cpp),
and [capsule decoders](https://github.com/Slamtec/rplidar_sdk/blob/99478e5fb90de3b4a6db0080acacd373f8b36869/sdk/src/dataunpacker/unpacker/handler_capsules.cpp).

## Verification

From the repository root, after building:

```sh
ctest --test-dir pi/build/release --output-on-failure
```

Tests cover failed opens, disconnects, repeated timeouts, startup grace, callback
queue limits, subscriber exceptions, frozen registration, handler state across
restarts, sequence continuity, SDK buffer cleanup,
timing metadata across overwrite, partial reset, and stream restart, and
conversion with overlapping endpoint estimates.
The sensor-manager test exercises the service, adapter, collector, and reconnects
together using a controlled device.

For allocation and cleanup changes, use AddressSanitizer with leak detection.
Install the Pi dependencies first; this configuration instruments the native targets:

```sh
cmake -S pi -B /tmp/robo-twin-lidar-asan \
  -DCMAKE_BUILD_TYPE=Debug \
  -DCMAKE_CXX_FLAGS="-fsanitize=address -fno-omit-frame-pointer" \
  -DCMAKE_EXE_LINKER_FLAGS=-fsanitize=address
cmake --build /tmp/robo-twin-lidar-asan
ASAN_OPTIONS=detect_leaks=1 ctest --test-dir /tmp/robo-twin-lidar-asan --output-on-failure
```

For hardware checks, discover supported modes and exercise Standard, Express,
and Boost on the A2M8. Check increasing sequences, nonzero duration, expected
mode, and clean exit. A smoke test checks pipeline operation, not capture-time
accuracy under every load or suitability for motion compensation.

For physical recovery, run continuously, unplug USB for at least three seconds,
and reconnect it. Expect an unavailable/stalled report, possibly late frames
during re-entry, followed by resumed summaries in the selected mode. The session
stays active and its public sequence continues. End with Ctrl+C and verify the
process exits after draining callbacks and the final collector batch.
