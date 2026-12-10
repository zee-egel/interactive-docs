# Raw sensor recordings

The shared runtime preserves collected LiDAR, encoder and IMU frames as compressed
MCAP segments before SLAM or dashboard processing. Original values, point order,
missing readings, quality, timestamps, coordinate frames and collector gap reports
remain intact. The backend groups each capture as one retrievable session.
Cameras and interactive playback are separate stories.
Capture covers sensors registered by the hardware adapter; it does not implement
unfinished physical LiDAR/encoder drivers or the diagnostic `lidar` subcommand.

## Setup

| Pi runtime variable | Purpose |
| --- | --- |
| `ROBO_TWIN_RECORDING_DIR` | Persistent writable spool; unset disables capture. |
| `ROBO_TWIN_ROBOT_ID` | Authorized robot identity; default `robo-twin`. |
| `ROBO_TWIN_RECORDING_URL` | HTTPS backend origin without a trailing slash; unset keeps files locally. |
| `ROBO_TWIN_RECORDING_TOKEN` | Shared upload bearer token, at least 16 characters. |
| `ROBO_TWIN_RECORDING_ALLOW_HTTP` | `1` permits a trusted local/container network; otherwise HTTPS is required. |

Set the backend's `RECORDING_DIRECTORY`, matching `RECORDING_ROBOT_ID` and
`RECORDING_TOKEN`, and optionally `RECORDING_QUOTA_BYTES` (100 GiB of raw files by
default). Run one backend process with the archive and SQLite index on a local
persistent volume. Network filesystems and multiple backend writers are unsupported.

All three Compose configurations mount separate spool/archive volumes. Set the
shared `RECORDING_TOKEN` in the ignored `.env`, then restart the services. Without
credentials, capture continues locally with an upload warning. The simulator uses
its private Docker bridge and a spool directory owned by UID 10001.

## Format

MCAP contains versioned CBOR messages with CRCs and Zstd compression. The pinned
library's Fastest preset is Zstd **-5**; it stores unhelpful compression uncompressed.
One worker compresses each segment once. Uploads, retries and backend storage reuse
those same bytes; the uploader holds one buffer bounded to 2 MiB.

Each segment starts with `/recording/context`: robot/recording identity, segment,
original run ID, clock domain, profile/calibration, available scenario, revision,
and a host/measurement clock correlation. Other channels are `/recording/lidar`,
`encoders`, `imu`, `status`, `gaps` and `end` under the same prefix.

Sensor payloads retain uint64 `sessionId`, `sequence`, `startNs`, `durationNs`,
plus `version`, `type`, `sensorId`, `frame` and `data`. LiDAR points are
`[angle_rad, range_m, quality]`; encoder angles are integers/null with signed
`wheelCounts`; IMU keeps native-axis readings, optional magnetometer and temperature.
MCAP envelope times are host Unix recording times. Payload measurement times stay
in their original monotonic/simulation domain. Read file order when loading context;
recording/enqueue timestamps can precede the worker writing the context message.

## Buffering and durability

```text
Collector -> bounded recorder queue -> compressed Pi spool -> authenticated upload
    |                                                              |
    +-> SLAM/live control                                          v
                                                    sync file + SQLite commit
                                                                   |
                           release Pi copy <---- matching durable ACK
```

The separate recorder queue accounts for 16 MiB; allocator/container/codec overhead
is additional. Disk, compression and uploads stay outside the control loop. Files
rotate at a 1 MiB message threshold or two seconds, at record boundaries. Each CBOR
record is limited to 1 MiB. Recording does not alter motion connection-loss safety.

The spool allows 1 GiB. New runs require 600 MiB available quota plus a 256 MiB
filesystem reserve: twice the 300 MiB required for five minutes at **1 MiB/s before
compression**. That rate ceiling and the installed Pi medium still need qualification.
Accelerated simulation can generate more data per wall second.

The receiver authenticates before reading and bounds uploads to 2 MiB, decoded
segments/windows to 4 MiB and concurrent requests to two. It checks MCAP/CBOR,
identity and SHA-256, syncs the immutable file and directory, then commits SQLite
WAL with `synchronous=FULL`. Only a matching durable ACK allows Pi deletion.
Same-content retries succeed; conflicts fail. A retry reconciles a file committed
before its index entry. Old uploads never enter live telemetry.

A durable active marker preserves the next segment identity across restarts, even
when previous files have been uploaded. Recovery writes an interrupted terminal
segment and retains any `.partial` tail locally as possibly missing. Unsynced tails
and writer lag are outside the network-outage guarantee; power-loss durability
requires media validation. Pause keeps the recording; reset drains the old session
and starts another. Shutdown drains copies and writes the expected segment count.
Consumers must check that all preceding segments arrived before declaring completion.

On queue/storage failure, recording reports an error and stops accepting data.
Unacknowledged files remain intact; uploads can drain a full spool. A full archive
rejects uploads without ACK. Nothing automatically deletes retained recordings.
`GET /api/status` exposes queue/spool counters, remaining time at the ceiling,
uploaded segments, approximate encoded bytes and errors. Runtime warnings also
use the existing dashboard warning display; archive startup failure leaves the
live API available and is reported through `archiveError`.

## Retrieve a saved session

These endpoints use the upload's robot-scoped bearer credential and remain
available while the robot is disconnected. Keep the credential in trusted tools/services.

| Request | Result |
| --- | --- |
| `GET /api/recordings?limit=20&offset=0` | Session summaries and `nextOffset`; maximum page size 100. Ordered by first receipt, newest first. |
| `GET /api/recordings/{robot}/{recording}?limit=100&after=-1` | Session summary, original context and a page of indexed segments. Pass `nextSegment` as `after` until it is null. |
| `GET /api/recordings/{robot}/{recording}/segments/{segment}` | Original compressed MCAP bytes, with SHA-256 and attachment headers. |

```sh
curl -H "Authorization: Bearer $RECORDING_TOKEN" "$BACKEND_URL/api/recordings"
```

Set `BACKEND_URL` to the receiver origin. Use a returned `robotId` and `recordingId`
to request its manifest, then download each segment's `url` with the bearer header.
Keep segment order and verify each `sha256` before processing.

Summaries include source, run ID, clock, creation time, captured span, segment
counts, bytes and status. Manifests add original context and per-segment sensor
sequence/time ranges. Time fields are decimal nanosecond strings; other JSON
integers outside JavaScript's exact range are strings too. MCAP bytes are unchanged.
Sessions without sensor frames have a null captured span and duration.

`completed` means a completed terminal manifest and every declared segment are
indexed; otherwise it stays `receiving`. `interrupted` and `incomplete` remain
explicit even when all declared files arrive. `expectedSegments`/`missingSegments`
describe partial sessions. `allSegmentsReceived` means file coverage; collector
gaps remain recorded separately.

Each metadata request uses one SQLite read snapshot. Restart pagination if a
receiving session changes. Downloads check file size and SHA-256. Missing
sessions/segments return 404, damaged or unavailable storage returns 503, and
incorrect credentials or another robot ID return 401.

## Qualification and backup

The endpoint is `PUT /api/recordings/{robot}/{recording}/segments/{segment}` with
`Authorization: Bearer …`, `X-SHA256` and `Content-Type: application/vnd.mcap`.
Catch-up reuses its connection and is paced at 6 MiB/s, leaving overhead above the
4 MiB/s durable archive goodput target. Qualification also requires clearing
300 MiB within 120 seconds while capturing 1 MiB/s. Measure Pi
CPU/memory, bursts, sync latency, control deadlines and the deployed link before
claiming these guarantees.

Use the backend Python environment:

```sh
python tools/recordings.py profile /path/to/archive
python tools/recordings.py backup /path/to/archive /path/to/new-backup
```

Profile reports per-sensor CBOR payload rates and total file rates in measurement
time; it excludes payload-container overhead from sensor rates and does not measure
CPU/network performance. Backup snapshots SQLite, copies its immutable referenced
segments and verifies hashes. Use a new destination on independent storage and test
restore/index integrity. An ACK covers primary storage; scheduling and retention
of independent backups remain deployment responsibilities.

`raw_recording` checks 300 seconds of accelerated synthetic measurements (63,000
frames), exact values, reconnect/restart, lost ACKs and pressure limits.
`raw_recording_runtime` checks real Gazebo capture, pause/reset and shutdown.
Backend tests cover authentication, corruption/bounds, quota/sync failures,
interrupted index commits, session retrieval and restored backups. These desktop checks
do not replace Pi/network or power-loss qualification.

Sources: [MCAP](https://mcap.dev/spec), [encodings](https://mcap.dev/spec/registry),
[SQLite durability](https://www.sqlite.org/pragma.html#pragma_synchronous),
[file/directory sync](https://man7.org/linux/man-pages/man2/fsync.2.html).
