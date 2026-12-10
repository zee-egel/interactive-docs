# Astra preview

`/depthcamera` shows the latest colour/depth preview at up to 5 fps. Colour is on the
left; depth on the right is black for missing returns and gets brighter up to
4 metres. Only one frame is kept in backend memory; nothing is recorded to disk.
This is a preview, not a calibrated RGB-D recording or a SLAM input.

The page reports **Camera connected**, **Camera unplugged**, or **Pi offline**.
While unplugged, the service sends an authenticated heartbeat every second and
automatically resumes capture on reconnection. No heartbeat or frame for 10
seconds means offline (including network loss); it cannot prove the Pi lost power.
A plugged-in camera that fails to capture reports **Camera error** instead.

The Pi keeps one outbound `wss://<website>/ws/depthcamera?publish=1`
connection, authenticated with the same Ed25519 robot identity as the LiDAR
uplink. Each connection signs a fresh timestamp and nonce for the
`robo-twin-depthcamera-v1` purpose. The shared verifier rejects stale/replayed
signatures and runtime credentials used for the camera endpoint. It pushes JPEG
frames (up to 2 MiB each) and text states: `connected`, `unplugged`, or `error`.
Browsers subscribe to `/ws/depthcamera`; they never request frames. New viewers
receive the latest frame/state immediately. A slow viewer keeps only the latest
pending message, so it cannot hold back capture or build a frame history.

Production needs only the updated backend/web images. The robot's public key
ships in the backend image's shared device registry; no production secret,
Compose change or SSH access is needed. The existing private key stays on the Pi
at `/home/columbot/.config/robo-twin/backend-key.pem`. Viewing is public; only an
authorized robot identity can publish frames.

On the Pi, connect the original Astra (`2bc5:0401`) to a black USB 2.0 port.
Use Orbbec's pinned [legacy OpenNI driver](https://github.com/orbbec/ros_astra_camera/tree/2e4fc6b08607b3bfbcb6c398d26162457a181aae/include/openni2_redist/arm64).
OrbbecSDK v1 and Debian's PrimeSense-only OpenNI driver do not support this
original Astra. Install its private SDK and camera-scoped USB permissions:

```bash
SDK_URL=https://raw.githubusercontent.com/orbbec/ros_astra_camera/2e4fc6b08607b3bfbcb6c398d26162457a181aae/include/openni2_redist/arm64
sudo install -d -m 755 /opt/robo-twin-depthcamera/openni/OpenNI2/Drivers
for file in libOpenNI2.so OpenNI.ini OpenNI2/Drivers/liborbbec.so OpenNI2/Drivers/orbbec.ini; do
  sudo curl --fail --location "$SDK_URL/$file" --output "/opt/robo-twin-depthcamera/openni/$file"
done
printf '%s\n' 'SUBSYSTEM=="usb", ATTR{idVendor}=="2bc5", ATTR{idProduct}=="0401", MODE="0660", GROUP="video"' \
  | sudo tee /etc/udev/rules.d/99-robo-twin-depthcamera.rules >/dev/null
sudo udevadm control --reload-rules
sudo udevadm trigger --subsystem-match=usb --attr-match=idVendor=2bc5
ls -l /dev/bus/usb/*/*  # Astra must be accessible to group video.
```

From the repository root, with `uv` installed:

```bash
sudo install -d -m 755 /opt/robo-twin-depthcamera
sudo install -m 644 pi/depthcamera.py pi/camera_backend.py /opt/robo-twin-depthcamera/
# Python 3.11 is required by the legacy OpenNI Python bindings.
sudo env UV_PYTHON_INSTALL_DIR=/opt/robo-twin-depthcamera/python \
  "$(command -v uv)" venv --python 3.11 /opt/robo-twin-depthcamera/.venv
sudo "$(command -v uv)" pip install --python /opt/robo-twin-depthcamera/.venv/bin/python \
  openni==2.3.0 pillow==13.0.0 websockets==17.4 'cryptography>=44,<49'
sudo chmod -R a+rX /opt/robo-twin-depthcamera
sudo install -m 644 pi/robo-twin-depthcamera.service /etc/systemd/system/
```

Create `/etc/robo-twin-depthcamera.env` with:

```dotenv
DEPTH_CAMERA_URL=https://columbot.reinout.dance
ROBO_TWIN_BACKEND_ID=columbot
OPENNI2_REDIST=/opt/robo-twin-depthcamera/openni
```

The service reuses the LiDAR uplink's existing private key. Keep it mode `0600`;
do not generate or copy another identity. Systemd reads the original key before
applying the service's home-directory sandbox and delivers a private copy through
`LoadCredential`. The key never enters the environment, browser or repository.
Then enable boot startup:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now robo-twin-depthcamera.service
systemctl status robo-twin-depthcamera.service
journalctl -u robo-twin-depthcamera.service -n 20
```

The service runs as `columbot` with a read-only sandbox. It follows the same
`~/.config/robo-twin/backends.txt` selection as the drive runtime, exposed read-only
inside its sandbox. Changing the selected backend reconnects the camera in about
a second. `DEPTH_CAMERA_URL` is the fallback when no saved backend is selected.
HTTPS uses certificate verification; HTTP is accepted only when all resolved
addresses are private, loopback, link-local, or Tailscale addresses. The base path
is preserved, so a local selection such as `http://127.0.0.1:18001` uploads through
the laptop tunnel to its camera endpoint. The publisher URL must not redirect.
The service retries network failures. Capture errors reopen the
camera; process failures restart the service.
Run one backend worker; restarting it clears the last preview. There is no camera
listener on the Pi and no extra public port.
