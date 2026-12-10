# System Architecture

## Introduction

The system architecture shows how Robo-Twin's frontend, backend, robot hardware,
embedded firmware, and deployment infrastructure work together. It gives the
team and client a shared view of responsibilities, containment, and communication
interfaces, so the system can be maintained and extended.

The [editable robot architecture](assets/sprint-3-sad.drawio) contains the
**current robot in Sprint 3**, the **target robot at the end of Sprint 4**, and
the preserved **Sprint 1 start architecture**. Server hosting, deployment and CI
have their own [separate diagram](deployment-diagram.md).
Nesting shows containment; typed symbols distinguish hardware, software, data,
files and sensors. Each communication arrow names its protocol and port where applicable.

This **Sprint 3** update is dated **16 November 2026**. Its physical-system status
uses the tested implementation, field reports and the owner's confirmation,
alongside server/documentation revision **`ab6e618b`**. Orange dashed elements
identify planned functions. A selected purchase is distinct
from installed hardware.

The deployment design places the **web, backend and simulator on RoboForge
(AMD64)**. The robot's **Raspberry Pi 5 (ARM64)** runs the C++ runtime from `pi/`
and the separate Astra preview service. The server-image CI migration is complete: web, backend and simulator images
build for AMD64. The Pi retains its ARM64 onboard runtime build.

## Sprint 3 submission

The assignment requires the architecture to be maintained and its MkDocs URL
submitted at least once per sprint. This submission is the **Sprint 3 update**:
the current robot view records what is installed and working; the target view
records the intended end-of-Sprint-4 system. The deployment view records the
completed server/CI split.
Solid and dashed elements distinguish what exists now from what still needs
to be built.

The Sprint 3 plan (`teamdocs/sprint_3_planning.md`) names autonomous mapping,
autonomous driving, depth-camera integration, second-tier hardware and a battery
system as deliverables. The table below records their implementation boundaries;
a planned deliverable is not evidence that the complete feature works.

| Area | Change since the Sprint 2 SAD | Remaining boundary |
| --- | --- | --- |
| Live mapping | Live 2D SLAM works on the physical robot. RTAB-Map consumes LiDAR, measured wheel odometry and calibrated gyro heading; the browser can enable/disable mapping. | No autonomous driving/exploration is functional. Calibrated RGB-D/3D mapping is still a target. |
| Drive and physical sensing | Dashboard → backend → Pi → ESP32 UART driving and measured AS5600 feedback are implemented and tested. Physical LiDAR and MPU-9255 acquisition feed the collector. | The robot can drive, but the installed motors have insufficient torque for useful floor movement. This is a movement-performance limit, not an absent UART or motor-control implementation. |
| Firmware maintenance | The Pi updates the ESP32 application through the installed UART connection, including image verification, boot confirmation and rollback. | One-time bootloader/partition provisioning remains a separate USB operation. |
| Depth camera | The Astra service publishes colour/depth JPEG previews and status over its own authenticated WebSocket. | The preview is outside the C++ collector, raw recording and SLAM. Calibrated RGB-D capture and 3D fusion are not implemented. |
| Stored data | Raw MCAP recording, authenticated session retrieval, completed-map storage, LAS export and LAS/MCAP inspection are present. | MCAP inspection does not rerun SLAM; a saved map is not a resumable RTAB-Map graph. |
| Hosting and delivery | RoboForge is the AMD64 server host; the Pi retains onboard acquisition/control. | The AMD64 server-image migration is complete; ARM builds remain for onboard Pi code. |
| Installed hardware and power | Three old NEMA17-01 motors, TMC2209 drivers and bench power are installed. | Geared NEMA17-05GM motors and battery/BMS operation are planned upgrades. The mechanical upgrade requires renewed drive/encoder calibration and loaded testing. |
| Physical safety | The firmware has command/encoder watchdogs. An emergency-stop button is fitted. | The physical emergency stop is not functional, and there is no working cliff detection. Neither is credited as an active protection in the current view. |

The [Sprint 2 drawing](assets/sprint-2-sad.drawio),
[Sprint 2 exports](assets/sprint-2-sad.svg), and Sprint 1 baseline remain preserved.

### Implementation evidence and revision scope

The architecture describes the tested system rather than assuming that every
installed component matches the latest `main` checkout:

- The [motor/encoder test report](../hardware/motor-testing/2026-11-09/README.md)
  and its [manifest](../hardware/motor-testing/2026-11-09/results/manifest.json)
  identify tested source `37c0c001` and the runtime binary hash.
- The [floor-driving report](../hardware/motor-testing/2026-11-09/loaded-drive/README.md)
  records dashboard control, UART commands and measured encoder feedback at
  source `ab6c3add`. It also records movement limitations under load.
- The [tested Pi–ESP32 bridge implementation and contract](https://gitlab.fdmci.hva.nl/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/-/blob/ab6c3add/docs/firmware/esp32_bridge.md)
  and [Pi UART firmware-update guide](https://gitlab.fdmci.hva.nl/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/-/blob/ab6c3add/docs/firmware/uart-updates.md)
  are retained on the tested firmware branch. The latter records UART-update
  provisioning on 4 November; the owner confirms it works.
- The [uplink investigation](../pi/investigations/2026-11-09-uplink-outage.md)
  records received robot/odometry/camera data on RoboForge on 11 November.
- The owner confirmed installed motors/drivers, bench power, working 2D SLAM,
  absent autonomous operation, and nonfunctional emergency-stop/cliff detection
  for this 16 November update.

`main` at `ab6e618b` still contains an older stub adapter and stale firmware
descriptions. That source-version difference does not make the tested drive,
encoder or firmware-update paths unimplemented.

## Legend

Every component has a type label as well as a distinct symbol. Colours are an
additional cue, so the diagram can also be read without distinguishing colours.

| Symbol | Meaning | Example |
| --- | --- | --- |
| Thick-bordered rectangle, `HW` | Physical hardware, or explicitly abstracted managed hosting | Raspberry Pi 5, operator device |
| Thin rectangular boundary, `VIRTUAL` | Virtual network or container | Compose network, backend container |
| Rectangle with component tabs, `SW` | Executable software or library; software boundaries can contain components | Browser, FastAPI, C++ runtime |
| Folded-corner rectangle, `FILE` | Source, configuration, or built files | SPA bundle, firmware binary |
| Cylinder, `DATA` | Data object; does not imply a database service | Git repository, Docker images, in-memory state |
| Hexagon, `SENSOR` | Physical sensor | RPLIDAR A2, AS5600 encoder |
| Cloud | Abstracted Internet infrastructure | Public network |
| Nested blocks | The outer component contains or hosts the inner component | Linux hosts the Docker network and containers |
| Solid border / arrow | Existing software or selected hardware; connections follow the configured interfaces | React application, Raspberry Pi 5 |
| Orange dashed border / arrow | Planned functionality; the label identifies which | Autonomous navigation, battery upgrade |
| Pink dotted line without arrowheads | Electrical actuation | Motor-driver wiring to the motors |
| One arrowhead | Information flows towards the arrowhead | CI publishes image data |
| Two arrowheads | Information flows in both directions | Commands and telemetry, HTTP requests and responses |

Communication arrows name the application protocol and destination port where
applicable. USB, UART, and GPIO show embedded interfaces where necessary.
In-process calls and Unix sockets have no TCP/IP port. Nesting expresses
containment without a communication arrow. AS5600 acquisition uses I2C through
the PCA9548A multiplexer. Cliff-detection and physical emergency-stop integration
are not operational; their dashed connections show intended safety responsibilities
without inventing a finished interface. Electrical actuation uses a separate
dotted line without arrowheads.

## System Architecture Diagram

Sprint 3 files:
[editable draw.io drawing](assets/sprint-3-sad.drawio) ·
[PNG image](assets/sprint-3-sad.png) ·
[SVG image](assets/sprint-3-sad.svg) ·
[side-by-side PDF](assets/sprint-3-sad.pdf).

[![Current robot architecture on the left and Sprint 4 target on the right](assets/sprint-3-sad.svg)](assets/sprint-3-sad.svg)

The robot comparison excludes the server/deployment detail, which is available
in the [server and deployment diagram](deployment-diagram.md).

### Current robot architecture: Sprint 3

[Open the current robot architecture at full size](assets/system-diagram-current.svg).

This view shows the installed robot and simulation alternative. Drive control,
encoder acquisition, Pi-to-ESP32 application updates and live 2D SLAM work. Low
motor torque limits floor movement. The emergency-stop button is fitted but
not functional, and cliff detection is not working. Selected future upgrades
are grouped separately from the current motors and bench power.

**Gazebo is the simulation hardware adapter inside the C++ runtime.** The
`simulator` container runs `robot_runtime --hardware gazebo`; the physical robot
uses the same application with `--hardware esp32`. The private runtime protocol
uses JSON/TCP on port `8766`. The physical runtime can wrap that protocol in an
outbound authenticated WSS connection to `/ws/robot-runtime`; the server does
not need an inbound network port on the Pi. Gazebo supplies physics, encoder
captures and IMU motion; production's CPU LiDAR backend derives scans from the
configured collision geometry. The mapper consumes measured sensor frames, not
simulator poses or world polygons. The shared runtime owns control leases,
limits, sensor collection, SLAM and recording. See
[simulator performance](../deployment/performance.md) for the acquisition boundary.

| Component | Current responsibility and boundary |
| --- | --- |
| React SPA and FastAPI gateway | Manual drive, LiDAR, odometry, 2D SLAM, Astra preview and Maps views share the backend boundary. Source selection activates one runtime; camera publication has its own endpoint. |
| Gazebo simulation alternative | Runs the common C++ runtime on RoboForge or a developer machine, with physics, simulated LiDAR/encoders/IMU, SLAM and recording. Source selection pauses a deselected production simulator. |
| Physical C++ runtime on the Pi | Receives dashboard commands, applies leases/limits and sends UART wheel setpoints. It registers measured encoder, LiDAR and IMU acquisition and derives odometry from raw encoder angles. Runtime connectivity is reported separately from wheel availability. |
| LiDAR driver and sensor collection | RPLIDAR SDK acquisition feeds typed, timed frames into the shared sensor manager/collector, live telemetry and raw recording. |
| Depth-camera acquisition | `pi/depthcamera.py` runs as a separate unprivileged systemd service using legacy OpenNI2. It publishes a combined colour/depth JPEG and status; these are not calibrated RGB-D measurements or SLAM inputs. |
| SLAM and map processing | RTAB-Map uses LiDAR plus valid encoder odometry, with calibrated gyro heading when available. Missing motion measurements produce waiting/degraded output. Autonomous navigation/exploration remains planned. |
| Raw recording | A bounded worker writes compressed MCAP to the local spool and retries authenticated segment uploads. The backend acknowledges only after durable file/index storage. Live control does not wait for uploads. |
| ESP32-C3 SuperMini, bootloader and firmware image | Runs the tested ESP-IDF drivetrain firmware. Initial USB provisioning installs the bootloader, partition layout and application; later application updates use the Pi's existing UART connection. |
| Firmware control and feedback | Generates TMC2209 STEP/DIR output, reads AS5600 angles and returns timed feedback with CRC/session/sequence/acknowledgement information. Local command and encoder watchdogs are independent of browser/network timing. Odometry is derived on the Pi. |
| Pi and ESP32 firmware updaters | The Pi tool takes exclusive UART ownership and suspends/restores the normal runtime. The ESP32 writes the inactive application slot, verifies the image and waits for boot confirmation; failed/unconfirmed updates retain or roll back to the previous application. |
| Three AS5600 wheel sensors | I2C through the PCA9548A multiplexer supplies measured wheel angles to the ESP32. Calibration maps raw channels to logical motors; the Pi unwraps angles and computes odometry. |
| Physical emergency stop and cliff detection | The button is fitted but nonfunctional; cliff detection is not operational. Both require completed integration before they can provide the target safety behaviour. |
| Motor drivers and motors | Installed: three TMC2209 drivers and the old NEMA17-01 motors. Low usable torque limits movement. Geared NEMA17-05GM replacements are selected upgrades. |
| Power subsystem | Current operation uses bench power and the electronics supply. Battery/BMS operation is a planned upgrade. |

The simulator remains an alternative source behind the same backend interface.
Source selection activates one runtime at a time. Browser commands pass through
the backend; local ESP32 safety must survive browser/network disconnection.

### Target robot architecture: end of Sprint 4

[Open the Sprint 4 target at full size](assets/system-diagram-target.svg).

This is the intended system, not a claim that its planned functions work today.
It retains the tested command/feedback, firmware-update, sensor and server
boundaries. Dashed components show the extensions needed to reach the target.

| Target extension | Responsibility and relationship to the current system |
| --- | --- |
| Geared drive | Replace the old motors with the selected NEMA17-05GM geared motors; retain TMC2209 output, then update pulse/encoder calibration and validate loaded movement. |
| Battery operation | Install and validate the selected 3S LiPo/BMS and electronics supply so the robot can operate without the current bench supply. |
| Autonomous exploration/navigation | Consume the estimated map/pose and generate velocity targets through the existing drive controller. It does not bypass command ownership, limits or MCU watchdogs. No autonomous behaviour is functional in Sprint 3. |
| Calibrated RGB-D / 3D processing | Extend the Astra acquisition service to feed both preview and timed RGB-D measurements, with one owner of the USB device. A planned local IPC path supplies native processing/recording and 3D mapping. Camera calibration, clock mapping, IPC details and the final 3D output contract require implementation. |
| Physical emergency stop and cliff detection | Make the fitted stop button functional and provide working cliff detection with a defined drive-inhibit path. These are target protections; neither is credited as working in the current view. |

### Design choices, alternatives and adaptation

The table records why the selected boundaries fit this robot, which alternatives
were considered, and what evidence requires the design to evolve.

| Choice | Alternative | Reason and consequence |
| --- | --- | --- |
| One native runtime with hardware adapters | Separate simulator and physical control applications | Shared drive, collector and estimator contracts reduce divergence; Gazebo remains an acquisition/physics adapter. Physical measurements and simulated measurements exercise the same processing boundary. |
| ESP32 owns STEP/DIR and local watchdogs; Pi owns odometry and higher-level processing | Generate motor timing or depend on stop commands across the browser/backend link | Local timing and command/encoder watchdogs keep motor behaviour independent of network delays. The tested UART path carries setpoints and measured feedback. This does not substitute for the currently nonfunctional physical emergency stop. |
| Outbound authenticated WSS from the Pi | Expose an inbound Pi TCP port or use unauthenticated raw ingest as the normal robot connection | Fits the existing HTTPS proxy and browser/backend boundary while authenticating the robot's device identity. Connection recovery remains a measured integration concern; the uplink report records its limits. |
| Standalone RTAB-Map core | ROS-dependent SLAM Toolbox, or a separate mapping framework | Supports native LiDAR/odometry mapping without introducing ROS middleware, with a route to RGB-D input. See the [SLAM selection decision](../decisions/slam-selection.md). Working 2D SLAM does not establish completed RGB-D or autonomous navigation. |
| Raw MCAP spool plus file archives and SQLite indexes | Keep measurements only in memory or require a continuous network connection | Retains typed, timestamped measurements and allows independent retries. SQLite fits the single-backend-writer deployment; map exports and raw recordings have separate archives and meanings. |
| React/FastAPI WebSockets for live views and control | Add a message broker or a separate WebSocket service | Existing bidirectional connections cover the current browser/runtime use cases without another operational service. Bounded queues and freshness/status handling remain part of that choice. |
| AMD64 RoboForge for server applications; ARM64 Pi for onboard work | Run web, backend, simulator and their image builds on the robot Pi | Separates server/simulation workloads from onboard acquisition and control. The CI migration is complete; the Pi retains its ARM runtime build. |
| UART application updates with inactive-slot verification | Reconnect USB for every application update | Updates the installed controller using its existing wiring, verifies the image and confirms the new boot before accepting it. Initial bootloader/partition provisioning still uses USB. |
| One Astra acquisition owner in the target | Separate preview and mapping processes independently open the same camera | One capture service can attach a common calibration/time reference and distribute preview and measurement outputs. The native processing connection is a planned local IPC interface, not a second USB driver claiming ownership of the device. |
| Geared motors as the next drive upgrade | Retain direct drive and tune acceleration/current settings | The [loaded test](../hardware/motor-testing/2026-11-09/loaded-drive/README.md) and owner confirmation establish a working control/feedback path with inadequate usable torque. Geared replacements trade speed for torque; the new configuration still needs calibration and loaded testing. |

### Modelling methods and professional standards

We use separate runtime/component and deployment views, borrowing the
[C4 deployment model's nested execution environments](https://c4model.com/diagrams/deployment).
The hardware, sensor and file symbols extend that notation for an embedded
system. This makes containment explicit: software runs inside an OS/container,
while a sensor is a physical component, and a stored image/index is data.

Application interfaces use HTTPS and [WebSockets (RFC 6455)](https://datatracker.ietf.org/doc/html/rfc6455),
with versioned JSON contracts at the gateway. UART and I2C remain visible where
the physical device boundary requires them. Ports are listening/destination
ports; in-process library calls and device buses have no invented TCP port.

Spatial contracts use metres, radians and named coordinate frames. Sensor
capture/session time is kept distinct from Unix publication time. This supports
comparing measurements across the simulator and physical estimator without
substituting simulator truth or command targets for sensor input.

[MCAP](https://mcap.dev/spec) provides a specified container for timestamped,
schema-described sensor messages. [SQLite](https://www.sqlite.org/whentouse.html)
is an embedded library here: its indexes live in files inside the archive
volumes. The model therefore shows the library and data separately, rather
than inventing a database server or administration service.

### Start System Architecture: Sprint 1

[![Preserved earlier Robo-Twin architecture showing robot layers, onboard compute, mobility electronics, and a server dashboard](assets/system-diagram.jpg)](assets/system-diagram.jpg)

[Open the earlier diagram at full size](assets/system-diagram.jpg).
[Download the original Sprint 1 draw.io file](assets/system-diagram.drawio).

The team confirmed that this is the diagram submitted at the start of Sprint 1.
The original drawing and image are preserved. The editable drawing was last
changed on **30 September 2026**, at revision `1b17624`. Its original components
and connections remain editable on the **Start architecture · Sprint 1** page
of the draw.io document.

This records the starting design, including its server/storage concept. The
current and target views record how the system has evolved.

### Preserved Sprint 2 snapshot

[Editable drawing](assets/sprint-2-sad.drawio) ·
[SVG](assets/sprint-2-sad.svg) · [PNG](assets/sprint-2-sad.png) ·
[PDF](assets/robo-twin-system-architecture-sprint-2.pdf).
These files retain the previous sprint's design. The stable `system-diagram`
SVG filenames above now show Sprint 3.

## Communication interfaces

Ports are destination/listening ports with repository defaults. Environment
variables can override host mappings.

| Components | Protocol / port | Data flow and status |
| --- | --- | --- |
| Browser ↔ Cloudflare edge | HTTPS/WSS, TCP `443` | SPA/API requests, responses, telemetry, and control. |
| Internet client ↔ DNS | DNS, UDP/TCP `53` | Hostname lookup, separate from HTTP traffic. |
| `cloudflared` ↔ tunnel edge | QUIC, UDP `7844`; HTTP/2 fallback, TCP `7844` | Connector initiates the tunnel; application data travels both ways. These are transport defaults, not published Compose ports. |
| `cloudflared` ↔ Caddy | HTTP/WebSocket, TCP `80` | Origin is `http://web:80`. |
| Caddy ↔ FastAPI | HTTP/WebSocket, TCP `8000` | `/api/*`, `/ws/telemetry`, `/ws/control`. |
| Caddy ↔ WUD | HTTP, TCP `3000` | Authenticated `/deployment/` dashboard. |
| FastAPI ↔ Gazebo-backed runtime | Newline-delimited JSON runtime protocol, TCP `8766` | Commands, replies, lifecycle, LiDAR, encoder odometry and SLAM. Private Compose network. |
| Physical runtime ↔ public backend | WSS, TCP `443`, `/ws/robot-runtime` | Pi initiates the connection; normal runtime JSON, commands and telemetry travel both ways. Ed25519 device signatures authenticate publication. Private TCP `8766` remains an optional local transport. |
| Astra service → public backend | WSS, TCP `443`, `/ws/depthcamera?publish=1` | Separate purpose-scoped Ed25519 authentication; JPEG preview and camera status. Browsers subscribe at `/ws/depthcamera`. |
| Recorder ↔ backend archive | HTTPS, TCP `443`, `/api/recordings/.../segments/...`; private simulator uploads use HTTP `8000` | Bearer-authenticated immutable MCAP upload, SHA-256 verification and durable ACK. Independent of live telemetry. |
| Diagnostic producer → TCP ingest | Newline-delimited telemetry JSON, TCP `9000` | Separate listener published on loopback; normal physical operation uses the authenticated runtime uplink. |
| Runtime ↔ Gazebo / shared library | In-process C++ calls, no port | Setpoints, measured frames, lifecycle, and odometry. |
| Developer ↔ GitLab; each runner ↔ GitLab CI/CD | Git over HTTPS / GitLab HTTPS API, TCP `443` | Source, job and status exchange. Separate shared/dependency runners and the server-image runner are shown; the legacy Pi server-image jobs have been removed. SSH is an optional developer transport. |
| CI → registry; Docker/WUD ↔ registry | HTTPS registry API, TCP `5050` | Image publication, manifest checks, and pulls. Token authentication uses HTTPS `443`. |
| WUD ↔ Docker Engine | Docker HTTP API over `/var/run/docker.sock`, no TCP port | Pull/recreate operations. |
| Server-image runner ↔ Docker Engine | Docker HTTP API over the host Unix socket, no TCP port | AMD64 server images and preview jobs; the legacy ARM server-image build path has been removed. |
| Pages runner → GitLab Pages | GitLab artifacts API, HTTPS TCP `443` | Documentation publication. |
| Pi ↔ ESP32 | Binary UART v2, 115200 baud / raw 8N1, no TCP/IP port | Tested wheel setpoints, measured AS5600 feedback, CRC, session/sequence IDs and acknowledgements. The Pi computes odometry. |
| Pi updater ↔ ESP32 updater | Application-update frames over the same UART, no TCP/IP port | Application image chunks, acknowledgements, full-image verification, inactive-slot write and boot confirmation/rollback. The updater takes exclusive UART ownership. |
| Pi ↔ LiDAR | RPLIDAR serial protocol over UART2, `/dev/ttyAMA2`, no TCP/IP port | Installed profile uses 115200 baud and separate scanner motor PWM. USB serial is an adapter alternative, not the recorded installed connection. |
| Pi ↔ MPU-9255 | I2C, `/dev/i2c-1`, default address `0x68` | Acceleration, gyro, optional magnetic readings and temperature; receipt timestamps in the Pi clock domain. |
| Pi ↔ depth camera | USB / legacy OpenNI2, no TCP/IP port | Colour/depth acquisition for the separate JPEG preview service. |
| AS5600 sensors → ESP32 | I2C through PCA9548A multiplexer, no TCP/IP port | Tested physical wheel-angle acquisition; the firmware returns timed raw angles over UART. |
| Emergency stop / cliff detection → drive inhibit, target | Final working interface to be defined/validated | The button is fitted but not functional; cliff detection is not operational. Dashed arrows identify the target responsibilities. |
| ESP32 → TMC2209 drivers | GPIO STEP/DIR, no TCP/IP port | Implemented pulse generation and direction control. Driver-to-motor wiring is electrical actuation. |

Cloudflare's [tunnel transport documentation](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/tunnel-with-firewall/)
and [protocol selection](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/run-parameters/#protocol)
define the tunnel defaults shown above.

Local development replaces Caddy/Tunnel access with Vite at
`http://localhost:8080` (host `8080` → container `5173`); Vite proxies API and
WebSocket traffic to the backend. Production's local Caddy mapping is host
`127.0.0.1:8080` → container `80`. Public HTTPS/WSS remains on port `443`.

## Design decisions and integration work

The team confirmed the following on **23 October 2026**:

- Raspberry Pi 5 with Raspberry Pi OS Lite (64-bit), and ESP32-C3 SuperMini.
- RPLIDAR A2, Orbbec Astra, three AS5600 encoders, three PoStep25-256 drivers,
  and three NEMA-17-01 motors.
- Lab power supply and 5 V buck converter for the Sprint 4 target.
- The archived 30 September diagram is the group's submitted Sprint 1 start
  architecture.
- The cliff-sensor model/interface and AS5600 acquisition integration were not
  selected in that baseline.

The motor parts and supply are also described in the
[8 October purchase list](../hardware/Purchase%20list/Purchase%20list%20v2.md).

Sprint 3 adds standalone [RTAB-Map](../decisions/slam-selection.md), the
[MPU-9255 driver and gyro fusion](../pi/imu.md), the
[legacy OpenNI2 Astra preview](../pi/depthcamera.md), durable recording and map
archives, and the AMD64 RoboForge / ARM64 Pi deployment split.
[Purchase list v3](../hardware/Purchase%20list/Purchase%20list%20v3.md) supersedes
the original motor/driver and lab-only power selections for the upgrade design.

The target work is to validate useful movement with the selected geared drive,
integrate battery power, make the physical stop and cliff detection functional,
implement autonomous navigation, and feed calibrated RGB-D measurements into
recording/mapping. The camera preview alone does not meet that last boundary.
The [uplink investigation](../pi/investigations/2026-11-09-uplink-outage.md)
also records unresolved disconnects with control clients. Publishing the tested
firmware branch into the default checkout is a source-management task, separate
from whether the installed control and firmware-update paths function.

## Maintaining the architecture

Open `assets/sprint-3-sad.drawio` in draw.io/diagrams.net. Its pages are
**Current robot · Sprint 3**, **Target robot · Sprint 4**,
and **Start architecture · Sprint 1**. Edit the
current pages there, then export them to the SVG filenames linked above. Keep
text as text; embed diagram data in SVG/PNG exports. The PDF is a presentation export. The historical page and its
original draw.io file and JPEG are retained as the Sprint 1 record. Refresh
`sprint-3-sad.svg`, `sprint-3-sad.png` and the side-by-side `sprint-3-sad.pdf` when
the current or target views change. Preserve the Sprint 2 source and exports.

Before a story is done, review changes to components, containment, status, and
protocols. Update the draw.io source, SVG exports, and descriptions together,
then build MkDocs. This check is also in the user-story Definition of Done.

At each sprint review, record the sprint/date/revision, preserve the start
baseline, and revise the current view and target. Upload the published
**System Architecture** page URL (site path `overview/system-diagram/`) to DLO
and discuss it with the coach. Publication uses the normal default-branch GitLab
Pages pipeline; a local build is not a published submission.

See [Application architecture](architecture.md),
[API and WebSocket contract](../application/api.md),
[Drive runtime](../pi/drive-runtime.md),
[Hardware analysis](../hardware/preliminary-analysis.md), and
[RoboForge deployment](../deployment/raspberry-pi.md) for the detailed contracts.
