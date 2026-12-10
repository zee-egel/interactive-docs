# Pi–ESP32 drivetrain bridge

The normal Pi runtime controls the installed ESP32-C3 through binary UART.
The website, FastAPI, Pi drive controller and ESP32 all use this path; a
standalone UART diagnostic is not required for driving.

## Installed wiring and firmware

Build `embedded/firmware/drivetrain/drivetrain_controller` with ESP-IDF for
ESP32-C3. USB Serial/JTAG is the console; UART pins 20/21 belong to motor 1.

| Pi connection | ESP32 connection |
| --- | --- |
| GPIO14 / physical pin 8, TX | GPIO5, RX |
| GPIO15 / physical pin 10, RX | GPIO6, TX |
| GND | GND |

Use 115200 baud, raw 8N1, no flow control. The Pi defaults to `/dev/serial0`;
`ROBO_TWIN_ESP32_PORT` overrides it. Disable the serial console/getty on that
port. The older `comm_uart` bench project uses different pins and a different
wire format; do not mix it with this controller.

| Motor | DIR | STEP | AS5600 mux channel |
| --- | --- | --- | --- |
| 1 | 20 | 21 | 4 |
| 2 | 9 | 10 | 3 |
| 3 | 7 | 8 | 2 |

The Pi profile's `motorDirections` applies to wheel commands and encoder
odometry. The installed robot uses `[1, 1, -1]`; motor 3 was reversed on
2026-11-04. Changing the profile requires a Pi runtime restart, not an ESP32
reflash. Geometry and motor polarity still need a supported-wheel check before
calibrating travel on the floor.

The pulse conversion is explicit: `ROBO_TWIN_MOTOR_STEPS_PER_REV=1600` for the
installed TMC2209 standalone setup, based on 200 full steps and 1/8 stepping.
Update this value if the driver straps, motor or gearing changes. The Pi
converts wheel radians/second to pulses/second; the ESP32 only generates STEP/DIR.

## Version2 UART protocol

The shared definition is
[`uart.hpp`](https://gitlab.fdmci.hva.nl/studio/smart-cities/projecten/2026-2027-semester-1/group-project/h-robo-twin-rsl/-/blob/main/embedded/firmware/components/robot_chassis/include/robot_chassis/uart.hpp).
Packets are packed, little endian, with CRC16-CCITT over all preceding bytes
(initial value `0xffff`, polynomial `0x1021`).

| Direction | Bytes | Contents |
| --- | --- | --- |
| Pi→ESP32 | 25 | `0xac`, version 2, uint32 session, uint32 sequence, three float32 pulse rates, enabled byte, uint16 CRC |
| ESP32→Pi | 32 | `0xbc`, version 2, uint32 boot nonce, uint32 sequence, uint64 capture microseconds, three uint16 AS5600 angles, valid mask, fault byte, uint32 accepted-command sequence, uint16 CRC |

A new session begins with a disabled, zero-speed command. A movement packet
cannot establish a session. Feedback carries actual absolute encoder angles
(0–4095), not target wheel speeds or simulated position. The Pi applies encoder
unwrapping and chassis kinematics to obtain measured wheel velocity and odometry.

The ESP32 control task runs independently of I2C acquisition. It stops motors
when valid commands cease for 250 ms, encoder data is incomplete or stale for 100 ms,
or a motor output fails. Unchanged commands preserve the pulse train. Running, same-direction speed
changes update the LEDC divider without disabling output or resetting timer
phase. Starts, reversals and resolution changes retain the stopped setup. Startup sends no automatic movement.

The Pi requires fresh feedback and progressing command acknowledgements within
150 ms. It sends zero when unavailable. Missing/corrupt encoder frames never
become a fabricated pose. An ESP32 reboot or serial reconnect after an established
odometry baseline requires restarting the Pi runtime, because wheel movement
across the gap is ambiguous. Host scheduling stalls clear controller ownership
and motor ramps; queued old motor targets cannot resume after the stall.

## Firmware updates over the installed UART

For the student-facing build, copy, upload and recovery steps, follow
**[Update ESP32 firmware through the Pi](uart-updates.md)**. It separates laptop
commands from Pi commands and explains the one-time USB setup.

After that USB setup, application images use the existing GPIO5/6 UART connection.
The tool validates the ESP32-C3 image, locks UART ownership, stops the Pi runtime
if active, and restores its original running/stopped state afterwards, including
failures. Driving must be enabled again after reconnection.

Transfers use bounded 1 KiB chunks, frame CRC16, full-image SHA256, acknowledgements
and duplicate-safe retries. Only the inactive application partition is written.
The MCU stops every motor and invalidates the previous drive session before
flash operations. Drive packets stay blocked during transfer and boot verification.

After reboot the tool checks the running ELF hash and changed OTA slot before
confirming the image. An unconfirmed pending image rolls back after 30 seconds;
a stalled partial transfer is aborted after 5 seconds. No Wi-Fi server or public
firmware-update endpoint is added to the ESP32. UART v2 drive/feedback packets and
pins remain unchanged.

## Encoder channel calibration

`encoderOrder` selects the zero-based raw UART encoder channel for each logical
motor. `encoderDirections` aligns each selected sensor with positive motor pulse
direction, independently of chassis `motorDirections`. Defaults are `[0,1,2]`
and `[1,1,1]`. The installed robot uses:

```json
"encoderOrder": [1, 2, 0],
"encoderDirections": [-1, -1, -1],
"motorDirections": [1, 1, -1]
```

Calibration preserves 12-bit count wrapping and missing-channel validation.
UART trace angles remain raw; apply this mapping when comparing them with motor
commands. The shared simulator profile is unchanged.

## Diagnostics

Set `ROBO_TWIN_CONTROL_LOG` on the Pi service to an absolute JSONL path. It records
UART commands, feedback, raw packet hex, sequences and accepted-command numbers,
plus backend bridge command/reply timing. Disk writes run outside the drive loop.
The file rotates at 8 MiB with three backups; its owner can read it with `sudo` if
the runtime runs as root. Do not put logs or private keys in the repository.

The backend writes timestamped controller input, commands, replies and stop
reasons to `RECORDING_DIRECTORY/diagnostics/control.jsonl` (or
`ROBO_TWIN_CONTROL_LOG`). Its recording volume retains the files across restarts;
rotation also bounds storage to four 8 MiB files. No authentication headers are logged.

Native checks use pseudo terminals, not physical motors:

```sh
ROBOT_RUNTIME_BIN=./pi/build/release/robot_runtime \
  python3 tools/tests/test_esp32_transport.py
```

These cover pulse conversion, session handshake, missing acknowledgements,
corrupt feedback, serial reconnection and diagnostic packet integrity.

## Verified integration and remaining hardware work

On 2026-11-04, fifteen website yaw commands were accepted through the laptop
backend and authenticated Pi uplink. All three encoder angles changed and an
explicit stop returned the measured wheel velocities to zero. This was a
raised-wheel test, not a floor-distance calibration.

LiDAR is acquired independently by the same runtime when the profile contains
`lidar`. The installed A2M8-R4 uses `/dev/ttyAMA2` at 115200 8N1. Its green RX
wire was initially connected to Pi RX; correcting the crossed connection restored
valid identity replies and Express scans through the website. LiDAR RX connects
to Pi GPIO4 / physical pin7 (TX), and LiDAR TX to GPIO5 / physical pin29 (RX).
The normal runtime now starts its motor automatically. Twenty consecutive live
scans were verified with hundreds of valid returns each. Camera preview delivery
is separate and is also verified live.

The original `drivetrain` branch at 510c7c9 was a bench implementation: received
commands were only logged, feedback was placeholder data and motor 1 started
automatically. Those gaps are replaced here. The older Linux UART diagnostic's
raw-terminal regression remains available:

```sh
python3 embedded/firmware/drivetrain/comm_uart/tests/test_serial.py
```
