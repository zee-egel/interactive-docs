# SLAM selection: standalone RTAB-Map

Related story: #73, live estimated 2D map and robot pose while driving.

Use RTAB-Map's native C++ core in the shared Pi runtime. ROS and ROS 2 are not
allowed. The same processing code consumes the collector's measured LiDAR and
wheel-encoder frames with either the Gazebo or physical hardware adapter.

RTAB-Map supports laser-based planar mapping and has a standalone C++ API. It
also supports RGB-D input, so a future depth camera can contribute without
introducing a second mapping framework. This change integrates LiDAR and
odometry only; it does not implement an IMU or camera driver.

Use planar scan matching and graph optimization, allowing translation in both
body axes for the mecanum drivetrain. Preserve encoder odometry as its own
run-relative estimate. Map corrections must not reset encoder measurements or
change motor commands. Simulator world poses and known room polygons are
validation references, never mapper inputs.

SLAM Toolbox would require ROS integration. Cartographer accepts the relevant
sensors, but its upstream repository states that it is no longer actively
maintained. Neither is selected. RTAB-Map adds substantial native dependencies;
pin the implementation version, build the headless core, and test the exact
dependency recipe used by CI and deployment.

Pi 5 throughput, thermal behavior and memory use require a physical benchmark.
A desktop simulator demo establishes integration and mapping behavior, not
onboard performance. Depth processing and IMU fusion need their own calibration,
clock synchronization, performance measurements and implementation work.

Sources:

- [RTAB-Map project and research papers](https://introlab.github.io/rtabmap/)
- [Standalone library and C++ API](https://github.com/introlab/rtabmap)
- [Planar registration and sensor options](https://github.com/introlab/rtabmap/blob/master/corelib/include/rtabmap/core/Parameters.h)
- [SLAM Toolbox integration](https://github.com/SteveMacenski/slam_toolbox)
- [Cartographer maintenance notice](https://github.com/cartographer-project/cartographer)
