import { useMemo } from 'react';
import { CatmullRomCurve3, Vector3 } from 'three';
import { cadPoint } from './parts';
import anchors from './v2-anchors.json';

type Point = [number, number, number];

function above([x, y, z]: number[], height: number): Point {
  return [x, y, z + height];
}

function Wire({
  points,
  radius,
  color,
}: {
  points: number[][];
  radius: number;
  color: string;
}) {
  const curve = useMemo(
    () =>
      new CatmullRomCurve3(
        points.map((point) => new Vector3(...cadPoint(point))),
      ),
    [points],
  );
  return (
    <mesh castShadow={radius > 1}>
      <tubeGeometry args={[curve, 42, radius / 1000, 7, false]} />
      <meshStandardMaterial color={color} roughness={0.75} />
    </mesh>
  );
}

function espPad(row: number): Point {
  const [x, y, z] = anchors.esp;
  const c = Math.cos(anchors.espAngle);
  const s = Math.sin(anchors.espAngle);
  const v = 9.72 - row * 2.54;
  return [x - 7.62 * c - v * s, y - 7.62 * s + v * c, z + 0.84];
}

const driverPins = [anchors.driver0, anchors.driver1, anchors.driver2];
const motorPins = [anchors.motor0, anchors.motor1, anchors.motor2];
const phases = ['#cf4548', '#3b465c', '#3c8d70', '#7fa4d1'];

// The ends follow the schematic and the V2 mounting reconstruction. The
// routed portions are a study because the sheet contains no harness drawing.
export function Wiring() {
  const [lidarX, lidarY, lidarZ] = anchors.lidar;
  const usb = anchors.piUsb;
  const boot = anchors.piUsbOut;
  return (
    <group aria-label="Illustrative V2 cable routing">
      <Wire
        points={[
          [27, 189, 53],
          [27, 178, 52],
          [23, 165, 44],
          [18, 131, 46],
          [15, 106, 36],
          [0, 81, 35],
          [-10, 64, 34],
          boot,
        ]}
        radius={1.9}
        color="#24282c"
      />
      <mesh
        position={cadPoint(usb.map((axis, i) => (axis + boot[i]) / 2))}
        rotation={[0, -Math.PI / 6, 0]}
      >
        <boxGeometry args={[0.012, 0.0059, 0.013]} />
        <meshStandardMaterial color="#24282d" roughness={0.72} />
      </mesh>
      {[
        [6, 7],
        [4, 5],
        [2, 3],
      ].map((rows, motor) =>
        rows.map((row, signal) => {
          const start = espPad(row);
          const end = driverPins[motor][4 + signal];
          return (
            <Wire
              key={row}
              points={[
                start,
                above(start, 6),
                [start[0] - 3, start[1] - 4, 37 + signal * 2],
                [end[0] + 8, end[1] + 12, 42 + signal * 2],
                above(end, 5),
                end,
              ]}
              color={signal ? '#94aa51' : '#ddab53'}
              radius={0.46}
            />
          );
        }),
      )}
      {[0, 1].map((row) => {
        const start = espPad(row);
        const end = anchors.piUart[row];
        return (
          <Wire
            key={row}
            points={[
              start,
              above(start, 7),
              [46, 100 + row * 2, 35],
              [16, 104 + row * 2, 35],
              [-22, 107 + row * 2, 36],
              [end[0] + 15, end[1] + 4, 42],
              above(end, 6),
              end,
            ]}
            color={row ? '#bb7256' : '#819ac7'}
            radius={0.46}
          />
        );
      })}
      {anchors.piLidar.map((end, pin) => {
        const offset = (pin - 1) * 1.3;
        return (
          <Wire
            key={pin}
            points={[
              [lidarX - 37.85, lidarY + offset, lidarZ + 6],
              [-46, lidarY + offset, lidarZ + 6],
              [-53 + offset, 103, 55],
              [-64 + offset, 108, 46],
              above(end, 5),
              end,
            ]}
            color={['#458666', '#d2b45a', '#5b8fc1'][pin]}
            radius={0.46}
          />
        );
      })}
      {motorPins.map((pins, motor) =>
        pins.map((start, conductor) => {
          const end = driverPins[motor][conductor];
          const shift = (conductor - 1.5) * 1.7;
          return (
            <Wire
              key={motor * 4 + conductor}
              points={[
                start,
                above(start, 6),
                [start[0] + shift, start[1] + 9, 72.5],
                [[18, -12, 40][motor] + shift, [78, 105, 101][motor], 62],
                [end[0] + 11 + shift, end[1] + 18, 48],
                above(end, 6),
                end,
              ]}
              color={phases[conductor]}
              radius={0.7}
            />
          );
        }),
      )}
    </group>
  );
}
