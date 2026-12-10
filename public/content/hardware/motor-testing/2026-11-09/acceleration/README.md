# Unloaded acceleration and reversal test

All three motors completed 42 reversals each at speeds capped at **±60 RPM**.
The hardest requested ramp was 1,920 RPM/s. No sustained tracking failure
triggered the interlock; one slower cycle produced a return-position outlier.

![Measured reversal timing and maximum return-position error across the seven tested acceleration settings.](../figures/acceleration.svg)

Timing points are medians of six reversals per motor. The shaded timing band
shows one encoder-sample resolution, approximately 20 ms, rather than a
statistical confidence interval. The position-error graph retains the 240 RPM/s
outlier.

## Method

With the wheels raised, the UART bench sent simultaneous signed motor speeds,
not chassis travel commands. For each acceleration setting, it ramped from +60
to −60 RPM and back three times, holding each endpoint for 0.6 seconds. The normal
runtime was paused for each run, then restored after an acknowledged disabled stop.
The existing firmware watchdog and encoder checks remained active.

The baseline covered 30, 60, 120 and 240 RPM/s. A second run covered 480, 960 and
1,920 RPM/s. Commands were updated about every 20–25 ms and encoders sampled
about every 20 ms. A speed error over 24 RPM lasting 0.25 seconds stopped the test;
invalid encoders, API faults, capture gaps and feedback/ACK timeouts also stopped it.

## Results

| Command acceleration | Nominal +60 → −60 ramp | Median measured 10–90% transition, motors 1 / 2 / 3 |
| ---: | ---: | ---: |
| 30 RPM/s | 4,000 ms | 3,160 / 3,183 / 3,175 ms |
| 60 RPM/s | 2,000 ms | 1,608 / 1,623 / 1,659 ms |
| 120 RPM/s | 1,000 ms | 802 / 816 / 804 ms |
| 240 RPM/s | 500 ms | 396 / 405 / 393 ms |
| 480 RPM/s | 250 ms | 200 / 197 / 196 ms |
| 960 RPM/s | 125 ms | 102 / 102 / 99 ms |
| 1,920 RPM/s | 62.5 ms | 57 / 57 / 56 ms |

The transition metric covers the central 80% of the speed change, so it should
be shorter than the full ramp. Values are medians of six reversals per motor.
Timing estimates have roughly one encoder-sample uncertainty; the fastest
values do not imply millisecond measurement accuracy or a verified peak acceleration.

For the slower ramps, independent fits to encoder speed gave approximately
30, 59–60, 117–119 and 229–234 RPM/s respectively. The faster ramps contain too
few interior samples for that fit and are reported by transition time instead.

One complete forward/back cycle at 240 RPM/s differed from integrated UART
commands by **8.26°, 8.12° and 8.00°** across the three motors. Its other two
cycles were within 1°. All other tested settings had maximum cycle errors below
2.3°. This shared outlier is retained; these data do not isolate command timing,
pulse generation and mechanical causes well enough to call it a motor stall.

All 3,914 feedback frames had valid encoders and no motor API fault. These are
short, unloaded, same-session results, not floor-load or endurance ratings.

## Repeat and analyse

`bench.py` is the baseline script and `hard-bench.py` the harder extension. On
the supported, raised robot with the matching runtime installed:

```sh
python3 bench.py --self-test
python3 hard-bench.py --self-test
sudo timeout --signal=TERM --kill-after=3s 100s python3 -u bench.py
# Save /tmp/columbot-acceleration-{results.json,trace.jsonl} as baseline-*
# before the next run overwrites those temporary files.
sudo timeout --signal=TERM --kill-after=3s 40s python3 -u hard-bench.py
# Save the two outputs as hard-*.
python3 analyze.py /path/to/saved-runs
```

The exact scripts, per-reversal CSV and compact summary are alongside this
report and suffice to regenerate the graphs. Raw traces and full generated
`*-metrics.json` dumps remain outside Git in
`~/robo-twin-logs/2026-11-09/acceleration-test/`;
`manifest.json` records their hashes. Analysis unwraps mapped encoder counts,
aligns capture clocks to UART receipt times, compares equal-window commanded
and measured speeds, and integrates actual command timings for cycle errors.
