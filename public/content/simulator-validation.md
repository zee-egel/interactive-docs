# Sensor validation (#46)

## Automated checks

Tests use real Gazebo, the shared sensor collector and the runtime/gateway path.
Browser geometry/motion checks explicitly load `config/simulation-ideal.json`.
The noise-checkbox check loads the default combined preset and verifies disabling,
save/reload and re-enabling without losing parameters.

| Check | What it verifies |
| --- | --- |
| Native `sensor_disturbances` | Ideal-output identity, noise statistics, dropout rate, valid ranges, independent encoder channels and repeatability across reset/room changes. |
| Gateway disturbance tests | Saved-settings round trip, missing-reading representation, unavailable odometry, continuing publication and seeded reset behavior. |
| Runtime CLI checks | Invalid settings and physical-mode restrictions are rejected; failed file writes report an error. |
| Browser E2E | Driving, odometry, live LiDAR, geometry, collisions, zoom and environment/lifecycle regression checks. |

The native statistical checks use more than 6,000 valid disturbed values and
six-standard-error tolerances. They verify the configured distribution, without
claiming that hardware errors follow that distribution.

### Recorded execution results

AMD64 with Ubuntu 24.04/Gazebo Jetty, 20–21 October 2026:

| Run | Result |
| --- | --- |
| Full native suite | 24/24 passed |
| Full backend suite | 44/44 passed |
| Browser E2E, default robot profile | 6/6 passed |
| Physical-adapter build, on AMD64 | Passed; simulator settings rejected |
| Focused disturbance checks after the save-error fix | 4/4 passed |

The full-suite runs precede the configuration save-error correction. The new
`/dev/full` regression first failed against the original exporter; checking
buffered writes during close fixed it. All four disturbance checks then passed,
including normal save/reload. The 44-test backend run predates that new case.

### Run the checks

After [installing the dependencies](simulator.md#build-and-smoke-test), from the
repository root:

```sh
cmake --build simulator/build -j 2
ctest --test-dir simulator/build --output-on-failure
PYTHONPATH=apps/backend .venv/bin/python -m pytest -q apps/backend/tests
```

For #46 alone, use the [focused commands](simulator-disturbances.md#repeatability-and-verification).
After the [browser setup](simulator.md#end-to-end-acceptance-tests):

```sh
cd apps/web
npm run build
npm test
```

Playwright starts and stops its isolated stack. These results cover the default
CAD-sized robot profile; the setup guide also provides an alternate-profile run.

## LiDAR observations

On 21 October 2026, a USB-connected A2 scanner recorded about one stationary
minute per mode through the actual SDK driver. Boost ran first, then Express,
at the same placement, with five seconds of warmup discarded per mode.
Earlier captures at different placements were excluded.

| Observation | Express | Boost |
| --- | --- | --- |
| Retained rotations | 663 | 657 |
| Raw points | 240,245 | 480,649 |
| Delivered samples/s | About 4,000 | About 8,000 |
| Temporal range SD near 1 m | About 0.7–0.8 mm | About 0.8–0.9 mm |
| Temporal range SD near 7 m | 16 mm | 23 mm |

![Express and Boost: one measured turn each, at the same three-by-three-metre scale.](assets/sensor-validation/minute-mode-comparison-close.png)

Nearby geometry, one turn per mode. Boost provides roughly twice the point density.

![All returns beyond three metres over each minute-long capture, colored by elapsed time.](assets/sensor-validation/minute-far-returns.png)

Through the doorway, accumulated over the whole minute. Returns reach about
8.6 m. Separate clusters are not pooled into one wall-noise estimate.

### Method and findings

Spread uses residuals within 0.05° bins containing at least 20 values. Nearby
analysis removes fitted planar geometry; the far comparison selects the
6.9–7.4 m cluster, retaining 1,659 Express and 3,395 Boost values. Each mode is
analyzed independently.

The far-range spread informed the stress preset's 0.3% proportional noise term.
Together with 10 mm absolute noise, it gives about 23 mm total standard deviation
at 7 m and stronger disturbance than observed nearby. It is a stress condition,
not a calibrated model for every surface or scan mode.

Quantization, binning and scene effects contribute to the measured spread.
Absolute distance accuracy and angular alignment between modes remain
uncalibrated. Overall no-hit fractions include geometry and materials, so they
are not independent-dropout estimates. AS5600 noise scales come from its
[datasheet](simulator-disturbances.md#as5600); no physical encoder was measured.

### Supporting evidence

[Full scan](assets/sensor-validation/minute-mode-comparison.png) ·
[Surface detail](assets/sensor-validation/minute-wall-detail.png) ·
[Measurements and capture hashes](assets/sensor-validation/measurement-summary.json)

Raw captures, analysis helpers and a SHA-256 manifest are archived on the capture
host under `~/.local/share/robo-twin/captures/2026-10-21/`. Execution logs are under
`~/.local/share/robo-twin/validation/46/2026-10-21/`. Raw data and videos remain
outside Git; MkDocs uses the included figures and summary.
