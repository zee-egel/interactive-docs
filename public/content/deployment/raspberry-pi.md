# RoboForge deployment

## Overview

The web, FastAPI backend and Gazebo simulator target RoboForge (AMD64).
The Raspberry Pi runs only the physical C++ runtime from `pi/`, built natively
for ARM; see the [Pi runtime guide](../pi/index.md). This page retains its old
URL for existing links and describes the registry/WUD/Cloudflare Compose recipe.
The current source-built RoboForge stack and its Tailscale Funnel are not
converted to this recipe by a CI change; applying the Compose stack, updater
and tunnel configuration is a separate deployment step. Retire any old Pi
server stack before publishing AMD64 `latest` tags to its watched repositories;
new server images cannot run natively on the Pi.

Successful default-branch pipelines with application, runtime, CI or deployment
changes publish three application Docker images. Changes outside the application
input paths, such as `docs/`, skip them:

```text
gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/web:latest
gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/backend:latest
gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/simulator:latest
```

Images are built natively for `linux/amd64` by the `roboforge` project runner.
Server ARM images are no longer published. WUD checks the private
registry every minute and replaces containers when their `latest` image
changes.

```mermaid
flowchart LR
    PUSH[Push to default branch] --> CI[GitLab tests and builds]
    CI --> REG[GitLab Container Registry]
    REG --> WATCH[What’s Up Docker on RoboForge]
    WATCH --> WEB[Caddy and React SPA]
    WATCH --> API[FastAPI backend]
    WATCH --> SIM[Gazebo simulator]
    API -->|Private TCP| SIM
    CF[Cloudflare Tunnel] --> WEB
    WEB --> API
```

The Cloudflare Tunnel forwards public traffic to `http://web:80` on the Compose
network. The host can reach the same Caddy service at `http://localhost:8080`
with the default port configuration. Caddy serves the SPA and proxies `/api/*`
and `/ws/*` to the backend. Backend HTTP and WebSocket ports are not exposed directly on the host. Its TCP
sensor-ingest port is published on loopback, defaulting to `127.0.0.1:9000`.
The simulator runs headlessly in its own container; it does not require a desktop
or a separate simulator process on RoboForge. Production uses CPU LiDAR and waits
for Start simulation by default; see [performance settings and rollback](performance.md).

## GitLab Setup

Confirm that **Deploy > Container Registry** is enabled for the project. The
pipeline uses GitLab's predefined `CI_REGISTRY`, `CI_REGISTRY_USER`, and
`CI_REGISTRY_PASSWORD` variables; no custom push credentials are required.

Protect the default branch so only reviewed changes can publish `latest`.

The HvA shared runners do not permit privileged Docker-in-Docker. Application
image jobs use RoboForge's Docker socket instead. Dependency images build
natively through the `amd64-docker` runners on Talos or RoboForge for the
shared AMD64 test runners; see the [CI pipeline guide](ci.md).

### RoboForge GitLab Runner

The existing `roboforge-robo-ci-amd64` runner already has the `roboforge` tag and
Docker socket access. Reuse it. The registration commands below are for a new
host only.

In GitLab, open **Settings > CI/CD > Runners**, create a project runner with the
tag `roboforge`, disable untagged jobs, and copy its authentication token.

Create and start the runner on RoboForge:

```bash
sudo mkdir -p /srv/gitlab-runner/config

docker run --detach \
  --name gitlab-runner \
  --restart always \
  --volume /srv/gitlab-runner/config:/etc/gitlab-runner \
  --volume /var/run/docker.sock:/var/run/docker.sock \
  gitlab/gitlab-runner:alpine
```

Register it, replacing `RUNNER_TOKEN` with the token from GitLab:

```bash
docker run --rm --interactive \
  --volume /srv/gitlab-runner/config:/etc/gitlab-runner \
  gitlab/gitlab-runner:alpine register \
  --non-interactive \
  --url "https://gitlab.fdmci.hva.nl/" \
  --token "RUNNER_TOKEN" \
  --executor "docker" \
  --docker-image "docker:27.5.1-cli" \
  --docker-volumes "/var/run/docker.sock:/var/run/docker.sock" \
  --description "roboforge-robo-ci-amd64" \
  --tag-list "roboforge" \
  --run-untagged="false" \
  --locked="true"
```

Restart the runner after registration and confirm it appears online in GitLab:

```bash
docker restart gitlab-runner
docker logs gitlab-runner
```

The runner uses RoboForge's Docker socket to build AMD64 images without privileged
Docker-in-Docker. Only attach this runner to trusted projects because CI jobs
can control Docker on the host.

## Registry access on RoboForge

Create a GitLab deploy token with `read_registry` permission. On RoboForge, log in
as the same non-root user that will run Docker Compose:

```bash
docker login gitlab.fdmci.hva.nl:5050
```

Use the deploy token username and token as the password. Also set
`WUD_REGISTRY_USERNAME` and `WUD_REGISTRY_TOKEN` in `docker/.env` to those same
values. WUD authenticates directly with the self-hosted GitLab registry; it does
not mount Docker's login file. `docker login` is still needed for manual Compose
pulls. Run Compose as the user that logged in.

## Start The Stack

All commands below run from the repository root on RoboForge. Install Docker Engine
with the Docker Compose plugin and confirm `docker compose version` works.

Clone the repository on RoboForge, then create the production environment file:

```bash
cp docker/.env.example docker/.env
```

Set the public Cloudflare URL in `docker/.env`:

```dotenv
PUBLIC_ORIGIN=https://robot.example.com
CLOUDFLARE_TUNNEL_TOKEN=replace-with-cloudflare-tunnel-token
WEB_PORT=8080
DATA_SOURCE=simulator
TCP_INGEST_PORT=9000
WUD_REGISTRY_USERNAME=replace-with-deploy-token-username
WUD_REGISTRY_TOKEN=replace-with-deploy-token
WUD_ADMIN_PASSWORD=replace-with-a-strong-dashboard-password
WUD_WATCH_CRON='* * * * *'
WUD_PORT=3000
```

Start all five services: `simulator`, `backend`, `web`, `cloudflared`, and
`wud`. The production file pulls registry images; it does not build local
source changes.

```bash
docker compose \
  --env-file docker/.env \
  --file docker/compose.production.yml \
  up --detach
```

After pulling repository changes, apply Compose changes explicitly. WUD
updates the application images, but it does not update its own Compose
definition:

```bash
git pull --ff-only
docker compose \
  --env-file docker/.env \
  --file docker/compose.production.yml \
  pull
docker compose \
  --env-file docker/.env \
  --file docker/compose.production.yml \
  up --detach --remove-orphans
```

Check it locally on RoboForge:

```bash
curl --fail http://localhost:8080/
curl --fail http://localhost:8080/api/health
curl --fail http://localhost:8080/api/status
curl --fail http://localhost:8080/api/lidar/frames
```

`/api/health` confirms the backend is running. `/api/status` also reports the
selected source and whether it is connected; a healthy backend can still have a
disconnected source. LiDAR history may initially be an empty list. Substitute
`WEB_PORT` if you changed it from 8080.

Open the public dashboard and select **Simulator**. If the simulation is ready,
choose **Start simulation**, then **Enable control** before driving. A paused or
reset simulation requires start/resume and enabling control again. The movement
view shares `/manual`'s live pose, LiDAR history, trajectory and simulation FPS
(physics steps per second). See [Manual keyboard control](../application/manual-control.md)
and [Dashboard widgets](../application/dashboard-widgets.md).

The production simulator uses `/app/config/robot.json` and
`/app/scenarios/default.sdf`, as configured in Compose. The image includes the
canonical startup JSON. To customize a deployed robot independently of its image,
add a read-only bind mount from a readable host JSON file to
`/app/config/robot.json`, then recreate the simulator. Keep that mount in the
Compose configuration so image replacements preserve it. Changes to command
arguments or mounts require applying Compose changes; WUD only replaces
images. See the [profile reference](../simulator.md#configure-the-robot-36).

### Physical hardware and LiDAR diagnostics

The service named `simulator` already runs `robot_runtime --hardware gazebo`.
A physical-only build uses the same application with `--hardware esp32`, without
the Gazebo SDK. That adapter reports unavailable until its UART drive protocol
and firmware are implemented. The backend's `RobotSource` connects to it using
`ROBOT_RUNTIME_HOST`/`ROBOT_RUNTIME_PORT` and rejects a Gazebo endpoint.
See [Drive runtime](../pi/drive-runtime.md) for the boundary and build commands.

Physical LiDAR acquisition can be checked separately with the existing diagnostic
subcommand. Build using the [Pi runtime guide](../pi/index.md), then run from the
repository root:

```bash
./pi/build/release/robot_runtime lidar \
  --port /dev/serial/by-id/your-device-id --mode Express
```

This diagnostic prints collected scan summaries. Its optional `-host`/`-port`
flags establish a TCP client connection, but that diagnostic does not forward
collector frames to the backend. Integrated physical sensor registration and
ESP32 drive transport remain unfinished; selecting Physical robot cannot enable
motors through that unfinished adapter.

## Cloudflare Tunnel

1. Add the domain to Cloudflare and use Cloudflare nameservers.
2. In the Cloudflare dashboard, open **Networking > Tunnels**.
3. Select **Create a tunnel**, name it `robo-twin`, and create it.
4. Copy only the token from the displayed Docker command into
   `CLOUDFLARE_TUNNEL_TOKEN` in `docker/.env`.
5. Open the tunnel's **Routes** tab and add a **Published application**.
6. Select the public subdomain and domain, then use this service URL:

```text
http://web:80
```

The `cloudflared` service shares the Compose network with `web`, so it resolves
that service name without exposing Caddy publicly. Cloudflare handles public
TLS, and WebSocket upgrades are forwarded automatically. After starting the
stack, the tunnel should show **Healthy** in Cloudflare.

## Automatic Deployment

The deployment path is:

1. A commit changing application, runtime, CI or deployment inputs reaches the
   default branch. Changes outside those input paths skip application publication.
2. GitLab runs frontend typechecking, rendering checks and the SPA build.
   Simulator CTest, backend Python tests and browser tests run independently
   after their builds. Browser tests include real robot cases and mocked SLAM
   rendering cases. Each profile uses two groups, four browser jobs total;
   server images compile only the application; the native regression suite runs
   in the AMD64 test jobs.
3. The `web:image`, `backend:image`, and `simulator:image` jobs publish
   commit-specific and `latest` tags.
4. WUD detects the new manifest within the configured polling interval.
5. WUD pulls the matching AMD64 image and replaces the affected container.

A feature-branch push does not publish production `latest` tags. Merge-request
images have commit-specific tags and use the separate manual preview deployment.
Production updates start after the relevant default-branch image job succeeds,
not immediately after pushing. The three images update independently; this is
not an atomic release of the whole stack.

Inspect deployment activity with:

```bash
docker compose \
  --env-file docker/.env \
  --file docker/compose.production.yml \
  logs --tail=100 --follow wud
```

Inspect the tunnel separately with:

```bash
docker compose \
  --env-file docker/.env \
  --file docker/compose.production.yml \
  logs --follow cloudflared
```

The WUD dashboard is served at `/deployment/` on the same public website
(for example, `https://robot.example.com/deployment/`). `/deployment` redirects
there. Caddy strips the prefix before forwarding to WUD, and
`WUD_SERVER_BASEPATH=/deployment/` keeps its assets and API calls under that
prefix. Log in as `admin` with `WUD_ADMIN_PASSWORD`; WUD authentication remains
enabled for both its UI and API. The direct RoboForge port `127.0.0.1:3000` is also
available for diagnostics. WUD state persists in the `wud_data` volume.

After this change reaches the RoboForge checkout and the new web image has been
published, apply the WUD base-path setting and the updated web proxy:

```bash
docker compose --env-file docker/.env -f docker/compose.production.yml up -d wud
docker compose --env-file docker/.env -f docker/compose.production.yml pull web
docker compose --env-file docker/.env -f docker/compose.production.yml up -d --no-deps web
```

The proxy configuration follows the [WUD subpath setup](https://getwud.app/docs/configuration/server/).

Only services with `wud.watch=true` are monitored. The three production app
services also set `wud.watch.digest=true` and restrict updates to `latest`, so
preview containers, CI jobs, Cloudflare and WUD itself are not auto-updated.
WUD's Docker trigger automatically recreates containers and prunes obsolete
images after successful updates. No Compose files or tunnel credentials are
mounted into WUD. Compose changes still require applying the file manually.

See the official [Docker trigger](https://getwud.app/docs/configuration/triggers/docker/),
[watcher labels](https://getwud.app/docs/configuration/watchers/labels/), and
[GitLab registry configuration](https://getwud.app/docs/configuration/registries/gitlab/).

### Migrate an existing Watchtower deployment

Once these repository changes are on RoboForge, add the WUD variables above to
`docker/.env`. Remove the old `WATCHTOWER_POLL_INTERVAL` setting. Stop the old
updater before starting the new one, then recreate the three apps to apply the
WUD labels and repair any stale image metadata:

```bash
docker stop robo-twin-watchtower-1
docker rm robo-twin-watchtower-1
docker compose --env-file docker/.env -f docker/compose.production.yml pull simulator backend web wud
docker compose --env-file docker/.env -f docker/compose.production.yml up -d --force-recreate simulator backend web
docker compose --env-file docker/.env -f docker/compose.production.yml up -d wud
docker compose --env-file docker/.env -f docker/compose.production.yml logs --tail=100 -f wud
```

The app recreation briefly interrupts the website and simulation. Existing
Cloudflare and preview containers remain running.

Commit-specific tags remain available for manual rollback:

```text
.../web:<git-commit-sha>
.../backend:<git-commit-sha>
.../simulator:<git-commit-sha>
```

## Troubleshooting

### New code is not deployed

First confirm the default-branch image jobs succeeded. Then inspect WUD:

```bash
docker compose --env-file docker/.env -f docker/compose.production.yml logs --tail=100 wud
```

Check that the dashboard lists all three production apps and that the Docker
trigger is enabled. Registry authentication failures require checking the deploy
token's `read_registry` permission and expiry, updating `docker/.env`, then
recreating WUD with `docker compose ... up -d wud`. Do not share token values in
logs or diagnostic output.

Inspect an app's labels without printing its environment:

```bash
docker inspect robo-twin-web-1 --format '{{json .Config.Labels}}'
```

The expected labels are `wud.watch=true`, `wud.watch.digest=true`, and
`wud.tag.include=^latest$`. If a container has broken image metadata, recreate
that service once with the production Compose file:

```bash
docker compose --env-file docker/.env -f docker/compose.production.yml pull web
docker compose --env-file docker/.env -f docker/compose.production.yml up -d --no-deps --force-recreate web
```

### API 404 or dashboard stuck connecting

Compare the local and public paths, replacing the example hostname:

```bash
curl --fail-with-body http://localhost:8080/api/lidar/frames
curl --fail-with-body https://robot.example.com/api/lidar/frames
curl --fail-with-body http://localhost:8080/api/status
docker compose --env-file docker/.env -f docker/compose.production.yml \
  logs --tail=100 web backend simulator cloudflared
```

If both requests return 404, check whether the deployed backend includes the
route. Pull and recreate an outdated backend using the commands above.
If only the public path fails, confirm the Cloudflare route uses `http://web:80`
and reaches this stack. Recheck proxy logs; restarting `web` is a recovery step
if it has not recovered after backend replacement:

```bash
docker compose --env-file docker/.env -f docker/compose.production.yml restart web
```

In browser developer tools, `/ws/telemetry` should connect with HTTP 101.
`PUBLIC_ORIGIN` must exactly match the public origin (scheme and hostname,
without a trailing slash), because the backend checks WebSocket origins.
Use `/api/status` and simulator logs to distinguish proxy/connection failures
from a simulator that is unavailable, initializing or failed. Selecting the
unimplemented physical source will report disconnected.

## Manual Image Build

The web and simulator use the repository root as their build context: the web needs
shared configuration, and the simulator shares Pi sensor code. Both select their
Dockerfile explicitly; the backend uses its own directory as the context. Run these
commands from the repository root on AMD64 RoboForge:

```bash
docker build --file apps/web/Dockerfile \
  --tag gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/web:latest \
  .

docker build \
  --tag gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/backend:latest \
  apps/backend

docker build --file simulator/Dockerfile \
  --tag gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/simulator:latest .
```

Push them with:

```bash
docker push gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/web:latest
docker push gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/backend:latest
docker push gitlab.fdmci.hva.nl:5050/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/simulator:latest
```

## Security Note

WUD needs access to `/var/run/docker.sock`, which grants control over the
Docker daemon. It is acceptable for this single-purpose server, but only trusted
images and administrators should have access to the host.
