# Columbot source-aligned assembly

The render follows [`Mecanum_assemblyv3.FCStd`](CAD/Mecanum_assemblyv3.FCStd), the latest checked-in positioned assembly. Its SHA-256 is `5f501f3cb772940c9ac0e717675f8e3097df4e5743ae1546402e0667af0ae063`. It contains 17 components, including the base plate, three motors, camera, Pi, ESP, three drivers, LiDAR, three encoders, battery, battery protection and buck converter.

Saved BREP shapes already contain their assembly placements. The exporter does **not** apply the XML placements to those shapes again. It converts CAD millimetres to browser metres, centres CAD XY at `(45, 117.1115)` and maps CAD +Y forward to browser −Z. XML placements provide local frames for cosmetic details only. No Boolean cuts or inferred offsets conceal intersections. The original source files are unchanged.

The source envelope is **260 × 254.223 × 67.8 mm**, without wheels. `models/assembly-v3-report.json` records each part's source bounds, render bounds and local frame. The exporter asserts this envelope and reports source intersections rather than altering the design.

## Render detail and limits

- Base plate, motor envelopes, camera housing, battery and LiDAR geometry come directly from the saved assembly. Materials are illustrative, with neutral studio lighting and contact shadows.
- Pi, ESP, driver and encoder CAD shapes are simplified solid envelopes. The viewer replaces these boxes with thinner circuit boards, chips, pins and connectors inside the same local envelopes. These details are illustrative, not exact manufacturer geometry.
- Wheels are **not in the source assembly**. The estimated 80 mm, nine-roller wheels align to each saved motor's 2.5 mm-radius shaft. Ground clearance is estimated from these wheels.
- The separate `ColumBotv2` fabrication files describe a different revision. Their side panels, middle deck and top deck are not mixed into this assembly. The IMU and top-deck entries remain documentation-only; no guessed model is added.
- The source itself has three envelope intersections: camera/upper driver (121.056 mm³), Pi/rear encoder (9.3 mm³), and upper driver/LiDAR (798.059 mm³). Smaller board representations reduce the visual bulk, but this is **not a collision-free, fabrication-validated assembly**. Correct those interfaces in source CAD before manufacturing.
- Wiring is not present in the assembly and is not rendered. The previous V2 cable overlay does not match these placements.

## Wiring

The diagram is revision **1.5.1**, dated **9 November 2026**. It documents electrical connections, not physical harness routes. Harness lengths, tie points and terminations require an as-built reference. The drawing does not map its A1/A2/B1/B2 labels to the numbered Joy-IT connector. Motor 1 is rear, motor 2 is front-left, and motor 3 is front-right, following the [mecanum drive layout](hardware/Mecanum%20wheel%20kinematics.md).

![Columbot electrical schematic, revision 1.5.1, 2026-11-09](assets/Schematic_Columbot_2026-11-09.png)

| Circuit            | Connections in revision 1.5.1                                                                                                                                                                                                                                         |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| U8 to U4, motor U1 | ESP32 GPIO20 → DIR, GPIO21 → STEP.                                                                                                                                                                                                                                    |
| U8 to U5, motor U2 | ESP32 GPIO9 → DIR, GPIO10 → STEP.                                                                                                                                                                                                                                     |
| U8 to U6, motor U3 | ESP32 GPIO7 → DIR, GPIO8 → STEP.                                                                                                                                                                                                                                      |
| Motor phases       | Each matching U4/U1, U5/U2 and U6/U3 pair uses M1A → A1, M1B → B1, M2A → A2 and M2B → B2. These are names on the Columbot drawing. The [manufacturer drawing](https://neo.bttwiki.com/en/docs/accessories-docs/tmc-driver/tmc-2209/) identifies the V1.3 module pins. |
| Pi ↔ ESP32 UART    | Pi GPIO14 / pin 8 TX → ESP32 GPIO5. ESP32 GPIO6 → Pi GPIO15 / pin 10 RX.                                                                                                                                                                                              |
| Pi ↔ LiDAR         | Pi GPIO4 / pin 7 TX → LiDAR RX. LiDAR TX → Pi GPIO5 / pin 29 RX. Pi GPIO18 / pin 12 → LiDAR PWM.                                                                                                                                                                      |
| Camera             | Orbbec Astra USB → Raspberry Pi. The [camera runtime](pi/depthcamera.md) specifies a USB 2.0 port.                                                                                                                                                                    |
| ESP32 I²C          | GPIO4 SDA and GPIO3 SCL feed U11 PCA9548A, U21 INA260 and U23 IMU. The [current Pi IMU guide](pi/imu.md) instead places the IMU on Pi GPIO2/3.                                                                                                                        |
| Encoders           | Mux SC4/SD4 → U12, SC3/SD3 → U13, SC2/SD2 → U14. On each AS5600, SC → SCL, SD → SDA and DIR → ground.                                                                                                                                                                 |
| Power distribution | U20 BMS VOUT → U21 INA260 VIN+. INA260 VIN− supplies the motor VM rail and U17 buck input. Buck output supplies the 5 V rail. The ESP32 supplies the 3.3 V rail. Follow the source drawing for return paths and switch connections.                                   |

## Reproduce the export

Run `npm run docs:sync` to refresh the curated documentation. Use the existing CAD environment to regenerate the viewer assets; manufacturer STEP files are not needed.

```sh
.venv-cad/bin/python scripts/export-cad.py --source /Users/rm/Code/h-robo-twin-rsl
```

The exporter writes `columbot-v3.glb`, `assembly-v3-report.json`, `src/assembly-v3.json` and `src/wheel-mounts.json` together. The original V2 assets are retained but no longer used by the viewer.
