# Simulator performance

The production stack uses collision-based CPU LiDAR for the supported static
box/plane worlds. Gazebo still supplies physics, contact, encoders, IMU motion
and the actual sensor pose. No scene geometry or simulation pose enters SLAM.
LiDAR remains 800 samples per rotation at 10 Hz; range limits, angular bins, field of
view, missing returns, acquisition order and sensor disturbances are preserved.
The CPU backend removes the rendering system and evaluates the 40 rays due at
each 5 ms capture instead of rendering all 800 directions each time.

Production starts in **Ready**, with physics held until **Start simulation**.
Switching the global source to Robot pauses a running simulator. Selecting the
simulator again resumes a run paused by that switch; a manually paused run stays
paused. This is source selection, not browser-tab visibility or viewer count.
Local `compose.yml` retains automatic startup and Gazebo LiDAR unless overridden.

The mapper still processes measured scans at 1 Hz. Below 0.1 m and 0.1 rad from
the last keyframe, accepted neighbor ICP updates the estimated pose without
adding graph nodes or rebuilding occupancy. Failed registration holds the last
estimate and its capture age. Recording keeps every collected frame; ownership
moves into the writer queue after live consumers inspect it.

All clients use the full, validated `slam.map` contract. The backend serializes
validated telemetry once and adds delivery age when sending; replaceable queue
entries retain their position so lifecycle markers precede their measurements.
The browser publishes its latest state once per animation frame.

## Configuration and rollback

Set these in `docker/.env` and recreate the affected services. No renderer device
is needed for CPU LiDAR.

| Variable | Production default | Effect |
| --- | --- | --- |
| `ROBO_TWIN_LIDAR_BACKEND` | `cpu` | `gazebo` restores rendered LiDAR. |
| `ROBO_TWIN_SIM_AUTOSTART` | `0` | `1` starts the initial world automatically. |
| `ROBO_TWIN_SIM_SPEED` | `1` | Requests 1–100× pacing; measurement steps stay unchanged. |
| `SIMULATOR_IDLE_POLICY` | `pause` | `keep-running` leaves a deselected simulator running. |

SLAM uses fixed 1 Hz processing, a 0.05 m occupancy grid and 20-iteration ICP
and optimizer budgets, matching the existing measured defaults. Keyframes use
0.1 m / 0.1 rad displacement. There are no SLAM environment tuning options;
the native test fixture can disable keyframe gating through C++ settings.
Recording context includes the LiDAR backend and keyframe thresholds.

## Measured before and after

Three final full-stack runs on a desktop PC with 32 GB RAM and an AMD Ryzen 7
9800X3D used a median 24.9% of one core while stationary and 25.4% while driving,
with 182 MiB driving RSS, 1× pacing, 10 Hz LiDAR and recording/uploads retained.
The original baseline used 96.1% / 96.8% CPU and 450 MiB driving RSS. That baseline
was measured on 9 November; the final confirmation was on 11 November using the
same desktop and dependency images. The original rendered-LiDAR control isolates
the material native CPU/RSS saving from replacing rendering.

Sixteen repeated, counterbalanced ablations justify retaining backend caching /
coalescing (about 37% less backend CPU) and frame batching (13–20% less browser
main-thread work). Compact maps saved less than 0.6% of compressed traffic and
were removed along with their second schema and connection grid state. These
are desktop workload measurements, not Pi capacity or power measurements.

See the [benchmark report, plots and CSV medians](benchmarks/2026-11-09/README.md)
for the before/after/Gazebo comparison, compressed traffic, recording checks,
repeat ranges and commands. The repeat tools live in `tools/performance/`.
