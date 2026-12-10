import assembly from './assembly-v3.json';

export { default as wheelMounts } from './wheel-mounts.json';

export type Part = {
  id: string;
  title: string;
  category: string;
  short: string;
  what: string;
  why: string;
  connects: string;
  note?: string;
  doc: string;
  position: [number, number, number];
};

export const parts: Part[] = [
  {
    id: 'lidar',
    title: 'RPLIDAR A2',
    category: 'Perception',
    short: 'A little spin. A whole room.',
    what: 'A rotating 2D laser scanner that measures distances in a horizontal plane.',
    why: 'Its scans, wheel odometry and calibrated gyro heading feed RTAB-Map to estimate where Columbot is and build a map.',
    connects:
      'Pi 5 UART and motor PWM; the sensor collector timestamps complete rotations.',
    note: 'Position and housing follow Mecanum_assemblyv3.FCStd. Surface finish is illustrative.',
    doc: 'pi/lidar-driver.md',
    position: [0, 0.06, -0.007],
  },
  {
    id: 'camera',
    title: 'Orbbec Astra',
    category: 'Perception',
    short: 'The front-facing perspective.',
    what: 'A colour and depth camera, mounted on the front edge of the chassis.',
    why: 'Adds a view of the world beyond a single scan plane. Live preview is separate from the current 2D SLAM estimator.',
    connects: 'Pi camera preview service, then the gateway and dashboard.',
    note: 'Housing and tilt follow the saved assembly. Lens details are illustrative.',
    doc: 'pi/depthcamera.md',
    position: [0, 0.04, -0.13],
  },
  {
    id: 'drivetrain',
    title: 'Three-wheel drive',
    category: 'Locomotion',
    short: 'Forward. Sideways. Around.',
    what: 'Three geared NEMA17 stepper motors, with angled-roller mecanum wheels.',
    why: 'Independent wheel speeds allow planar translation and turning in a compact footprint.',
    connects:
      'TMC2209 drivers receive STEP/DIR from the ESP32. AS5600 encoders measure real wheel rotation.',
    note: 'Motor positions and shaft axes follow the saved assembly. Wheels are absent from CAD; the 80 mm nine-roller wheels are estimated.',
    doc: 'hardware/motor-testing/README.md',
    position: [0.084, 0.035, -0.06],
  },
  {
    id: 'pi',
    title: 'Raspberry Pi 5',
    category: 'Compute',
    short: 'The bigger picture.',
    what: 'The onboard Linux computer running the shared C++ robot runtime.',
    why: 'Collects measurements, runs RTAB-Map, applies drive limits and connects the physical robot to Robo-Twin.',
    connects:
      'LiDAR, camera service, IMU and the ESP32 UART bridge. Outbound authenticated WebSocket to the gateway.',
    note: 'Saved assembly placement retained. Board details illustrate the simplified CAD envelope; not an exact manufacturer model.',
    doc: 'overview/runtime-walkthrough.md',
    position: [-0.074, 0.021, 0.033],
  },
  {
    id: 'esp32',
    title: 'ESP32-C3',
    category: 'Compute',
    short: 'Small board. Precise timing.',
    what: 'A SuperMini microcontroller dedicated to the drivetrain.',
    why: 'Generates motor pulses and enforces local watchdogs independently of mapping and network work.',
    connects:
      'Binary UART to Pi; STEP/DIR to three drivers; I²C multiplexer to three AS5600 sensors.',
    note: 'Saved assembly placement retained. Board surface details are illustrative.',
    doc: 'firmware/esp32_bridge.md',
    position: [0.095, 0.023, 0.017],
  },
  {
    id: 'encoders',
    title: 'AS5600 encoders',
    category: 'Feedback',
    short: 'Measure motion. Don’t assume it.',
    what: 'Three magnetic absolute-angle sensors near the motor assemblies.',
    why: 'Measured wheel rotation becomes velocity and encoder odometry. Missing measurements never become fabricated positions.',
    connects:
      'I²C multiplexer channels to ESP32; timestamped feedback over UART to Pi.',
    note: 'Three sensor placements follow the saved assembly. Board surface details are illustrative.',
    doc: 'pi/odometry.md',
    position: [-0.08, 0.039, -0.05],
  },
  {
    id: 'imu',
    title: 'IMU',
    category: 'Feedback',
    short: 'A second sense of heading.',
    what: 'An inertial sensor documented by the runtime, including calibrated gyro readings.',
    why: 'Gyro heading helps scan compensation and planar pose estimation. Acceleration is not an input to current planar SLAM.',
    connects: 'Pi I²C bus; collector and SLAM worker.',
    note: 'Not present in the assembly CAD. Documentation only; no guessed sensor added to the render. The schematic and runtime guide specify different buses.',
    doc: 'pi/imu.md',
    position: [0.05, 0.019, 0.08],
  },
  {
    id: 'platform',
    title: 'Top deck',
    category: 'Configuration',
    short: 'Room for your next question.',
    what: 'The perforated laser-cut top deck from the separate V2 fabrication CAD.',
    why: 'Covers the middle deck and provides mounting holes.',
    connects: 'The top deck is registered to the V2 plate layout.',
    note: 'Not present in Mecanum_assemblyv3.FCStd. Not mixed into this assembly render.',
    doc: 'hardware/The_hardware_explained_for_dummies.md#mounting-your-own-sensors-on-the-platform-hat',
    position: [0, 0.088, 0],
  },
  {
    id: 'chassis',
    title: 'Chassis & fabrication',
    category: 'Structure',
    short: 'Everything has its place.',
    what: 'The 4 mm base plate from Mecanum_assemblyv3.FCStd.',
    why: 'Carries the saved motor and compute layout.',
    connects: 'Motor mounts, electronics, battery and LiDAR holder.',
    note: 'Stored assembly shape exported without reapplying placements or cutting geometry. Separate V2 shell parts are not part of this assembly.',
    doc: 'model-notes.md',
    position: [0, 0.051, 0],
  },
  {
    id: 'battery',
    title: 'Battery & power',
    category: 'Power',
    short: 'One pack. Three power rails.',
    what: '11.1 V 4500 mAh LiPo pack, protection circuit and regulated 5 V converter.',
    why: 'Battery-side voltage drives motors; regulated power supplies compute and sensors.',
    connects:
      'BMS, fuse and buck converter. ESP32 supplies selected low-power 3.3 V devices.',
    note: 'Battery, protection board and buck converter positions follow the saved assembly. Materials are illustrative.',
    doc: 'hardware/tuning-checklist.md',
    position: [-0.092, 0.036, 0.055],
  },
  {
    id: 'drivers',
    title: 'TMC2209 drivers',
    category: 'Locomotion',
    short: 'Logic becomes torque.',
    what: 'Three stepper motor driver boards.',
    why: 'Supply motor current while the ESP32 handles timing. Driver straps and current settings affect motion and heat.',
    connects: 'Battery-side power, ESP32 STEP/DIR and the NEMA17 motors.',
    note: 'Three saved driver placements retained, including the stacked pair. Board detail is illustrative, not an exact TMC2209 model.',
    doc: 'firmware/esp32_bridge.md',
    position: [0.058, 0.029, 0.052],
  },
];

for (const part of parts) {
  const source = assembly.find((item) => item.partId === part.id);
  if (source) {
    const [min, max] = source.renderBoundsM;
    part.position = [
      (min[0] + max[0]) / 2,
      (min[1] + max[1]) / 2 + 0.015,
      (min[2] + max[2]) / 2,
    ];
  }
}

export const findPart = (id: string) => parts.find((part) => part.id === id);
export function cadPoint([x, y, z]: number[]): [number, number, number] {
  return [x / 1000, z / 1000, (91.339 - y) / 1000];
}

export const asset = (path: string) => `${import.meta.env.BASE_URL}${path}`;

export function routeHash(part?: string, doc?: string) {
  const params = new URLSearchParams();
  if (part) params.set('part', part);
  if (doc) params.set('doc', doc);
  return `#${params}`;
}

export function readRoute() {
  const params = new URLSearchParams(location.hash.slice(1));
  return {
    part: findPart(params.get('part') || '')?.id,
    doc: params.get('doc') || undefined,
  };
}

export function platformOffset(progress: number): [number, number, number] {
  // Lift vertically off supports, translate clear, then lower to the bench.
  const t = Math.max(0, Math.min(1, progress));
  const smooth = (n: number) => n * n * (3 - 2 * n);
  if (t < 0.3) return [0, smooth(t / 0.3) * 0.1, 0];
  if (t < 0.72) return [smooth((t - 0.3) / 0.42) * 0.31, 0.1, 0];
  return [0.31, 0.1 - smooth((t - 0.72) / 0.28) * 0.186, 0];
}
