# Pi runtime

The Pi runs the shared C++20 robot application on Linux. The same entry point
and drive service run with Gazebo or ESP32 hardware. It owns command handling,
limits, mecanum kinematics, watchdogs, sensor sessions, collection and telemetry.
The runtime has no ROS dependency. See [Drive runtime](drive-runtime.md) for the
hardware boundary and [application architecture](../overview/architecture.md).

On the robot, the runtime reads LiDAR and IMU measurements and exchanges motor
setpoints and encoder feedback with the ESP32 over UART. The [Astra colour and
depth preview](depthcamera.md) runs as a separate Pi service.

## Build and run

Install a C++20 compiler, CMake 3.25 or newer, Ninja and nlohmann-json3-dev
(or allow CMake to download its pinned JSON dependency). The normal build also
needs [standalone RTAB-Map](slam.md#build); on Ubuntu 24.04 run
`sudo sh pi/install-slam-dependencies.sh build` from the repository root first.
Then:

```sh
cd pi
cmake --preset release
cmake --build --preset release
ctest --test-dir build/release --output-on-failure
```

Connect the LiDAR and replace the device path below with its stable USB path:

```sh
ls -l /dev/serial/by-id/
./build/release/robot_runtime lidar --port /dev/serial/by-id/your-device-id --mode Express
```

Stop with Ctrl+C. The runtime stops acquisition and drains the remaining
complete frames before exiting. The [LiDAR guide](lidar-driver.md#run-and-select-modes)
covers serial access, scan modes, duration limits, and hardware verification.

## Module guides

| Guide | Covers |
| --- | --- |
| [Drive runtime](drive-runtime.md) | Shared control service, hardware selection and UART feedback. |
| [Encoder odometry](odometry.md) | Shared AS5600 estimator, capture timing, frames and lifecycle. |
| [Live 2D SLAM](slam.md) | Standalone RTAB-Map, estimated map/pose, calibration and sensor limits. |
| [Monotonic clock](clock.md) | Shared timestamp domain, unit conversion, and session markers. |
| [Sensor collection](collector.md) | Sensor lifecycle, queues, memory limits, sealed batches, and loss reports. |
| [Raw recordings](recordings.md) | Compressed MCAP capture, outage spooling, durable uploads and recovery. |
| [LiDAR driver](lidar-driver.md) | Device communication, callback delivery, timing, and recovery. |
| [Adding a sensor](adding-sensors.md) | Payload types, driver adapters, registration, and verification. |
| [Uplink connection recovery](investigations/2026-11-09-uplink-outage.md) | Bounded sensor bursts and prompt reconnects, with the November outage evidence. |

Public C++ interfaces live in `pi/include/`, implementations in `pi/src/`, and
tests in `pi/tests/`. `pi/src/main.cpp` composes the modules and controls startup
and shutdown.
