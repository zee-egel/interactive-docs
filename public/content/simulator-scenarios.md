# Saved simulation scenarios

Click **Scenario setup** on Manual drive or the dashboard to open its modal. Its **Scenario** selector
lists built-in presets and your browser-saved scenarios. Selecting one creates a
fresh run at time zero and waits for Start. Physical robot mode has no scenario controls.
Close with **Close**, Escape or a click outside the modal. Keyboard focus stays
inside while open and returns to the setup button on close. Closing retains
unapplied form edits; Apply or Save is still required to change the run.

To create a scenario without JSON, enter a name, choose the room and starting pose,
and optionally open **Advanced sensor settings**. These expose the random seed,
LiDAR noise/bias/dropouts and each AS5600 channel. Missing readings and proportional
range noise are percentages in the UI; JSON stores their fractions from 0 to 1.
**Apply scenario** validates all edits together and resets to Ready. The dashed
footprint previews pose edits in the currently active room; changing the room
is validated on Apply.

**Sensor noise** is checked by default. Uncheck it and Apply to disable added noise,
bias and missing readings for LiDAR, encoders and IMU. Settings remain available
when re-enabled, and the switch is included in saved/exported scenarios.

**Save scenario** applies and validates the edits, then stores a copy in this
browser's local storage under `robo-twin.scenarios.v1`. Saving an unchanged active
scenario does not reset the run. The scenario name identifies a saved copy;
saving the same name replaces it. Copies survive reloads and are shared between
tabs on the same origin, but not between devices, browsers or sites. **Remove
saved copy** removes the active scenario's browser copy without changing the run.
Storage failures are shown and never reported as a successful save.

**Export active JSON** downloads the validated active initial configuration to
the browser's download location. Apply pending edits before exporting.
**Load scenario JSON** restores a shared file into a fresh Ready run; use Save
afterwards to retain it in the selector. JSON remains the portable backup format.

The version 1 file contains `name`, `environmentId`, `startingPose` and `sensors`.
Positions are metres; heading is radians in −π..π. The sensor block is the same
complete [versioned settings object](simulator-disturbances.md) used by #46:
seed, the `enabled` switch, LiDAR noise/bias/dropouts, three AS5600 channels and
optional IMU settings. Older files without `enabled` default to `true`. JSON editing
remains supported, alongside the form.

Robot definitions are deliberately excluded. Geometry, movement limits, sensor
models and mounts come from the installed profile/template. This scope choice
keeps robot configuration outside scenario loading. Use the same installed
profile when reproducing a run; loading on another profile validates the pose
against that profile's actual footprint.

```json
{
  "version": 1,
  "name": "Corridor test",
  "environmentId": "corridor",
  "startingPose": { "x": -0.25, "y": 0, "heading": 0 },
  "sensors": {
    "version": 1,
    "seed": 42,
    "lidar": { "sigmaM": 0.01, "relativeSigma": 0, "biasM": 0, "dropoutProbability": 0.02 },
    "encoders": [
      { "sigmaDeg": 0, "biasDeg": 0, "dropoutProbability": 0 },
      { "sigmaDeg": 0, "biasDeg": 0, "dropoutProbability": 0 },
      { "sigmaDeg": 0, "biasDeg": 0, "dropoutProbability": 0 }
    ]
  }
}
```

Files are limited to 32 KiB. Unsupported versions, unknown fields, missing
settings, invalid values, unknown environments and invalid starting footprints
are rejected before releasing control or draining sensors. The current run and
configuration remain intact. A valid load releases control, drains the old
sensor sessions and loads physics and sensors before announcing Ready.

Reset retains the loaded settings and seed. Pausing preserves acquisition time;
resetting replays the same addressed sensor-error sequence. Environment or pose
edits retain sensor settings and use the new room name as the configuration label.
Saving records the configured start, even after driving, and excludes browser
drafts, camera zoom, trajectory, current wheel state and command history. It is
an initial configuration, not a checkpoint for resuming a moving robot.

**Default open room** uses measured IMU noise and the existing approximate
LiDAR/encoder settings. The ideal presets disable disturbances. **Noisy corridor** uses the same sensor
test conditions as `config/simulation-stress.json`. **Cornered with a dead encoder**
starts in the three-room corner, removes 60% of otherwise valid LiDAR readings,
adds 0.12 m absolute noise, 3% proportional noise and +0.08 m bias, and removes
every rear-encoder reading. These are deliberately harsh injected conditions,
not calibrated hardware-failure rates.

The real-runtime gateway tests cover round trips on both robot profiles,
dropout effects in actual LiDAR/encoder packets, reset, replacing settings,
invalid-file preservation and physical-mode rejection. Browser coverage exercises
file download/upload, malformed and unsupported files, recovery after errors,
pose/environment display and a narrow viewport. Browser acceptance also creates
scenarios through the form, checks percentage conversion in actual sensor packets,
reloads saved copies, synchronizes tabs, replaces/removes copies and verifies
that rejected poses or broken browser storage cannot silently overwrite saves.
