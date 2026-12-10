# LAS maps and timestamp registration

The Maps header has **LAS / MCAP** views. Switching views preserves each open
file and its current zoom/message position.

## MCAP view

Select **MCAP**, then open or drop a `.mcap` recording (up to 32 MiB). The backend
reads it for a transient preview; it is not stored or fed into live telemetry.
Choose a channel and use **Message timeline** to inspect recorded messages.
JSON and CBOR messages are decoded; this project's recorded LiDAR messages also
show sensor-frame scans. This does not rerun SLAM or turn raw recordings into an
accumulated map. Other message encodings, including ROS CDR, show metadata only.
Zstd and uncompressed MCAP chunks are supported; LZ4 is not currently supported.

`POST /api/maps/mcap/preview` accepts the original MCAP body. Preview is bounded
to 2,000 retained messages / 8 MiB of message preview data, 64 MiB decoded input, and one
concurrent parser. Larger valid recordings report truncated previews and retain
total channel/message counts. The original local file is unchanged. LAS files
continue to be read locally in the browser, without an upload.

## Inspect a LAS map

Open **Maps** and select a server map, drop a file onto the viewer or choose
**Open LAS file**. The browser accepts uncompressed LAS 1.0–1.3, point formats
0–3, up to 256 MiB. Local LAS files stay in browser memory until the page
closes. The MCAP tab has its own upload and size limits.

Use the inspector to see the point count, dimensions and elevation range.
Select a coordinate unit only if you know it from the source. That setting
labels the axes and dimensions without converting the coordinates. The toolbar
and keyboard controls let you pan, zoom, fit the map and enter fullscreen.

The viewer samples up to 100,000 points at a deterministic stride. Colour by
height or intensity to inspect the sample. For timestamp playback, the original
point indices identify the matching entries in the session manifest.

## Inspect point groups and wall candidates

**Cluster points** colours nearby XY points by DBSCAN group. Neighbor distance
and minimum nearby points determine which points form a group. You can run
clustering independently of edge detection and line fitting.

1. Choose a **Grid spacing** in map units and select **Detect edges**. Red marks points in occupied grid cells bordering an empty cell.
2. Set the minimum line length and maximum gap, then select **Draw and join lines**. The worker fits straight segments to the boundary points using RANSAC and joins nearby endpoints into purple paths.
3. If a purple path crosses an opening, reduce the maximum gap and run the fit again. Sparse or curved features can appear fragmented. These paths are for inspection and do not change the saved map.

The LAS reader in `apps/web/app/las.ts` validates headers, record lengths and
coordinates. The worker in `las.worker.ts` owns the sampled data, edge mask,
line fitting and path joining. The route draws the results using coordinates
relative to a local origin to retain precision in survey maps.

## Server maps

Map saving is automatic in the backend, with one `MapCapture` implementation for
simulator and physical robot telemetry. No browser needs to remain open. The
backend checkpoints each nonempty native `slam.map` estimate as LAS. Run ID,
sensor session and source separate maps; each accepted drive-control session also
gets a unique capture ID, so successive drives cannot overwrite earlier drives.
Stop, control disconnect and timeout all finish through the same path. The last
in-flight mapper result is accepted for two seconds after a drive ends. These
drive checkpoints contain the mapper's accumulated run map; they do not reset the
SLAM graph on each control lease. Simulator pause keeps the same run; reset or a
new sensor session creates a new map.

The current native output is a **2D occupancy grid**, not a dense point cloud.
Automatic LAS 1.2 / format 0 files contain the centres of occupied cells, at Z=0
in the estimated map frame, in metres. They do not use simulator ground truth,
commanded motion, free/unknown cells or invented intensity/acquisition times.
No per-point timestamp sidecar is generated: these are not replayable raw LiDAR
captures. The inspector labels this representation; its map-type `(i)` help explains that
these are occupied-cell centres, not raw LiDAR returns. **Map history** steps
through complete saved SLAM snapshots. Original sensor data remains
in MCAP when raw recording is configured.

By default, files go in `RECORDING_DIRECTORY/maps`, or `data/maps` in standalone
development. Compose persists them in a named volume; the preview stack has its
own map volume. Set `MAP_DIRECTORY` to override the writable destination, or set
it to an empty string to disable saving and server listing. No recording-upload
token is needed to save maps. A separate `*.map.json` holds source/run metadata;
it is not a timestamp sidecar. Existing manually exported LAS/sidecars can also
be placed in this directory. Back up this directory separately from raw MCAP.

Disk work runs in a background thread, coalescing pending updates to the same
capture. Each file is synced and atomically replaced; shutdown drains pending
checkpoints. At most eight distinct captures wait for writing; overload or disk
failure is reported through `/api/status.maps.error`, the dashboard warnings and
the Maps sidebar, not treated as successful saving. Previously committed files
are retained. Hard process/power loss can lose the latest pending checkpoint.
This captures estimates delivered to the backend, not offline SLAM history;
the robot must be connected with mapping enabled and valid measured sensors.
Runs without occupied cells cannot produce a nonempty map.

These read endpoints have the same public visibility as live telemetry, not the
bearer authentication of raw recordings. Do not point `MAP_DIRECTORY` at a private
archive or expose the robot's upload token to the browser.

`GET /api/maps` returns `{configured, error, items: [{name, bytes, hasSession}]}`.
Automatically saved items also have `source`, `runId`, `savedAt`, `units` and
`representation`, plus `hasProgress` when saved snapshot history exists.
The sidebar refreshes every five seconds, newest saved maps
first, and opens the newest map if none has been selected. Polling does not
replace a map the user already opened. **Refresh maps** reloads the list on demand.
Rows show source and saved date/time once, with size and map type below; the
filename is shown when source or date metadata is missing.
`GET /api/maps/{name}/las` serves a selected file; an optional sibling
`room.session.json` for `room.las` is served by
`GET /api/maps/room.las/session`. Filenames must start with an ASCII letter or
digit and otherwise contain only ASCII letters, digits, dots, underscores and
hyphens (up to 128 characters before `.las`). Symlinks, directories and oversized
LAS files are not listed. Downloads enforce the LAS/sidecar size limits.

Selecting a server map uses the same Web Worker LAS parser as local files. Its
sidecar, if present, is automatically checked with the existing hash, point-count,
clock and timestamp validation before replacing the current map. Invalid exports
leave the previous map and replay intact. Maps without snapshot history or
timestamp sidecars remain static.
Registration verifies the file/manifest pairing, not raw archive membership.
No telemetry or control connection is opened.

This does not convert raw MCAP to LAS. Replayable raw point clouds still need
an exporter with measured acquisition timestamps, not occupancy-grid checkpoints.

## Map history

New automatically saved captures retain gzip-compressed LAS snapshots under
`.history/<map-name-without-extension>/`, indexed by a `*.progress.json` manifest.
The manifest stores the measurement clock, ordered scan-start nanoseconds and
the union of all saved bounds. Back up both the index and `.history` with the
latest LAS and map metadata. Restarting the backend appends to existing history;
duplicate or older estimates do not create extra steps. There is a 20,000-snapshot
manifest limit; exceeding it reports a save error rather than silently truncating
history. Background checkpoint coalescing can skip intermediate estimates.

`GET /api/maps/{name}/progress` returns `{version: 1, clock, timesNs, bounds}`.
`GET /api/maps/{name}/progress/{time_ns}/las` serves one immutable snapshot with
HTTP gzip encoding; the browser decompresses it before using the normal LAS worker.
Only timestamps present in the capture's validated manifest can be retrieved.

Selecting a capture initially shows its latest indexed snapshot. The **Map history**
panel steps through those snapshots; drag its slider, use its arrow keys, or
select **Start** / **Latest** to seek.
Time is seconds since the first saved snapshot, computed from the original decimal
nanosecond strings,
not file order or upload time. One saved snapshot produces a disabled slider.
Pan, zoom and overall framing stay fixed while seeking. Earlier maps can restore
points that later disappeared or moved after SLAM corrections: this is not a
percentage reveal of the final point cloud. No measurements are interpolated.
Failed requests retain the last displayed map and reset the slider to its step.

Older static captures and local LAS files do not contain earlier map states;
their history cannot be reconstructed by this slider. Timestamped local/raw LAS
**Session replay** remains a separate feature below. Timestamp registration is
available for loaded LAS files without snapshot history, including eligible files
that already have a session manifest; the registration action is hidden while
viewing saved **Map history**. Reopen an actively growing server capture
to load its newly saved steps; list polling does not change the selected history.

## Register a map against its recording

A map is a derived view of a recording, **not a replacement for the recording**.
Open the LAS file, then choose **Register session timestamps** and select its JSON
sidecar (maximum 32 MiB). Registration requires the original recording identity,
clock and one timestamp for **every original LAS point**, not just sampled points.
The SHA-256 of the entire LAS file and point count must match. Timestamps are
decimal uint64 nanosecond strings: never send nanoseconds as JavaScript numbers.

Example for a LAS containing exactly three points:

```json
{
  "version": 1,
  "robotId": "robo-twin",
  "recordingId": "0123456789abcdef0123456789abcdef",
  "source": "simulator",
  "clock": "simulation",
  "status": "completed",
  "startNs": "10000000000",
  "endNs": "13000000000",
  "lasSha256": "<64 lowercase hexadecimal characters: SHA-256 of this LAS>",
  "frame": "map",
  "units": "metres",
  "pointTimeNs": ["10000000000", "11000000000", "12000000000"],
  "gaps": [
    {"startNs": "12500000000", "endNs": "13000000000", "reason": "LiDAR unavailable"}
  ]
}
```

Replace the illustrative hash before use. `source=robot` requires
`clock=monotonic`; `source=simulator` requires `clock=simulation`. Start/end and
every point/gap timestamp use that recording's original measurement clock, not
file creation, upload or browser time. Duration must be positive and at most 104
days. Point timestamps need not be sorted: LAS spatial sorting must not alter
their index association. Reordering/reprojecting/exporting a LAS requires a new
matching sidecar and hash. The hash binds bytes, not trust: local registration does
not authenticate or verify that a recording exists on the backend.

The exporter must propagate original acquisition timestamps through transforms,
merges and filtering. Do not assign time from LAS point order, upload time or a
uniform distribution over scan duration. Existing raw LiDAR frames record
`startNs`/`durationNs`, not individual firing offsets. Exact per-return timing
therefore still requires sensor/collector support; scan timestamps must not be
misrepresented as exact per-point firing times. Untimed maps stay static and
cannot be registered for replay. LAS GPS Time is not automatically converted:
GPS week/adjusted GPS time is not the runtime's monotonic/simulation clock.

## Playback behaviour

Registered maps expose a timeline, play/pause, restart and 0.5×/1×/2× speed.
At time `t`, only points with acquisition time at or before `t` appear. Seeking
backwards recomputes visibility; points from the future disappear. Sampling does
not change acquisition times. Positions remain the stored map coordinates; this
does not reconstruct historical SLAM loop-closure revisions.

Recorded gaps are listed and announced when the playhead enters them. Previously
captured points remain visible during gaps as an accumulated map, not fresh
measurements. Interrupted/incomplete status remains explicit. **Session replay**
identifies timestamped playback; **Back to live** navigates to manual view.
**Playback speed** selects 0.5×, 1× or 2×. This route does not create
telemetry/control WebSockets, import drive hooks or send robot commands.

## Remaining session story integration

Automatic static SLAM-map saving is implemented. Full raw-point session replay
still requires the work below. Existing MCAP capture preserves raw sensors,
context, gaps and durable segments when recording is configured.

1. A producer/exporter that emits LAS plus timestamp sidecars tied to the durable
   recording, with per-return timing captured upstream where available.
2. Persisted map-to-archive registration and authenticated archive reads. The
   read-only map API above publishes LAS/sidecars, not raw MCAP or a
   verified archive association. Do not expose the robot upload bearer credential.
3. Session overview with date/start/duration/source/status, using archived context
   and segment coverage rather than browser state.
4. One replay clock for LiDAR, recorded pose, odometry, status, map geometry and
   calibration; never replay historical packets into the live telemetry service.
5. Real robot/simulator end-to-end qualification for capture start/end, restart,
   interruption recovery, disk/quota errors and control latency. This UI does not
   change or establish these guarantees.

## Checks and sources

`npm run test:unit` checks LAS validity, precision, sampling and timestamp/hash
registration. `tests/e2e/mocked/las-maps.spec.ts` covers opening a capture, timeline
registration, server map loading, invalid sidecar recovery, playback controls,
corrupt-file recovery, mobile sizing and absence of control WebSockets.
`apps/backend/tests/test_maps.py` covers listing, downloads, size limits,
configuration errors and path/symlink restrictions. `test_map_capture.py` checks
LAS geometry, both source types, successive drive sessions, stop/disconnect,
reset/restart retention, empty/stale estimates and atomic-write failure.
Run with the normal Playwright stack or `E2E_BASE_URL`
pointing to a disposable frontend server; this test requires no robot backend.

Sources: [LAS specifications (ASPRS)](https://www.asprs.org/divisions-committees/lidar-division/laser-las-file-format-exchange-activities),
[loaders.gl LAS loader](https://loaders.gl/docs/modules/las/api-reference/las-loader),
[MCAP specification](https://mcap.dev/spec), and this repository's
[recording clock/format contract](../pi/recordings.md#format).
