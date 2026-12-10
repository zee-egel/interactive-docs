# Preliminary Hardware Analysis


## Preliminary design layout

My original concept for the hardware layout before any experimentation or substantiated design choices.
I choose this layout out of previous experience designing and working on robotic platforms.

**Notice; this is not the current design**

Required components;

- 2D LIDAR (exact parts number unchecked).
- 3D depth camera, front facing, slight upwards tilt.
- Actuators for ground plane movement (XZ movement plane).
- Supporting hardware for data transfer.

Original idea for actuator setup are tripod configurated quadruple thick onmi-wheels on a 120 degree offset. Relatively wide-low setup for stability with geared stepper motors for high torque, high presition, medium speed movement.

Power is profided by a (LiPo) battery setup going through a lipo power regulator to provide a clean 5V line for supporting hardware. Motors can be higher voltage. There are plenty of stepper motor driver + power regulator combi boards can can work for us.

LiPo battery on the bottom of the chassis for a low gravity center. Sizing is subject to power requirements.

Controlling hardware is a Raspberry Pi 5. It outputs to\gets input from;

- LIDAR.
- Depth camera.
- 3 stepper motors through driver board.
- 3 rotation speed sensors.
- Wifi connection to server for data offload.
- Possible operator pushbuttons for start/stop.

## Current design layout

### Power/data distribution framework mockup

```mermaid
flowchart LR
    b[LiPo battery pack]
    r[LiPo power regulator]
    d[LiPo S-motor drivers]
    m[Stepper motors]
    s[Rotary Sensors]
    5[Raspberry Pi 5]
    e[ESP32-C3 SuperMini]
    o["Output shafts (wheels)"]
    l[RPLIDAR A2]
    c[Depth camera]
    f[Cliff sensors]

    b -->|Unfiltered\n power| r
    r -->|10V\n High A| d
    r -->|5V| 5
    r -->|5V| e
    r -->|5V| s
    r -->|5V| l
    r -->|5V| c
    r -->|5V| f
    d -->|10V\n High A| m

    5 <-->|UART\ncommands & telemetry| e
    e -->|Actuator\ncommands| d
    s -->|Encoder\nreturns| e

    m <-->|Mechanical\n connection| s
    m <-->|Mechanical\n connection| o

    5 -->|LIDAR\n commands| l
    l -->|LIDAR\n retunrs| 5
    5 -->|Camera\n commands| c
    c -->|Camera\n returns| 5

    f -->|Safety\nreturns| e
```

The selected microcontroller board is the ESP32-C3 SuperMini. It owns the
real-time motor-control loop, encoder acquisition, and
safety inputs such as cliff sensors. The Raspberry Pi 5 owns the higher-level
robot runtime, LiDAR and depth-camera integration, SLAM, and backend
telemetry. The two processors exchange commands and status over UART.

The ESP32 firmware is an ESP-IDF project. Its planned component boundaries are
`robot_config`, `robot_protocol` (UART), `motor_control`, `encoders`,
`kinematics`, `odometry`, `safety`, and `telemetry`.
