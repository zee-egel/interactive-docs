# Update ESP32 firmware through the Pi

This guide installs a new program on the robot's **ESP32-C3**, using its existing
wires to the Raspberry Pi. The ESP32 can stay installed in the robot after its
one-time USB setup. The Pi and its operating system are not reflashed.

**Firmware** is the program on the ESP32. A **`.bin` file** is that program after
building it. **UART** is the serial connection between the Pi and ESP32.

```text
LAPTOP                         RASPBERRY PI                    ESP32-C3
firmware .bin ── scp ─────────► saved file ── update tool ────► new program
               Wi-Fi/Ethernet                UART wires
```

## Before you start

- Disable website control. Keep the robot stationary, with its driven wheels
  securely clear of the ground. Keep the Pi and ESP32 powered during the update.
- You need SSH access to the Pi and permission to use `sudo` there.
- Your laptop needs a repository checkout containing `tools/esp32-uart-update.py`.
  It is available on `feat/laptop-local-prototype`.
- The ESP32 needs the UART updater and correct storage layout already installed.
  The robot received this setup on **4 November 2026**. A replacement board or
  older firmware needs the [one-time USB setup](#one-time-usb-setup) first.
- Use the **application** file `drivetrain_controller.bin` built for **ESP32-C3**,
  up to 1.5 MiB. Bootloader, partition-table and combined/merged flash images are
  different files and cannot be uploaded this way.

The examples use the previously configured direct Ethernet link:

| Device | Example address |
| --- | --- |
| Laptop | `192.168.77.1` |
| Robot Pi | `192.168.77.2`, username `columbot` |

**Use the Pi's address in `ssh` and `scp`.** On another network, replace
`192.168.77.2` below with the Pi's current address. On a terminal attached to the
Pi, `hostname -I` lists its addresses. These Ethernet addresses apply only when
the direct Ethernet profiles have already been configured.

## 1. Select the firmware file — laptop terminal

If a teammate supplied `drivetrain_controller.bin`, save it in your laptop's
Downloads folder and select it:

```bash
FIRMWARE="$HOME/Downloads/drivetrain_controller.bin"
```

If you changed the source yourself, follow [Build a new firmware
file](#build-a-new-firmware-file) first. That section selects your build output
instead. Choose one of these two routes.

### Check the selected file

In the **same laptop terminal**, open the repository and check both files:

```bash
cd ~/robo-twin
ls -lh "$FIRMWARE" tools/esp32-uart-update.py
```

Change `~/robo-twin` if your checkout is elsewhere. Both files should be listed.
Fix any `No such file or directory` error before continuing. `FIRMWARE` is a shell
variable: it remembers the file path in this terminal for the next commands.

## 2. Copy both files — same laptop terminal

Create a folder on the Pi, then copy the firmware and uploader into it:

```bash
ssh columbot@192.168.77.2 'mkdir -p ~/robo-twin-firmware'
scp tools/esp32-uart-update.py "$FIRMWARE" columbot@192.168.77.2:~/robo-twin-firmware/
```

`scp` copies files over SSH. It does **not** update the ESP32 yet. If asked for a
password, use the **Pi account's** password. Password characters do not appear
while typing; that is normal.

Keep the firmware filename `drivetrain_controller.bin` for step 3. If your file
has a different name, use that name in step 3 too.

## 3. Install the update — Pi terminal

Connect to the Pi:

```bash
ssh columbot@192.168.77.2
```

The prompt should now identify the Pi, for example `columbot@columbot:~ $`.
**Run these commands on the Pi, not on your laptop:**

```bash
cd ~/robo-twin-firmware
ls -lh drivetrain_controller.bin esp32-uart-update.py
sudo python3 esp32-uart-update.py drivetrain_controller.bin
```

Use the **Pi account's sudo password** if asked. Python 3 is sufficient: the
uploader uses its standard library, so no `pip install` is needed on the Pi.
Leave the terminal open until the command finishes. Allow roughly a minute for
a typical image at 115200 baud; the file size affects the transfer time.

The tool handles the normal robot runtime for you:

1. Checks that the file is a valid ESP32-C3 application.
2. Stops `robo-twin.service` if running, freeing the UART for the upload. The
   website may briefly show the robot as disconnected.
3. Transfers and checks the complete new program.
4. Reboots the ESP32, checks that the expected program started, and confirms it.
5. Restarts the Pi runtime **if it was running before**. If it was stopped before
   the update, it stays stopped.

## 4. Check success — Pi terminal

Look for progress followed by this final success message. Byte counts vary;
these are examples:

```text
Uploaded 245232/245232 bytes
New ELF verified and rollback cancelled
```

Here, **ELF** refers to the built program's identity. The last message means the
ESP32 booted the expected new program and accepted it permanently.
**`Uploaded …/… bytes` alone does not establish success.**

Immediately after the command returns, check its exit code:

```bash
echo $?
```

`0` means success. Another number means failure or interruption. Run this
immediately: `$?` describes only the most recent command.

Check the Pi runtime:

```bash
sudo systemctl status robo-twin.service --no-pager
```

If it ran before the update, expect `active (running)`. If you deliberately left
it stopped, `inactive` is correct. To start it when you are ready:

```bash
sudo systemctl start robo-twin.service
```

Starting the runtime can also start configured sensors, including the LiDAR motor.
Wait for the website to reconnect before enabling control again. An update does
not automatically enable driving or establish that the motor wiring works.

## If something goes wrong

Save the full error output. The updater tries to restore the runtime's previous
running/stopped state even on failure. An unconfirmed new program is designed to
return to the previous program after about 30 seconds. A partial transfer does
not replace the running program. Avoid immediately power-cycling during recovery;
a disconnect alone does not tell you whether an update succeeded.

| Message or symptom | What to do |
| --- | --- |
| `.bin`: `No such file or directory` | On the Pi, check `ls -lh` in `~/robo-twin-firmware`. Check the filename or copy the file again. |
| `run this tool as root` | Run the uploader on the Pi with `sudo`, as shown in step 3. |
| `not an ESP application image`, `image is not for ESP32-C3`, or an image checksum error | Use the correct application `.bin`, or rebuild and copy it again. This rejection happens before the runtime is stopped. |
| `OTA opcode … timed out` | The ESP32 did not reply. Check power, common GND, the crossed TX/RX wiring below, and whether this board has had the initial USB setup. |
| `Resource temporarily unavailable` | Another update may own the lock. Wait for it to finish. Close serial monitors and diagnostics using the same UART. |
| `systemctl … failed` | Check that this Pi has `robo-twin.service`. Inspect its status with the command in step 4. |
| `new ELF did not boot before deadline` or another boot/hash error | Keep the output, allow time for rollback, and inspect the runtime before retrying. Leave driving disabled. |

For recent runtime messages:

```bash
sudo journalctl -u robo-twin.service -n 50 --no-pager
```

The default UART device is `/dev/serial0`. If the installed runtime uses another
device, use **that same configured device**, for example:

```bash
sudo python3 esp32-uart-update.py drivetrain_controller.bin --port /dev/ttyAMA0
```

`/dev/ttyAMA0` is an example, not a device to guess. `--port` does not configure
the Pi's UART pins. The uploader stops the normal runtime automatically; it
does not stop other serial tools for you.

## UART wiring reference

The prepared Pi must already have its hardware UART configured on GPIO14/15 and
its serial login console disabled on that port. GPIO numbers and physical header
pin numbers are different. Keep the existing working connections:

| Signal | Raspberry Pi | ESP32-C3 |
| --- | --- | --- |
| Pi sends, ESP32 receives | GPIO14 / physical pin 8, TX | GPIO5, RX |
| ESP32 sends, Pi receives | GPIO15 / physical pin 10, RX | GPIO6, TX |
| Shared electrical reference | GND | GND |

UART uses **3.3 V logic signals**. ESP32 GPIO20/21 are motor 1 pins in this
firmware; their printed RX/TX labels do not describe this Pi connection.
See the [bridge reference](esp32_bridge.md) for the motor mapping and protocol.

## Build a new firmware file

Skip this section if a teammate has supplied the application `.bin`. Building
converts the firmware source into that file; it does not upload or move anything.

The project was built and tested with **ESP-IDF 6.1**, Espressif's development
tools. For a fresh laptop, follow the [official ESP32-C3 installation guide for
ESP-IDF 6.1](https://docs.espressif.com/projects/esp-idf/en/release-v6.1/esp32c3/get-started/index.html).
The following commands use Bash on Linux/macOS; the prepared project laptop uses Linux.

Ensure the ESP32-C3 tools are installed, then activate the prepared laptop's SDK.
The install command can be rerun; tools already installed are skipped.

```bash
python3 "$HOME/esp/esp-idf-v6.1/tools/idf_tools.py" install --targets=esp32c3
. "$HOME/esp/esp-idf-v6.1/export.sh"
idf.py --version
riscv32-esp-elf-gcc --version
```

If ESP-IDF is installed elsewhere, activate that installation instead. Expect
the version to identify ESP-IDF 6.1 and the compiler command to print a version.
If either command is missing, finish installing/activating the tools before
continuing. Selecting the ESP32-C3 tools matters: installing only the ESP32 tools
can leave `idf.py` available while its C3 compiler is missing.

Build using this project's ESP32-C3 defaults:

```bash
cd ~/robo-twin/embedded/firmware/drivetrain/drivetrain_controller
idf.py -B build -D SDKCONFIG="$PWD/build/sdkconfig" -D IDF_TARGET=esp32c3 build
```

Expect `Project build complete`. The application is
`build/drivetrain_controller.bin` inside this project folder. Select it, then
return to the repository root:

```bash
FIRMWARE="$PWD/build/drivetrain_controller.bin"
cd ~/robo-twin
```

Continue with [step 1's file check](#check-the-selected-file).
Keep using this terminal so it remembers `FIRMWARE`. ESP-IDF belongs on the
computer doing the build; the updater runs on the **Pi**.

## One-time USB setup

A new ESP32, or one still running older firmware, first needs USB access. Uploading
through GPIO5/6 requires the updater to be running on the ESP32 already.

The initial USB flash installs the startup program (bootloader), a storage layout
with two application slots, and the UART-capable application. Keeping two slots
lets a later UART update retain the previous application for recovery. Settings
come from this project's `sdkconfig.defaults` and `partitions.csv`.
Later UART uploads replace the application only. A bootloader or storage-layout
change requires USB setup again.

Arrange bench access with motor power disconnected. Disconnect the ESP32's
external power supply and power it from USB for this bench setup. Build as above,
then connect the **ESP32** to the laptop by USB and find its serial port. On the prepared
Linux laptop it was `/dev/ttyACM0`; check your own port. From the drivetrain
controller folder, use the same build settings:

```bash
idf.py -B build -D SDKCONFIG="$PWD/build/sdkconfig" -D IDF_TARGET=esp32c3 -p /dev/ttyACM0 flash monitor
```

Wait for flashing to finish and the firmware to boot. Exit the USB monitor with
**Ctrl+]**. Return the ESP32 to its normal, powered UART installation before using
the Pi upload steps. If USB setup fails, have a teammate check the target, port,
and full flash output before attempting a UART update.
