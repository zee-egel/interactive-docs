# Loaded driving test

Motor 2 lost consistent rotation in both directions during floor driving on
9 November 2026. The working diagnosis is **insufficient usable torque under
load at the commanded speeds**. Gear reduction is the recommended next test,
trading wheel speed for torque; its benefit and ratio still need validation.

![Actual UART wheel-speed commands and encoder speeds in backward and forward floor-driving intervals, highlighting motor-2 tracking loss.](../figures/loaded-tracking.svg)

Solid lines are trailing 100 ms encoder speeds; dashed lines are the actual
pulse-rate commands after acceleration limiting. Motor 2 initially tracks,
then makes almost no net progress while the command continues. Motor 3 also
shows dips. Data are in [wheel-speeds.csv](wheel-speeds.csv), with
[provenance and calibration details](provenance.json).

## Method

The operator drove through the normal dashboard for **93.9 seconds**, using the
installed physical profile and its **3 rad/s² wheel acceleration limit**. No
motor settings changed during the recording.

Analysis used actual UART pulse commands after acceleration limiting and AS5600
encoder feedback at about 50 Hz. Commands convert at 1,600 pulses/revolution;
encoder channels map to motors as `[0,2,1]`. Measured RPM comes from unwrapped
12-bit count changes and ESP32 capture timestamps over each selected interval.

The Pi log extract includes two-second margins around the recording. All
**4,895 feedback packets** passed CRC checks, reported valid encoders and had
no firmware motor API fault. These flags do not measure TMC2209 electrical health.

## Results

Each cell shows **median commanded RPM → net measured RPM**, in motor order.
Times are seconds from the recording start.

| Drive interval | Motor 1 | Motor 2 | Motor 3 |
| --- | ---: | ---: | ---: |
| Backward, 43.2–44.1 s | +16.71 → +16.39 | −22.83 → +1.38 | +22.83 → +17.32 |
| Forward, 78.6–79.0 s | −27.70 → −28.19 | +37.85 → −0.73 | −37.85 → −30.08 |

The backward interval had constant motor commands. The forward interval
included a ramp, so its command column is a window median rather than a plateau.
Motor 2 made almost no net progress in either interval. Motor 3 also fell below
its command; motor 1 tracked closely. Near-zero net speed can include oscillation
or mechanical back-driving, rather than a stationary shaft.

## Repeatability and limits

This was one manual drive, with tracking loss observed in both directions.
There were no repeated identical load trials or endurance holds. Comparing
unloaded performance with loaded tracking loss supports inadequate torque
margin in direct drive. It does not isolate driver current, driver mode,
supply behaviour, mechanical loading or encoder error. Torque in Nm, phase
current, supply voltage and motor temperature were not measured.

Raw data and analysis remain in
`~/robo-twin-logs/2026-11-09/drive-session-1018/`: `pi-control-trace.jsonl`,
`active-profile.json` and `uart-wheel-speeds.csv`. The tested source was
`ab6c3add`; the installed calibration is documented in the [speed test](../README.md).
