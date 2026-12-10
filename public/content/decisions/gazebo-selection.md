# Simulator selection: Gazebo without ROS

Status: accepted. Related user story: #33, default simulation scenario.

## Context

Development must be possible without the physical robot. Movement commands
should drive simulated wheels and move the robot in a world with collisions.
Sensor measurements should change with that movement and feed the same C++
collector and processing code used by hardware, including future SLAM.
Vision was outside the scope at the time of selection. The project will not use
ROS.

## Decision and rationale

Use Gazebo with direct C++ integration, without ROS 2.

Gazebo provides world, physics and sensor simulation through its modular
simulation systems. Its sensor support includes LiDAR, and its C++ server API
allows the simulator to be embedded in our application. These capabilities fit
the required command, movement and measurement loop.
See the [Gazebo architecture](https://gazebosim.org/docs/jetty/architecture/),
[sensor tutorial](https://gazebosim.org/docs/jetty/sensors/) and
[C++ server API](https://gazebosim.org/api/sim/10/classgz_1_1sim_1_1Server.html).

Gazebo owns the world, physics and sensor generation. Our C++ adapters translate
measurements into the shared sensor interfaces. Collection and processing remain
application responsibilities. Direct integration fits the project's decision
to exclude ROS and avoids introducing middleware we will not otherwise use.

## Alternatives considered

- NVIDIA Isaac Sim: judged too resource-intensive and broader than required
  for this scope, particularly while vision was excluded. NVIDIA publishes its
  [hardware requirements](https://docs.isaacsim.omniverse.nvidia.com/latest/installation/requirements.html).
  The decision is a judgment about our project's needs, not a measured performance
  comparison with Gazebo.
- Webots: considered as an alternative, but Gazebo was judged a better fit for
  our physics and direct C++ integration requirements. This records the selection
  judgment; it does not establish that Webots lacks those capabilities or that
  Gazebo has universally better physics.

## Consequences

We maintain the robot/world models and C++ adapters, including sensor conversion
and simulation-time handling. Simulated and physical sources share collection
and processing interfaces. Simulation still needs hardware calibration and
validation against real measurements before its results can establish physical
robot behavior.

The linked sources support technical capabilities and published requirements.
Scope, integration preferences and the choice between alternatives are project
decisions. No comparative benchmark is claimed.
