# Sensor disturbances (#46)

The Gazebo hardware adapter can add seeded noise, fixed bias and missing readings
to LiDAR, IMU and each of the three AS5600 channels. The shared robot runtime receives
those measurements through its normal sensor interfaces. Ground-truth physics,
collisions and the viewer's solid robot remain independent of these errors.

## Run a disturbed simulation

The web UI exposes these settings under **Scenario setup → Advanced sensor
settings**. Choose a preset or enter values, then Apply or Save a scenario.
Both create a fresh Ready run; the existing physical sensor model is unchanged.
See [Saved scenarios](simulator-scenarios.md) for browser storage and sharing.

**Sensor noise** is checked by default in Scenario setup. Uncheck it and Apply to
disable added noise, bias and dropouts for all three sensor types without erasing
their settings. Quantization and scan timing remain. Save/export retains the switch.

`config/simulation.json` combines measured IMU noise with the existing approximate
LiDAR/encoder stress settings. It is not a fully calibrated robot model: LiDAR
near-range noise is deliberately conservative and encoder noise comes from the
datasheet. The local Compose stack mounts this file read-only. Edit the JSON,
then recreate the simulator:

```sh
docker compose up -d --no-deps --force-recreate simulator
```

Alternatively, select the included stress example without editing the default:

```sh
SIMULATOR_SENSOR_CONFIG="$PWD/config/simulation-stress.json" docker compose up -d --no-deps --force-recreate simulator
```

`SIMULATOR_SENSOR_CONFIG` may also be an absolute path in the
root `.env`. The file must be container-readable (for example, mode `0644`). A
missing source file fails startup. Preview and production images contain the
default file; custom deployments need an explicit file mount and command path.

Native runs select settings explicitly:

```sh
./simulator/build/robot_runtime --hardware gazebo --profile config/robot.json --sensor-config config/simulation-stress.json
```

Omitting `--sensor-config` loads `config/simulation.json` from the working directory.
Use `--sensor-config config/simulation-ideal.json` for ideal acquisition.
Invalid files fail before Gazebo or the TCP listener
starts. Physical `--hardware esp32` rejects both sensor-configuration flags.

Settings are immutable during a run. Pause, Reset and environment changes retain
them. Editing the startup settings file takes effect after a process restart;
loading a saved scenario applies its settings in a fresh run. The native adapter
owns validation and the resolved values.

## Save and reload

The production serializer writes a complete, normalized version 1 document,
including defaults and the seed, then exits without starting a world:

```sh
./simulator/build/robot_runtime --hardware gazebo --sensor-config config/simulation-stress.json --save-sensor-config /tmp/saved-sensors.json
./simulator/build/robot_runtime --hardware gazebo --sensor-config /tmp/saved-sensors.json
```

Use a new output path when retaining an earlier configuration: saving replaces
the selected file. Copying the JSON also preserves the settings. This story
provides the sensor-settings format reused by [saved scenarios](simulator-scenarios.md).
Scenario import/export combines the environment, starting pose and sensor settings.
Robot definitions stay in the installed profile and are omitted from scenarios.

## Settings reference

The root object accepts only `version`, `seed`, `lidar`, `encoders`, optional `enabled`
and optional `imu`. `enabled` is a boolean, defaults to `true` for older files,
and gates all added sensor disturbances while preserving their parameters.
The [IMU guide](pi/imu.md#measured-simulator-preset) describes measured noise,
calibration, quantization and model limits. Version
`1` is required. Seed defaults to `1` and must be an integer from `0` through
`4294967295`. Noise parameters default to zero. An omitted sensor block uses
those defaults; an included `encoders` array must contain exactly three objects
in channel order: rear, front-right, front-left. Unknown fields, strings,
booleans, non-finite numbers and values outside these inclusive ranges fail.

| JSON field | Unit / meaning | Default | Inclusive range |
| --- | --- | --- | --- |
| `lidar.sigmaM` | Absolute range-error standard deviation, m | 0 | 0–12 |
| `lidar.relativeSigma` | Range-proportional standard deviation, m/m | 0 | 0–1 |
| `lidar.biasM` | Fixed range offset, m | 0 | −12–12 |
| `lidar.dropoutProbability` | Independent probability per valid ray | 0 | 0–1 |
| `encoders[i].sigmaDeg` | Angle-error standard deviation before quantization, degrees | 0 | 0–180 |
| `encoders[i].biasDeg` | Fixed angle offset, degrees | 0 | −180–180 |
| `encoders[i].dropoutProbability` | Independent probability per channel/capture | 0 | 0–1 |

These broad limits permit deliberate stress testing; they are validation limits,
not manufacturer accuracy claims. Probability `0` never injects a dropout and
`1` always removes an otherwise valid measurement.

The supplied `simulation-stress.json` uses 10 mm absolute LiDAR noise, a 0.3%
range-proportional component, 2% LiDAR dropouts and 0.2% encoder dropouts. Those
are chosen test conditions, not calibrated hardware rates. Its 0.015° AS5600
input noise is motivated by the datasheet's slow-filter RMS figure, with the
filter limitations below. The default combines these settings with measured IMU noise;
`simulation-ideal.json` disables disturbances explicitly.

## Measurement model and scientific basis

### LiDAR

For an ideal valid range `r`, the adapter independently samples missing/not
missing, then calculates:

```text
sigma(r) = sqrt(sigmaM² + (relativeSigma × r)²)
publishedRange = clamp(r + biasM + sigma(r) × Z, sensorMinimum, sensorMaximum)
Z ~ Normal(0, 1)
```

The absolute and proportional terms model independent error contributions.
The Gaussian hit component is a common range-sensor model; see De Laet,
De Schutter and Bruyninckx, [A Rigorously Bayesian Beam Model and an Adaptive
Full Scan Model for Range Finders](https://arxiv.org/abs/1401.3432), JAIR 33
(2008), and the [Beluga beam-model parameter reference](https://docs.ros.org/en/iron/p/beluga/generated/structbeluga_1_1BeamModelParam.html).
This implementation uses a simple Gaussian hit model with independent Bernoulli
missing readings. It does not implement that paper's full learned mixture or
dependencies between scan beams.

Gaussian errors have no finite ±sigma bound. Saturation keeps published valid
ranges inside the SDF's sensor limits, 0.20–12 m in the built-in environments.
Clipping creates probability mass at either limit; samples are not redrawn from
a truncated Gaussian. Ray angles and valid-hit quality are unchanged. Ideal
no-hit/invalid rays stay missing; disturbances never turn them into phantom walls.
No additional LiDAR range quantizer or intensity model is applied.

[SLAMTEC's A2 specification](https://www.slamtec.com/en/lidar/a2spec) supplies the
A2M8-R4's 0.2–12 m range and nominal 8 kHz sampling. Its accuracy figures are not
Gaussian standard deviations. No conversion from an accuracy percentage to
`relativeSigma` is assumed. Surface reflectance, incidence, occlusion, angular
errors, multipath, filter dynamics and correlated error bursts require further
measurements/models.

### AS5600

For each 100 Hz wheel-angle capture, the adapter independently selects a
dropout. Otherwise it adds `biasDeg + sigmaDeg × Z` to the ideal joint angle,
wraps one turn, and rounds to the nearest of 4096 counts. Quantization remains
present with every disturbance disabled. Angle errors are applied before the
shared odometry core; neither ideal wheel angles nor world pose enter its inputs.

The [AS5600 manufacturer datasheet](https://www.mouser.com/datasheet/2/588/AS5600_DS000365_5-00-1877365.pdf),
Figures 12 and 31, lists 12-bit resolution and RMS output noise of 0.015° with
the slowest filter (2.2 ms settling), or 0.043° with the fastest (286 µs).
These motivate possible input-noise scales. The model does not reproduce the
chip's filter, hysteresis or temporal correlation; Gaussian perturbation before
12-bit rounding is an approximation, and the resulting quantized standard
deviation need not equal the continuous input parameter. The datasheet's ±1°
system nonlinearity is a different quantity and is not treated as Gaussian noise.
Fixed bias is an experimental control, not a model of angle-dependent magnetic
nonlinearity.

### Physical checks

Minute-long Express and Boost captures through the real SDK driver confirmed
roughly 4 kHz and 8 kHz delivery. Nearby temporal range spread was about 0.7–0.9 mm;
the selected cluster near 7 m gave 16 mm in Express and 23 mm in Boost. The stress
preset's proportional term is informed by that far-range observation. These
measurements do not establish absolute accuracy or a universal noise model.

[Sensor validation](simulator-validation.md) contains the comparison images,
capture conditions, numerical findings, analysis method and evidence provenance.

## Missing readings and odometry

Injected missing data uses the existing shared interfaces:

- AS5600: an absent optional count, serialized as `encoderAngles[i] = null`.
- LiDAR: `rangeM = 0`, `quality = 0`, preserving the angle and capture time.

Sampling and scan publication continue even when every value is missing. The
viewer counts missing LiDAR points without drawing an obstacle there. No-hit
and injected-missing rays deliberately share the physical sensor's unavailable
representation; downstream logic cannot infer their cause from a zero return.

The [shared estimator's validity rules](pi/odometry.md#frames-time-and-validity)
still apply: unavailable channels produce unavailable pose/velocity, with a
reason. A later complete absolute reading can recover over a short, unambiguous
gap. A missing initial baseline, an ambiguous wrap interval, or a jump exceeding
the wheel-speed bound invalidates odometry until reset. Strong angle noise can
trigger that bound too; the simulator never substitutes ground truth to make an
estimate appear valid.
Reset repeats any seeded time-zero dropout as well. If that removes the initial
baseline on every run, change the seed or dropout settings and restart to obtain
a different baseline outcome.

## Repeatability and verification

Random draws are indexed by the configured seed, sensor/channel, simulation
capture nanoseconds and draw purpose. The implementation uses the public-domain
[SplitMix64 mixing function](https://prng.di.unimi.it/splitmix64.c) and Box–Muller
Gaussian conversion. No shared mutable random generator depends on callback
arrival order. Changing one sensor's settings cannot shift another's sequence.

Pause consumes no new simulation time. Reset and room changes restart capture
time while retaining the seed, so matching times reuse the same dropout/noise
draws. Different geometry or physics can still produce different ideal readings.
Repeatability means the same disturbance draws for the same seed, channel and
capture time in the same build; it does not promise bitwise-identical Gazebo
trajectories or transcendental floating-point results across platforms.

The adapter retains the last undisturbed LiDAR turn and measured wheel angles
internally for verification. Only disturbed readings enter the robot sensor
stream. Zero settings preserve the original quantized encoders and LiDAR points.

Run the [normal build and test commands](simulator.md#build-and-smoke-test), or
target the integration checks:

```sh
ctest --test-dir simulator/build -R '^sensor_disturbances$' --output-on-failure
PYTHONPATH=apps/backend .venv/bin/python -m pytest -q apps/backend/tests/test_disturbances.py
```

The native check runs real Gazebo through the production sensor manager and
collector. It verifies zero-disturbance identity, Gaussian mean/variance and
binomial dropout rate with six-standard-error tolerances, valid ranges, raw
12-bit counts, channel independence, unchanged stationary ground truth and
matching draws across reset/room selection. Gateway acceptance checks load a
saved JSON configuration into the real runtime, observe missing values and
repeatability over WebSocket, and reject malformed/out-of-range settings.
The CLI regression also requires an error when an opened destination rejects
buffered writes during close.
See the [validation record](simulator-validation.md#recorded-execution-results)
for test coverage, recorded results and reproduction commands.
