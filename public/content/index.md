# Robo-Twin project guide

The browser dashboard can drive the indoor robot or its Gazebo simulation,
show live LiDAR and SLAM, and inspect saved maps. Both use the same C++ robot
runtime. Start with the simulator to check the whole path from a browser
command to a measured response.

## First run

1. From the repository root, run `docker compose up -d --build`. The first build installs the simulator dependencies.
2. Follow `docker compose logs -f simulator` until the world is running. Open the [dashboard](http://localhost:8080), select **Simulator**, then choose **Manual drive**. Click **Enable control**, briefly hold W, release it and check the measured motion. See [manual controls](application/manual-control.md) for the keys and stop behaviour.
3. Open the SLAM view to see the map built from measured scans and wheel odometry. The [simulator view](simulator-view.md) shows the world geometry and actual pose for comparison.
4. Run `docker compose down` to stop the local stack. For an installation that can also accept a connection from the physical Pi, follow the [laptop setup](deployment/laptop.md).

## Find the right guide

| Task | Guide |
| --- | --- |
| Trace a drive command or sensor reading through the code | [Control and telemetry walkthrough](overview/runtime-walkthrough.md) |
| Change the world, initial pose or sensor noise | [Environments](simulator-environments.md) · [Scenarios](simulator-scenarios.md) · [Disturbances](simulator-disturbances.md) |
| Build the Pi runtime or add a sensor | [Pi setup and module guides](pi/index.md) |
| Work on the physical robot | [Installed hardware](hardware/The_hardware_explained_for_dummies.md) · [Drive limits and calibration](hardware/tuning-checklist.md) · [Firmware update](firmware/uart-updates.md) |
| Inspect a map or recover a raw recording | [LAS and MCAP viewer](application/las-maps.md) · [Recording and retrieval](pi/recordings.md) |
| Change a message or endpoint | [API and WebSocket contract](application/api.md) |
| Build, test or deploy a change | [Native and end-to-end tests](simulator.md#build-and-smoke-test) · [CI](deployment/ci.md) · [RoboForge deployment](deployment/raspberry-pi.md) |

## Project record

The [System Architecture Diagrams (SADs)](overview/system-diagram.md) include the
[Sprint 1 baseline](overview/system-diagram.md#start-system-architecture-sprint-1),
[Sprint 2 snapshot](overview/system-diagram.md#preserved-sprint-2-snapshot),
[Sprint 3 submission](overview/system-diagram.md#sprint-3-submission) and
[Sprint 4 target](overview/system-diagram.md#target-robot-architecture-end-of-sprint-4).
The [deployment diagram](overview/deployment-diagram.md) covers the server and CI.

The [motor test results](hardware/motor-testing/README.md)
and [sensor validation](simulator-validation.md) give the measurements behind
the current limits. The [product vision](overview/product-vision.md) and
[user stories](project/user-stories.md) describe the intended capabilities.
