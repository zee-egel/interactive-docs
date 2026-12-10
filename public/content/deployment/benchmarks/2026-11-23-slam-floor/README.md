# WBH floor SLAM results

On the updated WBH floor, the stock robot ran both routes with CPU LiDAR.
Gazebo supplied ground truth for scoring. The estimator used LiDAR, encoders
and IMU measurements.

| Route | Distance | XY error (RMSE / max) | Scored / false closures | Longest gap between fresh poses |
| --- | ---: | ---: | ---: | ---: |
| Forward | 400.93 m | 4.87 / 11.65 cm | 2,835 / 0 | 1.0 sim s |
| Reverse | 401.16 m | 9.53 / 16.68 cm | 2,840 / 0 | 1.5 sim s |

The Ryzen 7 9800X3D took 150 ms forward and 141 ms reverse at the 95th
percentile per keyframe. Raspberry Pi 5 timing remains unmeasured.
