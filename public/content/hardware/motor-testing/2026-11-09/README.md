# Columbot unloaded motor speed test

On 9 November 2026, all three motors held a 690 RPM command together. Motors 1
and 3 also reached the firmware's 750 RPM command ceiling. Motor 2 lost encoder
tracking near 700 RPM during the initial upward sweep.

![Encoder speed versus commanded RPM for all three motors, showing passing holds and the single motor-2 tracking-loss event.](figures/unloaded-speed.svg)

Markers are two-second holds; the cross marks the single tracking-loss event during
a ramp. Motor 2's command was capped at 650 RPM during the final ceiling run.

## Method

The robot was supported with all wheels clear of the floor. Tests used the
positive motor direction, ESP32-C3/TMC2209 STEP/DIR control and AS5600 encoders.
The [physical profile snapshot](physical-profile.json) maps motors to raw encoder
channels `[0,2,1]`, with positive polarity. The command conversion was 1,600
pulses/revolution, capped by firmware at 20,000 pulses/s.

An exclusive UART session paused the normal runtime, ramped at **30 RPM/s** and
held each target for **two seconds**. RPM came from unwrapped 12-bit encoder
counts and ESP32 capture timestamps over a rolling window of about 0.4 seconds.
Reported speeds are medians over the final 1.5 seconds of each hold.

A hold passed if each motor's median was within 10% of its target. During
ramps, a tracking error greater than 30% for over 0.35 seconds stopped the test.
Encoder, feedback and acknowledgement checks also remained active, alongside
the firmware watchdog. Every run acknowledged an explicit disabled stop and
restored the runtime.

Three runs covered the speed range:

- **Sweep:** 30 through 600 RPM passed on all motors. During the ramp toward
  750, motor 2 lost rotation. At the stop trigger, averaged command speed was
  about 702 RPM and measured speeds were `[702,1,703]` RPM.
- **Refine:** all motors passed 600, 650, 675 and 690 RPM holds.
- **Ceiling:** motors 1 and 3 passed 600, 650, 700 and 750 RPM holds, with motor 2
  capped at 650 RPM during the higher stages.

## Results

| Motor | Highest command held | Encoder median | Limit established |
| --- | ---: | ---: | --- |
| 1 | 750 RPM | 750.1 RPM | Firmware ceiling reached; mechanical maximum unknown. |
| 2 | 690 RPM | 688.9 RPM | Highest passing hold; tracking loss near 700 observed once. |
| 3 | 750 RPM | 750.0 RPM | Firmware ceiling reached; mechanical maximum unknown. |

At the shared 690 RPM hold, the medians were **689.4, 688.9 and 689.4 RPM**.
All 5,493 captured frames reported valid encoders and no motor API fault. These
flags do not measure TMC2209 electrical health; the tracking loss was detected
from encoder movement.

## Repeatability

The 600 RPM hold occurred in three runs; the largest difference between per-run
medians was **0.064 RPM** across the motors. At 650 RPM, two runs differed by at
most **0.086 RPM**. These describe same-session repeatability, not instrument accuracy.

The 690 and 750 RPM holds each occurred once, as did the tracking-loss event.
No reverse, floor-load or endurance testing was performed. Battery voltage,
driver current setting and motor temperature were not recorded. These results
therefore establish short unloaded operating points, not continuous ratings
or a repeatable failure threshold.

[Repeat instructions and exact scripts](scripts/README.md),
[per-stage data](results/stages.csv), [sweep](results/sweep.json), [refinement](results/refine.json) and [ceiling](results/ceiling.json) summaries and
[source/binary/artifact hashes](results/manifest.json) are included. The tested
calibration source is `37c0c0017929348ed04e9727bee83ca601f3b989`.
Raw traces remain outside Git at `~/robo-twin-logs/2026-11-09/max-speed-test/`;
the manifest records their hashes.

## Acceleration follow-up

See the [±60 RPM acceleration and reversal test](acceleration/README.md) for
response timing, repeated cycles and the retained return-position outlier.

## Loaded driving follow-up

See the [floor-driving test](loaded-drive/README.md) for motor-2 tracking loss
under load in both directions.
