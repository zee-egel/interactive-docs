# Physical robot tuning checklist

Work through this once the robot is assembled. Change one setting at a time and keep the recordings.

- [ ] **Mechanics:** check wheel alignment, roller movement, grip and rigid sensor mounts; measure actual chassis dimensions and wheel radii.
- [ ] **Power:** set motor current and battery limits; check voltage sag and temperatures under load.
- [ ] **Communication:** finish drive/feedback integration; verify command timeout, stop behaviour and recovery after disconnects.
- [ ] **Motors and encoders:** verify wheel directions, encoder scale and reliable readings; check for missed steps.
- [ ] **Drive response:** tune speed limits, acceleration and braking for smooth forward, reverse, sideways and turning motion.
- [ ] **IMU:** verify mounting axes, warmup, gyro bias and noise with motors running. See the [IMU guide](../pi/imu.md).
- [ ] **LiDAR:** calibrate position and bearing; check scan mode, rate, useful range and motion distortion.
- [ ] **Camera, if fitted:** calibrate intrinsics, mounting transform and depth scale where applicable.
- [ ] **Timing:** align sensor timestamps; check latency, jitter and dropped measurements under normal system load.
- [ ] **Odometry:** measure distance and heading errors on straight, sideways, turning and closed routes against an independent reference.
- [ ] **Sensor fusion:** tune sensor confidence on good-grip and slip runs; check drift, dropout fallback and recovery.
- [ ] **SLAM:** tune registration thresholds, map resolution and loop closure; measure final pose error and map consistency separately from odometry.
- [ ] **Runtime:** check CPU/memory use, control latency and network reliability with all sensors active.
- [ ] **Validation:** repeat on different floors, battery levels and temperatures. Save error statistics, recordings and a working configuration; update simulator parameters from the results.
