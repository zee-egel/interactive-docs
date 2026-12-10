# Encoder-derived odometry (#40)

Three AS5600 angle readings feed the same portable C++ odometry core that the
ESP32 firmware can use. Gazebo supplies measured wheel-joint angles; the core
does not receive commands, chassis velocity or a world pose.

```text
Gazebo wheel-joint positions                 ESP32 AS5600 I2C acquisition (future)
           ↓                                               ↓
12-bit AS5600 readings                       three raw angles + capture time
           └─────────────── EncoderOdometry ────────────────┘
                                   ↓
                     pose in odom + body velocity
                                   ↓
             sensor manager → collector → robot runtime
                                   ↓
                     backend → robot.odometry
```

`embedded/firmware/components/robot_chassis/include/robot_chassis/odometry.hpp`
is header-only C++17, with no allocation, exceptions, RTTI, ESP-IDF, Gazebo or OS
dependency. `robot_chassis` exports it to ESP-IDF consumers. Actual I2C
acquisition, the UART transport, firmware motor loops and hardware validation
remain platform work; this story supplies their reusable estimator.

## Measurements and calculation

The AS5600 exposes a 12-bit single-turn RAW ANGLE value: 0–4095 represents one
revolution. The simulator emulates that representation from each physical
joint's angle. See the manufacturer's [AS5600 datasheet, register description](https://www.mouser.com/datasheet/3/5912/1/AS5600_DS000365_5_00.pdf).

The simulated acquisition period is **10 ms of simulation time (100 Hz)**.
Angles are rounded to the nearest count and wrapped into the single-turn range.
Gazebo joints use chassis axes, so the adapter first applies channel polarity
to emulate raw sensor angles, just as it does for wheel-speed feedback. The
core then applies that calibration to recover chassis-aligned wheel movement.
The default [seeded sensor disturbances](../simulator-disturbances.md) add angle
noise and missing readings before this same core receives them. Uncheck
**Sensor noise** in Scenario setup for ideal acquisition. Electrical behavior,
angle-dependent magnetic errors and internal filter
delay are not modeled.

For every capture, the core:

1. Unwraps each change into the shortest signed count difference, including
   forward and reverse crossings between 4095 and 0.
2. Applies the startup profile's channel polarity, wheel radii and three-wheel
   mecanum geometry to get body displacement.
3. Integrates simultaneous translation and rotation with the SE(2) exponential.
4. Divides the measured displacement by the capture interval to obtain velocity.

The first complete reading establishes an absolute-angle baseline and a zero
relative pose. Stationary captures remain valid and report zero velocity.
Quantization remains present with noise disabled. Wheel spin can advance the
estimate while a collision prevents the body from moving; that is expected
encoder odometry, not a simulator pose error.

## Frames, time and validity

The pose uses `odom`: a run-relative `(0, 0, 0)` origin, +X forward, +Y left,
and heading counterclockwise in radians. Positions use metres. Velocity uses
`base_link` body axes, in m/s and rad/s. Heading is normalized to `[-π, π]`.

`robot.odometry` is a version 1 telemetry event. Its data includes:

| Field | Meaning |
| --- | --- |
| `sensorId` | `wheel-odometry`. |
| `runId`, `sessionId` | Run and shared sensor-session identity. |
| `clock` | `simulation` here; the contract also permits `monotonic`. |
| `startNs` | Capture time, as an unsigned decimal nanosecond string. |
| `intervalNs` | Interval used for velocity; zero for the initial baseline. |
| `pose`, `velocity` | Encoder-derived estimate, or `null` when unavailable. |
| `valid`, `reason` | Whether movement remains observable; an error explains missing data. |
| `encoderAngles` | Three raw 12-bit diagnostic readings, with `null` for a missing or invalid reading. |
| `worldOrigin` | Starting-pose transform for display only; never an estimator input. |

The collector retains acquisition order and original capture times. LiDAR's
rotation boundary can delay delivery into batches; gateway receipt time is not
measurement time. Cached replay keeps the original capture time and adds
`ageMs`. The runtime deduplicates cached and collected captures by run, session
and sequence.

A missing/invalid angle publishes unavailable pose/velocity. A subsequent complete
absolute reading can recover the measured displacement over the whole interval
if the wheel-speed bound still makes its wrap unique. No movement is extrapolated.
An interval that could hide half a revolution, a missing initial baseline, or a
change beyond that bound invalidates the estimate until reset. The bound allows
two counts for quantization. Repeated or older timestamps are ignored.

## Pause, reset and display

Pause retains any encoder capture due on the final physics tick, then freezes
acquisition time. Its last capture is held; wall-clock pause time does not enter
the velocity calculation on resume. Reset stops and drains the
old sensor session before restarting the simulation clock. The new session
publishes a zero pose/velocity at time zero while awaiting Start Simulation if
all three baseline angles are available. Injected baseline dropouts leave it
unavailable, following the same estimator rules as any other missing baseline.
Applying a new starting world pose likewise starts a fresh run/session and waits
for Start. The estimate remains relative to that new run's configured origin.

The viewer retains the solid robot and its trajectory as Gazebo ground truth.
A dashed marker shows the encoder estimate after applying `worldOrigin` once.
Expand **Encoder odometry** for its relative pose, body velocity, raw angles and
capture time. Invalid/stale readings are identified; historical LiDAR or a locally
paused display does not mix in a live estimate. Firmware/SLAM consumers should
use the odom-frame values, not the viewer's world transform.

The private raw TCP telemetry listener rejects `robot.odometry`; this event must
arrive through the selected robot runtime, with its current run ID.

## Verify

Run the normal native, backend and browser acceptance commands in
[Simulator setup](../simulator.md#end-to-end-acceptance-tests). They use real
Gazebo joints and the shared runtime with both default and alternate profiles.
Browser checks cover straight, lateral, rotating and combined movement, stationary
readings, raw-angle wraparound, pause/resume, reset and replay. A blocked-wheel
test requires encoder travel to diverge from the body's physical position.

`encoder_odometry_test` additionally checks count wrapping, polarity, analytical
motion trajectories, missing readings, ambiguous intervals and reset. It compiles
the portable header as C++17 with exceptions and RTTI disabled. These checks do
not establish the physical robot's odometry accuracy: wheel calibration, roller
slip, sensor mounting and hardware timing still need measurement.
