# Simulator view

The dashboard's **Manual drive** view and `/manual` use the same movement
viewer. With **Simulator** selected, it draws the loaded world and every
supported solid collision at its world position. The solid robot is Gazebo's
measured pose; the dashed marker is independent encoder odometry. The view never
advances physics or generates poses.

## Layers and camera

Click **Map layers** above **Robot movement and LiDAR** on either screen to
show or hide overlays.
The panel stays open while you change layers; each full checkbox row is clickable.
Layer controls are separate from
**Map controls** below the manual-drive map. Environment, robot, odometry estimate,
trajectory, LiDAR points, sensor origin,
sensor directions, sensor ranges and coordinate axes can each be toggled. Changing
layers does not send a command or change simulation time. Directions and range
rings start hidden to keep the default view readable.

A grid square represents one metre. The labelled scale bar uses a readable 1–2–5
metre interval appropriate to the zoom level. All shapes use the same
40 SVG units per metre, with +X right and +Y up. **Zoom in** and **Zoom out** change
the camera only, between 25% and 600%; **Fit room** restores the view enclosing
the environment at 100%. The
camera does not resize when measurements arrive or the robot moves. A 12 m range
ring therefore cannot shrink the room. Zoom is retained through pause, resume and
reset of the same room; a different room identity starts fitted to its geometry.

Amber dots are valid LiDAR returns. Amber crosshairs locate the sensor; the arrow
shows its forward direction. Direction lines sample every twentieth measured ray
for readability. Inner and outer circles show the configured minimum and maximum
range. Measurements use the scan's captured sensor pose, including when an older
scan is selected. A zero range or quality means no usable return under the existing
sensor contract: it does not identify whether the cause was no hit, invalid data,
or an [injected dropout](simulator-disturbances.md). These samples add no obstacle points. The count is
shown separately, and an absent scan is labelled unavailable. Stale scans remain
explicitly labelled as last received.

Red outlines mark actual chassis contact with a solid obstacle. Contacted solids
are highlighted red and named in **Collision** feedback. Normal wheel/floor
contacts are excluded. **No body contact** means contact feedback is available and
empty; **Collision feedback unavailable** means it is absent or stale. Physics
pause holds its final contact snapshot. Reset clears the old run's contacts.
Historical scans and **Pause position display** hide live contact feedback, so a
held pose cannot be presented as currently colliding. Sensor diagnostics and world
geometry are hidden when the physical robot is selected.

## One source of geometry

The Gazebo adapter parses the exact configured SDF string that it loads, after
applying the robot profile. It resolves SDFormat model, link, collision and sensor
poses, including `relative_to` frames, and exports collision outlines in world
metres. Bounds enclose the floor footprint and all exported solids. Stable solid
identifiers are scoped SDF names such as `room::walls::north` and
`obstacle::box::box`; contact IDs refer to these same solids. LiDAR mount pose and
range limits come from that SDF, rather than browser or Python constants.

The shared C++ runtime sends `simulation.scene` once per connected client and run,
after its lifecycle marker. It replays the scene after reconnect or reset. The
current measured robot pose and motion also replay while physics is paused or
awaiting Start; reconnecting does not advance the world. The
backend validates and caches the event without rebuilding geometry, and clears
it on a source change, new run or native disconnection. Scene and contact events
are accepted only through the selected runtime, not the raw sensor-ingest socket.
See the [API contract](application/api.md#simulation-scene).

Scene outlines show the initial poses of top-level models with horizontal box
solids and upward horizontal floor planes. CPU LiDAR follows the current Gazebo
link poses when physics moves a model or a world command teleports it. The scene
reader supports box yaw rotations and arbitrary translations. It rejects nested
models, initially tilted solids and other solid shapes. World identity and control-service paths use the loaded SDF world name.
The [environment selector](simulator-environments.md) provides an open room,
corridor and three-room layout. Their IDs and display names travel in the scene's
`environments` catalog. The required robot/chassis/LiDAR naming remains the
hardware contract; initial poses are validated against the selected geometry.

Contacts are read directly from Gazebo's `ContactSensorData` component on the
chassis collision. The Physics system fills it from the actual last physics step;
no extra contact plugin, velocity heuristic or odometry divergence is involved.
This follows the [Gazebo 10 Physics implementation](https://github.com/gazebosim/gz-sim/blob/gz-sim10/src/systems/physics/Physics.cc).

## Verification

The native scene check uses an asymmetric fixture with independently rotated
model, link/frame and collision poses and an offset LiDAR mount. Real Gazebo checks
verify obstacle contact, normal floor-contact exclusion, pause retention and reset.
API checks load a renamed world with changed collision sizes and transforms,
exercise reset/reconnect/source changes, and reject forged raw TCP scene/contact
events. Browser checks cover actual room outlines, independent layers, stable
zoom while moving/turning, pause/reset synchronization, collision highlighting,
source isolation and narrow-window layout. Existing robot-profile and encoder
odometry end-to-end checks remain part of the same suite.
