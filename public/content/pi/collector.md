# Sensor collection

This module collects complete sensor frames for a processor. It uses the Pi's
measurement clock and preserves measurement intervals. Sensor management,
collection, and processing have separate responsibilities.

## Agreed choices

| Decision | Contract |
| --- | --- |
| Memory | Allocate dynamically, with a configurable shared budget starting at 32 MiB. Track usage per sensor without reserving separate quotas. |
| Snapshots | Permit one immutable snapshot, bounded by the same byte/frame limits and reported separately from queued storage. |
| Overflow | Evict the oldest retained frames and report gaps. An oversized frame is rejected. |
| Consumers | One consumer copies a batch into its own memory. Successful collection consumes those frames. |
| Ordering | Sort by measurement start, then sensor ID and sequence. Emit only sealed ranges of frame start times. |
| Measurement windows | Keep an interval frame intact. Its measurements can extend beyond the batch's seal. |
| Lifecycle | Start and stop all selected sensors together. Continue through individual sensor failures and reconnects. |
| Scope | Implement acquisition, collection, and a diagnostic consumer. SLAM, simulator recording/replay, and camera integration are separate stories. |

The memory budget covers queued frame objects and their owned payload storage.
Container and allocator bookkeeping, bounded diagnostic records, driver buffers,
and processor-owned copies are additional memory. A frame-count limit also
bounds queue bookkeeping. Per-sensor counters show which source uses the budget.
One snapshot can retain up to another 32 MiB of original frame storage after
those frames leave the queues. `stats()` reports `queued_bytes` and
`snapshot_bytes` separately, with matching frame counts. A frame can appear in
both counters while it is queued and referenced by the snapshot. Their sum is a
conservative bound on retained original frames, not a measurement of resident
memory. Processor copies and container/allocator overhead are additional.

## Responsibilities

```mermaid
flowchart LR
    M[Sensor manager] -->|start, stop, session| D[Sensor drivers]
    D -->|frame and progress| C[Collector]
    D -->|unavailable| C
    K[Monotonic clock] --> M
    K --> C
    C -->|copy sealed batch| P[Placeholder consumer]
```

- A driver owns device communication, decoding, and reconnects. It produces
  complete frames and reports progress for its own stream.
- The sensor manager owns the selected sensors and session lifecycle. It starts
  the session before sensors and stops and joins every sensor before ending it.
- The collector owns retained frames, ordering, progress checks, memory
  accounting, and loss reports. It never calls a processor or controls hardware.
- A processor owns its copied batches and interprets sensor payloads. Any
  individual LiDAR point timing or motion compensation belongs in processing.

## Frame contract

Each frame has a sensor ID, session ID, sequence, coordinate-frame name,
`start_ns`, and `duration_ns`. Physical runs use unshifted Linux `CLOCK_MONOTONIC`
nanoseconds; simulated runs use simulation nanoseconds. The collector and session
registry share one `Clock`, and every producer uses that same domain. Domains
cannot be mixed within a run. Instantaneous measurements have zero duration. Intervals end at
`start_ns + duration_ns`, with overflow checked before addition.

Payloads retain their sensor type. LiDAR carries a mode name and polar points
in acquisition order, including zero ranges. The coordinate-frame name identifies
the sensor's native coordinates; this collector does not apply mounting
transforms. Calibration and robot/map coordinate transforms remain separate work.

The driver-to-collector interface transfers ownership of a frame. Processor
collection makes a deep copy, including payloads. A successful copy consumes
only frames still queued when that copy commits. A failed allocation or payload
copy does not consume frames, replace the destination, or advance the seal.
Concurrent publication continues during copying, so normal overflow can still
evict frames. Those losses remain reported; retry copies the surviving data.

## Sealed ranges

Each source publishes a monotonically advancing progress boundary `W`:

> All frames starting before W have been submitted or reported as lost.

Frame submission and its accompanying progress update are atomic at the
collector. Progress must never overtake earlier callbacks still awaiting
delivery. The collector takes the minimum progress of participating sources
as the next seal `T`. A batch contains frames with:

```text
previous_seal <= start_ns < T
```

Frames are sorted by `start_ns`, sensor ID, then sequence. A frame starting
exactly at `T` remains queued. After copying the batch successfully, the
collector advances its seal and rejects later arrivals starting before it.
Seals also advance on successful empty batches. A proposed boundary can be
shortened at commit if a missing source rejoins during copying. A newly arrived
frame that was absent from the snapshot stays queued, and the batch seals no
later than that frame's start.

A LiDAR rotation spanning 1000 through 1200 can share a batch with a sample
at 1100. It stays one frame. Sealing frame starts before 1150 does not claim
that every point in that rotation occurred before 1150. Processing must
preserve the interval and handle overlap with other sensor data.

For LiDAR, the SDK observes the next rotation's first point when it completes
the previous rotation. That next start provides the previous rotation's progress
boundary. The SDK's last-point estimate supplies duration. These are different
timestamps and must not be substituted for each other.

## Missing sensors and losses

Selected sources initially participate from the session start. A source that
reports disconnection or fails to advance within its configured deadline stops
holding back the seal. The batch reports its absence. Other sensors continue.
On recovery, a valid returning frame makes the source participate again. If
that frame starts before the seal, it is dropped and reported, and the source
resumes at the greater of its progress and the existing seal. This holds the
seal while fresh data catches up, subject to the same stall timeout. Otherwise
an all-missing collector advancing to current time could reject every returning
interval forever. Reconnection cannot move time backward. If every source is
missing, collection can finalize time up to the current monotonic time with
the sources marked missing.

Overflow, oversized frames, late arrivals, sequence gaps, invalid metadata,
invalid progress, allocation failures, disconnections, and stalls have distinct
loss reasons. Loss details use a bounded queue; cumulative counters remain available when old
details are replaced. A sealed range can contain reported losses. Sealing is
a finality guarantee, not a guarantee that all physical measurements survived.

Collection is requested by the consumer. It checks progress and deadlines on
each request; there is no collector timer thread or fixed holdback delay.

## Startup and shutdown

The sensor manager records the session start, opens collection, and starts
each selected sensor. A synchronous startup failure stops all sensors already
started and closes the partial session. Asynchronous device failures follow
the reconnect policy and do not end the session.

On stop, join sensor acquisition and drain callbacks, record the session end,
and close collection. The consumer then drains remaining complete frames in
order. The final batch is marked closed. A new session requires the previous
collector contents to be consumed first.

## Runtime composition

The `lidar` diagnostic creates the clock, registry, collector, sensor manager, and
placeholder consumer. It starts the manager and consumer, then stops the manager
before the consumer's final drain. The shared drive service composes the same
collection modules and forwards collected Gazebo scans to the backend.

The placeholder consumes every delivered frame and prints a LiDAR summary
once per second. It also reports gaps. It performs no mapping, interpolation,
or motion compensation. CLI parsing and signal handling live outside `main`.

## API and defaults

Public headers live in `pi/include/collector/` and `pi/include/sensors/`.
Link `frame_collector` for storage and `sensor_manager` for lifecycle/adapters.

| API | Responsibility |
| --- | --- |
| `register_sensor(descriptor)` | Register a unique sensor and coordinate-frame name before the first session. |
| `begin_session(session)` | Reset collection state for a new active session. Normally called by the manager. |
| `publish(frame, closed_before_ns)` | Transfer an immutable frame and its progress promise. Returns whether that frame remains queued. |
| `report_unavailable(id, session_id)` | Exclude the source from the minimum progress and report its absence. |
| `collect_into(batch)` | Deep-copy eligible frames and pending diagnostics, then consume them and advance the seal. |
| `finish_session(id, end_ns)` | Close publication after producers stop. Normally called by the manager. |
| `stats()` | Copy global and per-source usage and loss counters for the current session. |

`Config` defaults to 32 MiB of accounted queued frame storage, 4096 queued frames,
256 pending gap details, and 32 registered sensors. These are C++ configuration
values, not CLI switches. Sensors have a five-second startup deadline and a
two-second deadline without progress. Both deadlines are configurable in
`SensorDescriptor`, use the monotonic clock, and are checked during collection.

Each frame reports its concrete object size and owned payload capacities through
`storage_bytes()`. `LidarFrame` includes string and point-vector capacities;
small-string storage is conservatively counted even when inline. Byte counters
return to zero when queued frames are consumed or evicted. `snapshot_bytes` and
`snapshot_frames` return to zero after the snapshot releases its references,
including when copying fails. A second collection call waits for the current
one to finish, so snapshots cannot accumulate. Incoming producer frames and
processor-owned batch copies also need memory. `accepted_frames` counts enqueued frames,
including ones subsequently evicted. `dropped_frames` counts observed frames
rejected or evicted. `missing_sequences` separately counts inferred upstream
losses. `losses` counts reports by reason, not lost points or unknown rotations.

Gap details contain sensor ID, reason, observation time, and an optional
inclusive sequence range. An absent sequence range means the amount of missing
data is unknown. `Batch::missing_sources` describes availability at collection.
Diagnostics are notifications, outside the sealed frame-order contract: a late
arrival can report loss in an already sealed range. If the bounded detail queue
fills, or a detail allocation fails, `omitted_gap_details` reports the number of
unavailable records. Cumulative counters remain in `stats()` until a new session.
A frame queue allocation failure is also counted and reported.

Final collection seals through `end_ns` by using the exclusive boundary
`end_ns + 1` (saturated at the largest timestamp). A frame beginning at the
largest `uint64_t` value is rejected because it has no representable exclusive
boundary. The final closed batch must be collected before starting another
session, even when it contains no frames.

## Locking and snapshot collection

Sensor and consumer lifecycle methods belong to their owner thread. Each source
has its own mutex for its queue, sequence, progress, and availability. A normal
publication takes only that source's mutex, then shared collector coordination.
Independent sources can publish concurrently. A small separate mutex protects
global byte/frame reservations; another protects bounded loss reports.

Lifecycle changes, statistics snapshots, global overflow eviction, and batch
snapshot/commit use exclusive coordination. This excludes publications from
all sources without taking each source mutex. Overflow releases shared
coordination before requesting exclusive access, while retaining its source
mutex to prevent another publication from that source overtaking it. It then
validates the frame again because collection may have changed the state.
Lock order is consumer, source, coordination, then budget or loss journal.
Source lookup briefly takes coordination before acquiring any source mutex;
source addresses stay valid for the collector's lifetime.

Publication uses separate helpers for metadata validation, queue insertion,
and recording valid frames dropped by the memory limits. The initial attempt
returns a named result: accepted, rejected, or needs eviction. Only the last
result requests exclusive coordination. It leaves sequence and progress
unchanged until the frame is revalidated and either retained or reported lost.

Collection has three stages:

1. Under exclusive coordination, choose a proposed seal and copy references to
   eligible immutable frames. Record each source's last observed sequence.
2. Release coordination. Sort those references and deep-copy the payloads.
   Producers, availability updates, and overflow handling continue throughout.
3. Under exclusive coordination, shorten the proposed seal if necessary to
   leave new arrivals for the next snapshot. Copy pending diagnostics, then
   consume only snapshot frames that remain queued and advance the seal.

No payload clone or sort runs under coordination or a source mutex. A snapshot
keeps evicted originals alive while they are being copied. At commit, copies of
evicted frames are excluded from the result and their gaps are delivered.
Copies excluded from the result and the snapshot references are released outside
coordination. This preserves the global oldest-frame eviction rule without
making producers wait for a consumer's payload copy.

A copy failure leaves its destination and the committed seal unchanged. It does
not undo independent publications, overflow, or loss reports. A session cannot
be replaced while a snapshot exists. If shutdown happens during copying, that
batch keeps its original open-session marker; the next collection returns the
final closed batch.

### Adding sensor types

Use `TypedFrame<Payload>` and the manager-bound `SensorOutput` for ordinary
value-owned payloads. They provide independent copying, common frame metadata,
and storage accounting. A driver still supplies ordered sequence numbers,
measurement intervals, and valid progress. See [Adding a sensor](adding-sensors.md)
for the adapter contract and examples.

`stop()` must join every producer and drain callbacks, including after a partial
startup failure. The clock, registry, and collector must outlive the manager;
construct the consumer before the manager if relying on reverse destruction to
stop sensors before the consumer's final drain.

## Verification

Install the [Pi dependencies](./index.md#build-and-run), then run the native checks:

```sh
cmake -S pi -B /tmp/robo-twin-collection -DCMAKE_BUILD_TYPE=Release \
  -DROBO_TWIN_WARNINGS_AS_ERRORS=ON -DBUILD_TESTING=ON
cmake --build /tmp/robo-twin-collection --parallel
ctest --test-dir /tmp/robo-twin-collection --output-on-failure
```

Collector tests cover overlapping intervals, exclusive boundaries, ordering
across batches, global eviction, bounded diagnostics, failed-copy retry, stalls,
late recovery, invalid metadata, and concurrent producers. Manager tests cover
partial startup rollback, final callback draining, repeated sessions, payload
preservation, and a LiDAR service reconnect through the full collection path.
Concurrency tests pause a payload copy while publishing, evicting, reconnecting,
reading statistics, and closing the session. They also pause one publisher
inside its source lock and verify another source can publish independently.
Extension tests add a fixed-size IMU payload without changing collector code and
verify independent copies of dynamic LiDAR payloads. Hardware procedures are in
the [LiDAR driver guide](lidar-driver.md#verification).
