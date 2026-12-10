# Simulation environments

Select **Simulator**, then open **Scenario setup** in the dashboard's Manual drive
widget or on `/manual`. Choose **Environment** and press **Apply scenario** to
validate it together with the starting pose and sensor settings. The selector
lists the native catalog. It is unavailable while disconnected or loading, and
hidden for the physical robot.

Changing the environment starts a new run: driving is released, old scans and
odometry are cleared, and the replacement world finishes **ready** at time zero.
Press **Start Simulation**, then enable driving again. All connected viewers see
the same selection. **Reset** retains the selected environment and restores its
accepted initial state, again waiting for Start. Reloading a browser preserves
the selection because the robot runtime owns it.

## Built-in environments

Dimensions below describe floor sizes and wall centre lines. Walls are 0.2 m
thick and 1 m high, so usable clearance is measured from their inner faces.
Coordinates are world metres: +X right, +Y up, heading counterclockwise from +X.

| ID | Display name | Layout |
| --- | --- | --- |
| `default_room` | Open room | Existing 6 × 6 m floor, walls centred at x/y = ±3 m, one 0.5 × 0.8 m box centred at (1.5, 0). |
| `corridor` | Corridor | 8 × 1.8 m floor; side walls centred at y = ±0.9 m give 1.6 m clear width. |
| `three_rooms` | Three rooms | 10 × 8 m floor; two north rooms and one south room connected by a central corridor, with four furniture obstacles. |

The third layout has outer wall centres at x = ±5 m and y = ±4 m. Its corridor
runs along X with 1.6 m clear width. Two 1.4 m doorways at x = −2.5 m and +2.5 m
lead north; another at x = 0 leads south. A partition at x = 0 separates the north
rooms. Furniture includes rotated boxes to exercise angled LiDAR returns and
footprint clearance. Doorways and the origin remain unobstructed.

Physics collisions, LiDAR geometry and the viewer all use the selected SDF.
The viewer reads the resulting `simulation.scene` metadata; it has no independent
room coordinates. See [Simulator view](simulator-view.md) for layers and zoom.

## Starting-pose validation

Selection validates the configured starting pose, rather than the robot's current
driven position. Built-in defaults start at (0, 0, 0). A planar pose supplied by
the startup SDF is retained when changing environments. Starting-pose inputs in
the browser are described below.

Open **Scenario setup** in the simulator controls. Enter X/Y in metres and heading
in degrees (−180° to +180°). World +X points right, +Y points up and positive
heading turns counterclockwise. Editing draws a dashed footprint without moving
the robot; clearance is checked by the native simulator on **Apply scenario**.
A valid pose releases driving, starts a new run at time zero and waits for Start.
Reset and environment changes retain this configured pose. A rejected edit leaves
the current run intact. Encoder odometry still starts at (0, 0, 0); its starting
world transform changes only the viewer placement.

The native validator checks finite pose values, the complete rotated robot
footprint against a finite floor boundary, and overlap with every supported solid
collision. Checking only the robot centre would allow a body corner through a
wall. The footprint must fit within one finite rectangular floor; separate floor
planes are not combined into a floor union. Invalid selections name the boundary
or obstacle problem and leave the
previous run, measurements and valid configuration unchanged. Unknown IDs and
unreadable or malformed environment files are also rejected before teardown.

The new world must establish working physics and sensors before becoming ready.
A hardware initialization failure marks it failed and prevents Start; it cannot
silently continue with the old world's geometry.

## Add an environment

`simulator/scenarios/environments.json` is the versioned catalog:

```json
{
  "version": 1,
  "template": "default.sdf",
  "environments": [
    {"id": "default_room", "name": "Open room", "file": "default.sdf"},
    {"id": "corridor", "name": "Corridor", "file": "corridor.sdf"},
    {"id": "three_rooms", "name": "Three rooms", "file": "three_rooms.sdf"}
  ]
}
```

Each entry names a local `.sdf` file in the same directory. Its ID must match
the SDF world name and be unique. The SDF describes dimensions, floor boundaries,
obstacles and their initial poses. The catalog supplies the display name. Keep
visual and collision geometry aligned because GPU LiDAR observes visuals.
Supported shapes and transform limits are described in the
[viewer geometry reference](simulator-view.md#one-source-of-geometry).

The corridor and three-room files contain environment geometry only. The loader
reuses the template's robot, LiDAR settings and world systems, then applies
`config/robot.json`. Robot and sensor tuning therefore stays in one place.
Catalog and template are captured at startup. Selection reads and validates the
chosen geometry once; the worker uses those accepted bytes. Reset restores the
accepted world without rereading files. Restart after changing the catalog,
template or robot profile.

Native startup can select a built-in file directly:

```sh
./simulator/build/robot_runtime --hardware gazebo \
  --profile config/robot.json --world simulator/scenarios/three_rooms.sdf
```

An explicit custom world outside the catalog keeps its own world systems and
LiDAR settings and appears as a single environment; the startup robot profile
still applies. Local Compose and production
images include the catalog and built-in SDF files together.
For an external bind mount, make the catalog, template and environment files
readable by the container user (for example, file mode `0644`).

## Verification

Native checks exercise footprint clearance, transformed solids, retained starting
poses and actual Gazebo world replacement. API acceptance covers all three
environments, reset/reconnect, invalid IDs and files, control release and a pose
that fits the open room but overlaps a corridor wall. Real LiDAR checks distinguish
the three-room corridor partition from the open doorway into the south room.
Browser acceptance switches all three environments, makes short movements, checks
live measurements, and verifies shared selection, reset retention and mobile layout.
It does not drive the complete doorway route or to the corridor wall. The separate
blocked-wheel browser case still checks actual contact highlighting and encoder
drift at the default room's obstacle.

## WBH teaching floor
 `wbh_floor` (**WBH floor**) is a hand-traced, simplified version of the floor
plan provided by the team for Columbot's Wibauthuis teaching floor. The
[furnished plan](assets/wbh-floor-plan.png) supplies furniture and door
positions; the [wall-only reference](assets/wbh-wall-reference.png) helps
disambiguate open areas, without overriding dashed fire lines in the furnished
plan. It is a SLAM test world, not a surveyed building model. The committed
source is
[`layouts/wbh_floor.json`](https://gitlab.fdmci.hva.nl/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/-/blob/fe6bbf94/simulator/scenarios/layouts/wbh_floor.json): all
coordinates, dimensions and door offsets there are **metres**. The simulator
build requires Python 3 and generates `simulator/scenarios/wbh_floor.sdf` next
to the catalog. To build just the world, configure the simulator and run
`cmake --build simulator/build --target wbh_floor_world`. The generator uses
only the standard library and can also be run directly with
`python3 simulator/tools/generate_wbh_floor.py`. Docker images and CI test
artifacts carry the generated SDF. Each named wall is a hand-traced
centreline; open-door intervals split it into collision boxes. Visuals have
identical poses and sizes. The result has **262 wall boxes**, **62 opened
doorways**, **21 retained closed doors** (9 stair entrances and 12 lift
entrances), and **508 original furniture boxes** across 22 yellow teaching rooms
and the open study/office areas. Door counts include simplified toilet cubicle
entrances. Unmarked shafts are enclosed. There are **916 scene obstacles**,
including 146 boxes for 68 hallway and open-area objects, within the gateway
limit of 2,048. Long straight walls are single segments between openings.
Classroom desks are individual boxes. The gateway allows five seconds for
scenario validation.

![WBH environment in the browser viewer](assets/wbh-simulation.png)

### Scale and coordinates

The supplied raster is 1497 × 822 pixels. Its small conventional door arcs span
roughly 15–17 pixels: a 0.9–1.0 m doorway implies about 0.053–0.067 m/pixel.
Toilet cubicle modules span approximately 17–19 pixels (about 1.0–1.15 m), desk
modules about 10–12 pixels (about 0.6–0.75 m), and individual stair flights
about 23–27 pixels (about 1.4–1.6 m). These independent cues support **0.060
m/pixel**. The trace uses that scale, with 0.2 m wall thickness in place of
raster stroke width. Most room doors are simplified to 1.08 m, and small cubicle
doors to 0.78–0.84 m; larger paired openings retain their wider gap.

The exterior polygon covers about 3,764 m² after the northeast void is excluded;
subtracting the central void leaves about 3,524 m². Removing stair, lift and
service cores brings this to about 3,100 m² before internal wall footprints.
This is within roughly 5% of the team's approximate 3,250 m² usable-area cue,
without forcing the scale to match an area whose inclusion of cores/walls is
unknown. Pixel reading and the lack of a dimensioned survey remain
uncertainties.

Pixel (600, 650) maps to world (0, 0); +X points right and +Y points up on the
plan. The default **start pose is (0 m, 0 m, 0 rad)** in the broad southern
corridor, below the central study area. Its whole 0.25423 × 0.26 m CAD-profile
body has clear space. The finite floor plane is 90 × 50 m, centred at (8.91,
14.46). It covers the complete building with a small margin; exterior walls keep
the robot out of that margin. Environment selection retains a user's configured
starting pose, so return to (0, 0, 0) if a pose from another world falls inside
a WBH obstacle.

### Interpretation and LiDAR geometry

All traced ordinary doors are gaps without door leaves or swing arcs. Stairwell
and lift entrances remain solid, including the doors between study areas and
cores. Both large crossed rectangles are inaccessible voids: the central atrium
has four closed walls; the northeast atrium is bounded by the reentrant exterior
walls and a closing wall along its northern edge. The shared rectangular ground
plane continues beneath inaccessible cores and voids, as required by the
validator; there is no route onto it from the floor. Small crossed boxes are
enclosed service shafts. No dotted/dashed line anywhere generates geometry. This
includes the entire horizontal division between the purple study areas, the
bottom edge of the lower purple study area, the lift-lobby entry lines and the
corridor divisions beside the dark-blue bars. These omissions are recorded in
the layout JSON.

Yellow room partitions are kept even where the raster uses a faint line. Toilet
fixtures are simplified to cubicle partitions with open entrances, not
individual sanitary fittings. The small yellow meeting rooms beside the north
stair, the two east-wing meeting rooms and the short west-wing meeting room are
treated as classrooms. Orange/purple desks are representative groups; their
furniture is not a literal inventory. Ambiguous narrow marks are not invented as
additional doors into closed cores.

Teaching furniture follows the plan’s rows, U-shaped seminar layouts, grouped
tables and small meeting rooms; teacher desks and study tables include slight
rotations. Furniture is solid from ground to 0.75 m. Standard desk rows leave
about 0.42 m clear between rows and 0.72 m between columns, with larger central
aisles for the 0.26 m wide robot. The two dark-blue bars in the south corridor
are modeled as low solid features. Hallway furniture sits mainly along corridor
margins, with clusters near lift and stair approaches and longer gaps between
clusters. The layout adds 12 round bins, 10 square bins, 14 potted plants, 14
benches, four cabinets, two lockers, four coat racks, a water dispenser, five
pillars and two recycling stations. The round bins and pots use four overlapping
boxes to form each octagonal footprint. All added objects are solid from the
floor through the scan height. Door approaches and fire separation passages
retain clear space. Both full-floor benchmark waypoint lists match the previous
world, with at least 0.41 m between their centrelines and the added objects.

Walls extend from ground to 1 m. With the CAD profile, the configured chassis
centre is at 0.0939 m and the provisional optical offset is 0.0589 m, giving an
initial scan height of about **0.1528 m**, before physical settling. See [CAD
mounting notes](CAD/README.md#lidar-mounting). CPU LiDAR intersects 3D collision
boxes in `cpu_lidar.cpp`; both walls and furniture cross that plane. GPU LiDAR
uses the matching visuals. No sensor or viewer geometry is separately
hard-coded.

The `wbh_floor_physics` test loads
the catalog and real Gazebo world, checks every open and retained closed-door
centre with the footprint validator, checks live wall/table returns, drives
through a south classroom door, and drives into a west stair door and central
void boundary to verify physical blocking. It also prints a stationary RTF/CPU
comparison against `three_rooms`. Environment-switch tests include WBH; the
browser selection test checks all 916 rendered outlines and mobile overflow.

### Runtime cost

CPU LiDAR first rejects surfaces whose enclosing sphere is beyond the scan range,
then transforms the ray basis once per surface per 40-sample capture. This keeps
all furniture and wall geometry while avoiding repeated quaternion transforms.
The existing CPU/rendered distance-geometry tests cover the same scan semantics.
A RoboForge smoke measurement (i7-5557U, CPU LiDAR, 1× pacing, mapping disabled,
three simulated seconds per stationary sample) measured RTF 0.996 / 82.7% of one
CPU core for `three_rooms` and RTF 0.861 / 103.5% for WBH. Before the distance
filter and transform reuse, WBH measured RTF 0.732. These are short runtime
measurements, not full-floor mapping benchmarks; the detailed floor runs slightly
slower than real time on that host. No world detail was removed to improve them.
