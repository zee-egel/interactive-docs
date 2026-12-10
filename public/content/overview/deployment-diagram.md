# Server and deployment architecture

This diagram documents RoboForge hosting, the robot Pi, server storage, networking
and CI/CD separately from the [current/target robot comparison](system-diagram.md).
The AMD64 server-image CI migration is complete.

[Editable draw.io](assets/server-deployment-sprint-3.drawio) · [PNG](assets/server-deployment-sprint-3.png) · [PDF](assets/server-deployment-sprint-3.pdf) · [SVG](assets/system-diagram.svg).

## RoboForge deployment: Sprint 3

[![Sprint 3 deployment showing the AMD64 RoboForge server, separate ARM64 robot Pi, configured Cloudflare ingress, persistent archives and GitLab delivery](assets/system-diagram.svg)](assets/system-diagram.svg)

[Open the current diagram at full size](assets/system-diagram.svg).

The Sprint 3 deployment separates server hosting from the onboard robot. RoboForge
hosts the web, backend and simulator on AMD64. The Pi runs the ARM64 C++ runtime
and the separate Astra preview service. The [11 November uplink investigation](../pi/investigations/2026-11-09-uplink-outage.md)
records backend deployment and received robot/camera telemetry on RoboForge.

The diagram retains the production Compose service boundaries, configured
Cloudflare ingress and WUD update mechanism. It describes the agreed server split;
it is not an inspection of RoboForge's live proxy or proof that its deployment
matches every Compose option. Server-image CI now builds web, backend and
simulator for AMD64; the former ARM server-image path has been removed. The Pi
still uses an ARM build of its onboard code.

| Component | Function and current status |
| --- | --- |
| Operator device, OS, and browser | Desktop or mobile browser running the React application. No device model or OS version is prescribed. |
| React SPA and frontend files | TypeScript/React Router application built by Vite. Provides manual drive, LiDAR, odometry, live 2D SLAM, simulation, Astra preview and LAS/MCAP Maps views. |
| Internet and Cloudflare | Configured public DNS/HTTPS entry and Tunnel edge. The `cloudflared` connector joins the private Compose network to that edge. The actual public hostname is configured outside the diagram. |
| RoboForge and Ubuntu 24.04 | AMD64 server host for the web, backend and Gazebo-backed simulator. Server-image CI builds AMD64 images. |
| Robot Raspberry Pi 5 and Raspberry Pi OS Lite (64-bit) | ARM64 onboard host for the C++ runtime, sensor acquisition, local recording spool and separate Astra preview service. It initiates authenticated connections to the backend. |
| Docker Engine, network, and containers | Isolate the services and provide internal service-name addressing. Loopback port mappings support local diagnostics. |
| Caddy in `web` | Serves the SPA; proxies `/api/*` and `/ws/*` to FastAPI, and `/deployment/*` to WUD. |
| FastAPI/Uvicorn in `backend` | Validates messages, selects a runtime, relays commands and broadcasts telemetry. Accepts authenticated runtime/camera publishers and recording uploads; serves saved maps and MCAP previews. Latest state, LiDAR history and the latest camera JPEG are in memory. |
| C++ `robot_runtime` in `simulator` | Owns control leases, limits, watchdogs, sensor sessions, a bounded collector, and telemetry. Its recording worker preserves raw frames in a compressed persistent spool and uploads independently of control. Reads `config/robot.json` and `config/simulation.json` and exposes the private runtime protocol. |
| `recording_spool`, `recording_archive` and `map_archive` | Separate volumes hold pending simulator MCAP segments, the backend raw archive/SQLite index, and saved maps/LAS exports with their own index. The physical Pi's spool stays on the Pi. See [raw recordings](../pi/recordings.md) and the [map API](../application/api.md#completed-maps). |
| Gazebo adapter and shared `robot_chassis` library | Simulate mechanics, wheel/AS5600 feedback and IMU; CPU LiDAR is the production default. Shared kinematics derive encoder odometry. Simulator ground truth remains separate from the SLAM estimate. |
| WUD, Docker API, and `wud_data` | WUD checks the three application-image digests and asks Docker Engine to pull images and replace containers. Its volume persists update-service state. Compose changes still need to be applied separately. |
| Developer laptop and tools | Git, an editor such as VS Code, Node/Vite, Python, CMake, and ESP-IDF support application and firmware development. Root Compose provides local hot reload. |
| GitLab repository and CI/CD service | Store code and `.gitlab-ci.yml` and coordinate the pipeline. Server-image jobs build AMD64 images; dependency/regression runners remain separate. Institutional hosting is abstracted because its physical servers are not specified in the repository. |
| HvA shared runner infrastructure | Hosts the `hva` runners used for regression checks and the MkDocs Pages job. The physical institutional machines are abstracted separately from GitLab hosting. |
| Talos build host | Hosts the `amd64-docker` GitLab Runner. Its Docker executor prepares native AMD64 dependency images and publishes them to the registry. |
| Server-image / preview runner | Builds AMD64 server images and runs preview jobs. The former Pi/ARM server-image build path has been removed. |
| GitLab registry and image data | Store `web`, `backend`, and `simulator` images. Default-branch application builds publish production tags; branch previews use a separate deployment. |
| MkDocs and GitLab Pages | The Pages job builds this documentation from `docs/` and `mkdocs.yml` and publishes the site, including diagram source and exports. |


## Maintaining this view

Edit `assets/server-deployment-sprint-3.drawio` and refresh its SVG, PNG and PDF exports.
Keep server and CI detail here; the robot comparison retains only the browser/backend context needed to understand robot interfaces.
