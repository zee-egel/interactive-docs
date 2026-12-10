# Columbot motor tests

The 9 November 2026 tests point to **insufficient usable torque under floor load**,
especially on motor 2. The motors can run quickly and reverse unloaded, but
motor 2 loses rotation while driving the chassis. Gear reduction is the
recommended next hardware test, trading wheel speed for wheel torque.

| Test | Main result | Report |
| --- | --- | --- |
| Unloaded speed | All motors held 690 RPM; motors 1 and 3 reached the 750 RPM firmware ceiling. Motor 2 lost tracking near 700 RPM once. | [Method, graph and repeatability](2026-11-09/README.md) |
| Unloaded acceleration | All motors completed 42 reversals each at ±60 RPM, with requested ramps up to 1,920 RPM/s. One return-position outlier was retained. | [Timing and position-error graphs](2026-11-09/acceleration/README.md) |
| Floor driving | Motor 2 made almost no net progress under roughly 23 RPM reverse and 38 RPM forward commands. | [Command-versus-encoder graphs](2026-11-09/loaded-drive/README.md) |

## Next hardware test: gear reduction

For reduction ratio `G > 1`, output speed is `motor speed / G` and output torque
is approximately `motor torque × G × efficiency`, within the gearhead rating.
At the same wheel speed, the motor must run `G` times faster. Choose the ratio
using the torque available at that higher motor speed, then repeat the loaded
drive with the same chassis load and wheel-speed requests. Account for the
reduction in wheel commands and encoder odometry before comparing the runs.
[Gearhead sizing reference](https://blog.orientalmotor.com/gearhead-selection-for-stepper-motors).

![Illustrative gear reduction tradeoff: increasing reduction multiplies shaft torque and reduces output speed.](2026-11-09/figures/gear-reduction.svg)

This illustration assumes 90% transmission efficiency and a fixed motor
operating point. It is not a measured torque curve or a selected gear ratio.
The high unloaded RPM results do not establish available torque at those speeds.

The working diagnosis is inadequate torque margin in the current direct drive.
The tests do not yet establish the motor torque in Nm, the best ratio, or whether
driver current, driver mode, supply behaviour or mechanical loading sets the
limit. A geared test must verify the expected improvement under load.

Graphs are generated from the saved data by
[`plot-results.py`](2026-11-09/plot-results.py); the calibration used for the tests
is preserved as a [profile snapshot](2026-11-09/physical-profile.json).
