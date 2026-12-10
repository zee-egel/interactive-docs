# Full-stack simulator benchmark — 9 November 2026

On a desktop PC, CPU LiDAR reduced runtime CPU by **74.5% while stationary** and
**72.9% while driving**, with about **58% less runtime RSS**. Both variants retained
real-time pacing and roughly 10 LiDAR rotations/s, with recording and uploads on.

The original tables and charts below describe the 9 November candidate, before
simplification. The [11 November follow-up](#simplification-follow-up)
measures the individual choices and documents the final implementation.

![Driving: simulator CPU cores and memory before versus after](comparison.png)

**Before** is main’s default container with software-rendered LiDAR (no GPU
device mounted). **After** is the full replacement with collision-based CPU LiDAR. The chart measures the native simulator process:
1 CPU core means one fully busy logical CPU; RAM is sampled peak RSS. Backend and
browser measurements are separate in the tables below. Both runs include the
backend, browser, recording and uploads. Lines show the observed min–max.
These are desktop results, not Pi, power or maximum-throughput measurements.

Medians of three runs per variant follow. [CSV medians](summary.csv) are
retained beside this report. CPU 100% means one logical core. Browser work uses
Chromium CDP `TaskDuration`, not CPU for every Chromium process.

## Stationary

| Metric | Main / Gazebo | After / Gazebo | After / CPU |
| --- | ---: | ---: | ---: |
| Runtime CPU · % of one core | 96.1 | 96.8 | 24.5 |
| Runtime sampled peak RSS · MiB | 445.7 | 441.8 | 184.9 |
| Backend CPU · % of one core | 7.00 | 4.39 | 4.19 |
| Browser main-thread work · % | 4.35 | 3.05 | 2.97 |
| Compressed WebSocket receive · KiB/s | 169.6 | 163.7 | 164.1 |
| Decoded JSON · KiB/s | 720.9 | 586.0 | 586.7 |
| Mean SLAM processing per update · ms | 8.81 | 3.20 | 3.16 |
| Graph nodes at phase end | 18 | 1 | 1 |
| Observed LiDAR rotations/s | 10.06 | 10.03 | 10.04 |
| Simulation seconds / wall second | 1.003 | 1.000 | 1.000 |

## Driving

| Metric | Main / Gazebo | After / Gazebo | After / CPU |
| --- | ---: | ---: | ---: |
| Runtime CPU · % of one core | 96.8 | 98.1 | 26.2 |
| Runtime sampled peak RSS · MiB | 449.7 | 444.9 | 187.1 |
| Backend CPU · % of one core | 7.31 | 4.59 | 4.40 |
| Browser main-thread work · % | 4.66 | 3.48 | 3.35 |
| Compressed WebSocket receive · KiB/s | 177.4 | 164.9 | 165.9 |
| Decoded JSON · KiB/s | 726.4 | 599.3 | 602.8 |
| Mean SLAM processing per update · ms | 9.29 | 7.17 | 7.14 |
| Graph nodes at phase end | 32 | 10 | 10 |
| Observed LiDAR rotations/s | 10.04 | 9.99 | 10.04 |
| Simulation seconds / wall second | 1.002 | 1.003 | 1.005 |

## Control: keeping rendered LiDAR

![Control experiment: simulator CPU with rendering retained or replaced](control.png)

Keeping Gazebo LiDAR left native simulator CPU near baseline. The keyframe and
telemetry changes still reduced backend CPU and browser main-thread work, as the
tables show. Total compressed receive traffic fell only about 3–6.5%; scan traffic
dominates despite the much larger reduction in occupancy JSON.

## Source deselection and correctness

Selecting Robot left the baseline simulator running: median runtime CPU was
96.3%, and its clock advanced another 7.6 seconds during this phase. Both after
variants paused it, reducing runtime CPU to 5.0% with Gazebo LiDAR or 4.5% with CPU
LiDAR. The simulator resumed successfully on selection in every run. This saving
comes from the explicit idle policy, not faster physics.

Manual pause froze simulation time in all nine runs. Recording stayed enabled,
recording errors and upload warnings were rejected by the harness, and completed
segments uploaded in every phase. Native geometry coverage exercises range limits,
no hits, field of view, mounting, translation and rotation for both backends;
the existing distance tolerance is 3 cm. Native SLAM/pause/reset and CPU-backed
backend/browser tests also passed. Measured active phases contained zero or one
held/degraded update per phase in all variants with the default noisy sensors;
the workload did not assume every scan registered successfully.

## Method and repetition

- Host: desktop PC with 32 GB RAM and an AMD Ryzen 7 9800X3D, 16 logical CPUs,
  Linux 7.0.0-42-generic. The same Ubuntu 24.04 dependency image ran every benchmark,
  without a GPU device mount.
  Gazebo therefore used headless software rendering on the baseline/rendered path.
- Baseline: `main` at `9d4f1a2fecb512326014f07e58e045af93d6f897`. Reinout's
  optimization commit is preserved in the candidate's history.
- Native builds used CMake Release. Both SPAs used the same lockfile and production
  build. The stack comprised native Gazebo/RTAB-Map, FastAPI, Vite preview serving
  the built SPA, and headless Chromium at 1440 × 1000. A second telemetry observer
  measured receive bytes. It used the same compact-map negotiation as the SPA;
  the baseline ignored that query and kept its existing full-map contract.
- Every run used `config/robot.json` and `config/simulation.json`, requested 1×
  pacing and automatic start, and retained the default 1 Hz SLAM/0.05 m grid.
  After variants used 0.1 m/0.1 rad keyframes. Recording, local uploads and map
  capture were enabled; there was no physical robot connection.
- After the first mapping result, browser readiness and a further 3-second warmup,
  each run measured 15 s stationary, 15 s driving at ±0.12 m/s with a reversal
  every 3 s, 7.5 s manually paused, and 7.5 s with Robot selected. There were three
  repeats in counterbalanced order, with fresh processes and recording storage.
  Builds and tests finished before timing; the runner refused another live Docker
  container.
- Runtime/backend CPU comes from process `/proc` ticks; RSS was sampled every
  50 ms. WebSocket receive counts compressed protocol bytes delivered to the
  Python connection, including frames but excluding TCP/TLS overhead. JSON
  counters are decoded payload sizes. All runs negotiated `permessage-deflate`.
  Browser samples bracket each phase, including small control/observer overhead.

Both SPA builds used `NODE_OPTIONS=--dns-result-order=ipv4first` for React
Router's localhost prerender, with backend dependencies and Playwright installed.

For the original nine runs, use the harness from `9230121`; the current
harness requests only full maps. Keep each runtime and SPA matched to its source.

```sh
# CHECKOUT contains one revision and its Release runtime / production SPA build.
# HARNESS points to this candidate's tools/performance for every variant.
docker run --rm --shm-size=1g \
  -e NODE_OPTIONS=--dns-result-order=ipv4first \
  -v "$CHECKOUT:/src" -v "$HARNESS:/bench:ro" -v "$RESULTS:/results" -w /src \
  "$BENCH_IMAGE" /opt/backend-venv/bin/python /bench/benchmark.py \
  --source /src --label before --lidar gazebo --seconds 15 \
  --output /results/before-1.json
# Repeat for labels after-gazebo / after-cpu and their respective backend.
# Run three repeats in counterbalanced order, sequentially.
python tools/performance/summarize.py "$RESULTS"  # requires matplotlib
```

The harness owns only its isolated child stack. See
[performance settings and rollback](../../performance.md) to restore rendered LiDAR.

## Simplification follow-up

The 11 November implementation removes all six SLAM environment options and their
parser/configuration surface. Processing remains 1 Hz, the grid 0.05 m, and ICP
and graph optimization use 20 iterations. Production keyframes remain 0.1 m /
0.1 rad; direct C++ thresholds let native tests exercise every-scan mapping.
These fixed values match the measured defaults, rather than a new tuning gain.

Four variants ran four times each on the same desktop PC with 32 GB RAM and an
AMD Ryzen 7 9800X3D, using the cached dependency images from the original study.
Each fresh stack used CPU LiDAR, noisy default sensors, recording/uploads, a
production SPA and Chromium. The native Release binary was identical across
all 16 runs. Measured phases were again 15 s stationary, 15 s driving, 7.5 s
paused and 7.5 s source-deselected, after the original warmup.

A = fixed-settings control with compact maps, caching/coalescing and batching;
B = full-map delivery; C = B without caching/coalescing; D = A without batching.
Run order was A B D C / B C A D / C D B A / D A C B, sequentially, without builds
or test workloads during timing. B disables negotiation but still computes the
unused compact metadata: this isolates delivery, not the cost of removing that
encoding. C removes the serialization/coalescing implementation. Each client
still validates received maps; the observer and SPA are separate subscribers.
[CSV medians and observed ranges](ablation-summary.csv) retain all four phases.

| Variant | Backend CPU stationary / driving | Browser work stationary / driving | Compressed KiB/s stationary / driving |
| --- | ---: | ---: | ---: |
| A: control | 4.25 / 4.46 | 2.97 / 3.46 | 164.18 / 165.14 |
| B: full maps | 4.25 / 4.46 | 3.10 / 3.42 | 165.13 / 165.56 |
| C: full maps, uncached | 6.76 / 7.11 | 3.34 / 3.64 | 170.78 / 176.31 |
| D: unbatched | 4.22 / 4.49 | 3.72 / 3.97 | 164.66 / 165.05 |

CPU and browser work are percentages of one core; browser work is CDP
`TaskDuration`, not total Chromium CPU. Ranges are observed extrema, not confidence
intervals. This short, bounded workload does not establish Pi capacity, long-run
loop-closure quality, or scaling with many/slow subscribers.

- **Remove compact maps:** only 0.95 / 0.42 KiB/s less total compressed traffic
  (0.57% / 0.26%). Browser work improves by 0.13 percentage points stationary,
  but overlaps/reverses while driving; backend CPU is essentially unchanged.
  Delete the second schema, grid sequence negotiation and connection grid state,
  their tests, and the raster dependency special case they enabled. All clients
  now use the existing full `slam.map` contract.
- **Keep caching/coalescing:** B uses about 37% less backend CPU than C, saving
  2.50 / 2.65 percentage points. This experiment measures the pair, not a separate
  benefit for coalescing. Retain the bounded, order-preserving queue behavior and
  test lifecycle ordering and age accumulation. Remove duplicate serialization
  and the now-unreachable generic send-time JSON parsing path.
- **Keep frame batching:** A uses 20% / 13% less browser main-thread work than D,
  saving 0.75 / 0.50 percentage points for a small publisher. Remove its unused
  injectable scheduler arguments; keep cancellation on disconnect/unmount.
- **Keep CPU LiDAR and keyframes:** the original rendered-LiDAR control isolates
  the large renderer saving. The follow-up retains one stationary node and about
  3.1 ms SLAM processing, versus 18 nodes and 8.81 ms in the original baseline.
  Keep recording ownership transfer and trajectory memoization as small changes.
- **Remove unmeasured surfaces:** GPU/remote-simulator Compose overlays and the
  receiver-worker environment option. The receiver stays at the measured fixed
  single worker. No GPU or remote-host speedup is claimed.

All 16 runs negotiated compression, retained 1× pacing and 10 Hz LiDAR, uploaded
segments in every phase, and froze simulation time and scans while paused or
deselected. Each active phase reported one held/degraded update with default
noise; failed matches did not manufacture a fresh estimate.

Raw JSON, per-run logs, source snapshots/hashes, ablation patches and orchestration
scripts stay outside Git in the validation archive. No generated benchmark JSON
is part of the MR. The removed features have no consumers in the other open MRs
(57, 58 and 59), checked against their API-reported heads. MR 60 is the closed
predecessor already contained in this branch.

Three fresh confirmation runs of the final source used median runtime CPU
24.93% stationary / 25.39% driving, with 180.2 / 182.2 MiB sampled peak RSS.
Backend CPU was 4.12% / 4.32%, browser main-thread work 3.18% / 3.48%, and wire
traffic 165.13 / 165.35 KiB/s. The native binary hash matched the ablation binary;
1× pacing, 10 Hz LiDAR, node counts, recording, uploads and frozen idle clocks
were retained. These final-only repeats confirm behavior; the four-arm study
above, not a cross-day comparison, supports the telemetry decisions.

Validation after the test review: 33/33 native tests and 150 backend tests.
The unchanged browser suites retain the prior 30 passing acceptance tests for
each of the default and wide profiles, alongside frontend build/type/unit checks,
21 CI contract tests and both Compose configurations. Native coverage includes
measured registration, geometry for both LiDAR backends, dropout/contact recovery,
Ready/Start clock holding, pause/reset and recording. Backend regressions cover
source-switch resume, manually paused reselection and cached age preservation.

Runtime additions fall from 533 to 411 lines (122 fewer, 23%). Across all text
files, additions fall from 1350 to 1331; deletions change from 73 to 79.
This inventory includes the expanded evidence and regression tests; PNGs are excluded.

The focused test review removes 31 net test-code lines without changing production
code. The scene lifecycle test already proves manual pause survives source
reselection with an unchanged clock, so the duplicate test and its simulator
fixture invocation are removed. The source-switch test retains the native paused
state, same-run resume and resumed scans; the native pause test proves clock
holding. Ready/Start now shares the initial SLAM runtime startup. One late-join
probe replaces twelve repeats, retaining concurrent startup peers and paused
replay. Redundant string-equality assertions and manual connection cleanup are
removed. Keyframe registration/freshness/rejection, range/mount calibration,
recording transfer, telemetry send age and lifecycle ordering checks remain.
Browser parser rejection cases stay because the browser validates its own input.
The test-only review reuses the existing performance results.
