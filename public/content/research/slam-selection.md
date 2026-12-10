# SLAM selection for RoboForge

*16 November 2026*

## Summary

RoboForge should use **2D LiDAR SLAM with RTAB-Map's standalone C++ library**, supported by wheel odometry and the IMU. Its support for map reuse and control over map growth suits repeated drives through the Wibauthuis (WBH) floor. Detecting moved furniture requires a separate comparison with a saved reference map. The original Orbbec Astra can be added later.[^implementation-status]

## Introduction

RoboForge is being developed to map indoor spaces and find its position while driving through them. A further aim is to compare the surroundings with a saved map and detect changes, such as furniture that has moved.

SLAM stands for *simultaneous localisation and mapping*. It builds a map while estimating the robot's position. Once a map exists, localisation lets the robot find its position in that saved map. The choice of SLAM solution must fit the robot platform and support these uses.

### Main research question

> Which SLAM solution best suits the RoboForge robot platform for mapping, localisation and future change detection?

### Supporting questions

1. What is the robot platform, and which inputs and outputs must it support?
2. What environment must the robot map, and how should it detect changes within that environment?
3. Which SLAM approaches and implementations suit the robot platform?
4. How should SLAM processing and memory use be managed on the Raspberry Pi 5?

### Research approach

The choice depends on algorithm suitability and integration effort, so this study combines research papers with inspection of the libraries' C++ interfaces. Papers explain algorithms and limitations; code and documentation establish available capabilities. Hardware specifications establish sensor constraints. Performance examples are assessed against their hardware, sensors and SLAM variant.

Standalone operation and the available sensors determine eligibility. The shortlist covers different trade-offs: a library for LiDAR and cameras, a dedicated LiDAR framework and a compact 2D library. The full-floor route adds loop closure to the comparison; repeated inspections add saved-map localisation and reference preservation.

## 1. Robot platform

RoboForge uses mecanum wheels and a Raspberry Pi 5 with 8 GB RAM. The SLAM software must integrate with its standalone C++ runtime, without ROS or ROS 2. The available sensor inputs are listed below; the original Orbbec Astra is an optional later addition.

| Input | Role |
| --- | --- |
| RPLIDAR A2M8 | Measures surrounding geometry in a horizontal plane. |
| Wheel encoders | Estimate movement, including sideways movement from the mecanum wheels. |
| MPU-9255 inertial measurement unit (IMU), on a GY-9250/6500-style breakout | Supplies rotation and acceleration measurements; the gyro supports heading estimation. |
| Original Orbbec Astra, optional | Supplies colour and depth images for visual place recognition and observations above or below the LiDAR plane. |

The MPU-9255 datasheet specifies an initial gyroscope zero-rate output tolerance of ±5°/s at 25 °C ([InvenSense, 2014, p. 8, Table 1](https://robu-prod-media.s3.ap-south-1.amazonaws.com/uploads/2020/10/MPU-9255-Datasheet.pdf#page=8)). This supports measuring and correcting the gyro's stationary bias before estimating heading. Its magnetometer should initially stay out of heading estimation because motors and surrounding objects can disturb its readings ([VectorNav, n.d.](https://www.vectornav.com/resources/inertial-navigation-primer/specifications--and--error-budgets/specs-magerrorsources)). The sensors also need consistent timestamps and known mounting positions.

The required outputs are:

- The robot's position and heading, with an indication of uncertainty.
- A saveable 2D occupancy map showing free, occupied and unknown space.
- Localisation in that saved map during later drives.
- A separate overlay showing observed changes, their locations and confidence.

A dense 3D model and labels such as "chair" or "table" are optional extensions.

Save the graph and observations alongside the occupancy map, sensor calibration and map version so later drives can reuse the same reference.

## 2. What environment must the robot map, and how should it detect changes within that environment?

The target is the 3,250 m² WBH floor, containing rooms, corridors and furniture. Walls provide relatively stable reference geometry. Repeated corridor layouts can look alike, while wheel slip causes the estimated position to drift. A suitable system therefore needs *loop closure*: recognising a previously visited place and using that match to correct earlier position estimates ([Hess et al., 2016](https://doi.org/10.1109/ICRA.2016.7487258)).

For change detection, keep a reference map from the initial mapping run. On later drives, localise against that reference and compare new measurements in the same coordinate system. Store new observations separately to preserve the differences.

The comparison should distinguish:

- **Added geometry:** a previously free area now contains an obstacle.
- **Removed geometry:** a previously occupied area has been observed as free.
- **Unknown:** the area is outside the sensor's view or hidden behind something.

An unseen chair is not necessarily a removed chair. A 2D occupancy grid distinguishes occupied, free and unknown space ([Elfes, 1989](https://doi.org/10.1109/2.30720)). Use repeated observations and a tolerance for measurement and position errors to identify persistent changes. Pause comparison when localisation becomes unreliable, since a shifted scan can make stationary walls appear to have moved.

```mermaid
flowchart TD
    R["Saved reference map"] --> L["Localise the robot"]
    S["New sensor observations"] --> L
    L --> A["Place observations in map coordinates"]
    S --> A
    R --> C["Compare visible areas"]
    A --> C
    C --> F["Check repeated evidence and position uncertainty"]
    F --> O["Report added or removed geometry"]
    C --> U["Keep hidden or unobserved areas unknown"]
```

*Figure 1. Proposed change detection during a later drive. The reference map stays unchanged.*

A moved chair may produce a removal at its old position and an addition at its new position. Linking both changes to the same chair requires tracking or matching that object's appearance. The A2M8 only sees objects intersecting its scan plane, so a depth camera would add useful shape and height information. PCL provides a C++ example of geometric change detection between 3D point clouds, offering a possible extension for depth data ([Kammerl, n.d.](https://pointclouds.org/documentation/tutorials/octree_change.html)).

Camera footage should be kept and used only for mapping purposes. Plan mapping runs when few people are present to limit incidental recording. Face blurring is a possible measure to investigate later, when integrating the camera.

## 3. Which SLAM approaches and implementations suit the robot platform?

### Choosing the approach

**2D LiDAR SLAM** is the most direct fit. The A2M8 already supplies horizontal scans, and the robot mainly moves along a floor. Wheel odometry and gyro measurements can predict movement between scans. Scan matching then aligns the measured geometry to improve that estimate.

**Visual or RGB-D SLAM** estimates movement from camera observations. It is useful for a later camera extension, but making it the primary approach would make mapping depend on a sensor that is currently optional. **3D LiDAR SLAM** requires spatial measurements that the A2M8's single scan plane does not provide.

Sensor choice and map correction are separate design choices. A *pose graph* stores selected robot positions and the measured relationships between them. When a loop closes, the graph adjusts those positions to reduce accumulated error ([Labbé & Michaud, 2019](https://doi.org/10.1002/rob.21831)). A Rao-Blackwellized particle filter instead maintains possible robot trajectories, each with an associated map. The number of particles affects memory and processing requirements ([Grisetti et al., 2007](https://doi.org/10.1109/TRO.2006.889486)). For the WBH floor, a 2D pose graph offers a clear route to correcting long loops.

### Choosing the implementation

The comparison gives first priority to mapping and reusing the whole floor within the standalone runtime. The workload must fit the Pi, and future student teams must be able to maintain the software. Camera support is useful after those needs are met.

| Standalone C++ implementation | Main advantage | Main trade-off |
| --- | --- | --- |
| RTAB-Map core | Provides graph correction, saved-map localisation and controls over active map size, with a later RGB-D route. | LiDAR-only revisits depend on the position estimate; OpenCV and PCL add dependencies. |
| Cartographer 2D | Uses local submaps and scan-to-submap matching to correct larger loops. | Upstream is no longer actively maintained. |
| LaMa GraphSlam2D | Provides a compact library for 2D mapping and graph-based loop closure. | Focuses on 2D LiDAR; RGB-D integration would need a separate pipeline. |

RTAB-Map is preferred because its C++ core can save and reopen a map database, and its configuration supports localisation without continually adding new map nodes ([IntRoLab, 2026](https://github.com/introlab/rtabmap/tree/0.24.2)). These capabilities address repeated visits directly. Sensor fusion and scheduling belong in the robot runtime. The larger dependency set is an accepted cost for map reuse and memory controls; camera support is an additional benefit.

Orbbec's OpenNI2 SDK lists the original Astra and provides a C++ interface and ARM64 packages, giving the camera a standalone integration route ([Orbbec, n.d.](https://github.com/orbbec/OpenNI_SDK)).

Cartographer's submaps and loop-closure search directly address mapping larger spaces ([Hess et al., 2016](https://doi.org/10.1109/ICRA.2016.7487258)). The maintenance burden weighs against it for a project that future student teams must continue ([Cartographer Authors, n.d.](https://github.com/cartographer-project/cartographer)).

LaMa is attractive when a smaller library is the priority. Its Raspberry Pi example concerns Online SLAM, described for environments without considerable loops. The separate GraphSlam2D interface adds loop-closure search and graph optimisation, so the Pi example does not directly describe that variant's workload ([Pedrosa, n.d.](https://github.com/iris-ua/iris_lama)).

Without camera images, RTAB-Map looks for revisits near the robot's estimated position. Drift can cause missed revisits, while similar corridors can produce wrong matches. Wheel calibration, gyro bias handling and search configuration therefore matter for the full-floor route ([IntRoLab, 2026](https://github.com/introlab/rtabmap/blob/0.24.2/corelib/include/rtabmap/core/Parameters.h)).

Reconsider Cartographer if long loops remain unreliable after tuning RTAB-Map's search. Reconsider LaMa's graph implementation if a smaller, strictly 2D system becomes the priority.

## 4. How should SLAM processing and memory use be managed on the Raspberry Pi 5?

Start with a 5 cm occupancy grid. A grid footprint of exactly 3,250 m² contains 1.3 million cells, using about 5 MiB for one four-byte value per cell. Allow additional memory for extra cells around the floor, the graph, scans, images and temporary data. Halving the cell size quadruples the cell count, so finer detail needs a reason, such as detecting smaller objects.

Processing cost depends on the points per scan, retained graph nodes and number of possible revisits. In Labbé and Michaud's experiments, map updates became more expensive as the graph grew; memory management reduced that cost by moving nodes out of active memory ([Labbé & Michaud, 2019](https://doi.org/10.1002/rob.21831)).

Run wheel and gyro estimation frequently, with scan matching in a separate worker. Use selected observations, or *keyframes*, for graph updates, initially around 1–2 per second and only after useful movement. At 2 updates per second, use the 500 ms interval as a scheduling budget. Keep queues bounded to prevent a backlog of stale observations. Reduce scan density or mapping frequency if processing falls behind, while preserving enough overlap between scans.

RTAB-Map moves older nodes into long-term storage when active-node or map-update-time thresholds are exceeded. Its LiDAR proximity search uses active nodes, so retain the floor locations needed for revisits ([IntRoLab, 2026](https://github.com/introlab/rtabmap/blob/0.24.2/corelib/include/rtabmap/core/Parameters.h)). During later inspection drives, use localisation mode and store change observations separately to avoid growing the reference on every visit.

```mermaid
flowchart TD
    W["Wheel encoders"] --> F["Wheel and gyro fusion"]
    I["MPU-9255 gyro"] --> F
    F --> S["LiDAR scan matching"]
    L["RPLIDAR A2M8"] --> S
    S --> G["RTAB-Map pose graph and loop closure"]
    A["Optional Astra RGB-D"] -.-> G
    G --> M["Robot pose and occupancy map"]
    M --> R["Save a reference after mapping"]
    R -. "Load for later localisation" .-> G
    R --> C["Compare changes on later drives"]
    M --> C
    L --> C
    A -.-> C
    C --> O["Change overlay"]
```

*Figure 2. Proposed standalone C++ architecture. Camera observations support later extensions.*

## Conclusion

Use **RTAB-Map core for 2D LiDAR SLAM**, with wheel odometry and gyro measurements supporting movement estimation. Saved-map localisation and control over map growth justify the choice for RoboForge's repeated floor inspections. The Astra provides a route to later depth observations.

Build change detection as a separate comparison against a versioned reference, with an overlay for added and removed geometry.

This selection logic can guide other indoor robots with planar LiDAR, usable odometry and repeated visits. Restricted memory gives a smaller library more weight; large drift makes broader place recognition more important. Uneven terrain requires reconsidering the assumption that the robot moves in a plane.

## References

Cartographer Authors. (n.d.). *Cartographer* [Computer software]. GitHub. Retrieved November 16, 2026, from https://github.com/cartographer-project/cartographer

Elfes, A. (1989). Using occupancy grids for mobile robot perception and navigation. *Computer, 22*(6), 46–57. https://doi.org/10.1109/2.30720

Grisetti, G., Stachniss, C., & Burgard, W. (2007). Improved techniques for grid mapping with Rao-Blackwellized particle filters. *IEEE Transactions on Robotics, 23*(1), 34–46. https://doi.org/10.1109/TRO.2006.889486

Hess, W., Kohler, D., Rapp, H., & Andor, D. (2016). Real-time loop closure in 2D LIDAR SLAM. In *2016 IEEE International Conference on Robotics and Automation (ICRA)* (pp. 1271–1278). IEEE. https://doi.org/10.1109/ICRA.2016.7487258

IntRoLab. (2026). *RTAB-Map* (Version 0.24.2) [Computer software]. GitHub. https://github.com/introlab/rtabmap/tree/0.24.2

InvenSense. (2014). *MPU-9255 product specification* (Revision 1.0, Document No. DS-000007). https://robu-prod-media.s3.ap-south-1.amazonaws.com/uploads/2020/10/MPU-9255-Datasheet.pdf

Kammerl, J. (n.d.). *Spatial change detection on unorganized point cloud data*. Point Cloud Library. https://pointclouds.org/documentation/tutorials/octree_change.html

Labbé, M., & Michaud, F. (2019). RTAB-Map as an open-source lidar and visual simultaneous localization and mapping library for large-scale and long-term online operation. *Journal of Field Robotics, 36*(2), 416–446. https://doi.org/10.1002/rob.21831

Orbbec. (n.d.). *OpenNI2 SDK* [Software documentation]. GitHub. Retrieved November 16, 2026, from https://github.com/orbbec/OpenNI_SDK

Pedrosa, E. (n.d.). *LaMa: A localization and mapping library* [Computer software]. GitHub. Retrieved November 16, 2026, from https://github.com/iris-ua/iris_lama

VectorNav. (n.d.). *3.5 Magnetic error sources*. https://www.vectornav.com/resources/inertial-navigation-primer/specifications--and--error-budgets/specs-magerrorsources

[^implementation-status]: This document records the selection research carried out before implementation. By 16 November 2026, RTAB-Map's live 2D SLAM and completed-map storage were implemented. Saving and reloading the SLAM graph for later localisation, and detecting added or removed geometry, remained to be implemented.
