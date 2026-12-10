# Run the complete stack on a laptop

The laptop runs the React website, FastAPI backend, Gazebo robot runtime and
RTAB-Map locally. The Deployment link opens a local WUD container monitor;
it does not install automatic updates. The stack uses its own Docker project
and recording volumes.
The default website is <http://localhost:8080/>; the backend health endpoint
is <http://localhost:8000/api/health>. The website and backend listeners stay on
laptop loopback ports. The legacy `LAPTOP_ROBOT_BIND_IP` / `LAPTOP_ROBOT_PORT`
listener also defaults to `127.0.0.1:8001`. The physical Pi uses the IP-restricted
TLS gateway below; the two devices are on different tailnets.
Raw recordings use the simulator's persistent local spool (1 GiB quota) and
the local backend archive (2 GiB quota). The laptop installation has a random
upload token in its private, ignored `.env.laptop`; it is not a user login.

## Start and stop

Install Docker Engine or Docker Desktop with Docker Compose. From the repository:

```sh
./tools/laptop.sh start
./tools/laptop.sh status
./tools/laptop.sh logs
./tools/laptop.sh stop
```

First startup builds missing images and installs the frontend dependencies.
It also generates the local service credentials in `.env.laptop` with
owner-only access. There is nothing to type or configure for recording uploads.
The optional Deployment monitor uses username `admin` and the generated
`LAPTOP_DEPLOYMENT_PASSWORD` from that file; the robot website needs no login.
The simulator image builds the WBH floor from the layout JSON using Python 3
inside Docker. The first source build also compiles its pinned SLAM dependencies;
allow time and disk space for this. Once images and dependencies are installed,
the simulator, controls, scans and mapping run locally without the production
website. Docker restarts running services after a reboot. `stop` leaves them
stopped until the next `start`; `down` removes containers but retains recordings.

Frontend and backend source files are mounted from this checkout. Saving changes
reloads the corresponding service. Re-enable driving after a backend reload.
For C++ or Python dependency changes, rebuild and start again:

```sh
./tools/laptop.sh build
./tools/laptop.sh start
```

Local images use the `local` tag and are rebuilt from this checkout. WUD may
report that no registry version is available for them; use the build command
above to apply source changes. Its Docker watcher reads the laptop's Docker
socket; no Docker update trigger is configured.

Keep the repository on the laptop so its source/config bind mounts remain
available. Do not use `down --volumes` if recordings must be retained.

## Drive with a Bluetooth controller

Open <http://localhost:8080/> or <http://localhost:8080/manual> on the laptop.
Pair the controller in Bluetooth settings, then press a controller button while
the page is focused. Its name appears under the gamepad button. Use a controller
with the browser's standard mapping; switch an 8BitDo to XInput mode if needed.
The Gamepad API requires localhost or HTTPS, so an ordinary HTTP LAN address
cannot provide controller input.

Select the simulator or connected robot, and start the simulation if selected.
Center both sticks and release RB/R1, then click **Enable gamepad control**.
Hold **RB/R1** while moving the left stick forward/backward or sideways;
use the right stick horizontally to turn. Sideways movement is available only
when the runtime supports it. The homepage's speed slider also limits gamepad
speed. Stick drift inside the 18% dead zone sends no movement.

Release RB/R1 to stop. Press **B / the east face button** or **Escape** to
stop and disable control. Disconnecting the controller, leaving the controls,
switching tabs, or losing the connection disables control. Re-enable it with
centered sticks to continue. Keyboard and direction buttons remain available
when gamepad control is disabled. These safeguards do not replace an accessible
physical motor power switch. Physical driving uses the integrated Pi–ESP32 bridge
and the installed robot profile.

The laptop backend sends WebSocket pings every 20 ms without waiting for each
pong, keeping packets flowing so Wi-Fi can recover a lost command sooner.
Connections close after 20 seconds without a pong. Only a fresh drive command
renews the [drive timeout](../application/manual-control.md#driving-the-physical-robot).

## Configuration

Optional settings belong in an ignored `.env.laptop` in the repository root.
The launcher does not read the root `.env` used by other deployments.

```dotenv
SIMULATOR_WEB_PORT=8080
LAPTOP_API_PORT=8000
TCP_INGEST_PORT=9000
RECORDING_QUOTA_BYTES=2147483648
```

`ROBOT_PROFILE` and `SIMULATOR_SENSOR_CONFIG` can select alternative config files,
as in the root development stack. A prepared compatible native SDK image can
speed C++ rebuilds with `SIMULATOR_BUILD_IMAGE=robo-twin-laptop-sdk:local`.
Otherwise the Dockerfile builds its own dependencies.

## Direct Pi connection: restricted TLS gateway

The website stays on localhost. The `robot-gateway` service exposes only
`/api/health`, `/ws/robot-runtime` and the authenticated camera publisher
`/ws/depthcamera?publish=1` on a separate TLS listener. It accepts the configured
Pi source IP only; every other source receives 403, including requests with a
spoofed `X-Forwarded-For`. Other paths receive 404 even from the Pi. Existing
Ed25519 robot authentication is still required for both publishers.

Fresh installations bind this gateway to 127.0.0.1. To expose it on the current
campus network, put these machine-specific values in the ignored `.env.laptop`:

```dotenv
LAPTOP_ROBOT_GATEWAY_BIND_IP=145.92.189.177
LAPTOP_ROBOT_GATEWAY_HOST=145.92.189.177
LAPTOP_ROBOT_ALLOWED_IP=145.109.225.213
```

Confirm the laptop address with `ip -4 route get 145.109.225.213`. The `src` value is the laptop
address. Update these settings if DHCP changes either device's address. Start
only the physical stack:

```sh
./tools/laptop.sh start --no-deps backend web wud robot-gateway
```

Caddy issues and renews its TLS certificate using a private local CA stored in
the persistent `robot_gateway_data` Docker volume. Only its **public** root
certificate is copied to the Pi; the CA private key stays in that volume:

```sh
# On the laptop:
docker cp robo-twin-laptop-robot-gateway-1:/data/caddy/pki/authorities/local/root.crt /tmp/robo-twin-laptop-gateway-root.crt
scp /tmp/robo-twin-laptop-gateway-root.crt columbot@145.109.225.213:/tmp/
```

On the Pi, combine that public root with Debian's normal roots. This keeps
certificate and hostname verification enabled for the laptop and public backends:

```sh
umask 077
cat /etc/ssl/certs/ca-certificates.crt /tmp/robo-twin-laptop-gateway-root.crt > ~/.config/robo-twin/backend-ca-bundle.pem
```

The installed `robo-twin` systemd drop-in sets
`SSL_CERT_FILE=/home/columbot/.config/robo-twin/backend-ca-bundle.pem`.
The camera drop-in sets
`SSL_CERT_FILE=/run/robo-twin-backends/backend-ca-bundle.pem`, using its existing
read-only settings bind mount. Loading those environment changes requires one
restart of both services; re-enable mapping afterward if it was on. Later backend
selection changes are live and require no restart:

```sh
cd ~/robo-twin-updated
python3 tools/robot-backend.py https://145.92.189.177
```

The picker automatically uses `backend-ca-bundle.pem` beside its settings file,
or an explicit `SSL_CERT_FILE`. It rejects untrusted certificates, mismatched
hostnames and public-network plaintext HTTP. Verify gateway health from the Pi
before switching; the laptop itself is intentionally denied by the source-IP rule.
The camera follows the same selected backend.

The former `robo-twin-pi-tunnel` user service is disabled after direct runtime
and camera verification. SSH remains available for administration; robot and
camera data now use separate direct TLS connections. Keep the saved loopback URL
only as a manual fallback that requires starting that tunnel again. Direct TLS
removes the shared SSH data stream; network packet loss can still trigger the
existing control safety deadlines.
