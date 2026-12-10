# MPU-9255 IMU

The Linux HAL supports MPU-9255 (`WHO_AM_I=0x73`), MPU-9250 (`0x71`) and
MPU-6500 (`0x70`) boards sold as GY-9250/6500. The board tested on
28 October 2026 reports `0x73`.

## Connection and acquisition

Connect SDA1 to GPIO2 (header pin 3), SCL1 to GPIO3 (pin 5), ground to ground,
and power according to the breakout's voltage specification. Pi GPIO uses
3.3 V logic. Enable I2C and give the runtime user access to `/dev/i2c-1`
(usually membership in `i2c`). AD0 low selects `0x68`; high selects `0x69`.
The HAL uses Linux `I2C_RDWR` combined register transactions with repeated start.
A container running the physical runtime needs `--device /dev/i2c-1` and access
permissions for that device.

The driver configures 100 Hz, ±2 g, ±250 °/s, and DLPF setting 2 (92 Hz for both channels on MPU-9255, per the
[manufacturer register map](https://stanford.edu/class/ee267/misc/MPU-9255-Register-Map.pdf)). It verifies range/filter/divider readback.
A coherent 14-byte register burst gives acceleration (m/s²), angular velocity
(rad/s), and temperature (°C). AK8963 initialization reads its factory sensitivity
adjustments and selects 16-bit continuous 100 Hz mode. Magnetic readings are in
µT and are absent when not fresh, overrun, overflowing, or on MPU-6500.
AK8963 `(Y,X,-Z)` is mapped into MPU accelerometer/gyro axes.

`imu::RegisterBus` separates register operations from Linux transport for tests.
`imu::Mpu9255` owns initialization and decoding. `sensors::ImuSensor` polls data
ready, timestamps the receipt midpoint with the shared monotonic clock, publishes
`ImuFrame` as `imu` / `imu_link`, and reconnects after errors or a 250 ms
measurement timeout. Shutdown joins acquisition before releasing the output.
The physical adapter automatically registers this sensor with `SensorManager`.

Timestamps mark receipt. With no interrupt wire or FIFO, polling stalls can lose
samples; sequence gaps are estimated from elapsed time. Reconnection preserves
sequence and session identity.

## Mounting and planar SLAM

Raw collector measurements remain in `imu_link`. The optional robot-profile
`imu` block accepts `bus`, integer `address`, `mountRpy`, `positionM` and `gyroBiasRadS`. The installed profile uses:

```json
"imu": {
  "bus": "/dev/i2c-1",
  "address": 104,
  "mountRpy": [0, 0, -1.5707963267948966],
  "positionM": [0.05, 0, 0],
  "gyroBiasRadS": [-0.03154830157921725, -0.008927673284720486, 0.01849206809805781]
}
```

`mountRpy` is the installed rotation from MPU axes to base axes, using
`Rz(yaw) Ry(pitch) Rx(roll)` in radians. Base X is forward, Y left, Z up.
The confirmed installation has board Y+ forward, X+ right, Z+ up, pins down,
approximately 5 cm forward of the body center. `positionM` is in base axes.
Physical SLAM requires an explicit `mountRpy`; simulation uses identity when
omitted. The gyro bias is in native MPU axes. The capture preceded the flat
installation, with gravity mostly along board +Y; recalibrate after remounting
or large temperature changes.

The SLAM worker subtracts native gyro bias, rotates angular velocity into
base_link, then trapezoidally integrates its Z component between encoder
captures. Gyro and encoder angular increments are blended without pulling heading
back to a slipped encoder angle. Encoder XY deltas use the fused heading. Both scan
deskew and the RTAB-Map pose prior use those measured poses. Raw encoder telemetry
is unchanged.
`slam.map.data.imuUsed` reports whether the update incorporated gyro intervals.

Gyro samples must bracket the encoder interval, share its session and stay
within 30 ms of each other. Invalid samples or gaps fall back to encoder heading.
Invalid encoder intervals prevent deskew/mapping. Reset clears fusion state.
Acceleration and magnetic field are collected and simulated. SLAM uses the
IMU's gyro for heading.

For the assembled robot, follow the [robot tuning checklist](../hardware/tuning-checklist.md)
before changing fusion weights.

## Stationary capture and profiling

Stop other IMU readers, hold the robot still, and run the same HAL:

```sh
./pi/build/release/imu_capture /dev/i2c-1 0x68 120 /tmp/imu-stationary.jsonl
python3 tools/imu/profile.py /tmp/imu-stationary.jsonl --stationary \
  --simulation-config config/simulation.json \
  --output /tmp/imu-measured.json --report /tmp/imu-report.json
```

Use new/empty output files. Copy `gyroBiasRadS` from the report into the robot
profile; the noise preset describes residual error around that correction.
The profiler checks capture validity, discards five seconds of startup, and fits
each axis's mean, standard deviation and lag-one correlation. The report includes
Allan deviations, capture hash, temperature, receipt timing and estimated dropouts.

Pass `--gravity AX AY AZ` with a known gravity vector in MPU axes to estimate an
acceleration offset; otherwise acceleration bias stays zero. Magnetic means
describe the ambient field and do not calibrate the magnetometer.

## Measured simulator preset

`config/simulation-imu-measured.json` contains the fitted stationary noise from
this board, with LiDAR/encoder noise left at zero. The default `config/simulation.json`
combines that IMU noise with approximate LiDAR/encoder settings. **Sensor noise**
in Scenario setup is checked by default; uncheck and Apply to disable all added
disturbances. Scenario export/import and the editor retain the switch and IMU settings.

The nine `sigma`, `bias`, and `lagOne` entries are MPU-axis acceleration XYZ,
gyro XYZ, and magnetic XYZ. Units are m/s², rad/s and µT. `dropoutProbability`
is in [0,1]. Raw simulator readings include the profile's gyro bias, which SLAM
subtracts. Noise `bias` adds uncalibrated error; the measured preset uses zero
extra gyro bias. The seeded simulator applies Gaussian AR(1) noise, bias,
quantization and signed 16-bit saturation.

Specific force includes gravity and the mount's tangential/centripetal
acceleration. A first-order 92 Hz filter approximates the hardware filter before
100 Hz sampling. Magnetic readings use the fixed world field `(20,0,-45)` µT;
temperature is fixed at 21°C. Reset restarts the random sequence.

The fit covers stationary noise and short-lag correlation. Moving-robot behavior
and temperature drift still need measurement on the assembled robot.

## Evidence and checks

The two-minute capture produced 12,017 frames and nominal sequence slots, of which 11,515 remain after warmup. No saturation or missing slots were
observed in the retained window. Mean receipt interval: 9.9872 ms; interval SD:
0.2868 ms. Temperature: 21.11–21.82°C. The full statistics and SHA-256 are in
[imu-summary.json](../assets/sensor-validation/imu-summary.json).

Raw data stays outside Git, on the Pi at
`~/imu-validation-20261028/stationary.jsonl` and on the development laptop at
`~/.local/share/robo-twin/captures/2026-10-28/imu-stationary.jsonl`.
A separate five-second Pi run delivered 480 IMU frames through the collector.

Tests cover HAL decoding/reconnects, collection, gyro/encoder fallback, fitted
simulator noise and RTAB-Map integration. Run:

```sh
ctest --test-dir simulator/build --output-on-failure
python3 -m unittest discover -s tools/imu -v
```
